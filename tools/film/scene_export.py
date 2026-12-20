"""scene_export.py: rebuild a sent scene on the garage page and write the whole of it out for Cycles (scene_blender.py).
The page itself rebuilds the scene from the visitor's own set-up, then every visible thing in it (room, finishes, decor, car, lights) is written as one GLB, so no setting is re-drawn by hand here.
usage: python scene_export.py <site dir> <garage-scene.jpg | scene.json> <out dir> [look]     writes scene.glb, scene.json (camera, haze, floor, ceiling lights) and page.png (the page's own view of the rebuilt scene); with look, page-1 to page-4.png too: the same scene from the room's four corners, to check every setting
Resource cost: one headless Chromium and one local HTTP server thread, both ended before exit; about 1 minute.
Failure modes: a setting that did not come back the same, a piece of the scene the page could not place, or an export error: exit 1 naming it, nothing is rendered from it."""
import base64, functools, http.server, json, os, socketserver, sys, threading, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import psutil, scene_file
from playwright.sync_api import sync_playwright, TimeoutError as PWTimeout

HOOK = ("window.__scStage=", "window.__scIn=()=>({S,C,R,comp,LXM,THREE,floorM,mirror,decMir,panel,haze:HAZE_SIG[hazeLvl],hazeOn:hazeLvl>0&&!HM&&spillU.roomDim.value.w>1.5,room:HM?null:[GW,GD,GH],floor:state.floor,IM,HOUSE,DOTX,style:state.style,kind:(STYLES[state.style]||{}).kind,dl:!!(STYLES[state.style]||{}).dl,sp:DOT_SP,bsp:BAR_SP,hm:!!HM,gl:GL(),key:svKey,doorWH:DOOR?[DOOR.w,DOOR.h]:null,open:!!SP().open,bg:S.background.toArray()});window.__scStage=")

HELP = r"""
// the plain ceiling grids, as the page places them: dots every sp, or bars every bsp in 1/60 m pieces. Anything else (drawn runs, downlights, a house) stays an ordinary piece
window.gridOf = (I, T) => { if (I.hm || I.dl || !I.room || !I.IM || !['dots', 'linear'].includes(I.style)) return null;
  const at = [], col = [], M = new T.Matrix4(), p = new T.Vector3(), q = new T.Quaternion(), s = new T.Vector3(), c = new T.Color();
  for (let i = 0; i < I.IM.count; i++) { I.IM.getMatrixAt(i, M); M.premultiply(I.IM.matrixWorld).decompose(p, q, s); at.push(+p.x.toFixed(5), +p.y.toFixed(5), +p.z.toFixed(5)); I.IM.getColorAt(i, c); col.push(+c.r.toFixed(5), +c.g.toFixed(5), +c.b.toFixed(5)) }
  return { kind: I.style, sp: I.style === 'dots' ? I.sp : I.bsp, at, col, opal: I.IM.material.color.toArray(), rough: I.IM.material.roughness } };
// one of each ceiling fitting: the lit part and the black part, at its own zero
window.partsOf = (I, T) => { const r = [], std = (c, rough, metal, name, e) => { const m = new T.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal }); m.name = name; if (e) { m.emissive.set(0xffffff); m.emissiveIntensity = 1 } return m };
  const bare = g => { const f = g.index ? g.toNonIndexed() : g.clone(); for (const k of Object.keys(f.attributes)) if (!/position|normal/.test(k)) f.deleteAttribute(k); f.clearGroups(); return f }, split = (g, want) => { const b = g.toNonIndexed(), P = b.attributes.position, N = b.attributes.normal, B = b.attributes.pxBody, p = [], n = [];
    for (let i = 0; i < P.count; i += 3) if ((B.getX(i) > .5) === want) for (let k = i; k < i + 3; k++) { p.push(P.getX(k), P.getY(k), P.getZ(k)); n.push(N.getX(k), N.getY(k), N.getZ(k)) }
    const f = new T.BufferGeometry(); f.setAttribute('position', new T.Float32BufferAttribute(p, 3)); f.setAttribute('normal', new T.Float32BufferAttribute(n, 3)); return f };
  const M = I.IM.material;
  if (I.style === 'dots') { r.push(['part_dot_lit', new T.Mesh(split(I.IM.geometry, false), std(M.color, M.roughness, 0, 'led_dot', 1))], ['part_dot_body', new T.Mesh(split(I.IM.geometry, true), std(new T.Color().setRGB(20 / 255, 20 / 255, 20 / 255, T.SRGBColorSpace), M.roughness, 0, 'm_dotbody'))]);
    const c = I.DOTX.find(m => m.count); if (c) r.push(['part_dot_cable', new T.Mesh(bare(c.geometry), std(c.material.color, c.material.roughness, c.material.metalness, 'm_cable'))]) }
  else { r.push(['part_bar_lit', new T.Mesh(bare(I.IM.geometry), std(0x0b0b0b, M.roughness, 0, 'led_bar', 1))]); const h = I.HOUSE && I.HOUSE.material.userData.photoMat; if (h) r.push(['part_bar_body', new T.Mesh(bare(I.HOUSE.geometry), std(h.color, h.roughness, h.metalness, 'm_barbody'))]) }
  return r };
// every piece by what it is, not by where it stands: its shape with the size taken out, its finishes, what it belongs to, its box in the room
window.piecesOf = (I, T, out) => { const sigs = new Map(), mats = {}, home = new Map(), cv = document.createElement('canvas'); cv.width = cv.height = 6; const x = cv.getContext('2d', { willReadFrequently: true });
  const id = (m, n) => m.elements.map(v => v.toFixed(3)).join() + '|' + n;
  I.S.traverseVisible(o => { if (!o.isMesh && !o.isReflector) return; const g = o.geometry; if (!g || !g.attributes.position) return; let d = null; for (let p = o; p && !d; p = p.parent) d = p.userData && p.userData.dec; const k = I.key(o); home.set(id(o.matrixWorld, g.attributes.position.count), [k, d || '']) });
  // a picture's own number, from every part of it: a photo or a light pattern is the same one or it is not. Only finishes the page scatters afresh each time (flecks, grain) go by their look alone
  const big = document.createElement('canvas'), bx = big.getContext('2d', { willReadFrequently: true }), whole = im => { let b; if (im.data) b = new Uint8Array(im.data.buffer, im.data.byteOffset, im.data.byteLength); else { big.width = Math.min(512, im.width); big.height = Math.min(512, im.height); bx.drawImage(im, 0, 0, big.width, big.height); b = bx.getImageData(0, 0, big.width, big.height).data }
    let h = 2166136261 >>> 0; for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 16777619) >>> 0; return h.toString(16) };
  const thumb = (t, one) => { if (!t || !t.image) return 0; const im = t.image; let px, h; try { if (one || im.data || !(im instanceof HTMLCanvasElement)) h = whole(im) } catch (e) { h = 'x' + Math.random() } try { if (im.data) { let a = [0, 0, 0], n = im.data.length / 4; for (let i = 0; i < im.data.length; i += 4) for (let k = 0; k < 3; k++) a[k] += im.data[i + k] / n; px = a.map(Math.round) } else { x.clearRect(0, 0, 6, 6); x.drawImage(im, 0, 0, 6, 6); px = [...x.getImageData(0, 0, 6, 6).data].filter((_, i) => i % 4 < 3) } } catch (e) { return 0 }
    return { w: im.width, h: im.height, rep: t.repeat.toArray().map(v => +v.toFixed(4)), off: t.offset.toArray().map(v => +v.toFixed(4)), px, ...(h ? { h } : {}) } };
  const r = v => v == null ? 0 : +(+v).toFixed(3), sig = m => { if (sigs.has(m)) return m.name; sigs.set(m, 1); const one = /^(sign|overlay|led)_/.test(m.name) || !!m.alphaMap;   // words, light maps and live light patterns belong to this scene alone
    mats[m.name] = { t: m.type, n: [...(m.color ? m.color.toArray() : [0, 0, 0]), m.roughness, m.metalness, ...(m.emissive ? m.emissive.toArray() : [0, 0, 0]), m.emissive && m.emissive.r + m.emissive.g + m.emissive.b > 0 ? m.emissiveIntensity : 0, m.opacity, m.transparent ? 1 : 0, m.side, m.clearcoat, m.clearcoatRoughness, m.transmission, m.alphaTest, m.sheen, m.ior, m.normalScale ? m.normalScale.x : 0].map(r),
      map: thumb(m.map, one), nor: thumb(m.normalMap), rou: thumb(m.roughnessMap), met: thumb(m.metalnessMap), emi: thumb(m.emissiveMap, one) }; if (one && !/^led_(dot|bar)$/.test(m.name)) mats[m.name].own = 1; return m.name };
  const list = []; let anon = 0; for (const k of out.children) { k.updateMatrix(); const g = k.geometry, P = g.attributes.position, U = g.attributes.uv, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const q of [].concat(k.material)) if (!q.name) q.name = 'm_x' + anon++;
    for (let i = 0; i < P.count; i++) for (let a = 0; a < 3; a++) { const v = P.getComponent(i, a); if (v < lo[a]) lo[a] = v; if (v > hi[a]) hi[a] = v }
    const sz = lo.map((v, a) => hi[a] - v); let h = 2166136261 >>> 0; const eat = v => { h = Math.imul(h ^ (v & 255), 16777619) >>> 0; h = Math.imul(h ^ ((v >> 8) & 255), 16777619) >>> 0 };
    for (let i = 0; i < P.count; i++) { for (let a = 0; a < 3; a++) eat(sz[a] > 1e-6 ? Math.round((P.getComponent(i, a) - lo[a]) / sz[a] * 2047) : 0); if (U) { eat(Math.round(U.getX(i) * 100)); eat(Math.round(U.getY(i) * 100)) } }
    if (g.index) for (let i = 0; i < g.index.count; i++) eat(g.index.getX(i));
    const w = new T.Box3().setFromBufferAttribute(P).applyMatrix4(k.matrix), from = home.get(id(k.matrix, P.count)) || ['', '']; let b = [w.min.x, w.min.y, w.min.z, w.max.x, w.max.y, w.max.z];
    { const bb = new T.Box3(), v = new T.Vector3(); for (let i = 0; i < P.count; i++) bb.expandByPoint(v.fromBufferAttribute(P, i).applyMatrix4(k.matrix)); b = [...bb.min.toArray(), ...bb.max.toArray()] }
    list.push({ o: k.name, shape: h.toString(16) + '-' + P.count, n: P.count, lo, sz, m: k.matrix.elements.slice(), mats: [].concat(k.material).map(sig), box: b.map(v => +v.toFixed(4)), path: from[0], dec: from[1], ...(k.userData.own ? { own: 1 } : {}) }) }
  return { list, mats } };
true   // a script that ends on a function is called by the browser driver
"""

EXPORT = """async look => {
  const I = window.__scIn(), T = I.THREE, { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js'), P = await import('./photo/photo.js');
  const marks = { start: Math.round(performance.now()) }; I.comp.render(); const page = I.R.domElement.toDataURL('image/png');
  const FM = I.floorM, plain = new T.MeshStandardMaterial({ color: FM.color.clone(), map: FM.map, roughness: FM.roughness, normalMap: FM.normalMap, normalScale: FM.normalScale }); FM.userData.photoMat = plain;   // the floor as one solid finish: the live view lays it half see-through over a mirror, Cycles makes the real reflection
  const LX = I.LXM && I.LXM.visible ? I.LXM : null; const posed = []; I.S.traverseVisible(o => { if (o.isSkinnedMesh) posed.push(o) });
  const GR = gridOf(I, T), own = GR ? [I.IM, I.HOUSE, ...I.DOTX] : [];   // a plain grid of dots or bars: drawn by the master file's node grid from its spacing, and left out of the piece list
  for (const o of [LX, ...posed, ...own]) if (o) o.visible = false; const { scene } = P.buildScene(I.S); for (const o of [LX, ...posed, ...own]) if (o) o.visible = true;
  const out = new T.Group(), lights = [], leds = [], skipped = [], mats = {}, seen = new Map(); let n = 0;
  scene.traverse(o => {
    if (o.isLight) { const p = new T.Vector3().setFromMatrixPosition(o.matrix), e = { type: o.type, color: o.color.toArray(), i: o.intensity, pos: p.toArray(), m: o.matrix.elements.slice(), dist: o.distance, angle: o.angle, pen: o.penumbra, w: o.width, h: o.height };
      if (o.target) e.to = o.target.position.toArray(); if (o.intensity > 0) lights.push(e); return }
    if (!o.isMesh) return;
    let g = o.geometry, m = o.material;
    if (Array.isArray(m)) { const keep = g.groups.filter(q => m[q.materialIndex] && m[q.materialIndex].visible !== false); if (!keep.length) return;
      if (keep.length !== g.groups.length) { const c = new T.BufferGeometry(); for (const k in g.attributes) c.setAttribute(k, g.attributes[k]); if (g.index) c.setIndex(g.index); keep.forEach(q => c.addGroup(q.start, q.count, q.materialIndex)); g = c } }
    else if (m.visible === false) return;
    for (const q of [].concat(m)) if (!seen.has(q)) {
      if (q.alphaMap) { const A = q.alphaMap.image, c = document.createElement('canvas'); c.width = A.width; c.height = A.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(A, 0, 0); const al = x.getImageData(0, 0, c.width, c.height);   // a cut-out (the floor logo): the file has no place for its own picture, so it becomes the see-through part of the colour picture
        x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); if (q.map) x.drawImage(q.map.image, 0, 0, c.width, c.height); const im = x.getImageData(0, 0, c.width, c.height); for (let i = 0; i < im.data.length; i += 4) im.data[i + 3] = al.data[i + 1]; x.putImageData(im, 0, 0);
        const t = new T.CanvasTexture(c); t.colorSpace = q.map ? q.map.colorSpace : T.SRGBColorSpace; q.map = t }
      for (const k of ['bumpMap', 'lightMap', 'displacementMap', 'specularMap', 'gradientMap']) if (q[k]) skipped.push(o.name + ':' + k);   // pictures the file cannot carry: named, never lost quietly
      const nm = (q === plain ? 'floor' : q.emissiveMap && q.emissiveMap.isDataTexture ? 'led' : 'm') + '_' + seen.size + (q.map && q.map.colorSpace !== T.SRGBColorSpace ? '_lin' : '');   // _lin: the page reads this picture as plain brightness, not as a photo's colours
      seen.set(q, nm); q.name = nm; mats[nm] = { type: q.type, ccr: q.clearcoatRoughness, cc: q.clearcoat, irid: q.iridescence } }
    const a = g.attributes.position; for (let i = 0; i < Math.min(a.count, 50); i++) if (!isFinite(a.getX(i))) { skipped.push(o.name + ' bad points'); return }
    const k = new T.Mesh(g, m); k.name = 'o' + n++; o.matrix.decompose(k.position, k.quaternion, k.scale); out.add(k) });
  for (const o of posed) {   // an animated figure, as it stands at this moment: every point moved by its bones (the photo builder leaves her in her modelling pose)
    const g = o.geometry.clone(), p = o.geometry.attributes.position, nr = o.geometry.attributes.normal, P2 = new Float32Array(p.count * 3), N2 = new Float32Array(p.count * 3), v = new T.Vector3(), w = new T.Vector3(); o.updateMatrixWorld(true); o.skeleton.update();
    for (let i = 0; i < p.count; i++) { o.getVertexPosition(i, v); if (nr) { w.fromBufferAttribute(p, i).addScaledVector(new T.Vector3().fromBufferAttribute(nr, i), 1e-2); o.applyBoneTransform(i, w); w.applyMatrix4(o.matrixWorld) } v.applyMatrix4(o.matrixWorld); v.toArray(P2, i * 3); if (nr) w.sub(v).normalize().toArray(N2, i * 3) }
    for (const k of Object.keys(g.attributes)) if (/skin|tangent/.test(k)) g.deleteAttribute(k); g.morphAttributes = {}; g.setAttribute('position', new T.BufferAttribute(P2, 3)); if (nr) g.setAttribute('normal', new T.BufferAttribute(N2, 3)); else g.computeVertexNormals();
    const k = new T.Mesh(g, [].concat(o.material).length > 1 ? o.material : [].concat(o.material)[0]); k.name = 'o' + n++; k.userData.own = 1; out.add(k) }
  if (LX) { const m = new T.MeshStandardMaterial({ color: 0, emissive: 0xffffff, emissiveMap: LX.material.map, transparent: true, opacity: LX.material.opacity, name: 'overlay_0' }), k = new T.Mesh(LX.geometry, m); LX.updateMatrixWorld(true); k.name = 'o' + n++; LX.matrixWorld.decompose(k.position, k.quaternion, k.scale); out.add(k) }   // the light-spread colours: a guide drawn on the floor, never a lamp
  I.S.traverseVisible(o => { if (o.name !== 'sign' || !o.isMesh) return; const q = o.material, m = new T.MeshStandardMaterial({ color: 0, map: q.map, emissive: q.color.clone(), emissiveMap: q.map, transparent: true, name: 'sign_' + n }), k = new T.Mesh(o.geometry, m); o.updateMatrixWorld(true); k.name = 'o' + n++; o.matrixWorld.decompose(k.position, k.quaternion, k.scale); out.add(k) });   // the neon name sign: drawn as a glow on the page, and the photo builder drops glows
  // what the photo builder leaves out: the wall mirror (a live reflection on the page) becomes a real mirror; anything else drawn by a shader is named in the log
  // every light pixel once more as one small patch (place, way it faces, area, colour): Cycles lights the room from these, the fittings themselves are only looked at
  I.S.traverseVisible(o => {
    if (o.isReflector || o.type === 'Reflector') { if (o === I.mirror) return; const m = new T.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0, name: 'mirror_' + n }), k = new T.Mesh(o.geometry, m); k.name = 'o' + n++; o.matrixWorld.decompose(k.position, k.quaternion, k.scale); out.add(k); return }
    if ((o.isMesh || o.isLine || o.isPoints || o.isSprite) && [].concat(o.material).some(m => (m.isShaderMaterial || m.isPointsMaterial || m.isLineBasicMaterial || m.isSpriteMaterial) && !m.userData.photoMat)) skipped.push((o.name || o.type) + ':' + [].concat(o.material)[0].type);
    if (!o.isInstancedMesh || !o.instanceColor || !o.count) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, a = g.attributes.position, b = g.attributes.pxBody, A = new T.Vector3(), B = new T.Vector3(), D = new T.Vector3(), nn = new T.Vector3(), M = new T.Matrix4(), c = new T.Color(), q = new T.Vector3();
    for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, M); M.premultiply(o.matrixWorld); o.getColorAt(i, c); if (c.r + c.g + c.b < 1e-4) continue; let ar = 0, w = 0; q.set(0, 0, 0); nn.set(0, 0, 0);
      for (let t = 0; t < a.count; t += 3) { if (b && b.getX(t) > .5) continue; A.fromBufferAttribute(a, t).applyMatrix4(M); B.fromBufferAttribute(a, t + 1).applyMatrix4(M); D.fromBufferAttribute(a, t + 2).applyMatrix4(M); q.add(A).add(B).add(D); w += 3; B.sub(A); D.sub(A); B.cross(D); ar += B.length() / 2; nn.add(B) }
      if (!w) continue; const e = [...q.divideScalar(w).toArray(), ...nn.normalize().toArray(), ar, c.r, c.g, c.b].map(v => +v.toFixed(5));
      if (GR && o === I.IM) { if (!GR.led) GR.led = { i, v: e } } else leds.push(e) } });   // the ceiling grid's own light comes from the node grid: one fitting says where the light sits under it and how big it is
  if (GR) for (const [nm, k] of partsOf(I, T)) { k.name = nm; out.add(k) }
  const pieces = piecesOf(I, T, out);
  marks.leds = Math.round(performance.now()); const buf = await new GLTFExporter().parseAsync(out, { binary: true, onlyVisible: false, maxTextureSize: 2048 });
  marks.glb = Math.round(performance.now()); for (let at = 0; at < buf.byteLength; at += 1 << 24) { const r = await fetch('/__glb' + (at ? '+' : ''), { method: 'POST', body: buf.slice(at, at + (1 << 24)) }); if (!r.ok) throw new Error('glb not saved') }   // in 16 MB pieces: a whole house is 235 MB, and sent in one go the page never hears back
  const C = I.C, res = { page, pieces, grid: GR, door: I.doorWH, gl: I.gl, meshes: n, skipped: [...new Set(skipped)], lights, leds, panel: { w: I.panel.width, h: I.panel.height, i: I.panel.intensity, color: I.panel.color.toArray(), on: I.panel.visible }, mats, haze: I.hazeOn ? I.haze : 0, room: I.room, floor: I.floor, open: I.open, bg: I.bg, cam: { m: C.matrixWorld.elements.slice(), p: C.projectionMatrix.elements.slice(), fov: C.fov, aspect: C.aspect } };
  if (look && I.room) { const [W, D, H] = I.room, cm = C.clone(); res.views = []; I.R.setPixelRatio(1); I.R.setSize(1280, 800, false); I.comp.setSize(1280, 800); C.clearViewOffset(); C.aspect = 1.6; C.fov = 72; C.zoom = 1;
    for (const [sx, sz] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) { C.position.set(sx * (W / 2 - .45), 1.95, sz * (D / 2 - .7)); C.lookAt(-sx * W * .22, 1.15, -sz * D * .22); C.updateMatrix(); C.updateProjectionMatrix(); C.updateMatrixWorld(true); I.comp.render(); I.comp.render(); res.views.push({ page: I.R.domElement.toDataURL('image/png'), cam: { m: C.matrixWorld.elements.slice(), p: C.projectionMatrix.elements.slice(), fov: C.fov, aspect: C.aspect } }) } }
  const q = await fetch('/__res', { method: 'POST', body: JSON.stringify(res) }); if (!q.ok) throw new Error('scene list not saved');   // saved straight to disk: a big scene has tens of thousands of light pixels, too many to hand over as a return value
  marks.posed = posed.length; return Object.assign(marks, { saved: Math.round(performance.now()) });
}"""

END = {'code': 1}
def ender():   # a busy PC can leave the browser hanging as it closes, with everything already written: 30 s, then the browser is ended and this run with it
    def end():
        print('SCENE: the browser would not close, ended', flush=True)
        for c in psutil.Process().children(recursive=True):
            try: c.kill()
            except psutil.Error: pass
        os._exit(END['code'])
    t = threading.Timer(30, end); t.daemon = True; t.start()

def main(site, src, out, look=''):
    d = json.load(open(src)) if src.endswith('.json') else scene_file.read(src); os.makedirs(out, exist_ok=True); glb = os.path.join(out, 'scene.glb'); res, say = os.path.join(out, 'result.part'), os.path.join(out, 'say.part')
    for f in (res, say): os.path.exists(f) and os.remove(f)
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
        def do_POST(self):
            f = {'/__glb': glb, '/__glb+': glb, '/__res': res, '/__say': say}.get(self.path)
            if not f: return self.send_error(404)
            left = int(self.headers['Content-Length'])
            with open(f, 'ab' if self.path.endswith('+') else 'wb') as f:
                while left: b = self.rfile.read(min(left, 1 << 20)); left -= len(b); f.write(b)
            self.send_response(200); self.send_header('Content-Length', '0'); self.end_headers()
        def do_GET(self):   # the page as it is, plus one read-only hook onto its own scene (module-private)
            if self.path.split('?')[0] != '/index.html': return super().do_GET()
            t = open(os.path.join(site, 'index.html'), encoding='utf-8').read()
            if t.count(HOOK[0]) != 1: return self.send_error(500, 'scene hook point missing')
            b = t.replace(*HOOK).encode(); self.send_response(200); self.send_header('Content-Type', 'text/html; charset=utf-8'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=site)); srv.daemon_threads = True; threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(channel=os.environ.get('SC_CHANNEL', 'chromium'), headless=True, timeout=600000, args=['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--force_high_performance_gpu'])
            try:
                w, h = d['px']; pg = b.new_context(viewport={'width': w, 'height': h}, has_touch=d.get('touch', w <= 860), is_mobile=d.get('touch', w <= 860), device_scale_factor=2).new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))   # the same kind of screen it was set up on: the page builds a few pieces by screen
                bad = []; pg.on('requestfailed', lambda r: bad.append(r.url[:120] + ' ' + str(r.failure)))
                pg.goto('http://127.0.0.1:%d/index.html' % srv.server_address[1], wait_until='commit', timeout=240000)
                for go in range(36):   # up to 6 minutes on a busy machine; a browser that came up with no 3D graphics is named at once
                    try: pg.wait_for_function('!!(window.__enter && window.__scIn && window.__IM && window.__IM())', timeout=10000); break
                    except PWTimeout:
                        if any('WebGL' in e for e in errs): sys.exit('NO 3D GRAPHICS in this browser: run it again')
                else: sys.exit('the page never started: %s %s' % (bad[-4:], errs[-3:]))
                pg.wait_for_timeout(1500)
                pg.evaluate("window.__enter('garage')"); pg.wait_for_selector('#selOk', state='visible', timeout=360000); pg.wait_for_timeout(500); pg.evaluate("document.querySelector('#selOk').click()")
                pg.wait_for_function('!!window.__carObj() && !window.__arr().on', timeout=360000, polling=500); pg.wait_for_timeout(1500)
                got = pg.evaluate('d => window.__scStage(d)', d); lay = got['lay']
                print('SCENE: %d of %d pieces placed, %d settings checked, %d different' % (lay['hit'], lay['total'], len(d.get('panel') or {}), 0 if d.get('learn') else len(got['diff'])), flush=True)
                print('SCENE: not placed:', lay['lost'][:30])
                if d.get('learn'): pg.wait_for_timeout(8000)   # a set-up made up by scene_sweep.py to fill the master: nobody sent it, so there is nothing to hold it against; people and street load on their own clock
                elif got['diff']: print('SCENE: settings that did not come back the same:', json.dumps(got['diff'])); return 1
                if lay['lost'] and not d.get('learn'): print('SCENE: pieces missing from the rebuilt scene'); return 1
                box = {}; pg.on('crash', lambda *_: box.update(e='the page ran out of memory'))   # a dead page answers nothing: the page reports by file and is never waited on
                pg.evaluate(HELP); pg.evaluate("([f, look]) => { const say = o => fetch('/__say', { method: 'POST', body: JSON.stringify(o) }); (0, eval)(f)(look).then(r => say({ r }), e => say({ e: String(e) })) }", [EXPORT, look == 'look'])
                t0 = time.time()
                while not box and not os.path.exists(say) and time.time() - t0 < 300: pg.wait_for_timeout(500)
                if os.path.exists(say): time.sleep(.2); box = json.load(open(say, encoding='utf-8')); os.remove(say)
                if 'r' not in box: print('SCENE: not written,', box.get('e', 'no answer from the page in 5 minutes: most likely out of memory, give hwq more (a full scene needs 7 GB)')); return 1
                print('SCENE: page timings ms', box['r'], flush=True)
                r = json.load(open(res, encoding='utf-8')); os.remove(res)
                for i, v in enumerate(r.get('views') or [], 1): open(os.path.join(out, 'page-%d.png' % i), 'wb').write(base64.b64decode(v.pop('page').split(',', 1)[1]))
                open(os.path.join(out, 'page.png'), 'wb').write(base64.b64decode(r.pop('page').split(',', 1)[1])); r['px'] = d['px']; r['car'] = d.get('car'); r['key'] = scene_file.key(d); json.dump(r, open(os.path.join(out, 'scene.json'), 'w'))
                print('SCENE: %d meshes, %d lights, %d light pixels, haze %s, %d bytes, skipped %s, page errors %s' % (r['meshes'], len(r['lights']), len(r['leds']) + len((r.get('grid') or {}).get('col', [])) // 3, r['haze'], os.path.getsize(glb), r['skipped'], errs[:3]), flush=True); END['code'] = 0; return 0
            finally: ender(); b.close()
    finally: srv.shutdown()
if __name__ == '__main__': sys.exit(main(*sys.argv[1:5]))

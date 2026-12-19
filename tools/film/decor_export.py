"""Export the garage page's own room fittings (decor, roller door, house door) to one GLB for blender_garage.py (GARAGE_DECOR).
The page is set up with the settings in Lloyd's 18 Dec 16:09 screenshots, so the film shows the design he chose, not a redrawn copy.
usage: python decor_export.py <site dir> <out.glb>     also writes <out>.json: each piece's name and box (page axes, metres)
Resource cost: one headless Chromium and one local HTTP server thread, both ended before exit; about 1 minute.
Failure modes: a switch that will not set, a missing piece or an export error: exit 1 naming it, no GLB written."""
import plant
import sys, os, json, base64, threading, functools, http.server, socketserver
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright

DEC = dict(mirror=True, cab=True, art=True, people=False, sign=False, turn=False, logo=False, lounge=True, shop=True, plant=True, feat='none', door='slide', glight=True)
SIZE = (7.5, 8.5, 3)
# the two plants are drawn by plant.py and plant_draw.py, not taken from the page: the page's leaves stop short of their stems and its pot lid hides the soil (Lloyd, 19 Dec)

# film only, the page keeps its prints (Lloyd, 19 Dec: the woman's face "looks weird"): no faces on the walls, the page's own two road prints instead
ART_SWAP = [("r:['road','cc','people']", "r:['night','coast','night']"), ("ART_DIR='art/',ART={", "ART_DIR='art/',ART={coast:{k:'photo',a:'lent-road-1.webp'},")]

EXPORT = """async () => {
  const THREE = await import('three'); const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
  const p = window.__decParts(); const out = new THREE.Group(), info = [];
  const take = (src, tag) => { if (!src) return; src.updateWorldMatrix(true, true);
    src.traverse(o => { if (!o.isMesh || !o.visible) return; const m0 = [].concat(o.material)[0]; const mir = o.isReflector || o.type === 'Reflector';
      const g = o.geometry.clone(); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      let m; const own = { transparent: !!m0.transparent, opacity: m0.opacity ?? 1, side: m0.side };
      if (mir) m = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0 });
      else if (m0.isMeshBasicMaterial) m = new THREE.MeshStandardMaterial({ color: m0.color, map: m0.map, ...own });
      else if (m0.isMeshStandardMaterial) m = new THREE.MeshStandardMaterial({ color: m0.color, map: m0.map, roughness: m0.roughness, metalness: m0.metalness, alphaTest: m0.alphaTest, emissive: m0.emissive, ...own });
      else { info.push({ tag, skipped: m0.type }); return }
      const glow = m0.isMeshBasicMaterial && !m0.transparent; m.name = tag + (mir ? '_mirror' : glow ? '_glow' : '') + '_' + info.length;
      const im = o.isInstancedMesh ? o.count : 0; let n;
      if (im) { n = new THREE.InstancedMesh(g, m, im); for (let i = 0; i < im; i++) { const M = new THREE.Matrix4(); o.getMatrixAt(i, M); n.setMatrixAt(i, M) } }
      else n = new THREE.Mesh(g, m);
      n.name = m.name; o.matrixWorld.decompose(n.position, n.quaternion, n.scale); out.add(n);
      const b = new THREE.Box3().setFromObject(o); info.push({ tag, name: n.name, pad: !!(m0.transparent && m0.isMeshBasicMaterial), min: b.min.toArray(), max: b.max.toArray() }) }) };
  for (const k in p) take(p[k], k);
  const buf = await new GLTFExporter().parseAsync(out, { binary: true, onlyVisible: false });
  const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
  return { glb: btoa(s), info };
}"""

def shut(boxes):      # the door's own leaves, standing on the floor in the front wall, cover the opening from side to side with no gap; jambs and track do not count
    at = -2.3
    for lo, hi in sorted((b[0], b[1]) for b in boxes if b[0][1] < 0.1 and b[1][1] > 1 and b[1][0] - b[0][0] > 0.2 and b[1][2] < 0.35 - SIZE[1] / 2):
        if lo[0] > at + 0.05: return False
        at = max(at, hi[0])
    return at > 2.3


def main(site, out):
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
        def do_GET(self):   # the page as it is, plus one read-only hook onto its own decor groups (the groups are module-private)
            if self.path.split('?')[0] != '/index.html': return super().do_GET()
            t = open(os.path.join(site, 'index.html'), encoding='utf-8').read(); key = 'window.__dec=o=>{Object.assign'
            if t.count(key) != 1: self.send_error(500, 'decor hook point missing'); return
            t = t.replace(key, "window.__decDoor=k=>{setDoor(k);return doorOpen};window.__decParts=()=>({dec:decG,door:DOOR&&DOOR.g,house:room.children.find(c=>c.isGroup&&c!==decG&&c!==(DOOR&&DOOR.g)&&c.children.some(o=>o.material===hdM.leaf))});" + key)
            for a_, b_ in ART_SWAP:
                if t.count(a_) != 1: self.send_error(500, 'wall art hook point missing'); return
                t = t.replace(a_, b_)
            b = t.encode(); self.send_response(200); self.send_header('Content-Type', 'text/html; charset=utf-8'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=site)); srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(channel='chromium', headless=True, args=['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'])
            try:
                pg = b.new_page(viewport={'width': 540, 'height': 960}); pg.goto('http://127.0.0.1:%d/index.html' % srv.server_address[1], wait_until='load')
                pg.wait_for_function('!!(window.__enter && window.__decParts && window.__setSize)', timeout=120000); pg.wait_for_timeout(1500)
                pg.evaluate("window.__enter('garage')"); pg.wait_for_selector('#selOk', state='visible', timeout=120000); pg.wait_for_timeout(500)     # the car picker: take the car it offers
                pg.evaluate("document.querySelector('#selOk').click()"); pg.wait_for_function('!!window.__carObj()', timeout=120000); pg.wait_for_timeout(2500)
                pg.evaluate('s => window.__setSize(...s)', list(SIZE)); got = pg.evaluate('d => window.__dec(d)', DEC); pg.wait_for_timeout(4000)
                bad = {k: got.get(k) for k, v in DEC.items() if k != 'people' and got.get(k) != v}
                if bad: print('DECOR: switches not set', bad); return 1
                pg.evaluate('window.__decDoor(0)'); pg.wait_for_timeout(500); r = pg.evaluate(EXPORT)     # the page opens the door when you walk in: shut it
            finally: b.close()
    finally: srv.shutdown()
    tags = {i['tag'] for i in r['info'] if 'name' in i}
    if tags != {'dec', 'door', 'house'}: print('DECOR: missing groups, got', tags); return 1
    dr = [i for i in r['info'] if i['tag'] == 'door' and 'name' in i]
    if not shut([(i['min'], i['max']) for i in dr]): print('DECOR: the garage door is not shut', [[round(v, 2) for v in i['min'] + i['max']] for i in dr]); return 1
    open(out, 'wb').write(base64.b64decode(r['glb'])); json.dump(r['info'] + plant.boxes(), open(out.rsplit('.', 1)[0] + '.json', 'w'))
    print('DECOR: %d pieces, %d bytes; skipped %s' % (len(r['info']), os.path.getsize(out), [i for i in r['info'] if 'skipped' in i])); return 0

if __name__ == '__main__': sys.exit(main(sys.argv[1], sys.argv[2]))

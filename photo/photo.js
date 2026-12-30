// Ray-traced photo mode (Lloyd 2026-12-12: "I'm keen for the ray traced photo mode").
// The live garage stays a fast raster scene; this module is loaded only when the visitor taps Photo. It copies what is on
// screen right now (room, car, lights, the ceiling's current colours) into a plain scene the path tracer can read, then
// accumulates samples into the same canvas until the picture is clean. Real light: the dots light the room, the car's
// paint reflects the actual ceiling, shadows are soft because the sources have size.
import * as THREE from 'three';
import { WebGLPathTracer } from 'three-gpu-pathtracer';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Firefly pass (Joe's phone audit 2026-12-12: the saved photo was speckled on the paint, the floor and the reflections at the
// phone's 240 samples). Thousands of small bright dots are hard for a path tracer to hit, so a few paths that do hit one land
// as lone bright pixels. Each pixel is held to FF_K times the median brightness of its 3x3 neighbours (plus a small floor), then
// the edge-keeping denoise runs. A real edge has neighbours as bright as it, so edges and the dots themselves pass untouched.
const FF_K = 1.6, FF_FLOOR = .02;
const FF_FRAG = `uniform sampler2D map, alb; uniform vec2 px; varying vec2 vUv;
float L(vec3 c){ return dot(c, vec3(.2126, .7152, .0722)); }
#define SW(a,b) { float t = min(a,b); b = max(a,b); a = t; }
void main(){
  vec4 c = texture2D(map, vUv);
  float v0=L(texture2D(map,vUv+px*vec2(-1,-1)).rgb), v1=L(texture2D(map,vUv+px*vec2(0,-1)).rgb), v2=L(texture2D(map,vUv+px*vec2(1,-1)).rgb),
        v3=L(texture2D(map,vUv+px*vec2(-1,0)).rgb),  v4=L(c.rgb),                                v5=L(texture2D(map,vUv+px*vec2(1,0)).rgb),
        v6=L(texture2D(map,vUv+px*vec2(-1,1)).rgb),  v7=L(texture2D(map,vUv+px*vec2(0,1)).rgb),  v8=L(texture2D(map,vUv+px*vec2(1,1)).rgb);
  float l = v4;
  SW(v1,v2) SW(v4,v5) SW(v7,v8) SW(v0,v1) SW(v3,v4) SW(v6,v7) SW(v1,v2) SW(v4,v5) SW(v7,v8)
  SW(v0,v3) SW(v5,v8) SW(v4,v7) SW(v3,v6) SW(v1,v4) SW(v2,v5) SW(v4,v7) SW(v4,v2) SW(v6,v4) SW(v4,v2)   // median of 9 lands in v4
  float cap = v4 * ${FF_K.toFixed(2)} + ${FF_FLOOR.toFixed(3)};
  gl_FragColor = vec4(max(vec3(0.), l > cap ? c.rgb * (cap / l) : c.rgb) / max(texture2D(alb, vUv).rgb, vec3(.03)), c.a);   // light only: texture comes back in DN_OUT. Never below 0: one negative pixel turns DN_ATROUS's weights inside out and paints a dark square
}`;
// Guided denoise (Lloyd 10:49: "it looked a bit speckly instead of fully hyper realistic"). Edge-avoiding a-trous wavelet
// filter (Dammertz 2010, the spatial half of SVGF): five 5x5 passes at growing steps, each tap weighted by how alike its
// surface is (normal, depth: rendered once by raster) and how alike its light is. Texture detail survives because the
// filter works on light alone (colour divided by the surface's own colour, multiplied back at the end).
const DN_ATROUS = `uniform sampler2D col, gd; uniform vec2 px; uniform float stepW, phiL; varying vec2 vUv;
float L(vec3 c){ return dot(c, vec3(.2126, .7152, .0722)); }
float kern(int i){ i = i < 0 ? -i : i; return i == 0 ? .375 : (i == 1 ? .25 : .0625); }
void main(){
  vec4 c0 = texture2D(col, vUv), g0 = texture2D(gd, vUv); float l0 = L(c0.rgb);
  vec3 sum = vec3(0.); float ws = 0.;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 uv = vUv + vec2(float(i), float(j)) * px * stepW;
    vec4 c = texture2D(col, uv), g = texture2D(gd, uv); float l = L(c.rgb);
    float wn = pow(max(0., dot(g0.xyz, g.xyz)), 64.);
    float wz = (g0.w <= 0. || g.w <= 0.) ? ((g0.w <= 0. && g.w <= 0.) ? 1. : 0.) : exp(-abs(g0.w - g.w) / (g0.w * .015 * stepW + 1e-3));
    float wl = exp(-abs(l0 - l) / (phiL * (l0 + l) * .5 + 1e-3));
    float w = kern(i) * kern(j) * wn * wz * wl; sum += c.rgb * w; ws += w;
  }
  gl_FragColor = vec4(sum / max(ws, 1e-6), c0.a);
}`;
const DN_OUT = `uniform sampler2D map, alb; uniform float gain, opacity; varying vec2 vUv;
void main(){
  gl_FragColor = vec4(texture2D(map, vUv).rgb * max(texture2D(alb, vUv).rgb, vec3(.03)) * gain, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.a = opacity;
}`;
const NZ_VERT = 'varying vec3 vN; varying float vZ; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vZ = -mv.z; gl_Position = projectionMatrix * mv; }';
const NZ_FRAG = 'varying vec3 vN; varying float vZ; void main(){ vec3 n = dot(vN, vN) > 0. ? normalize(vN) : vec3(0., 0., 1.); if (!gl_FrontFacing) n = -n; gl_FragColor = vec4(n, vZ); }';
// the surface colour of everything in the photo scene, unlit: lights and glass count as white so they pass straight through
function albedoScene(ps, made) {
  const sc = new THREE.Scene(), cache = new Map();
  const conv = m => { if (!m || m.visible === false) return m; if (cache.has(m)) return cache.get(m);
    const lit = (m.emissiveIntensity > 0 && (m.emissiveMap || (m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) > 0))) || m.transmission > 0;
    const b = new THREE.MeshBasicMaterial({ color: lit || !m.color ? 0xffffff : m.color, map: lit ? null : m.map || null, alphaTest: m.alphaTest || 0, side: THREE.DoubleSide, toneMapped: false });   // alphaTest: cut-out leaves stay cut out
    if (m.userData.photoCoat) { b.transparent = true; b.opacity = m.opacity; b.depthWrite = false }   // over its mirror: the two colours mix as the light does
    cache.set(m, b); made.push(b); return b };
  ps.traverse(o => { if (!o.isMesh) return; const k = new THREE.Mesh(o.geometry, Array.isArray(o.material) ? o.material.map(conv) : conv(o.material));
    k.matrixAutoUpdate = false; k.matrix.copy(o.matrix); sc.add(k) });
  sc.updateMatrixWorld(true); return sc;
}
const DOT_GAIN = 1.6;          // emissive strength of the dots relative to their live colour (tuned against the raster view)
const LAMP_GAIN = 3;           // car lamps and other unlit (Basic) surfaces become emitters this bright
// Two things the tracer's shader does not do by itself, added to its text (a changed tracer that lacks these lines throws, never half works):
//   the street outside is painted with its light already in it, most of it as one colour per point: a glowing surface keeps those colours
//   the floor's mirror and the wall mirror show what the eye sees: not the invisible ceiling-wide fill light, which turned the whole floor flat blue.
//   Only those two: they carry MIRROR_TAG in a field a solid metal never uses. Five of the cars have parts that are perfect mirrors, and those trace as before
const MIRROR_TAG = 4242, MIRROR = '(material.attenuationDistance == ' + MIRROR_TAG + '.)';
const TRACER_EDITS = [
  ['vec3 emission = material.emissiveIntensity * material.emissive;', a => a + ' if (material.vertexColors && material.color == vec3(0.)) emission *= vertexColor.rgb;'],
  ['state.transmissiveRay = false;', () => 'state.transmissiveRay = ' + MIRROR + ';'],
  ['gl_FragColor.rgb += directLightContribution(', a => 'if (! ' + MIRROR + ') ' + a],
];
function photoShader(m) { for (const [a, f] of TRACER_EDITS) { if (m.fragmentShader.split(a).length !== 2) throw new Error('photo: the tracer changed at ' + a); m.fragmentShader = m.fragmentShader.replace(a, f(a)) } }

// Every pixel dot (an InstancedMesh, one colour per dot) becomes one merged mesh. Emission cannot come from vertex colours in
// the tracer, so each dot's UVs point at its own texel of a small colour texture used as the emissive map.
function dotsMesh(im, made) {
  const n = im.count; if (!n) return null;
  let g0 = im.geometry.index ? im.geometry.toNonIndexed() : im.geometry.clone();
  for (const k of Object.keys(g0.attributes)) if (k !== 'position' && k !== 'normal') g0.deleteAttribute(k);
  const body = g0.attributes.position && im.geometry.attributes.pxBody ? (im.geometry.index ? im.geometry.toNonIndexed() : im.geometry).attributes.pxBody : null;   // ENTTEC dot: 0 = dome, above = the black base and screws, which give no light
  const W = Math.ceil(Math.sqrt(n + 1)), H = Math.ceil((n + 1) / W), data = new Uint8Array(W * H * 4).fill(255);
  const col = new THREE.Color(), cols = []; let mx = 1e-6;
  for (let i = 0; i < n; i++) { if (im.instanceColor) im.getColorAt(i, col); else col.setRGB(1, 1, 1); cols.push(col.clone()); mx = Math.max(mx, col.r, col.g, col.b) }
  const bu = ((n % W) + .5) / W, bv = (Math.floor(n / W) + .5) / H;   // the spare texel: black, for the base
  data[n * 4] = data[n * 4 + 1] = data[n * 4 + 2] = 0;
  const m = new THREE.Matrix4(), vc = g0.attributes.position.count, geos = [];
  for (let i = 0; i < n; i++) {
    im.getMatrixAt(i, m); m.premultiply(im.matrixWorld);
    const g = g0.clone(); g.applyMatrix4(m);
    const u = ((i % W) + .5) / W, v = (Math.floor(i / W) + .5) / H, uv = new Float32Array(vc * 2);
    for (let k = 0; k < vc; k++) { const b = body && body.getX(k) > .5; uv[2 * k] = b ? bu : u; uv[2 * k + 1] = b ? bv : v }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geos.push(g);
    const c = cols[i].clone().multiplyScalar(1 / mx).convertLinearToSRGB();
    data[i * 4] = Math.round(c.r * 255); data[i * 4 + 1] = Math.round(c.g * 255); data[i * 4 + 2] = Math.round(c.b * 255);
  }
  const geo = mergeGeometries(geos); geos.forEach(g => g.dispose()); g0.dispose();
  const tex = new THREE.DataTexture(data, W, H); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.needsUpdate = true;
  const src = Array.isArray(im.material) ? im.material[0] : im.material;
  const mat = new THREE.MeshStandardMaterial({ color: 0x0b0b0b, roughness: src.roughness ?? .6, metalness: 0, emissive: 0xffffff, emissiveIntensity: mx * DOT_GAIN, emissiveMap: tex });
  if (body) {                                                                       // the dome's own colour: opal white or smoky black, the base black
    const cd = new Uint8Array(W * H * 4).fill(255), dc = src.color.clone().convertLinearToSRGB(), px = [dc.r, dc.g, dc.b].map(v => Math.round(v * 255));
    for (let i = 0; i <= n; i++) for (let k = 0; k < 3; k++) cd[i * 4 + k] = i < n ? px[k] : 20;
    const ct = new THREE.DataTexture(cd, W, H); ct.colorSpace = THREE.SRGBColorSpace; ct.magFilter = ct.minFilter = THREE.NearestFilter; ct.needsUpdate = true;
    mat.color.set(0xffffff); mat.map = ct; made.push(ct);
  }
  made.push(geo, tex, mat);
  const mesh = new THREE.Mesh(geo, mat); mesh.matrixAutoUpdate = false; return mesh;
}

function convertMaterial(m, made, painted) {
  if (!m || m.visible === false) return null;
  if (m.userData.photoMat) return m.userData.photoMat;                             // the live material is a shader the tracer cannot read: its plain stand-in
  if (m.isShaderMaterial || m.isRawShaderMaterial || m.isPointsMaterial || m.isLineBasicMaterial || m.isSpriteMaterial) return null;
  if (m.userData.noPhoto) return null;                                             // fakes for the live view (contact shadows): the path tracer makes the real ones
  if (m.transparent && (m.opacity < .04 || m.blending === THREE.AdditiveBlending)) return null;   // glows and haze cards: real light replaces them
  if (m.isMeshBasicMaterial) {                                                                  // unlit = a light source (lamps, screens)
    const e = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 1, metalness: 0, emissive: m.color.clone(), emissiveIntensity: painted ? 1 : LAMP_GAIN, emissiveMap: m.map || null, vertexColors: m.vertexColors, side: m.side });
    made.push(e); return e;
  }
  if (m.userData.photoCoat) return m;                                              // the floor finish over its mirror: see-through in the live view's own share
  if (m.isMeshStandardMaterial && m.transparent && m.opacity < 1) {                            // see-through glass (windows, lenses): the live view
    let g = m._photoGlass;                                                                      // fakes it with opacity; the photo refracts for real
    if (!g) { g = new THREE.MeshPhysicalMaterial({ color: m.color.clone().lerp(new THREE.Color(1, 1, 1), .35), map: m.map, normalMap: m.normalMap, roughness: Math.min(m.roughness, .05),
      metalness: 0, transmission: 1, ior: 1.5, thickness: 0, side: THREE.DoubleSide, clearcoat: m.clearcoat || 0 });   // double sided + no thickness = thin pane (Lloyd 11:09: "Glass transmission?")
      m._photoGlass = g; made.push(g) }
    return g;
  }
  return m;                                                                                     // standard / physical: the tracer reads them as they are
}

// Compressed car models (KHR_mesh_quantization: 16-bit normalised, interleaved positions and normals; Skyline, Aventador) are
// unpacked to plain 32-bit floats. The tracer merges every mesh into one buffer typed like whichever mesh sorts first; when a
// quantised one came first, the whole garage was squeezed into 16-bit -1..1 and the photo traced black (Lloyd's Samsung, 08:14).
const FLAT_ATTRS = ['position', 'normal', 'uv', 'tangent', 'color'];
function flatGeo(g, cache, made) {
  if (cache.has(g)) return cache.get(g);
  const plain = g.attributes.normal && FLAT_ATTRS.every(k => { const a = g.attributes[k]; return !a || (!a.isInterleavedBufferAttribute && !a.normalized && a.array instanceof Float32Array && (k !== 'color' || a.itemSize === 4)) }) && !Object.keys(g.morphAttributes).length;
  if (plain) { cache.set(g, g); return g }
  const f = new THREE.BufferGeometry();
  for (const k of FLAT_ATTRS) { const a = g.attributes[k]; if (!a) continue;
    const n = a.count, s = k === 'color' ? 4 : a.itemSize, rgb = a.itemSize === 3, out = new Float32Array(n * s);   // colours always four wide: the tracer lays every mesh's in one list
    for (let i = 0; i < n; i++) { out[i * s] = a.getX(i); if (s > 1) out[i * s + 1] = a.getY(i); if (s > 2) out[i * s + 2] = a.getZ(i); if (s > 3) out[i * s + 3] = rgb ? 1 : a.getW(i) }   // get* undoes the normalisation
    f.setAttribute(k, new THREE.BufferAttribute(out, s)) }
  if (g.index) f.setIndex(g.index.clone());            // own copy: disposing the photo must not free the live mesh's buffer
  for (const gr of g.groups) f.addGroup(gr.start, gr.count, gr.materialIndex);
  if (!f.attributes.normal) f.computeVertexNormals();   // the street has none: without a direction the denoise divides by zero and paints it black
  cache.set(g, f); made.push(f); return f;
}

// An InstancedMesh with no colour per instance (the cables and backing panels of the dots) is plain hardware: merged into one mesh with
// its own material (userData.photoMat when the live material is a shader the tracer cannot read), never an emitter.
function staticInstances(im, made) {
  const n = im.count; if (!n) return null;
  const mat = im.userData.photoMat || convertMaterial(Array.isArray(im.material) ? im.material[0] : im.material, made); if (!mat) return null;
  let g0 = im.geometry.index ? im.geometry.toNonIndexed() : im.geometry.clone();
  for (const k of Object.keys(g0.attributes)) if (k !== 'position' && k !== 'normal') g0.deleteAttribute(k);
  const m = new THREE.Matrix4(), geos = [];
  for (let i = 0; i < n; i++) { im.getMatrixAt(i, m); m.premultiply(im.matrixWorld); const g = g0.clone(); g.applyMatrix4(m); geos.push(g) }
  const geo = mergeGeometries(geos); geos.forEach(g => g.dispose()); g0.dispose(); made.push(geo);
  const mesh = new THREE.Mesh(geo, mat); mesh.matrixAutoUpdate = false; return mesh;
}

// Build the frozen copy of what is on screen.
export function buildScene(S) {
  const ps = new THREE.Scene(), made = [], geoCache = new Map();
  ps.background = new THREE.Color(0x000000);
  const mirrorMat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0 }); mirrorMat.attenuationDistance = MIRROR_TAG; made.push(mirrorMat);
  S.updateMatrixWorld(true);
  S.traverseVisible(o => {
    if (o.isInstancedMesh) { const d = o.instanceColor ? dotsMesh(o, made) : staticInstances(o, made); if (d) ps.add(d); return }   // no per-instance colour = unlit hardware (dot cables, backing panels), not a light
    if (o.isReflector) { let mm = mirrorMat; if (o.userData.photoRough) { mm = mirrorMat.clone(); mm.attenuationDistance = MIRROR_TAG; mm.roughness = o.userData.photoRough; mm.color.copy(o.material.uniforms.color.value); made.push(mm) }   // the floor: as rough and as dim as the live view draws it
      const k = new THREE.Mesh(flatGeo(o.geometry, geoCache, made), mm); k.matrixAutoUpdate = false; k.matrix.copy(o.matrixWorld); ps.add(k); return }   // the live mirror is a shader the tracer cannot read
    if (o.isMesh) {
      let up = o; while (up && up.name !== 'street') up = up.parent;
      if (o.material.userData && o.material.userData.led && o.geometry.attributes.color) {                  // neon flex sleeve: its light is the run's vertex colours, shown as one even glow
        const a = o.geometry.attributes.color, c = new THREE.Color(0, 0, 0), k = o.material.userData.led.value / a.count;
        for (let i = 0; i < a.count; i++) { c.r += a.getX(i) * k; c.g += a.getY(i) * k; c.b += a.getZ(i) * k }
        const mx = Math.max(c.r, c.g, c.b, 1e-6), e = new THREE.MeshStandardMaterial({ color: o.material.color.clone(), roughness: o.material.roughness, metalness: 0, emissive: c.multiplyScalar(1 / mx), emissiveIntensity: Math.min(mx * DOT_GAIN, LAMP_GAIN), side: o.material.side });
        const g = flatGeo(o.geometry, geoCache, made), n = new THREE.Mesh(g, e); made.push(e); n.matrixAutoUpdate = false; n.matrix.copy(o.matrixWorld); ps.add(n); return;
      }
      const mats = Array.isArray(o.material) ? o.material.map(m => convertMaterial(m, made, !!up)) : convertMaterial(o.material, made, !!up);
      if (!mats || Array.isArray(mats) && mats.every(m => !m)) return;
      const mm = Array.isArray(mats) ? mats.map(m => m || new THREE.MeshBasicMaterial({ visible: false })) : mats;
      const k = new THREE.Mesh(flatGeo(o.geometry, geoCache, made), mm); k.matrixAutoUpdate = false; k.matrix.copy(o.matrixWorld); ps.add(k); return;
    }
    if (o.isRectAreaLight || o.isSpotLight || o.isPointLight || o.isDirectionalLight) {
      const l = o.clone(false); l.matrixAutoUpdate = false; l.matrix.copy(o.matrixWorld);
      if (o.target) { const t = new THREE.Object3D(); t.position.setFromMatrixPosition(o.target.matrixWorld); ps.add(t); l.target = t }
      ps.add(l);
    }
  });
  let ui = 0; ps.traverse(o => { if (o.isMesh) o.uuid = 'm' + String(ui++).padStart(6, '0') });   // the tracer merges meshes in uuid order: fixed ids make every build the same
  ps.updateMatrixWorld(true);
  return { scene: ps, made };
}

// Start a render. Returns a controller; the caller drives tick() once per animation frame.
const _pc = document.createElement('canvas'); _pc.width = _pc.height = 32;
export function canvasMean(src) { const x = _pc.getContext('2d', { willReadFrequently: true }); x.clearRect(0, 0, 32, 32); x.drawImage(src, 0, 0, 32, 32);
  const d = x.getImageData(0, 0, 32, 32).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += .2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2]; return s / 1024 }
// the GPU facts that decide whether the tracer can run, for the console and window.__photoDiag (read on the real phone)
export function gpuDiag(R) { const gl = R.getContext(), di = gl.getExtension('WEBGL_debug_renderer_info');
  return { gpu: di ? gl.getParameter(di.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER), maxTex: gl.getParameter(gl.MAX_TEXTURE_SIZE), units: gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS),
    fragUniforms: gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS), floatBuf: !!gl.getExtension('EXT_color_buffer_float'), floatLinear: !!gl.getExtension('OES_texture_float_linear'), floatBlend: !!gl.getExtension('EXT_float_blend'),
    highp: (gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT) || {}).precision || 0 } }
// pt.dispose() frees its render targets but not the tracing material's data: scene BVH, vertex attributes, material table,
// texture stack, lights (~250 MB on GPU for the Skyline garage). Without this each photo leaked that much, and after a few the
// page lost its GPU ("needs a newer phone"). Everything with a dispose() hanging off the material's uniforms is freed here.
function freeTracer(pt) {
  const seen = new Set();
  const free = (v, d) => { if (!v || typeof v !== 'object' || seen.has(v) || v.isObject3D || v.isWebGLRenderer) return; seen.add(v);
    if (typeof v.dispose === 'function') { try { v.dispose() } catch (e) {} }
    if (d < 2 && !v.isTexture && !v.isRenderTarget && !ArrayBuffer.isView(v)) for (const k of Object.keys(v)) free(v[k], d + 1) };
  const M = pt._pathTracer && pt._pathTracer.material;
  if (M) { for (const u of Object.values(M.uniforms || {})) free(u && u.value, 0); M.dispose() }
}
export async function start({ S, C, R, phone, onFail }) {
  const gl = R.getContext();
  if (!R.capabilities.isWebGL2 || !gl.getExtension('EXT_color_buffer_float')) throw new Error('nogpu');
  const { scene, made } = buildScene(S);
  const cam = C.clone(); cam.matrixAutoUpdate = false; cam.matrix.copy(C.matrixWorld); cam.updateMatrixWorld(true); cam.updateProjectionMatrix();
  const pt = new WebGLPathTracer(R); photoShader(pt._pathTracer.material);
  pt.textureSize.set(phone ? 512 : 1024, phone ? 512 : 1024);
  pt.tiles.set(phone ? 3 : 2, phone ? 3 : 2);
  pt.bounces = phone ? 3 : 5;
  pt.transmissiveBounces = phone ? 4 : 8;
  pt.filterGlossyFactor = phone ? 1 : .75;   // blurs glossy bounces off small bright sources: the main source of the speckle
  pt.minSamples = 2; pt.renderDelay = 0; pt.fadeDuration = 400;
  pt.dynamicLowRes = false; pt.rasterizeScene = true;
  pt.rasterizeSceneCallback = () => R.render(S, C);
  // an edge-keeping denoise on the way to the screen: phones stop at fewer samples, so grain on glossy paint is cleaned up
  const VQ = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
  const rt = () => { const t = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); made.push(t); return t };
  const gdT = rt(), alT = rt(), ffT = rt(), aT = [rt(), rt()];
  const ffM = new THREE.ShaderMaterial({ uniforms: { map: { value: null }, alb: { value: alT.texture }, px: { value: new THREE.Vector2() } }, vertexShader: VQ, fragmentShader: FF_FRAG, depthTest: false, depthWrite: false });
  const atM = new THREE.ShaderMaterial({ uniforms: { col: { value: null }, gd: { value: gdT.texture }, px: { value: new THREE.Vector2() }, stepW: { value: 1 }, phiL: { value: 1 } }, vertexShader: VQ, fragmentShader: DN_ATROUS, depthTest: false, depthWrite: false });
  const outM = new THREE.ShaderMaterial({ uniforms: { map: { value: null }, alb: { value: alT.texture }, gain: { value: 1 }, opacity: { value: 1 } }, vertexShader: VQ, fragmentShader: DN_OUT, transparent: true, depthTest: false, depthWrite: false });
  const nzM = new THREE.ShaderMaterial({ vertexShader: NZ_VERT, fragmentShader: NZ_FRAG, side: THREE.DoubleSide });
  const ffQ = new FullScreenQuad(ffM), atQ = new FullScreenQuad(atM), outQ = new FullScreenQuad(outM); made.push(ffM, atM, outM, nzM);
  const alS = albedoScene(scene, made);
  let gw = 0, gh = 0, lastS = -1, den = null;
  const guides = (renderer, w, h) => { if (w === gw && h === gh) return; gw = w; gh = h;          // normal+depth and surface colour, once per size
    for (const t of [gdT, alT, ffT, ...aT]) t.setSize(w, h);
    const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(); renderer.setClearColor(0x000000, 0);
    scene.overrideMaterial = nzM; renderer.setRenderTarget(gdT); renderer.clear(); renderer.render(scene, cam); scene.overrideMaterial = null;
    renderer.setRenderTarget(alT); renderer.clear(); renderer.render(alS, cam); renderer.setClearColor(cc, ca); lastS = -1 };
  pt.renderToCanvasCallback = (target, renderer, quad) => { const ac = renderer.autoClear; renderer.autoClear = false;
    const w = target.width, h = target.height, prev = renderer.getRenderTarget(); guides(renderer, w, h);
    const s = Math.floor(pt.samples);
    if (s !== lastS) { lastS = s;                                                                    // filter once per whole sample, reuse in between
      ffM.uniforms.map.value = target.texture; ffM.uniforms.px.value.set(1 / w, 1 / h); renderer.setRenderTarget(ffT); ffQ.render(renderer);
      let src = ffT; atM.uniforms.px.value.set(1 / w, 1 / h);
      const loose = Math.max(1, 6 / Math.sqrt(Math.max(1, s)));                                    // few samples: wider light tolerance
      for (let i = 0; i < 5; i++) { const dst = aT[i & 1]; atM.uniforms.col.value = src.texture; atM.uniforms.stepW.value = 1 << i; atM.uniforms.phiL.value = loose * Math.pow(.55, i);
        renderer.setRenderTarget(dst); atQ.render(renderer); src = dst }
      den = src }
    renderer.setRenderTarget(prev); outM.uniforms.map.value = den.texture; outM.uniforms.opacity.value = quad.material.opacity; outQ.render(renderer);
    renderer.autoClear = ac };                  // until the first clean samples: the live view, then it fades over
  const sz = R.getDrawingBufferSize(new THREE.Vector2()), budget = phone ? 0.9e6 : 2.4e6;
  pt.renderScale = Math.min(1, Math.sqrt(budget / (sz.x * sz.y)));
  const lost = e => { e.preventDefault(); onFail && onFail('lost') };
  R.domElement.addEventListener('webglcontextlost', lost);
  pt.setScene(scene, cam);
  return {
    pt,
    get samples() { return pt.samples },
    get compiling() { return pt.isCompiling },
    tick() { pt.renderSample() },
    // the drawing buffer is cleared after every frame, so draw (without adding a sample) and read in the same task
    // what the visitor actually sees: draw one frame and shrink the canvas to 32 x 32 in the same task. Returns mean brightness
    // 0-255. A phone GPU that runs the tracer but hands back black (Lloyd's Samsung, 2026-12-12) is caught here, not by eye.
    probe() { const p = pt.pausePathTracing; pt.pausePathTracing = true; pt.renderSample(); const m = canvasMean(R.domElement); pt.pausePathTracing = p; return m },
    snapshot(type = 'image/jpeg', q = .92) { const p = pt.pausePathTracing; pt.pausePathTracing = true; pt.renderSample(); const url = R.domElement.toDataURL(type, q); pt.pausePathTracing = p; return url },
    pause(v) { pt.pausePathTracing = v },
    // the trace has no ambient bounce, glow cards or spill textures the live view fakes, so it lands darker; the page measures
    // both and sets an exposure so the photo is as bright as the picture the visitor was looking at (Lloyd 2026-12-12)
    get gain() { return outM.uniforms.gain.value },
    setGain(g) { outM.uniforms.gain.value = g },
    // Closing Photo frees the tracer at once, even mid-compile: the page's R.compileAsync (index.html) lets a disposed material
    // leave its wait, so the pending polls end quietly (to-do item 6). Waiting for the compile before freeing was tried and
    // dropped: it only held the tracer's GPU memory longer (the first build takes 40-110 s on Windows either way, 2026-12-15).
    dispose() {
      R.domElement.removeEventListener('webglcontextlost', lost);
      R.setRenderTarget(null);
      // pt.dispose() in three-gpu-pathtracer 0.0.23 reads this._renderQuad, which does not exist (the quad is _quad), so it
      // threw before freeing anything: both tracers' float targets leaked on every photo (Codex). Its parts are freed here.
      const free = () => { let bad = 0; const f = g => { try { g() } catch (e) { bad++ } };
        f(() => freeTracer(pt)); f(() => { pt._quad.dispose(); pt._quad.material.dispose() }); f(() => pt._pathTracer.dispose()); f(() => pt._lowResPathTracer.dispose()); f(() => pt._lowResPathTracer.material.dispose());
        f(() => pt._pathTracer._blendQuad.material.dispose()); f(() => pt._lowResPathTracer._blendQuad.material.dispose());   // FullScreenQuad.dispose() frees only its geometry (Codex 3rd pass)
        for (const x of made) f(() => x.dispose());
        const c = globalThis.__photoFreed || (globalThis.__photoFreed = { n: 0, bad: 0 }); c.n++; c.bad += bad };   // test hook: frees run and how many steps threw
      free();
    },
  };
}

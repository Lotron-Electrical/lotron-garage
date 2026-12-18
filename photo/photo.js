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
// a NaN or infinite pixel from the trace is made black here: the a-trous passes below weight every tap by its own value, so one
// NaN spread into a ~60-120 px square (r34 film 2026-12-15: black and speckled squares on the car in 1 frame in 3)
// tested on the bits: the D3D compiler behind ANGLE drops isnan()/isinf() as always false (fast math), so they caught nothing
bool nf(float x){ return (floatBitsToUint(x) & 0x7f800000u) == 0x7f800000u; }
bool nf3(vec3 c){ return nf(c.r) || nf(c.g) || nf(c.b); }
// a trace pixel can come back slightly negative (-0.26 .. -1.3 after the albedo divide, 19 Dec 2026, 32 of 518,400 pixels): light is never
// negative, and a negative luminance drove the a-trous light weight's denominator to zero or below (exp -> inf, inf/inf -> NaN, a 125 px square)
vec3 ok(vec3 c){ return nf3(c) ? vec3(0.) : max(c, vec3(0.)); }
vec3 T(vec2 uv){ return ok(texture2D(map, uv).rgb); }
void main(){
  vec4 c = texture2D(map, vUv); c.rgb = ok(c.rgb); if (nf(c.a)) c.a = 1.;
  float v0=L(T(vUv+px*vec2(-1,-1))), v1=L(T(vUv+px*vec2(0,-1))), v2=L(T(vUv+px*vec2(1,-1))),
        v3=L(T(vUv+px*vec2(-1,0))),  v4=L(c.rgb),               v5=L(T(vUv+px*vec2(1,0))),
        v6=L(T(vUv+px*vec2(-1,1))),  v7=L(T(vUv+px*vec2(0,1))),  v8=L(T(vUv+px*vec2(1,1)));
  float l = v4;
  SW(v1,v2) SW(v4,v5) SW(v7,v8) SW(v0,v1) SW(v3,v4) SW(v6,v7) SW(v1,v2) SW(v4,v5) SW(v7,v8)
  SW(v0,v3) SW(v5,v8) SW(v4,v7) SW(v3,v6) SW(v1,v4) SW(v2,v5) SW(v4,v7) SW(v4,v2) SW(v6,v4) SW(v4,v2)   // median of 9 lands in v4
  float cap = v4 * ${FF_K.toFixed(2)} + ${FF_FLOOR.toFixed(3)};
  gl_FragColor = vec4((l > cap ? c.rgb * (cap / l) : c.rgb) / max(texture2D(alb, vUv).rgb, vec3(.03)), c.a);   // light only: texture comes back in DN_OUT
}`;
// Guided denoise (Lloyd 10:49: "it looked a bit speckly instead of fully hyper realistic"). Edge-avoiding a-trous wavelet
// filter (Dammertz 2010, the spatial half of SVGF): five 5x5 passes at growing steps, each tap weighted by how alike its
// surface is (normal, depth: rendered once by raster) and how alike its light is. Texture detail survives because the
// filter works on light alone (colour divided by the surface's own colour, multiplied back at the end).
const DN_ATROUS = `uniform sampler2D col, gd; uniform vec2 px; uniform float stepW, phiL; varying vec2 vUv;
bool nf(float x){ return (floatBitsToUint(x) & 0x7f800000u) == 0x7f800000u; }
float L(vec3 c){ return dot(c, vec3(.2126, .7152, .0722)); }
float kern(int i){ i = i < 0 ? -i : i; return i == 0 ? .375 : (i == 1 ? .25 : .0625); }
void main(){
  vec4 c0 = texture2D(col, vUv), g0 = texture2D(gd, vUv);
  if (nf(c0.r) || nf(c0.g) || nf(c0.b)) c0.rgb = vec3(0.);
  c0.rgb = max(c0.rgb, vec3(0.));
  if (nf(g0.x) || nf(g0.y) || nf(g0.z) || nf(g0.w)) { gl_FragColor = c0; return; }   // no guide here: keep the pixel as it is
  float l0 = L(c0.rgb);
  vec3 sum = vec3(0.); float ws = 0.;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 uv = vUv + vec2(float(i), float(j)) * px * stepW;
    vec4 c = texture2D(col, uv), g = texture2D(gd, uv); if (nf(c.r) || nf(c.g) || nf(c.b) || nf(g.x) || nf(g.y) || nf(g.z) || nf(g.w)) continue; c.rgb = max(c.rgb, vec3(0.)); float l = L(c.rgb);
    float wn = pow(max(0., dot(g0.xyz, g.xyz)), 64.);
    float wz = (g0.w <= 0. || g.w <= 0.) ? ((g0.w <= 0. && g.w <= 0.) ? 1. : 0.) : exp(-abs(g0.w - g.w) / (g0.w * .015 * stepW + 1e-3));
    float wl = exp(-abs(l0 - l) / (phiL * (l0 + l) * .5 + 1e-3));
    float w = kern(i) * kern(j) * wn * wz * wl; sum += c.rgb * w; ws += w;
  }
  vec3 o = sum / max(ws, 1e-6);
  gl_FragColor = vec4(nf(o.r) || nf(o.g) || nf(o.b) ? c0.rgb : o, c0.a);   // last guard: never hand a NaN to the next pass
}`;
// hz: the live view's own haze for this camera (the page's HazePass target: rgb = light scattered toward the eye, a = what of the
// surface still shows through). The tracer has no volume, so the film lays the page's haze over the traced room the way the
// live view does (Lloyd 2026-12-14 setup: haze Heavy). hzOn 0 = no haze (photo mode, unchanged).
const DN_OUT = `uniform sampler2D map, alb, hz, gd; uniform float gain, opacity, hzOn, hzK, glK; uniform vec2 res; varying vec2 vUv;
vec3 litAt(vec2 uv){ return texture2D(map, uv).rgb * max(texture2D(alb, uv).rgb, vec3(.03)) * gain; }
vec3 halo(vec2 uv, float pxr){ vec3 g = vec3(0.); float ws = 0.;   // a smooth disc blur (golden-angle spiral, centre-weighted) of what is brighter than the room's own light
  for (int i = 0; i < 40; i++) { float f = (float(i) + .5) / 40.; float an = float(i) * 2.399963; float rad = sqrt(f) * pxr / res.y; float w = exp(-f * 3.);
    vec2 o = vec2(cos(an) * res.y / res.x, sin(an)) * rad; vec2 u2 = uv + o; if (texture2D(gd, u2).y < -.3) g += max(litAt(u2) - vec3(.8), vec3(0.)) * w; ws += w; }   // only the ceiling (surfaces facing down) feeds the haze glow: the dots, not the car's chrome
  return g / ws; }
void main(){
  vec3 lit = litAt(vUv);
  // glK: light scattered by the haze around every lit dot, a soft coloured halo of the dot's own colour (the live sim's glow; the tracer has no volume).
  // Rings of taps at 6, 14, 30 and 60 px of a 960 px tall frame, only what is brighter than the room's own light counts.
  vec3 gl = vec3(0.);
  if (glK > 0. && hzOn > .5) { float sc = res.y / 960.; gl = (halo(vUv, 22. * sc) + halo(vUv, 70. * sc) * .7) * glK; }
  if (hzOn > .5) { vec4 h = texture2D(hz, vUv); lit = lit * h.a + h.rgb * hzK; }   // hzK: the film's own haze strength (window.__filmHazeK), 1 = the page's; gain already brings the trace to the live view's units
  lit += gl;
  gl_FragColor = vec4(lit, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.a = opacity;
}`;
const NZ_VERT = 'varying vec3 vN; varying float vZ; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vZ = -mv.z; gl_Position = projectionMatrix * mv; }';
const NZ_FRAG = 'varying vec3 vN; varying float vZ; void main(){ vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; gl_FragColor = vec4(n, vZ); }';
// the surface colour of everything in the photo scene, unlit: lights and glass count as white so they pass straight through
function albedoScene(ps, made) {
  const sc = new THREE.Scene(), cache = new Map();
  const conv = m => { if (!m || m.visible === false) return m; if (cache.has(m)) return cache.get(m);
    const lit = (m.emissiveIntensity > 0 && (m.emissiveMap || (m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) > 0))) || m.transmission > 0;
    const b = new THREE.MeshBasicMaterial({ color: lit || !m.color ? 0xffffff : m.color, map: lit ? null : m.map || null, alphaTest: m.alphaTest || 0, side: THREE.DoubleSide, toneMapped: false });   // alphaTest: cut-out leaves stay cut out
    cache.set(m, b); made.push(b); return b };
  ps.traverse(o => { if (!o.isMesh) return; const k = new THREE.Mesh(o.geometry, Array.isArray(o.material) ? o.material.map(conv) : conv(o.material));
    k.matrixAutoUpdate = false; k.matrix.copy(o.matrix); sc.add(k) });
  sc.updateMatrixWorld(true); return sc;
}
const DOT_GAIN = 1.6;          // emissive strength of the dots relative to their live colour (tuned against the raster view)
const LAMP_GAIN = 3;           // car lamps and other unlit (Basic) surfaces become emitters this bright

// Every pixel dot (an InstancedMesh, one colour per dot) becomes one merged mesh. Emission cannot come from vertex colours in
// the tracer, so each dot's UVs point at its own texel of a small colour texture used as the emissive map.
function dotsMesh(im, made) {
  const n = im.count; if (!n) return null;
  let g0 = im.geometry.index ? im.geometry.toNonIndexed() : im.geometry.clone();
  if (window.__filmDotKeep > 1) {      // film on the PC only (FILM_PC_LITE): keep every triangle of the lit lens and one in k of the black housing. The 2438 dots are 2.34 M of the scene's 2.52 M triangles and their BVH and vertex data overran the 8 GB card (GL_OUT_OF_MEMORY, 'gpu lost'); thinning the lens as well drew each dot as a speckled blob (Lloyd 2026-12-19 07:47 'the ceiling is all grainy')
    const k = window.__filmDotKeep, ng = new THREE.BufferGeometry(), body = g0.attributes.pxBody, tri = g0.attributes.position.count / 3, keep = [];
    for (let t = 0, nb = 0; t < tri; t++) { const isBody = body && body.getX(t * 3) > .5; if (!isBody || nb++ % k === 0) keep.push(t) }
    for (const [name, a0] of Object.entries(g0.attributes)) { const sz = a0.itemSize, out = new Float32Array(keep.length * 3 * sz); let o = 0;
      for (const t of keep) for (let v = 0; v < 3; v++) for (let c = 0; c < sz; c++) out[o++] = a0.array[(t * 3 + v) * sz + c];
      ng.setAttribute(name, new THREE.BufferAttribute(out, sz)) }
    g0.dispose(); g0 = ng }
  const bodyA = g0.attributes.pxBody;                                                      // 1 = the housing, 0 = the lens: only the lens gives light (2026-12-18 film frames: the whole housing glowed, so each dot traced as a lumpy shield with ears, not a round dome)
  for (const k of Object.keys(g0.attributes)) if (k !== 'position' && k !== 'normal') g0.deleteAttribute(k);
  const W = Math.ceil(Math.sqrt(n + 1)), H = Math.ceil((n + 1) / W), data = new Uint8Array(W * H * 4).fill(255);
  data.set([0, 0, 0, 255], n * 4);                                                         // one spare texel, black: the housing's emissive
  const col = new THREE.Color(), c = new THREE.Color();
  // each dot's colour into its texel, scaled by the brightest dot (the material's emissive strength carries that scale);
  // run once at build and again by refresh() for every film frame, so a moving show re-lights the same traced scene
  const fill = () => { let mx = 1e-6;
    for (let i = 0; i < n; i++) { if (im.instanceColor) im.getColorAt(i, col); else col.setRGB(1, 1, 1); mx = Math.max(mx, col.r, col.g, col.b) }
    for (let i = 0; i < n; i++) { if (im.instanceColor) im.getColorAt(i, c); else c.setRGB(1, 1, 1); c.multiplyScalar(1 / mx).convertLinearToSRGB();
      data[i * 4] = Math.round(c.r * 255); data[i * 4 + 1] = Math.round(c.g * 255); data[i * 4 + 2] = Math.round(c.b * 255) }
    return mx };
  const mx = fill();
  const m = new THREE.Matrix4(), vc = g0.attributes.position.count, geos = [];
  for (let i = 0; i < n; i++) {
    im.getMatrixAt(i, m); m.premultiply(im.matrixWorld);
    const g = g0.clone(); g.applyMatrix4(m);
    const u = ((i % W) + .5) / W, v = (Math.floor(i / W) + .5) / H, uv = new Float32Array(vc * 2), ub = ((n % W) + .5) / W, vb = (Math.floor(n / W) + .5) / H;
    for (let k = 0; k < vc; k++) { const body = bodyA && bodyA.getX(k) > .5; uv[2 * k] = body ? ub : u; uv[2 * k + 1] = body ? vb : v }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geos.push(g);
  }
  const geo = mergeGeometries(geos); geos.forEach(g => g.dispose()); g0.dispose();
  const tex = new THREE.DataTexture(data, W, H); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.needsUpdate = true;
  const src = Array.isArray(im.material) ? im.material[0] : im.material;
  const mat = new THREE.MeshStandardMaterial({ color: 0x0b0b0b, roughness: src.roughness ?? .6, metalness: 0, emissive: 0xffffff, emissiveIntensity: mx * DOT_GAIN, emissiveMap: tex });
  made.push(geo, tex, mat);
  const mesh = new THREE.Mesh(geo, mat); mesh.matrixAutoUpdate = false;
  mesh.userData.relight = () => { mat.emissiveIntensity = fill() * DOT_GAIN; tex.needsUpdate = true };
  return mesh;
}

function convertMaterial(m, made) {
  if (!m || m.visible === false) return null;
  if (m.isShaderMaterial && m.uniforms && m.uniforms.tDiffuse) {                                  // a Reflector (the wall mirror, the floor mirror): the live view's planar copy is a shader the tracer cannot read, so it traced as nothing (a flat dark panel, Lloyd 2026-12-18 19:50 "it didn't look like the mirror was reflecting"). In the trace it is a real mirror: polished metal in the Reflector's own tint
    const t = m.uniforms.color && m.uniforms.color.value, mm = new THREE.MeshStandardMaterial({ color: t ? t.clone() : new THREE.Color(0xb4b8bc), metalness: 1, roughness: .02, side: m.side });
    made.push(mm); return mm }
  if (m.isShaderMaterial || m.isRawShaderMaterial || m.isPointsMaterial || m.isLineBasicMaterial || m.isSpriteMaterial) return null;
  if (m.userData.noPhoto) return null;                                             // fakes for the live view (contact shadows): the path tracer makes the real ones
  if (m.transparent && (m.opacity < .04 || m.blending === THREE.AdditiveBlending)) return null;   // glows and haze cards: real light replaces them
  if (m.isMeshBasicMaterial) {                                                                  // unlit = a light source (lamps, screens)
    const e = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 1, metalness: 0, emissive: m.color.clone(), emissiveIntensity: LAMP_GAIN, emissiveMap: m.map || null, side: m.side });
    e.userData.relight = () => e.emissive.copy(m.color);                                        // a film frame follows the live colour
    made.push(e); return e;
  }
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
  const plain = FLAT_ATTRS.every(k => { const a = g.attributes[k]; return !a || (!a.isInterleavedBufferAttribute && !a.normalized && a.array instanceof Float32Array) }) && !Object.keys(g.morphAttributes).length;
  if (plain) { cache.set(g, g); return g }
  const f = new THREE.BufferGeometry();
  for (const k of FLAT_ATTRS) { const a = g.attributes[k]; if (!a) continue;
    const n = a.count, s = a.itemSize, out = new Float32Array(n * s);
    for (let i = 0; i < n; i++) { out[i * s] = a.getX(i); if (s > 1) out[i * s + 1] = a.getY(i); if (s > 2) out[i * s + 2] = a.getZ(i); if (s > 3) out[i * s + 3] = a.getW(i) }   // get* undoes the normalisation
    f.setAttribute(k, new THREE.BufferAttribute(out, s)) }
  if (g.index) f.setIndex(g.index.clone());            // own copy: disposing the photo must not free the live mesh's buffer
  for (const gr of g.groups) f.addGroup(gr.start, gr.count, gr.materialIndex);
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
  S.updateMatrixWorld(true);
  S.traverseVisible(o => {
    if (o.isInstancedMesh) { const d = o.instanceColor ? dotsMesh(o, made) : staticInstances(o, made); if (d) ps.add(d); return }   // no per-instance colour = unlit hardware (dot cables, backing panels), not a light
    if (o.isMesh) {
      const mats = Array.isArray(o.material) ? o.material.map(m => convertMaterial(m, made)) : convertMaterial(o.material, made);
      if (!mats || Array.isArray(mats) && mats.every(m => !m)) return;
      const mm = Array.isArray(mats) ? mats.map(m => m || new THREE.MeshBasicMaterial({ visible: false })) : mats;
      const k = new THREE.Mesh(flatGeo(o.geometry, geoCache, made), mm); k.matrixAutoUpdate = false; k.matrix.copy(o.matrixWorld); ps.add(k); return;
    }
    if (o.isRectAreaLight || o.isSpotLight || o.isPointLight || o.isDirectionalLight) {
      const l = o.clone(false); l.matrixAutoUpdate = false; l.matrix.copy(o.matrixWorld);
      l.userData.relight = () => { l.color.copy(o.color); l.intensity = o.intensity };
      if (o.target) { const t = new THREE.Object3D(); t.position.setFromMatrixPosition(o.target.matrixWorld); ps.add(t); l.target = t }
      ps.add(l);
    }
  });
  for (const k of (S.userData.filmKey || [])) {      // film only (Lloyd 2026-12-19: the car was near black): soft box lights that exist in the trace and not in the live view
    if (k.spot) { const l = new THREE.SpotLight(k.color, k.intensity, 0, k.angle || .6, k.pen == null ? .9 : k.pen, 2); l.position.fromArray(k.pos); l.target.position.fromArray(k.at); l.target.updateMatrixWorld(); l.updateMatrixWorld(); ps.add(l); ps.add(l.target); continue }   // a spot has no body for a glossy surface to mirror: no white lamp streak in the floor
    const l = new THREE.RectAreaLight(k.color, k.intensity, k.w, k.h); l.position.fromArray(k.pos); l.lookAt(new THREE.Vector3().fromArray(k.at)); l.matrixAutoUpdate = false; l.updateMatrix(); ps.add(l) }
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
export async function start({ S, C, R, phone, onFail, film }) {
  const gl = R.getContext();
  if (!R.capabilities.isWebGL2 || !gl.getExtension('EXT_color_buffer_float')) throw new Error('nogpu');
  const { scene, made } = buildScene(S);
  const cam = C.clone(); cam.matrixAutoUpdate = false; cam.matrix.copy(C.matrixWorld); cam.updateMatrixWorld(true); cam.updateProjectionMatrix();
  const pt = new WebGLPathTracer(R);
  const TS = phone ? 512 : (film && window.__filmTex) || 1024; pt.textureSize.set(TS, TS);   // film on the PC: 512 keeps the tracer's textures inside the 8 GB card (GL_OUT_OF_MEMORY, 'gpu lost'); pods keep 1024
  pt.tiles.set(phone ? 3 : (film && window.__filmTiles) || 2, phone ? 3 : (film && window.__filmTiles) || 2);   // film: more, smaller tiles keep each GPU dispatch short (a long one makes the display driver reset the card, 'gpu lost')
  pt.bounces = phone ? 3 : 5;
  pt.transmissiveBounces = phone ? 4 : 8;
  pt.filterGlossyFactor = phone ? 1 : .75;   // blurs glossy bounces off small bright sources: the main source of the speckle
  pt.minSamples = 2; pt.renderDelay = 0; pt.fadeDuration = film ? 0 : 400;   // a film frame is pure trace: no fade from the raster view
  pt.dynamicLowRes = false; pt.rasterizeScene = true;
  pt.rasterizeSceneCallback = () => R.render(S, C);
  // an edge-keeping denoise on the way to the screen: phones stop at fewer samples, so grain on glossy paint is cleaned up
  const VQ = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
  const rt = () => { const t = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); made.push(t); return t };
  const gdT = rt(), alT = rt(), ffT = rt(), aT = [rt(), rt()];
  const ffM = new THREE.ShaderMaterial({ uniforms: { map: { value: null }, alb: { value: alT.texture }, px: { value: new THREE.Vector2() } }, vertexShader: VQ, fragmentShader: FF_FRAG, depthTest: false, depthWrite: false });
  const atM = new THREE.ShaderMaterial({ uniforms: { col: { value: null }, gd: { value: gdT.texture }, px: { value: new THREE.Vector2() }, stepW: { value: 1 }, phiL: { value: 1 } }, vertexShader: VQ, fragmentShader: DN_ATROUS, depthTest: false, depthWrite: false });
  const outM = new THREE.ShaderMaterial({ uniforms: { map: { value: null }, alb: { value: alT.texture }, gd: { value: gdT.texture }, gain: { value: 1 }, opacity: { value: 1 }, hz: { value: null }, hzOn: { value: 0 }, hzK: { value: 1 }, glK: { value: 0 }, res: { value: new THREE.Vector2(1, 1) } }, vertexShader: VQ, fragmentShader: DN_OUT, transparent: true, depthTest: false, depthWrite: false });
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
    renderer.setRenderTarget(prev); outM.uniforms.map.value = den.texture; outM.uniforms.res.value.set(gw, gh); outM.uniforms.opacity.value = quad.material.opacity; outQ.render(renderer);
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
    // film proof (FILM_DIAG): where the traced buffer and each filter stage hold a non-finite or huge value, and the biggest ones
    diag() {
      const h2f = h => { const e = (h >> 10) & 31, m = h & 1023, sg = h & 32768 ? -1 : 1; return e === 0 ? sg * m * 5.960464477539063e-8 : e === 31 ? (m ? NaN : sg * Infinity) : sg * (1 + m / 1024) * 2 ** (e - 15) };
      const stats = (t, name) => { const w = t.width, hh = t.height, half = t.texture.type === THREE.HalfFloatType;
        const b = half ? new Uint16Array(w * hh * 4) : new Float32Array(w * hh * 4); R.readRenderTargetPixels(t, 0, 0, w, hh, b);
        let bad = 0, mx = -1, at = null, neg = 0, mn = 1e9, nat = null; const big = [];
        for (let i = 0; i < w * hh; i++) { const r = half ? h2f(b[i * 4]) : b[i * 4], g = half ? h2f(b[i * 4 + 1]) : b[i * 4 + 1], bl = half ? h2f(b[i * 4 + 2]) : b[i * 4 + 2];
          if (!isFinite(r) || !isFinite(g) || !isFinite(bl)) { bad++; if (big.length < 6) big.push({ x: i % w, yTop: hh - 1 - Math.floor(i / w), v: [r, g, bl] }); continue }
          const l = .2126 * r + .7152 * g + .0722 * bl; if (l < 0) neg++; if (l < mn) { mn = l; nat = { x: i % w, yTop: hh - 1 - Math.floor(i / w), v: [r, g, bl] } } if (l > mx) { mx = l; at = { x: i % w, yTop: hh - 1 - Math.floor(i / w), v: [r, g, bl] } } }
        return { name, w, h: hh, type: half ? 'half' : 'float', nonFinite: bad, firstBad: big, maxLum: mx, maxAt: at, negLumPixels: neg, minLum: mn, minAt: nat } };
      const tg = pt._pathTracer && pt._pathTracer.target;
      return [tg ? stats(tg, 'trace') : { name: 'trace', missing: true }, stats(ffT, 'fireflyPass'), stats(aT[0], 'atrous-a'), stats(aT[1], 'atrous-b')]
    },
    pause(v) { pt.pausePathTracing = v },
    // the trace has no ambient bounce, glow cards or spill textures the live view fakes, so it lands darker; the page measures
    // both and sets an exposure so the photo is as bright as the picture the visitor was looking at (Lloyd 2026-12-12)
    get gain() { return outM.uniforms.gain.value },
    setGain(g) { outM.uniforms.gain.value = g },
    // Closing Photo frees the tracer at once, even mid-compile: the page's R.compileAsync (index.html) lets a disposed material
    // leave its wait, so the pending polls end quietly (to-do item 6). Waiting for the compile before freeing was tried and
    // dropped: it only held the tracer's GPU memory longer (the first build takes 40-110 s on Windows either way, 2026-12-15).
    // Film (Lloyd 2026-12-14 00:18: "a 1 minute raytraced render"): the room and car stand still, so one scene build (BVH) serves
    // every frame. refresh() takes the live camera and the live light colours (dots, lamps, lights) for the next frame and starts
    // a clean accumulation; nothing is rebuilt. setHaze() lays the page's own haze for this camera over the trace (null = none).
    refresh() {
      C.updateMatrixWorld(true); cam.matrix.copy(C.matrixWorld); cam.matrix.decompose(cam.position, cam.quaternion, cam.scale); cam.updateMatrixWorld(true);
      cam.fov = C.fov; cam.aspect = C.aspect; cam.near = C.near; cam.far = C.far; cam.zoom = C.zoom;
      if (C.view && C.view.enabled) cam.view = { ...C.view }; else cam.view = null; cam.updateProjectionMatrix();
      scene.traverse(o => { if (o.userData.relight) o.userData.relight();
        const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const m of ms) if (m && m.userData.relight) m.userData.relight() });
      pt.updateCamera(); pt.updateMaterials(); pt.updateLights();
      gw = gh = 0; lastS = -1; pt.reset();                                                       // guides follow the new camera
    },
    setHaze(tex) { outM.uniforms.hzK.value = window.__filmHazeK || 1; outM.uniforms.glK.value = window.__filmGlow || 0; outM.uniforms.res.value.set(gw, gh); outM.uniforms.hz.value = tex; outM.uniforms.hzOn.value = tex ? 1 : 0 },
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

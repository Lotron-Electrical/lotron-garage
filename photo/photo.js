// Ray-traced photo mode (Lloyd 2026-12-12: "I'm keen for the ray traced photo mode").
// The live garage stays a fast raster scene; this module is loaded only when the visitor taps Photo. It copies what is on
// screen right now (room, car, lights, the ceiling's current colours) into a plain scene the path tracer can read, then
// accumulates samples into the same canvas until the picture is clean. Real light: the dots light the room, the car's
// paint reflects the actual ceiling, shadows are soft because the sources have size.
import * as THREE from 'three';
import { WebGLPathTracer, DenoiseMaterial } from 'three-gpu-pathtracer';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Firefly pass (Joe's phone audit 2026-12-12: the saved photo was speckled on the paint, the floor and the reflections at the
// phone's 240 samples). Thousands of small bright dots are hard for a path tracer to hit, so a few paths that do hit one land
// as lone bright pixels. Each pixel is held to FF_K times the median brightness of its 3x3 neighbours (plus a small floor), then
// the edge-keeping denoise runs. A real edge has neighbours as bright as it, so edges and the dots themselves pass untouched.
const FF_K = 1.6, FF_FLOOR = .02;
const FF_FRAG = `uniform sampler2D map; uniform vec2 px; uniform float gain; varying vec2 vUv;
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
  gl_FragColor = vec4((l > cap ? c.rgb * (cap / l) : c.rgb) * gain, c.a);   // gain: exposure matched to the live view (see setGain)
}`;
const DOT_GAIN = 1.6;          // emissive strength of the dots relative to their live colour (tuned against the raster view)
const LAMP_GAIN = 3;           // car lamps and other unlit (Basic) surfaces become emitters this bright

// Every pixel dot (an InstancedMesh, one colour per dot) becomes one merged mesh. Emission cannot come from vertex colours in
// the tracer, so each dot's UVs point at its own texel of a small colour texture used as the emissive map.
function dotsMesh(im, made) {
  const n = im.count; if (!n) return null;
  let g0 = im.geometry.index ? im.geometry.toNonIndexed() : im.geometry.clone();
  for (const k of Object.keys(g0.attributes)) if (k !== 'position' && k !== 'normal') g0.deleteAttribute(k);
  const W = Math.ceil(Math.sqrt(n)), H = Math.ceil(n / W), data = new Uint8Array(W * H * 4).fill(255);
  const col = new THREE.Color(), cols = []; let mx = 1e-6;
  for (let i = 0; i < n; i++) { if (im.instanceColor) im.getColorAt(i, col); else col.setRGB(1, 1, 1); cols.push(col.clone()); mx = Math.max(mx, col.r, col.g, col.b) }
  const m = new THREE.Matrix4(), vc = g0.attributes.position.count, geos = [];
  for (let i = 0; i < n; i++) {
    im.getMatrixAt(i, m); m.premultiply(im.matrixWorld);
    const g = g0.clone(); g.applyMatrix4(m);
    const u = ((i % W) + .5) / W, v = (Math.floor(i / W) + .5) / H, uv = new Float32Array(vc * 2);
    for (let k = 0; k < vc; k++) { uv[2 * k] = u; uv[2 * k + 1] = v }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geos.push(g);
    const c = cols[i].clone().multiplyScalar(1 / mx).convertLinearToSRGB();
    data[i * 4] = Math.round(c.r * 255); data[i * 4 + 1] = Math.round(c.g * 255); data[i * 4 + 2] = Math.round(c.b * 255);
  }
  const geo = mergeGeometries(geos); geos.forEach(g => g.dispose()); g0.dispose();
  const tex = new THREE.DataTexture(data, W, H); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.needsUpdate = true;
  const src = Array.isArray(im.material) ? im.material[0] : im.material;
  const mat = new THREE.MeshStandardMaterial({ color: 0x0b0b0b, roughness: src.roughness ?? .6, metalness: 0, emissive: 0xffffff, emissiveIntensity: mx * DOT_GAIN, emissiveMap: tex });
  made.push(geo, tex, mat);
  const mesh = new THREE.Mesh(geo, mat); mesh.matrixAutoUpdate = false; return mesh;
}

function convertMaterial(m, made) {
  if (!m || m.visible === false) return null;
  if (m.isShaderMaterial || m.isRawShaderMaterial || m.isPointsMaterial || m.isLineBasicMaterial || m.isSpriteMaterial) return null;
  if (m.userData.noPhoto) return null;                                             // fakes for the live view (contact shadows): the path tracer makes the real ones
  if (m.transparent && (m.opacity < .04 || m.blending === THREE.AdditiveBlending)) return null;   // glows and haze cards: real light replaces them
  if (m.isMeshBasicMaterial) {                                                                  // unlit = a light source (lamps, screens)
    const e = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 1, metalness: 0, emissive: m.color.clone(), emissiveIntensity: LAMP_GAIN, emissiveMap: m.map || null, side: m.side });
    made.push(e); return e;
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

// Build the frozen copy of what is on screen.
export function buildScene(S) {
  const ps = new THREE.Scene(), made = [], geoCache = new Map();
  ps.background = new THREE.Color(0x000000);
  S.updateMatrixWorld(true);
  S.traverseVisible(o => {
    if (o.isInstancedMesh) { const d = dotsMesh(o, made); if (d) ps.add(d); return }
    if (o.isMesh) {
      const mats = Array.isArray(o.material) ? o.material.map(m => convertMaterial(m, made)) : convertMaterial(o.material, made);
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
  const pt = new WebGLPathTracer(R);
  pt.textureSize.set(phone ? 512 : 1024, phone ? 512 : 1024);
  pt.tiles.set(phone ? 3 : 2, phone ? 3 : 2);
  pt.bounces = phone ? 3 : 5;
  pt.transmissiveBounces = phone ? 4 : 8;
  pt.filterGlossyFactor = phone ? 1 : .75;   // blurs glossy bounces off small bright sources: the main source of the speckle
  pt.minSamples = 2; pt.renderDelay = 0; pt.fadeDuration = 400;
  pt.dynamicLowRes = false; pt.rasterizeScene = true;
  pt.rasterizeSceneCallback = () => R.render(S, C);
  // an edge-keeping denoise on the way to the screen: phones stop at fewer samples, so grain on glossy paint is cleaned up
  const dn = new DenoiseMaterial(); dn.sigma = phone ? 5 : 3; dn.threshold = phone ? .08 : .04; dn.kSigma = 1; dn.transparent = true; const dq = new FullScreenQuad(dn); made.push(dn);
  const ffM = new THREE.ShaderMaterial({ uniforms: { map: { value: null }, px: { value: new THREE.Vector2() }, gain: { value: 1 } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: FF_FRAG, depthTest: false, depthWrite: false });
  const ffQ = new FullScreenQuad(ffM), ffT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });made.push(ffM, ffT);
  pt.renderToCanvasCallback = (target, renderer, quad) => { const ac = renderer.autoClear; renderer.autoClear = false;
    const w = target.width, h = target.height; if (ffT.width !== w || ffT.height !== h) ffT.setSize(w, h);
    const prev = renderer.getRenderTarget(); ffM.uniforms.map.value = target.texture; ffM.uniforms.px.value.set(1 / w, 1 / h); renderer.setRenderTarget(ffT); ffQ.render(renderer); renderer.setRenderTarget(prev);
    dn.map = ffT.texture; dn.opacity = quad.material.opacity; dq.render(renderer); renderer.autoClear = ac };                  // until the first clean samples: the live view, then it fades over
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
    get gain() { return ffM.uniforms.gain.value },
    setGain(g) { ffM.uniforms.gain.value = g },
    dispose() {
      R.domElement.removeEventListener('webglcontextlost', lost);
      try { freeTracer(pt) } catch (e) {}
      try { pt.dispose() } catch (e) {}
      for (const x of made) try { x.dispose() } catch (e) {}
      R.setRenderTarget(null);
    },
  };
}

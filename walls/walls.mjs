// The far wall's big finishes, loaded only when one is chosen (Lloyd 2026-12-19: 21:15 "a cool feature wall could be a rock wall"; 22:04 "that's like
// a natural brick rock wall. I also want a more rocky one, like boulders"; 22:07 "a tropical fish aquarium as an option? Like, to replace one of the walls").
// stack.webp, boulder.webp and reef.bin are baked from the garage film's own models by tools/walls/bake.py.
// Everything is built in wall space: x across, y up, z into the room, the old wall face at z = 0; the page turns the group to the far wall.
import * as THREE from 'three';
const at = f => new URL(f, import.meta.url).href;
const cache = new Map(), once = (k, f) => { if (!cache.has(k)) cache.set(k, f().catch(e => { cache.delete(k); throw e })); return cache.get(k) };
const pic = async (f, srgb) => { const t = await new THREE.TextureLoader().loadAsync(at(f)); t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.userData.keep = 1; return t };
const get = async (f, kind) => { const r = await fetch(at(f)); if (!r.ok) throw new Error(f + ' ' + r.status); return r[kind]() };
const PW = 10.24, PH = 4.16;                     // metres one stone picture covers
const FRONT = { stack: .013, boulder: .035 };      // how far the proudest stone stood out in the film: here it stops at the wall face

export function load(kind) {
  return once(kind, async () => {
    if (kind === 'aquarium') { const [m, b] = await Promise.all([get('reef.json', 'json'), get('reef.bin', 'arrayBuffer')]); return reefData(m, b) }
    const [col, nrm, h] = await Promise.all([pic(kind + '-col.webp', true), pic(kind + '-nrm.webp'), new THREE.ImageLoader().loadAsync(at(kind + '-hgt.png'))]);
    const c = document.createElement('canvas'); c.width = h.width; c.height = h.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(h, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data, H = new Float32Array(c.width * c.height); for (let i = 0; i < H.length; i++) H[i] = d[i * 4] / 255 * .64 - .6 - FRONT[kind];
    return { kind, col, nrm, H, w: c.width, h: c.height };
  });
}
// depth of the stone at x, y (0 = the wall face, negative = further back), easing to the face at the floor, the ceiling and the side walls
export function depthAt(D, x, y, W, H) {
  const tri = v => { v = ((v % 2) + 2) % 2; return v > 1 ? 2 - v : v }, u = tri(x / PW + .5) * (D.w - 1), v = (1 - tri(y / PH)) * (D.h - 1), i = Math.min(D.w - 2, Math.floor(u)), j = Math.min(D.h - 2, Math.floor(v)), a = u - i, b = v - j, q = (p, r) => D.H[(j + r) * D.w + i + p];
  const e = Math.max(0, Math.min(1, Math.min(x + W / 2, W / 2 - x, y, H - y) / (D.kind === 'boulder' ? .3 : .02))), z = (q(0, 0) * (1 - a) + q(1, 0) * a) * (1 - b) + (q(0, 1) * (1 - a) + q(1, 1) * a) * b;
  return Math.min(0, z) * e * e * (3 - 2 * e);
}
export function stone(D, W, H) {
  const nx = Math.ceil(W / .045), ny = Math.ceil(H / .045), P = [], U = [], N = [], I = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const x = (i / nx - .5) * W, y = j / ny * H; P.push(x, y, depthAt(D, x, y, W, H)); U.push(x / PW + .5, y / PH); N.push(0, 0, 1) }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1; I.push(a, b, c, b, c + 1, c) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
  const m = new THREE.MeshStandardMaterial({ map: D.col, normalMap: D.nrm, roughness: .88, metalness: 0 }); m.userData.own = 1;      // flat normals on the relief: the picture carries the whole of the stone's shape
  const o = new THREE.Mesh(g, m); o.name = 'stone'; return o;
}

// ---- the reef tank
function reefData(m, b) {
  const un = p => { const q = new Uint16Array(b, p.at, p.n * 3), s = p.n * 6, wide = p.n > 65535, ib = wide ? 4 : 2, start = p.at + s, P = new Float32Array(p.n * 3), C = new Float32Array(p.n * 3);
    const idx = wide ? new Uint32Array(b.slice(start, start + p.f * 12)) : new Uint16Array(b.slice(start, start + p.f * 6)), cb = new Uint8Array(b, start + p.f * 3 * ib + (wide ? 0 : (4 - p.f * 6 % 4) % 4), p.n * 3);
    for (let i = 0; i < P.length; i++) { const k = i % 3; P[i] = p.lo[k] + (p.hi[k] - p.lo[k]) * q[i] / 65535; const c = cb[i] / 255; C[i] = c * c }
    return { P, C, I: idx } };
  return { m, parts: Object.fromEntries(m.parts.map(p => [p.name, un(p)])), kinds: Object.fromEntries(Object.entries(m.kinds).map(([k, p]) => [k, un(p)])) };
}
const geo = d => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(d.P, 3)); g.setAttribute('color', new THREE.BufferAttribute(d.C, 3)); g.setIndex(new THREE.BufferAttribute(d.I, 1)); return g };
// a narrow garage sees a window onto the reef: only the triangles inside it
function crop(d, x0, x1) { const I = []; for (let i = 0; i < d.I.length; i += 3) { const a = [0, 1, 2].map(k => d.P[d.I[i + k] * 3]); if (Math.min(...a) > x0 && Math.max(...a) < x1) I.push(d.I[i], d.I[i + 1], d.I[i + 2]) } return { P: d.P, C: d.C, I: new Uint32Array(I) } }
const RIPPLE = `float vh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); } float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(vh(i), vh(i + vec3(1., 0., 0.)), f.x), mix(vh(i + vec3(0., 1., 0.)), vh(i + vec3(1., 1., 0.)), f.x), f.y), mix(mix(vh(i + vec3(0., 0., 1.)), vh(i + vec3(1., 0., 1.)), f.x), mix(vh(i + vec3(0., 1., 1.)), vh(i + vec3(1.)), f.x), f.y), f.z); }
float rip(vec2 p, float t){ float a = sin(p.x * 2.1 + t * 1.1 + 1.6 * sin(p.y * 1.3 - t * .6)), b = sin(p.y * 2.4 - t * .9 + 1.5 * sin(p.x * 1.2 + t * .7)); float k = 1. - min(1., abs(a + b) * .9); return k * k; }`;
export function aquarium(D, W, H, glass) {
  const g = new THREE.Group(); g.name = 'aquarium'; const { floor, top, depth, wide } = D.m, sy = Math.min(1, (H - .26) / top), T = { value: 0 }, w2 = W / 2, tTop = top * sy, tBase = floor * sy;
  const lit = (photo) => { const m = new THREE.MeshBasicMaterial({ vertexColors: true }); m.userData.own = 1; m.userData.photoMat = photo; return m };
  const dry = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8 });
  const reefM = lit(dry), rockM = lit(dry); for (const [mt, rock] of [[reefM, 0], [rockM, 1]]) { mt.onBeforeCompile = s => { s.uniforms.uT = T; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTk;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTk = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTk; uniform float uT;\n' + RIPPLE).replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= .82 + .95 * rip(vTk.xz * 3.4, uT) * smoothstep(.3, 2.4, vTk.y);' + (rock ? '\nfloat pit = vn(vTk * 13.) * .5 + vn(vTk * 31.) * .32 + vn(vTk * 74.) * .18; diffuseColor.rgb *= .35 + 1.35 * smoothstep(.22, .72, pit); diffuseColor.rgb += vec3(.05, .012, .045) * smoothstep(.6, .75, vn(vTk * 7. + 9.));' : '')) }; mt.customProgramCacheKey = () => 'reef' + rock }
  // the reef: one tile about 7.4 m wide, stretched a little to suit, repeated in mirror for a long wall, cropped for a narrow one
  const n = Math.max(1, Math.round(W / wide)), sx = W < 5.6 ? 1 : W / (n * wide), mid = W < 5.6 ? 1.1 : 0;
  for (const k of ['sand', 'reef_rock', 'coral']) { const G = geo(W < 5.6 ? crop(D.parts[k], mid - w2, mid + w2) : D.parts[k]);
    for (let i = 0; i < n; i++) { const o = new THREE.Mesh(G, k === 'reef_rock' ? rockM : reefM), s = i % 2 ? -1 : 1; o.name = 'tank_' + k; o.scale.set(s * sx, sy, 1); o.position.x = (i - (n - 1) / 2) * wide * sx - mid; g.add(o) } }
  // back and ends: lit water, bright at the top, deep at the foot
  const grad = new THREE.BufferGeometry(), GP = [], GC = [], GI = [], rows = [[0, .001, .018, .085], [.6, .004, .10, .40], [1, .05, .42, .95]], posts = [[-w2, 0], [-w2, -depth], [w2, -depth], [w2, 0]];
  for (let s = 0; s < 3; s++) for (const [f, r, gg, b] of rows) for (const p of [posts[s], posts[s + 1]]) { GP.push(p[0], tBase + (tTop - tBase) * f, p[1]); GC.push(r, gg, b) }
  for (let s = 0; s < 3; s++) for (let r = 0; r < 2; r++) { const a = s * 6 + r * 2; GI.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
  grad.setAttribute('position', new THREE.Float32BufferAttribute(GP, 3)); grad.setAttribute('color', new THREE.Float32BufferAttribute(GC, 3)); grad.setIndex(GI);
  const glowP = new THREE.MeshStandardMaterial({ color: 0, emissive: 0x0a4fc0, emissiveIntensity: .8, side: THREE.DoubleSide }), water = lit(glowP); water.side = THREE.DoubleSide; const back = new THREE.Mesh(grad, water); back.name = 'tank_back'; g.add(back);
  // the waterline from below, rippling with the lamps in it
  const surf = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }); surf.userData.own = 1; surf.userData.photoMat = new THREE.MeshStandardMaterial({ color: 0, emissive: 0xbfe2ff, emissiveIntensity: 5, side: THREE.DoubleSide });
  surf.onBeforeCompile = s => { s.uniforms.uT = T; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTk;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTk = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTk; uniform float uT;\n' + RIPPLE).replace('#include <color_fragment>', 'diffuseColor.rgb = mix(vec3(.04, .34, .78), vec3(.75, 1.05, 1.25), rip(vTk.xy * vec2(3., 6.), uT));') }; surf.customProgramCacheKey = () => 'reefTop';
  const sf = new THREE.Mesh(new THREE.PlaneGeometry(W, depth), surf); sf.rotation.x = Math.PI / 2; sf.position.set(0, tTop, -depth / 2); sf.name = 'tank_top'; g.add(sf);
  // black plinth, hood and end trims, then the glass
  const black = new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: .35 }); black.userData.own = 1;
  const box = (w, y0, y1, x, d) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, y1 - y0, d), black); o.position.set(x, (y0 + y1) / 2, .012 - d / 2); o.name = 'tank_case'; g.add(o) };
  box(W, 0, tBase + .09, 0, .05); box(W, tTop - .03, H, 0, .05); for (const s of [-1, 1]) box(.08, tBase, tTop, s * (w2 - .04), .046);
  if (glass) { const p = new THREE.Mesh(new THREE.PlaneGeometry(W, tTop - tBase), glass); p.position.set(0, (tTop + tBase) / 2, -.02); p.renderOrder = 2; p.name = 'tank_glass'; g.add(p) }
  // the tank's blue on the floor in front of it
  const fl = new THREE.PlaneGeometry(W, 1.9, 1, 6), fc = []; for (let i = 0; i < fl.attributes.position.count; i++) { const k = Math.max(0, .5 - fl.attributes.position.getY(i) / 1.9), v = Math.pow(1 - k, 2.2) * .1; fc.push(.12 * v, .5 * v, v) }
  fl.setAttribute('color', new THREE.Float32BufferAttribute(fc, 3)); const fm = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }); fm.userData.own = 1; const fp = new THREE.Mesh(fl, fm); fp.rotation.x = -Math.PI / 2; fp.rotation.z = Math.PI; fp.position.set(0, .0075, .95); fp.renderOrder = 2; fp.name = 'tank_spill'; g.add(fp);
  // the fish: one instanced mesh a kind; each swims its own closed loop, the tail beats in the vertex shader
  const TONE = { bluetang: 0x1438e0, yellowtang: 0xf5c808, clown: 0xf55a08, butterfly: 0xf2e6b0, anthias: 0xf5665f }, kx = W / wide, S = [];
  const fishM = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }); fishM.userData.own = 1;
  fishM.onBeforeCompile = s => { s.uniforms.uT = T; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 swim; uniform float uT;').replace('#include <begin_vertex>', `vec3 transformed = position; float sw = clamp(-position.x / swim.z, 0., 1.3); transformed.y += swim.z * (.012 + .085 * sw * sw) * sin(6.2832 * (sw * .9 - swim.x * uT) + swim.y);`) }; fishM.customProgramCacheKey = () => 'reefFish';
  for (const kind in D.kinds) { const list = D.m.fish.filter(f => f[0] === kind), G = geo(D.kinds[kind]), L = -D.m.kinds[kind].lo[0] / 1.2, o = new THREE.InstancedMesh(G, fishM, list.length), sw = [];
    list.forEach(f => sw.push(f[11], f[12], L)); G.setAttribute('swim', new THREE.InstancedBufferAttribute(new Float32Array(sw), 3)); o.frustumCulled = false; o.name = 'fish_' + kind; o.userData.photoMat = new THREE.MeshStandardMaterial({ color: TONE[kind], roughness: .4 }); g.add(o); S.push([o, list]) }
  const where = (f, t, o) => { const a = f[8] / f[3] * t + f[9], pad = w2 - .3, r = Math.min(f[3] * kx, pad * .8), c = Math.max(-(pad - r), Math.min(pad - r, f[2] * kx)); return o.set(c + r * Math.sin(a), (f[4] + f[5] * Math.sin(2 * a + f[10])) * sy, f[6] + f[7] * Math.cos(a)) };
  const p = new THREE.Vector3(), q = new THREE.Vector3(), fw = new THREE.Vector3(), sd = new THREE.Vector3(), up = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), M = new THREE.Matrix4();
  const tick = t => { T.value = t; for (const [o, list] of S) { list.forEach((f, i) => { where(f, t, p); where(f, t + .05, q); fw.copy(q).sub(p).normalize(); fw.y *= .5; fw.normalize(); sd.crossVectors(Y, fw).normalize(); up.crossVectors(fw, sd); const s = f[1]; M.makeBasis(fw, sd, up).scale(q.set(s, s, s)).setPosition(p); o.setMatrixAt(i, M) }); o.instanceMatrix.needsUpdate = true } };
  tick(0); g.userData.fish = () => S.flatMap(([o, l]) => l.map((f, i) => { o.getMatrixAt(i, M); return [+M.elements[12].toFixed(3), +M.elements[13].toFixed(3), +M.elements[14].toFixed(3)] }));
  return { g, tick };
}

// Parrtjima 2025, Alice Springs: pixel-dot steel ellipses ("rings") standing in red-lit dirt at night.
// 8 structures, each a big outer ellipse plus one inner ring: blog post (parrtjima.md) "eight steel ring structures", "inner and an outer circle".
// Ring sizes (metres, width x height): XXL 4.8x6.0, XL 4.0x5.0, L 3.2x4.0, M 2.4x~3.2, S 1.24x1.54: frame drawings 008-015 (GS-300010..80).
//   M height: drawing label says 2000Y but its elevation shows ~2.5 m above ground, so ~3.2 m tall egg used (estimated from drawing 012).
// Pairs: 010 XXL+L, 020 XL+L, 030 S+L, 040 XXL+L, 050 M+L, 060 S+L, 070 XL+L, 080 S+L: drawings 008-015.
// Heights: XXL top 4.38 m above ground (4400 less 20 mm); XL top 3.5 m, L top 3.0 m, M top 2.5 m, S ring 0.24-1.78 m on a post (ground +400 in 009-015).
// Plan positions and facing of all 8 ellipses + 8 short black posts: layout plan 006 (1:50), read off at 62.5 px per metre.
// Egg shape (narrower top) and 40x80 mm box steel: drawings 008-015. Ellipses buried below ground, so arcs read as arches.
// Dots: PXL40 RGB at 150 mm pitch: blog post parts table. Total count not on record; 150 mm along each visible arc gives 804 here (XXL 74, XL 60, L 51, M 41, S 29). Post says an L outer circle is 78, so real arcs may run further than this model.
// Colours: pink/white chase on the big ellipses, cyan-blue S rings, red ground wash, blue "first lit" scene: footage sheet parrtjima.jpg + blog post (31 Mar first lit blue).
// Post height ~0.9 m, trees behind, ground colour: estimated from parrtjima.jpg frames 1-4.

export const meta = { cam: { pos: [1.5, 2.6, 12.5], target: [0, 1.5, 0.3], fov: 50 }, bg: 0x040306 };

// [plan x1, y1, x2, y2 (px on drawing 006), outer size, inner size]
const PLAN = [
  [130, 470, 380, 325, 'XXL', 'L'],
  [170, 140, 285, 355, 'XL', 'L'],
  [310, 435, 230, 610, 'L', 'S'],
  [465, 580, 610, 435, 'XXL', 'L'],
  [430, 205, 640, 410, 'L', 'M'],
  [430, 270, 495, 445, 'L', 'S'],
  [720, 430, 905, 580, 'XL', 'L'],
  [725, 345, 905, 270, 'L', 'S'],
];
// a, b = half width/height; cy = centre height above ground
const SIZE = {
  XXL: [2.4, 3.0, 1.38], XL: [2.0, 2.5, 1.0], L: [1.6, 2.0, 1.0], M: [1.2, 1.6, 0.9], S: [0.62, 0.77, 1.01],
};
const POSTS = [[335, 222], [605, 233], [790, 238], [165, 332], [380, 390], [358, 560], [592, 572], [732, 580]];
const PX = 62.5, CX = 520, CZ = 375, PITCH = 0.15, EGG = 0.08;

export function build(THREE, scene) {
  const o = new THREE.Object3D();
  const dotPos = [], dotInfo = [], steel = [];

  const ringPoint = (c, u, a, b, cy, th, out) => {
    const s = Math.sin(th);
    const x = a * Math.cos(th) * (1 - EGG * s);
    out.set(c.x + u.x * x, cy + b * s, c.z + u.z * x);
    return out;
  };

  const c = new THREE.Vector3(), u = new THREE.Vector3(), n = new THREE.Vector3();
  const p0 = new THREE.Vector3(), p1 = new THREE.Vector3();
  PLAN.forEach((r, si) => {
    const [x1, y1, x2, y2, outer, inner] = r;
    c.set(((x1 + x2) / 2 - CX) / PX, 0, ((y1 + y2) / 2 - CZ) / PX);
    u.set(x2 - x1, 0, y2 - y1).normalize();
    n.set(-u.z, 0, u.x);
    [outer, inner].forEach((sz, k) => {
      const [a, b, cy] = SIZE[sz];
      const cc = c.clone().addScaledVector(n, k ? 0.22 : -0.12);
      // visible arc: from where the egg meets the ground, up over the top
      const full = sz === 'S';
      const lo = full ? -Math.PI / 2 : -Math.asin(Math.min(1, (cy - 0.02) / b));
      const hi = full ? Math.PI * 1.5 : Math.PI - lo;
      // arc length by sampling
      const N = 160; let len = 0;
      ringPoint(cc, u, a, b, cy, lo, p0);
      for (let i = 1; i <= N; i++) { ringPoint(cc, u, a, b, cy, lo + (hi - lo) * i / N, p1); len += p1.distanceTo(p0); p0.copy(p1); }
      const count = Math.round(len / PITCH);
      // place dots evenly by arc length
      let acc = 0, next = PITCH / 2, placed = 0;
      ringPoint(cc, u, a, b, cy, lo, p0);
      const segs = [];
      for (let i = 1; i <= N * 4 && placed < count; i++) {
        ringPoint(cc, u, a, b, cy, lo + (hi - lo) * i / (N * 4), p1);
        const d = p1.distanceTo(p0);
        while (acc + d >= next && placed < count) {
          const f = (next - acc) / d;
          const p = p0.clone().lerp(p1, f).addScaledVector(n, k ? 0.05 : -0.05);
          dotPos.push(p);
          dotInfo.push(si, sz === 'S' ? 1 : (k ? 2 : 0), placed / count, next);
          placed++; next += PITCH;
        }
        acc += d; p0.copy(p1);
      }
      // steel: 36 straight box pieces along the arc
      const M = 36;
      for (let i = 0; i < M; i++) {
        const A = ringPoint(cc, u, a, b, cy, lo + (hi - lo) * i / M, new THREE.Vector3());
        const B = ringPoint(cc, u, a, b, cy, lo + (hi - lo) * (i + 1) / M, new THREE.Vector3());
        segs.push([A, B, n.clone()]);
      }
      steel.push(...segs);
      if (full) steel.push([new THREE.Vector3(cc.x, 0, cc.z), new THREE.Vector3(cc.x, cy - b, cc.z), n.clone()]);
    });
  });

  // ground: red dirt + additive red wash under the field
  const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 48),
    new THREE.MeshLambertMaterial({ color: 0x2a1512 }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  const gGeo = new THREE.CircleGeometry(1, 48, 0, Math.PI * 2);
  const gp = gGeo.attributes.position, gc = new Float32Array(gp.count * 3);
  for (let i = 0; i < gp.count; i++) {
    const r = Math.hypot(gp.getX(i), gp.getY(i));
    const v = Math.pow(Math.max(0, 1 - r), 1.6);
    gc[i * 3] = 0.6 * v; gc[i * 3 + 1] = 0.03 * v; gc[i * 3 + 2] = 0.12 * v;
  }
  gGeo.setAttribute('color', new THREE.BufferAttribute(gc, 3));
  const wash = new THREE.Mesh(gGeo, new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  wash.rotation.x = -Math.PI / 2; wash.position.y = 0.01; wash.scale.set(11, 8, 1);
  scene.add(wash);
  const l1 = new THREE.PointLight(0xff2050, 14, 24, 1.2); l1.position.set(-3, 2.5, 1); scene.add(l1);
  const l2 = new THREE.PointLight(0xff3070, 14, 24, 1.2); l2.position.set(3.5, 2.5, 0); scene.add(l2);

  // steel box sections (40 x 80 mm), one draw call
  const sMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.04, 0.08, 1),
    new THREE.MeshLambertMaterial({ color: 0x1c1a1a }), steel.length);
  steel.forEach(([A, B, nn], i) => {
    o.position.copy(A).lerp(B, 0.5);
    o.up.copy(nn);
    o.lookAt(B);
    o.scale.set(1, 1, A.distanceTo(B) + 0.01);
    o.updateMatrix(); sMesh.setMatrixAt(i, o.matrix);
  });
  o.up.set(0, 1, 0);
  scene.add(sMesh);

  // short black posts beside the structures
  const pMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.9, 0.16),
    new THREE.MeshLambertMaterial({ color: 0x141214 }), POSTS.length);
  POSTS.forEach(([x, y], i) => {
    o.position.set((x - CX) / PX, 0.45, (y - CZ) / PX); o.rotation.set(0, i * 0.7, 0); o.scale.set(1, 1, 1);
    o.updateMatrix(); pMesh.setMatrixAt(i, o.matrix);
  });
  scene.add(pMesh);

  // dark tree line behind the field
  const trees = 14;
  const tMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshLambertMaterial({ color: 0x161214 }), trees);
  for (let i = 0; i < trees; i++) {
    const ang = (i / trees) * Math.PI * 2 + 0.3, rr = 17 + (i % 3) * 2.5;
    o.position.set(Math.sin(ang) * rr, 2.2 + (i % 2), Math.cos(ang) * rr);
    o.rotation.set(0, i, 0); o.scale.set(2.6 + (i % 3), 2.4 + (i % 2) * 0.8, 2.6);
    o.updateMatrix(); tMesh.setMatrixAt(i, o.matrix);
  }
  scene.add(tMesh);

  // PXL40 dots: bright core + soft additive halo, sharing one colour buffer
  const D = dotPos.length;
  const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.036, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffffff }), D);
  const halo = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45,
      blending: THREE.AdditiveBlending, depthWrite: false }), D);
  o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1);
  const col = new THREE.Color(1, 1, 1);
  for (let i = 0; i < D; i++) {
    o.position.copy(dotPos[i]); o.updateMatrix();
    dots.setMatrixAt(i, o.matrix); halo.setMatrixAt(i, o.matrix);
    dots.setColorAt(i, col);
  }
  halo.instanceColor = dots.instanceColor;
  scene.add(dots, halo);

  const info = new Float32Array(dotInfo);
  const cArr = dots.instanceColor.array;
  const PINK = new THREE.Color(1.0, 0.18, 0.5), WHITE = new THREE.Color(1.0, 0.85, 0.78);
  const GOLD = new THREE.Color(1.0, 0.6, 0.15), BLUE = new THREE.Color(0.1, 0.55, 1.0);
  const CYAN = new THREE.Color(0.2, 0.8, 1.0), tmp = new THREE.Color(), hue = new THREE.Color();
  const smooth = (e0, e1, x) => { const k = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return k * k * (3 - 2 * k); };

  return {
    update(t) {
      // 36 s show loop: pink/white chase (most of the clip), rainbow sweep, then all blue like first light
      const s = t % 36;
      const wRain = smooth(18, 21, s) * (1 - smooth(25, 27, s));
      const wBlue = smooth(26, 28, s) * (1 - smooth(34, 36, s));
      for (let i = 0; i < D; i++) {
        const si = info[i * 4], kind = info[i * 4 + 1], f = info[i * 4 + 2], d = info[i * 4 + 3];
        let br;
        if (kind === 1) {
          // S ring: blue with a bright band running round it
          const w = 0.5 + 0.5 * Math.cos((f - t * 0.35 - si * 0.2) * Math.PI * 2);
          tmp.copy(BLUE).lerp(CYAN, w); br = 0.55 + 0.45 * w;
        } else {
          // big ellipses: pink/white chase climbing the arch, every second structure with a warm-gold tint
          const w = 0.5 + 0.5 * Math.sin(d * 2.2 - t * 2.6 + si * 1.3);
          tmp.copy(PINK).lerp(si % 3 === 1 && kind === 2 ? GOLD : WHITE, w * w); br = 0.55 + 0.45 * w;
        }
        if (wRain > 0) {
          let h = (d * 0.08 - t * 0.15 + si * 0.12) % 1; if (h < 0) h += 1;
          hue.setHSL(h, 1, 0.55); tmp.lerp(hue, wRain);
        }
        if (wBlue > 0) { tmp.lerp(BLUE, wBlue); }
        cArr[i * 3] = tmp.r * br; cArr[i * 3 + 1] = tmp.g * br; cArr[i * 3 + 2] = tmp.b * br;
      }
      dots.instanceColor.needsUpdate = true;
      const g = 1 - wBlue * 0.6;
      wash.material.color.setRGB(g, g, 1);
      l1.intensity = 14 * g; l2.intensity = 14 * g;
    },
  };
}

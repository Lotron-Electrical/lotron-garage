// Base Attak gym, Brunswick East: pixel strip line sculpture under the roof steel of a warehouse.
// Floor area 305 m2: Base Attak Notes.docx "Square metres 304.95m^2" (via blog post fact 5).
// Shell 10.5 m wide x 29.2 m long (gym floor 27.5 m + back rooms): Lloyd's Blender model walls
//   (4.80 x 13.45 units, 1 : 2.8) scaled x2.17 so the floor comes to ~305 m2; plan photo IMG-20240920 agrees (1 : 2.7).
// Wall/roof height 4.6 m, truss bottom chord 4.0 m: Blender wall height 1.86 units x2.17 = 4.0, roof deck estimated from sheet frames 6-8.
// 8 roof trusses at z -14.2, -9.7, -4.9, -1.9, 1.9, 4.8, 9.0, 14.1: Blender "strut" nodes, same x2.17 scale.
// Brick piers under each truss, white painted brick walls, roof and steel painted black: 20241130_170541.jpg, 20251125_060200.jpg, blog fact 9.
// Three blacked-out windows on the far wall, stair void with tall barred gates in front of it: 20241130_170541.jpg, sheet frames 6-8.
// Sculpture hangs at 3.7 m (about 0.3 m under the steel on beam clamps): estimated from 20251125_055450.jpg, blog fact 8.
// Line layout AS BUILT (sheet frames 1-5, 055450, 170541): one trunk down the room centre, a T onto a 5.0 m crossbar,
//   two splayed rails narrowing to a 3.0 m crossbar, then crossing zig-zag runs with hooked ends, and the trunk plus a
//   second line dropping toward the stair void. The layout svg is the September design plan (zig-zags into a centre
//   square); the square was broken up on site ("break up the original square in center"), so the footage wins.
// Sculpture length ~17 m: plan photo, lines span ~63 % of the gym floor length.
// Colours pink / blue / yellow / violet flowing along each line: sheet frames 1-8, 20241127_164603.mp4 chase.
// Coloured wall washers on the brick piers: 20251125_060200.jpg.
export const meta = { cam: { pos: [1.2, 1.3, 1.6], target: [0, 3.0, -3.0], fov: 72 }, bg: 0x040408 };

export function build(THREE, scene) {
  const W = 10.5, HW = W / 2, L = 29.2, Z0 = -14.6, H = 4.6, CH = 4.0, P = 3.7;
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), up = new THREE.Vector3(0, 0, 1);
  const q = new THREE.Quaternion(), s = new THREE.Vector3(), m = new THREE.Matrix4(), e = new THREE.Euler();
  const unit = new THREE.BoxGeometry(1, 1, 1);

  // Instance lists: boxes {p, q, s}. One InstancedMesh per material.
  function list() { return []; }
  function box(arr, x, y, z, sx, sy, sz, ry = 0) {
    e.set(0, ry, 0); q.setFromEuler(e);
    arr.push(new THREE.Matrix4().compose(v1.set(x, y, z), q, s.set(sx, sy, sz)));
  }
  function bar(arr, a, b, w, h) {
    v1.set(a[0], a[1], a[2]); v2.set(b[0], b[1], b[2]);
    const len = v1.distanceTo(v2);
    v2.sub(v1).normalize(); q.setFromUnitVectors(up, v2);
    v1.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    arr.push(new THREE.Matrix4().compose(v1, q, s.set(w, h, len)));
  }
  function mesh(arr, mat, geo = unit) {
    const im = new THREE.InstancedMesh(geo, mat, arr.length);
    arr.forEach((mx, i) => im.setMatrixAt(i, mx));
    im.instanceMatrix.needsUpdate = true;
    scene.add(im);
    return im;
  }

  // ---- Shell: one box seen from inside (BackSide), so the near wall drops away as the camera orbits outside.
  const lam = c => new THREE.MeshLambertMaterial({ color: c, side: THREE.BackSide });
  const brick = lam(0xb8bbbe), roof = lam(0x0d0d10), floor = lam(0x161618);
  const shell = new THREE.Mesh(new THREE.BoxGeometry(W, H, L), [brick, brick, roof, floor, brick, brick]);
  shell.position.set(0, H / 2, Z0 + L / 2);
  scene.add(shell);

  // ---- Steel (painted black): trusses, purlins, stair barrier and gates, gym gear.
  const steel = list();
  const trussZ = [-14.2, -9.7, -4.9, -1.9, 1.9, 4.8, 9.0, 14.1];
  for (const z of trussZ) {
    bar(steel, [-HW, CH, z], [HW, CH, z], 0.14, 0.12);
    bar(steel, [-HW, 4.3, z], [0, 4.55, z], 0.14, 0.14);
    bar(steel, [HW, 4.3, z], [0, 4.55, z], 0.14, 0.14);
    for (let k = -3; k <= 3; k++) {
      const x0 = k * 1.5, x1 = x0 + (k < 0 ? 0.75 : -0.75) * (k === 0 ? 0 : 1);
      const yt = 4.55 - Math.abs(x1) / HW * 0.25;
      bar(steel, [x0, CH, z], [x0, 4.55 - Math.abs(x0) / HW * 0.25, z], 0.06, 0.06);
      if (k) bar(steel, [x0, CH, z], [x1, yt, z], 0.05, 0.05);
    }
  }
  for (const x of [-4.2, -2.8, -1.4, 1.4, 2.8, 4.2]) {
    const y = 4.55 - Math.abs(x) / HW * 0.25 + 0.06;
    bar(steel, [x, y, Z0], [x, y, Z0 + L], 0.08, 0.14);
  }
  // Stair void barrier and two tall barred gates (sheet frames 6-8, 170541).
  const sz0 = -13.6, sz1 = -10.4, sx = 0.85;
  for (const side of [-1, 1]) {
    const x = side * sx;
    bar(steel, [x, 1.1, sz0], [x, 1.1, sz1], 0.05, 0.05);
    bar(steel, [x, 0.55, sz0], [x, 0.55, sz1], 0.03, 0.03);
    for (let z = sz0; z <= sz1 + 0.01; z += 0.8) bar(steel, [x, 0, z], [x, 1.1, z], 0.04, 0.04);
    // Gate leaf hinged at the open end, swung out ~35 degrees.
    const hx = x, hz = sz1, ang = side * 0.6, gw = 0.85, gh = 2.1;
    const ex = hx + Math.sin(ang) * gw, ez = hz + Math.cos(ang) * gw;
    bar(steel, [hx, gh, hz], [ex, gh, ez], 0.05, 0.05);
    bar(steel, [hx, 0.05, hz], [ex, 0.05, ez], 0.05, 0.05);
    for (let k = 0; k <= 7; k++) {
      const f = k / 7, px = hx + (ex - hx) * f, pz = hz + (ez - hz) * f;
      bar(steel, [px, 0, pz], [px, gh, pz], k % 7 ? 0.025 : 0.06, k % 7 ? 0.025 : 0.06);
    }
  }
  // Gym gear for scale: squat racks on the left wall, benches and dumbbell rows on the right.
  for (const z of [-2, 3]) {
    for (const dx of [0, 1.1]) for (const dz of [0, 1.2]) bar(steel, [-HW + 0.6 + dx, 0, z + dz], [-HW + 0.6 + dx, 2.3, z + dz], 0.07, 0.07);
    bar(steel, [-HW + 0.3, 1.4, z + 0.6], [-HW + 2.0, 1.4, z + 0.6], 0.03, 0.03);
  }
  for (const z of [-6, -3.5]) { box(steel, 1.5, 0.45, z, 1.2, 0.08, 0.3); box(steel, 1.5, 0.22, z, 0.1, 0.44, 0.25); }
  for (const z of [0.5, 4.5]) box(steel, HW - 0.5, 0.35, z, 0.6, 0.7, 2.2);
  mesh(steel, new THREE.MeshLambertMaterial({ color: 0x1c1c20 }));

  // ---- White brick: piers under each truss and the back-room partition.
  const white = list();
  for (const z of trussZ) for (const side of [-1, 1]) box(white, side * (HW - 0.1), CH / 2, z, 0.2, CH, 0.4);
  box(white, -2.9, 1.5, 12.9, 4.7, 3.0, 0.2);
  box(white, 2.9, 1.5, 12.9, 4.7, 3.0, 0.2);
  // Window frames on the far wall.
  for (const x of [-3.5, 0, 3.5]) box(white, x, 2.6, Z0 + 0.04, 3.2, 1.6, 0.06);
  mesh(white, new THREE.MeshLambertMaterial({ color: 0xb8bbbe }));

  // ---- Dark: blacked-out window panes, stair void, track light cans.
  const dark = list();
  for (const x of [-3.5, 0, 3.5]) box(dark, x, 2.6, Z0 + 0.08, 2.95, 1.38, 0.05);
  box(dark, 0, 0.01, (sz0 + sz1) / 2, sx * 2, 0.02, sz1 - sz0);
  for (const z of [-12, -6, 0, 6, 11]) for (const side of [-1, 1]) box(dark, side * 3.6, CH - 0.15, z, 0.14, 0.14, 0.24);
  mesh(dark, new THREE.MeshLambertMaterial({ color: 0x050506 }));

  // ---- The sculpture: polylines in metres, [x, y, z]. y = P is the hang height under the steel.
  const lines = [
    [[0.1, P, 6.0], [0.1, P, 2.7]],                                     // trunk, first length
    [[0.1, P, 2.3], [0.1, P, -1.5]],                                    // trunk to the T
    [[-2.5, P, -1.5], [2.5, P, -1.5]],                                  // crossbar A (5.0 m)
    [[-3.4, P, 0.9], [-2.5, P, -1.5], [-1.5, P, -4.0], [-0.95, P, -5.2], [1.9, P, -5.55], [1.75, P, -6.0]],  // left rail + zig-zag + hook
    [[3.4, P, 0.9], [2.5, P, -1.5], [1.5, P, -4.0], [0.95, P, -6.3], [-1.7, P, -6.55], [-1.7, P, -6.15]],   // right rail + zig-zag + hook
    [[-1.5, P, -4.0], [1.5, P, -4.0]],                                  // crossbar B (3.0 m)
    [[-0.05, P, -4.0], [-0.05, P, -9.2], [-0.05, 2.7, -10.6], [-0.7, 2.0, -11.3]],  // trunk drops over the stair void
    [[0.7, P, -6.45], [0.6, P, -8.6], [0.55, 2.5, -10.3], [0.55, 1.9, -10.6]],      // second drop
  ];
  const PITCH = 0.25, T = 0.05;
  const led = list(), glow = list(), dist = [], lineOf = [];
  lines.forEach((pl, li) => {
    let acc = 0;
    for (let k = 0; k < pl.length - 1; k++) {
      const a = pl[k], b = pl[k + 1];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      const n = Math.max(1, Math.round(len / PITCH));
      for (let j = 0; j < n; j++) {
        const f0 = j / n, f1 = (j + 1) / n;
        const p0 = [a[0] + (b[0] - a[0]) * f0, a[1] + (b[1] - a[1]) * f0, a[2] + (b[2] - a[2]) * f0];
        const p1 = [a[0] + (b[0] - a[0]) * f1, a[1] + (b[1] - a[1]) * f1, a[2] + (b[2] - a[2]) * f1];
        bar(led, p0, p1, T, T);
        bar(glow, p0, p1, T * 2.4, T * 2.4);
        dist.push(acc + len * (f0 + f1) / 2);
        lineOf.push(li);
      }
      acc += len;
    }
  });
  const ledIM = mesh(led, new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const glowIM = mesh(glow, new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }));
  // End caps and beam clamp drops (thin wires up to the steel) at every polyline corner.
  const caps = list();
  for (const pl of lines) for (const p of pl) {
    box(caps, p[0], p[1], p[2], 0.07, 0.07, 0.07);
    if (p[1] >= P - 0.01) bar(caps, [p[0], p[1], p[2]], [p[0], CH, p[2]], 0.01, 0.01);
  }
  mesh(caps, new THREE.MeshLambertMaterial({ color: 0x2a2a30 }));

  // ---- Wall washers on the brick piers: additive planes, bright at the floor fading up.
  const wg = new THREE.PlaneGeometry(1, 1);
  const wc = new Float32Array(12);
  for (let i = 0; i < 4; i++) { const b = wg.attributes.position.getY(i) < 0 ? 1 : 0; wc[i * 3] = wc[i * 3 + 1] = wc[i * 3 + 2] = b; }
  wg.setAttribute('color', new THREE.BufferAttribute(wc, 3));
  const wash = list(), washZ = [];
  for (let i = 0; i < trussZ.length - 1; i++) {
    const z = (trussZ[i] + trussZ[i + 1]) / 2;
    for (const side of [-1, 1]) {
      e.set(0, -side * Math.PI / 2, 0); q.setFromEuler(e);
      wash.push(new THREE.Matrix4().compose(v1.set(side * (HW - 0.02), 1.6, z), q, s.set(0.9, 3.2, 1)));
      washZ.push(z);
    }
  }
  const washIM = mesh(wash, new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), wg);

  // ---- Two point lights carry the sculpture colour onto the floor and walls.
  const pl1 = new THREE.PointLight(0xff3399, 18, 0, 1.6), pl2 = new THREE.PointLight(0x5533ff, 18, 0, 1.6);
  pl1.position.set(0, 3.0, -2.5); pl2.position.set(0, 2.6, -8.5);
  scene.add(pl1, pl2);

  // Palette seen in the footage: pink, violet, blue, yellow, red-orange.
  const stops = [[1.0, 0.12, 0.55], [0.6, 0.15, 1.0], [0.2, 0.2, 1.0], [1.0, 0.78, 0.12], [1.0, 0.25, 0.25]];
  const col = new THREE.Color(), gc = new THREE.Color();
  function pal(u, out) {
    u = ((u % 1) + 1) % 1 * stops.length;
    const i = Math.floor(u), f = u - i, a = stops[i], b = stops[(i + 1) % stops.length];
    const g = f * f * (3 - 2 * f);
    return out.setRGB(a[0] + (b[0] - a[0]) * g, a[1] + (b[1] - a[1]) * g, a[2] + (b[2] - a[2]) * g);
  }
  const N = dist.length;
  for (let i = 0; i < N; i++) { ledIM.setColorAt(i, col.set(0xffffff)); glowIM.setColorAt(i, col); }
  for (let i = 0; i < wash.length; i++) washIM.setColorAt(i, col);

  return {
    update(t) {
      // Each line runs its own gradient, flowing away from the trunk start; a bright chase head rides over it.
      const cyc = t % 30, white = cyc > 24 ? Math.min(1, (cyc - 24) / 1.5, (30 - cyc) / 1.5) : 0;
      for (let i = 0; i < N; i++) {
        const d = dist[i], li = lineOf[i];
        pal(d * 0.07 - t * 0.12 + li * 0.21, col);
        const ph = ((d - t * 3.2 - li * 1.7) % 9 + 9) % 9;
        const head = ph < 1.4 ? 1 - ph / 1.4 : 0;
        col.lerp(gc.setRGB(1, 0.95, 0.9), white * 0.85 + head * 0.5);
        ledIM.setColorAt(i, col);
        glowIM.setColorAt(i, gc.copy(col).multiplyScalar(0.55 + head * 0.4));
      }
      ledIM.instanceColor.needsUpdate = true;
      glowIM.instanceColor.needsUpdate = true;
      for (let i = 0; i < washZ.length; i++) {
        pal(washZ[i] * 0.02 - t * 0.05 + (i & 1) * 0.1, col).multiplyScalar(0.55);
        washIM.setColorAt(i, col);
      }
      washIM.instanceColor.needsUpdate = true;
      pal(-t * 0.12, pl1.color); pal(0.4 - t * 0.12, pl2.color);
      pl1.color.lerp(gc.setRGB(1, 1, 1), white); pl2.color.lerp(gc, white);
    },
  };
}

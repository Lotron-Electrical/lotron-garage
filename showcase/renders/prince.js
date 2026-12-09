// The Prince Bandroom, St Kilda: pixel-dot ceiling over the dance floor.
// Dots: 3,072 total = block A 64 x 32 + block B 32 x 32 (blog post "How it works" table; ELM screen "64 strips, 3072 LEDs").
// Strings: 16 dots each, 150 mm pitch (blog post table, drawing 08 sheet 2). Dot pitch along a string = 0.15 m.
// Lane spacing 0.15 m: estimated from ELM "Mapping.png" (lane gap equals dot gap, block A draws 2:1, block B 1:1).
// Block A 4.65 x 9.45 m, strings running toward the stage; block B 4.65 x 4.65 m beside it at the stage end, right side
//   (ELM Mapping.png: full-length strings left, half-length strings top right = L shape; LAV05371 photo: smaller panel far right).
// Gap between blocks 0.8 m: estimated from Mapping.png (about 5 lanes wide).
// Block B hangs about 0.6 m lower than A: "two levels, the main field and a lower panel near the stage" (index.md, 20250113_135041.jpg).
// Ceiling ~5.6 m, dots at 4.6 m / 4.0 m, room 15 x 21 m, stage 10 m wide 1.1 m high: estimated from sheet frames + LAV06011.
// PRINCE sign on the left wall, red letters below the canopy, mid-room: sheet frames 1-3, LAV05371.
// Pillar between the blocks, movers hung through the field: LAV06011, LAV05371, 67x33 floor-plan layout.
// Looks: blue waves (sheet frames 4-8), red chase streaks (frame 2), rainbow (126 s library clip), green ripple (Feb 2025 shoot).
export const meta = { cam: { pos: [-1.0, 1.7, 6.9], target: [0.2, 3.9, -3.2], fov: 62 }, bg: 0x04050a };

export function build(THREE, scene) {
  scene.fog = new THREE.FogExp2(0x04050a, 0.02);
  const P = 0.15, YA = 4.6, YB = 4.0, Z0 = -7.6, XA = -5.0, XB = XA + 31 * P + 0.8;
  const lam = c => new THREE.MeshLambertMaterial({ color: c });
  const dummy = new THREE.Object3D();
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // Room shell: BackSide box, so the near walls drop away when the orbit swings outside.
  const room = new THREE.Mesh(new THREE.BoxGeometry(15, 5.6, 21),
    new THREE.MeshLambertMaterial({ color: 0x16161d, side: THREE.BackSide }));
  room.position.set(0, 2.8, -0.5);
  scene.add(room);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(15, 21), lam(0x26262c));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0.01, -0.5);
  scene.add(floor);

  // Stage at the far end, with a dim wash on the back wall.
  const stage = new THREE.Mesh(new THREE.BoxGeometry(10, 1.1, 2.6), lam(0x15151a));
  stage.position.set(0, 0.55, -9.7);
  scene.add(stage);
  const washMat = new THREE.MeshBasicMaterial({ color: 0x3a4f9a });
  const wash = new THREE.Mesh(new THREE.PlaneGeometry(8, 3.2), washMat);
  wash.position.set(0, 2.7, -10.95);
  scene.add(wash);

  // Static rig: trusses, pillar, movers through the field, speaker stacks (one draw call).
  const rigList = [
    [0, 4.85, -7.9, 11, 0.25, 0.25], [0, 4.85, -2.9, 11, 0.25, 0.25], [0, 4.85, 1.9, 11, 0.25, 0.25],
    [0, 4.3, -9.4, 10, 0.25, 0.25],
    [0.03, 2.8, -1.6, 0.45, 5.6, 0.45],
    [-3.2, 4.25, -0.8, 0.35, 0.5, 0.35], [-1.4, 4.25, -5.6, 0.35, 0.5, 0.35],
    [2.6, 3.65, -4.2, 0.35, 0.5, 0.35], [-3.6, 4.25, -4.6, 0.35, 0.5, 0.35],
    [-6.1, 1.6, -8.2, 1.1, 3.2, 1.1], [6.1, 1.6, -8.2, 1.1, 3.2, 1.1],
  ];
  const rig = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), lam(0x101014), rigList.length);
  rigList.forEach((r, i) => {
    dummy.position.set(r[0], r[1], r[2]); dummy.scale.set(r[3], r[4], r[5]); dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix(); rig.setMatrixAt(i, dummy.matrix);
  });
  scene.add(rig);

  // PRINCE sign on the left wall, letters built from box strokes, read from inside the room.
  const L = {
    P: [[.5, .5, .5, 4.5], [.5, 4.5, 3.5, 4.5], [3.5, 4.5, 3.5, 2.5], [3.5, 2.5, .5, 2.5]],
    R: [[.5, .5, .5, 4.5], [.5, 4.5, 3.5, 4.5], [3.5, 4.5, 3.5, 2.5], [3.5, 2.5, .5, 2.5], [1.6, 2.5, 3.5, .5]],
    I: [[1, .5, 1, 4.5]],
    N: [[.5, .5, .5, 4.5], [3.5, .5, 3.5, 4.5], [.5, 4.5, 3.5, .5]],
    C: [[.5, .5, .5, 4.5], [.5, 4.5, 3.5, 4.5], [.5, .5, 3.5, .5]],
    E: [[.5, .5, .5, 4.5], [.5, 4.5, 3.5, 4.5], [.5, .5, 3.5, .5], [.5, 2.5, 3, 2.5]],
  };
  const strokes = [];
  let adv = 0;
  for (const ch of 'PRINCE') {
    for (const s of L[ch]) strokes.push([s[0] + adv, s[1], s[2] + adv, s[3]]);
    adv += ch === 'I' ? 2.6 : 4.8;
  }
  const U = 0.17, signZ = -3.4, signY = 2.0;
  const sign = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshBasicMaterial({ color: 0xd8304a }), strokes.length);
  strokes.forEach((s, i) => {
    const dx = s[2] - s[0], dy = s[3] - s[1], len = Math.hypot(dx, dy);
    // letter x runs toward the stage (-z) so it reads left to right from the floor
    dummy.position.set(-7.42, signY + (s[1] + s[3]) / 2 * U, signZ - (s[0] + s[2]) / 2 * U);
    dummy.rotation.set(Math.atan2(dy, dx), 0, 0);
    dummy.scale.set(0.1, 0.9 * U, (len + 0.9) * U);
    dummy.updateMatrix(); sign.setMatrixAt(i, dummy.matrix);
  });
  scene.add(sign);

  // Crowd silhouettes: bodies + heads, two instanced meshes.
  const NC = 110;
  const body = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 8, 6), lam(0x07070a), NC);
  const head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 8, 6), lam(0x07070a), NC);
  for (let i = 0; i < NC; i++) {
    const x = -6.3 + rnd() * 12.6, z = -7.6 + rnd() * 11.2, h = 1.55 + rnd() * 0.3;
    dummy.rotation.set(0, 0, 0);
    dummy.position.set(x, h * 0.42, z); dummy.scale.set(0.48, h * 0.85, 0.34);
    dummy.updateMatrix(); body.setMatrixAt(i, dummy.matrix);
    dummy.position.set(x, h - 0.1, z); dummy.scale.set(1, 1.15, 1);
    dummy.updateMatrix(); head.setMatrixAt(i, dummy.matrix);
  }
  scene.add(body, head);

  // Stage beams: additive open cones from the stage truss, swinging.
  const NB = 6;
  const cone = new THREE.ConeGeometry(0.75, 7, 14, 1, true);
  cone.translate(0, -3.5, 0);
  const beamMat = new THREE.MeshBasicMaterial({ color: 0x9fc4ff, transparent: true, opacity: 0.13,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const beams = new THREE.InstancedMesh(cone, beamMat, NB);
  scene.add(beams);

  // The dots: one InstancedMesh, colour per instance.
  const N = 64 * 32 + 32 * 32;
  const dotGeo = new THREE.SphereGeometry(0.05, 8, 5);
  const dots = new THREE.InstancedMesh(dotGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), N);
  const col = new Float32Array(N * 3);
  dots.instanceColor = new THREE.InstancedBufferAttribute(col, 3);
  const du = new Float32Array(N), dv = new Float32Array(N), dx = new Float32Array(N), dz = new Float32Array(N);
  const lane = new Uint8Array(N), lenOf = new Uint8Array(N);
  let k = 0;
  const addBlock = (x0, y, lanes, len, uOff, laneOff) => {
    for (let i = 0; i < lanes; i++) for (let j = 0; j < len; j++) {
      const x = x0 + i * P, z = Z0 + j * P;
      dummy.position.set(x, y, z); dummy.scale.set(1, 1, 1); dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix(); dots.setMatrixAt(k, dummy.matrix);
      du[k] = uOff + i; dv[k] = j; dx[k] = x; dz[k] = z; lane[k] = laneOff + i; lenOf[k] = len;
      k++;
    }
  };
  addBlock(XA, YA, 32, 64, 0, 0);
  addBlock(XB, YB, 32, 32, 37, 32);
  scene.add(dots);

  // Per-lane chase speed and phase for the red streaks.
  const sp = new Float32Array(64), ph = new Float32Array(64), on = new Uint8Array(64);
  for (let i = 0; i < 64; i++) { sp[i] = 9 + rnd() * 14; ph[i] = rnd() * 90; on[i] = rnd() < 0.7 ? 1 : 0; }

  // Floor glow from the canopy: two point lights tinted by the average dot colour.
  const la = new THREE.PointLight(0x2040ff, 60, 0, 2); la.position.set(-2.7, 3.9, -2.9);
  const lb = new THREE.PointLight(0x2040ff, 40, 0, 2); lb.position.set(2.8, 3.3, -5.2);
  scene.add(la, lb);

  const MODES = 4, HOLD = 8, FADE = 1.2;
  let cr = 0, cg = 0, cb = 0;
  const shade = (m, i, t) => {
    const u = du[i], v = dv[i];
    if (m === 0) {                       // blue waves: bright cyan-white bands rolling over a deep blue field
      let s = Math.sin(u * 0.33 + v * 0.16 - t * 2.4);
      s = s > 0 ? s * s * s * s : 0;
      let s2 = Math.sin(u * 0.11 - v * 0.27 + t * 1.3);
      s2 = s2 > 0 ? s2 * s2 * s2 * s2 * s2 * s2 : 0;
      const b = s * 0.85 + s2 * 0.5 > 1 ? 1 : s * 0.85 + s2 * 0.5;
      cr = 0.02 + b * b * 0.55; cg = 0.04 + b * 0.45 + b * b * 0.3; cb = 0.22 + b * 0.78;
    } else if (m === 1) {                // red chase: short streaks running down some strings
      const l = lane[i];
      let br = 0;
      if (on[l]) {
        const cyc = lenOf[i] + 24, head = (t * sp[l] + ph[l]) % cyc, d = head - v;
        if (d >= 0 && d < 11) br = 1 - d / 11;
      }
      cr = 0.035 + br * 0.965; cg = 0.01 + br * br * 0.12; cb = 0.015 + br * 0.04;
    } else if (m === 2) {                // rainbow chase across the whole canopy
      let h = (u * 0.012 + v * 0.01 - t * 0.22) % 1; if (h < 0) h += 1;
      const h6 = h * 6, f = h6 % 1, q = 1 - f, seg = h6 | 0;
      if (seg === 0) { cr = 1; cg = f; cb = 0; } else if (seg === 1) { cr = q; cg = 1; cb = 0; }
      else if (seg === 2) { cr = 0; cg = 1; cb = f; } else if (seg === 3) { cr = 0; cg = q; cb = 1; }
      else if (seg === 4) { cr = f; cg = 0; cb = 1; } else { cr = 1; cg = 0; cb = q; }
      cr *= 0.9; cg *= 0.9; cb *= 0.9;
    } else {                             // green ripple out from the centre fixture
      const ax = dx[i] - 0.2, az = dz[i] + 3.2, d = Math.sqrt(ax * ax + az * az);
      let s = 0.5 + 0.5 * Math.cos(d * 2.1 - t * 4.2);
      s = s * s * s;
      cr = 0.03 + s * 0.25; cg = 0.12 + s * 0.88; cb = 0.03 + s * 0.2;
    }
  };

  return {
    update(t) {
      const cyc = t / HOLD, m = Math.floor(cyc) % MODES, f = cyc % 1;
      const fade = f > 1 - FADE / HOLD ? (f - (1 - FADE / HOLD)) / (FADE / HOLD) : 0;
      const m2 = (m + 1) % MODES;
      let sr = 0, sg = 0, sb = 0;
      for (let i = 0, o = 0; i < N; i++, o += 3) {
        shade(m, i, t);
        let r = cr, g = cg, b = cb;
        if (fade > 0) {
          shade(m2, i, t);
          r += (cr - r) * fade; g += (cg - g) * fade; b += (cb - b) * fade;
        }
        col[o] = r; col[o + 1] = g; col[o + 2] = b;
        sr += r; sg += g; sb += b;
      }
      dots.instanceColor.needsUpdate = true;
      const inv = 1 / N;
      la.color.setRGB(sr * inv, sg * inv, sb * inv); lb.color.copy(la.color);

      // Stage beams sweep; the back-wall wash breathes.
      for (let i = 0; i < NB; i++) {
        const sw = Math.sin(t * 0.7 + i * 1.3);
        dummy.position.set(-4 + i * 1.6, 4.2, -9.3);
        dummy.rotation.set(-0.35 - 0.25 * (0.5 + 0.5 * Math.sin(t * 0.5 + i)), 0, sw * 0.45);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix(); beams.setMatrixAt(i, dummy.matrix);
      }
      beams.instanceMatrix.needsUpdate = true;
      const w = 0.55 + 0.45 * Math.sin(t * 1.7);
      washMat.color.setRGB(0.08 + 0.14 * w, 0.12 + 0.18 * w, 0.3 + 0.3 * w);
    },
  };
}

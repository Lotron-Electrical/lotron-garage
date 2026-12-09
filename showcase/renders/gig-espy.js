// The Presets, Gershwin Room at the Espy, 16-17 Sep 2023.
// Bars: 6 x 2 m Glint + 3 x 1.5 m Titan (gigs.md line 15, index-gigs.md:27).
// Layout: three 2 m bars each side angled in, three 1.5 m bars across the DJ table (gigs.md line 15; photo IMG_7848, IMG_7872).
// Side bar fan: top ~28 deg, middle ~12 deg, bottom flat, converging inward (estimated from IMG_7848).
// Pixels per bar: 16 on a Glint, 12 on a Titan (render resolution only, pixel count not in records).
// Room: ~11 m wide, ~22 m stage front to back wall, ~6.2 m ceiling (estimated from IMG_7823 ballroom-from-bar view).
// Bar counter down the left wall, dark heritage panelling, ornate ceiling (IMG_7823).
// Chandeliers: 3 down the house, two tiers of candle bulbs each (estimated from IMG_7823 and sheet frames 1-3, 7).
// Stage: deck 1.0 m high, 5 m deep, opening 8.4 m wide x 4.2 m above the deck (estimated from IMG_7848, IMG_7823).
// LED screen: ~5 m x 2.7 m behind the DJ table (estimated from IMG_7848; white glitch content from sheet frames 4, 6).
// DJ table: ~2.6 m wide, 1 m high (estimated from IMG_7848).
// Stage truss: 6 pars front row + 10 pars back row, 4 moving heads (estimated from IMG_7848, IMG_7872 and sheet frames 5-6).
// House rig: 2 rows x 3 moving heads on ceiling pipes (IMG_7823).
// Beams: 6 white/tinted beams in haze, 4 from the stage movers, 2 from the house (sheet frames 2, 5, 6).
// Desk: laptop at the back of the house (index-handset.md:21, sheet frame 8).
// Crowd: plain dark blocks only, no likeness, no faces.

export const meta = { cam: { pos: [1.6, 3.9, 12.5], target: [0, 2.8, -1.6], fov: 52 }, bg: 0x040306 };

export function build(THREE, scene) {
  const D = new THREE.Object3D();
  const C = new THREE.Color();
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  // Room shell (one draw): floor, walls, ceiling seen from inside.
  const W = 11, L = 27, H = 6.2, Z0 = -5;   // room runs z = -5 (back of stage) to z = 22
  const shellGeo = new THREE.BoxGeometry(W, H, L);
  const cols = [];
  const pos = shellGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y > H / 2 - 0.01) C.setHex(0x3a3128);          // ornate ceiling, dim
    else if (y < -H / 2 + 0.01) C.setHex(0x2a1d14);    // dark timber floor
    else C.setHex(0x4a3322);                            // heritage panelling
    cols.push(C.r, C.g, C.b);
  }
  shellGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  const shell = new THREE.Mesh(shellGeo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.BackSide }));
  shell.position.set(0, H / 2, Z0 + L / 2);
  scene.add(shell);

  // Static dark boxes, one InstancedMesh.
  const boxes = [];
  const box = (x, y, z, w, h, d, c) => boxes.push([x, y, z, w, h, d, c]);
  const SD = 1.0, SZ = -5;                               // stage deck height, back edge
  box(0, SD / 2, -2.5, 10.9, SD, 5, 0x15110e);           // stage deck
  box(0, SD + 2.1 + 2.3, -0.15, 11, 2.2, 0.3, 0x0d0a08); // proscenium header (above 4.2 m opening)
  box(-4.95, SD + 2.1, -0.15, 1.1, 4.2, 0.3, 0x0d0a08);  // proscenium left
  box(4.95, SD + 2.1, -0.15, 1.1, 4.2, 0.3, 0x0d0a08);   // proscenium right
  box(0, 0.12, 0.45, 1.2, 0.24, 0.6, 0x15110e);          // stage steps
  box(0, 0.36, 0.25, 1.2, 0.24, 0.4, 0x15110e);
  box(-4.0, SD + 1.0, -0.9, 0.9, 2.0, 0.8, 0x060606);    // stage speakers
  box(4.0, SD + 1.0, -0.9, 0.9, 2.0, 0.8, 0x060606);
  box(-4.4, 5.75, -0.4, 0.8, 0.9, 0.7, 0x060606);        // flown speakers
  box(4.4, 5.75, -0.4, 0.8, 0.9, 0.7, 0x060606);
  box(0, SD + 0.5, -2.0, 2.6, 1.0, 0.8, 0x070707);       // DJ table
  box(0, SD + 1.95, -4.3, 5.3, 2.9, 0.15, 0x050505);     // screen frame
  box(0, 4.75, -0.7, 8.6, 0.1, 0.1, 0x1a1a1a);           // front truss pipe
  box(0, 4.3, -1.9, 8.0, 0.1, 0.1, 0x1a1a1a);            // back truss pipe
  box(-4.35, SD + 1.9, -2.6, 0.12, 3.8, 0.12, 0x1a1a1a); // side uprights holding the angled bars
  box(4.35, SD + 1.9, -2.6, 0.12, 3.8, 0.12, 0x1a1a1a);
  box(0, 5.85, 4, 9, 0.06, 0.06, 0x2a2a2a);              // house rig pipes
  box(0, 5.85, 8, 9, 0.06, 0.06, 0x2a2a2a);
  box(-4.4, 0.55, 12, 1.4, 1.1, 14, 0x1c140e);           // bar counter, left wall
  box(-5.3, 1.4, 12, 0.35, 2.0, 14, 0x120d09);           // back bar shelving
  box(1.8, 0.5, 19.2, 2.0, 1.0, 0.9, 0x120d09);          // control desk at the back
  box(0, 0.6, 22, 11, 1.2, 0.3, 0x150f0a);               // rear wainscot
  const parFront = [], parBack = [], moverStage = [], moverHouse = [];
  for (let i = 0; i < 6; i++) parFront.push([-2.5 + i, 4.55, -0.7]);
  for (let i = 0; i < 10; i++) parBack.push([-3.6 + i * 0.8, 4.1, -1.9]);
  for (const x of [-3.4, -1.2, 1.2, 3.4]) moverStage.push([x, 4.5, -0.3]);
  for (const z of [4, 8]) for (const x of [-2.4, 0, 2.4]) moverHouse.push([x, 5.6, z]);
  for (const p of parFront.concat(parBack)) box(p[0], p[1] + 0.05, p[2], 0.28, 0.3, 0.28, 0x0a0a0a);
  for (const p of moverStage.concat(moverHouse)) box(p[0], p[1] + 0.1, p[2], 0.4, 0.5, 0.35, 0x0b0b0b);
  for (let i = 0; i < 70; i++) {                         // crowd: plain dark blocks
    const x = -3.3 + rnd() * 8.2, z = 0.9 + rnd() * 7.5, h = 1.5 + rnd() * 0.25;
    box(x, h / 2, z, 0.4, h, 0.28, 0x07070a);
  }
  const statMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), boxes.length);
  boxes.forEach((b, i) => {
    D.position.set(b[0], b[1], b[2]); D.rotation.set(0, 0, 0); D.scale.set(b[3], b[4], b[5]); D.updateMatrix();
    statMesh.setMatrixAt(i, D.matrix);
    statMesh.setColorAt(i, C.setHex(b[6]));
  });
  scene.add(statMesh);

  // Pixel bars: 6 x 2 m Glint (16 px) at the sides, 3 x 1.5 m Titan (12 px) on the DJ table.
  const bars = [];   // [startVec, dirVec, length, pixels]
  const angles = [28, 12, 0], innerY = [SD + 2.55, SD + 2.15, SD + 1.75];
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
    const a = angles[k] * Math.PI / 180;
    const inner = new THREE.Vector3(s * 2.6, innerY[k], -2.6);
    const dir = new THREE.Vector3(s * Math.cos(a), Math.sin(a), 0);
    bars.push([inner, dir, 2, 16]);
  }
  bars.push([new THREE.Vector3(-1.5, SD + 1.06, -2.05), new THREE.Vector3(1, 0.035, 0).normalize(), 1.5, 12]);
  bars.push([new THREE.Vector3(1.5, SD + 1.06, -2.05), new THREE.Vector3(-1, 0.035, 0).normalize(), 1.5, 12]);
  bars.push([new THREE.Vector3(-0.75, SD + 0.9, -1.58), new THREE.Vector3(1, 0, 0), 1.5, 12]);
  let nPix = 0; for (const b of bars) nPix += b[3];
  const pixMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), nPix);
  const glowMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }), nPix);
  const pixBar = new Uint8Array(nPix), pixIdx = new Float32Array(nPix);
  const xAxis = new THREE.Vector3(1, 0, 0);
  let n = 0;
  bars.forEach((b, bi) => {
    const seg = b[2] / b[3];
    D.quaternion.setFromUnitVectors(xAxis, b[1]);
    for (let j = 0; j < b[3]; j++) {
      D.position.copy(b[0]).addScaledVector(b[1], seg * (j + 0.5));
      D.scale.set(seg * 0.96, 0.07, 0.07); D.updateMatrix(); pixMesh.setMatrixAt(n, D.matrix);
      D.scale.set(seg * 1.02, 0.24, 0.24); D.updateMatrix(); glowMesh.setMatrixAt(n, D.matrix);
      pixBar[n] = bi; pixIdx[n] = bi < 6 ? j : (bi === 7 ? 11 - j : j);
      pixMesh.setColorAt(n, C.setRGB(1, 1, 1)); glowMesh.setColorAt(n, C);
      n++;
    }
  });
  scene.add(pixMesh, glowMesh);

  // LED screen as a 20 x 10 tile grid so the content can flicker like the footage.
  const TX = 20, TY = 10, SW = 5, SH = 2.7;
  const scr = new THREE.InstancedMesh(new THREE.PlaneGeometry(SW / TX * 0.98, SH / TY * 0.98), new THREE.MeshBasicMaterial(), TX * TY);
  for (let j = 0; j < TY; j++) for (let i = 0; i < TX; i++) {
    D.quaternion.identity(); D.scale.set(1, 1, 1);
    D.position.set(-SW / 2 + (i + 0.5) * SW / TX, SD + 0.6 + (j + 0.5) * SH / TY, -4.2);
    D.updateMatrix(); scr.setMatrixAt(j * TX + i, D.matrix); scr.setColorAt(j * TX + i, C.setRGB(0.5, 0.5, 0.6));
  }
  scene.add(scr);

  // Fixture faces (emitters): pars and mover lenses, one InstancedMesh.
  const faces = parFront.concat(parBack, moverStage, moverHouse);
  const faceMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshBasicMaterial(), faces.length);
  faces.forEach((p, i) => {
    D.quaternion.identity(); D.scale.set(1, 1, 1); D.position.set(p[0], p[1] - 0.12, p[2]); D.updateMatrix();
    faceMesh.setMatrixAt(i, D.matrix); faceMesh.setColorAt(i, C.setRGB(1, 1, 1));
  });
  scene.add(faceMesh);

  // Chandeliers: 3 down the house, two rings of candle bulbs each, dark frames.
  const chand = [[-1.6, 4.4, 5], [-1.6, 4.4, 11], [-1.6, 4.4, 17]];
  const bulbs = [];
  const ringMesh = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.035, 4, 20), new THREE.MeshLambertMaterial({ color: 0x6a5238 }), chand.length * 2);
  chand.forEach((c, ci) => {
    [[0.75, 0], [0.4, 0.45]].forEach(([r, dy], ti) => {
      D.position.set(c[0], c[1] + dy, c[2]); D.rotation.set(Math.PI / 2, 0, 0); D.scale.set(r, r, r); D.updateMatrix();
      ringMesh.setMatrixAt(ci * 2 + ti, D.matrix);
      const k = ti ? 6 : 10;
      for (let i = 0; i < k; i++) {
        const a = i / k * Math.PI * 2;
        bulbs.push([c[0] + Math.cos(a) * r, c[1] + dy + 0.12, c[2] + Math.sin(a) * r]);
      }
    });
  });
  D.rotation.set(0, 0, 0);
  const bulbMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.035, 0.09, 0.035), new THREE.MeshBasicMaterial({ color: 0xffc98a }), bulbs.length + chand.length);
  bulbs.forEach((p, i) => { D.position.set(p[0], p[1], p[2]); D.scale.set(1, 1, 1); D.updateMatrix(); bulbMesh.setMatrixAt(i, D.matrix); });
  chand.forEach((c, i) => {   // drop rods to the ceiling, dark
    D.position.set(c[0], (c[1] + H) / 2, c[2]); D.scale.set(0.6, (H - c[1]) / 0.09, 0.6); D.updateMatrix();
    bulbMesh.setMatrixAt(bulbs.length + i, D.matrix); bulbMesh.setColorAt(bulbs.length + i, C.setHex(0x1a140f));
  });
  for (let i = 0; i < bulbs.length; i++) bulbMesh.setColorAt(i, C.setHex(0xffc98a));
  scene.add(ringMesh, bulbMesh);

  // Laptop screen at the desk.
  const lap = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.32), new THREE.MeshBasicMaterial({ color: 0x6a7c9a }));
  lap.position.set(1.8, 1.2, 19.0); lap.rotation.y = Math.PI;
  scene.add(lap);

  // Beams: additive open cones, bright at the lens, fading out (vertex colours), one InstancedMesh.
  const BL = 9.5;
  const coneGeo = new THREE.ConeGeometry(0.85, BL, 16, 1, true);
  coneGeo.translate(0, -BL / 2, 0);
  const cp = coneGeo.attributes.position, cc = [];
  for (let i = 0; i < cp.count; i++) { const f = 1 + cp.getY(i) / BL * 0.92; cc.push(f, f, f); }
  coneGeo.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3));
  const beamSrc = moverStage.concat([moverHouse[0], moverHouse[2]]);
  const beams = new THREE.InstancedMesh(coneGeo, new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide }), beamSrc.length);
  for (let i = 0; i < beamSrc.length; i++) beams.setColorAt(i, C.setRGB(1, 1, 1));
  scene.add(beams);

  // Haze glow over the stage (fake bounce) and two point lights for floor/wall spill.
  const haze = new THREE.Mesh(new THREE.PlaneGeometry(9, 4.6), new THREE.MeshBasicMaterial({
    color: 0x3040a0, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false }));
  haze.position.set(0, SD + 2.4, -0.5);
  scene.add(haze);
  const stageLight = new THREE.PointLight(0x4050ff, 14, 22, 1.4);
  stageLight.position.set(0, 4, 1.5);
  const houseLight = new THREE.PointLight(0xff3080, 6, 18, 1.6);
  houseLight.position.set(0, 5.2, 9);
  scene.add(stageLight, houseLight);

  // Looks from the footage: blue/white, magenta room, red/amber, cyan-green.
  const looks = [
    [new THREE.Color(0x3048ff), new THREE.Color(0xdde6ff), new THREE.Color(0x6a40ff)],
    [new THREE.Color(0xff1fa8), new THREE.Color(0xffd0f0), new THREE.Color(0xc020ff)],
    [new THREE.Color(0xff3010), new THREE.Color(0xffb050), new THREE.Color(0xff6a00)],
    [new THREE.Color(0x00e0c0), new THREE.Color(0xd0fff4), new THREE.Color(0x2090ff)],
  ];
  const base = new THREE.Color(), hi = new THREE.Color(), acc = new THREE.Color(), tmp = new THREE.Color();
  const LOOK = 7, FADE = 1.2;
  const beamPos = beamSrc.map(p => new THREE.Vector3(p[0], p[1] - 0.15, p[2]));

  return {
    update(t) {
      if (!(t > 0)) t = 0;   // the first frame can arrive with a slightly negative t
      const li = Math.floor(t / LOOK), lt = t - li * LOOK;
      const a = looks[li % 4], b = looks[(li + 1) % 4];
      const f = lt > LOOK - FADE ? (lt - (LOOK - FADE)) / FADE : 0;
      base.copy(a[0]).lerp(b[0], f); hi.copy(a[1]).lerp(b[1], f); acc.copy(a[2]).lerp(b[2], f);
      const mode = li % 3;   // 0 chase out from the centre, 1 strobe pulse, 2 colour wave

      for (let i = 0; i < nPix; i++) {
        const bi = pixBar[i], j = pixIdx[i];
        let k;
        if (mode === 0) { const s = Math.sin(t * 5 - j * 0.55 - (bi % 3) * 0.9); k = s > 0 ? s * s * s : 0; }
        else if (mode === 1) k = (Math.floor(t * 4 + bi * 0.5) % 2) ? 1 : 0.15;
        else k = 0.5 + 0.5 * Math.sin(t * 2.2 + j * 0.3 + bi);
        tmp.copy(base).lerp(hi, k);
        pixMesh.setColorAt(i, tmp);
        glowMesh.setColorAt(i, tmp.multiplyScalar(0.4 + 0.6 * k));
      }
      pixMesh.instanceColor.needsUpdate = true; glowMesh.instanceColor.needsUpdate = true;

      // Screen: grey-white glitch content with a tint of the look.
      for (let i = 0; i < TX * TY; i++) {
        const x = i % TX, y = (i / TX) | 0;
        const r = Math.sin(x * 12.9898 + y * 78.233 + Math.floor(t * 6) * 3.7) * 43758.5453;
        const nz = r - Math.floor(r);
        const v = 0.35 + 0.55 * nz * (0.6 + 0.4 * Math.sin(t * 1.3 + y * 0.5));
        tmp.setRGB(v, v, v).lerp(base, 0.18);
        scr.setColorAt(i, tmp);
      }
      scr.instanceColor.needsUpdate = true;

      // Fixture faces: pars on the accent colour, movers white.
      for (let i = 0; i < faces.length; i++) {
        if (i < 16) tmp.copy(i % 2 ? acc : base).multiplyScalar(0.6 + 0.4 * Math.sin(t * 3 + i));
        else tmp.copy(hi);
        faceMesh.setColorAt(i, tmp);
      }
      faceMesh.instanceColor.needsUpdate = true;

      // Beams sweep: stage movers fan over the crowd, house movers sweep the stage.
      for (let i = 0; i < beamPos.length; i++) {
        const stage = i < 4, s = i % 2 ? 1 : -1;
        const pan = stage ? s * (0.25 + 0.45 * Math.sin(t * 0.7 + i)) : 0.4 * Math.sin(t * 0.5 + i);
        const tilt = stage ? -(0.45 + 0.3 * Math.sin(t * 0.9 + i * 1.3)) : 0.55 + 0.15 * Math.sin(t * 0.6 + i);
        D.position.copy(beamPos[i]); D.rotation.set(tilt, pan, 0, 'YXZ'); D.scale.set(1, 1, 1); D.updateMatrix();
        beams.setMatrixAt(i, D.matrix);
        beams.setColorAt(i, tmp.copy(hi).lerp(base, stage ? 0.15 : 0.45));
      }
      beams.instanceMatrix.needsUpdate = true; beams.instanceColor.needsUpdate = true;

      haze.material.color.copy(base);
      stageLight.color.copy(base);
      houseLight.color.copy(acc);
      houseLight.intensity = 4 + 2 * Math.sin(t * 1.7);
    },
  };
}

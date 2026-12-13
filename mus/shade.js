// Shader-grade fields for the ceiling (Lloyd 13 Dec 14:15: "we're really just lacking that beauty and complexity ...
// shaders and complex patterns could really benefit"; 14:16 Shadertoy as the quality bar). Written here from the
// general techniques (value noise, fbm, domain warping, voronoi, polar folding, wave interference); no Shadertoy code is
// copied, so there is no licence to carry.
//
// Each field gives a level k 0..1 with thin bright peaks and wide dark troughs, plus a tone 0..1 that picks between the
// passage's two colours. Black is most of every field: the music decides how much of it lights (show.js).
const im = Math.imul;
function h2(i, j) { let n = im(i, 374761393) + im(j, 668265263) | 0; n = im(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296 }
function vn(x, y) { const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = h2(i, j), b = h2(i + 1, j), c = h2(i, j + 1), d = h2(i + 1, j + 1); return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy }
function fbm(x, y, o = 4) { let s = 0, a = .5, n = 0; for (let k = 0; k < o; k++) { s += a * vn(x, y); n += a; const X = 1.6 * x + 1.2 * y + 5.1, Y = -1.2 * x + 1.6 * y + 2.3; x = X; y = Y; a *= .5 } return s / n }
const R = { k: 0, tone: 0 };
const ridge = (x, p) => Math.pow(Math.max(0, 1 - Math.abs(2 * x - 1)), p);

// INK: smoke folded into itself (fbm of fbm of fbm); thin bright veins where it folds. Weight, slow, organic.
function ink(u, v, T, P) { const x = u * .9, y = v * .9, qx = fbm(x + T * .07, y, 3), qy = fbm(x + 5.2, y + 1.3 - T * .05, 3);   // three octaves: a fourth only adds grain the dot grid cannot draw
  const w = 2.2 + 1.5 * P.warp, r = fbm(x + w * qx + T * .11, y + w * qy - T * .08, 3); R.k = ridge(r, 9 - 3 * P.open); R.tone = qx; return R }
// CRACKLE: living cells (jittered voronoi); the walls between them glow. Breaking, tension, release.
function crackle(u, v, T, P) { const s = 1.7 + P.dense * 1.1 + .2 * dv(P), x = u * s, y = v * s, i0 = Math.floor(x), j0 = Math.floor(y); let d1 = 9, d2 = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const ci = i0 + i, cj = j0 + j, h = h2(ci, cj), g = h2(cj + 17, ci - 9),
    px = ci + .5 + .42 * Math.sin(T * .7 + 6.28 * h), py = cj + .5 + .42 * Math.cos(T * .6 + 6.28 * g), d = (x - px) ** 2 + (y - py) ** 2;
    if (d < d1) { d2 = d1; d1 = d; id = h } else if (d < d2) d2 = d }
  const e = Math.sqrt(d2) - Math.sqrt(d1); R.k = Math.exp(-e * (8 - 3 * P.open)); R.tone = id; return R }   // wide walls: thin ones broke into loose dots on the 40 x 46 grid
// KALEIDO: the smoke folded into a mirror wheel that turns with the song; the corners outside the wheel stay black. Peak, joy, ceremony.
function kaleido(u, v, T, P) { const d = dv(P), n = Math.min(11, 5 + 2 * Math.round(P.dense * 2) + 2 * d), r = Math.hypot(u, v); let a = Math.atan2(v, u) + T * .12 * (d % 2 ? -1 : 1); const seg = 2 * Math.PI / n;   // each return: two more mirrors, turning the other way
  a = ((a % seg) + seg) % seg; a = Math.abs(a - seg / 2); const x = r * Math.cos(a) * 1.0, y = r * Math.sin(a) * 1.0;
  const q = fbm(x - T * .25, y + T * .1, 3), f = fbm(x + 2.5 * q, y + 2.5 * q - T * .2, 3); R.k = ridge(f, 9 - 2.5 * P.open) * Math.min(1, r * 3) * Math.max(0, Math.min(1, (1.45 - r) * 3)); R.tone = q * .8 + r * .4;
  if (d >= 2) { const rr = r - .3 - .05 * Math.sin(T * .8), kr = ln(rr, .045) * (.6 + .4 * Math.cos(a * n * 2)); if (kr > R.k) { R.k = kr; R.tone = 1 } } return R }   // a third visit wears a jewelled ring round its heart
// CAUSTIC: light through moving water, three wave trains crossing; the bright net where they agree. Flow, shimmer.
function caustic(u, v, T, P) { const s = 4 + 2 * P.dense, x = u * s + .6 * fbm(u * 2, v * 2 + T * .2, 2), y = v * s;
  const a = Math.sin(x * 1.0 + y * .3 + T * 1.1), b = Math.sin(-x * .55 + y * .9 + T * .8 + 1.7), c = Math.sin(-x * .45 - y * 1.05 + T * 1.3 + 4.1);
  const m = Math.abs(a + b + c) / 3; R.k = Math.pow(Math.max(0, 1 - m), 9 - 4 * P.open); R.tone = .5 + .5 * a; return R }
// AURORA: curtains hanging along the room, swaying with the sub. Float, memory, the bass as a presence.
function aurora(u, v, T, P) { if (dv(P) >= 1) v = .3 - 1.3 * Math.abs(v);   // grown (the closing curtains): hung from both ends of the room, reaching for the middle
  const sw = fbm(v * 1.3, T * .15, 3) * 2 - 1, x = u + .5 * sw, f = fbm(x * 3.2, v * .6 + T * .1, 3);
  const band = ridge(f, 2.6 - P.open), fall = dv(P) >= 1 ? .65 + .35 * Math.cos(v * 2.2 + T * .2) : .4 + .6 * Math.max(0, Math.cos(v * 1.3 + Math.sin(T * .3))); R.k = band * fall; R.tone = (v + 1) * .5; return R }   // grown (the closing curtains): they hang the full length of the room
// TUNNEL: rings rushing toward the middle, the room pulled into the drop. Tension, rise; only for the build.
function tunnel(u, v, T, P) { const g = P.g || 0, rot = g >= 2 ? T * .12 : 0, c = Math.cos(rot), sn = Math.sin(rot), x = u * c - v * sn, y = u * sn + v * c, ax = Math.abs(x), ay = Math.abs(y), a = Math.atan2(v, u);
  const hx = Math.max(ax * .866 + ay * .5, ay), r = (g >= 1 ? hx : Math.hypot(u, v)) + .02, tw = .35 * (fbm(Math.cos(a) * 1.2 + 4, Math.sin(a) * 1.2 + T * .3, 2) - .5) * (g >= 1 ? .3 : 1);   // grown: the rings turn hexagonal (the kit's heartbeat shape) and the hall turns
  const z = -Math.log(r) * 1.7 + T * (.15 + .3 * P.dense) + tw, ring = .5 + .5 * Math.cos(z * 6.2832); R.k = Math.pow(ring, 12) * Math.min(1, r * 4); R.tone = .5 + .5 * Math.cos(a * 3 + T * .2);
  if (g >= 1) { const ns = g >= 3 ? 12 : 6, aa = a - rot - (g >= 2 ? Math.log(r) * .9 : 0), f = fr(aa * ns / TAU + .5 / ns * (g >= 3 ? 0 : 1)), sd = Math.min(f, 1 - f) * TAU / ns * r, run = .5 + .5 * Math.cos((Math.log(r) * 2.4 + T * .9) * TAU);   // spokes down the hall, light running in along them; from the third stage they twist
    const ks = ln(sd, .055) * (.55 + .45 * run * run) * Math.min(1, r * 5) * Math.max(0, Math.min(1, (1.4 - r) * 3)); if (ks > R.k) { R.k = ks; R.tone = 1 } }
  if (g >= 4) { const z2 = -Math.log(Math.max(Math.abs(u) * .866 + Math.abs(v) * .5, Math.abs(v)) + .02) * 1.7 - T * (.1 + .2 * P.dense), k2 = Math.pow(.5 + .5 * Math.cos(z2 * 6.2832), 14) * .8 * Math.min(1, r * 4); if (k2 > R.k) { R.k = k2; R.tone = 0 } }   // a second hall turning back through the first
  return R }   // thin rings, evenly spaced to the eye (log-polar), flowing inward
// RAYS: a sunburst of thin beams from the middle, turning one notch per bar, light running outward along them. Joy, bounce.
function rays(u, v, T, P) { const n = 8 + 4 * Math.round(P.dense * 2), r = Math.hypot(u, v) + .01, a = Math.atan2(v, u) + T * .1, b = .5 + .5 * Math.cos(a * n);
  const run = .5 + .5 * Math.cos((r * 3 - T * .5) * 6.2832); R.k = Math.pow(b, 14) * (.6 + .4 * Math.pow(run, 3)) * Math.min(1, r * 5) * Math.max(0, Math.min(1, (1.5 - r) * 2)); R.tone = run; return R }
// PETALS: two rose curves turning against each other, a flower that opens and closes on the bar. Bloom, celebration.
function petals(u, v, T, P) { const r = Math.hypot(u, v), a = Math.atan2(v, u), k1 = 3 + Math.round(P.dense * 2), k2 = k1 + 2, br = .55 + .25 * Math.sin(T * .4);
  const d1 = r - (.2 + br * Math.abs(Math.cos(k1 * (a + T * .08)))), d2 = r - (.15 + br * .8 * Math.abs(Math.cos(k2 * (a - T * .06))));
  R.k = Math.max(Math.exp(-d1 * d1 / .009), .8 * Math.exp(-d2 * d2 / .007)); R.tone = Math.exp(-d2 * d2 / .007) > Math.exp(-d1 * d1 / .009) ? 1 : 0; return R }
// LATTICE: two sets of rings from two centres that circle each other, crossing in a moving moire. Dialogue, play.
function lattice(u, v, T, P) { const g = P.g || 0, nC = g < 1 ? 2 : g < 3 ? 3 : g < 5 ? 4 : 6, f = 4.5 + 2 * P.dense - (nC > 3 ? .8 : 0), sp = (.15 + .03 * g) * (g % 2 ? -1 : 1), Rc = .45 + (g >= 3 ? .1 : 0);
  if (g >= 2) u = Math.abs(u);   // from the third stage the moire is mirrored down the room: the mesh becomes a symmetric emblem
  let k = 0, best = 0, bi = 0; for (let i = 0; i < nC; i++) { const an = T * sp + i * TAU / nC, cx = Rc * Math.cos(an), cy = Rc * Math.sin(an), dx = u - cx, dy = v - cy;
    const d = g >= 5 ? Math.max(Math.abs(dx) * .866 + Math.abs(dy) * .5, Math.abs(dy)) : Math.hypot(dx, dy), w = Math.pow(.5 + .5 * Math.cos((d * f - T * .6) * 3.1416), 6);   // the last stages draw hexagonal ripples
    k += w; if (w > best) { best = w; bi = i } }
  R.k = Math.min(1, nC > 2 ? Math.max(best, (k - best) * .55) * 1.1 : k); R.tone = nC > 2 ? bi / (nC - 1) : bi ? 0 : 1;
  if (g >= 4) { const r = Math.hypot(u, v), kr = Math.pow(.5 + .5 * Math.cos((r * 3.2 - T * .9) * TAU), 10) * Math.max(0, 1 - r * .9); if (kr > R.k) { R.k = kr; R.tone = 1 } }   // a heart in the middle, beating rings outward
  return R }
// SPIRAL: arms of a galaxy winding in to the middle, turning faster as the build climbs. Pull, swirl, rise.
function spiral(u, v, T, P) { const d = dv(P), r = Math.hypot(u, v) + .02, a = Math.atan2(v, u), arms = 3 + 2 * Math.min(2, d), dir = d % 2 ? -1 : 1, z = a * arms * dir + Math.log(r) * 5 - T * (.4 + .8 * P.dense);   // each return: two more arms, winding the other way
  const w = .5 + .5 * Math.cos(z), ed = Math.min(1, r * 4) * Math.max(0, Math.min(1, (1.5 - r) * 2)); R.k = Math.pow(w, 16) * ed; R.tone = .5 + .5 * Math.cos(a + T * .1);
  if (d >= 1) { const z2 = -a * arms * dir + Math.log(r) * 5 - T * (.3 + .5 * P.dense), k2 = Math.pow(.5 + .5 * Math.cos(z2), 18) * .75 * ed; if (k2 > R.k) { R.k = k2; R.tone = 1 } }   // and a second galaxy turning back through it
  if (d >= 2) { const kc = ln(r - .18 - .06 * Math.sin(T * 1.2), .04); if (kc > R.k) { R.k = kc; R.tone = 0 } }
  return R }


// ---- the wider library (Lloyd 22:29: "we need more variety ... each light show is unique"). Every line is at least two dots
// wide (a thinner line on a 40 x 46 ceiling breaks into faint dots, Joe 22:58), and P.dev (how many times this look has come
// back in the song) develops it on each return: more arms, a wider spread, the other way round.
const TAU = 6.2832, ln = (d, w) => Math.exp(-d * d / (w * w)), fr = x => x - Math.floor(x), dv = P => Math.min(3, P.dev || 0), edge = r => Math.min(1, r * 4) * Math.max(0, Math.min(1, (1.5 - r) * 2));
// SHARDS: the room broken into turning wedges, their cracks lit and wobbling. Impact, fracture.
function shards(u, v, T, P) { const r = Math.hypot(u, v) + .01, n = 5 + 2 * Math.round(P.dense * 2) + 2 * dv(P), a = Math.atan2(v, u) + T * .09 * (dv(P) % 2 ? -1 : 1);
  const f = fr(a * n / TAU + .12 * Math.sin(T * .7 + r * 4)), d = Math.min(f, 1 - f) * TAU / n * r, rr = fr(r * 2.2 - T * .25 + .2 * Math.sin(a * 3));
  R.k = Math.max(ln(d, .045), .7 * ln(Math.min(rr, 1 - rr) / 2.2, .03)) * edge(r); R.tone = fr(Math.floor(a * n / TAU) * .37); return R }
// HEXGRID: a honeycomb; its walls glow and single cells flare in turn. Machine, rhythm, order.
function hexgrid(u, v, T, P) { const s = 1.7 + P.dense * .8 + .3 * dv(P), x = u * s + T * .05, y = v * s, q = x * 1.1547, rr = y - q * .5;
  const ci = Math.round(q), cj = Math.round(rr); let d1 = 9, d2 = 9, id = 0;
  for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const i = ci + di, j = cj + dj, cx = i / 1.1547, cy = j + i * .5, d = Math.hypot(x - cx, y - cy); if (d < d1) { d2 = d1; d1 = d; id = h2(i, j) } else if (d < d2) d2 = d }
  const wall = ln((d2 - d1) * .5, .06), fl = Math.pow(Math.max(0, Math.sin(T * 1.3 + id * 40)), 12) * .6; R.k = Math.min(1, wall + fl * (1 - wall)); R.tone = id; return R }
// STARBURST: star outlines opening out from the middle, one inside the next. Fanfare, arrival.
function starburst(u, v, T, P) { const r = Math.hypot(u, v) + .01, n = 5 + Math.round(P.dense * 2) + dv(P), a = Math.atan2(v, u) + T * .06, seg = TAU / n, m = Math.abs(fr(a / seg) - .5) * 2;
  const sr = r * (1 - .38 * (1 - m)), z = sr * 3.2 - T * .35, w = Math.min(fr(z), 1 - fr(z)); R.k = ln(w / 3.2, .03) * edge(r); R.tone = fr(Math.floor(z) * .41); return R }
// HELIX: strands twisting the length of the room in pairs, crossing over each other. DNA, drive, travel.
function helix(u, v, T, P) { const rows = 2 + Math.round(P.dense) + (dv(P) > 1 ? 1 : 0), sp = 2 / rows; let k = 0, tone = 0;
  for (let i = 0; i < rows; i++) { const y0 = -1 + sp * (i + .5), ph = u * (3 + dv(P)) - T * .8 + i * 1.7, A = sp * .32;
    const d1 = v - y0 - A * Math.sin(ph), d2 = v - y0 + A * Math.sin(ph), k1 = ln(d1, .05) * (.55 + .45 * Math.cos(ph)), k2 = ln(d2, .05) * (.55 - .45 * Math.cos(ph));
    if (k1 > k) { k = k1; tone = 0 } if (k2 > k) { k = k2; tone = 1 } } R.k = k; R.tone = tone; return R }
// PLASMA: the contour lines of four crossing waves, drawn like a map that never sits still. Heat, haze, trance.
function plasma(u, v, T, P) { const g = P.g || 0, s = 1 + .3 * dv(P) + .05 * Math.min(3, g);
  if (g >= 1 && g < 3) u = Math.abs(u); if (g === 2) v = Math.abs(v);   // grown: mirrored down the room, then both ways
  if (g >= 3) { const n = g >= 4 ? 8 : 6, r = Math.hypot(u, v), seg = TAU / n; let a = Math.atan2(v, u) + T * .03; a = Math.abs(((a % seg) + seg) % seg - seg / 2); u = r * Math.cos(a); v = r * Math.sin(a) }   // then folded into a six, then eight, mirror wheel
  const f = Math.sin(u * 3 * s + T * .5) + Math.sin(v * 3.6 * s - T * .35) + Math.sin((u + v) * 2.6 * s + T * .25) + Math.sin(Math.hypot(u, v) * 5 * s - T * .6);
  const c = fr(f * (.45 + .2 * P.dense)); R.k = ln(Math.min(c, 1 - c), .08); R.tone = .5 + .5 * Math.sin(f);
  if (g >= 4) { const r = Math.hypot(u, v), kr = ln(r - .25 - .5 * fr(T * .25), .05) * .9; if (kr > R.k) { R.k = kr; R.tone = 1 } }   // the last stage breathes a ring out from its heart
  return R }
// CHECKER: a chequerboard bent by a slow wave and turning; its seams light. Club floor, geometry, play.
function checker(u, v, T, P) { const a = T * .05 * (dv(P) % 2 ? -1 : 1), c = Math.cos(a), sn = Math.sin(a), s = 2.4 + P.dense + .4 * dv(P);
  let x = (u * c - v * sn) * s, y = (u * sn + v * c) * s; x += .35 * Math.sin(y * 1.3 + T * .5); y += .35 * Math.sin(x * 1.1 - T * .4);
  const ex = Math.min(fr(x), 1 - fr(x)), ey = Math.min(fr(y), 1 - fr(y)); R.k = Math.max(ln(ex / s, .03), ln(ey / s, .03)); R.tone = (Math.floor(x) + Math.floor(y)) & 1; return R }
// FAN: lighthouse blades sweeping the room, each dragging a fading tail. Search, sweep, anthem.
function fan(u, v, T, P) { const r = Math.hypot(u, v) + .01, n = 2 + Math.round(P.dense * 2) + dv(P), a = Math.atan2(v, u), z = fr((a * n - T * 1.2 * (dv(P) % 2 ? -1 : 1)) / TAU);
  R.k = Math.min(1, ln(Math.min(z, 1 - z) * TAU / n * Math.max(.3, r), .06) + .55 * Math.exp(-z * 9)) * Math.min(1, r * 6) * Math.max(0, Math.min(1, (1.45 - r) * 2)); R.tone = z; return R }
// MANDALA: rings of scalloped petals turning against each other, one ring inside the next. Ritual, symmetry, build of layers.
function mandala(u, v, T, P) { const d = dv(P), r = Math.hypot(u, v), a = Math.atan2(v, u), L = 2 + Math.round(P.dense) + (d > 0 ? 1 : 0), dep = .07 + .025 * Math.min(2, d); let k = 0, tone = 0;   // each return: more petals, deeper scallops
  for (let i = 0; i < L; i++) { const ri = .22 + .3 * i + (d >= 2 ? .035 * Math.sin(T * .9 + i * 1.7) : 0), n = 6 + 4 * i + 2 * d, dd = r - ri - dep * Math.abs(Math.cos(n * .5 * (a + (i % 2 ? 1 : -1) * T * .08 * (1 + .5 * d)))), kk = ln(dd, .045); if (kk > k) { k = kk; tone = i / L }
  }
  if (d >= 2) { const ns = 8, f = fr((a - T * .05 * (d > 2 ? -1 : 1)) * ns / TAU), sd = Math.min(f, 1 - f) * TAU / ns * r, ks = ln(sd, .05) * (.55 + .45 * Math.cos(r * 9 - T * 1.5)) * Math.min(1, Math.max(0, r - .15) * 5) * Math.max(0, Math.min(1, (1.3 - r) * 3)); if (ks > k) { k = ks; tone = 1 } }   // spokes binding the rings into a wheel, light running out along them
  if (d >= 3) { const ss = TAU / 6, q = Math.abs(fr((a + T * .1) / ss) - .5) * 2, sr = r * (1 - .45 * (1 - q)), kc = ln(sr - .14, .04); if (kc > k) { k = kc; tone = 0 } }   // the fourth visit: a star at its heart
  R.k = k; R.tone = tone; return R }
// ZIGZAG: chevrons marching down the room like lightning bolts. Urgency, march, the build.
function zigzag(u, v, T, P) { const fq = 2 + P.dense + .5 * dv(P), tri = Math.abs(fr(u * fq * .5) - .5) * 2, z = v * 2.4 + tri * (.6 + .3 * P.dense) - T * .7, w = Math.min(fr(z), 1 - fr(z));
  R.k = ln(w / 2.4, .03); R.tone = fr(Math.floor(z) * .29); return R }
// BLOOM: circles opening from scattered points and fading as they grow, like drops on a pond. Release, scatter, rain of joy.
function bloom(u, v, T, P) { const N = 5 + Math.round(P.dense * 3) + dv(P); let k = 0, tone = 0;
  for (let i = 0; i < N; i++) { const per = 2.4 + 1.3 * h2(i, 3), ph = (T / per + h2(i, 9)), c = Math.floor(ph), f = ph - c, cx = (h2(i * 7 + c, 1) - .5) * 1.6, cy = (h2(i * 5 + c, 2) - .5) * 1.6;
    const kk = ln(Math.hypot(u - cx, v - cy) - f * .9, .05) * (1 - f) * Math.min(1, f * 6); if (kk > k) { k = kk; tone = h2(i, c) } } R.k = Math.min(1, k * 1.4); R.tone = tone; return R }
// WEAVE: threads across and threads down, waving over and under each other. Craft, groove, interlock.
function weave(u, v, T, P) { const n = 3 + Math.round(P.dense * 2) + dv(P); let k = 0, tone = 0;
  for (let i = 0; i < n; i++) { const o = -1 + 2 * (i + .5) / n, ka = ln(v - o - .1 * Math.sin(u * 3 + T * .6 + i), .045), kb = ln(u - o - .1 * Math.sin(v * 3 - T * .5 + i * 1.3), .045);
    if (ka > k) { k = ka; tone = 0 } if (kb > k) { k = kb; tone = 1 } } R.k = k; R.tone = tone; return R }
// GRID3D: a floor and a roof of grid lines rushing past, seen down a long hall. Speed, travel, a road at night. Every line is
// kept at least ~3 dots from the next on screen and the hall fades out well before the horizon, where the lines would bunch
// into a moire band (the clutter seen in the 13 Dec renders).
function grid3d(u, v, T, P) { const y = Math.abs(v) + .04, z = .55 / y, x = u * z * (1 + .3 * dv(P)), sp = .6 + .5 * P.dense;
  const gxw = Math.min(fr(x * 1.4), 1 - fr(x * 1.4)) / (z * 1.4), zz = z - T * sp, gzw = Math.min(fr(zz), 1 - fr(zz)) * y * y / .55;
  const fade = Math.max(0, Math.min(1, (y - .34) / .3)); R.k = Math.max(ln(gxw, .035), ln(gzw, .03)) * fade * fade; R.tone = v > 0 ? 1 : 0; return R }
// LISSAJOUS: one long curve looping through itself, its shape changing slowly. Thought, line, the hook drawn in the air.
const LJ = { key: '', x: new Float32Array(160), y: new Float32Array(160) };   // low ratios only: 3:4 and up crossed itself into a beaded mesh on the dot grid
function lissajous(u, v, T, P) { const A = dv(P) > 1 ? 2 : 1, B = A + 1, key = A + '|' + B + '|' + T; if (LJ.key !== key) { LJ.key = key; for (let i = 0; i < 160; i++) { const s = i / 160 * TAU; LJ.x[i] = .8 * Math.sin(A * s + T * .2); LJ.y[i] = .85 * Math.sin(B * s + T * .05) } }
  let d = 9, tb = 0; for (let i = 0; i < 160; i++) { const dd = (u - LJ.x[i]) ** 2 + (v - LJ.y[i]) ** 2; if (dd < d) { d = dd; tb = i } }
  R.k = ln(Math.sqrt(d), .06); R.tone = tb / 160; return R }
// COMET: bright heads on oval orbits, each trailing a long fading tail. Chase, momentum, sparkle.
function comet(u, v, T, P) { const N = 5 + Math.round(P.dense * 2) + dv(P), r = Math.hypot(u, v), a = Math.atan2(v, u); let k = 0, tone = 0;
  for (let i = 0; i < N; i++) { const ro = .3 + .65 * (i + .5) / N, w = (i % 2 ? -1 : 1) * (.9 + .4 * h2(i, 4)), hd = T * w + h2(i, 5) * TAU, dr = r - ro * (1 + .12 * Math.cos(2 * a + i));
    const beh = fr(((hd - a) * Math.sign(w)) / TAU), kk = ln(dr, .055) * Math.exp(-beh * 2.2); if (kk > k) { k = kk; tone = i / N } } R.k = k; R.tone = tone; return R }
// DUNES: ripples in sand, long parallel lines bent by a slow wind. Calm, distance, a desert at dawn.
function dunes(u, v, T, P) { const g = fbm(u * 1.2 + 7, v * 1.2 + T * .04, 3), z = (v * Math.cos(.3 * dv(P)) + u * Math.sin(.3 * dv(P))) * 3.2 + g * 2.4 + T * .12, w = Math.min(fr(z), 1 - fr(z));
  R.k = ln(w / 3.2, .035) * (.55 + .45 * g); R.tone = g; return R }
// RAIN: streaks falling down the room at their own speeds. Melancholy, patience, the quiet before.
function rain(u, v, T, P) { const cols = 16 + Math.round(P.dense * 8) + 3 * dv(P), x = (u + 1) * .5 * cols, ci = Math.floor(x), dx = (x - ci - .5) / cols * 2;
  const h = h2(ci, 31), y = fr(-v * .35 + T * (.18 + .25 * h) + h * 7), tail = y > .95 ? (y - .95) / .05 : Math.exp(-y * 6); R.k = ln(dx, .03) * tail; R.tone = h; return R }
// ORBIT: arcs of light running round circles at different speeds, never a full ring. Clockwork, waiting, gentle motion.
function orbit(u, v, T, P) { const r = Math.hypot(u, v), a = Math.atan2(v, u), n = 3 + Math.round(P.dense * 2) + dv(P); let k = 0, tone = 0;
  for (let i = 0; i < n; i++) { const ri = .2 + 1.05 * (i + .5) / n, sp = (i % 2 ? -1 : 1) * (.35 + .5 * h2(i, 2)), z = fr((a - T * sp) / TAU * 2 + h2(i, 8)), arc = Math.pow(Math.max(0, Math.sin(z * 3.1416)), 3);
    const kk = ln(r - ri, .045) * arc; if (kk > k) { k = kk; tone = i / n } } R.k = k; R.tone = tone; return R }
// VEIL: sheets of silk drifting over each other, wide and soft. Float, tenderness, a held chord.
function veil(u, v, T, P) { if (dv(P) >= 1) { u *= 1.7; v *= 1.7 }   // grown (the closing silk): finer folds, so it fills the room
  const f1 = Math.sin(u * 2.2 + Math.sin(v * 1.6 + T * .22) * 1.6 + T * .1), f2 = Math.sin(v * 2 - Math.sin(u * 1.3 - T * .17) * 1.8 - T * .08 + dv(P));
  R.k = Math.max(Math.pow(Math.max(0, f1), 6), .8 * Math.pow(Math.max(0, f2), 6)); R.tone = f1 > f2 ? 0 : 1;
  if (dv(P) >= 1) { const f3 = Math.sin((u - v) * 1.9 + Math.sin((u + v) * 1.4 - T * .19) * 1.5 + T * .12), k3 = .85 * Math.pow(Math.max(0, f3), 6); if (k3 > R.k) { R.k = k3; R.tone = .5 } }   // grown: a third sheet across the other two, so the closing silk fills the room
  return R }
// TIDE: a wave front sweeping across the room, foam behind it. Surge, arrival, the swell before a drop.
function tide(u, v, T, P) { const an = .6 + .9 * dv(P), z = (u * Math.cos(an) + v * Math.sin(an)) * 1.6 + .35 * fbm(u * 2, v * 2 + T * .1, 3) - T * (.25 + .2 * P.dense), f = fr(z);
  R.k = Math.max(ln(1 - f, .06), .5 * Math.exp(-(1 - f) * 5) * fbm(u * 5, v * 5 - T * .3, 2)); R.tone = f; return R }
// STARS: four-point glints in their own cells, swelling and fading at their own pace. Wonder, night, glitter on the groove.
function stars(u, v, T, P) { const s = 1.6 + P.dense * .7 + .3 * dv(P), x = u * s, y = v * s, i = Math.floor(x), j = Math.floor(y), h = h2(i, j), g = h2(j + 3, i - 5);
  const cx = i + .3 + .4 * h, cy = j + .3 + .4 * g, dx = Math.abs(x - cx), dy = Math.abs(y - cy), life = .25 + .75 * Math.pow(Math.max(0, Math.sin(T * (.6 + h) + g * TAU)), 2), sz = .2 + .3 * life;
  R.k = life * Math.max(ln(Math.min(dx, dy), .09) * Math.max(0, 1 - Math.max(dx, dy) / sz), ln(Math.hypot(dx, dy), .14)); R.tone = h; return R }

// ---- six more (variety build, 14 Dec): with these the library has 36 looks, six kits of six, so no two songs share one.
// BOLTS: jagged lightning strokes down the room, each struck, flashing and dying before the next strikes elsewhere. Grit, impact.
function bolts(u, v, T, P) { const N = 6 + Math.round(P.dense * 2) + (dv(P) > 1 ? 1 : 0); let k = 0, tone = 0;
  for (let i = 0; i < N; i++) { const ph = T * .55 + i / N, c = Math.floor(ph), f = ph - c, sd = i * 13 + c * 7, x0 = (h2(sd, 3) - .5) * 1.5;
    let x = x0 + .55 * (vn(v * 2.2 + sd, sd * .3) - .5) + .22 * (vn(v * 7 + sd, 4.1) - .5);   // a stroke with a long wander and a short jag
    const life = f < .04 ? f / .04 : Math.exp(-(f - .04) * 2.6), d = Math.abs(u - x), k1 = (ln(d, .055) + .35 * ln(d, .16)) * life;   // the stroke and its glow
    const bv = (h2(sd, 9) - .5) * 1.2, bx = u - (x + (v - bv) * .7 * (h2(sd, 11) > .5 ? 1 : -1)), kb = v > bv && v < bv + .5 ? ln(bx, .04) * life * .8 * (1 - (v - bv) / .5) : 0;   // one fork
    if (k1 > k) { k = k1; tone = h2(sd, 1) } if (kb > k) { k = kb; tone = 1 } } R.k = Math.min(1, k); R.tone = tone; return R }
// FLAME: the outline of fire rising from both ends of the room, licking toward the middle. Heat, fury, a crowd on its feet.
function flame(u, v, T, P) { const h = 1 - Math.abs(v), side = v > 0 ? 7 : 0, n = 2 + Math.round(P.dense) + (dv(P) > 1 ? 1 : 0), x = u * n * .5 + side * .13, xi = Math.floor(x), sc = n * .5;
  const Ht = (.5 + .55 * fbm(xi * 1.7 + side, T * .9, 2)) * (.6 + .4 * Math.sin(T * 1.3 + xi * 2.3) ** 2), dx = fr(x) - .5 + .1 * Math.sin(h * 7 - T * 3 + xi) * Math.min(1, h / Ht);   // a row of tongues, each flickering to its own height, a ripple running up it
  const shape = (H, W) => h < H ? Math.abs(Math.abs(dx) - W * Math.sqrt(1 - h / H)) / sc : Math.hypot(dx / sc, h - H);
  const e1 = shape(Ht, .46), e2 = shape(Ht * .5, .22); R.k = Math.max(ln(e1, .04), .7 * ln(e2, .035)); R.tone = e2 < e1 ? 1 : 0; return R }
// PRISM: nested polygons, triangle in square in pentagon, each turning the other way. Structure, precision, a machine in step.
function prism(u, v, T, P) { const r = Math.hypot(u, v), a = Math.atan2(v, u), L = 3 + (dv(P) > 0 ? 1 : 0); let k = 0, tone = 0;
  for (let i = 0; i < L; i++) { const n = 3 + i, seg = TAU / n, rot = T * (.1 + .04 * i) * (i % 2 ? -1 : 1) + P.dense * .5, q = ((a + rot) % seg + seg) % seg - seg / 2, Ri = .28 + .3 * i;
    const d = r * Math.cos(q) - Ri * Math.cos(seg / 2), kk = ln(d, .04); if (kk > k) { k = kk; tone = i / L } } R.k = k * Math.max(0, Math.min(1, (1.5 - r) * 3)); R.tone = tone; return R }
// LAVA: the rims of blobs that drift, meet and merge like a lava lamp. Warmth, slowness, bodies of sound.
function lava(u, v, T, P) { const N = 4 + Math.round(P.dense * 2) + dv(P); let f = 0, best = 0, tone = 0;
  for (let i = 0; i < N; i++) { const cx = .75 * Math.sin(T * (.13 + .05 * h2(i, 1)) + i * 2.1), cy = .8 * Math.sin(T * (.11 + .05 * h2(i, 2)) + i * 1.3 + 1), rr = .16 + .08 * h2(i, 3), g = rr * rr / ((u - cx) ** 2 + (v - cy) ** 2 + 1e-4);
    f += g; if (g > best) { best = g; tone = h2(i, 4) } }
  R.k = ln(Math.log(f), .2); R.tone = tone; return R }
// SCOPE: waveforms drawn across the room like an oscilloscope, each made of three harmonics drifting against each other. Signal, data.
function scope(u, v, T, P) { const n = 2 + Math.round(P.dense) + (dv(P) > 1 ? 1 : 0); let k = 0, tone = 0;
  for (let i = 0; i < n; i++) { const y0 = -1 + 2 * (i + .5) / n, A = .32 / n * 2, x = u * (2.5 + i * .7), y = y0 + A * (.6 * Math.sin(x + T * .9 + i) + .3 * Math.sin(2.7 * x - T * 1.3) + .2 * Math.sin(5.3 * x + T * 2.1 + i * 2)), kk = ln(v - y, .045);
    if (kk > k) { k = kk; tone = i / n } } R.k = k; R.tone = tone; return R }
// FROST: a six-armed crystal growing out from the middle, branches budding off each arm, turning slowly. Cold beauty, wonder.
function frost(u, v, T, P) { const r = Math.hypot(u, v), a0 = Math.atan2(v, u) + T * .04, seg = TAU / 6, q = Math.abs(((a0 % seg) + seg) % seg - seg / 2), x = r * Math.cos(q), y = r * Math.sin(q);
  const grow = .5 + .45 * (.5 + .5 * Math.sin(T * .25)) + .1 * dv(P); let k = x < grow ? ln(y, .035) : 0;
  for (let j = 1; j <= 4; j++) { const bx = grow * j / 5, len = (grow - bx) * .6, s = (x - bx) * .5 + y * .866; if (s > 0 && s < len) { const px = bx + s * .5, py = s * .866, d = Math.hypot(x - px, y - py); k = Math.max(k, ln(d, .035) * (1 - s / len * .5)) } }
  R.k = k * Math.min(1, r * 6); R.tone = Math.min(1, r / grow); return R }

export const FIELDS = { ink, crackle, kaleido, caustic, aurora, tunnel, rays, petals, lattice, spiral, shards, hexgrid, starburst, helix, plasma, checker, fan, mandala, zigzag, bloom, weave, grid3d, lissajous, comet, dunes, rain, orbit, veil, tide, stars, bolts, flame, prism, lava, scope, frost };
// ---- six kits, one per character of song (Lloyd 22:29 "each light show is unique"; 14 Dec: no two songs share a look). A kit
// is curated by hand: calm1 opens the story (and closes it, grown), calm2 is the quiet in the middle, build carries every climb
// into a drop, drop1 / drop2 are the song's peaks, groove is its running drive. No look is in two kits. Which kit a song gets is
// read from the music (major or minor, tempo, brightness), so the look fits the song's character, not a dice roll.
//   melody: how this kit draws the tune; kick: the shape of its heartbeat ring (0 circle, 1 square, 2 diamond, 3 hexagon);
//   groove2: the calm look a groove turns to every other 16 bars (a dense one, a groove is loud); step: how its looks move with the drums (show.js KW)
export const KITS = {
  water:   { at: [0, 122, .6],  calm1: 'veil',    calm2: 'dunes',     build: 'tide',      drop1: 'caustic', drop2: 'lava',    groove: 'weave', groove2: 'dunes', melody: 'bubbles', kick: 0, step: 'flow' },
  joy:     { at: [0, 160, .85], calm1: 'bloom',   calm2: 'orbit',     build: 'fan',       drop1: 'petals',  drop2: 'rays',    groove: 'checker', groove2: 'bloom', melody: 'sparks',  kick: 0, step: 'kick' },
  grit:    { at: [0, 140, .6],  calm1: 'ink',     calm2: 'crackle',   build: 'zigzag',    drop1: 'shards',  drop2: 'bolts',   groove: 'flame', groove2: 'crackle', melody: 'dashes',  kick: 1, step: 'kick' },
  digital: { at: [1, 148, .7],  calm1: 'rain',    calm2: 'scope',     build: 'grid3d',    drop1: 'hexgrid', drop2: 'prism',   groove: 'helix', groove2: 'scope', melody: 'columns', kick: 2, step: 'half' },
  dream:   { at: [1, 150, .45], calm1: 'aurora',  calm2: 'stars',     build: 'starburst', drop1: 'comet',   drop2: 'frost',   groove: 'lissajous', groove2: 'aurora', melody: 'comet',   kick: 0, step: 'half' },
  trance:  { grow: 1, at: [1, 126, .35], calm1: 'lattice', calm2: 'plasma',    build: 'tunnel',    drop1: 'kaleido', drop2: 'mandala', groove: 'spiral', groove2: 'plasma', melody: 'rings',   kick: 3, step: 'bar' },
};
export function kitOf(mood) { let best = 'water', bd = 1e9;
  for (const [n, k] of Object.entries(KITS)) { const d = ((mood.minor ? 1 : 0) !== k.at[0] ? 4 : 0) + ((mood.bpm - k.at[1]) / 15) ** 2 + ((mood.bright - k.at[2]) / .12) ** 2; if (d < bd) { bd = d; best = n } }
  return best }
export { fbm, h2 };

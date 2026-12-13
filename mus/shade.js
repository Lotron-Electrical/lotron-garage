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
function ink(u, v, T, P) { const x = u * 1.6, y = v * 1.6, qx = fbm(x + T * .07, y), qy = fbm(x + 5.2, y + 1.3 - T * .05);
  const w = 3 + 2 * P.warp, r = fbm(x + w * qx + T * .11, y + w * qy - T * .08); R.k = ridge(r, 7 - 3 * P.open); R.tone = qx; return R }
// CRACKLE: living cells (jittered voronoi); the walls between them glow. Breaking, tension, release.
function crackle(u, v, T, P) { const s = 2.6 + P.dense * 2, x = u * s, y = v * s, i0 = Math.floor(x), j0 = Math.floor(y); let d1 = 9, d2 = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const ci = i0 + i, cj = j0 + j, h = h2(ci, cj), g = h2(cj + 17, ci - 9),
    px = ci + .5 + .42 * Math.sin(T * .7 + 6.28 * h), py = cj + .5 + .42 * Math.cos(T * .6 + 6.28 * g), d = (x - px) ** 2 + (y - py) ** 2;
    if (d < d1) { d2 = d1; d1 = d; id = h } else if (d < d2) d2 = d }
  const e = Math.sqrt(d2) - Math.sqrt(d1); R.k = Math.exp(-e * (14 - 6 * P.open)); R.tone = id; return R }
// KALEIDO: the smoke folded into a mirror wheel that turns with the song; the corners outside the wheel stay black. Peak, joy, ceremony.
function kaleido(u, v, T, P) { const n = 5 + 2 * Math.round(P.dense * 2), r = Math.hypot(u, v); let a = Math.atan2(v, u) + T * .12; const seg = 2 * Math.PI / n;
  a = ((a % seg) + seg) % seg; a = Math.abs(a - seg / 2); const x = r * Math.cos(a) * 1.4, y = r * Math.sin(a) * 1.4;
  const q = fbm(x - T * .25, y + T * .1, 3), f = fbm(x + 2.5 * q, y + 2.5 * q - T * .2, 3); R.k = ridge(f, 6 - 2 * P.open) * Math.min(1, r * 3) * Math.max(0, Math.min(1, (1.45 - r) * 3)); R.tone = q * .8 + r * .4; return R }
// CAUSTIC: light through moving water, three wave trains crossing; the bright net where they agree. Flow, shimmer.
function caustic(u, v, T, P) { const s = 4 + 2 * P.dense, x = u * s + .6 * fbm(u * 2, v * 2 + T * .2, 2), y = v * s;
  const a = Math.sin(x * 1.0 + y * .3 + T * 1.1), b = Math.sin(-x * .55 + y * .9 + T * .8 + 1.7), c = Math.sin(-x * .45 - y * 1.05 + T * 1.3 + 4.1);
  const m = Math.abs(a + b + c) / 3; R.k = Math.pow(Math.max(0, 1 - m), 9 - 4 * P.open); R.tone = .5 + .5 * a; return R }
// AURORA: curtains hanging along the room, swaying with the sub. Float, memory, the bass as a presence.
function aurora(u, v, T, P) { const sw = fbm(v * 1.3, T * .15, 3) * 2 - 1, x = u + .5 * sw, f = fbm(x * 3.2, v * .6 + T * .1, 3);
  const band = ridge(f, 2.6 - P.open), fall = .4 + .6 * Math.max(0, Math.cos(v * 1.3 + Math.sin(T * .3))); R.k = band * fall; R.tone = (v + 1) * .5; return R }
// TUNNEL: rings rushing toward the middle, the room pulled into the drop. Tension, rise; only for the build.
function tunnel(u, v, T, P) { const r = Math.hypot(u, v) + .02, a = Math.atan2(v, u), tw = .35 * (fbm(Math.cos(a) * 1.2 + 4, Math.sin(a) * 1.2 + T * .3, 2) - .5);
  const z = -Math.log(r) * 1.7 + T * (.15 + .3 * P.dense) + tw, ring = .5 + .5 * Math.cos(z * 6.2832); R.k = Math.pow(ring, 12) * Math.min(1, r * 4); R.tone = .5 + .5 * Math.cos(a * 3 + T * .2); return R }   // thin rings, evenly spaced to the eye (log-polar), flowing inward
// RAYS: a sunburst of thin beams from the middle, turning one notch per bar, light running outward along them. Joy, bounce.
function rays(u, v, T, P) { const n = 8 + 4 * Math.round(P.dense * 2), r = Math.hypot(u, v) + .01, a = Math.atan2(v, u) + T * .1, b = .5 + .5 * Math.cos(a * n);
  const run = .5 + .5 * Math.cos((r * 3 - T * .5) * 6.2832); R.k = Math.pow(b, 14) * (.6 + .4 * Math.pow(run, 3)) * Math.min(1, r * 5) * Math.max(0, Math.min(1, (1.5 - r) * 2)); R.tone = run; return R }
// PETALS: two rose curves turning against each other, a flower that opens and closes on the bar. Bloom, celebration.
function petals(u, v, T, P) { const r = Math.hypot(u, v), a = Math.atan2(v, u), k1 = 3 + Math.round(P.dense * 2), k2 = k1 + 2, br = .55 + .25 * Math.sin(T * .4);
  const d1 = r - (.2 + br * Math.abs(Math.cos(k1 * (a + T * .08)))), d2 = r - (.15 + br * .8 * Math.abs(Math.cos(k2 * (a - T * .06))));
  R.k = Math.max(Math.exp(-d1 * d1 / .009), .8 * Math.exp(-d2 * d2 / .007)); R.tone = Math.exp(-d2 * d2 / .007) > Math.exp(-d1 * d1 / .009) ? 1 : 0; return R }
// LATTICE: two sets of rings from two centres that circle each other, crossing in a moving moire. Dialogue, play.
function lattice(u, v, T, P) { const c = Math.cos(T * .15), s2 = Math.sin(T * .15), ax = .45 * c, ay = .45 * s2, f = 7 + 3 * P.dense;
  const r1 = Math.hypot(u - ax, v - ay), r2 = Math.hypot(u + ax, v + ay), w1 = .5 + .5 * Math.cos((r1 * f - T * .6) * 3.1416), w2 = .5 + .5 * Math.cos((r2 * f - T * .6) * 3.1416);
  R.k = Math.min(1, Math.pow(w1, 6) + Math.pow(w2, 6)); R.tone = w1 > w2 ? 1 : 0; return R }
// SPIRAL: arms of a galaxy winding in to the middle, turning faster as the build climbs. Pull, swirl, rise.
function spiral(u, v, T, P) { const r = Math.hypot(u, v) + .02, a = Math.atan2(v, u), arms = 3, z = a * arms + Math.log(r) * 5 - T * (.4 + .8 * P.dense);
  const w = .5 + .5 * Math.cos(z); R.k = Math.pow(w, 16) * Math.min(1, r * 4) * Math.max(0, Math.min(1, (1.5 - r) * 2)); R.tone = .5 + .5 * Math.cos(a + T * .1); return R }


// ---- the wider library (Lloyd 22:29: "we need more variety ... each light show is unique"). Every line is at least two dots
// wide (a thinner line on a 40 x 46 ceiling breaks into faint dots, Joe 22:58), and P.dev (how many times this look has come
// back in the song) develops it on each return: more arms, a wider spread, the other way round.
const TAU = 6.2832, ln = (d, w) => Math.exp(-d * d / (w * w)), fr = x => x - Math.floor(x), dv = P => Math.min(3, P.dev || 0), edge = r => Math.min(1, r * 4) * Math.max(0, Math.min(1, (1.5 - r) * 2));
// SHARDS: the room broken into turning wedges, their cracks lit and wobbling. Impact, fracture.
function shards(u, v, T, P) { const r = Math.hypot(u, v) + .01, n = 5 + 2 * Math.round(P.dense * 2) + 2 * dv(P), a = Math.atan2(v, u) + T * .09 * (dv(P) % 2 ? -1 : 1);
  const f = fr(a * n / TAU + .12 * Math.sin(T * .7 + r * 4)), d = Math.min(f, 1 - f) * TAU / n * r, rr = fr(r * 2.2 - T * .25 + .2 * Math.sin(a * 3));
  R.k = Math.max(ln(d, .045), .7 * ln(Math.min(rr, 1 - rr) / 2.2, .03)) * edge(r); R.tone = fr(Math.floor(a * n / TAU) * .37); return R }
// HEXGRID: a honeycomb; its walls glow and single cells flare in turn. Machine, rhythm, order.
function hexgrid(u, v, T, P) { const s = 2.6 + P.dense * 1.5 + .5 * dv(P), x = u * s + T * .05, y = v * s, q = x * 1.1547, rr = y - q * .5;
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
function plasma(u, v, T, P) { const s = 1 + .3 * dv(P), f = Math.sin(u * 3 * s + T * .5) + Math.sin(v * 3.6 * s - T * .35) + Math.sin((u + v) * 2.6 * s + T * .25) + Math.sin(Math.hypot(u, v) * 5 * s - T * .6);
  const c = fr(f * (.9 + .4 * P.dense)); R.k = ln(Math.min(c, 1 - c), .09); R.tone = .5 + .5 * Math.sin(f); return R }
// CHECKER: a chequerboard bent by a slow wave and turning; its seams light. Club floor, geometry, play.
function checker(u, v, T, P) { const a = T * .05 * (dv(P) % 2 ? -1 : 1), c = Math.cos(a), sn = Math.sin(a), s = 2.4 + P.dense + .4 * dv(P);
  let x = (u * c - v * sn) * s, y = (u * sn + v * c) * s; x += .35 * Math.sin(y * 1.3 + T * .5); y += .35 * Math.sin(x * 1.1 - T * .4);
  const ex = Math.min(fr(x), 1 - fr(x)), ey = Math.min(fr(y), 1 - fr(y)); R.k = Math.max(ln(ex / s, .03), ln(ey / s, .03)); R.tone = (Math.floor(x) + Math.floor(y)) & 1; return R }
// FAN: lighthouse blades sweeping the room, each dragging a fading tail. Search, sweep, anthem.
function fan(u, v, T, P) { const r = Math.hypot(u, v) + .01, n = 2 + Math.round(P.dense * 2) + dv(P), a = Math.atan2(v, u), z = fr((a * n - T * 1.2 * (dv(P) % 2 ? -1 : 1)) / TAU);
  R.k = Math.min(1, ln(Math.min(z, 1 - z) * TAU / n * Math.max(.3, r), .06) + .55 * Math.exp(-z * 9)) * Math.min(1, r * 6) * Math.max(0, Math.min(1, (1.45 - r) * 2)); R.tone = z; return R }
// MANDALA: rings of scalloped petals turning against each other, one ring inside the next. Ritual, symmetry, build of layers.
function mandala(u, v, T, P) { const r = Math.hypot(u, v), a = Math.atan2(v, u), L = 2 + Math.round(P.dense) + (dv(P) > 0 ? 1 : 0); let k = 0, tone = 0;
  for (let i = 0; i < L; i++) { const ri = .22 + .3 * i, n = 6 + 4 * i, d = r - ri - .07 * Math.abs(Math.cos(n * .5 * (a + (i % 2 ? 1 : -1) * T * .08))), kk = ln(d, .045); if (kk > k) { k = kk; tone = i / L } }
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
// GRID3D: a floor and a roof of grid lines rushing past, seen down a long hall. Speed, travel, a road at night.
function grid3d(u, v, T, P) { const y = Math.abs(v) + .08, z = .55 / y, x = u * z * (1 + .3 * dv(P)), sp = .6 + .5 * P.dense;
  const gx = Math.min(fr(x * 1.4), 1 - fr(x * 1.4)) / (z * 1.4), gz = Math.min(fr(z - T * sp), 1 - fr(z - T * sp)) / z; R.k = Math.max(ln(gx, .035), ln(gz * z * y, .03)) * Math.max(0, Math.min(1, (y - .22) * 4)); R.tone = v > 0 ? 1 : 0; return R }
// LISSAJOUS: one long curve looping through itself, its shape changing slowly. Thought, line, the hook drawn in the air.
const LJ = { key: '', x: new Float32Array(72), y: new Float32Array(72) };
function lissajous(u, v, T, P) { const A = 3 + dv(P), B = 4 + Math.round(P.dense), key = A + '|' + B + '|' + T; if (LJ.key !== key) { LJ.key = key; for (let i = 0; i < 72; i++) { const s = i / 72 * TAU; LJ.x[i] = .82 * Math.sin(A * s + T * .2); LJ.y[i] = .82 * Math.sin(B * s) } }
  let d = 9, tb = 0; for (let i = 0; i < 72; i++) { const dd = (u - LJ.x[i]) ** 2 + (v - LJ.y[i]) ** 2; if (dd < d) { d = dd; tb = i } }
  R.k = ln(Math.sqrt(d), .055); R.tone = tb / 72; return R }
// COMET: bright heads on oval orbits, each trailing a long fading tail. Chase, momentum, sparkle.
function comet(u, v, T, P) { const N = 3 + Math.round(P.dense * 2) + dv(P), r = Math.hypot(u, v), a = Math.atan2(v, u); let k = 0, tone = 0;
  for (let i = 0; i < N; i++) { const ro = .3 + .65 * (i + .5) / N, w = (i % 2 ? -1 : 1) * (.9 + .4 * h2(i, 4)), hd = T * w + h2(i, 5) * TAU, dr = r - ro * (1 + .12 * Math.cos(2 * a + i));
    const beh = fr(((hd - a) * Math.sign(w)) / TAU), kk = ln(dr, .05) * Math.exp(-beh * 3.5); if (kk > k) { k = kk; tone = i / N } } R.k = k; R.tone = tone; return R }
// DUNES: ripples in sand, long parallel lines bent by a slow wind. Calm, distance, a desert at dawn.
function dunes(u, v, T, P) { const g = fbm(u * 1.2 + 7, v * 1.2 + T * .04, 3), z = (v * Math.cos(.3 * dv(P)) + u * Math.sin(.3 * dv(P))) * 3.2 + g * 2.4 + T * .12, w = Math.min(fr(z), 1 - fr(z));
  R.k = ln(w / 3.2, .035) * (.55 + .45 * g); R.tone = g; return R }
// RAIN: streaks falling down the room at their own speeds. Melancholy, patience, the quiet before.
function rain(u, v, T, P) { const cols = 12 + Math.round(P.dense * 6) + 3 * dv(P), x = (u + 1) * .5 * cols, ci = Math.floor(x), dx = (x - ci - .5) / cols * 2;
  const h = h2(ci, 31), y = fr(-v * .35 + T * (.18 + .25 * h) + h * 7), tail = y > .95 ? (y - .95) / .05 : Math.exp(-y * 9); R.k = ln(dx, .03) * tail; R.tone = h; return R }
// ORBIT: arcs of light running round circles at different speeds, never a full ring. Clockwork, waiting, gentle motion.
function orbit(u, v, T, P) { const r = Math.hypot(u, v), a = Math.atan2(v, u), n = 3 + Math.round(P.dense * 2) + dv(P); let k = 0, tone = 0;
  for (let i = 0; i < n; i++) { const ri = .2 + 1.05 * (i + .5) / n, sp = (i % 2 ? -1 : 1) * (.35 + .5 * h2(i, 2)), z = fr((a - T * sp) / TAU * 2 + h2(i, 8)), arc = Math.pow(Math.max(0, Math.sin(z * 3.1416)), 3);
    const kk = ln(r - ri, .045) * arc; if (kk > k) { k = kk; tone = i / n } } R.k = k; R.tone = tone; return R }
// VEIL: sheets of silk drifting over each other, wide and soft. Float, tenderness, a held chord.
function veil(u, v, T, P) { const f1 = Math.sin(u * 2.2 + Math.sin(v * 1.6 + T * .22) * 1.6 + T * .1), f2 = Math.sin(v * 2 - Math.sin(u * 1.3 - T * .17) * 1.8 - T * .08 + dv(P));
  R.k = Math.max(Math.pow(Math.max(0, f1), 6), .8 * Math.pow(Math.max(0, f2), 6)); R.tone = f1 > f2 ? 0 : 1; return R }
// TIDE: a wave front sweeping across the room, foam behind it. Surge, arrival, the swell before a drop.
function tide(u, v, T, P) { const an = .6 + .9 * dv(P), z = (u * Math.cos(an) + v * Math.sin(an)) * 1.6 + .35 * fbm(u * 2, v * 2 + T * .1, 3) - T * (.25 + .2 * P.dense), f = fr(z);
  R.k = Math.max(ln(1 - f, .06), .5 * Math.exp(-(1 - f) * 5) * fbm(u * 5, v * 5 - T * .3, 2)); R.tone = f; return R }
// STARS: four-point glints in their own cells, swelling and fading at their own pace. Wonder, night, glitter on the groove.
function stars(u, v, T, P) { const s = 2.6 + P.dense * 1.4 + .6 * dv(P), x = u * s, y = v * s, i = Math.floor(x), j = Math.floor(y), h = h2(i, j), g = h2(j + 3, i - 5);
  const cx = i + .3 + .4 * h, cy = j + .3 + .4 * g, dx = Math.abs(x - cx), dy = Math.abs(y - cy), life = .25 + .75 * Math.pow(Math.max(0, Math.sin(T * (.6 + h) + g * TAU)), 2), sz = .2 + .3 * life;
  R.k = life * Math.max(ln(Math.min(dx, dy), .09) * Math.max(0, 1 - Math.max(dx, dy) / sz), ln(Math.hypot(dx, dy), .14)); R.tone = h; return R }

export const FIELDS = { ink, crackle, kaleido, caustic, aurora, tunnel, rays, petals, lattice, spiral, shards, hexgrid, starburst, helix, plasma, checker, fan, mandala, zigzag, bloom, weave, grid3d, lissajous, comet, dunes, rain, orbit, veil, tide, stars };
// what each field says, so the story can choose it for a reason
export const SAYS = { drop: ['kaleido', 'rays', 'petals', 'shards', 'hexgrid', 'starburst', 'helix', 'fan', 'mandala', 'bloom', 'grid3d', 'lissajous', 'comet', 'checker', 'plasma', 'zigzag'],
  groove: ['ink', 'caustic', 'crackle', 'hexgrid', 'weave', 'comet', 'orbit', 'stars', 'checker', 'helix', 'plasma', 'lissajous', 'bloom'],
  calm: ['aurora', 'ink', 'caustic', 'dunes', 'veil', 'rain', 'orbit', 'weave', 'plasma', 'stars', 'lattice'],
  build: ['tunnel', 'spiral', 'grid3d', 'tide', 'zigzag', 'starburst', 'shards', 'mandala', 'fan', 'bloom'], bass: ['aurora', 'ink', 'veil', 'tide', 'dunes'] };
export { fbm, h2 };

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
  a = ((a % seg) + seg) % seg; a = Math.abs(a - seg / 2); const x = r * Math.cos(a) * 2.2, y = r * Math.sin(a) * 2.2;
  const q = fbm(x - T * .25, y + T * .1, 3), f = fbm(x + 2.5 * q, y + 2.5 * q - T * .2, 3); R.k = ridge(f, 6 - 2 * P.open) * Math.min(1, r * 3) * Math.max(0, Math.min(1, (1.45 - r) * 3)); R.tone = q * .8 + r * .4; return R }
// CAUSTIC: light through moving water, three wave trains crossing; the bright net where they agree. Flow, shimmer.
function caustic(u, v, T, P) { const s = 4 + 2 * P.dense, x = u * s + .6 * fbm(u * 2, v * 2 + T * .2, 2), y = v * s;
  const a = Math.sin(x * 1.0 + y * .3 + T * 1.1), b = Math.sin(-x * .55 + y * .9 + T * .8 + 1.7), c = Math.sin(-x * .45 - y * 1.05 + T * 1.3 + 4.1);
  const m = Math.abs(a + b + c) / 3; R.k = Math.pow(Math.max(0, 1 - m), 9 - 4 * P.open); R.tone = .5 + .5 * a; return R }
// AURORA: curtains hanging along the room, swaying with the sub. Float, memory, the bass as a presence.
function aurora(u, v, T, P) { const sw = fbm(v * 1.3, T * .15, 3) * 2 - 1, x = u + .5 * sw, f = fbm(x * 3.2, v * .6 + T * .1, 3);
  const band = ridge(f, 5 - 2 * P.open), fall = .4 + .6 * Math.max(0, Math.cos(v * 1.3 + Math.sin(T * .3))); R.k = band * fall; R.tone = (v + 1) * .5; return R }
// TUNNEL: rings rushing toward the middle, the room pulled into the drop. Tension, rise; only for the build.
function tunnel(u, v, T, P) { const r = Math.hypot(u, v) + .02, a = Math.atan2(v, u), tw = .35 * (fbm(Math.cos(a) * 1.2 + 4, Math.sin(a) * 1.2 + T * .3, 2) - .5);
  const z = -Math.log(r) * 1.7 + T * (.15 + .3 * P.dense) + tw, ring = .5 + .5 * Math.cos(z * 6.2832); R.k = Math.pow(ring, 26) * Math.min(1, r * 4); R.tone = .5 + .5 * Math.cos(a * 3 + T * .2); return R }   // thin rings, evenly spaced to the eye (log-polar), flowing inward

export const FIELDS = { ink, crackle, kaleido, caustic, aurora, tunnel };
// what each field says, so the story can choose it for a reason
export const SAYS = { drop: ['crackle', 'kaleido', 'caustic', 'ink'], groove: ['ink', 'caustic', 'crackle', 'kaleido'], bass: ['aurora', 'ink'], build: ['tunnel'] };
export { fbm, h2 };

// The effect vocabulary for music mode (Lloyd 2026-12-13 11:00: "Why are we even limiting ourselves? This should be significantly
// more dynamic ... Like 100+ effects"; 10:46: "Each effect should have a place for a reason, maybe not just layered on top of each
// other all noisy"). Every effect is one shape, closed form per ceiling dot, and says which part of the music it may serve:
//
//   kick snare hat     a drum hit fires it; it lives for `life` seconds
//   note               a lead note fires it; e.p = the note's pitch on the key's scale (0..1)
//   chord              a change of chord fires it; e.p = the new root on the circle of fifths (0..1)
//   pad bass           a bed that runs while that layer has the stage; e.lv = the layer's level now
//   build drop gap outro change   a moment of the story; e.prog = how far through it (0..1)
//
// makeShow (show.js) gives every motif of every layer its own effect from the effects that serve that layer, so a motif keeps
// one look every time it returns, and the conductor lets one layer lead at a time. A variation of a motif (e.m = 1) draws the
// same effect turned the way the music turned: the accent colour, the mirror image.
//
// e: a age (s), s strength 0..1, i event number, m variation 0/1, h a random 0..1 fixed per event, p pitch 0..1, lv level,
//    prog moment progress, t song time, esc how many times this theme has come round, A B the section's two colours, W white.
// Each fn adds light into o through o.add(colour, k). u runs across the room, v along it, both -1..1.

const ex = x => Math.exp(x), ab = Math.abs, mx = Math.max, mn = Math.min, PI = Math.PI, TAU = 2 * PI;
const ln = (d, w) => ex(-(d * d) / (w * w));                             // a line of half width w at distance d
const sq = (u, v) => mx(ab(u), ab(v)), rr = (u, v) => Math.hypot(u, v), an = (u, v) => Math.atan2(v, u);
const fr = x => x - Math.floor(x), hs = (a, b) => fr(Math.sin(a * 127.1 + b * 311.7) * 43758.5453);
const col = e => e.m ? e.B : e.A, alt = e => e.m ? e.A : e.B;
const rot = (u, v, a) => [u * Math.cos(a) - v * Math.sin(a), u * Math.sin(a) + v * Math.cos(a)];
const dec = (e, k) => ex(-e.a * k) * e.s;
const seg = (u, v, x0, y0, x1, y1) => { const dx = x1 - x0, dy = y1 - y0, L = dx * dx + dy * dy + 1e-9, t = mx(0, mn(1, ((u - x0) * dx + (v - y0) * dy) / L)); return Math.hypot(x0 + dx * t - u, y0 + dy * t - v) };
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, s = f * f * (3 - 2 * f), q = g * g * (3 - 2 * g);
  return (hs(i, j) * (1 - s) + hs(i + 1, j) * s) * (1 - q) + (hs(i, j + 1) * (1 - s) + hs(i + 1, j + 1) * s) * q };

export const FX = [
  // ================================================================ kick: the heaviest hit, it moves the whole room
  { id: 'frame-in', serves: ['kick'], life: .7, char: 'travel', fn: (u, v, e, o) => o.add(col(e), ln(sq(u, v) - (.96 - e.a * 1.1), .05) * dec(e, 5) * 1.7) },
  { id: 'frame-out', serves: ['kick'], life: .7, char: 'travel', fn: (u, v, e, o) => o.add(col(e), ln(sq(u, v) - (.04 + e.a * 1.4), .05) * dec(e, 5) * 1.7) },
  { id: 'ring-out', serves: ['kick', 'drop'], life: .8, char: 'travel', fn: (u, v, e, o) => o.add(col(e), ln(rr(u, v) - (.03 + e.a * 1.7), .06) * dec(e, 4.5) * 1.7) },
  { id: 'ring-in', serves: ['kick'], life: .7, char: 'travel', fn: (u, v, e, o) => o.add(col(e), ln(rr(u, v) - (1.35 - e.a * 1.8), .06) * dec(e, 4.5) * 1.6) },
  { id: 'wipe-forward', serves: ['kick', 'change'], life: .6, char: 'travel', fn: (u, v, e, o) => o.add(col(e), ln((e.m ? -v : v) - (-1 + e.a * 3), .07) * dec(e, 5) * 1.6) },
  { id: 'wipe-across', serves: ['kick', 'change'], life: .6, char: 'travel', fn: (u, v, e, o) => o.add(col(e), ln((e.m ? -u : u) - (-1 + e.a * 3), .07) * dec(e, 5) * 1.6) },
  { id: 'pincer', serves: ['kick'], life: .6, char: 'travel', fn: (u, v, e, o) => o.add(col(e), ln(ab(e.m ? v : u) - (1 - e.a * 2.2), .06) * dec(e, 5) * 1.6) },
  { id: 'slam', serves: ['kick'], life: .5, char: 'flash', fn: (u, v, e, o) => o.add(col(e), mx(0, 1 - sq(u, v) / mx(.01, 1 - e.a * 2.2)) * .1 + ex(-e.a * 9) * .5 * e.s * (1 - sq(u, v) * .5)) },
  { id: 'thump', serves: ['kick'], life: .6, char: 'bloom', fn: (u, v, e, o) => o.add(col(e), ln(rr(u, v), .25 + e.a * .9) * dec(e, 6) * 1.3) },
  { id: 'diamond-out', serves: ['kick'], life: .7, char: 'travel', fn: (u, v, e, o) => o.add(col(e), ln(ab(u) + ab(v) - (.04 + e.a * 2), .06) * dec(e, 4.5) * 1.7) },
  { id: 'cross-arms', serves: ['kick'], life: .6, char: 'travel', fn: (u, v, e, o) => { const L = mn(1, e.a * 4); o.add(col(e), (ln(u, .07) * (ab(v) < L) + ln(v, .07) * (ab(u) < L)) * dec(e, 4) * 1.4) } },
  { id: 'x-arms', serves: ['kick'], life: .6, char: 'travel', fn: (u, v, e, o) => { const L = mn(1.4, e.a * 5); o.add(col(e), (ln(u - v, .08) + ln(u + v, .08)) * (rr(u, v) < L) * dec(e, 4) * 1.2) } },
  { id: 'quadrant', serves: ['kick'], life: .45, char: 'flash', fn: (u, v, e, o) => { const q = (e.i + (e.m ? 2 : 0)) % 4, ok = (q & 1 ? u > 0 : u <= 0) && (q & 2 ? v > 0 : v <= 0); if (ok) o.add(col(e), dec(e, 7) * .9 * (1 - .4 * sq(u, v))) } },
  { id: 'halves', serves: ['kick'], life: .45, char: 'flash', fn: (u, v, e, o) => { if ((e.i % 2 ? u : -u) > 0) o.add(col(e), dec(e, 7) * .8 * ln(ab(u) - .5, .45)) } },
  { id: 'three-stripes', serves: ['kick'], life: .5, char: 'flash', fn: (u, v, e, o) => o.add(col(e), (ln(v + .6, .1) + ln(v, .1) + ln(v - .6, .1)) * dec(e, 6) * 1.2) },
  { id: 'double-shock', serves: ['kick', 'drop'], life: .8, char: 'travel', fn: (u, v, e, o) => { const r = rr(u, v); o.add(col(e), (ln(r - e.a * 1.9, .05) + .6 * ln(r - mx(0, e.a - .08) * 1.9, .04)) * dec(e, 4) * 1.6) } },
  { id: 'pillar', serves: ['kick'], life: .6, char: 'travel', fn: (u, v, e, o) => o.add(col(e), ln(u, .13) * (ab(v) < mn(1, e.a * 5)) * dec(e, 5) * 1.5) },
  { id: 'corner-bloom', serves: ['kick'], life: .7, char: 'bloom', fn: (u, v, e, o) => o.add(col(e), ln(rr(ab(u) - 1, ab(v) - 1), .3 + e.a * 1.2) * dec(e, 4.5) * 1.5) },
  { id: 'heartbeat', serves: ['kick', 'gap'], life: .8, char: 'bloom', fn: (u, v, e, o) => { const r = rr(u, v); o.add(col(e), (ln(r, .3) * ex(-e.a * 10) + ln(r, .22) * ex(-ab(e.a - .2) * 30) * .7) * e.s * 1.3) } },
  { id: 'sweep-arm', serves: ['kick'], life: .6, char: 'travel', fn: (u, v, e, o) => { let d = an(u, v) - (e.h * TAU + e.a * 7 * (e.m ? -1 : 1)); d -= Math.round(d / TAU) * TAU; o.add(col(e), ln(d, .22) * mn(1, rr(u, v) * 2) * dec(e, 4) * 1.4) } },
  { id: 'tunnel', serves: ['kick', 'build'], life: .9, char: 'travel', fn: (u, v, e, o) => { const s = sq(u, v); let k = 0; for (let j = 0; j < 3; j++) k += ln(s - (1 - fr(e.a * 1.2 + j / 3)), .03) * (1 - fr(e.a * 1.2 + j / 3)); o.add(col(e), k * dec(e, 3) * 1.5) } },
  { id: 'starburst', serves: ['kick', 'drop'], life: .6, char: 'travel', fn: (u, v, e, o) => { const a = an(u, v), r = rr(u, v), k = ln(Math.sin(a * 4 + e.h * 6), .25) * (r < e.a * 3.5) * mn(1, r * 3); o.add(col(e), k * dec(e, 5) * 1.3) } },
  { id: 'iris-close', serves: ['kick'], life: .55, char: 'flash', fn: (u, v, e, o) => o.add(col(e), (rr(u, v) > 1.4 - e.a * 3) * dec(e, 7) * .7 * mn(1, rr(u, v))) },
  { id: 'nested-squares', serves: ['kick'], life: .6, char: 'flash', fn: (u, v, e, o) => { const s = sq(u, v); o.add(col(e), ln(Math.sin(s * PI * 3 - e.a * 6), .3) * dec(e, 6) * .9) } },

  // ================================================================ snare / clap: the answer on the backbeat
  { id: 'line-open', serves: ['snare'], life: .6, char: 'travel', fn: (u, v, e, o) => o.add(col(e), ln(ab(v) - (.02 + e.a * 1.6), .05) * dec(e, 5) * 1.4) },
  { id: 'line-open-side', serves: ['snare'], life: .6, char: 'travel', fn: (u, v, e, o) => o.add(col(e), ln(ab(u) - (.02 + e.a * 1.6), .05) * dec(e, 5) * 1.4) },
  { id: 'clap-shut', serves: ['snare'], life: .5, char: 'travel', fn: (u, v, e, o) => o.add(col(e), ln(ab(v) - mx(0, 1 - e.a * 4), .06) * dec(e, 4) * 1.4) },
  { id: 'split-cross', serves: ['snare'], life: .5, char: 'travel', fn: (u, v, e, o) => { const d = e.a * 2; o.add(col(e), (ln(ab(u) - d, .05) + ln(ab(v) - d, .05)) * dec(e, 5) * 1.1) } },
  { id: 'edge-flash', serves: ['snare'], life: .4, char: 'flash', fn: (u, v, e, o) => o.add(col(e), ln(1 - (e.m ? ab(v) : ab(u)), .12) * dec(e, 9) * 1.4) },
  { id: 'zigzag', serves: ['snare'], life: .5, char: 'travel', fn: (u, v, e, o) => o.add(col(e), ln(v - (.35 * ab(fr(u * 2 + e.h) * 2 - 1) * 2 - .35) - (e.m ? -1 : 1) * e.a * 1.5, .05) * dec(e, 6) * 1.3) },
  { id: 'chevron', serves: ['snare'], life: .55, char: 'travel', fn: (u, v, e, o) => o.add(col(e), ln((e.m ? -v : v) - (ab(u) * .6 - .9 + e.a * 2.6), .06) * dec(e, 5) * 1.4) },
  { id: 'scatter', serves: ['snare', 'hat'], life: .45, char: 'spark', fn: (u, v, e, o) => { const gx = Math.floor((u + 1) * 6), gy = Math.floor((v + 1) * 7); if (hs(gx + e.i * 13, gy) > .82) o.add(col(e), ln(rr(fr((u + 1) * 6) - .5, fr((v + 1) * 7) - .5), .25) * dec(e, 7) * 1.4) } },
  { id: 'checker', serves: ['snare'], life: .35, char: 'flash', fn: (u, v, e, o) => { const c = (Math.floor((u + 1) * 3) + Math.floor((v + 1) * 3) + e.i) % 2; if (c) o.add(col(e), dec(e, 10) * .8) } },
  { id: 'crack', serves: ['snare', 'drop'], life: .4, char: 'flash', fn: (u, v, e, o) => { const y = (noise(u * 3 + e.h * 9, e.i) - .5) * .8 + (e.h - .5) * .6; o.add(col(e), ln(v - y, .04) * dec(e, 8) * 1.8); o.add(e.W, ln(v - y, .015) * dec(e, 14)) } },
  { id: 'slash', serves: ['snare'], life: .5, char: 'travel', fn: (u, v, e, o) => o.add(col(e), ln((e.m ? u + v : u - v) * .7 - (-1.4 + e.a * 4), .06) * dec(e, 5) * 1.4) },
  { id: 'thin-ring', serves: ['snare'], life: .5, char: 'travel', fn: (u, v, e, o) => o.add(col(e), ln(rr(u, v) - e.a * 2.6, .03) * dec(e, 4) * 1.8) },
  { id: 'gate', serves: ['snare'], life: .5, char: 'travel', fn: (u, v, e, o) => { const p = mn(1, e.a * 4); o.add(col(e), ((e.m ? ab(u) : ab(v)) > 1 - p) * dec(e, 6) * .6) } },
  { id: 'ripple-across', serves: ['snare', 'chord'], life: .8, char: 'travel', fn: (u, v, e, o) => o.add(col(e), ln(Math.sin((u * 6 - e.a * 14)) * (ab(u) < e.a * 2.4), .35) * (ab(u) < e.a * 2.4) * dec(e, 4) * .6) },
  { id: 'tear', serves: ['snare'], life: .5, char: 'flash', fn: (u, v, e, o) => o.add(col(e), (ab(v) < e.a * .8) * ln(v, .02 + e.a * .5) * dec(e, 6) * 1.4) },
  { id: 'bars-collide', serves: ['snare'], life: .5, char: 'travel', fn: (u, v, e, o) => { const p = mx(0, .9 - e.a * 3.6); o.add(col(e), (ln(u - p, .06) + ln(u + p, .06)) * dec(e, 4) * 1.3 + ln(u, .12) * ex(-ab(e.a - .25) * 25) * e.s) } },
  { id: 'v-flash', serves: ['snare'], life: .35, char: 'flash', fn: (u, v, e, o) => o.add(col(e), ln(ab(u) - (e.m ? v : -v) * .8 - .1, .08) * dec(e, 9) * 1.6) },
  { id: 'two-dots', serves: ['snare'], life: .5, char: 'bloom', fn: (u, v, e, o) => { const x = .5; o.add(col(e), (ln(rr(u - x, v), .2 + e.a * .6) + ln(rr(u + x, v), .2 + e.a * .6)) * dec(e, 6) * 1.3) } },
  { id: 'h-burst', serves: ['snare'], life: .45, char: 'travel', fn: (u, v, e, o) => o.add(col(e), ln(v, .07) * (ab(u) < e.a * 4) * dec(e, 6) * 1.6) },

  // ================================================================ hats: the smallest, quickest marks
  { id: 'lane-streak', serves: ['hat'], life: .5, char: 'travel', fn: (u, v, e, o) => { const lu = -1 + (Math.floor(e.h * 14) + .5) / 7; if (ab(u - lu) > .07) return; const dv = v - (-1 + hs(e.i, 3.3) * .8 + e.a * 3.5); o.add(col(e), (dv > 0 ? ln(dv, .04) : ex(dv / .09)) * dec(e, 3) * 1.1) } },
  { id: 'sparkle', serves: ['hat'], life: .25, char: 'spark', fn: (u, v, e, o) => o.add(e.W, ln(rr(u - (e.h * 1.8 - .9), v - (hs(e.i, 2) * 1.8 - .9)), .07) * dec(e, 14) * 1.5) },
  { id: 'rim-chase', serves: ['hat'], life: .35, char: 'travel', fn: (u, v, e, o) => { const s = sq(u, v); if (s < .9) return; const per = (an(u, v) / TAU + 1) % 1, p = fr(e.i * .0625 * (e.m ? -1 : 1)); let d = per - p; d -= Math.round(d); o.add(col(e), ln(d, .03) * ln(s - .97, .05) * dec(e, 9) * 1.6) } },
  { id: 'rain', serves: ['hat'], life: .5, char: 'travel', fn: (u, v, e, o) => { const x = e.h * 1.8 - .9; if (ab(u - x) > .06) return; const dv = v - (-1 + e.a * 4); o.add(col(e), (dv < 0 ? ex(dv / .15) : 0) * ln(dv, .2) * dec(e, 3) * 1.3) } },
  { id: 'comet', serves: ['hat'], life: .45, char: 'travel', fn: (u, v, e, o) => { const p = -1 + e.a * 4.5, d = (u + v) / 1.414 - p, w = (u - v) / 1.414 - (e.h - .5); if (ab(w) > .08) return; o.add(col(e), (d < 0 ? ex(d / .12) : ln(d, .03)) * dec(e, 3) * 1.2) } },
  { id: 'twinkle-cluster', serves: ['hat'], life: .3, char: 'spark', fn: (u, v, e, o) => { const cx = e.h * 1.4 - .7, cy = hs(e.i, 5) * 1.4 - .7; if (rr(u - cx, v - cy) > .35) return; const k = hs(Math.floor(u * 12), Math.floor(v * 12) + e.i) > .6 ? 1 : 0; o.add(col(e), k * dec(e, 12) * 1.2) } },
  { id: 'scanline', serves: ['hat'], life: .3, char: 'travel', fn: (u, v, e, o) => o.add(col(e), ln(v - (fr(e.i * .125) * 2 - 1), .025) * dec(e, 12) * 1.3) },
  { id: 'edge-tick', serves: ['hat'], life: .25, char: 'spark', fn: (u, v, e, o) => { const side = e.i % 4, d = side === 0 ? 1 + u : side === 1 ? 1 - u : side === 2 ? 1 + v : 1 - v, along = side < 2 ? v : u; o.add(col(e), ln(d, .05) * ln(along - (e.h * 1.6 - .8), .12) * dec(e, 14) * 1.6) } },
  { id: 'needle', serves: ['hat'], life: .3, char: 'flash', fn: (u, v, e, o) => o.add(e.W, ln(u - (e.h * 1.8 - .9), .015) * dec(e, 14) * .9) },
  { id: 'glitter', serves: ['hat'], life: .25, char: 'spark', fn: (u, v, e, o) => { const gx = Math.floor((u + 1) * 12), gy = Math.floor((v + 1) * 14); if (hs(gx + e.i * 7.7, gy) > .96) o.add(e.W, dec(e, 16) * 1.2) } },
  { id: 'orbit-dot', serves: ['hat'], life: .35, char: 'travel', fn: (u, v, e, o) => { const a = e.i * .4 * (e.m ? -1 : 1), x = Math.cos(a) * .6, y = Math.sin(a) * .6; o.add(col(e), ln(rr(u - x, v - y), .09) * dec(e, 10) * 1.6) } },
  { id: 'zipper', serves: ['hat'], life: .3, char: 'travel', fn: (u, v, e, o) => { const p = fr(e.i * .125) * 2 - 1; o.add(col(e), ln(v - p, .04) * ln(u, .1) * dec(e, 10) * 1.8) } },
  { id: 'pin-row', serves: ['hat'], life: .3, char: 'spark', fn: (u, v, e, o) => { const y = (e.m ? 1 : -1) * .85, x = fr(e.i * .1875) * 1.8 - .9; o.add(col(e), ln(rr(u - x, v - y), .08) * dec(e, 11) * 1.6) } },
  { id: 'shimmer-band', serves: ['hat'], life: .3, char: 'spark', fn: (u, v, e, o) => { const y = e.h * 1.6 - .8; if (ab(v - y) > .15) return; o.add(col(e), (hs(Math.floor(u * 14), e.i) > .5) * dec(e, 12) * .9) } },

  // ================================================================ lead notes: pitch is place, so a melody draws its contour
  { id: 'pitch-column', serves: ['note'], life: 1.6, char: 'melody', fn: (u, v, e, o) => { const du = u - (-.85 + e.p * 1.7); if (ab(du) > .14) return; const vc = -.2 + e.a * .3, dv = mx(0, ab(v - vc) - .13); o.add(e.L, ex(-du * du / .0035 - dv * dv / .002) * ex(-e.a * 1.4) * mn(1, e.a * 40) * (.5 + .5 * e.s) * 2) } },
  { id: 'pitch-row', serves: ['note'], life: 1.6, char: 'melody', fn: (u, v, e, o) => { const dv = v - (.85 - e.p * 1.7); if (ab(dv) > .14) return; const uc = -.3 + e.a * .35, du = mx(0, ab(u - uc) - .15); o.add(e.L, ex(-dv * dv / .003 - du * du / .002) * ex(-e.a * 1.4) * (.5 + .5 * e.s) * 2) } },
  { id: 'pitch-ring', serves: ['note'], life: 1.4, char: 'melody', fn: (u, v, e, o) => o.add(e.L, ln(rr(u, v) - (.12 + e.p * .85), .045) * ex(-e.a * 1.8) * (.5 + .5 * e.s) * 1.8) },
  { id: 'pitch-spoke', serves: ['note'], life: 1.4, char: 'melody', fn: (u, v, e, o) => { let d = an(u, v) - (e.p * TAU - PI / 2); d -= Math.round(d / TAU) * TAU; o.add(e.L, ln(d * mn(1, rr(u, v) * 1.5), .07) * (rr(u, v) > .15) * ex(-e.a * 1.8) * (.5 + .5 * e.s) * 1.8) } },
  { id: 'staff-star', serves: ['note'], life: 2, char: 'melody', fn: (u, v, e, o) => o.add(e.L, ln(rr(u - (-.85 + e.p * 1.7), v - (-.8 + e.q * 1.6)), .1 + e.a * .05) * ex(-e.a * 1.1) * (.6 + .4 * e.s) * 2) },
  { id: 'note-fall', serves: ['note'], life: 1.8, char: 'melody', fn: (u, v, e, o) => o.add(e.L, ln(rr(u - (-.85 + e.p * 1.7), v - (-.7 + e.a * .8)), .1) * ex(-e.a * 1.3) * (.5 + .5 * e.s) * 2) },
  { id: 'pitch-bar', serves: ['note'], life: 1.2, char: 'melody', fn: (u, v, e, o) => { const x = -.85 + e.p * 1.7; if (ab(u - x) > .09) return; o.add(e.L, (v > .9 - (.3 + e.p * 1.5) * mn(1, e.a * 8)) * ex(-e.a * 2.2) * (.5 + .5 * e.s) * 1.2) } },
  { id: 'note-bloom', serves: ['note'], life: 1.5, char: 'melody', fn: (u, v, e, o) => o.add(e.L, ln(rr(u - (-.85 + e.p * 1.7), v - (e.h - .5) * .8), .12 + e.a * .35) * ex(-e.a * 2) * (.5 + .5 * e.s) * 1.6) },
  { id: 'key-press', serves: ['note'], life: 1, char: 'melody', fn: (u, v, e, o) => { const k = Math.round(e.p * 11), x = -.92 + k / 11 * 1.84; if (ab(u - x) > .075 || v < .1) return; o.add(e.L, ex(-e.a * 3) * (.6 + .4 * e.s) * 1.3) } },
  { id: 'pitch-wave', serves: ['note'], life: 1.2, char: 'melody', fn: (u, v, e, o) => o.add(e.L, ln(v - .25 * Math.sin(u * (3 + e.p * 9) + e.a * 6), .04) * ex(-e.a * 2.5) * (.5 + .5 * e.s) * 1.5) },
  { id: 'echo-rings', serves: ['note'], life: 2, char: 'melody', fn: (u, v, e, o) => { const r = rr(u - (-.85 + e.p * 1.7), v - (e.h - .5) * .6); o.add(e.L, (ln(r - e.a * .6, .03) + .5 * ln(r - e.a * .35, .025)) * ex(-e.a * 1.5) * (.5 + .5 * e.s) * 1.6) } },
  { id: 'pitch-diamond', serves: ['note'], life: 1.3, char: 'melody', fn: (u, v, e, o) => o.add(e.L, ln(ab(u) + ab(v) - (.15 + e.p * 1.1), .05) * ex(-e.a * 2) * (.5 + .5 * e.s) * 1.7) },
  { id: 'spiral-step', serves: ['note'], life: 1.6, char: 'melody', fn: (u, v, e, o) => { const a = e.p * TAU * 1.5, r = .15 + e.p * .75, x = Math.cos(a) * r, y = Math.sin(a) * r; o.add(e.L, ln(rr(u - x, v - y), .1) * ex(-e.a * 1.5) * (.5 + .5 * e.s) * 2) } },
  { id: 'pitch-arc', serves: ['note'], life: 1.4, char: 'melody', fn: (u, v, e, o) => { const x1 = -.85 + e.p * 1.7, x0 = -.85 + e.p0 * 1.7, y = -.3 + e.a * .2, f = mn(1, e.a * 5); o.add(e.L, ln(seg(u, v, x0, y, x0 + (x1 - x0) * f, y - .35 * Math.sin(PI * f) * 0), .04) * ex(-e.a * 2) * (.5 + .5 * e.s) * 1.6 + ln(rr(u - x1, v - y), .08) * ex(-e.a * 2) * f) } },

  // ================================================================ chord changes: the harmony turning a corner
  { id: 'fifths-turn', serves: ['chord'], life: 2.5, char: 'slow', fn: (u, v, e, o) => { let d = an(u, v) - e.p * TAU; d -= Math.round(d / TAU) * TAU; o.add(col(e), ln(d, .35) * mn(1, rr(u, v)) * ex(-e.a * 1.2) * .5) } },
  { id: 'chord-tide', serves: ['chord'], life: 2.5, char: 'slow', fn: (u, v, e, o) => o.add(col(e), ln(v - (-1 + e.a * 1.2), .25) * ex(-e.a * 1.1) * .45) },
  { id: 'chord-bloom', serves: ['chord'], life: 2.5, char: 'slow', fn: (u, v, e, o) => o.add(col(e), ln(rr(u - (e.p * 1.4 - .7), v), .3 + e.a * .5) * ex(-e.a * 1.2) * .55) },
  { id: 'chord-fold', serves: ['chord'], life: 2, char: 'slow', fn: (u, v, e, o) => o.add(col(e), ln(ab(u) - e.a * .8, .2) * ex(-e.a * 1.4) * .5) },
  { id: 'chord-curtain', serves: ['chord'], life: 2.5, char: 'slow', fn: (u, v, e, o) => o.add(col(e), (.5 + .5 * Math.sin(u * 9 + e.p * 6)) * ln(v - (1 - e.a), .4) * ex(-e.a * 1.1) * .4) },

  // ================================================================ pads: a slow bed over the whole room, never on the beat
  { id: 'drift-lines', serves: ['pad'], kind: 'bed', char: 'slow', fn: (u, v, e, o) => { const q = (u * .7 + v * .7) * 3.2 - e.t * .07, d = q - Math.round(q); o.add(e.A, ln(d, .07) * (.55 + .45 * Math.sin(e.t * .45 + (u - v) * 2.1)) * e.lv * .45) } },
  { id: 'aurora', serves: ['pad', 'outro'], kind: 'bed', char: 'slow', fn: (u, v, e, o) => { for (let i = 0; i < 3; i++) { const cu = .55 * Math.sin(v * 2.1 + e.t * .23 + i * 2.1) + .22 * Math.sin(v * 4.7 - e.t * .41 + i * 1.3) + (i - 1) * .45; o.add(i === 1 ? e.B : e.A, ln(u - cu, .11) * (.55 + .45 * Math.sin(u * 23 + e.t * 1.6 + i)) * e.lv * .45) } } },
  { id: 'plasma', serves: ['pad'], kind: 'bed', char: 'slow', fn: (u, v, e, o) => { const p = Math.sin(u * 3 + e.t * .3) + Math.sin(v * 2.5 - e.t * .23) + Math.sin((u + v) * 2 + e.t * .17); o.add(p > 0 ? e.A : e.B, ln(p, .5) * 0 + mx(0, ab(p) - 1.2) * e.lv * .35) } },
  { id: 'clouds', serves: ['pad'], kind: 'bed', char: 'slow', fn: (u, v, e, o) => { const n = noise(u * 2 + e.t * .08, v * 2 - e.t * .05) * .6 + noise(u * 4 - e.t * .1, v * 4) * .4; o.add(e.A, mx(0, n - .5) * 2 * e.lv * .45) } },
  { id: 'tide', serves: ['pad'], kind: 'bed', char: 'slow', fn: (u, v, e, o) => o.add(e.A, ln(v - .6 * Math.sin(e.t * .35), .25) * e.lv * .3) },
  { id: 'slow-rings', serves: ['pad'], kind: 'bed', char: 'slow', fn: (u, v, e, o) => o.add(e.A, ln(Math.sin(rr(u, v) * 7 - e.t * .6), .25) * e.lv * .28) },
  { id: 'fan', serves: ['pad'], kind: 'bed', char: 'slow', fn: (u, v, e, o) => o.add(e.A, ln(Math.sin(an(u, v) * 3 + e.t * .25), .3) * mn(1, rr(u, v)) * e.lv * .3) },
  { id: 'chladni', serves: ['pad', 'chordbed'], kind: 'bed', char: 'slow', fn: (u, v, e, o) => { const n = 2 + Math.round(e.p * 4), m = n + 1, x = (u + 1) / 2, y = (v + 1) / 2, f = Math.cos(n * PI * x) * Math.cos(m * PI * y) - Math.cos(m * PI * x) * Math.cos(n * PI * y); o.add(e.A, ln(f, .1) * e.lv * .45) } },
  { id: 'julia', serves: ['pad'], kind: 'bed', char: 'slow', fn: (u, v, e, o) => { let x = u * 1.3, y = v * 1.5; const cr = .7885 * Math.cos(e.p * TAU + e.t * .05), ci = .7885 * Math.sin(e.p * TAU + e.t * .05); let n = 0; for (; n < 16; n++) { const xx = x * x - y * y + cr; y = 2 * x * y + ci; x = xx; if (x * x + y * y > 16) break } if (n < 16) o.add(n % 2 ? e.A : e.B, Math.pow(n / 16, 1.3) * e.lv * .7) } },
  { id: 'moire', serves: ['pad'], kind: 'bed', char: 'slow', fn: (u, v, e, o) => { const a = Math.sin(rr(u - .3 * Math.sin(e.t * .2), v) * 14), b = Math.sin(rr(u + .3 * Math.sin(e.t * .2), v) * 14); o.add(e.A, mx(0, a * b - .4) * e.lv * .45) } },
  { id: 'lava', serves: ['pad'], kind: 'bed', char: 'slow', fn: (u, v, e, o) => { let f = 0; for (let i = 0; i < 4; i++) { const x = .6 * Math.sin(e.t * (.11 + i * .03) + i * 2), y = .7 * Math.cos(e.t * (.09 + i * .02) + i); f += .05 / ((u - x) ** 2 + (v - y) ** 2 + .01) } o.add(e.A, mn(1, mx(0, f - .8)) * e.lv * .4) } },
  { id: 'starfield', serves: ['pad', 'gap'], kind: 'bed', char: 'slow', fn: (u, v, e, o) => { const gx = Math.floor((u + 1) * 10), gy = Math.floor((v + 1) * 12), h = hs(gx, gy); if (h > .93) o.add(e.A, (.5 + .5 * Math.sin(e.t * (.6 + h) + h * 40)) * e.lv * .3) } },
  { id: 'vignette-breath', serves: ['pad'], kind: 'bed', char: 'slow', fn: (u, v, e, o) => o.add(e.A, ln(sq(u, v) - 1, .25 + .1 * Math.sin(e.t * .5)) * e.lv * .35) },
  { id: 'veil', serves: ['pad'], kind: 'bed', char: 'slow', fn: (u, v, e, o) => o.add(e.A, (.5 + .5 * Math.sin(u * 2.2 + Math.sin(v * 1.7 + e.t * .3) * 1.5 + e.t * .2)) * e.lv * .06) },

  // ================================================================ bass: weight under the beat
  { id: 'ground-tint', serves: ['bass'], kind: 'bed', char: 'still', fn: (u, v, e, o) => o.add(e.Ad, e.lv * e.lv * .022) },
  { id: 'front-swell', serves: ['bass'], kind: 'bed', char: 'still', fn: (u, v, e, o) => o.add(e.Ad, (1 / (1 + ex((v - (-1 + e.lv * .45)) / .06))) * e.lv * .12) },
  { id: 'centre-pool', serves: ['bass'], kind: 'bed', char: 'still', fn: (u, v, e, o) => o.add(e.Ad, ln(rr(u, v), .2 + e.lv * .4) * e.lv * .07) },
  { id: 'wall-glow', serves: ['bass'], kind: 'bed', char: 'still', fn: (u, v, e, o) => o.add(e.Ad, ln(1 - sq(u, v), .1 + e.lv * .15) * e.lv * .08) },
  { id: 'horizon', serves: ['bass'], kind: 'bed', char: 'still', fn: (u, v, e, o) => o.add(e.Ad, ln(v - (.9 - e.lv * 1.6), .05) * e.lv * .15) },
  { id: 'sub-ripple', serves: ['pad'], kind: 'bed', char: 'slow', fn: (u, v, e, o) => o.add(e.Ad, ln(Math.sin((v + 1) * 5 - e.t * 1.2), .3) * e.lv * e.lv * .1) },   // moving stripes under a beat read as noise (Dream Dog groove): a pad bed only

  // ================================================================ builds: tension that must break
  { id: 'riser-frames', serves: ['build'], kind: 'bed', char: 'travel', fn: (u, v, e, o) => { for (const a of e.pulses) { const k = ln(sq(u, v) - (.97 - a * 1.6), .045) * ex(-a * 2.5) * (.35 + .65 * e.prog); o.add(e.A, k * (1 - e.prog * .5)); o.add(e.W, k * e.prog * .5) } } },
  { id: 'lattice', serves: ['build'], kind: 'bed', char: 'still', fn: (u, v, e, o) => { const sp = .5 - .32 * e.prog, sh = .012 * Math.sin(e.t * 31) * e.prog, du = fr((u + 1 + sh) / sp) - .5, dv = fr((v + 1 - sh) / sp) - .5, w = .05 + .04 * (1 - e.prog); o.add(e.A, (ln(du, w) + ln(dv, w)) * (.12 + .5 * e.prog * e.prog) * (1 + e.beat)) } },
  { id: 'converge-lines', serves: ['build'], kind: 'bed', char: 'travel', fn: (u, v, e, o) => { for (const a of e.pulses) o.add(e.A, ln(ab(u) - (1 - a * 2), .04) * ex(-a * 3) * (.4 + .6 * e.prog) * 1.4) } },
  { id: 'spiral-wind', serves: ['build'], kind: 'bed', char: 'travel', fn: (u, v, e, o) => { const r = rr(u, v), a = an(u, v); o.add(e.A, ln(Math.sin(a * 2 + r * (4 + 10 * e.prog) - e.t * (2 + 8 * e.prog)), .3) * (.08 + .4 * e.prog) * (1 + e.beat * .8)) } },
  { id: 'density', serves: ['build'], kind: 'bed', char: 'spark', fn: (u, v, e, o) => { const gx = Math.floor((u + 1) * 12), gy = Math.floor((v + 1) * 14); if (hs(gx + Math.floor(e.t * 8), gy) < e.prog * .5) o.add(e.prog > .8 ? e.W : e.A, (.3 + .7 * e.beat) * .9) } },
  { id: 'scanner', serves: ['build'], kind: 'bed', char: 'travel', fn: (u, v, e, o) => o.add(e.A, ln(v - Math.sin(e.t * (2 + 14 * e.prog * e.prog)), .05) * (.3 + .7 * e.prog) * 1.2) },
  { id: 'vortex', serves: ['build'], kind: 'bed', char: 'travel', fn: (u, v, e, o) => { const r = rr(u, v); o.add(e.A, ln(Math.sin(an(u, v) * 6 - e.t * (3 + 9 * e.prog) + 3 / (r + .2)), .3) * mn(1, r * 2) * (.1 + .5 * e.prog)) } },
  { id: 'fill-bar', serves: ['build'], kind: 'bed', char: 'still', fn: (u, v, e, o) => o.add(e.A, (v < -1 + e.prog * 2) * ln(u, .25) * (.2 + .5 * e.beat) * .8) },
  { id: 'strobe-accel', serves: ['build'], kind: 'bed', char: 'flash', fn: (u, v, e, o) => { if (e.prog > .6) for (const a of e.pulses) o.add(e.W, ex(-a * 25) * (e.prog - .6) * 1.2) } },
  { id: 'zoom-tunnel', serves: ['build'], kind: 'bed', char: 'travel', fn: (u, v, e, o) => { const s = sq(u, v), k = ln(fr(Math.log(s + .02) * 1.2 + e.t * (.5 + 3 * e.prog)) - .5, .08); o.add(e.A, k * (.08 + .5 * e.prog)) } },

  // ================================================================ the drop: the release the build promised
  { id: 'white-reveal', serves: ['drop'], kind: 'bed', char: 'flash', fn: (u, v, e, o) => { const a = e.prog * 3, d = sq(u, v) - a * 2.2, k = ln(d, .077) * ex(-a * 1.5); o.add(e.W, ex(-a * 3.2) * 1.6); o.add(e.A, k); o.add(e.W, k) } },
  { id: 'whiteout', serves: ['drop'], kind: 'bed', char: 'flash', fn: (u, v, e, o) => { const a = e.prog * 3; o.add(e.W, ex(-a * 2.5) * 1.8 * (1 - .3 * sq(u, v))) } },
  { id: 'shatter', serves: ['drop'], kind: 'bed', char: 'flash', fn: (u, v, e, o) => { const a = e.prog * 3, c = hs(Math.floor((u + 1) * 5), Math.floor((v + 1) * 6)); o.add(c > .5 ? e.A : e.B, (a > c * .6) * ex(-(a - c * .6) * 3) * 1.4) } },
  { id: 'iris-open', serves: ['drop'], kind: 'bed', char: 'flash', fn: (u, v, e, o) => { const a = e.prog * 3, r = rr(u, v); o.add(e.W, (r < a * 2.5) * ex(-a * 2) * 1.3); o.add(e.A, ln(r - a * 2.5, .1) * 1.4 * ex(-a)) } },
  { id: 'curtain-split', serves: ['drop'], kind: 'bed', char: 'flash', fn: (u, v, e, o) => { const a = e.prog * 3; o.add(e.W, (ab(u) < a * 3) * ex(-a * 2.5) * 1.5); o.add(e.A, ln(ab(u) - a * 3, .08) * ex(-a) * 1.4) } },
  { id: 'sparks-radial', serves: ['drop'], kind: 'bed', char: 'spark', fn: (u, v, e, o) => { const a = e.prog * 3, ang = an(u, v), r = rr(u, v), k = Math.floor((ang / TAU + .5) * 24), off = hs(k, 3); let d = ang - ((k + .5) / 24 - .5) * TAU; o.add(k % 2 ? e.A : e.B, ln(d * r, .03) * ln(r - a * (1.2 + off), .08) * ex(-a * 1.2) * 2.4); o.add(e.W, ex(-a * 6) * 1.2) } },

  // ================================================================ the gap (the bass cut inside a drop) and silence
  { id: 'one-point', serves: ['gap'], kind: 'bed', char: 'still', fn: (u, v, e, o) => o.add(e.A, ln(rr(u, v), .08) * (.5 + .3 * Math.sin(e.t * 6))) },
  { id: 'motes', serves: ['gap'], kind: 'bed', char: 'slow', fn: (u, v, e, o) => { for (let i = 0; i < 14; i++) { const a = hs(i, 1) * TAU + e.t * .25, r = (.25 + .7 * hs(i, 2)) * (1 - .7 * e.prog), x = Math.cos(a) * r, y = Math.sin(a) * r * 1.1; o.add(e.A, ln(rr(u - x, v - y), .05) * (.4 + .3 * Math.sin(e.t * 4 + i))) } } },
  { id: 'thin-horizon', serves: ['gap'], kind: 'bed', char: 'still', fn: (u, v, e, o) => o.add(e.A, ln(v, .03) * ln(u, .4 * (1 - e.prog * .7)) * .8) },
  { id: 'ember', serves: ['gap'], kind: 'bed', char: 'still', fn: (u, v, e, o) => o.add(e.A, ln(rr(u, v), .14) * (.4 + .25 * noise(e.t * 7, 1))) },

  // ================================================================ the outro: the song looks back at itself
  { id: 'last-ring', serves: ['outro'], kind: 'bed', char: 'slow', fn: (u, v, e, o) => o.add(e.A, ln(rr(u, v) - e.prog * 1.4, .08) * (1 - e.prog) * .6) },
  { id: 'fade-spiral', serves: ['outro'], kind: 'bed', char: 'slow', fn: (u, v, e, o) => o.add(e.A, ln(Math.sin(an(u, v) - rr(u, v) * 5 + e.t * .4), .3) * (1 - e.prog) * .3) },

  // ================================================================ a change of part: the hand-over itself is seen
  { id: 'sweep-change', serves: ['change'], life: .8, char: 'travel', fn: (u, v, e, o) => o.add(col(e), ln(v - (-1.2 + e.a * 3), .12) * ex(-e.a * 2) * .9) },
  { id: 'iris-change', serves: ['change'], life: .8, char: 'travel', fn: (u, v, e, o) => o.add(col(e), ln(rr(u, v) - e.a * 2, .1) * ex(-e.a * 2) * .9) },
  { id: 'fold-change', serves: ['change'], life: .8, char: 'travel', fn: (u, v, e, o) => o.add(col(e), ln(ab(u) - (1 - e.a * 1.4), .1) * ex(-e.a * 2) * .9) },
];

// variants: every hit shape also comes turned a quarter, mirrored or doubled, which reads as a new effect on the ceiling because
// the travel direction is new. Built from the shapes above so each one stays tied to the same kind of moment.
const turned = [];
for (const f of FX) if (!f.kind && (f.serves.includes('kick') || f.serves.includes('snare') || f.serves.includes('hat'))) {
  if (f.char === 'travel') turned.push({ ...f, id: f.id + '/turned', fn: (u, v, e, o) => f.fn(v * .9, u * 1.1, e, o) });
  if (f.char === 'travel' || f.char === 'flash') turned.push({ ...f, id: f.id + '/twin', fn: (u, v, e, o) => f.fn(ab(u) * 2 - 1, v, e, o) });
}
FX.push(...turned);
export const BY = {}; for (const f of FX) for (const s of f.serves) (BY[s] = BY[s] || []).push(f);

// what each shape says. The conductor starts from the passage's story (its feelings), then takes the shapes that say the same
// thing; it never starts from this list (Lloyd 11:01: "a story that is being told using the lights as a visual medium to
// express the emotions of the music"). Size: big shapes lead, small ones answer.
const FEEL = {
  'frame-in': 'tension focus big', 'frame-out': 'release open big', 'ring-out': 'release open joy big', 'ring-in': 'tension focus big',
  'wipe-forward': 'momentum drive big', 'wipe-across': 'momentum play big', 'pincer': 'tension weight big', 'slam': 'weight peak big',
  'thump': 'weight intimate warm', 'diamond-out': 'release joy big', 'cross-arms': 'drive momentum', 'x-arms': 'peak joy big',
  'quadrant': 'play momentum big', 'halves': 'play momentum question big', 'three-stripes': 'drive weight big', 'double-shock': 'peak release big',
  'pillar': 'focus drive', 'corner-bloom': 'warm release open', 'heartbeat': 'intimate held question', 'sweep-arm': 'momentum drive play',
  'tunnel': 'tension drive rise big', 'starburst': 'peak joy big', 'iris-close': 'tension dark', 'nested-squares': 'weight dark big',
  'line-open': 'release answer', 'line-open-side': 'release answer', 'clap-shut': 'tension answer', 'split-cross': 'peak answer',
  'edge-flash': 'answer drive', 'zigzag': 'play answer', 'chevron': 'drive momentum answer', 'scatter': 'play joy small',
  'checker': 'peak drive', 'crack': 'tension dark peak', 'slash': 'drive answer', 'thin-ring': 'question answer small',
  'gate': 'tension answer', 'ripple-across': 'float memory', 'tear': 'tension release', 'bars-collide': 'weight answer',
  'v-flash': 'joy answer', 'two-dots': 'question play small', 'h-burst': 'drive answer',
  'lane-streak': 'rise momentum small', 'sparkle': 'joy float small', 'rim-chase': 'momentum drive small', 'rain': 'float memory small',
  'comet': 'rise joy small', 'twinkle-cluster': 'float joy small', 'scanline': 'tension rise small', 'edge-tick': 'drive small',
  'needle': 'tension small', 'glitter': 'joy peak small', 'orbit-dot': 'play momentum small', 'zipper': 'rise tension small',
  'pin-row': 'play small', 'shimmer-band': 'float rise small',
  'pitch-column': 'question memory intimate', 'pitch-row': 'momentum play', 'pitch-ring': 'float open', 'pitch-spoke': 'momentum question',
  'staff-star': 'memory intimate float', 'note-fall': 'letting-go memory', 'pitch-bar': 'joy play', 'note-bloom': 'warm intimate float',
  'key-press': 'play question', 'pitch-wave': 'float joy', 'echo-rings': 'memory float letting-go', 'pitch-diamond': 'open joy',
  'spiral-step': 'rise question', 'pitch-arc': 'question answer intimate',
  'fifths-turn': 'memory float', 'chord-tide': 'float letting-go', 'chord-bloom': 'warm memory', 'chord-fold': 'question',
  'chord-curtain': 'memory dark',
  'drift-lines': 'float question', 'aurora': 'float memory letting-go', 'plasma': 'warm float', 'clouds': 'float dark intimate',
  'tide': 'float letting-go', 'slow-rings': 'question float', 'fan': 'momentum float', 'chladni': 'memory question',
  'julia': 'peak float', 'moire': 'tension float', 'lava': 'warm intimate', 'starfield': 'float intimate dark held',
  'vignette-breath': 'intimate held', 'veil': 'float memory',
  'ground-tint': 'weight', 'front-swell': 'weight rise', 'centre-pool': 'weight warm', 'wall-glow': 'weight dark',
  'horizon': 'weight question', 'sub-ripple': 'weight momentum',
  'riser-frames': 'tension rise', 'lattice': 'tension', 'converge-lines': 'tension rise', 'spiral-wind': 'rise drive',
  'density': 'rise peak', 'scanner': 'tension drive', 'vortex': 'rise dark', 'fill-bar': 'rise', 'strobe-accel': 'tension peak',
  'zoom-tunnel': 'rise drive',
  'white-reveal': 'release open', 'whiteout': 'release peak', 'shatter': 'release peak dark', 'iris-open': 'release open',
  'curtain-split': 'release open', 'sparks-radial': 'release joy peak',
  'one-point': 'held intimate', 'motes': 'held float', 'thin-horizon': 'held question', 'ember': 'held warm',
  'last-ring': 'letting-go', 'fade-spiral': 'letting-go memory',
  'sweep-change': 'momentum', 'iris-change': 'open', 'fold-change': 'question',
};
for (const f of FX) { const base = f.id.split('/')[0]; f.feel = (FEEL[base] || '').split(' ').filter(Boolean) }
export const COUNT = { total: FX.length, base: FX.filter(f => !f.id.includes('/')).length };

// ================================================================ phrase gestures (Lloyd 11:05: "instead of hitting individual notes, try and
// chain phrases that have multiple notes or multiple sounds so that the motif is completely expressed")
// A phrase (a bar of a drum motif, or a run of melody notes up to a pause) draws ONE figure: each hit lights the next point along
// a path, a trail chains it to the point before, and when the phrase ends the whole figure resolves. The same motif draws the
// same figure every time it comes back; a variation changes the figure exactly where its rhythm or its notes change.
// at(s, p): where along the path a hit lands: s = when in the phrase (0..1), p = its pitch (0..1, melody only).
const P = (id, feel, at, melody) => ({ id, feel: feel.split(' '), at, melody: !!melody });
export const PATHS = [
  P('across', 'momentum drive', s => [-.88 + 1.76 * s, 0]),
  P('along', 'drive focus', s => [0, -.88 + 1.76 * s]),
  P('perimeter', 'momentum play', s => { const q = s * 4 % 4, k = Math.floor(q), f = q - k, a = .78; return k === 0 ? [-a + 2 * a * f, -a] : k === 1 ? [a, -a + 2 * a * f] : k === 2 ? [a - 2 * a * f, a] : [-a, a - 2 * a * f] }),
  P('circle', 'float open joy', s => [.68 * Math.cos(s * TAU - PI / 2), .78 * Math.sin(s * TAU - PI / 2)]),
  P('spiral-in', 'tension rise focus', s => { const r = .88 - .78 * s; return [r * Math.cos(s * TAU * 1.5), r * 1.1 * Math.sin(s * TAU * 1.5)] }),
  P('spiral-out', 'release open', s => { const r = .1 + .78 * s; return [r * Math.cos(s * TAU * 1.5), r * 1.1 * Math.sin(s * TAU * 1.5)] }),
  P('zigzag', 'play drive', s => [-.85 + 1.7 * s, (Math.floor(s * 8) % 2 ? .45 : -.45)]),
  P('figure-eight', 'play float', s => { const a = s * TAU; return [.8 * Math.sin(a), .7 * Math.sin(2 * a)] }),
  P('diagonal', 'drive momentum', s => [-.8 + 1.6 * s, -.8 + 1.6 * s]),
  P('wave', 'float memory', s => [-.85 + 1.7 * s, .5 * Math.sin(s * TAU * 2)]),
  P('star', 'peak joy', s => { const k = Math.floor(s * 5), f = s * 5 - k, pt = j => [.8 * Math.cos(j * 4 * PI / 5 - PI / 2), .85 * Math.sin(j * 4 * PI / 5 - PI / 2)], a = pt(k), b = pt(k + 1); return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f] }),
  P('cross', 'weight peak', s => { const k = Math.floor(s * 4) % 4, r = .2 + .7 * (s * 4 % 1); return [[r, 0], [0, r], [-r, 0], [0, -r]][k] }),
  P('stairs', 'rise tension', s => [-.8 + 1.6 * s, .8 - 1.6 * Math.floor(s * 4) / 3]),
  P('pendulum', 'intimate question float', s => [.75 * Math.sin(s * TAU), -.3 + .25 * Math.cos(s * TAU * 2)]),
  P('contour', 'memory question intimate', (s, p) => [-.85 + 1.7 * s, .75 - 1.5 * p], 1),
  P('polar-contour', 'float open joy', (s, p) => { const r = .2 + .7 * p; return [r * Math.cos(s * TAU - PI / 2), r * 1.1 * Math.sin(s * TAU - PI / 2)] }, 1),
  P('rising-contour', 'rise question', (s, p) => [-.8 + 1.6 * p, .85 - 1.7 * s], 1),
  P('ring-contour', 'letting-go memory', (s, p) => { const r = .85 - .6 * s; return [r * Math.cos(p * TAU), r * 1.1 * Math.sin(p * TAU)] }, 1),
];
// how a finished phrase resolves: it can draw in (tension held), bloom out (release), flash once (a peak) or fade from its start
export const RESOLVE = [
  { id: 'gather', feel: ['tension', 'focus', 'held', 'question'] },
  { id: 'bloom', feel: ['release', 'open', 'joy', 'warm'] },
  { id: 'flash', feel: ['peak', 'weight', 'drive', 'momentum'] },
  { id: 'fade', feel: ['letting-go', 'memory', 'float', 'intimate'] },
];
// one phrase at time t: hits [{t, s, p, k (strength), m (off-motif)}], t0 start, t1 end; path, resolve; colours c (main), c2 (accent)
export function drawPhrase(u, v, ph, path, res, t, c, c2, add, scale = 1) {
  const L = ph.hits, end = ph.t1, rt = .45, ra = t - end, rp = ra > 0 ? Math.min(1, ra / rt) : 0;
  if (rp >= 1) return;
  let sc = 1, gain = 1; if (rp > 0) { if (res === 'gather') sc = 1 - .85 * rp; else if (res === 'bloom') sc = 1 + .5 * rp; gain = res === 'flash' ? (rp < .15 ? 2.2 : 2.2 * ex(-(rp - .15) * 6)) : 1 - rp }
  let px = 0, py = 0, has = false, k = 0;
  for (let i = 0; i < L.length; i++) { const h = L[i]; if (h.t > t) break; const a = t - h.t;
    if (h._pid !== path.id) { const q = path.at(h.s, h.p || 0); h._x = q[0]; h._y = q[1]; h._pid = path.id }   // a hit's place on the path, once per figure (Codex 13 Dec: no arrays per dot)
    const x = h._x * sc * scale, y = h._y * sc * scale;
    if (res === 'fade' && rp > 0 && i / Math.max(1, L.length - 1) < rp) { px = x; py = y; has = true; continue }
    const cc = h.m ? c2 : c, d = Math.hypot(u - x, v - y), w = (.11 + .07 * h.k) * scale;
    k = (ex(-d * d / (w * w)) * (.45 + 1.6 * ex(-a * 6)) * h.k) * gain; if (k > .002) add(cc, k);
    if (has) { const f = Math.min(1, a * 10), tx = px + (x - px) * f, ty = py + (y - py) * f, dd = seg(u, v, px, py, tx, ty); const kl = ex(-dd * dd / .0025) * .45 * gain; if (kl > .002) add(cc, kl) }
    px = x; py = y; has = true }
}

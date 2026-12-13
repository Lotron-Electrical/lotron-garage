// The lead motif's own light (Lloyd 2026-12-14 06:13, Dream Dog: "There's a motif through the entire song. 4 notes and it's
// never represented" / "Sounds sort of like a brass synth with a long delay behind it"; 06:39: "20 more completely different and
// unique animations to show this in completely different styles and effects").
// motif.js finds the figure and every statement of it; this file draws it. Each statement is drawn in one style, chosen by
// where it falls in the song, so the figure GROWS with the music instead of repeating one look:
//   quiet passages (intro, breakdown, outro)  comet      each note a comet that streaks in and parks at its pitch
//   a build                                    laser      beams from the two near corners snap to each note's height
//   the loud passages, in song order           firework   a burst per note at its pitch, the leap biggest
//                                              warp       stars streak out from each note's place, coloured by pitch
//                                              kaleido    the contour mirrored six ways (and the song's last statement)
// (styles 2, 10, 3, 19 and 12 of the 20 motif samples; Joe's picks 2026-12-14 07:08, Lloyd's numbers replace them.)
// Every note lands on its own onset; the delay repeats are drawn as their own copies, smaller, colder and fading by the
// measured feedback. Inside a run of statements each one is bigger and brighter than the last.
//
// Cost: frame() builds at most MAXP primitives (a few dozen while a statement sounds, none otherwise); pix() tests each
// against its bounding box first, so a dot far from every primitive costs one comparison per primitive.
const TAU = 6.2832, MAXP = 160;
export const STYLES = ['comet', 'laser', 'firework', 'warp', 'kaleido'];
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s) };

// plan: one style and one growth step per statement
export function planMotif(M, song) {
  if (!M) return null;
  const secs = song.sections, secOf = t => Math.max(0, secs.findIndex(s => t >= s.t0 && t < s.t1));
  const inBuild = t => song.builds.some(([a, b]) => t >= a && t < b);
  // a figure the song repeats every bar or two (a riff: Strobe, Infohazard) is drawn at most once every four bars inside a
  // passage, so the passage does not turn into one look over and over (music-light-show rule 7); a hook every 8 bars (Dream
  // Dog) is drawn every time
  const gap4 = 16 * song.per * .95, plan = [], loud = []; let prevS = -1, run = 0, last = -1e9;
  M.occ.forEach((o, i) => { const t = o[0], si = secOf(t), s = secs[si], e = s.e ?? .5;
    if (si === prevS && t - last < gap4 && i !== M.occ.length - 1) return; last = t;
    if (si !== prevS) { run = 0; if (e >= .6 && !inBuild(t)) loud.push(si) } else run++; prevS = si;
    let style = inBuild(t) ? 'laser' : e < .6 || s.role === 'intro' || s.role === 'breakdown' || s.role === 'outro' ? 'comet'
      : ['firework', 'warp', 'kaleido'][Math.min(2, Math.max(0, loud.indexOf(si)))];
    if (i === M.occ.length - 1 && M.occ.length >= 6 && style !== 'comet') style = 'kaleido';   // the late variation: the song's last word
    plan.push({ t, style, grow: Math.min(1, run / 3), e, lift: Math.max(0, Math.round((o[1] - M.occ[0][1]) / 12)), str: o[2], ri: o[4] }) });
  return plan;
}

// the primitives lit at time t: flat list of [kind, x0, y0, x1, y1, width, r, g, b, level, reach]
//   kind 0 blob at (x0, y0) radius width; 1 segment; 2 ring at (x0, y0) radius x1, line width width
// pal: { warm: [r,g,b] per note (4), cold: [r,g,b] } in linear light
export function motifFrame(M, plan, t, pal, out) {
  out.length = 0; TAGS = out.tags || (out.tags = []); TAGS.length = 0; out.kal = 0; if (!M || !plan) return out;   // kal lives on the list: two shows never share it
  const io0 = M.ioi, dl = M.delay, nE = Math.min(M.echoes, 5), tail = io0[3] + dl * (nE + 1) + 1;
  for (const p of plan) { const a0 = t - p.t; if (a0 < -.25 || a0 > tail) continue; const io = M.rh[p.ri] || io0;
    if (p.style === 'kaleido') out.kal = 1;
    const sc = .85 + .25 * p.grow + .15 * p.lift, G = (.75 + .35 * p.grow) * (.7 + .3 * p.str);
    for (let e = 0; e <= nE; e++) { const ge = G * Math.pow(M.fb, e) * (e ? .8 : 1);
      for (let i = 0; i < 4; i++) { const a = a0 - io[i] - e * dl; if (a < -.2 || a > 1.6) continue;
        const c = mixC(pal.warm[i], pal.cold, Math.min(1, e * .3)), y = Y(M, i) * sc - .12 * p.lift, x = (-.66 + i * .44) * sc;
        TAG = e * 4 + i; FOLD = p.style === 'kaleido' ? 1 : 0; STY[p.style](out, a, i, e, x, y, c, ge, sc, p, M); if (out.length >= MAXP * 11) return out } } }
  return out;
}
let TAGS = [], TAG = 0, FOLD = 0;   // TAGS[n]: which note (i) and repeat (e) primitive n draws, as e * 4 + i
// a note's height: by its rank in the contour so a one-semitone step still reads as a step; the leap keeps its size. Up = -v
// (the far end of the room, the top of the picture from below)
function Y(M, i) { const st = M.steps, lo = Math.min(...st), hi = Math.max(...st), r = Math.max(1, hi - lo); return .55 - 1.15 * Math.pow((st[i] - lo) / r, .8) }
function mixC(a, b, k) { return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k] }
const env = (a, dec, att = .012) => a < 0 ? 0 : a < att ? .5 - .5 * Math.cos(Math.PI * a / att) : Math.exp(-(a - att) / dec);
// the last field says whether the primitive lives in the kaleidoscope's mirrored wedge (1) or on the open ceiling (0); the cap is held
// here, per primitive, so no style call can overrun it
const P = (o, k, x0, y0, x1, y1, w, c, lv) => { if (lv > .01 && o.length < MAXP * 11) { o.push(k, x0, y0, x1, y1, w, c[0], c[1], c[2], lv, FOLD); TAGS.push(TAG) } };
const WH = [1, 1, 1];

const STY = {
  // a comet streaks in from beyond the ceiling's edge on a curve and parks at the note's place; the delay re-flies it, colder
  comet(o, a, i, e, x, y, c, g, sc) { const T = .17, s = (a + T) / T, sx = i % 2 ? 1.5 : -1.5, sy = -1.3, bx = sx * .5, by = y - .6;
    const at = u => { u = Math.min(1, Math.max(0, u)); u = 1 - Math.pow(1 - u, 2.2); const A = (1 - u) * (1 - u), B = 2 * u * (1 - u), C = u * u; return [A * sx + B * bx + C * x, A * sy + B * by + C * y] };
    if (s < 1.6) for (let j = 0; j < 5; j++) { const p0 = at(s - j * .12), p1 = at(s - (j + 1) * .12); if (s - j * .12 <= 0) break; P(o, 1, p0[0], p0[1], p1[0], p1[1], (.035 - .005 * j) * sc, c, 1.6 * g * (1 - j / 5) * Math.min(1, 2.4 - s)) }
    if (a >= 0) { P(o, 0, x, y, 0, 0, (i === 3 ? .16 : .1) * sc, c, 2.4 * g * env(a, .1)); P(o, 0, x, y, 0, 0, .05 * sc, e ? c : WH, 2 * g * env(a, i === 3 ? .7 : .4));
      P(o, 2, x, y, .03 + .55 * a, 0, .02, c, 1.1 * g * env(a, .16)) } },
  // laser fans from the two near corners snap to the note's height and cross over the middle with a hot flare
  laser(o, a, i, e, x, y, c, g, sc) { if (a < 0) return; const k = g * env(a, i === 3 ? .5 : .28, .008), n = e ? 1 : 3;
    for (const sx of [-1.05, 1.05]) for (let j = 0; j < n; j++) { const ty = y + (j - (n - 1) / 2) * .12, dx = -sx, dy = ty - 1.05, L = Math.hypot(dx, dy), ex = sx + dx / L * 3, ey = 1.05 + dy / L * 3;
      P(o, 1, sx, 1.05, ex, ey, (e ? .018 : .03) * sc, c, 1.5 * k * (j === (n - 1) / 2 ? 1 : .6)) }
    P(o, 0, 0, y, 0, 0, (i === 3 ? .22 : .13) * sc, e ? c : WH, 2.2 * k) },
  // a burst at the note's place: sparks fly out, slow, fall and fade; the leap is the biggest; repeats crackle small and blue
  firework(o, a, i, e, x, y, c, g, sc, p) { if (a < 0) return; const n = e ? 6 : i === 3 ? 16 : 11, R = (e ? .22 : i === 3 ? .7 : .45) * sc, life = e ? .7 : 1.3; if (a > life) return;
    const fade = Math.pow(1 - a / life, 1.4) * g, rr = R * (1 - Math.exp(-a * 5)), drop = .35 * a * a;
    for (let j = 0; j < n; j++) { const an = (j + hash(i * 7 + e, p.t) ) / n * TAU, cs = Math.cos(an), sn = Math.sin(an), r0 = rr * .78, r1 = rr;
      P(o, 1, x + cs * r0, y + sn * r0 + drop, x + cs * r1, y + sn * r1 + drop, (e ? .022 : .03) * sc, c, 2.2 * fade) }
    P(o, 0, x, y, 0, 0, (e ? .07 : i === 3 ? .26 : .16) * sc, e ? c : WH, 2.6 * g * env(a, .09)) },
  // stars streak out from the note's place, longer the higher the note, in the note's colour; repeats are shorter jumps
  warp(o, a, i, e, x, y, c, g, sc, p) { if (a < 0 || a > 1) return; const n = e ? 6 : 12, k = g * env(a, .3, .01), sp = (e ? .9 : 1.6 + .5 * (i === 3)) * sc;
    for (let j = 0; j < n; j++) { const an = (j + .5 * hash(j, i + e * 4)) / n * TAU, cs = Math.cos(an), sn = Math.sin(an), r1 = .05 + sp * (1 - Math.exp(-a * 3.2)), r0 = r1 * (.35 + .4 * Math.min(1, a * 3));
      P(o, 1, x + cs * r0, y + sn * r0, x + cs * r1, y + sn * r1, (e ? .016 : .024) * sc, c, 1.8 * k) }
    P(o, 0, x, y, 0, 0, (e ? .06 : .13) * sc, e ? c : WH, 2.4 * k) },
  // the contour drawn in one wedge and mirrored six ways (pix folds every dot into the wedge): each note a jewel at its
  // radius-by-order and angle-by-pitch, joined to the note before; repeats turn the whole figure further round
  kaleido(o, a, i, e, x, y, c, g, sc, p, M) { if (a < 0) return; const k = g * env(a, i === 3 ? .8 : .5, .01), turn = e * .3,
      pt = q => { const r = (.22 + .2 * q) * sc; let an = (.55 - Y(M, q)) / 1.15 * (TAU / 12) * .9 + turn; an = ((an % (TAU / 6)) + TAU / 6) % (TAU / 6); if (an > TAU / 12) an = TAU / 6 - an;   // turned past the wedge: mirrored back in, as pix folds every dot
        return [r * Math.cos(an), r * Math.sin(an)] };
    const [px, py] = pt(i); P(o, 0, px, py, 0, 0, (i === 3 ? .09 : .06) * sc, e ? c : WH, 2.4 * k);
    if (i > 0) { const [qx, qy] = pt(i - 1), gr = Math.min(1, a / .07); P(o, 1, qx, qy, qx + (px - qx) * gr, qy + (py - qy) * gr, .028 * sc, c, 1.7 * k) }
    if (!e) P(o, 2, 0, 0, (.2 + .2 * i) * sc, 0, .016, c, .35 * k) },
};

// how much the rest of the light steps back while a statement sounds (0..1): eases in over the 0.15 s before its first note,
// holds through the notes and the first two repeats, eases out over a second. Black sells the hit (music-light-show rule 3).
export function motifDuck(M, plan, t) {
  if (!M || !plan) return 0; let k = 0; const hold = M.ioi[3] + M.delay * 2;
  for (const p of plan) { const a = t - p.t; if (a < -.15 || a > hold + 1) continue; k = Math.max(k, a < 0 ? (a + .15) / .15 : a < hold ? 1 : 1 - (a - hold)) }
  return k * k * (3 - 2 * k);
}

// one ceiling dot: adds the figure's light into acc [r, g, b]
export function motifPix(u, v, L, acc) {
  if (!L.length) return;
  const u0 = u, v0 = v; let uf = 0, vf = 0; if (L.kal) { const r = Math.hypot(u, v); let an = Math.atan2(v, u); an = ((an % (TAU / 6)) + TAU / 6) % (TAU / 6); if (an > TAU / 12) an = TAU / 6 - an; uf = r * Math.cos(an); vf = r * Math.sin(an) }
  for (let q = 0; q < L.length; q += 11) { const k = L[q], x0 = L[q + 1], y0 = L[q + 2], w = L[q + 5], lv = L[q + 9]; let d; if (L[q + 10]) { u = uf; v = vf } else { u = u0; v = v0 }
    if (k === 0) { const R = w * 3; if (Math.abs(u - x0) > R || Math.abs(v - y0) > R) continue; d = Math.hypot(u - x0, v - y0) }
    else if (k === 1) { const x1 = L[q + 3], y1 = L[q + 4], m = w * 3; if (u < Math.min(x0, x1) - m || u > Math.max(x0, x1) + m || v < Math.min(y0, y1) - m || v > Math.max(y0, y1) + m) continue;
      const ex = x1 - x0, ey = y1 - y0, l2 = ex * ex + ey * ey + 1e-9, h = Math.max(0, Math.min(1, ((u - x0) * ex + (v - y0) * ey) / l2)); d = Math.hypot(u - x0 - ex * h, v - y0 - ey * h) }
    else { const rad = L[q + 3], R = rad + w * 3; if (Math.abs(u - x0) > R || Math.abs(v - y0) > R) continue; d = Math.hypot(u - x0, v - y0) - rad }
    const f = lv * Math.exp(-d * d / (w * w)); if (f < .004) continue; acc[0] += L[q + 6] * f; acc[1] += L[q + 7] * f; acc[2] += L[q + 8] * f }
}

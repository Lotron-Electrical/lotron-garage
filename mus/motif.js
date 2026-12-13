// The lead motif: a short figure of pitched notes the song keeps coming back to, found and drawn as its own light figure.
// Lloyd 2026-12-14 06:13 (Dream Dog): "→↓↓↑ / There's a motif through the entire song. 4 notes and it's never represented. /
// Sounds sort of like a brass synth with a long delay behind it".
// Why this file exists: show.js read "melody" as the loudest pitch CLASS of the whole mix above 220 Hz at each mid-band onset.
// That follows the pads' chord, not the lead, and it throws the octave away, so a figure like D4 C4 B3 A4 (level, down, down,
// up a seventh) could never come out of it, and nothing drew it. Here the lead is pitch-tracked with its octave kept:
//   1. leadSal()   every frame, how strongly each semitone E3..E6 sounds as a harmonic tone (fundamental + 2nd..4th harmonic)
//   2. findMotif() note starts per semitone -> the recurring 4-note figure (same steps, same rhythm, heard 3+ times) -> every
//                  statement of it in the song by a scan of the whole track, at the pitch it was heard at or an octave from it
//                  -> the delay behind it (the repeat time and how fast the repeats fade)
//   3. motifFigure() what the ceiling draws at time t: each note a bar placed by its pitch (higher = further up the room), the
//                  contour line between them, and the same figure repeating at the delay time, stepping back and fading.
export const LO = 52, NL = 37;                            // MIDI E3 .. E6: where leads and hooks live
const W_H = [1, .5, .33, .25];

// one frame's salience per semitone from a magnitude spectrum mg (bin width hz); out gets NL values
export function leadSal(mg, nBins, hz, out, o = 0) {
  for (let k = 0; k < NL; k++) { const f0 = 440 * Math.pow(2, (LO + k - 69) / 12); let v = 0;
    for (let h = 0; h < 4; h++) { const b = f0 * (h + 1) / hz, i = Math.floor(b); if (i + 1 >= nBins) break; v += W_H[h] * Math.max(mg[i], mg[i + 1]) }
    out[o + k] = v }
}

// sal: Float32Array nf*NL from leadSal; F: frames per second; per: seconds per beat.
// Returns null when the song has no recurring pitched figure, else
// secs: [[t0, t1], ...] the song's sections (a motif "through the entire song" is heard in many of them).
// { steps:[0,a,b,c], ioi:[0,t1,t2,t3] s (the main rhythm), rh: every rhythm it is played in, occ[i][4] = its rhythm, occ:[[t, midi of note 1, strength 0..1, statement index]], delay s, fb, echoes }
export function findMotif(sal, nf, F, per, dur, secs = []) {
  if (nf < F * 20) return null;
  // log level, its lead over the frame's median (a pad note that every chord shares does not stand out), and its rise
  let mx = 0; { const t = Float32Array.from(sal).sort(); mx = t[Math.floor(t.length * .97)] || 1e-9 }
  const L = new Float32Array(nf * NL), D = new Float32Array(nf * NL), tmp = new Float32Array(NL);
  for (let f = 0; f < nf; f++) { for (let k = 0; k < NL; k++) { const v = Math.log1p(30 * sal[f * NL + k] / mx); L[f * NL + k] = v; tmp[k] = v }
    tmp.sort(); const md = tmp[NL >> 1]; for (let k = 0; k < NL; k++) D[f * NL + k] = L[f * NL + k] - md }
  const r0 = Math.max(1, Math.round(F * .1)), r1 = Math.max(1, Math.round(F * .04)), w = Math.max(1, Math.round(F * .045));
  // ns[f,k]: a note STARTS here at this pitch: it stands out over the mix AND it just rose (a held pad note fails the rise)
  const ns = new Float32Array(nf * NL);
  for (let f = r0; f < nf - w; f++) for (let k = 0; k < NL; k++) { let d = 0, a = 0, pre = 0; for (let j = 0; j < w; j++) { d += D[(f + j) * NL + k]; a += L[(f + j) * NL + k] } d /= w; a /= w;
    for (let j = f - r0; j < f - r1; j++) pre += L[j * NL + k]; pre /= Math.max(1, r0 - r1); ns[f * NL + k] = Math.max(0, Math.min(d, 2.5 * (a - pre))) }
  // notes: the strongest start within 60 ms, one pitch at a time (a lead is one line)
  const notes = [], gapF = Math.round(F * .06);
  for (let f = 1; f < nf - 1; f++) { let bk = -1, bv = .6; for (let k = 0; k < NL; k++) { const v = ns[f * NL + k]; if (v > bv && v >= ns[(f - 1) * NL + k] && v >= ns[(f + 1) * NL + k]) { bv = v; bk = k } }
    if (bk < 0) continue; const L0 = notes[notes.length - 1]; if (L0 && f - L0[3] < gapF) { if (bv > L0[2]) notes[notes.length - 1] = [f / F, LO + bk, bv, f]; continue } notes.push([f / F, LO + bk, bv, f]) }
  // an octave above a note that started just before is that note's own harmonics, not a new note
  for (let i = notes.length - 1; i > 0; i--) for (let j = i - 1; j >= 0 && notes[i][0] - notes[j][0] < .16; j--) if (notes[i][1] - notes[j][1] === 12) { notes.splice(i, 1); break }
  // only the stronger half of the starts take part in finding the figure: the lead is louder than the texture under it
  const nsMed = (() => { const v = notes.map(n => n[2]).sort((a, b) => a - b); return v[v.length >> 1] || 0 })(), strong = notes.filter(n => n[2] >= nsMed);
  if (typeof process !== 'undefined' && process.env?.MOTIF_NOTES) for (const w of process.env.MOTIF_NOTES.split(',')) console.log('notes@' + w, notes.filter(n => n[0] >= +w - .1 && n[0] < +w + 1.2).map(n => n[0].toFixed(2) + ':' + n[1] + ':' + n[2].toFixed(2)).join(' '));
  // the recurring figure, found as a recurring PATTERN rather than by counting notes (a note list from a full mix always has
  // echoes, octave slips and pad notes in it): after each strong start, a snapshot of the next 2.5 beats of note starts,
  // pitches relative to that start. Two snapshots that match (cosine) are the same figure heard twice, at any pitch and in
  // any section. The start whose snapshot comes back most often (1.5 s apart or more, 3+ times) is the motif's first note.
  // Anchors: the 260 strongest starts from A3 up (below that is the bass line's own register, which has its own layer), the
  // louder sections counting more (a hook is what the loud part sings).
  const eAt = t => { for (const q of secs) if (t >= q[0] && t < q[1]) return q[2] ?? 1; return .5 };
  const span = Math.round(2.5 * per * F), ST = 2, PW = Math.floor(span / ST) + 1, PH = 25;
  const anc = strong.filter(n => n[1] >= 57).map(n => [n, n[2] * (.4 + eAt(n[0]))]).sort((a, b) => b[1] - a[1]).slice(0, 260).map(x => x[0]).sort((a, b) => a[0] - b[0]);
  const snap = anc.map(n => { const v = new Float32Array(PW * PH), f0 = n[3], k0 = n[1] - LO; let q = 0;
    for (let i = 0; i < PW; i++) for (let dk = -12; dk <= 12; dk++) { const k = k0 + dk, f = f0 + i * ST; let x = 0; if (k >= 0 && k < NL) for (let j = 0; j < ST; j++) x = Math.max(x, ns[(f + j) * NL + k] || 0); x = Math.min(1.5, x); v[i * PH + dk + 12] = x; q += x * x }
    const nq = Math.sqrt(q) || 1; for (let i = 0; i < v.length; i++) v[i] /= nq; return v });
  const sim = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s };
  let bi = -1, bsc = 0, bm = null;
  for (let i = 0; i < anc.length; i++) { const m = []; for (let j = 0; j < anc.length; j++) if (Math.abs(anc[j][0] - anc[i][0]) >= 1.5) { const c = sim(snap[i], snap[j]); if (c > .55) m.push([j, c]) }
    // one match per 1.5 s (the best)
    m.sort((x, y) => y[1] - x[1]); const kept = []; for (const x of m) if (kept.every(y => Math.abs(anc[y[0]][0] - anc[x[0]][0]) >= 1.5)) kept.push(x);
    const sc = kept.reduce((s2, x) => s2 + x[1] - .55, 0);   // similarity above chance: a few tight matches beat many loose ones
    if (typeof process !== 'undefined' && process.env?.MOTIF_AT && process.env.MOTIF_AT.split(',').some(w => Math.abs(+w - anc[i][0]) < .15)) console.log('anc', anc[i][0].toFixed(2), anc[i][1], anc[i][2].toFixed(2), 'sc', sc.toFixed(2), kept.map(x => anc[x[0]][0].toFixed(1) + ':' + x[1].toFixed(2)).join(' '));
    if (kept.length >= 2 && sc > bsc) { bsc = sc; bi = i; bm = kept } }
  if (bi < 0) return null;
  const best = { at: [anc[bi], ...bm.map(x => anc[x[0]])].map(n => [n[0], n[1]]).sort((a, b) => a[0] - b[0]) };
  if (typeof process !== 'undefined' && process.env?.MOTIF_DEBUG) console.log('anchor', anc[bi][0].toFixed(2), anc[bi][1], 'score', bsc.toFixed(2), 'matches', best.at.map(x => x[0].toFixed(1) + '@' + x[1]).join(' '));
  // its exact notes: the anchors above can miss or swap a note (an echo lands on it), so all of them are laid over each other
  // (aligned on their first note's time and pitch) and the figure is read off the average: note 1, then the three strongest
  // starts after it, each its own time slot, in time order
  const A = new Float32Array((span + 1) * 25);
  for (const x of best.at) { const f0 = Math.round(x[0] * F), k0 = x[1] - LO;
    for (let df = 0; df <= span; df++) for (let dk = -12; dk <= 12; dk++) { const k = k0 + dk; if (k < 0 || k >= NL) continue; let v = 0;
      for (let j = -1; j <= 1; j++) v = Math.max(v, ns[(f0 + df + j) * NL + k] || 0); A[df * 25 + dk + 12] += Math.min(1.5, v) / best.at.length } }
  const pk = [], minG = Math.round(F * .07);
  for (let df = minG; df < span; df++) for (let c = 0; c < 25; c++) { const v = A[df * 25 + c]; if (v < .25) continue; let ok = true;
    for (let a = -2; a <= 2 && ok; a++) for (let b = -1; b <= 1; b++) { const d2 = df + a, c2 = c + b; if ((a || b) && d2 >= 0 && d2 <= span && c2 >= 0 && c2 < 25 && A[d2 * 25 + c2] > v) { ok = false; break } }
    if (ok) pk.push([df, c - 12, v]) }
  pk.sort((a, b) => b[2] - a[2]); const tn = [[0, 0]];
  for (const p of pk) { if (tn.length >= 4) break; if (tn.every(q => Math.abs(q[0] - p[0]) >= minG)) tn.push([p[0], p[1]]) }
  if (tn.length < 4) return null; tn.sort((a, b) => a[0] - b[0]);
  if (typeof process !== 'undefined' && process.env?.MOTIF_DEBUG) console.log('template', JSON.stringify(tn), 'peaks', JSON.stringify(pk.slice(0, 8).map(p => [+(p[0] / F).toFixed(2), p[1], +p[2].toFixed(2)])));
  best.st = tn.map(q => q[1]); if (best.st.every(v => v === 0)) return null;
  const rh = [tn.map(q => q[0] / F)];
  const pcs = new Set(best.at.map(x => x[1] % 12));
  // every statement: score the figure at every frame and every pitch it was heard at (and an octave up or down)
  const cand = [];
  rh.forEach((ioi, ri) => { const offs = ioi.map(v => Math.round(v * F));
    for (let f = 0; f + offs[3] + 2 < nf; f++) for (let k = 0; k < NL; k++) { if (!pcs.has((LO + k) % 12)) continue;
      let s = 0, mn = 9; for (let i = 0; i < 4; i++) { const kk = k + best.st[i]; if (kk < 0 || kk >= NL) { s = -1; break } let v = 0; for (let j = -1; j <= 2; j++) v = Math.max(v, ns[(f + offs[i] + j) * NL + kk] || 0); v = Math.min(1.5, v); s += v; mn = Math.min(mn, v) }
      if (s >= 4.6 && mn >= .8) cand.push([f, k, s, ri]) } });
  cand.sort((a, b) => b[2] - a[2]); const occ = [];
  for (const c of cand) if (occ.every(o => Math.abs(o[0] - c[0]) > F * 1.5)) occ.push(c);
  occ.sort((a, b) => a[0] - b[0]);
  if (occ.length < 3) return null;
  // the delay: the last note comes back at a fixed lag, quieter each time. Lag = where its own pitch rises again most, over
  // all statements; fb = how much of it is left one repeat later
  let bl = 0, bs = -1; const lastK = o => o[1] + best.st[3], lagF = o => Math.round(o[0] + rh[o[3]][3] * F);
  const lv = (f, k) => { let v = 0; for (let j = -1; j <= 1; j++) v = Math.max(v, D[(f + j) * NL + k] || 0); return v };
  for (let lag = Math.round(F * .15); lag <= Math.round(F * .8); lag++) { let s = 0;
    for (const o of occ) { const f0 = lagF(o), k = lastK(o); if (k < 0 || k >= NL) continue; for (let e = 1; e <= 3; e++) { const f = f0 + e * lag; if (f + 2 >= nf) break; s += lv(f, k) - .5 * lv(f + (lag >> 1), k) } }
    if (s > bs) { bs = s; bl = lag } }
  let fb = .5; { const r = []; for (const o of occ) { const f0 = lagF(o), k = lastK(o); if (k < 0 || k >= NL || f0 + 3 * bl + 2 >= nf) continue; const a = lv(f0 + bl, k), b = lv(f0 + 2 * bl, k), c = lv(f0 + 3 * bl, k); if (a > .2) r.push(Math.sqrt(Math.max(.01, c) / a)) }
    if (r.length) { r.sort((a, b) => a - b); fb = Math.min(.85, Math.max(.35, r[r.length >> 1])) } }
  const echoes = Math.max(2, Math.min(6, Math.ceil(Math.log(.08) / Math.log(fb))));
  const top = occ.reduce((m, o) => Math.max(m, o[2]), 0);
  return { steps: best.st, ioi: rh[0].map(v => +v.toFixed(3)), rh: rh.map(r => r.map(v => +v.toFixed(3))), occ: occ.map((o, i) => [+(o[0] / F).toFixed(3), LO + o[1], +(o[2] / top).toFixed(2), i, o[3]]),
    delay: +(bl / F).toFixed(3), fb: +fb.toFixed(2), echoes, notes: notes.length };
}

// The figure at time t. Returns a flat list of lit elements [kind, x, y, x2, y2, level, echo#] (kind 0 = note bar, 1 = contour
// line), at most 4 notes + 3 lines per repeat and (1 + echoes) repeats for the one or two statements sounding now.
// grow 0..1: how big the music is right now (the section's energy); the figure gains reach, repeats and brightness with it,
// and a statement an octave above the first one sits higher and wider (the hook lifting is the music growing).
export function motifFigure(M, t, grow, out) {
  out.length = 0; if (!M) return out;
  const tail = Math.max(...M.rh.map(r => r[3])) + M.delay * (M.echoes + 1) + .4, sp = M.steps, lo = Math.min(...sp), hi = Math.max(...sp), rng = Math.max(1, hi - lo);
  // vertical place by contour rank so a one-semitone step still reads as a step; the size of a leap still shows
  const ys = sp.map(s => .55 - 1.15 * ((s - lo) / rng) ** .8), base = M.occ[0][1];
  for (const o of M.occ) { const a0 = t - o[0]; if (a0 < -.05 || a0 > tail) continue; const io = M.rh[o[4]] || M.ioi;
    const lift = Math.max(0, Math.round((o[1] - base) / 12)), sc = .78 + .16 * grow + .12 * lift, oy = -.12 * lift, reps = Math.min(M.echoes, Math.round(2 + grow * (M.echoes - 2) + lift));
    for (let e = 0; e <= reps; e++) { const amp = Math.pow(M.fb, e) * (.55 + .45 * grow) * (.6 + .4 * o[2]), dy = .1 * e, ds = 1 - .045 * e;
      let px = null, py = 0;
      for (let i = 0; i < 4; i++) { const a = a0 - io[i] - e * M.delay; if (a < 0) break;
        const hold = i < 3 ? (io[i + 1] - io[i]) : M.delay * .9, env = a < .012 ? a / .012 : a < hold ? 1 - .3 * Math.min(1, a / .15) : .7 * Math.exp(-(a - hold) / .12);
        const x = (-.62 + i * .41) * sc * ds, y = (ys[i] * sc + oy) * ds + dy, lvl = env * amp;
        if (lvl > .01) { out.push(0, x, y, 0, 0, lvl, e); if (px !== null) { const g = Math.min(1, a / .05); out.push(1, px, py, px + (x - px) * g, py + (y - py) * g, lvl * .55, e) } }
        px = x; py = y } } }
  return out;
}

// Music mode v5 (13 Dec): analysis below as v4; the show is one living medium (see makeShow). Earlier v3 notes follow.
// Lloyd 2026-12-12 11:27: "there are many layers and motifs ... The key for visualising music is to be able to capture all
// of these elements and tell a story. Not just blink lights in time to the music." 11:31: "any track ... a unique experience
// each time ... capture and communicate the emotion behind the music".
// Standard set by Lloyd's references (Beamhacker "Deep Freeze", Museum Fiasco): each layer of the track owns its own part of
// the light, movement travels instead of flashing, darkness is used, two colours per section, the show arcs over the song.
// Nothing here is tuned to one song: every number below comes from the track being played.
//
//   analyse(audioBuffer)  ->  song: tempo, beat grid, bars, sections with a role in the story (intro, build, drop, groove,
//                             breakdown, outro), the kick / snare / hat hits, bass and pad levels, lead notes with their pitch,
//                             the chord root of every bar, the key and its mood (major or minor, bright or dark, calm or driven)
//   makeShow(song, seed)  ->  frame(t) once a frame, pix(u, v, out) once per ceiling dot
//
// Where each layer lives on the ceiling (u across, v along the room, both -1..1):
//   pads / harmony   a slow flowing field over the whole ceiling, its colour moving with the chords
//   bass             a body of light in the middle that swells and shrinks with the bass line
//   kick             frames of light that travel: out from the centre, or down the room, or in from the sides (per track)
//   snare / clap     a pair of lines closing in from two edges
//   hats             short streaks flying along the room, more of them the busier the hats
//   lead / melody    a grid of cells in the middle; every pitch has its own cell, so a melody draws its own shape and a
//                    motif that comes back lights the same shape again
//   builds           frames converge on the centre faster and faster, the colour bleaches toward white
//   drops            a beat of darkness, then white, then the section's full colour
//   gaps             (the bass cut for a bar or two inside a drop) everything holds its breath down to one point

const N = 1024, HOP = 512;
const BANDS = [20, 90, 250, 800, 2500, 6000, 11000];          // sub, bass, low mid, mid, high mid, high

function fftSetup(n) {
  const rev = new Uint32Array(n), lg = Math.log2(n);
  for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < lg; b++) r |= ((i >> b) & 1) << (lg - 1 - b); rev[i] = r }
  const cs = new Float32Array(n / 2), sn = new Float32Array(n / 2);
  for (let i = 0; i < n / 2; i++) { cs[i] = Math.cos(-2 * Math.PI * i / n); sn[i] = Math.sin(-2 * Math.PI * i / n) }
  return { rev, cs, sn };
}
function fft(re, im, S) {
  const n = re.length, { rev, cs, sn } = S;
  for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t } }
  for (let size = 2; size <= n; size <<= 1) {
    const h = size >> 1, st = n / size;
    for (let i = 0; i < n; i += size) for (let k = 0; k < h; k++) {
      const c = cs[k * st], s = sn[k * st], a = i + k, b = a + h, tr = re[b] * c - im[b] * s, ti = re[b] * s + im[b] * c;
      re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
    }
  }
}
const pct = (arr, p) => { const s = Float32Array.from(arr).sort(); return s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))] };
function norm01(a, lo = .1, hi = .98) { const l = pct(a, lo), h = pct(a, hi), d = Math.max(1e-9, h - l); for (let i = 0; i < a.length; i++) a[i] = Math.min(1, Math.max(0, (a[i] - l) / d)); return a }
function smooth(a, F, tauUp, tauDn) { const o = new Float32Array(a.length), ku = 1 - Math.exp(-1 / (F * tauUp)), kd = 1 - Math.exp(-1 / (F * tauDn)); let v = a[0] || 0;
  for (let i = 0; i < a.length; i++) { v += (a[i] - v) * (a[i] > v ? ku : kd); o[i] = v } return o }
// peaks of an onset curve (c0: the analysis window's centre, so a hit is stamped when it sounds, not when the window opens): above a local average (both sides: the whole song is known) and the highest within +-w frames
function peaks(o, F, k = 1.5, floor = .02, gap = .1, c0 = 0) {
  const n = o.length, W = Math.round(F * .4), w = Math.max(1, Math.round(F * .03)), out = [], cs = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) cs[i + 1] = cs[i] + o[i];
  let mx = 0; for (let i = 0; i < n; i++) mx = Math.max(mx, o[i]); if (mx <= 0) return out;
  let last = -1e9;
  for (let i = 1; i < n - 1; i++) {
    const a = Math.max(0, i - W), b = Math.min(n, i + W + 1), m = (cs[b] - cs[a]) / (b - a);
    if (o[i] < m * k + floor * mx) continue;
    let ok = true; for (let j = Math.max(0, i - w); j <= Math.min(n - 1, i + w); j++) if (o[j] > o[i]) { ok = false; break }
    if (!ok || (i - last) / F < gap) continue;
    out.push([i / F + c0, o[i] / mx]); last = i;
  }
  return out;
}
const KK_MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], KK_MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
function corr(a, b) { let ma = 0, mb = 0; for (let i = 0; i < 12; i++) { ma += a[i]; mb += b[i] } ma /= 12; mb /= 12; let s = 0, sa = 0, sb = 0;
  for (let i = 0; i < 12; i++) { const x = a[i] - ma, y = b[i] - mb; s += x * y; sa += x * x; sb += y * y } return s / Math.sqrt(sa * sb + 1e-12) }

export async function analyse(ab, prog = () => {}) {
  const sr0 = ab.sampleRate, ch = ab.numberOfChannels, len = ab.length, ds = sr0 > 32000 ? 2 : 1, fs = sr0 / ds, n = Math.floor(len / ds);
  const x = new Float32Array(n), c0 = ab.getChannelData(0), c1 = ch > 1 ? ab.getChannelData(1) : c0;
  for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < ds; k++) { const j = i * ds + k; s += c0[j] + c1[j] } x[i] = s / (2 * ds) }
  const F = fs / HOP, nf = Math.max(1, Math.floor((n - N) / HOP) + 1), hz = fs / N;
  const S = fftSetup(N), win = new Float32Array(N); for (let i = 0; i < N; i++) win[i] = .5 - .5 * Math.cos(2 * Math.PI * i / N);
  const nb = BANDS.length - 1, bIdx = BANDS.map(f => Math.round(f / hz));
  const E = Array.from({ length: nb }, () => new Float32Array(nf)), FL = Array.from({ length: nb }, () => new Float32Array(nf));
  const chroma = new Float32Array(nf * 12), bchroma = new Float32Array(nf * 12), tonal = new Float32Array(nf), cent = new Float32Array(nf);
  const n4 = Math.floor(n / 4), x4 = new Float32Array(n4), hz4 = fs / 4 / N;                     // chroma: 4x decimated, 1024 points = ~6 Hz bins
  for (let i = 0; i < n4; i++) x4[i] = (x[4 * i] + x[4 * i + 1] + x[4 * i + 2] + x[4 * i + 3]) / 4;
  const pcOf = new Int8Array(N / 2).fill(-1); for (let i = 1; i < N / 2; i++) { const f = i * hz4; if (f >= 50 && f <= 1500) pcOf[i] = ((Math.round(12 * Math.log2(f / 440)) + 9) % 12 + 12) % 12 }
  const re = new Float32Array(N), im = new Float32Array(N), prevL = new Float32Array(N / 2);
  for (let f = 0; f < nf; f++) {
    if (f % 600 === 0) { prog(f / nf); await new Promise(r => setTimeout(r, 0)) }
    const o = f * HOP; for (let i = 0; i < N; i++) { re[i] = (x[o + i] || 0) * win[i]; im[i] = 0 } fft(re, im, S);
    let cw = 0, cm = 0;
    for (let b = 0; b < nb; b++) { let e = 0, fl = 0;
      for (let i = Math.max(1, bIdx[b]); i < bIdx[b + 1] && i < N / 2; i++) { const m2 = re[i] * re[i] + im[i] * im[i], m = Math.sqrt(m2), L = Math.log(1 + 100 * m), d = L - prevL[i]; prevL[i] = L;
        e += m2; if (d > 0) fl += d; cw += m * i; cm += m }
      E[b][f] = e; FL[b][f] = fl }
    cent[f] = cm > 0 ? cw / cm * hz : 0;
    const o4 = Math.round((o + N / 2) / 4) - N / 2;
    for (let i = 0; i < N; i++) { const j = o4 + i; re[i] = j >= 0 && j < n4 ? x4[j] * win[i] : 0; im[i] = 0 } fft(re, im, S);
    for (let i = 1; i < N / 2; i++) { const pc = pcOf[i]; if (pc < 0) continue; const m = Math.sqrt(re[i] * re[i] + im[i] * im[i]); if (i * hz4 < 220) bchroma[f * 12 + pc] += m; else chroma[f * 12 + pc] += m }
    let s = 0, mx = 0; for (let k = 0; k < 12; k++) { const v = chroma[f * 12 + k]; s += v; if (v > mx) mx = v } tonal[f] = s > 0 ? mx / s : 0;
  }
  prog(1);
  const dur = n / fs;
  // ---- tempo and beat grid: comb over 70-180 BPM on the onset curve, weighted toward the middle of dance tempos
  const on = new Float32Array(nf); { const m = FL.map(a => a.reduce((s, v) => s + v, 0) / nf + 1e-9);
    for (let f = 0; f < nf; f++) on[f] = FL[0][f] / m[0] + .7 * FL[1][f] / m[1] + .5 * FL[4][f] / m[4] + .3 * FL[5][f] / m[5] }
  const at = (a, p) => { const i = Math.floor(p), fr = p - i; return i < 0 || i + 1 >= a.length ? 0 : a[i] * (1 - fr) + a[i + 1] * fr };
  let best = -1, bpm = 120, ph = 0;
  for (let b = 70; b <= 180; b += .25) { const P = 60 * F / b, w = Math.exp(-Math.pow(Math.log2(b / 125), 2) / (2 * .45 * .45));
    for (let p = 0; p < P; p += 1) { let s = 0, c = 0; for (let q = p; q < nf; q += P) { s += at(on, q); c++ } s = s / c * w; if (s > best) { best = s; bpm = b; ph = p } } }
  // refine: the coarse search leans toward 125 BPM, so look again +-3 BPM in fine steps with no lean (a
  // tempo 1 % off drifts a whole beat in 100 bars, and every pattern read off the grid smears)
  { let b2 = bpm, s2 = -1; for (let b = bpm - 3; b <= bpm + 3; b += .05) { const P = 60 * F / b; for (let p = 0; p < P; p += .5) { let s = 0, c = 0; for (let q = p; q < nf; q += P) { s += at(on, q); c++ } s /= c; if (s > s2) { s2 = s; b2 = b; ph = p } } } bpm = b2 }
  { const P = 60 * F / bpm; let bp = ph, bs = -1; for (let p = ph - 1; p <= ph + 1; p += .1) { let s = 0; for (let q = p; q < nf; q += P) s += at(on, q); if (s > bs) { bs = s; bp = p } } ph = bp }
  const per = 60 / bpm, beats = []; { let t0 = ph / F; while (t0 - per >= 0) t0 -= per; for (let t = t0; t < dur; t += per) beats.push(t) }
  // ---- downbeat: the beat position (of 4) where the kicks land hardest and the chords change
  const fi = t => Math.min(nf - 1, Math.max(0, Math.round(t * F)));
  const chAt = (t0, t1, arr) => { const c = new Float32Array(12); for (let f = fi(t0); f < fi(t1); f++) for (let k = 0; k < 12; k++) c[k] += arr[f * 12 + k]; return c };
  let dOff = 0, dBest = -1;
  for (let o = 0; o < 4; o++) { let s = 0; for (let i = o; i < beats.length; i += 4) { const t = beats[i];
      s += at(FL[0], t * F) + at(FL[1], t * F) * .5;
      const a = chAt(t - per, t, bchroma), b = chAt(t, t + per, bchroma); s += (1 - Math.max(0, corr(a, b))) * .5 }
    if (s > dBest) { dBest = s; dOff = o } }
  const bars = []; { let t = beats[dOff]; while (t - 4 * per >= -per * .5) t -= 4 * per; for (; t < dur; t += 4 * per) bars.push(Math.max(0, t)) }
  const NB = bars.length;
  // ---- per bar: band levels (log), chord root, a fingerprint of its harmony
  const barF = [], barRoot = [], barCh = [];
  for (let i = 0; i < NB; i++) { const a = fi(bars[i]), b = Math.max(a + 1, fi(bars[i + 1] ?? dur)); const v = [];
    for (let k = 0; k < nb; k++) { let s = 0; for (let f = a; f < b; f++) s += E[k][f]; v.push(Math.log(1e-9 + s / (b - a))) }
    barF.push(v); const bc = chAt(bars[i], bars[i + 1] ?? dur, bchroma), cc = chAt(bars[i], bars[i + 1] ?? dur, chroma);
    let r = 0; for (let k = 1; k < 12; k++) if (bc[k] + cc[k] * .3 > bc[r] + cc[r] * .3) r = k; barRoot.push(r); barCh.push(cc) }
  const mu = [], sd = []; for (let k = 0; k < nb; k++) { const c = barF.map(v => v[k]), m = c.reduce((a, b) => a + b, 0) / NB; mu.push(m); sd.push(Math.sqrt(c.reduce((a, b) => a + (b - m) ** 2, 0) / NB) + 1e-6) }
  const Z = barF.map(v => v.map((x, k) => (x - mu[k]) / sd[k]));
  const eBar = norm01(Float32Array.from(barF.map(v => Math.log(v.reduce((s, x) => s + Math.exp(x), 0)))), .05, .98);
  // ---- sections: where the sound of the next 4 bars differs from the last 4
  const nov = new Float32Array(NB + 1);
  for (let i = 2; i < NB - 1; i++) { const A = new Float32Array(nb), B = new Float32Array(nb); let ca = 0, cb = 0;
    for (let j = Math.max(0, i - 4); j < i; j++) { for (let k = 0; k < nb; k++) A[k] += Z[j][k]; ca++ }
    for (let j = i; j < Math.min(NB, i + 4); j++) { for (let k = 0; k < nb; k++) B[k] += Z[j][k]; cb++ }
    let d = 0; for (let k = 0; k < nb; k++) d += (A[k] / ca - B[k] / cb) ** 2; nov[i] = Math.sqrt(d) }
  const nv = Array.from(nov).filter(v => v > 0), nm = nv.reduce((a, b) => a + b, 0) / (nv.length || 1), ns = Math.sqrt(nv.reduce((a, b) => a + (b - nm) ** 2, 0) / (nv.length || 1));
  const cut = [0]; for (let i = 2; i < NB - 1; i++) { let mx = true; for (let j = i - 3; j <= i + 3; j++) if (j !== i && nov[j] > nov[i]) mx = false;
    if (mx && nov[i] > nm + .25 * ns && i - cut[cut.length - 1] >= 4 && NB - i >= 2) cut.push(i) }
  cut.push(NB);
  const sections = [];
  for (let s = 0; s + 1 < cut.length; s++) { const a = cut[s], b = cut[s + 1]; let e = 0, sub = 0, sz = 0; for (let i = a; i < b; i++) { e += eBar[i]; sub += (Z[i][0] + Z[i][1]) / 2; sz += Z[i][0] }
    sections.push({ a, b, t0: bars[a], t1: b < NB ? bars[b] : dur, e: e / (b - a), sub: sub / (b - a), subZ: sz / (b - a) }) }
  // same-sounding sections get the same label: a chorus that returns is recognised as the same theme
  const sig = s => { const v = new Float32Array(nb + 12); for (let i = s.a; i < s.b; i++) { for (let k = 0; k < nb; k++) v[k] += Z[i][k]; for (let k = 0; k < 12; k++) v[nb + k] += barCh[i][k] } return v.map((x, k) => k < nb ? x / (s.b - s.a) : x) };
  const sigs = sections.map(sig); let lab = 0;
  sections.forEach((s, i) => { s.label = -1; for (let j = 0; j < i; j++) { let d = 0; for (let k = 0; k < nb; k++) d += (sigs[i][k] - sigs[j][k]) ** 2;
      if (Math.sqrt(d) < 1.1 && corr(sigs[i].slice(nb), sigs[j].slice(nb)) > .85) { s.label = sections[j].label; break } } if (s.label < 0) s.label = lab++ });
  // ---- roles in the story
  const eMax = Math.max(...sections.map(s => s.e));
  sections.forEach(s => { s.hi = s.e >= Math.max(.4, eMax * .78) });
  let drops = 0;
  sections.forEach((s, i) => { const p = sections[i - 1];
    if (s.hi) { s.role = !p || !p.hi ? (i === 0 ? 'groove' : 'drop') : 'groove'; if (s.role === 'drop') s.esc = drops++ ; else s.esc = Math.max(0, drops - 1) }
    else { s.role = !drops && !sections.slice(0, i).some(q => q.hi) ? 'intro' : i === sections.length - 1 ? 'outro' : 'breakdown'; s.esc = drops } });
  for (let i = sections.length - 1; i > 0 && !sections[i].hi; i--) sections[i].role = 'outro';   // everything quiet after the last loud part closes the story
  // ---- does it have drums at all: a kit puts weight in the sub and sharp transients up top; a piano or a string piece has
  // neither (measured: dance tracks 0.47-0.58 sub share and 9-10 top/low-mid flux; solo piano 0.01 and 0.7). Without drums
  // there is no drop to cut to, so the story is told in swells, and the low notes become slow blooms rather than kicks.
  const bandT = E.map(a => a.reduce((x, y) => x + y, 0)), allT = bandT.reduce((x, y) => x + y, 0) + 1e-12, flT = FL.map(a => a.reduce((x, y) => x + y, 0) + 1e-12);
  const beat = Math.min(1, Math.max(0, (flT[5] / flT[2] - 1.5) / 4.5)) * Math.min(1, bandT[0] / allT / .2);
  if (beat < .35) sections.forEach(q => { if (q.role === 'drop') q.role = 'groove' });
  const builds = [], gaps = [], dropsT = [];
  sections.forEach((s, i) => { const nx = sections[i + 1];
    if (beat < .35) return;
    if (s.role === 'drop') dropsT.push(s.t0);
    if (!s.hi && nx && nx.hi) { const nB = Math.min(8, s.b - s.a), a = s.b - nB; let sl = 0; for (let j = a; j < s.b; j++) sl += (eBar[j] - eBar[a]) * (j - a);
      if (sl >= 0) builds.push([bars[a], nx.t0]) }
    if (s.hi) for (let j = s.a; j < s.b; j++) { const zs = Z[j][0]; if (zs < s.subZ - .8) { const g0 = bars[j], g1 = bars[j + 1] ?? dur; const L = gaps[gaps.length - 1]; if (L && Math.abs(L[1] - g0) < .01) L[1] = g1; else gaps.push([g0, g1]) } } });
  // ---- the layers as hits and levels across the song
  const kicks = peaks(Float32Array.from(FL[0], (v, f) => v + .5 * FL[1][f]), F, 1.25, .03, .12, N / 2 / fs);
  const hats = beat < .35 ? [] : peaks(FL[5], F, 1.3, .05, .06, N / 2 / fs);
  const snares = beat < .35 ? [] : peaks(Float32Array.from(FL[4], (v, f) => v + .4 * FL[3][f]), F, 1.6, .08, .14, N / 2 / fs);
  // ---- each drum's motifs: its 16-step pattern in every bar, grouped by shape (a pattern within 4 steps of one heard in 4+ bars is the same
  // motif, varied). id[bar] = which motif that bar plays (0 = the layer's main motif), and every hit is tagged [time, strength,
  // offMotif]: offMotif = 1 when the hit is not in its motif's own pattern, so a variation shows as exactly its changed hits.
  const popc = x => { let c = 0; while (x) { x &= x - 1; c++ } return c };
  function motifsOf(list) { const P = new Int32Array(NB), id = new Int16Array(NB).fill(-1), roots = []; let bi = 0;
    for (const h of list) { while (bi + 1 < NB && bars[bi + 1] <= h[0] + per / 8) bi++; const q = Math.round((h[0] - bars[bi]) / (per / 4)); if (q >= 0 && q < 16) P[bi] |= 1 << q }
    const left = new Set(); for (let i = 0; i < NB; i++) if (popc(P[i]) >= 2) left.add(i);
    while (left.size) { let best = -1, bn = 0; for (const i of left) { let c = 0; for (const j of left) if (popc(P[i] ^ P[j]) <= 3) c++; if (c > bn) { bn = c; best = i } }
      if (bn < 4) break; const k = roots.length; roots.push(P[best]); for (const j of [...left]) if (popc(P[best] ^ P[j]) <= 4) { id[j] = k; left.delete(j) } }
    for (const j of left) { let bd = 7; for (let k = 0; k < roots.length; k++) { const d = popc(roots[k] ^ P[j]); if (d < bd) { bd = d; id[j] = k } } }   // a one-off bar is a variation of its nearest motif
    bi = 0; for (const h of list) { while (bi + 1 < NB && bars[bi + 1] <= h[0] + per / 8) bi++; const q = Math.round((h[0] - bars[bi]) / (per / 4)), m = id[bi]; h[2] = m < 0 || q < 0 || q > 15 ? 0 : (roots[m] >> q) & 1 ? 0 : 1 }
    return { id, roots } }
  // each hit re-timed to the millisecond: an analysis frame is 21 ms long, too coarse for a light that must land on its sound
  // (Lloyd 20:24; measured on Dream Dog against the demucs drum stem, snares 19 ms early before this). Per drum, the block of
  // 1 ms where its band's energy rises steepest within +-25 ms of the frame's guess is when the hit sounds.
  { const bs = Math.round(fs / 1000), nbk = Math.floor(n / bs), lo = new Float32Array(nbk), hi = new Float32Array(nbk), al = 1 - Math.exp(-2 * Math.PI * 150 / fs); let lp = 0;
    for (let b = 0; b < nbk; b++) { let el = 0, eh = 0; for (let i = b * bs; i < (b + 1) * bs; i++) { lp += (x[i] - lp) * al; el += lp * lp; const d = i ? x[i] - x[i - 1] : 0; eh += d * d } lo[b] = Math.log(1e-12 + el); hi[b] = Math.log(1e-12 + eh) }
    const bps = fs / bs, W = Math.round(.025 * bps), fix = (L, e) => { for (const h of L) { const c = Math.round(h[0] * bps); let bb = c, br = -1e9; for (let b = Math.max(3, c - W); b <= Math.min(nbk - 1, c + W); b++) { const r = e[b] - e[b - 3]; if (r > br) { br = r; bb = b } } h[0] = (bb - 1) / bps } L.sort((p, q) => p[0] - q[0]) };   // blocks per second is fs / bs, not 1000 (44.1 kHz: 1002.3; Codex 13 Dec)
    fix(kicks, lo); fix(snares, hi); fix(hats, hi) }
  // each drum's strength against its own typical hit, not its single loudest one (one loud kick left every other kick at 0.09)
  for (const L of [kicks, snares, hats]) { const p9 = L.length ? pct(L.map(h => h[1]), .9) : 1; for (const h of L) h[1] = Math.min(1, h[1] / (p9 || 1)) }
  const kickM = motifsOf(kicks), snareM = motifsOf(snares), hatM = motifsOf(hats);
  const midOn = Float32Array.from(FL[3], (v, f) => v + .5 * FL[2][f]);
  const notes = peaks(midOn, F, 1.3, .03, .08, N / 2 / fs).map(([t, s]) => { const f = fi(t + .03); let pc = 0, mx = 0; for (let k = 0; k < 12; k++) { const v = chroma[f * 12 + k]; if (v > mx) { mx = v; pc = k } } return [t, s, pc, tonal[f]] }).filter(n => n[3] > .14);   // [time, strength, pitch class, tonal]
  // ---- the hook: a bar whose melody (where in the bar each note falls, and its pitch) matches an earlier bar's is the same
  // motif again. A hook that returns in a later section is shown as its constellation (4.7 #11) for its first bars there.
  // hookOf[bar] = motif id or -1; hookShow[bar] = how many earlier sections it was heard in (0 = do not show); hookTpl[id] = its notes
  const barNotes = bars.map(() => []); { let bi = 0; for (const nt of notes) { while (bi + 1 < NB && bars[bi + 1] <= nt[0]) bi++; if (nt[0] < bars[bi]) continue;
    const q = Math.round((nt[0] - bars[bi]) / (per / 4)); if (q < 16 && !barNotes[bi].some(y => y[0] === q)) barNotes[bi].push([q, nt[2], nt[1]]) } }
  const hookOf = new Int16Array(NB).fill(-1), hookShow = new Int8Array(NB), hookTpl = [];
  const simB = (a, b) => { let m = 0; for (const x of a) if (b.some(y => y[1] === x[1] && Math.abs(y[0] - x[0]) <= 1)) m++; return m / Math.max(a.length, b.length) };
  for (let i = 0; i < NB; i++) { const A = barNotes[i]; if (A.length < 3) continue; let best = -1, bs = .6;
    for (let j = 0; j < i - 1; j++) { if (barNotes[j].length < 3) continue; const s2 = simB(A, barNotes[j]); if (s2 > bs) { bs = s2; best = j } }
    if (best < 0) continue; let g = hookOf[best]; if (g < 0) { g = hookTpl.length; hookTpl.push(barNotes[best].slice().sort((a, b) => a[0] - b[0]).slice(0, 10)); hookOf[best] = g } hookOf[i] = g }
  { const secOf = new Int16Array(NB); sections.forEach((s, k) => { for (let j = s.a; j < s.b; j++) secOf[j] = k });
    const seen = hookTpl.map(() => new Set()), runIn = hookTpl.map(() => [-1, 0]);
    for (let i = 0; i < NB; i++) { const g = hookOf[i]; if (g < 0) continue; const k = secOf[i];
      if (runIn[g][0] !== k) runIn[g] = [k, 0]; const prev = [...seen[g]].filter(x => x < k).length;
      if (prev > 0 && runIn[g][1] < 4) hookShow[i] = Math.min(3, prev); runIn[g][1]++; seen[g].add(k) } }
  // ---- true silence: no sound at all, not just the bass cutting out. Every light goes black there and comes back with the sound
  // (Lloyd 12:33). Silent = the whole spectrum more than 40 dB under the song's loud level, for at least 0.12 s.
  const silences = []; { const tot = Float32Array.from({ length: nf }, (_, f) => { let e = 0; for (let k = 0; k < nb; k++) e += E[k][f]; return 10 * Math.log10(e + 1e-20) }), ref = pct(tot, .95);
    let a = -1; for (let f = 0; f <= nf; f++) { const q = f < nf && tot[f] < ref - 40; if (q && a < 0) a = f; if (!q && a >= 0) { if ((f - a) / F >= .12) silences.push([a / F + N / 2 / fs, f / F + N / 2 / fs]); a = -1 } } }
  const hat = norm01(smooth(FL[5], F, .02, .25), .2, .97);
  const bass = norm01(smooth(Float32Array.from(E[0], (v, f) => Math.log(1e-9 + v + E[1][f])), F, .03, .18), .15, .98);
  const pad = norm01(smooth(Float32Array.from(E[2], (v, f) => Math.log(1e-9 + v + E[3][f])), F, .6, 1.2), .1, .98);
  const energy = smooth(Float32Array.from({ length: nf }, (_, f) => { const b = Math.min(NB - 1, Math.max(0, bars.findIndex(t => t > f / F) - 1)); return eBar[b < 0 ? NB - 1 : b] }), F, 1, 1.5);
  const bright = norm01(smooth(cent, F, 1.5, 1.5), .05, .95);
  // ---- key and mood
  const tot = new Float32Array(12); for (let f = 0; f < nf; f++) for (let k = 0; k < 12; k++) tot[k] += chroma[f * 12 + k] + bchroma[f * 12 + k];
  let key = 0, minor = false, kb = -2; for (let k = 0; k < 12; k++) { const rot = a => a.map((_, i) => a[(i - k + 12) % 12]), cM = corr(tot, rot(KK_MAJ)), cm = corr(tot, rot(KK_MIN));
    if (cM > kb) { kb = cM; key = k; minor = false } if (cm > kb) { kb = cm; key = k; minor = true } }
  const busy = Math.min(1, (kicks.length + snares.length + notes.length) / dur / 8), meanE = eBar.reduce((a, b) => a + b, 0) / NB;
  const mood = { minor, key, bpm, drive: Math.min(1, Math.max(0, (bpm - 80) / 90) * .6 + busy * .4), dark: minor ? .7 : .3, bright: pct(cent, .5) / 3000, energy: meanE, beat };
  return { dur, F, bpm, per, beats, bars, barRoot, sections, builds, gaps, drops: dropsT, kicks, snares, hats, notes, hat, bass, pad, energy, bright, mood, hookOf, hookShow, hookTpl, silences, kickM, snareM, hatM };
}

// ---------------------------------------------------------------- the show
const hsl = (h, s, l, o) => { h = ((h % 1) + 1) % 1; const a = s * Math.min(l, 1 - l), f = n => { const k = (n + h * 12) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)) };
  o[0] = f(0); o[1] = f(8); o[2] = f(4); return o };
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s) };
function seedOf(song) { let h = 2166136261; const s = [song.bpm, song.mood.key, song.sections.length, song.kicks.length, song.notes.length, Math.round(song.dur)].join(',');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return (h >>> 0) / 4294967296 }
const ROLE_WORD = { intro: 'Intro', build: 'Build-up', drop: 'Drop', groove: 'Groove', breakdown: 'Breakdown', outro: 'Outro', gap: 'Breath', silence: 'Silence' };
const ROLE_SOFT = { intro: 'Opening', groove: 'Swell', breakdown: 'Quiet', outro: 'Closing' };

// ================================================================ v5: one living medium, the music is its weather
// Lloyd 13 Dec 13:44 on v4 ("stamped shapes": rectangles, grid fills, straight bars): "Crap". The brief asks that the eyes feel
// what the ears feel, with every visual there for a reason and nothing that reads as a preset. v4 failed it in four ways:
//   1. every hit stamped a geometric figure (frame, tunnel, bar, chevron) on a blank ceiling, so the ceiling showed a slideshow
//      of clip-art, not the music: nothing the ear hears is a rectangle
//   2. the layers never touched each other; a kick and a snare were two unrelated pictures, so there was no single world
//   3. the lead went dark between phrases (Gemini's critic, frames 0:29 / 0:32 / 0:35 confirmed) and shapes were swapped per
//      passage, so nothing lasted long enough to become a character
//   4. most of the ceiling sat black or a flat grey fill: no depth, no colour that pops
// v5 makes the whole ceiling ONE medium, a surface of light with physics, and each layer of the song is a force acting on it:
//   harmony + pad   the medium's own colour and slow flowing weather (chord changes shift its hue)
//   bass / sub      weight: the medium heaves and deepens, and in a bass-led bar it carries the light itself
//   kick            the heartbeat: an impulse that sends real ripples through the medium. Where in the bar a kick falls sets
//                   where it strikes (16 steps round a ring), so a kick motif draws the same constellation every bar and a
//                   variation strikes somewhere new
//   snare / clap    a crack of white that tears across the surface and kicks the ripples sideways
//   hats            glints riding the ripple crests (texture lives ON the beat, not beside it)
//   melody          the voice: a comet that sings the phrase across the room, pitch as height, leaving its line glowing so
//                   the whole phrase (the motif) stays visible; when the motif returns it sings the same line
//   build           the medium tightens: ripples converge from the walls on a quickening grid, colour bleaches to white
//   drop            half a beat of black, then one huge strike at the centre that floods the room in the drop's colours
//   breakdown       the medium goes still and airy: slow, wide ripples, the voice alone
//   silence         black
// Because every force acts on the same surface, the layers answer each other (a snare bends the kick's rings, hats sparkle on
// them) and the ceiling always has depth. The lead of each passage (drums / melody / bass, by what is actually playing) gets
// full strength; the others are kept low so one idea leads at a time.

const GW = 72, GH = 72, NC = GW * GH, STEP = 1 / 120;
function vnoise(x, y) { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), w = yf * yf * (3 - 2 * yf);
  const h = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s) };
  const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1); return a + (b - a) * u + (c - a) * w + (a - b - c + d) * u * w }

export function makeShow(song) {
  const md = song.mood, seed = seedOf(song), key = md.key, soft = md.beat < .35;
  // the track's palette (as v4): minor keys cool, major warm; each drop steps the colour on, breakdowns come home
  const home = (md.minor ? .5 + (key / 12) * .32 : (.9 + (key / 12) * .3) % 1) + (seed - .5) * .06;
  const step = (md.minor ? .11 : .15) * (seed > .5 ? 1 : -1), accent = .38 + seed * .12;
  song.sections.forEach(s => { const off = s.role === 'intro' || s.role === 'outro' ? 0 : s.role === 'breakdown' ? -step * .5 : step * (1 + s.esc) + (s.role === 'groove' ? step * .4 : 0);
    s.hA = home + off; s.hB = s.hA + accent; s.sat = s.hi ? .95 : .75 });
  const lv = (a, t) => { const p = t * song.F, i = Math.floor(p), f = p - i; return i < 0 ? a[0] : i + 1 >= a.length ? a[a.length - 1] : a[i] * (1 - f) + a[i + 1] * f };
  const barOf = t => { const b = song.bars; let lo = 0, hi = b.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (b[m] <= t) lo = m; else hi = m - 1 } return lo };
  // ---- the medium's character per story role: wave speed (cells per step, squared), how long ripples live (s), how long the
  // voice's line glows (s), how much of the weather shows
  const ROLE = { intro: { c2: .18, tau: .9, trail: 3.0, air: .12 }, build: { c2: .3, tau: .35, trail: 1.6, air: .05 }, drop: { c2: .42, tau: .32, trail: .8, air: .035 },
    groove: { c2: .38, tau: .38, trail: 1, air: .045 }, breakdown: { c2: .14, tau: 1.2, trail: 3.5, air: .14 }, outro: { c2: .14, tau: 1.6, trail: 3.0, air: .16 } };
  // ---- story beats (passages, as v4): where the instrument line-up changes. Used for the plan table and for who leads.
  const NBr = song.bars.length, LAY = ['kick', 'snare', 'hat', 'note', 'bass'], sigOf = new Int8Array(NBr);
  for (let i = 0; i < NBr; i++) { const a = song.bars[i], b = song.bars[i + 1] ?? song.dur, cnt = (L, th) => { let c = 0; for (const h of L) { if (h[0] < a) continue; if (h[0] >= b) break; if (h[1] > th) c++ } return c }; let g = 0;
    if (song.kicks.filter(h => h[0] >= a && h[0] < b && h[1] * Math.sqrt(lv(song.bass, h[0] + .03)) > .3).length >= 2) g |= 1;
    if (cnt(song.snares, .3) >= 1) g |= 2; if (cnt(song.hats, .3) >= 4) g |= 4; if (cnt(song.notes, .15) >= 2) g |= 8; if (lv(song.bass, (a + b) / 2) > .35) g |= 16; sigOf[i] = g }
  const passages = [];
  song.sections.forEach((s, si) => { let a = s.a, cur = sigOf[a];
    const emit = b => { passages.push({ role: s.role, si, a, b, t0: song.bars[a] ?? s.t0, t1: b < NBr ? song.bars[b] : s.t1, sig: cur, cast: LAY.filter((_, k) => cur & (1 << k)).join('+') || 'none' }) };
    for (let i = s.a + 1; i < s.b; i++) { if (sigOf[i] === cur || i - a < 8 || s.b - i < 4) continue; let hold = true; for (let j = i; j < Math.min(s.b, i + 4); j++) if (sigOf[j] !== sigOf[i]) hold = false; if (hold) { emit(i); a = i; cur = sigOf[i] } }
    emit(s.b) });
  passages[0].t0 = song.sections[0].t0; passages[passages.length - 1].t1 = song.dur; song.passages = passages;
  // ---- melody phrases: notes up to a pause of 1.5 beats, at most 8 beats. Each note gets its place along the phrase (s) and its
  // pitch (p). A phrase whose bar carries a known hook sings that hook's line; the line's direction is fixed per hook.
  const phrases = []; { let cur = null; const close = () => { if (cur && cur.hits.length >= 2) { const a = cur.hits[0].t, span = Math.max(song.per, cur.hits[cur.hits.length - 1].t - a); cur.hits.forEach(h => h.s = (h.t - a) / span); phrases.push(cur) } cur = null };
    for (const n of song.notes) { if (cur && (n[0] - cur.last > song.per * 1.5 || n[0] - cur.t0 > song.per * 8)) close();
      if (!cur) { const hk = song.hookOf[barOf(n[0])]; cur = { t0: n[0], hits: [], hook: hk, dir: hk >= 0 ? (hash(hk, seed) > .5 ? 1 : -1) : (phrases.length % 2 ? -1 : 1), lane: hk >= 0 ? (hash(hk * 3, seed) - .5) * .5 : (hash(phrases.length, seed) - .5) * .9 } }
      cur.hits.push({ t: n[0], p: ((n[2] - key + 12) % 12) / 11, k: .5 + .5 * Math.min(1, n[1] * 2) }); cur.last = n[0] } close() }
  song.phrases = { note: phrases };
  // ---- where each kick strikes: its step in the bar (0..15) round a ring; the ring's turn is fixed per kick motif, so a motif
  // keeps its constellation all song. A hit outside its motif (a variation) strikes on the inner ring, in the accent colour.
  const motifRot = m => hash(m * 5.3 + 1, seed) * Math.PI * 2;
  const kickAt = h => { const bi = barOf(h[0]), q = Math.round((h[0] - song.bars[bi]) / (song.per / 4)) & 15, m = Math.max(0, song.kickM.id[bi]), a = q / 16 * Math.PI * 2 + motifRot(m), r = h[2] ? .22 : .5;
    return [Math.cos(a) * r, Math.sin(a) * r * 1.1, h[2] ? 1 : 0] };
  const snareAng = h => { const bi = barOf(h[0]), q = Math.round((h[0] - song.bars[bi]) / (song.per / 4)) & 15, m = Math.max(0, song.snareM.id[bi]); return (q / 16) * Math.PI + motifRot(m + 7) };
  // ---- the plan: what owns the light in each passage (the ownership table the brief asks for)
  const plan = passages.map(p => ({ t0: +p.t0.toFixed(1), role: p.role, cast: p.cast,
    lead: p.sig & 1 ? 'kick ripples' : p.sig & 8 ? 'voice comet' : p.sig & 16 ? 'bass heave' : 'weather', ground: 'weather (pad + chords)', answer: [p.sig & 2 ? 'snare cracks' : '', p.sig & 4 ? 'hat glints' : '', p.sig & 8 && p.sig & 1 ? 'voice comet' : ''].filter(Boolean).join(', ') || '-' }));
  song.plan = plan;

  // ================================================================ the medium
  const H = new Float32Array(NC), Hp = new Float32Array(NC), Hn = new Float32Array(NC);
  const TR = new Float32Array(NC * 3), FX = new Float32Array(NC * 3), IMG = new Float32Array(NC * 3);
  const S = { t: 0, role: 'intro', sec: song.sections[0], secI: 0, A: [0, 0, 0], B: [0, 0, 0], L: [0, 0, 0], D: [0, 0, 0], W: [1, 1, 1], black: 0, sil: 0, build: 0, lead: 'weather', passage: passages[0] };
  const ptr = { k: 0, s: 0, h: 0, n: 0, d: 0 }, comet = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, k: 0, ph: null };
  let lastT = -1, rng = seed * 1e4;
  const rnd = () => { rng = (rng * 16807 + 11) % 2147483647; return (rng % 100000) / 100000 };
  const cx = u => (u + 1) / 2 * (GW - 1), cy = v => (v + 1) / 2 * (GH - 1);
  const firstAfter = (L, t) => { let lo = 0, hi = L.length; while (lo < hi) { const m = (lo + hi) >> 1; if (L[m][0] <= t) lo = m + 1; else hi = m } return lo };
  function reset(t) { H.fill(0); Hp.fill(0); TR.fill(0); FX.fill(0); ptr.k = firstAfter(song.kicks, t); ptr.s = firstAfter(song.snares, t); ptr.h = firstAfter(song.hats, t); ptr.n = firstAfter(song.notes, t);
    ptr.d = song.drops.findIndex(d => d > t); if (ptr.d < 0) ptr.d = song.drops.length; ptr.b = -1; comet.x = comet.tx = 0; comet.y = comet.ty = 0; comet.vx = comet.vy = 0; comet.k = 0 }
  // a strike: a smooth bump in the surface (amp > 0 lifts, < 0 sinks), radius in cells
  function strike(u, v, amp, rad) { const x0 = cx(u), y0 = cy(v), R = Math.ceil(rad * 2.5);
    for (let y = Math.max(1, Math.floor(y0 - R)); y <= Math.min(GH - 2, y0 + R); y++) for (let x = Math.max(1, Math.floor(x0 - R)); x <= Math.min(GW - 2, x0 + R); x++) {
      const d2 = ((x - x0) ** 2 + (y - y0) ** 2) / (rad * rad); if (d2 > 6) continue; const a = amp * Math.exp(-d2), i = y * GW + x; H[i] += a; Hp[i] += a * .5 } }
  function splat(B, u, v, c, k, rad) { const x0 = cx(u), y0 = cy(v), R = Math.ceil(rad * 2.5);
    for (let y = Math.max(0, Math.floor(y0 - R)); y <= Math.min(GH - 1, y0 + R); y++) for (let x = Math.max(0, Math.floor(x0 - R)); x <= Math.min(GW - 1, x0 + R); x++) {
      const d2 = ((x - x0) ** 2 + (y - y0) ** 2) / (rad * rad); if (d2 > 6) continue; const a = k * Math.exp(-d2), i = (y * GW + x) * 3; B[i] += c[0] * a; B[i + 1] += c[1] * a; B[i + 2] += c[2] * a } }
  // a crack: a jagged line through the room at angle ang, drawn into the flash layer and pushed into the surface
  function crack(ang, k, h0) { const dx = Math.cos(ang), dy = Math.sin(ang), nx = -dy, ny = dx, off = (hash(h0, 2.1) - .5) * .5, pts = [];
    for (let i = 0; i <= 8; i++) { const s = -1.25 + i * 2.5 / 8, j = i === 0 || i === 8 ? 0 : (hash(h0 + i, 4.7) - .5) * .28; pts.push([dx * s + nx * (off + j), dy * s + ny * (off + j)]) }
    for (let i = 0; i < 8; i++) { const [a, b] = pts[i], [c, d] = pts[i + 1], n = 14; for (let j = 0; j < n; j++) { const f = j / n, u = a + (c - a) * f, v = b + (d - b) * f; if (Math.abs(u) > 1.05 || Math.abs(v) > 1.05) continue;
      splat(FX, u, v, S.W, .55 * k, .9); splat(FX, u, v, S.B, .35 * k, 2.2); if (j % 4 === 0) strike(u, v, -.25 * k, 1.5) } } }
  function glint(k) { let best = -1, bg = -1; for (let c = 0; c < 6; c++) { const x = 1 + Math.floor(rnd() * (GW - 2)), y = 1 + Math.floor(rnd() * (GH - 2)), i = y * GW + x, g = Math.abs(H[i + 1] - H[i - 1]) + Math.abs(H[i + GW] - H[i - GW]) + H[i] * .3; if (g > bg) { bg = g; best = i } }
    const x = best % GW, y = (best / GW) | 0; splat(FX, x / (GW - 1) * 2 - 1, y / (GH - 1) * 2 - 1, S.W, .5 * k, .6) }
  const gain = { kick: 1, snare: 1, hat: 1, voice: 1, bass: 1 };
  function events(t0, t1, R) {
    // drops: the strike that floods the room
    while (ptr.d < song.drops.length && song.drops[ptr.d] <= t1) { if (song.drops[ptr.d] > t0) { strike(0, 0, 4, 7); for (let i = 0; i < NC; i++) { FX[i * 3] += S.W[0] * .9; FX[i * 3 + 1] += S.W[1] * .9; FX[i * 3 + 2] += S.W[2] * .9 } } ptr.d++ }
    if (S.build > 0) { const div = song.per / (S.build > .75 ? 4 : S.build > .5 ? 2 : 1), b0 = song.beats[0] || 0, n0 = Math.floor((t0 - b0) / div), n1 = Math.floor((t1 - b0) / div);
      if (n1 > n0) { const k = .5 + .9 * S.build; for (let j = 0; j < 28; j++) { const a = j / 28 * Math.PI * 2; strike(Math.cos(a) * .95, Math.sin(a) * .95, .4 * k, 1.6) } } }
    const K = song.kicks; while (ptr.k < K.length && K[ptr.k][0] <= t1) { const h = K[ptr.k++]; if (h[0] <= t0) continue; const k = Math.min(1, h[1]) * (soft ? 1 : Math.sqrt(lv(song.bass, h[0] + .03))); if (k < .15) continue;
      const [u, v, off] = kickAt(h), g = gain.kick; strike(u, v, (soft ? .9 : 2.6) * k * g, soft ? 5 : 2.4); splat(FX, u, v, off ? S.B : S.A, (off ? .9 : .7) * k * g, soft ? 4 : 2.2) }
    const Sn = song.snares; while (ptr.s < Sn.length && Sn[ptr.s][0] <= t1) { const h = Sn[ptr.s++]; if (h[0] <= t0 || h[1] < .2) continue; crack(snareAng(h), Math.min(1, h[1]) * gain.snare, h[0] * 13.1) }
    const Ht = song.hats; while (ptr.h < Ht.length && Ht[ptr.h][0] <= t1) { const h = Ht[ptr.h++]; if (h[0] <= t0 || h[1] < .15) continue; const n = 1 + Math.round(2 * h[1]); for (let j = 0; j < n; j++) glint(Math.min(1, h[1]) * gain.hat) }
    const Nt = song.notes; while (ptr.n < Nt.length && Nt[ptr.n][0] <= t1) { const n = Nt[ptr.n++]; if (n[0] <= t0) continue;
      const ph = phrases.find(p => p.hits[0].t <= n[0] + 1e-6 && n[0] <= p.hits[p.hits.length - 1].t + 1e-6), hit = ph && ph.hits.find(x => Math.abs(x.t - n[0]) < 1e-6);
      if (hit) { comet.ph = ph; comet.tx = ph.dir * (-.8 + 1.6 * hit.s); comet.ty = ph.lane * .4 + (.75 - 1.5 * hit.p) * .8; comet.k = hit.k; if (Math.hypot(comet.x - comet.tx, comet.y - comet.ty) > 1.2 && hit.s === 0) { comet.x = comet.tx; comet.y = comet.ty } }
      else { comet.k = Math.max(comet.k, .4) }
      strike(comet.x, comet.y, .35 * gain.voice, 1.6) } }
  // one step of the medium
  function sim(R, bassLv) { const c2 = R.c2 * (1 + .6 * S.build), damp = Math.exp(-STEP / R.tau), trd = Math.exp(-STEP / R.trail), fxd = Math.exp(-STEP / .14);
    for (let y = 1; y < GH - 1; y++) for (let x = 1; x < GW - 1; x++) { const i = y * GW + x; Hn[i] = (2 * H[i] - Hp[i] + c2 * (H[i - 1] + H[i + 1] + H[i - GW] + H[i + GW] - 4 * H[i])) * damp }
    Hp.set(H); H.set(Hn);
    for (let i = 0; i < NC * 3; i++) { TR[i] *= trd; FX[i] *= fxd }
    // the voice: a spring toward its note, singing its line into the trail
    const w = 16, ax = (comet.tx - comet.x) * w * w - 2 * w * comet.vx, ay = (comet.ty - comet.y) * w * w - 2 * w * comet.vy; comet.vx += ax * STEP; comet.vy += ay * STEP; comet.x += comet.vx * STEP; comet.y += comet.vy * STEP;
    comet.k *= Math.exp(-STEP / 1.2); const ck = .55 * comet.k * gain.voice; if (comet.k > .08) splat(TR, comet.x, comet.y, S.L, ck * .35, 1.3) }
  function compose(R, t) { const air = R.air * (1 - .6 * S.build) * gain.bass, heave = lv(song.bass, t), pad = lv(song.pad, t), fl = t * .05, wk = gain.kick * 1.1, cv = (.6 + 1.2 * comet.k) * gain.voice;
    const bw = S.bassLead ? 1 : 0, bmv = Math.min(1, Math.abs(lv(song.bass, t) - lv(song.bass, t - .06)) * 12), bk = Math.pow(heave, 1.5) * (S.build > 0 ? .3 : 1) * (.55 + .9 * bw) * gain.bass;
    for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) { const i = y * GW + x, o = i * 3, u = x / (GW - 1) * 2 - 1, v = y / (GH - 1) * 2 - 1;
      // weather: slow domain-warped flow, heavier and closer when the bass is up
      const sc = 1.6 - .5 * heave, wx = vnoise(u * sc + fl, v * sc - fl * .7) * 1.4, n = vnoise(u * sc * 1.7 + wx + fl * .6, v * sc * 1.7 - wx * .6);
      const r = Math.hypot(u, v), wea = (air * (.35 + .65 * pad) + .08 * heave * Math.max(0, 1 - r * .7)) * Math.max(0, 3.2 * n * n * n - .25);
      const bd = (vnoise(u * 3.1 + t * 1.3, v * 3.1 - t * 1.7) - .5) * (.15 + .5 * bmv), bz = Math.max(0, Math.min(1, (Math.hypot(u, v) * .82 + bd - (1.12 - .3 * heave)) / .3)), body = bk * bz * bz * 1.3;
      const h = H[i], crest = h > .12 ? Math.min(1.6, (h - .12) * 1.5) : 0, trough = h < 0 ? Math.min(1, -h * 1.5) : 0, edge = Math.abs(H[Math.min(NC - 1, i + 1)] - H[Math.max(0, i - 1)]) + Math.abs(H[Math.min(NC - 1, i + GW)] - H[Math.max(0, i - GW)]);
      const wc = crest * 1.1 * wk, we = edge > .35 ? Math.min(1, edge - .35) * .6 * wk : 0, dark = 1 - trough;
      for (let c = 0; c < 3; c++) { const x = (wea * (S.D[c] * (1 - n) + S.A[c] * n) * dark + S.A[c] * wc + S.B[c] * we + S.D[c] * .9 * body + TR[o + c] * cv + FX[o + c]) * (1 - S.black) * (1 - S.sil); IMG[o + c] = x * x / (x + .15) } } }   // soft black floor: faint light goes to true black, so the dark is dark

  function frame(t) {
    const secs = song.sections; let si = S.secI; if (secs[si].t0 > t || secs[si].t1 <= t) { si = secs.findIndex(s => t >= s.t0 && t < s.t1); if (si < 0) si = t < secs[0].t0 ? 0 : secs.length - 1 }
    S.secI = si; const s = secs[si]; S.sec = s;
    let pi = passages.findIndex(q => t >= q.t0 && t < q.t1); if (pi < 0) pi = t < passages[0].t0 ? 0 : passages.length - 1; S.passage = passages[pi];
    // colours: eased into the section's pair over two bars, the chord root nudging the hue
    const bi = barOf(t), root = song.barRoot[bi] ?? key, ch = ((root - key + 12) % 12) / 12 * .12, xf = Math.min(1, (t - s.t0) / (song.per * 2)), p = secs[si - 1] || s;
    S.build = 0; for (const [a, b] of song.builds) if (t >= a && t < b) S.build = (t - a) / (b - a);
    const hA = p.hA + (s.hA - p.hA) * xf + ch, hB = p.hB + (s.hB - p.hB) * xf, bl = S.build * .35;
    hsl(hA, 1, .5, S.A); hsl(hB, 1, .5, S.B); hsl(hA - accent * .55, 1, .58, S.L); hsl(hA + .06, 1, .3, S.D);
    for (const C of [S.B, S.L]) for (let c = 0; c < 3; c++) C[c] += (1 - C[c]) * bl;   // the build bleaches toward white
    S.black = 0; for (const d of song.drops) { const a = t - d; if (a >= -song.per * .5 && a < 0) S.black = 1 }
    S.sil = 0; for (const [a, b] of song.silences) if (t > a - .03 && t < b + .03) S.sil = Math.min(1, (t - a + .03) / .05, (b + .03 - t) / .03);
    let gap = 0; for (const [a, b] of song.gaps) if (t >= a && t < b) gap = 1;
    S.role = S.sil >= 1 ? 'silence' : gap ? 'gap' : S.build > 0 ? 'build' : s.role;
    const R = { ...(ROLE[S.build > 0 ? 'build' : s.role] || ROLE.groove) }; if (gap) { R.tau = .3; R.air *= .5 }
    // who leads: whoever is actually playing in the last 8 beats (drums with 3+ real kicks, else the melody, else the bass)
    let nk = 0, nn = 0; const wdw = song.per * 8; for (let j = Math.max(0, ptr.k - 40); j < song.kicks.length; j++) { const k = song.kicks[j]; if (k[0] > t) break; if (t - k[0] < wdw && k[1] * Math.sqrt(lv(song.bass, k[0] + .03)) > .3) nk++ }
    for (let j = Math.max(0, ptr.n - 60); j < song.notes.length; j++) { const n = song.notes[j]; if (n[0] > t) break; if (t - n[0] < wdw) nn++ }
    S.lead = soft ? (nn >= 3 ? 'voice' : 'weather') : nk >= 3 ? 'kick' : nn >= 3 ? 'voice' : lv(song.bass, t) > .3 ? 'bass' : 'weather';
    S.bassLead = S.lead === 'bass';
    const low = .45; gain.kick = S.lead === 'kick' ? 1 : low + .25; gain.voice = S.lead === 'voice' ? 1.2 : s.role === 'breakdown' || s.role === 'intro' ? .9 : low; gain.snare = S.lead === 'kick' ? .85 : low; gain.hat = .8; gain.bass = S.lead === 'bass' || S.lead === 'weather' ? 1.6 : 1;
    // advance the medium to t: fixed steps, so it looks the same at any frame rate; a seek starts it fresh
    if (lastT < 0 || t < lastT || t - lastT > .5) { reset(t); lastT = t }
    let tt = lastT; while (tt + STEP <= t) { events(tt, tt + STEP, R); sim(R); tt += STEP } lastT = tt;
    compose(R, t); S.t = t; return S }
  // one ceiling dot: the medium sampled where the dot is (u across, v along, both -1..1), linear RGB
  function pix(u, v, x, z, out) { const fx = Math.min(GW - 1.001, Math.max(0, (u + 1) / 2 * (GW - 1))), fy = Math.min(GH - 1.001, Math.max(0, (v + 1) / 2 * (GH - 1))), x0 = fx | 0, y0 = fy | 0, ax = fx - x0, ay = fy - y0;
    const i00 = (y0 * GW + x0) * 3, i10 = i00 + 3, i01 = i00 + GW * 3, i11 = i01 + 3, w00 = (1 - ax) * (1 - ay), w10 = ax * (1 - ay), w01 = (1 - ax) * ay, w11 = ax * ay;
    out.setRGB(IMG[i00] * w00 + IMG[i10] * w10 + IMG[i01] * w01 + IMG[i11] * w11, IMG[i00 + 1] * w00 + IMG[i10 + 1] * w10 + IMG[i01 + 1] * w01 + IMG[i11 + 1] * w11, IMG[i00 + 2] * w00 + IMG[i10 + 2] * w10 + IMG[i01 + 2] * w01 + IMG[i11 + 2] * w11) }
  function status() { return ((soft && ROLE_SOFT[S.role]) || ROLE_WORD[S.role] || '') + ' · ' + Math.round(song.bpm) + ' BPM' }
  return { frame, pix, status, S, song };
}

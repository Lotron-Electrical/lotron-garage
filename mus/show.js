// Music mode v3: the song is listened to whole before it plays, then performed like a lighting jockey would.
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
// peaks of an onset curve: above a local average (both sides: the whole song is known) and the highest within +-w frames
function peaks(o, F, k = 1.5, floor = .02, gap = .1) {
  const n = o.length, W = Math.round(F * .4), w = Math.max(1, Math.round(F * .03)), out = [], cs = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) cs[i + 1] = cs[i] + o[i];
  let mx = 0; for (let i = 0; i < n; i++) mx = Math.max(mx, o[i]); if (mx <= 0) return out;
  let last = -1e9;
  for (let i = 1; i < n - 1; i++) {
    const a = Math.max(0, i - W), b = Math.min(n, i + W + 1), m = (cs[b] - cs[a]) / (b - a);
    if (o[i] < m * k + floor * mx) continue;
    let ok = true; for (let j = Math.max(0, i - w); j <= Math.min(n - 1, i + w); j++) if (o[j] > o[i]) { ok = false; break }
    if (!ok || (i - last) / F < gap) continue;
    out.push([i / F, o[i] / mx]); last = i;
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
    const o = f * HOP; for (let i = 0; i < N; i++) { re[i] = x[o + i] * win[i]; im[i] = 0 } fft(re, im, S);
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
  const kicks = peaks(Float32Array.from(FL[0], (v, f) => v + .5 * FL[1][f]), F, 1.25, .03, .12);
  const hats = beat < .35 ? [] : peaks(FL[5], F, 1.3, .05, .06);
  const snares = beat < .35 ? [] : peaks(Float32Array.from(FL[4], (v, f) => v + .4 * FL[3][f]), F, 1.6, .08, .14);
  const midOn = Float32Array.from(FL[3], (v, f) => v + .5 * FL[2][f]);
  const notes = peaks(midOn, F, 1.3, .03, .08).map(([t, s]) => { const f = fi(t + .03); let pc = 0, mx = 0; for (let k = 0; k < 12; k++) { const v = chroma[f * 12 + k]; if (v > mx) { mx = v; pc = k } } return [t, s, pc, tonal[f]] }).filter(n => n[3] > .14);   // [time, strength, pitch class, tonal]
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
  return { dur, F, bpm, per, beats, bars, barRoot, sections, builds, gaps, drops: dropsT, kicks, snares, hats, notes, hat, bass, pad, energy, bright, mood, hookOf, hookShow, hookTpl, silences };
}

// ---------------------------------------------------------------- the show
const hsl = (h, s, l, o) => { h = ((h % 1) + 1) % 1; const a = s * Math.min(l, 1 - l), f = n => { const k = (n + h * 12) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)) };
  o[0] = f(0); o[1] = f(8); o[2] = f(4); return o };
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s) };
function seedOf(song) { let h = 2166136261; const s = [song.bpm, song.mood.key, song.sections.length, song.kicks.length, song.notes.length, Math.round(song.dur)].join(',');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return (h >>> 0) / 4294967296 }
const ROLE_WORD = { intro: 'Intro', build: 'Build-up', drop: 'Drop', groove: 'Groove', breakdown: 'Breakdown', outro: 'Outro', gap: 'Breath', silence: 'Silence' };
const ROLE_SOFT = { intro: 'Opening', groove: 'Swell', breakdown: 'Quiet', outro: 'Closing' };

export function makeShow(song) {
  const md = song.mood, seed = seedOf(song), key = md.key, soft = md.beat < .35;   // soft: a song without drums
  // the track's own palette: minor keys start in the cool half of the wheel, major in the warm half, the key picks where.
  // Each section has two colours: a main one and an accent ~150 degrees round. Every drop moves them one step further;
  // the breakdown and outro come back toward home, so the colour journey has the song's shape.
  const home = (md.minor ? .5 + (key / 12) * .32 : (.9 + (key / 12) * .3) % 1) + (seed - .5) * .06;
  const step = (md.minor ? .11 : .15) * (seed > .5 ? 1 : -1), accent = .38 + seed * .12;
  const speed = .6 + md.drive * .9;                                           // calm songs drift, driven songs race
  const hatDir = seed > .35 ? 1 : -1, padAng = seed * Math.PI;                // per-track layout variant
  song.sections.forEach(s => { const off = s.role === 'intro' || s.role === 'outro' ? 0 : s.role === 'breakdown' ? -step * .5 : step * (1 + s.esc) + (s.role === 'groove' ? step * .4 : 0);
    s.hA = home + off; s.hB = s.hA + accent; s.sat = s.hi ? .92 : .62 + .2 * (1 - md.dark) });
  const S = { t: 0, sec: song.sections[0], secI: 0, prog: 0, A: [0, 0, 0], Ad: [0, 0, 0], B: [0, 0, 0], L: [0, 0, 0], P: [0, 0, 0], W: [1, 1, 1],
    bass: 0, pad: 0, build: 0, gap: 0, flash: 0, black: 0, kicks: [], snares: [], hats: [], notes: [], hueChord: 0, role: 'intro', on: {}, mirror: false };
  // the bass line's movement, not its level: the level sits high for a whole drop, so a lit edge placed by level stands still.
  // Its distance above a two-bar running mean is what the ear hears as the line moving.
  const bassSlow = (() => { const a = song.bass, n = a.length, w = Math.max(1, Math.round(song.per * 8 * song.F)), o = new Float32Array(n); let acc = 0;
    for (let i = 0; i < n; i++) { acc += a[i]; if (i >= w) acc -= a[i - w]; o[i] = acc / Math.min(i + 1, w) } return o })();
  const evIdx = {};
  // the hits that are still glowing: [time, strength, index]
  const recent = (list, key, t, span) => { let i = evIdx[key] ?? 0; if (i > list.length || (i > 0 && list[i - 1][0] > t)) { let lo = 0, hi = list.length; while (lo < hi) { const m = (lo + hi) >> 1; if (list[m][0] <= t) lo = m + 1; else hi = m } i = lo }
    while (i < list.length && list[i][0] <= t) i++; evIdx[key] = i; const out = []; for (let j = i - 1; j >= 0 && t - list[j][0] < span; j--) out.push([list[j][0], list[j][1], j, list[j][2]]); return out };
  const lv = (a, t) => { const p = t * song.F, i = Math.floor(p), f = p - i; return i < 0 ? a[0] : i + 1 >= a.length ? a[a.length - 1] : a[i] * (1 - f) + a[i + 1] * f };
  const ramp = (x, a, b) => Math.min(1, Math.max(0, (x - a) / (b - a)));
  let barI = 0;
  // ================================================================ the spectacle tier (UNDERSTANDING.md 4.7)
  // Particles and fields live on a small grid computed once per frame; each ceiling dot reads it back bilinearly, so the cost does
  // not grow with the number of dots. Procedural looks (fractal, Chladni, aurora) are evaluated per dot. One rich look plays at a
  // time, with a one-beat crossfade from the last.
  const GW = 36, GH = 42, GN = GW * GH;
  const G = new Float32Array(GN * 3);                                         // particle canvas, linear RGB, decays every frame
  const G_ = G;                                                              // pix() names its green channel G
  const W0 = new Float32Array(GN), W1 = new Float32Array(GN), WN = new Float32Array(GN);                 // pond: wave height now and one step ago
  const gi = (i, j) => Math.min(GH - 1, Math.max(0, j)) * GW + Math.min(GW - 1, Math.max(0, i));
  const toG = (u, v) => [(u + 1) / 2 * GW - .5, (v + 1) / 2 * GH - .5];
  function samp(a, u, v, ch = 1, c = 0) { const [x, y] = toG(u, v), i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    return (a[gi(i, j) * ch + c] * (1 - fx) + a[gi(i + 1, j) * ch + c] * fx) * (1 - fy) + (a[gi(i, j + 1) * ch + c] * (1 - fx) + a[gi(i + 1, j + 1) * ch + c] * fx) * fy }
  function splat(u, v, col, k) { const [x, y] = toG(u, v), i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    if (i < -1 || j < -1 || i >= GW || j >= GH) return;
    for (const [di, dj, w] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) { const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= GW || jj >= GH) continue; const o = (jj * GW + ii) * 3; G[o] += col[0] * k * w; G[o + 1] += col[1] * k * w; G[o + 2] += col[2] * k * w } }
  let rs = (seed * 4294967296) >>> 0 || 1; const rnd = () => { rs ^= rs << 13; rs >>>= 0; rs ^= rs >>> 17; rs ^= rs << 5; rs >>>= 0; return rs / 4294967296 };

  // ---- which rich look each theme gets: the song's fingerprint shuffles the deck, a theme keeps its look when it returns
  const deck = (soft ? ['pond', 'chladni', 'aurora', 'julia'] : ['fire', 'julia', 'flock', 'chladni', 'pond']).slice();
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(hash(seed * 97, i) * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]] }
  const lookOf = (lab, ph) => deck[(lab * 2 + ph) % deck.length];   // a new look each 8-bar phrase, like a VJ cutting on the phrase (one look held 30 s read as stuck)
  // how strongly the rich tier plays in each role (drums / no drums)
  const RICH = soft ? { intro: .25, groove: .85, breakdown: .45, outro: 0, drop: .85 } : { intro: 0, groove: .5, breakdown: 0, outro: 0, drop: 1 };
  const P = [];                                                                // live particles: [u, v, vu, vv, life, decay, r, g, b, drag, fall]
  const boids = Array.from({ length: 90 }, (_, i) => [hash(i, 1.7) * 1.6 - .8, hash(i, 2.9) * 1.6 - .8, hash(i, 4.1) - .5, hash(i, 5.3) - .5]);
  const motes = Array.from({ length: 110 }, (_, i) => [hash(i, 8.8) * Math.PI * 2, .25 + .75 * Math.sqrt(hash(i, 9.9)), hash(i, 6.6) * 6]);
  const X = { look: null, lookP: null, xf: 1, rich: 0, julA: 0, julT: 0, chN: [2, 3], chP: [2, 3], chX: 1, pred: null, kickEnv: 0, lastT: -1, ev: {},
    fifth: [0, 0], wasGap: 0, dropSeen: new Set(), lat: 0 };
  const since = (list, key, t0, t1, fn) => { let i = X.ev[key] ?? 0; if (i > list.length || (i > 0 && list[i - 1][0] > t0)) { i = 0 } while (i < list.length && list[i][0] <= t0) i++;
    while (i < list.length && list[i][0] <= t1) { fn(list[i], i); i++ } X.ev[key] = i };
  function resetSims() { G.fill(0); W0.fill(0); W1.fill(0); P.length = 0; X.ev = {}; X.dropSeen.clear() }
  function shell(u, v, col, n, sp) { for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2 + rnd() * .3, s = sp * (.55 + .45 * rnd());
      P.push([u, v, Math.cos(a) * s, Math.sin(a) * s, 1, 1.1 + rnd() * .5, col[0], col[1], col[2], 2.2, .25]) } }
  const hueOfRoot = r => hsl(home + ((r - key + 12) % 12) / 12 * .14, .8, .55, [0, 0, 0]);

  function spectacle(t, s, si) {
    let dt = t - X.lastT; X.lastT = t; if (dt < 0 || dt > .3) { resetSims(); dt = 1 / 60 }
    const secs = song.sections, rich0 = s.role === 'outro' ? 0 : (RICH[s.role] ?? 0) * (s.hi && !soft ? 1 + .15 * Math.min(2, s.esc) : 1);
    const inS = t - s.t0, rampIn = Math.min(1, inS / (song.per * 4));
    X.rich += ((rich0 * rampIn) - X.rich) * Math.min(1, dt * 3);
    const look = lookOf(s.label, Math.floor(inS / (song.per * 32))); if (look !== X.look) { X.lookP = X.look; X.look = look; X.xf = 0 } X.xf = Math.min(1, X.xf + dt / song.per);
    X.kickEnv *= Math.exp(-dt * 7);
    const decay = Math.exp(-dt * (X.look === 'flock' ? 7 : 4.5)); for (let i = 0; i < G.length; i++) G[i] *= decay;
    const E = lv(song.energy, t), act = l => X.look === l || (X.lookP === l && X.xf < 1);
    // events since the last frame
    const t0 = t - dt;
    since(song.kicks, 'k', t0, t, k => { X.kickEnv = Math.max(X.kickEnv, k[1]);
      if (act('pond') && soft) { const [x, y] = toG(0, 0); drop(x, y, k[1] * .8, 2.2) } });
    // drops keep the sky busy on the beat grid, drums or not (Dream Dog 2:21: the drums drop out under the bass, and the sky went dark)
    if (act('fire') && s.role === 'drop') { const bt = Math.floor((t - song.beats[0]) / (song.per * 2)); if (bt !== X.fireB) { if (X.fireB != null) { X.shells = (X.shells || []); X.shells.push([rnd() * 1.4 - .7, -1, .3 + rnd() * .45, t, rnd() > .5 ? S.A : S.B]) } X.fireB = bt } }
    since(song.snares, 's', t0, t, n => { if (act('flock')) X.pred = [hash(n[0], 3.3) * 1.4 - .7, hash(n[0], 4.4) * 1.4 - .7, n[0]];
      if (act('fire') && n[1] > .45 && (s.hi || s.role === 'drop')) { const c = rnd() > .5 ? S.A : S.B; X.shells = (X.shells || []); X.shells.push([rnd() * 1.4 - .7, -1, .25 + rnd() * .5, n[0], c]) } });
    since(song.notes, 'n', t0, t, n => { if (act('pond') && n[1] > .35 && n[0] - (X.pondT ?? -9) > song.per / 4) { X.pondT = n[0]; const pu = -.85 + ((n[2] - key + 12) % 12) / 11 * 1.7, pv = (hash(n[0], 7.7) - .5) * 1.4, [x, y] = toG(pu, pv); drop(x, y, .45 + .55 * n[1], 1.4) } });
    // the drop: every drop is a volley, and the build's lattice snaps into it (4.7 #1, #10)
    for (const d of song.drops) if (t >= d && t - d < .5 && !X.dropSeen.has(d)) { X.dropSeen.add(d);
      const n = 5 + 2 * Math.min(3, s.esc || 0); for (let k = 0; k < n; k++) shell((hash(d, k) - .5) * 1.5, (hash(k, d) - .5) * 1.5, k % 3 === 2 ? S.W : k % 2 ? S.B : S.A, 22 + Math.round(E * 18), .9 + .5 * hash(d * k, 1));
      if (X.lat > 0) { const sp = X.latSp; for (let a = -1 + sp / 2; a < 1; a += sp) for (let b = -1 + sp / 2; b < 1; b += sp) P.push([a, b, a * 1.6, b * 1.6, 1, 1.4, S.W[0], S.W[1], S.W[2], 1.5, 0]) } }
    // shells rise, then burst
    if (X.shells) X.shells = X.shells.filter(sh => { const a = t - sh[3]; if (a < 0) return true; const v = sh[1] + a * 2.4, top = sh[2];
      if (v < top) { splat(sh[0], v, S.W, .5); return true } shell(sh[0], top, sh[4], 18 + Math.round(E * 22), .75); return false });
    // particles
    for (let i = P.length - 1; i >= 0; i--) { const p = P[i], dr = Math.exp(-dt * p[9]); p[2] *= dr; p[3] = p[3] * dr + p[10] * dt; p[0] += p[2] * dt; p[1] += p[3] * dt; p[4] -= dt * p[5];
      if (p[4] <= 0 || Math.abs(p[0]) > 1.3 || Math.abs(p[1]) > 1.3) { P[i] = P[P.length - 1]; P.pop(); continue } const f = p[4] * p[4] * 1.4;
      splat(p[0], p[1], [p[6] * .6 + .4, p[7] * .6 + .4, p[8] * .6 + .4], f) }
    if (P.length > 900) P.splice(0, P.length - 900);
    // murmuration, pulled by the chord root's place on the circle of fifths (4.7 #5, #6)
    if (act('flock')) { const root = song.barRoot[barI] ?? key, ang = ((root * 7) % 12) / 12 * Math.PI * 2, gx = Math.cos(ang) * .5, gy = Math.sin(ang) * .55;
      X.fifth[0] += (gx - X.fifth[0]) * Math.min(1, dt * 1.5); X.fifth[1] += (gy - X.fifth[1]) * Math.min(1, dt * 1.5);
      const sp = .35 + .55 * E, coh = .5 + 1.5 * S.bass, h = Math.min(dt, 1 / 30), pr = X.pred && t - X.pred[2] < .45 ? X.pred : null;
      for (const b of boids) { let ax = 0, ay = 0, cx = 0, cy = 0, sx = 0, sy = 0, n = 0;
        for (const o of boids) { if (o === b) continue; const dx = o[0] - b[0], dy = o[1] - b[1], d2 = dx * dx + dy * dy; if (d2 > .07) continue; n++; ax += o[2]; ay += o[3]; cx += dx; cy += dy; if (d2 < .006) { sx -= dx / (d2 + 1e-4); sy -= dy / (d2 + 1e-4) } }
        let fx = (X.fifth[0] - b[0]) * .9, fy = (X.fifth[1] - b[1]) * .9; if (n) { fx += (ax / n - b[2]) * 1.6 + cx / n * coh * 2 + sx * .012; fy += (ay / n - b[3]) * 1.6 + cy / n * coh * 2 + sy * .012 }
        if (pr) { const dx = b[0] - pr[0], dy = b[1] - pr[1], d2 = dx * dx + dy * dy; if (d2 < .25) { fx += dx / (d2 + .01) * 1.2; fy += dy / (d2 + .01) * 1.2 } }
        fx -= Math.max(0, Math.abs(b[0]) - .85) * Math.sign(b[0]) * 8; fy -= Math.max(0, Math.abs(b[1]) - .85) * Math.sign(b[1]) * 8;
        b[2] += fx * h; b[3] += fy * h; const m = Math.hypot(b[2], b[3]) + 1e-6, tgt = sp * (pr ? 1.8 : 1); b[2] *= tgt / m; b[3] *= tgt / m }
      const k = (X.look === 'flock' ? Math.min(1, X.xf) : 1 - X.xf) * X.rich * 1.1;
      for (const b of boids) { b[0] += b[2] * h; b[1] += b[3] * h; splat(b[0], b[1], b[2] > 0 ? S.A : S.B, k) } }
    // pond: the wave equation, substepped (4.7 #4)
    if (act('pond')) { const n = Math.max(1, Math.round(dt * 60)); for (let s2 = 0; s2 < n; s2++) { for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) { const c = j * GW + i;
        const lap = W1[gi(i - 1, j)] + W1[gi(i + 1, j)] + W1[gi(i, j - 1)] + W1[gi(i, j + 1)] - 4 * W1[c]; WN[c] = W1[c] + (W1[c] - W0[c]) * .955 + .22 * lap - .012 * W1[c] }   // damp the motion, not the height: rings fade clean instead of leaving static
        W0.set(W1); W1.set(WN) } }   // each step reads only the old field (updating in place blew up: Gymnopedie 0:32, NaN by 0:35)
    // living pattern: Gray-Scott reaction-diffusion; brighter sound feeds it toward stripes, darker toward spots (4.7 #8)
    // fractal: its constant walks a circle set by the chord root, eased (4.7 #2)
    { const root = song.barRoot[barI] ?? key, tgt = ((root - key + 12) % 12) / 12 * Math.PI * 2 + seed * 6.283; let d = tgt - X.julA; d -= Math.round(d / 6.283) * 6.283; X.julA += d * Math.min(1, dt * 1.2); X.julT += dt * (.08 + .25 * E) }
    // Chladni: the plate's modes from the chord root and the newest melody note; morph over a beat on change (4.7 #3)
    { const root = song.barRoot[barI] ?? key, ln = S.notes[0], n = 1 + ((root - key + 12) % 12) % 5 + 1, m0 = 2 + (ln ? ((ln[3] - key + 12) % 12) % 4 : 0), m = m0 === n ? m0 + 1 : m0;
      if (n !== X.chN[0] || m !== X.chN[1]) { X.chP = X.chN.slice(); X.chN = [n, m]; X.chX = 0 } X.chX = Math.min(1, X.chX + dt / song.per) }
    // dust breath: motes fall to the middle through a breath, burst out when the bass comes back (4.7 #12)
    if (S.gap > 0) { const k = S.gap; for (const m of motes) { const r = m[1] * (1 - .8 * k), a = m[0] + t * .25; splat(Math.cos(a) * r, Math.sin(a) * r * 1.1, S.A, (.35 + .35 * Math.sin(t * 4 + m[2])) * k * .6) } }
    if (X.wasGap > .5 && S.gap < .5 && !soft) shell(0, 0, S.W, 40, 1.3); X.wasGap = S.gap;
    // build: the lattice tightens and shivers at the hat rate (4.7 #10)
    X.lat = S.build; X.latSp = .5 - .32 * S.build;
  }
  function drop(x, y, a, r) { const i0 = Math.round(x), j0 = Math.round(y), R = Math.ceil(r * 1.6); for (let j = j0 - R; j <= j0 + R; j++) for (let i = i0 - R; i <= i0 + R; i++) { if (i < 0 || j < 0 || i >= GW || j >= GH) continue;
      const d2 = (i - x) ** 2 + (j - y) ** 2; W1[j * GW + i] += a * Math.exp(-d2 / (r * r)) } }

  // the rich look at one dot. Kaleidoscope folds the coordinates first when a theme comes round again (4.7 #9)
  function richAt(look, u, v, out) {
    const s = S.sec, t = S.t; let R = 0, Gc = 0, B = 0; const add = (c, k) => { R += c[0] * k; Gc += c[1] * k; B += c[2] * k };
    if (s.hi && s.esc >= 1 && look !== 'flock' && look !== 'fire') { const n = 6 + 2 * (s.label % 2), seg = Math.PI * 2 / n; let a = Math.atan2(v, u) + t / (song.per * 16) * Math.PI * 2, r = Math.hypot(u, v);
      a = ((a % seg) + seg) % seg; if (a > seg / 2) a = seg - a; u = Math.cos(a) * r; v = Math.sin(a) * r }
    if (look === 'julia') { const zm = 1.35 - .25 * S.bass, ca = Math.cos(X.julT * .3), sa = Math.sin(X.julT * .3); let x = (u * ca - v * sa) * zm, y = (u * sa + v * ca) * zm * 1.15;
      const cr = .7885 * Math.cos(X.julA + X.julT * .2), ci = .7885 * Math.sin(X.julA + X.julT * .2); let n = 0;
      for (; n < 18; n++) { const xx = x * x - y * y + cr; y = 2 * x * y + ci; x = xx; if (x * x + y * y > 16) break }
      if (n < 18) { const sm = n + 1 - Math.log2(Math.max(1e-6, Math.log(x * x + y * y) / 2.77)), band = .5 + .5 * Math.cos(sm * .9 - t * 2.2 * speed), edge = Math.pow(sm / 18, 1.3);
        add(S.A, edge * (1 - band) * 1.2); add(S.B, edge * band * 1.2); add(S.W, Math.pow(edge, 3) * X.kickEnv * .9) } }
    else if (look === 'chladni') { const f = (nm, x, y) => Math.cos(nm[0] * Math.PI * x) * Math.cos(nm[1] * Math.PI * y) - Math.cos(nm[1] * Math.PI * x) * Math.cos(nm[0] * Math.PI * y);
      const x = (u + 1) / 2 + .004 * Math.sin(t * 40) * X.kickEnv, y = (v + 1) / 2, e = X.chX * X.chX * (3 - 2 * X.chX), val = f(X.chP, x, y) * (1 - e) + f(X.chN, x, y) * e, w = .09 * (1 + .7 * X.kickEnv);
      const k = Math.exp(-Math.pow(val / w, 2)); add(S.A, k * 1.1); add(S.B, k * k * .6 * (1 + X.kickEnv)) }
    else if (look === 'aurora') { for (let i = 0; i < 3; i++) { const cu = .55 * Math.sin(v * 2.1 + t * .23 * speed + i * 2.1) + .22 * Math.sin(v * 4.7 - t * .41 + i * 1.3) + (i - 1) * .45, d = u - cu;
        const k = Math.exp(-d * d / .012) * (.55 + .45 * Math.sin(u * 23 + t * 1.6 + i)) * (.6 + .4 * Math.sin(v * 3 + t * .5 + i)) * (.35 + .65 * S.pad); add(i === 1 ? S.B : S.P, k * .9) } }
    else if (look === 'pond') { const gx = samp(W1, u + .06, v) - samp(W1, u - .06, v), gy = samp(W1, u, v + .06) - samp(W1, u, v - .06), h = samp(W1, u, v), g = Math.min(1.2, Math.hypot(gx, gy) * 2.6);
      add(S.A, Math.min(1, Math.max(0, h) * 1.4) * .8); add(S.B, Math.min(1, Math.max(0, -h) * 1.4) * .45); add(S.L, g * g * .35) }   // crest in the theme colour, trough in its partner, only the steepest edge goes pale
    out[0] = R; out[1] = Gc; out[2] = B; return out;
  }
  const _r = [0, 0, 0];
  // the outro's story ribbon: the whole song's energy as one ribbon down the room, coloured with each section's colour (4.7 #13)
  function ribbon(u, v, add) { const s = S.sec; if (s.role !== 'outro' || S.secI !== song.sections.length - 1 && song.sections[S.secI + 1].role !== 'outro') return;
    const first = song.sections.findIndex(q => q.role === 'outro' && song.sections.slice(song.sections.indexOf(q)).every(r => r.role === 'outro')); if (first < 0) return;
    const o0 = song.sections[first].t0, op = Math.min(1, (S.t - o0) / Math.max(1, song.dur - o0)), reveal = Math.min(1, op * 1.6), fade = 1 - Math.max(0, (op - .8) / .2);
    const pos = (v + 1) / 2; if (pos > reveal) return; const tau = pos * song.dur, e = lv(song.energy, tau), w = .05 + .55 * e, d = Math.abs(u) - w, edge = Math.exp(-d * d / .004);
    const sec = song.sections.find(q => tau >= q.t0 && tau < q.t1) || s, c = hsl(sec.hA, sec.sat, .5, [0, 0, 0]); let k = edge * .55 + (d < 0 ? .06 : 0);
    for (const dt of song.drops) { const dv = pos - dt / song.dur; k += Math.exp(-(dv * dv) / .0004 - u * u / .02) * 1.4 }
    const ph = pos - reveal; k += Math.exp(-ph * ph / .0006) * .8; add(c, k * fade) }
  // the hook's constellation: its notes as stars placed by when in the bar and what pitch, drawn in playing order (4.7 #11)
  function constellation(u, v, add) { const bi = barI, show = song.hookShow?.[bi]; if (!show) return; const tpl = song.hookTpl[song.hookOf[bi]], b0 = song.bars[bi], q = (S.t - b0) / (song.per / 4);
    const pt = n => [-.85 + ((n[1] - key + 12) % 12) / 11 * 1.7, -.8 + n[0] / 15 * 1.6], g = .45 + .25 * show; let k = 0;
    for (let i = 0; i < tpl.length; i++) { const a = q - tpl[i][0]; if (a < 0) break; const [x, y] = pt(tpl[i]), d2 = (u - x) ** 2 + (v - y) ** 2; k += Math.exp(-d2 / .004) * (.7 + .6 * Math.exp(-a * .8));
      if (i > 0) { const [x0, y0] = pt(tpl[i - 1]), dx = x - x0, dy = y - y0, L2 = dx * dx + dy * dy + 1e-6, f = Math.min(1, a * 1.5), tt = Math.max(0, Math.min(f, ((u - x0) * dx + (v - y0) * dy) / L2)), ex = x0 + dx * tt - u, ey = y0 + dy * tt - v;
        k += Math.exp(-(ex * ex + ey * ey) / .0012) * .35 } }
    add(S.L, k * g) }
  function frame(t) {
    S.t = t; const secs = song.sections; let si = S.secI; if (secs[si].t0 > t || secs[si].t1 <= t) { si = secs.findIndex(s => t >= s.t0 && t < s.t1); if (si < 0) si = t < secs[0].t0 ? 0 : secs.length - 1 }
    S.secI = si; const s = secs[si]; S.sec = s; S.prog = Math.min(1, Math.max(0, (t - s.t0) / Math.max(1e-3, s.t1 - s.t0)));
    S.bass = lv(song.bass, t); S.bassMv = Math.max(-.3, Math.min(.5, S.bass - lv(bassSlow, t + song.per * 4))); S.pad = lv(song.pad, t);
    const bars = song.bars; if (barI >= bars.length || bars[barI] > t) barI = 0; while (barI + 1 < bars.length && bars[barI + 1] <= t) barI++;
    const root = song.barRoot[barI] ?? key, chordH = ((root - key + 12) % 12) / 12 * .14; S.hueChord += (chordH - S.hueChord) * .08;   // the chord loop shows as a colour loop
    const xf = Math.min(1, (t - s.t0) / (song.per * 2)), p = secs[si - 1] || s;
    const hA = p.hA + (s.hA - p.hA) * xf, hB = p.hB + (s.hB - p.hB) * xf, sat = p.sat + (s.sat - p.sat) * xf;
    hsl(hA, sat, .5, S.A); hsl(hA, sat, .3, S.Ad); hsl(hB, Math.min(1, sat + .05), .55, S.B); hsl(hA - accent * .55, .55, .74, S.L); hsl(hA + S.hueChord, sat * .9, .52, S.P);
    // the story's big moments
    S.build = 0; for (const [a, b] of song.builds) if (t >= a && t < b) S.build = (t - a) / (b - a);
    S.black = 0; S.flash = 0; S.dropA = -1;
    for (const d of song.drops) { const a = t - d; if (a >= -song.per * .5 && a < 0) S.black = 1; if (a >= 0 && a < 3) { S.flash = Math.exp(-a * 3.2); S.dropA = a } }
    let g = 0; for (const [a, b] of song.gaps) if (t >= a && t < b) g = Math.min(1, (t - a) / .12, (b - t) / .08); S.gap = g;
    S.role = g > .5 ? 'gap' : S.build > 0 ? 'build' : s.role;
    // which layers are on: during a build they come online one by one; in the outro they leave in reverse
    const O = S.on, b = S.build, last = si === secs.length - 1 || s.role === 'outro', op = last && s.role === 'outro' ? S.prog : 0;
    O.pad = 1 - ramp(op, .8, 1); O.bass = 1 - ramp(op, .6, .85); O.lead = (b ? ramp(b, .55, .75) : 1) * (1 - ramp(op, .45, .7));
    O.kick = (b ? Math.max(.35, ramp(b, 0, .2)) : 1) * (1 - ramp(op, .3, .55)); O.snare = 1 - ramp(op, .15, .4); O.hat = (b ? ramp(b, .3, .5) : 1) * (1 - ramp(op, 0, .25));
    S.mirror = s.hi && s.esc >= 1;                                                     // the second time round has one more layer: symmetry
    S.kicks = recent(song.kicks, 'k', t, soft ? 3 : .9).map(k => (k[4] = Math.sqrt(lv(song.bass, k[0] + .03)), k));   // a "kick" with no bass under it is a tick, not a kick
    S.snares = recent(song.snares, 's', t, .9); S.hats = recent(song.hats, 'h', t, .9); S.notes = recent(song.notes, 'n', t, soft ? 4.5 : 2.4);
    // silence is a tool, not a rule: a short stop inside a loud passage cuts to black (the stop as punctuation, Lloyd 12:33 'a great
    // time for all lights off'); a silence in a quiet passage or a long one lets the light die like a reverb tail instead
    S.sil = 0; S.silCut = false; for (const [a, b] of song.silences) if (t > a - .03 && t < b + .03) { const cut = s.hi && b - a < 2.5; S.silCut = cut;
      S.sil = cut ? Math.min(1, (t - a + .03) / .05, (b + .03 - t) / .03) : Math.min(.85, (t - a) / 1.2) * Math.min(1, (b + .03 - t) / .03) }
    if (S.sil >= 1) S.role = 'silence';
    spectacle(t, s, si);
    return S;
  }
  // one ceiling dot. u across, v along the room, both -1..1; writes linear RGB into out. Dark unless a layer plays here.
  function pix(u, v, x, z, out) {
    const t = S.t, s = S.sec, O = S.on, au = Math.abs(u), sq = Math.max(au, Math.abs(v));
    let R = 0, G = 0, Bl = 0; const add = (c, k) => { R += c[0] * k; G += c[1] * k; Bl += c[2] * k };
    // pads: thin slow diagonal lines, leading only where the pads lead; their colour follows the chords
    if (S.pad > .02 && O.pad > 0) { const q = (u * Math.cos(padAng) + v * Math.sin(padAng)) * 3.2 - t * .07 * speed, d = q - Math.round(q),
        k = Math.exp(-d * d / .0049) * (.55 + .45 * Math.sin(t * .45 + (u - v) * 2.1)) * Math.pow(S.pad, 1.4) * (s.hi ? .12 : .38) * O.pad; if (k > .002) add(S.P, k) }
    // bass: the room fills from the front as the bass swells: a lit edge that advances, a dim body behind it
    if (S.bass > .03 && O.bass > 0) { const D = -.98 + S.bass * .18 + Math.max(0, S.bassMv) * 1.4, e = 1 / (1 + Math.exp((v - D) / .04)), ed = Math.exp(-Math.pow((v - D) / .04, 2)); const k = Math.pow(S.bass, 1.6) * (e * .035 + ed * (.3 + 1.2 * Math.max(0, S.bassMv))) * (s.hi ? 1 : .45) * O.bass; if (k > .002) add(S.Ad, k) }
    // kick: a frame of light round the outline, each kick one ring further in
    if (soft) for (const [kt, ks, , , kb] of S.kicks) { const a = t - kt, r = Math.sqrt(u * u + v * v), d = r - (.08 + a * .32), k = Math.exp(-d * d / .03) * Math.exp(-a * 1.1) * Math.min(1, a * 8) * ks * (.4 + .6 * kb) * .55 * O.kick;   // a low note blooms out from the middle
      if (k > .003) add(S.Ad, k) }
    else for (const [kt, ks, j, , kb] of S.kicks) { const a = t - kt, L = .97 - (j % 4) * .19 - a * .25, w = .035 + .03 * a, d = sq - L, k = Math.exp(-d * d / (w * w)) * Math.exp(-a * 4.5) * ks * kb * 1.6 * O.kick;
      if (k > .003) { add(S.A, k); if (s.hi) add(S.W, k * k * .35) } }
    // snare / clap: a bar across the room that slides toward the back
    for (const [nt, ns, j] of S.snares) { const a = t - nt, p0 = .05 + a * 1.3, f = Math.exp(-a * 4) * ns * 1.3 * O.snare;
      for (const sg of S.mirror ? [1, -1] : [1]) { const d = v * sg - p0, k = Math.exp(-d * d / .0028) * f; if (k > .003) add(S.B, k) } }
    // hats: single ticks chasing along lanes, a lane per hit
    if (O.hat > 0) for (const [ht, hs, j] of S.hats) { const a = t - ht, lane = Math.floor(hash(j, 7.1) * 14), lu = -1 + (lane + .5) / 7;
      for (const sg of S.mirror ? [1, -1] : [1]) { if (Math.abs(u - lu * sg) > .07) continue; const head = -1 + hash(j, 3.3) * .8 + a * 1.9 * speed * (1 + S.build * 1.5), dv = (v * hatDir - head);
        const k = (dv > 0 ? Math.exp(-dv * dv / .0016) : Math.exp(dv / .09)) * Math.exp(-a * 3) * hs * 1.2 * O.hat; if (k > .003) { add(S.W, k * .6); add(S.B, k * .4) } } }
    // lead: each note a short column placed by its pitch, drifting back as it fades: the melody draws its contour,
    // and a hook that returns draws the same shape again
    if (Math.abs(v) < .75 && O.lead > 0) for (const [nt, ns, j, pc] of S.notes) { const a = t - nt, pu = -.85 + ((pc - key + 12) % 12) / 11 * 1.7, vc = -.2 + a * (soft ? .12 : .3), f = Math.exp(-a * (soft ? .6 : 1.4)) * Math.min(1, a * (soft ? 6 : 40)) * (.5 + .5 * ns) * 2 * O.lead;
      for (const sg of S.mirror ? [1, -1] : [1]) { const du = u - pu * sg; if (Math.abs(du) > .14) continue; const dv = Math.max(0, Math.abs(v - vc) - .13), k = Math.exp(-du * du / .0035 - dv * dv / .002) * f; if (k > .003) add(S.L, k) } }
    // build: outline frames converge on the centre, faster and whiter as the drop nears
    if (S.build > 0) { const rate = .5 + 3.5 * S.build * S.build, ph = 1 - ((t * rate) % 1), d = sq - ph, k = Math.exp(-d * d / .0025) * (.25 + .75 * S.build); add(S.A, k * (1 - S.build * .6)); add(S.W, k * S.build * .8) }
    // the spectacle tier: simple layers step back while a rich look plays
    const sk = 1 - .45 * X.rich; R *= sk; G *= sk; Bl *= sk;
    if (X.rich > .01) { if (X.look !== 'fire' && X.look !== 'flock') { richAt(X.look, u, v, _r); const k = X.rich * X.xf; R += _r[0] * k; G += _r[1] * k; Bl += _r[2] * k }
      if (X.xf < 1 && X.lookP && X.lookP !== 'fire' && X.lookP !== 'flock') { richAt(X.lookP, u, v, _r); const k = X.rich * (1 - X.xf); R += _r[0] * k; G += _r[1] * k; Bl += _r[2] * k } }
    if (X.lat > 0) { const sp = X.latSp, sh = .012 * Math.sin(t * 31) * X.lat, du = ((u + 1 + sh) / sp) % 1 - .5, dv = ((v + 1 - sh) / sp) % 1 - .5, w = .05 + .04 * (1 - X.lat);
      const k = (Math.exp(-du * du / (w * w)) + Math.exp(-dv * dv / (w * w))) * (.12 + .5 * X.lat * X.lat); add(S.A, k * (1 - X.lat * .5)); add(S.W, k * X.lat * .5) }   // the tension lattice
    let o = 1 - S.black;
    if (S.gap > 0) o *= 1 - S.gap * .93;                                              // a breath: the room empties to the dust (in the canvas)
    R *= o; G *= o; Bl *= o; const ob = 1 - S.black;
    R += samp(G_, u, v, 3, 0) * ob; G += samp(G_, u, v, 3, 1) * ob; Bl += samp(G_, u, v, 3, 2) * ob;
    ribbon(u, v, add); constellation(u, v, add);
    let fw = 0; if (S.dropA >= 0) { fw = S.flash * 1.6; const d = sq - S.dropA * 2.2, k = Math.exp(-d * d / .006) * Math.exp(-S.dropA * 1.5); R += (S.A[0] + 1) * k; G += (S.A[1] + 1) * k; Bl += (S.A[2] + 1) * k }   // the drop: one white reveal, a ring opening out
    const q = 1 - (S.sil || 0); out.setRGB((R + fw) * q, (G + fw) * q, (Bl + fw) * q);
  }
  function status() { return ((soft && ROLE_SOFT[S.role]) || ROLE_WORD[S.role] || '') + ' · ' + Math.round(song.bpm) + ' BPM' }
  return { frame, pix, status, S, song };
}

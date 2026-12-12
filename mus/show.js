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
  return { dur, F, bpm, per, beats, bars, barRoot, sections, builds, gaps, drops: dropsT, kicks, snares, hats, notes, hat, bass, pad, energy, bright, mood };
}

// ---------------------------------------------------------------- the show
const hsl = (h, s, l, o) => { h = ((h % 1) + 1) % 1; const a = s * Math.min(l, 1 - l), f = n => { const k = (n + h * 12) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)) };
  o[0] = f(0); o[1] = f(8); o[2] = f(4); return o };
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s) };
function seedOf(song) { let h = 2166136261; const s = [song.bpm, song.mood.key, song.sections.length, song.kicks.length, song.notes.length, Math.round(song.dur)].join(',');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return (h >>> 0) / 4294967296 }
const ROLE_WORD = { intro: 'Intro', build: 'Build-up', drop: 'Drop', groove: 'Groove', breakdown: 'Breakdown', outro: 'Outro', gap: 'Breath' };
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
    let o = 1 - S.black;
    if (S.gap > 0) { o *= 1 - S.gap * .93; const c = Math.exp(-(u * u + v * v) / .012) * (.7 + .3 * Math.sin(t * 5)); add(S.A, c * S.gap * 1.4 / Math.max(.07, o)) }   // a breath: held in one point
    let fw = 0; if (S.dropA >= 0) { fw = S.flash * 1.6; const d = sq - S.dropA * 2.2, k = Math.exp(-d * d / .006) * Math.exp(-S.dropA * 1.5); R += (S.A[0] + 1) * k; G += (S.A[1] + 1) * k; Bl += (S.A[2] + 1) * k }   // the drop: one white reveal, a ring opening out
    out.setRGB(R * o + fw, G * o + fw, Bl * o + fw);
  }
  function status() { return ((soft && ROLE_SOFT[S.role]) || ROLE_WORD[S.role] || '') + ' · ' + Math.round(song.bpm) + ' BPM' }
  return { frame, pix, status, S, song };
}

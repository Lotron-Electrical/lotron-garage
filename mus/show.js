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

import { BY, PATHS, RESOLVE, drawPhrase } from './fx.js';
import { FIELDS, KITS, kitOf, h2 } from './shade.js';
import { LO as M_LO, NL as M_NL, leadSal, findMotif } from './motif.js?v=41';
import { planMotif, motifFrame, motifPix, motifDuck } from './motiffx.js';
const ln = (d, w) => Math.exp(-d * d / (w * w)), TAU = 6.2832;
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

import {meter} from './tempo.js';
const frameCount = n => Math.max(1, Math.floor((n - N) / HOP) + 1);

// Keep the detector clocks independent of chunk boundaries. The fast clock
// stores log energies for millisecond alignment. The slow one keeps only
// positive rises, which the bar-rate calculation uses for drum pace.
function energyBlocks(fs, hz, cutoff, rises, expected) {
  const width = Math.round(fs / hz), alpha = 1 - Math.exp(-2 * Math.PI * cutoff / fs);
  const floor = rises ? 1e-9 : 1e-12;
  let low = new Float32Array(Math.floor(expected / width)), high = new Float32Array(low.length);
  let length = 0, used = 0, lp = 0, previous = rises ? 0 : null;
  let el = 0, eh = 0, previousLow = 0, previousHigh = 0;
  function append(x) {
    const need = length + Math.floor((used + x.length) / width);
    if (need > low.length) {
      const size = Math.max(need, 2 * low.length, hz);
      const l = new Float32Array(size), h = new Float32Array(size);
      l.set(low); h.set(high); low = l; high = h;
    }
    for (let i = 0; i < x.length; i++) {
      const v = x[i], delta = previous == null ? 0 : v - previous;
      previous = v; lp += (v - lp) * alpha;
      el += lp * lp; eh += delta * delta;
      if (++used < width) continue;
      const l = Math.log(floor + el), h = Math.log(floor + eh);
      low[length] = !rises ? l : length ? Math.max(0, l - previousLow) : 0;
      high[length] = !rises ? h : length ? Math.max(0, h - previousHigh) : 0;
      previousLow = l; previousHigh = h; length++;
      used = el = eh = 0;
    }
  }
  return { append, read: () => [low.subarray(0, length), high.subarray(0, length)] };
}

function frameStorage(length, source) {
  const copy = (v, width = 1) => {
    const a = new Float32Array(length * width);
    if (v) a.set(v.subarray(0, a.length));
    return a;
  };
  const bands = v => Array.from({ length: BANDS.length - 1 }, (_, i) => copy(v?.[i]));
  return {
    E: bands(source?.E), FL: bands(source?.FL), cent: copy(source?.cent), tonal: copy(source?.tonal),
    chroma: copy(source?.chroma, 12), bchroma: copy(source?.bchroma, 12),
    bP: copy(source?.bP), lsal: copy(source?.lsal, M_NL)
  };
}

// Two centred transforms share a sample clock. Chroma has a window four
// times as wide, so we commit a frame only once its right edge is known.
function featureSequence(fs, expected = 0) {
  const width = 4 * N, left = (width - N) / 2;
  const pcm = new Float32Array(width), prevL = new Float32Array(N / 2);
  const drums = energyBlocks(fs, 1000, 150, false, expected);
  const pace = energyBlocks(fs, 100, 120, true, expected);
  let data = frameStorage(expected ? frameCount(expected) : 0);
  let n = 0, used = left, frames = 0;
  const hz = fs / N, hz4 = fs / 4 / N;
  const S = fftSetup(N), win = new Float32Array(N); for (let i = 0; i < N; i++) win[i] = .5 - .5 * Math.cos(2 * Math.PI * i / N);
  const nb = BANDS.length - 1, bIdx = BANDS.map(f => Math.round(f / hz));
  const pcOf = new Int8Array(N / 2).fill(-1); for (let i = 1; i < N / 2; i++) { const f = i * hz4; if (f >= 50 && f <= 1500) pcOf[i] = ((Math.round(12 * Math.log2(f / 440)) + 9) % 12 + 12) % 12 }
  const re = new Float32Array(N), im = new Float32Array(N), mg = new Float32Array(N / 2);
  const bLo = Math.max(2, Math.floor(35 / hz4)), bHi = Math.ceil(260 / hz4);
  function measure(x, filled, target, f, prevL) {
    const { E, FL, cent, tonal, chroma, bchroma, lsal, bP } = target;
    for (let i = 0; i < N; i++) { re[i] = (x[left + i] || 0) * win[i]; im[i] = 0 } fft(re, im, S);
    let cw = 0, cm = 0;
    for (let b = 0; b < nb; b++) { let e = 0, fl = 0;
      for (let i = Math.max(1, bIdx[b]); i < bIdx[b + 1] && i < N / 2; i++) { const m2 = re[i] * re[i] + im[i] * im[i], m = Math.sqrt(m2), L = Math.log(1 + 100 * m), d = L - prevL[i]; prevL[i] = L;
        e += m2; if (d > 0) fl += d; cw += m * i; cm += m }
      E[b][f] = e; FL[b][f] = fl }
    cent[f] = cm > 0 ? cw / cm * hz : 0;
    // Round each four-sample average once, exactly as in a Float32
    // decimated signal. An incomplete group contributes no chroma.
    for (let i = 0, k = 0; i < N; i++, k += 4) {
      const v = k + 4 <= filled ? Math.fround((x[k] + x[k + 1] + x[k + 2] + x[k + 3]) / 4) : 0;
      re[i] = v * win[i]; im[i] = 0;
    }
    fft(re, im, S);
    { for (let i = 1; i < N / 2; i++) mg[i] = Math.sqrt(re[i] * re[i] + im[i] * im[i]); leadSal(mg, N / 2, hz4, lsal, f * M_NL);   // harmonic sum: the fundamental gathers its 2nd and 3rd
      let bi = 0, bv = 0; for (let i = bLo; i <= bHi; i++) { const v = mg[i] + .6 * mg[2 * i] + .35 * mg[3 * i]; if (v > bv) { bv = v; bi = i } }
      if (bi > 0) { const a = mg[bi - 1], b = mg[bi], c = mg[bi + 1], d = a - 2 * b + c, off = d < 0 ? Math.max(-.5, Math.min(.5, .5 * (a - c) / d)) : 0; bP[f] = 69 + 12 * Math.log2((bi + off) * hz4 / 440) } }
    for (let i = 1; i < N / 2; i++) { const pc = pcOf[i]; if (pc < 0) continue; const m = Math.sqrt(re[i] * re[i] + im[i] * im[i]); if (i * hz4 < 220) bchroma[f * 12 + pc] += m; else chroma[f * 12 + pc] += m }
    let s = 0, mx = 0; for (let k = 0; k < 12; k++) { const v = chroma[f * 12 + k]; s += v; if (v > mx) mx = v } tonal[f] = s > 0 ? mx / s : 0;
  }
  function append(samples) {
    drums.append(samples); pace.append(samples);
    n += samples.length;
    const need = frameCount(n);
    if (need > data.cent.length) data = frameStorage(Math.max(need, 2 * data.cent.length, 64), data);
    for (let pos = 0; pos < samples.length;) {
      const take = Math.min(width - used, samples.length - pos);
      pcm.set(samples.subarray(pos, pos + take), used);
      pos += take; used += take;
      if (used < width) break;
      measure(pcm, used, data, frames++, prevL);
      pcm.copyWithin(0, HOP); used -= HOP;
    }
  }
  function finish(directing = true) {
    // A snapshot can be taken while capture continues. Pad the last
    // transforms on a copy so later audio still contributes to their FFTs.
    const nf = frameCount(n), out = expected ? data : frameStorage(nf, data);
    const edge = pcm.slice(), flux = prevL.slice();
    for (let f = frames, end = used; f < nf; f++, end -= HOP) {
      edge.fill(0, end);
      measure(edge, end, out, f, flux);
      edge.copyWithin(0, HOP);
    }
    return finishAnalysis(fs, n, out, drums.read(), pace.read(), directing);
  }
  return { append, finish };
}

// Append mono samples at the recording analyser's native rate (22,050 Hz
// for a 44,100 Hz source). Only the FFT overlap is kept as audio.
export function recordingFeatures(rate) {
  if (!Number.isFinite(rate) || rate < 1000) throw new RangeError('Invalid analysis sample rate');
  return featureSequence(rate);
}

export async function analyse(ab, prog = () => {}, directing=false) {
  const sr0 = ab.sampleRate, ch = ab.numberOfChannels, len = ab.length, ds = sr0 > 32000 ? 2 : 1, fs = sr0 / ds, n = Math.floor(len / ds);
  const c0 = ab.getChannelData(0), c1 = ch > 1 ? ab.getChannelData(1) : c0;
  const sequence = featureSequence(fs, n), nf = frameCount(n);
  for (let f = 0; f < nf; f += 600) {
    prog(f / nf); await new Promise(r => setTimeout(r, 0));
    const start = f * HOP, end = f + 600 < nf ? start + 600 * HOP : n;
    const x = new Float32Array(end - start);
    for (let i = start; i < end; i++) { let s = 0; for (let k = 0; k < ds; k++) { const j = i * ds + k; s += c0[j] + c1[j] } x[i - start] = s / (2 * ds) }
    sequence.append(x);
  }
  prog(1);
  return sequence.finish(directing);
}

function finishAnalysis(fs, n, data, [lo, hi], [ol, oh], directing) {
  const { E, FL, cent, tonal, chroma, bchroma, lsal, bP } = data;
  const F = fs / HOP, nf = cent.length, nb = E.length;
  const dur = n / fs;
  // ---- tempo and beat grid: comb over 70-180 BPM on the onset curve, weighted toward the middle of dance tempos
  const on = new Float32Array(nf); { const m = FL.map(a => a.reduce((s, v) => s + v, 0) / nf + 1e-9);
    for (let f = 0; f < nf; f++) on[f] = FL[0][f] / m[0] + .7 * FL[1][f] / m[1] + .5 * FL[4][f] / m[4] + .3 * FL[5][f] / m[5] }
  const at = (a, p) => { const i = Math.floor(p), fr = p - i; return i < 0 || i + 1 >= a.length ? 0 : a[i] * (1 - fr) + a[i + 1] * fr };
  let best = -1, bpm = 120, ph = 0;
  for (let b = 70; b <= 180; b += .25) { const P = 60 * F / b, w = Math.exp(-Math.pow(Math.log2(b / 125), 2) / (2 * .45 * .45));
    for (let p = 0; p < P; p += 1) { let s = 0, c = 0; for (let q = p; q < nf; q += P) { s += at(on, q); c++ } s = s / c * w; if (s > best) { best = s; bpm = b; ph = p } } }
  if(directing && dur>8){
    const [repeated,quality,score]=meter({F,spectrum:{FL}});
    // Prefer the existing beat grid on ties. Only change grid if a repeating
    // multi-band rhythm is stronger across subdivisions than that grid.
    if(quality>0 && quality>score(60*F/bpm)*1.08)bpm=repeated;
  }
  // refine: the coarse search leans toward 125 BPM, so look again +-3 BPM in fine steps with no lean (a
  // tempo 1 % off drifts a whole beat in 100 bars, and every pattern read off the grid smears)
  { let b2 = bpm, s2 = -1; for (let b = bpm - 3; b <= bpm + 3; b += .05) { const P = 60 * F / b; for (let p = 0; p < P; p += .5) { let s = 0, c = 0; for (let q = p; q < nf; q += P) { s += at(on, q); c++ } s /= c; if (s > s2) { s2 = s; b2 = b; ph = p } } } bpm = b2 }
  { const P = 60 * F / bpm; let bp = ph, bs = -1; for (let p = ph - 1; p <= ph + 1; p += .1) { let s = 0; for (let q = p; q < nf; q += P) s += at(on, q); if (s > bs) { bs = s; bp = p } } ph = bp }
  // a frame's onset is heard at its window's centre (N/2 samples in), as every hit time below is placed: without it the whole
  // grid sat 23 ms early, and a phone-loaded song's beat lines missed its drums (measured 38 ms early on Volatile Reaction)
  const per = 60 / bpm, beats = []; { let t0 = ph / F + N / 2 / fs; while (t0 - per >= 0) t0 -= per; for (let t = t0; t < dur; t += per) beats.push(t) }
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
  const eBar = norm01(Float32Array.from(barF.map(v => Math.log(v.reduce((s, x) => s + Math.exp(x), 0)))), .05, .98);
  // a song whose whole-mix loudness never moves (every part of Infohazard sits at 0.94 to 1.00) cannot be told apart by it, so it is read by
  // its drive instead (below). Its own bars only: the silence after its last note has band levels of log(1e-9), about -20 beside the
  // song's -5 to 0, and left in the mean and spread it stretched the spread 3 to 4 times, so every real change in the song (the drums
  // coming in at 1:50, the drop at 2:16) read as a third of what it was
  let NA = NB; while (NA > 4 && eBar[NA - 1] < .2) NA--;
  const flatE = (() => { const e = Array.from(eBar).slice(0, NA).sort((x, y) => x - y); return e.length >= 16 && e[Math.floor(e.length * .1)] >= .85 })();
  const NZ = flatE ? NA : NB;
  const mu = [], sd = []; for (let k = 0; k < nb; k++) { const c = barF.slice(0, NZ).map(v => v[k]), m = c.reduce((a, b) => a + b, 0) / NZ; mu.push(m); sd.push(Math.sqrt(c.reduce((a, b) => a + (b - m) ** 2, 0) / NZ) + 1e-6) }
  const Z = barF.map(v => v.map((x, k) => (x - mu[k]) / sd[k]));
  // ---- sections: where the sound of the next 4 bars differs from the last 4
  const nov = new Float32Array(NB + 1);
  for (let i = 2; i < NB - 1; i++) { const A = new Float32Array(nb), B = new Float32Array(nb); let ca = 0, cb = 0;
    for (let j = Math.max(0, i - 4); j < i; j++) { for (let k = 0; k < nb; k++) A[k] += Z[j][k]; ca++ }
    for (let j = i; j < Math.min(NB, i + 4); j++) { for (let k = 0; k < nb; k++) B[k] += Z[j][k]; cb++ }
    let d = 0; for (let k = 0; k < nb; k++) d += (A[k] / ca - B[k] / cb) ** 2; nov[i] = Math.sqrt(d) }
  const nv = Array.from(nov).slice(0, flatE ? Math.max(8, NA - 3) : nov.length).filter(v => v > 0), nm = nv.reduce((a, b) => a + b, 0) / (nv.length || 1), ns = Math.sqrt(nv.reduce((a, b) => a + (b - nm) ** 2, 0) / (nv.length || 1));
  const cut = [0]; for (let i = 2; i < NB - 1; i++) { let mx = true; for (let j = i - 3; j <= i + 3; j++) if (j !== i && nov[j] > nov[i]) mx = false;
    if (mx && nov[i] > nm + .25 * ns && i - cut[cut.length - 1] >= 4 && NB - i >= 2) cut.push(i) }
  cut.push(NB);
  // a song whose sound barely changes (a vocal groove like INJI U Won't) gives no cuts: then its 4-bar blocks are split into
  // lifts (sub and hats both up: the chorus) and the rest, and each change of kind is a section, so the chorus still lands
  let liftOf = null, liftMid = 0;
  // a quiet tail (the fade after the last hit) does not count as structure: Infohazard read as one 200 s groove plus its fade
  let cEnd = cut.length - 1; while (cEnd > 1) { const a = cut[cEnd - 1], b = cut[cEnd]; let e = 0; for (let i = a; i < b; i++) e += eBar[i]; if (e / (b - a) >= .2) break; cEnd-- }
  const NBc = cut[cEnd], tailCut = cut.slice(cEnd);
  const drive = i => (Z[i][0] + Z[i][1]) / 2 + Z[i][nb - 1] * .7;   // how hard the low end and the top are driving in a bar: the score a lift is read from
  if ((cEnd <= 2 || flatE) && NBc >= 16) { const nk = Math.ceil(NBc / 4), sc = []; for (let k = 0; k < nk; k++) { let v = 0, c = 0; for (let i = k * 4; i < Math.min(NBc, k * 4 + 4); i++) { v += (Z[i][0] + Z[i][1]) / 2 + Z[i][nb - 1] * .7; c++ } sc.push(v / c) }
    const so = [...sc].sort((a, b) => a - b), hi = so[so.length - 1], md = so[so.length >> 1], th = md + (flatE ? .75 : .5) * (hi - md); liftMid = md; liftOf = sc.map(v => v >= th && hi - md > .15);   // a flat song's lifts sit well above its middle: the build-up before the drop is not the drop   // above halfway from the median block to the loudest: the chorus, not the verse
    for (let k = 1; k + 1 < nk; k++) if (!liftOf[k] && liftOf[k - 1] && liftOf[k + 1]) liftOf[k] = true;   // one quiet block inside a lift is a fill, not a section
    if (liftOf.some(x => x) && liftOf.some(x => !x)) { const own = cut.slice(1, cEnd), nc = [0]; for (let k = 1; k < nk; k++) if (liftOf[k] !== liftOf[k - 1] && k * 4 < NBc) nc.push(k * 4);
      if (!flatE) for (const c of own) if (nc.every(x => Math.abs(x - c) >= 8)) nc.push(c);   // the sound's own changes stay too: Infohazard's slow start keeps its turn at 0:57
      // a flat song's other turns are in its drive (the lift score above): where the next three blocks sit well above or below the last three
      // (the drums coming in, the drop, the groove after it). The biggest step in each stretch of 2 blocks, 8 bars apart at least
      if (flatE) { const rg = hi - so[Math.floor(so.length * .1)], st = []; for (let k = 3; k + 3 <= nk; k++) { let a = 0, b = 0; for (let j = 0; j < 3; j++) { a += sc[k - 1 - j]; b += sc[k + j] } st[k] = (b - a) / 3 }
        for (let k = 3; k + 3 <= nk; k++) { if (Math.abs(st[k]) < .14 * rg) continue; let top = true; for (let j = k - 2; j <= k + 2; j++) if (j !== k && st[j] !== undefined && Math.abs(st[j]) > Math.abs(st[k])) top = false;
          if (top && k * 4 < NBc && nc.every(x => Math.abs(x - k * 4) >= 8)) nc.push(k * 4) } }
      nc.sort((a, b) => a - b); cut.length = 0; cut.push(...nc, ...tailCut) } else liftOf = null }
  const sections = [];
  for (let s = 0; s + 1 < cut.length; s++) { const a = cut[s], b = cut[s + 1]; let e = 0, sub = 0, sz = 0; for (let i = a; i < b; i++) { e += eBar[i]; sub += (Z[i][0] + Z[i][1]) / 2; sz += Z[i][0] }
    let d = 0; for (let i = a; i < b; i++) d += drive(i);
    sections.push({ a, b, t0: bars[a], t1: b < NB ? bars[b] : dur, e: e / (b - a), d: d / (b - a), sub: sub / (b - a), subZ: sz / (b - a) }) }
  // same-sounding sections get the same label: a chorus that returns is recognised as the same theme
  const sig = s => { const v = new Float32Array(nb + 12); for (let i = s.a; i < s.b; i++) { for (let k = 0; k < nb; k++) v[k] += Z[i][k]; for (let k = 0; k < 12; k++) v[nb + k] += barCh[i][k] } return v.map((x, k) => k < nb ? x / (s.b - s.a) : x) };
  const sigs = sections.map(sig); let lab = 0;
  sections.forEach((s, i) => { s.label = -1; for (let j = 0; j < i; j++) { let d = 0; for (let k = 0; k < nb; k++) d += (sigs[i][k] - sigs[j][k]) ** 2;
      if (Math.sqrt(d) < 1.1 && corr(sigs[i].slice(nb), sigs[j].slice(nb)) > .85) { s.label = sections[j].label; break } } if (s.label < 0) s.label = lab++ });
  // ---- roles in the story
  const eMax = Math.max(...sections.map(s => s.e));
  sections.forEach(s => { s.hi = liftOf ? liftOf[Math.floor(s.a / 4)] : s.e >= Math.max(.4, eMax * .78) });
  if (liftOf) for (let i = sections.length - 1; i > 0; i--) { const s = sections[i], p = sections[i - 1];   // a full-loud stretch right after a lift is that lift carrying on (Rumble 1:51-2:12)
    if (!s.hi && p.hi && s.e >= .88 && !sections[i + 1]?.hi) { p.e = (p.e * (p.b - p.a) + s.e * (s.b - s.a)) / (s.b - p.a); p.b = s.b; p.t1 = s.t1; sections.splice(i, 1) } }
  const flatLift = !!liftOf && flatE;
  let drops = 0;
  sections.forEach((s, i) => { const p = sections[i - 1];
    if (s.hi) { s.role = !p || !p.hi ? (i === 0 ? 'groove' : 'drop') : 'groove'; if (s.role === 'drop') s.esc = drops++ ; else s.esc = Math.max(0, drops - 1) }
    else { s.role = !drops && !sections.slice(0, i).some(q => q.hi) ? (i === 0 || !flatLift ? 'intro' : 'breakdown') : i === sections.length - 1 ? 'outro' : 'breakdown'; s.esc = drops } });   // only the song's first part is its intro: a flat song's later quiet parts before the drop are breakdowns, and the one just before it a build (compose.js storyOf)
  // a lift-split song (one long loud stretch cut by its lifts) keeps its drive between lifts: a section still this loud after a drop
  // is a groove, not a breakdown (Lloyd 22:09 on Rumble: "underwhelming", the energy between its drops read as calm)
  if (liftOf) sections.forEach((s, i) => { if (!s.hi && s.e >= .65 && s.b - s.a <= 12 && sections[i + 1]?.hi && sections.slice(0, i).some(q => q.hi)) { s.role = 'groove'; s.esc = Math.max(0, s.esc - 1) } });
  // a flat song's part after its first drop that still drives as hard as the song's middle is its groove, not a breakdown (Infohazard 2:42)
  if (flatLift) sections.forEach((s, i) => { if (!s.hi && s.role === 'breakdown' && i < sections.length - 1 && sections.slice(0, i).some(q => q.hi)) { let d = 0; for (let j = s.a; j < s.b; j++) d += drive(j); if (d / (s.b - s.a) >= liftMid) { s.role = 'groove'; s.esc = Math.max(0, s.esc - 1) } } });
  for (let i = sections.length - 1; i > 0 && !sections[i].hi && sections[i].role !== 'groove'; i--) sections[i].role = 'outro';   // everything quiet after the last loud part closes the story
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
    if (!s.hi && nx && nx.hi && s.role !== 'groove') { const nB = Math.min(8, s.b - s.a), a = s.b - nB; let sl = 0; for (let j = a; j < s.b; j++) sl += flatLift ? (drive(j) - drive(a)) * (j - a) : (eBar[j] - eBar[a]) * (j - a);   // a flat song's build is read from its drive, its loudness is the same all through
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
  { const bs = Math.round(fs / 1000), nbk = lo.length;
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
  // ---- the bass line: its pitch every frame (MIDI, NaN where the bass is quiet) and its notes [t, midi, dur, strength]
  const bassP = new Float32Array(nf), bassNotes = []; { let t0 = -1, acc = [], ps = 0;
    for (let f = 0; f < nf; f++) bassP[f] = bass[f] > .3 ? bP[f] : NaN;
    for (let f = 2; f < nf - 2; f++) { const m = [bassP[f - 2], bassP[f - 1], bassP[f], bassP[f + 1], bassP[f + 2]].filter(v => v === v).sort((a, b) => a - b); if (m.length >= 3 && bass[f] > .3) bassP[f] = m[m.length >> 1] }   // median of 5: one stray frame is not a note
    const close = f => { if (t0 >= 0 && acc.length >= 3) { const m = acc.slice().sort((a, b) => a - b)[acc.length >> 1]; bassNotes.push([t0 / F, m, (f - t0) / F, ps / acc.length]) } t0 = -1; acc = []; ps = 0 };
    for (let f = 0; f < nf; f++) { const p = bassP[f]; if (p !== p) { close(f); continue } const m = acc.length ? acc.slice().sort((a, b) => a - b)[acc.length >> 1] : p;
      if (acc.length && (Math.abs(p - m) > .7 || FL[0][f] + FL[1][f] > 3 * ((FL[0][f - 1] || 0) + (FL[1][f - 1] || 0) + .01) && acc.length > 4)) close(f);
      if (t0 < 0) t0 = f; acc.push(p); ps += bass[f] } close(nf) }
  // ---- pace: how fast the drums run, bar by bar, against the song's own middle (1 = its usual rate). Lloyd 22:05 on Infohazard:
  // when the drums go double after the slow start, "the effects should have increased in speed to match the energy". Counted from
  // the sound itself (sharp rises of the top and the low end per second): the hit lists miss fast broken drums, which read as weak
  const pace = new Float32Array(NB).fill(1);
  { const fr = oh.length;
    const rate = (o, a, b) => { let m = 0; for (let j = a; j < b; j++) m += o[j]; m /= Math.max(1, b - a); let c = 0; for (let j = a + 1; j < b - 1; j++) if (o[j] > m * 3 && o[j] >= o[j - 1] && o[j] >= o[j + 1]) c++; return c / Math.max(.01, (b - a) / 100) };
    const r = new Float32Array(NB); for (let i = 0; i < NB; i++) { const a = Math.max(0, Math.round((bars[Math.max(0, i - 1)]) * 100)), b = Math.min(fr, Math.round((bars[Math.min(NB, i + 2)] ?? dur) * 100)); r[i] = (rate(oh, a, b) + rate(ol, a, b)) / 2 }
    const live = Array.from(r).filter((v, i) => eBar[i] > .2).sort((a, b) => a - b), md = live[live.length >> 1] || 1;
    for (let i = 0; i < NB; i++) { let v = 0, c = 0; for (let j = Math.max(0, i - 1); j <= Math.min(NB - 1, i + 1); j++) { v += r[j]; c++ } pace[i] = eBar[i] > .2 ? Math.min(1.8, Math.max(.6, v / c / md)) : .6 } }
  // ---- the lead motif (Lloyd 14 Dec 06:13, Dream Dog: "4 notes and it's never represented"): pitch-tracked with its octave, see motif.js
  const motifCandidates = directing ? [] : null;
  const motif = findMotif(lsal, nf, F, per, dur, sections.map(q => [q.t0, q.t1, q.e]), motifCandidates);
  return { flat: flatE, spectrum: {cent, FL, ...(directing?{E,tonal,chroma,barCh}: {})}, motif, ...(directing?{motifCandidates}:{}), pace, dur, F, bpm, per, beats, bars, barRoot, sections, bassP, bassNotes, builds, gaps, drops: dropsT, kicks, snares, hats, notes, hat, bass, pad, energy, bright, mood, hookOf, hookShow, hookTpl, silences, kickM, snareM, hatM };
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
  const home0 = (md.minor ? .5 + (key / 12) * .32 : (.9 + (key / 12) * .3) % 1) + (seed - .5) * .4;   // wide per-track spread: two songs in nearby keys must not share a palette (Joe 13 Dec: DD and Strobe both purple)
  // a bright, driving major track (INJI U Won't: bouncy, cheeky) lives in the warm half: rose, coral, orange; never the yellow-green that reads olive when dim (Joe 13 Dec: warm it)
  const home = !md.minor && md.drive > .8 && md.bright > .6 ? (.92 + ((home0 % 1 + 1) % 1) * .1) % 1 : home0;
  const step = (md.minor ? .11 : .15) * (seed > .5 ? 1 : -1), accent = .38 + seed * .12;
  const speed = .6 + md.drive * .9;                                           // calm songs drift, driven songs race
  const hatDir = seed > .35 ? 1 : -1, padAng = seed * Math.PI;                // per-track layout variant
  song.sections.forEach(s => { const off = s.role === 'intro' || s.role === 'outro' ? 0 : s.role === 'breakdown' ? -step * .5 : step * (1 + s.esc) + (s.role === 'groove' ? step * .4 : 0);
    s.hA = home + off; s.hB = s.hA + accent; s.sat = s.hi ? .92 : .62 + .2 * (1 - md.dark) });
  const S = { t: 0, sec: song.sections[0], secI: 0, prog: 0, A: [0, 0, 0], Ad: [0, 0, 0], B: [0, 0, 0], L: [0, 0, 0], P: [0, 0, 0], W: [1, 1, 1],
    bass: 0, pad: 0, build: 0, gap: 0, flash: 0, black: 0, kicks: [], snares: [], hats: [], notes: [], hueChord: 0, role: 'intro', on: {} };
  const evIdx = {};
  // the hits that are still glowing: [time, strength, index]
  const recent = (list, key, t, span) => { let i = evIdx[key] ?? 0; if (i > list.length || (i > 0 && list[i - 1][0] > t)) { let lo = 0, hi = list.length; while (lo < hi) { const m = (lo + hi) >> 1; if (list[m][0] <= t) lo = m + 1; else hi = m } i = lo }
    while (i < list.length && list[i][0] <= t) i++; evIdx[key] = i; const out = []; for (let j = i - 1; j >= 0 && t - list[j][0] < span; j--) out.push([list[j][0], list[j][1], j, list[j][2]]); return out };
  const lv = (a, t) => { const p = t * song.F, i = Math.floor(p), f = p - i; return i < 0 ? a[0] : i + 1 >= a.length ? a[a.length - 1] : a[i] * (1 - f) + a[i + 1] * f };
  const ramp = (x, a, b) => Math.min(1, Math.max(0, (x - a) / (b - a)));
  let barI = 0;
  // the kicks that land on a bar's first beat: calm passages move once a bar on these, busy ones on every kick (Lloyd 21:51: "play with the
  // different timing elements", some things held for a bar or more, some on the beat)
  const DK = (() => { const B = song.bars || [], out = []; let j = 0; for (const h of song.kicks) { while (j + 1 < B.length && B[j + 1] <= h[0] + song.per / 4) j++; if (B.length && Math.abs(h[0] - B[j]) < song.per / 4) out.push(h) } return out })();
  // ---- owned layers (Lloyd 13 Dec 18:59 "The bass line, unrepresented", 18:58 "Ideas are missed"): the bass line and the melody each
  // have their own light whenever they play, whatever else is on the ceiling
  const bPs = (song.bassNotes || []).map(b => b[1]).sort((a, b) => a - b), bLo = bPs.length ? bPs[Math.floor(bPs.length * .1)] : 36, bHi = bPs.length ? Math.max(bLo + 5, bPs[Math.floor(bPs.length * .9)]) : 48;
  // ================================================================ the story first, then the light (Lloyd 2026-12-13 10:46 - 11:01)
  // "There needs to be purpose and intention. Each effect should have a place for a reason, maybe not just layered on top of
  // each other all noisy." "Like 100+ effects." "Per instrument... But what about the contextual use of the instrument."
  // "It's a story that is being told using the lights as a visual medium to express the emotions of the music."
  //
  // So the show is planned before it plays, passage by passage, in this order:
  //   1. the passage's story beat and its feelings (FEELS: from its role in the song, its energy, the key's mood, how many
  //      times its theme has come round)
  //   2. who speaks in it (CAST): one layer LEADS, one ANSWERS, one is the GROUND under them. Nothing else draws.
  //   3. for each speaker, the shape from the vocabulary (fx.js, 121 shapes + 80 turned) that says those feelings and fits
  //      that job: big shapes lead, small ones answer. Each MOTIF of that layer gets its own shape there, the same one every
  //      time it returns in that kind of passage, so the same kick says something else in the intro than in the drop.
  //   4. a variation of a motif draws its own shape turned the way the music turned (the accent colour, the mirror)
  //   5. a lead plays in PHRASES, not hits (Lloyd 11:05): two bars of the kick's motif, or a run of melody notes, draws one figure
  //      that grows hit by hit and resolves when the phrase ends (fx.js drawPhrase). Lone hits keep the per-hit shapes.
  // The plan is song.plan: every passage with its feelings and every shape with the motif that owns it.
  const FEELS = { intro: ['float', 'question', 'intimate', 'held'], build: ['tension', 'rise'], drop: ['release', 'peak', 'weight', 'joy'],
    groove: ['momentum', 'play', 'drive', 'weight'], breakdown: ['memory', 'float', 'intimate', 'warm'], outro: ['letting-go', 'memory', 'float'] };
  const CAST = soft
    ? { intro: ['note', null, 'pad'], groove: ['note', 'kick', 'pad'], drop: ['note', 'kick', 'pad'], breakdown: ['note', 'chord', 'pad'], outro: ['note', null, 'outro'], build: ['note', 'kick', 'pad'] }
    : { intro: ['note', 'kick', 'pad'], build: ['hat', 'snare', 'build'], drop: ['kick', 'snare', 'bass'], groove: ['kick', 'snare', 'bass'],
        breakdown: ['note', 'chord', 'pad'], outro: ['note', null, 'outro'] };
  const feelsOf = s => { const f = (FEELS[s.role] || []).slice(); if (md.minor) f.push('dark'); else f.push('warm', 'joy');
    if (s.esc >= 1 && (s.role === 'drop' || s.role === 'groove')) f.push('peak'); if (s.e < .35) f.push('intimate'); return f };
  song.sections.forEach(s => { s.feels = feelsOf(s) });
  // ---- story beats inside a section: an instrument entering or leaving is a new beat of the story (Lloyd's 10 tracks, 13 Dec:
  // four of them came out as one passage minutes long, so the show told one beat for minutes). Each bar's line-up is read off the
  // hits; a passage ends where the line-up changes and holds for 4 bars, at least 8 bars in. A beat with the same line-up as an
  // earlier one in the same kind of section is the same beat again, so it gets the same shapes back.
  const NBr = song.bars.length, LAY = ['kick', 'snare', 'hat', 'note', 'bass'], sigOf = new Int8Array(NBr);
  { const cnt = (L, a, b, th) => { let c = 0; for (const h of L) { if (h[0] < a) continue; if (h[0] >= b) break; if (h[1] > th) c++ } return c };
    for (let i = 0; i < NBr; i++) { const a = song.bars[i], b = song.bars[i + 1] ?? song.dur; let g = 0;
      if (song.kicks.filter(h => h[0] >= a && h[0] < b && h[1] * Math.sqrt(lv(song.bass, h[0] + .03)) > .3).length >= 2) g |= 1;
      if (cnt(song.snares, a, b, .3) >= 1) g |= 2; if (cnt(song.hats, a, b, .3) >= 4) g |= 4; if (cnt(song.notes, a, b, .15) >= 2) g |= 8; if (lv(song.bass, (a + b) / 2) > .35) g |= 16; sigOf[i] = g } }
  const passages = [];
  song.sections.forEach((s, si) => { let a = s.a, cur = sigOf[a];
    const emit = b => { const prev = passages[passages.length - 1], g = cur, pg = prev ? prev.sig : 0, f = s.feels.slice(), inn = g & ~pg, out = pg & ~g;
      if (prev && inn) f.push('open', 'rise'); if (prev && out) f.push('held', 'intimate');
      passages.push({ ...s, a, b, t0: song.bars[a] ?? s.t0, t1: b < NBr ? song.bars[b] : s.t1, sig: g, si, label: s.label * 64 + g, feels: f,
        cast: LAY.filter((_, k) => g & (1 << k)).join('+') || 'none', enters: LAY.filter((_, k) => inn & (1 << k)).join('+'), leaves: LAY.filter((_, k) => out & (1 << k)).join('+') }) };
    for (let i = s.a + 1; i < s.b; i++) { if (sigOf[i] === cur || i - a < 8 || s.b - i < 4) continue; let hold = true; for (let j = i; j < Math.min(s.b, i + 4); j++) if (sigOf[j] !== sigOf[i]) hold = false;
      if (hold) { emit(i); a = i; cur = sigOf[i] } }
    emit(s.b) });
  passages[0].t0 = song.sections[0].t0; passages[passages.length - 1].t1 = song.dur;
  song.passages = passages;
  const isBed = f => f.kind === 'bed';
  const chosen = new Map(), plan = [];
  function pick(layer, job, motif, s, si) {
    const k = si + '|' + job + '|' + layer + '|' + motif; let f = chosen.get(k); if (f) return f;
    const pool = (BY[layer] || []).filter(x => job === 'ground' || layer === 'build' || layer === 'gap' || layer === 'outro' || layer === 'drop' ? isBed(x) : !isBed(x));
    if (!pool.length) return null;
    const score = x => { let n = 0; for (const w of x.feel) if (s.feels.includes(w)) n += 2;
      if (job === 'lead' && x.feel.includes('big')) n += 1; if (job === 'answer' && (x.feel.includes('answer') || x.feel.includes('small'))) n += 1; if (job === 'answer' && x.feel.includes('big')) n -= 2; return n };
    const best = Math.max(...pool.map(score)), top = pool.filter(x => score(x) >= best - 1);
    // the same motif in the same kind of passage (same theme label and role) keeps its shape; another motif takes another
    const used = new Set([...chosen.entries()].filter(([q]) => q.startsWith(si + '|') && !q.startsWith(si + '|' + job + '|' + layer + '|')).map(([, v]) => v.id)), fresh = top.filter(x => !used.has(x.id));
    const from = fresh.length ? fresh : top; f = from[Math.floor(hash(seed * 31 + s.label * 7 + motif * 3, layer.length * 11 + job.length + (s.role.length * 13)) * from.length)];
    chosen.set(k, f); plan.push({ t0: +s.t0.toFixed(1), role: s.role, cast: s.cast, feels: s.feels.join(' '), job, layer, motif: motif < 0 ? '-' : String.fromCharCode(65 + motif), fx: f.id }); return f }
  // the motif of the bar a hit falls in: its layer's motif there, or the lead's hook
  const barOf = t => { const b = song.bars; let lo = 0, hi = b.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (b[m] <= t) lo = m; else hi = m - 1 } return lo };
  const motifOf = (layer, t) => { const bi = barOf(t); if (layer === 'kick') return Math.max(0, song.kickM.id[bi]); if (layer === 'snare') return Math.max(0, song.snareM.id[bi]);
    if (layer === 'hat') return Math.max(0, song.hatM.id[bi]); return 0 };
  // a passage gives a layer at most two shapes: one for its main motif, one for its other motifs. More than that read as the
  // shape changing every bar. The melody keeps one shape for the passage; a hook that returns shows as its constellation.
  const shapeKey = m => Math.min(1, m);
  // plan the whole song up front, so the table exists before the first frame and nothing is chosen on the fly
  passages.forEach((s, si) => { const c = CAST[s.role] || [null, null, null];
    if (c[2]) pick(c[2], 'ground', 0, s, si);
    for (const [j, layer] of [['lead', c[0]], ['answer', c[1]]]) if (layer) { const L = layer === 'note' ? song.notes : layer === 'chord' ? null : song[layer + 's'];
      const ms = new Set(); if (L) for (const h of L) if (h[0] >= s.t0 && h[0] < s.t1) ms.add(motifOf(layer, h[0])); if (!ms.size) ms.add(0); for (const m of ms) pick(layer, j, shapeKey(m), s, si) }
    if (s.role === 'drop' && s.a === song.sections[s.si].a) pick('drop', 'moment', 0, s, si) });
  passages.forEach((s, si) => { if (s.role === 'drop' || s.role === 'groove') { pick('note', 'lead', 0, s, si) } });   // a drop whose drums stop hands the lead to the melody
  // a build or a gap inside a passage is its own story beat: it is planned as its own passage (key 'b'/'g' + the section)
  const asMoment = (s, si, role) => ({ ...s, role, feels: role === 'build' ? FEELS.build.concat(md.minor ? ['dark'] : ['joy']) : ['held', 'intimate', 'float'], label: s.label + (role === 'build' ? 100 : 200), _k: (role === 'build' ? 'b' : 'g') + si });
  song.builds.forEach(([a, b]) => { const si = passages.findIndex(q => a >= q.t0 && a < q.t1); if (si < 0) return; const s = asMoment(passages[si], si, 'build'); pick('build', 'ground', 0, s, s._k);
    for (const [j, layer] of [['lead', 'hat'], ['answer', 'snare']]) { const ms = new Set(); for (const h of song[layer + 's']) if (h[0] >= a && h[0] < b) ms.add(shapeKey(motifOf(layer, h[0]))); if (!ms.size) ms.add(0); for (const m of ms) pick(layer, j, m, s, s._k) } });
  song.gaps.forEach(([a]) => { const si = passages.findIndex(q => a >= q.t0 && a < q.t1); if (si >= 0) { const s = asMoment(passages[si], si, 'gap'); pick('gap', 'ground', 0, s, s._k) } });
  // ---- phrases: the unit a lead gesture answers (Lloyd 11:05). Drums: two bars of the kick's motif. Melody: notes up to a pause
  // of a beat and a half, at most two bars. Each knows its hits' places in it (s), so its figure is known before it plays.
  const phrases = { kick: [], note: [] };
  for (let bi = 0; bi < song.bars.length; bi += 2) { const b0 = song.bars[bi], b1 = song.bars[bi + 2] ?? song.dur, hits = [];   // two bars: one bar of a half-time beat is only two kicks, too few to draw a motif
    for (const h of song.kicks) { if (h[0] < b0 - .02) continue; if (h[0] >= b1 - .02) break; const k = Math.min(1, h[1]) * Math.sqrt(lv(song.bass, h[0] + .03)); if (k > .15) hits.push({ t: h[0], s: Math.max(0, (h[0] - b0) / (b1 - b0)), k, m: h[2] ? 1 : 0 }) }
    if (hits.length >= 2) phrases.kick.push({ t0: b0, t1: Math.max(hits[hits.length - 1].t + .15, Math.min(b1 - .25, hits[hits.length - 1].t + song.per * 1.5)), hits, motif: shapeKey(Math.max(0, song.kickM.id[bi])), bi }) }
  { let cur = null; const close = () => { if (cur && cur.hits.length >= 2) { const a = cur.hits[0].t, span = Math.max(song.per, cur.hits[cur.hits.length - 1].t - a); cur.hits.forEach(h => h.s = (h.t - a) / span); cur.t1 = cur.hits[cur.hits.length - 1].t + song.per * .75; phrases.note.push(cur) } cur = null };
    for (const n of song.notes) { if (cur && (n[0] - cur.last > song.per * 1.5 || n[0] - cur.t0 > song.per * 8)) close();
      if (!cur) { const bi = barOf(n[0]); cur = { t0: n[0], hits: [], motif: shapeKey(Math.max(0, song.hookOf[bi])), bi } } cur.hits.push({ t: n[0], p: ((n[2] - key + 12) % 12) / 11, k: .5 + .5 * Math.min(1, n[1] * 2), m: 0 }); cur.last = n[0] } close() }
  // a phrase's figure: the path and the resolution that say the passage's feelings, one per motif per passage
  const gest = new Map();
  function pickG(layer, job, motif, s, si) { const k = si + '|' + job + '|' + layer + '|' + motif; let g = gest.get(k); if (g) return g;
    const mel = layer === 'note', pool = PATHS.filter(x => x.melody === mel), sc = x => x.feel.reduce((n, w) => n + (s.feels.includes(w) ? 2 : 0), 0);
    const used = new Set([...gest.entries()].filter(([q]) => q.startsWith(si + '|')).map(([, v]) => v.path.id));
    const best = Math.max(...pool.map(sc)), top = pool.filter(x => sc(x) >= best - 1), fresh = top.filter(x => !used.has(x.id)), from = fresh.length ? fresh : top;
    const path = from[Math.floor(hash(seed * 53 + s.label * 5 + motif * 7, layer.length * 3 + s.role.length) * from.length)];
    const rs = RESOLVE.map(r => [r, r.feel.reduce((n, w) => n + (s.feels.includes(w) ? 1 : 0), 0)]).sort((a, b) => b[1] - a[1]), res = (rs[0][1] === rs[1][1] && hash(seed, motif + s.label) > .5 ? rs[1] : rs[0])[0].id;
    g = { path, res }; gest.set(k, g); plan.push({ t0: +s.t0.toFixed(1), role: s.role, cast: s.cast, feels: s.feels.join(' '), job, layer: layer === 'kick' ? 'drums' : 'melody', motif: String.fromCharCode(65 + motif), fx: 'phrase ' + path.id + ' > ' + res }); return g }
  const phraseAt = (L, t) => { let lo = 0, hi = L.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (L[m].t0 <= t) { r = m; lo = m + 1 } else hi = m - 1 }
    for (let j = r; j >= Math.max(0, r - 1); j--) if (t <= L[j].t1 + .45) return L[j]; return null };
  // plan the phrase figures too
  passages.forEach((s, si) => { const c = CAST[s.role] || []; for (const [j, layer] of [['lead', c[0]], ['lead', 'note']]) if (layer === 'kick' || layer === 'note') for (const ph of phrases[layer]) if (ph.t0 >= s.t0 && ph.t0 < s.t1) pickG(layer, j, ph.motif, s, si) });
  song.phrases = phrases;
  song.plan = plan;
  const ON = { lead: 0, answer: 0, ground: 0 }; let lastT = -1, castNow = [null, null, null];
  // the outro's story ribbon: the whole song's energy as one ribbon down the room, coloured with each section's colour (4.7 #13)
  const RIB = (() => { const secs = song.sections, first = secs.findIndex((q, i) => q.role === 'outro' && secs.slice(i).every(r => r.role === 'outro')); if (first < 0) return null;
    const n = 128, col = new Float32Array(n * 3), en = new Float32Array(n), c = [0, 0, 0];
    for (let i = 0; i < n; i++) { const tau = (i + .5) / n * song.dur, sec = secs.find(q => tau >= q.t0 && tau < q.t1) || secs[secs.length - 1]; hsl(sec.hA, sec.sat, .5, c); col.set(c, i * 3); en[i] = lv(song.energy, tau) }
    return { first, o0: secs[first].t0, col, en, n } })();
  const _c = [0, 0, 0];
  function ribbon(u, v, add) { if (!RIB || S.secI < RIB.first) return;
    const op = Math.min(1, (S.t - RIB.o0) / Math.max(1, song.dur - RIB.o0)), reveal = Math.min(1, op * 1.6), fade = 1 - Math.max(0, (op - .8) / .2);
    const pos = (v + 1) / 2; if (pos > reveal) return; const i = Math.min(RIB.n - 1, Math.max(0, Math.floor(pos * RIB.n))), w = .05 + .55 * RIB.en[i], d = Math.abs(u) - w, edge = Math.exp(-d * d / .004);
    _c[0] = RIB.col[i * 3]; _c[1] = RIB.col[i * 3 + 1]; _c[2] = RIB.col[i * 3 + 2]; let k = edge * .55 + (d < 0 ? .06 : 0);
    for (const dt of song.drops) { const dv = pos - dt / song.dur; k += Math.exp(-(dv * dv) / .0004 - u * u / .02) * 1.4 }
    const ph = pos - reveal; k += Math.exp(-ph * ph / .0006) * .8; add(_c, k * fade) }
  // the hook's constellation: its notes as stars placed by when in the bar and what pitch, drawn in playing order (4.7 #11)
  function constellation(u, v, add, g0) { const bi = barI, show = song.hookShow?.[bi]; if (!show) return 0; const tpl = song.hookTpl[song.hookOf[bi]], b0 = song.bars[bi], q = (S.t - b0) / (song.per / 4);
    const pt = n => [-.85 + ((n[1] - key + 12) % 12) / 11 * 1.7, -.8 + n[0] / 15 * 1.6], g = (.45 + .25 * show) * g0; let k = 0;
    for (let i = 0; i < tpl.length; i++) { const a = q - tpl[i][0]; if (a < 0) break; const [x, y] = pt(tpl[i]), d2 = (u - x) ** 2 + (v - y) ** 2; k += Math.exp(-d2 / .004) * (.7 + .6 * Math.exp(-a * .8));
      if (i > 0) { const [x0, y0] = pt(tpl[i - 1]), dx = x - x0, dy = y - y0, L2 = dx * dx + dy * dy + 1e-6, f = Math.min(1, a * 1.5), tt = Math.max(0, Math.min(f, ((u - x0) * dx + (v - y0) * dy) / L2)), ex = x0 + dx * tt - u, ey = y0 + dy * tt - v;
        k += Math.exp(-(ex * ex + ey * ey) / .0012) * .35 } }
    add(S.L, k * g); return 1 }
  // the live events of one speaker this frame, each with the shape its motif owns in this passage
  const E0 = { a: 0, s: 0, i: 0, m: 0, h: 0, p: 0, p0: 0, q: 0, lv: 0, prog: 0, t: 0, esc: 0, A: null, B: null, W: null, L: null, Ad: null, pulses: [], beat: 0 };
  const evs = { lead: [], answer: [] }, pool = [];
  function gather(job, layer, t, si, s) { const out = evs[job]; out.length = 0; if (!layer || layer === 'chord' && !song.barRoot) return;
    let L, span = 2.2;
    if (layer === 'chord') { L = []; for (let b = Math.max(1, barI - 2); b <= barI; b++) if (song.barRoot[b] !== song.barRoot[b - 1]) L.push([song.bars[b], 1, 0]) }
    else L = layer === 'note' ? song.notes : song[layer + 's'];
    const R = layer === 'chord' ? L.map((h, j) => [h[0], 1, j, 0]) : recent(L, job + layer, t, span);
    for (const h of R) { const ht = h[0], mo = motifOf(layer, ht), f = pick(layer, job, shapeKey(mo), s, si); if (!f) continue; const a = t - ht; if (a > (f.life || 1)) continue;
      const e = pool.pop() || {}; Object.assign(e, E0); e.f = f; e.a = a; e.s = Math.min(1, h[1]); e.i = h[2]; e.h = hash(ht * 7.3, 1.9); e.t = t; e.esc = s.esc || 0;
      if (layer === 'note') { e.p = ((h[3] - key + 12) % 12) / 11; const pv = L[h[2] - 1]; e.p0 = pv ? ((pv[2] - key + 12) % 12) / 11 : e.p; e.q = ((ht - song.bars[barOf(ht)]) / (song.per * 4)) % 1; e.m = 0 }
      else if (layer === 'chord') { const r = song.barRoot[barOf(ht)]; e.p = ((r * 7) % 12) / 12; e.m = 0 }
      else { e.m = h[3] || mo > 1 ? 1 : 0; if (layer === 'kick' && !soft) e.s *= Math.sqrt(lv(song.bass, ht + .03)) }   // a "kick" with no bass under it is not a kick (the pad's swells read as kicks in Dream Dog's intro)
      out.push(e) } }
  // ---- the song's energy arc (Lloyd 13 Dec 14:22, Strobe on the ceiling: "very quiet and calm in the music. But the ceiling is
  // washing out and doing way too much. We need to build up suspense and anticipation so when the drop hits the ceiling comes
  // alive"; 14:24 "Less is more"). Every layer was normalised to its own range, so a 4-minute intro lit as much of the ceiling
  // as a drop (Strobe measured: 20% of dots lit in the intro, 20-30% in the drops). Now one master level M follows the story:
  //   intro     10% rising to 32% across the whole lead-in to the first drop (anticipation grows, slowly)
  //   build     32% to 77%, held back until the last bars
  //   drop      100%, at once      groove 85%      breakdown 30-50%      outro fading to dark
  // and below M = 1 faint light is cut to black (the quieter the moment, the higher the cut), so a calm part is a few points
  // of light in the dark, not a wash.
  // ---- the drop as a living field (Lloyd 13 Dec 14:15 "we're really just lacking that beauty and complexity"; 14:28 on Strobe
  // "Totally washed out. Can't see the effects and missing the motif"; 14:29 "The drop was underwhelming"). Where the drums
  // or the sub lead a drop or groove, the ceiling becomes ONE shader field (shade.js) and every instrument plays it, instead of
  // stamping its own shape on top: the kick sends a wave through the field from a point set by where it falls in the bar (so a
  // motif draws the same walk round the room every bar), the snare cracks its brightest veins in the accent colour, the hats
  // glint on its crests, the sub stirs and warps it. Each drop of the song takes the next field, so the drops escalate.
  const OUTRO_T = (() => { const q = song.sections[song.sections.length - 1]; return q && q.role === 'outro' && q.t1 - q.t0 >= 4 ? q.t0 : -1 })();
  // each song's looks come from its kit (shade.js KITS): six kits of six looks, none shared, the kit read from the song's character
  const kitName = kitOf(md), KIT = KITS[kitName]; song.kit = kitName;
  // how the kit's looks move with the drums (Lloyd 21:51 "vary the time scale"): 'kick' steps on every kick; 'half' takes a big step on
  // beats 1 and 3 and a small one on the off-beat kicks (half-time); 'bar' turns once a bar on the downbeat, the syncopated kicks
  // nudging it; 'flow' never steps, it streams, and the kicks are carried by the field's waves
  const KW = song.kicks.map(h => { const bi = barOf(h[0]), q = Math.round((h[0] - song.bars[bi]) / (song.per / 4)) & 15;
    return KIT.step === 'half' ? (q % 8 ? .1 : .42) : KIT.step === 'bar' ? (q === 0 ? .8 : q % 4 ? .14 : 0) : KIT.step === 'flow' ? 0 : .22 }),
    KE = KIT.step === 'bar' ? 7 : KIT.step === 'half' ? 13 : 25;
  const fieldMemo = new Map(), dropSecs = song.sections.map((q, i) => q.role === 'drop' ? i : -1).filter(i => i >= 0);
  const grooveN = si => song.sections.slice(0, si).filter(q => q.role === 'groove').length;   // the song's grooves take turns too
  function fieldOf(si, s, bassy, ph = 0) { const k = si + '|' + (bassy ? 1 : 0) + '|' + ph; let f = fieldMemo.get(k); if (f) return f;
    // a drop opens on its own peak look (the song's drops alternate drop1 / drop2); a long drop turns every 16 bars through the
    // kit's peak looks and its groove; each return of a look comes back grown (dev)
    const nameAt = (sj, pj) => { const q = song.sections[sj], nj = Math.max(0, dropSecs.indexOf(sj)); return q.role === 'drop' ? seq[(nj % 2 + pj) % 3] : (pj + grooveN(sj)) % 2 ? KIT.groove2 : KIT.groove };
    const n = Math.max(0, dropSecs.indexOf(si)), seq = [KIT.drop1, KIT.drop2, KIT.groove], name = nameAt(si, ph);   // a groove's 16-bar phrases answer each other: its groove look, then the kit's groove2 (one of its calm looks) made to dance
    let dev = [...fieldMemo.values()].filter(q => q.name === name).length;   // a look that comes back is developed, the way the music develops its motif
    if (KIT.grow) { dev = 0; song.sections.forEach((q, j) => { if (j > si || (q.role !== 'drop' && q.role !== 'groove')) return; const np = j < si ? Math.floor((q.t1 - q.t0 + .05 - 1e-6) / (64 * song.per)) + 1 : ph; for (let pj = 0; pj < np; pj++) if (nameAt(j, pj) === name) dev++ }) }   // counted in song order, so a seek gives the same look as playing through
    f = { name, fn: FIELDS[name], dense: Math.min(1, (s.esc || 0) * .5 + n * .25), dev: Math.min(3, dev) }; fieldMemo.set(k, f);
    plan.push({ t0: +s.t0.toFixed(1), role: s.role, cast: 'field', feels: s.feels.join(' '), job: 'lead', layer: bassy ? 'bass' : 'kick', motif: '-', fx: 'field ' + name }); return f }
  // the quiet sections' looks: the first opens on calm1, each next quiet section (12 s or longer) turns to the other calm look, so a
  // four-minute intro is told in chapters; a look that returns comes back grown (dev), and the outro closes on calm1
  const CALM = []; { let cur = 1, seen = { [KIT.calm1]: -1, [KIT.calm2]: -1 }, last = null;
    song.sections.forEach((q, i) => { if (q.role === 'drop' || q.role === 'groove') { CALM.push(null); return }
      if (q.role === 'outro') { if (last !== KIT.calm1) seen[KIT.calm1]++; last = KIT.calm1; CALM.push([KIT.calm1, Math.min(3, Math.max(1, seen[KIT.calm1]))]); return }
      if (last === null || q.t1 - q.t0 >= 12) { const nx = last === null ? KIT.calm1 : last === KIT.calm1 ? KIT.calm2 : KIT.calm1; if (nx !== last) { seen[nx]++; last = nx } }
      CALM.push([last, Math.min(3, Math.max(0, seen[last]))]);
      const P64 = 64 * song.per, d = q.t1 - q.t0, cp = Math.floor(d / P64), ce = cp > 0 && d - cp * P64 < 32 * song.per ? cp - 1 : cp;   // the look this section ends on (it turns every 16 bars inside): the next section starts on the other one
      if (ce % 2) last = last === KIT.calm1 ? KIT.calm2 : KIT.calm1 }) }
  const eMaxS = Math.max(...song.sections.map(q => q.e)), firstDrop = song.drops[0] ?? (song.sections.find(q => q.hi)?.t0 ?? song.dur * .3);
  // ---- the long climb (Lloyd 17:24 on Strobe: "with a long track like this with a long buildup it seemed to miss that slow build to
  // the top before the drop"). The analysis only marks the last bars before a drop as the build (Strobe: 4:10-4:25 of a 4:25 climb).
  // A climb is everything from the end of the previous drop (or the start) to the next drop, if it is longer than 40 s; across it
  // the ceiling rises steadily in brightness, speed and density and peaks on the drop. Quiet dips inside it still dip.
  const climbs = []; { let a = 0; for (const d of song.drops) { if (d - a > 40) climbs.push([a, d]); const ds = song.sections.find(q => q.t0 <= d + .5 && q.t1 > d + .5); a = ds ? ds.t1 : d + 30 } }
  const climbAt = t => { for (const [a, b] of climbs) if (t >= a && t < b) return (t - a) / (b - a); return -1 };
  let Mv = -1, Mt = -1;
  function master(t, s) { const en = s.e / (eMaxS || 1);
    let m = s.role === 'intro' ? .10 + .22 * Math.min(1, Math.pow(Math.max(0, t) / Math.max(1, firstDrop), 1.5))
      : s.role === 'drop' ? .75 + .25 * en : s.role === 'groove' ? .62 + .23 * en : s.role === 'breakdown' ? .3 + .2 * en
      : s.role === 'outro' ? .08 + .3 * Math.min(1, lv(song.energy, t) / (eMaxS || 1)) : .5;   // the outro follows the music down, it does not fade on a timer
    if (S.build > 0) m = Math.max(m, .32 + .45 * Math.pow(S.build, 1.5));
    if (S.climb >= 0 && !soft) m = Math.max(m, (.1 + .52 * Math.pow(S.climb, 1.3)) * (.55 + .45 * Math.min(1, en / .45)));   // the climb: steadily up to ~72% at the drop, dipping where the music dips
    if (soft) m = Math.max(m, .25 + .6 * en);   // a song without drums tells its arc in swells: follow its energy directly
    const dt = Mt < 0 || t < Mt || t - Mt > .5 ? 1e3 : t - Mt; Mt = t;
    Mv = Mv < 0 || dt > 100 || m > Mv + .3 ? m : Mv + (m - Mv) * (1 - Math.exp(-dt / 1.2)); return Mv }
  // ---- no flicker (Lloyd 14:25 on Strobe: "Sometimes the ceiling flashes/flickers"). Cause: thin lines sweeping at up to 3.6
  // room-widths a second skip across a dot grid, so each dot they cross lights for one frame and is gone (60 fps measured:
  // 45 single-frame flashes of 60-70 dots in Strobe's first drop with no drum under them). Every dot now rises at once (a hit
  // stays sharp) and falls over ~35 ms (90 ms smeared moving rings and lines into solid slabs), so motion leaves a short tail instead of blinking.
  const MEM = new Map(); let memDt = 1, memK = 0;
  // ---- a kit that grows (the trance kit; Joe 14 Dec on Strobe: "about five minutes of the same two things"): its quiet looks are
  // one story across each long climb. Every 16 bars the look turns (calm1 / calm2 in turn) and each turn comes back a stage further
  // on: more centres, mirrored, folded into a wheel, a heart beating in the middle. The build look steps every 8 bars. The second
  // climb starts where the first left off, and the outro brings calm1 back at its last stage. Returns [look, stage, hue step].
  const FK = new Map(); function fkey(key) { let f = FK.get(key); if (!f) { const [nm, g] = key.split('#'), fn = FIELDS[nm], gg = +(g || 0);
    f = g === undefined ? fn : (u, v, T, P) => { P.g = gg; return fn(u, v, T, P) }; FK.set(key, f) } return f }
  function growAt(t, isBuild) { const bi = barOf(t); let ci = -1, a = 0, b = 0; climbs.forEach(([x, y], i) => { if (t >= x && t < y) { ci = i; a = x; b = y } });
    if (ci < 0) { const s = S.sec, ph = Math.max(0, Math.floor((bi - barOf(s.t0)) / 16)); return [KIT.calm1, 6, .2 + .05 * ph] }   // the outro: the mesh at its last stage, in the cool blue of a memory
    const tb = Math.min(a + .75 * (b - a), ...song.builds.filter(([x]) => x >= a && x < b).map(([x]) => x)), ph0 = Math.floor((bi - barOf(a)) / 16), ph = ph0 > 0 && !isBuild && barOf(a) + ph0 * 16 + 8 > barOf(tb) ? ph0 - 1 : ph0, base = ci ? 4 : 0, hue = Math.min(.42, .065 * ph + (ci ? .22 : 0));   // teal round to hot pink, never past it: the green drop lands as its opposite   // a phrase under 8 bars before the build keeps the look before it
    if (isBuild) { const st = Math.max(0, Math.floor((bi - barOf(tb)) / 8)), g = Math.min(4, st + (ci ? 2 : 0)); return [KIT.build, g, hue, BUILD_HUE[g]] }   // the build heats up: hot pink, hot orange, gold, toward white
    const half = ci > 0 && ph === 0 && (bi - barOf(a)) % 16 >= 8 ? 1 : 0;   // a returning climb's first mesh grows again at its halfway bar
    return [ph % 2 ? KIT.calm2 : KIT.calm1, Math.min(ph % 2 ? 4 : 6, (ph >> 1) + base + half), hue + .04 * half] }
  const BUILD_HUE = [.94, .99, .03, .06, .085];   // absolute hues, saturated: a dim pink + orange pair read as olive (Joe 14 Dec)
  // ---- the lead motif's own figure (motiffx.js): one style per statement, chosen by where it falls; the brass-gold family is the
  // song's accent turned warm, its delay repeats cool toward the accent's opposite
  const MP = planMotif(song.motif, song), ML = [], mAcc = [0, 0, 0];
  const mPal = (() => { const w = [], c = [0, 0, 0]; for (let i = 0; i < 4; i++) { const o = [0, 0, 0]; hsl(.1 + (seed - .5) * .1 + i * .025 - (i === 3 ? .04 : 0), 1, i === 3 ? .62 : .55, o); w.push(o) } hsl(.58 + (seed - .5) * .1, .9, .55, c); return { warm: w, cold: c } })();
  song.motifPlan = MP; S.ML = ML;
  function frame(t) {
    { const d = S.t === undefined ? -1 : t - S.t; if (d < 0 || d > .25) { MEM.clear(); memK = 0 } else { memDt = d; memK = Math.exp(-d / .035) } }
    motifFrame(song.motif, MP, t, mPal, ML); S.mDuck = motifDuck(song.motif, MP, t);
    S.t = t; const secs = song.sections; let si = S.secI; if (secs[si].t0 > t || secs[si].t1 <= t) { si = secs.findIndex(s => t >= s.t0 && t < s.t1); if (si < 0) si = t < secs[0].t0 ? 0 : secs.length - 1 }
    S.secI = si; const s = secs[si]; S.sec = s; S.prog = Math.min(1, Math.max(0, (t - s.t0) / Math.max(1e-3, s.t1 - s.t0)));
    S.bass = lv(song.bass, t); S.pad = lv(song.pad, t);
    const bars = song.bars; if (barI >= bars.length || bars[barI] > t) barI = 0; while (barI + 1 < bars.length && bars[barI + 1] <= t) barI++;
    const root = song.barRoot[barI] ?? key, chordH = ((root - key + 12) % 12) / 12 * .14; { const dh = t - (S.hcT ?? -1e9); S.hueChord = dh < 0 || dh > .3 ? chordH : S.hueChord + (chordH - S.hueChord) * (1 - Math.exp(-dh / .2)); S.hcT = t }   // the chord loop shows as a colour loop; eased over ~0.2 s of song time, snapped on a seek
    const xf = Math.min(1, (t - s.t0) / (song.per * 2)), p = secs[si - 1] || s;
    const hA = p.hA + (s.hA - p.hA) * xf, hB = p.hB + (s.hB - p.hB) * xf, sat = Math.max(.85, p.sat + (s.sat - p.sat) * xf);   // saturated always: colours pop (Lloyd 20:15)
    S.hA0 = hA; S.hB0 = hB; S.sat0 = sat; hsl(hA + S.hueChord, sat, .5, S.A); hsl(hA + S.hueChord, sat, .28, S.Ad); hsl(hB, 1, .52, S.B); hsl(hA - accent * .55, .9, .6, S.L); hsl(hA + S.hueChord, sat, .5, S.P);
    S.build = 0; for (const [a, b] of song.builds) if (t >= a && t < b) S.build = (t - a) / (b - a);
    S.black = 0; S.dropA = -1; S.shA = -1; for (const d of song.drops) { const a = t - d; if (a >= -song.per * .5 && a < 0) S.black = 1; if (a >= 0 && a < 3) S.dropA = a; if (a >= 0 && a < 7) S.shA = a }
    // the ending: the outro opens with one last slow shell, so the song closes on a designed finish, not a fade to black (Joe 13 Dec)
    { const oT = OUTRO_T; S.shEnd = 0; if (S.shA < 0 && oT >= 0 && t >= oT && t < oT + 7) { S.shA = t - oT; S.shEnd = 1 } }
    let g = 0; for (const [a, b] of song.gaps) if (t >= a && t < b) g = Math.min(1, (t - a) / .12, (b - t) / .08); S.gap = g;
    S.role = g > .5 ? 'gap' : S.build > 0 ? 'build' : s.role;
    S.climb = s.role === 'drop' ? -1 : s.role === 'groove' ? .5 : s.role === 'intro' || s.role === 'breakdown' ? Math.max(0, climbAt(t)) : climbAt(t);   // a quiet intro still gets a clear, deliberate look (Joe 13 Dec: near-black intros)
    S.M = master(t, s);
    // the climb's level is measured, not hoped for: the mean of every dot last frame is held to a rising target, so whatever the
    // shapes are, the climb rises steadily and stays under the drop that ends it
    { const raw = S.aN ? S.aL / S.aN / Math.sqrt(Math.max(.05, S.gain || 1)) : 0; S.mS = S.aN ? S.aL / S.aN : 0; S.aL = 0; S.aN = 0; const eTop = S.eTop || (S.eTop = Math.max(.3, ...song.sections.map(q => q.e))), eRel = Math.min(1, Math.max(s.e / eTop, lv(song.energy, t) / eTop)), tgt = (.09 + .035 * Math.pow(Math.max(0, S.climb), 1.4)) * (.6 + 1.4 * eRel * eRel);   // perceived units: ends near half the drop; a dim passage is lifted up to 3x so it is never too dark to see, every drop is lifted to full (Lloyd 21:51: "during the drop or peak ... full brightness") and a groove sits under it, so the drop is the punch
      const jump = S.gT === undefined || Math.abs(t - S.gT) > .5, eN = Math.min(1, lv(song.energy, t) / eTop), tA = (.06 + .15 * Math.pow(eN, 1.4)) * (s.role === 'drop' ? 1.15 : s.role === 'intro' || s.role === 'breakdown' ? .8 + .2 * Math.max(0, S.climb) : 1) * (s.role === 'outro' ? 1 + .9 * Math.min(1, eN / .08) : 1) * (KIT.grow && S.cfName === KIT.build ? 1.5 : 1),   // one rule for every part (14 Dec): the light follows how loud the music is now, a drop a step above, a lead-in a step below
        want = jump && S.gain !== undefined ? S.gain : raw < 1e-4 || S.black ? 1 : Math.min(8, Math.max(.5, (Math.max(tA, tgt * .6) / raw) ** 2)), gd = Mt < 0 ? 1 : 1 - Math.exp(-Math.min(.25, Math.abs(t - (S.gT ?? t))) / .4); S.gT = t;
      S.gain = S.gain === undefined || Math.abs(want - S.gain) > .9 ? want : S.gain + (want - S.gain) * gd } S.cut = (S.fo || 0) > .5 ? .06 : Math.max(.06, .2 * (1 - S.M));   // a field sets its own black; the cut is for the stamped shapes   // a floor even in a drop: a faint full-ceiling tint is a wash, never a picture
    S.sil = 0; for (const [a, b] of song.silences) if (t > a - .03 && t < b + .03) { const cut = s.hi && b - a < 2.5;
      S.sil = cut ? Math.min(1, (t - a + .03) / .05, (b + .03 - t) / .03) : Math.min(b - a > 2.5 ? 1 : .85, (t - a) / 1.2) * Math.min(1, (b + .03 - t) / .03) }   // a long true silence (the song's end) goes fully dark
    if (S.sil >= 1) S.role = 'silence';
    // who speaks now: the passage's cast; a build or a gap inside it takes over the ground; drums gone in a drop hand the lead to the melody
    const c = (CAST[S.role === 'gap' || S.role === 'silence' ? s.role : S.role] || CAST[s.role] || [null, null, null]).slice();
    if (S.role === 'gap') { c[0] = null; c[1] = null; c[2] = 'gap' } if (S.role === 'silence') c[0] = c[1] = c[2] = null;
    // in a drop or groove the lead goes to whoever is actually playing in the last 2 bars: drums if 3+ kicks, else the melody if
    // 3+ notes, else the bass (Dream Dog 2:21-2:25: two weak kicks and a few chops over a full sub; the ceiling went black)
    S.bassLead = 0;
    if ((s.role === 'drop' || s.role === 'groove') && !soft && S.role !== 'build' && S.role !== 'gap') { let nk = 0, nn = 0; const w = song.per * 8;
      for (const k of song.kicks) { if (k[0] > t) break; if (t - k[0] < w && k[1] * Math.sqrt(lv(song.bass, k[0] + .03)) > .3) nk++ }
      for (const nt of song.notes) { if (nt[0] > t) break; if (t - nt[0] < w) nn++ }
      if (nk < 3) { c[1] = null; c[0] = nn >= 3 ? 'note' : null; if (S.bass > .3) S.bassLead = 1 } }   // drums sparse: the sub is the weight the ear hears, its bed swells under whatever leads
    S.hook = (c[1] === 'snare') && !!song.hookShow?.[barI]; if (S.hook) c[1] = null;   // a known hook coming back takes the answer's place
    if (c[0] && !S.bassLead && (s.role === 'drop' || s.role === 'groove')) c[2] = null;   // one lead, one quiet answer, nothing under them (Lloyd 14:17 "When too many patterns and colours are layered ... it just washes out"; 14:28 the bass bed tinted the whole ceiling)
    S.fld = null;
    if (!soft && (s.role === 'drop' || s.role === 'groove') && S.role !== 'build' && S.role !== 'silence') {
      S.fld = fieldOf(si, s, s.role !== 'drop' && !!S.bassLead, Math.floor(Math.max(0, t - s.t0 + .05) / (64 * song.per)));   // a long drop turns to the next field every 16 bars, on the downbeat
      c[0] = c[1] = c[2] = null }
    if (!soft) { c[0] = c[1] = null; if (c[2] !== 'gap') c[2] = null }   // no stock shapes: every sound has its own element below (Lloyd 19:00 "random animations played on top")
    // the climb's field under the lead: calm curtains, then moving water, then the tunnel pulling everything to the centre, each faster
    // and brighter than the last; it takes the ground's place so there are still only two layers
    S.cf = null; if (!S.fld && !soft && S.role !== 'silence' && S.role !== 'gap') {   // every quiet part has its look: the intro opens on calm1, the middle's quiet is calm2,
      // the last quarter of a long climb and every build turn to the build look, the outro brings calm1 back grown
      const cl = CALM[si], cp0 = Math.floor(Math.max(0, t - s.t0 + .05) / (64 * song.per)), te = Math.min(s.t1, ...climbs.filter(([a, b]) => t >= a && t < b).map(([a, b]) => a + .75 * (b - a)), ...song.builds.filter(([a]) => a > s.t0 && a < s.t1).map(([a]) => a)), cph = cp0 > 0 && te - s.t0 - cp0 * 64 * song.per < 32 * song.per ? cp0 - 1 : cp0,   // a phrase shorter than 8 bars before the section (or its build) ends keeps the look before it
        alt = cl && s.role !== 'outro' && cph % 2 ? (cl[0] === KIT.calm1 ? KIT.calm2 : KIT.calm1) : null;   // a quiet section longer than 16 bars turns to the other calm look and back, grown
      S.cf = S.build > 0 || (S.climb > .75 && s.role !== 'outro') ? KIT.build : alt || (cl ? cl[0] : KIT.calm2); S.cDev = S.cf === KIT.build ? (t > firstDrop ? 1 : 0) : Math.min(3, (cl ? cl[1] : 0) + (cph >> 1)); c[2] = null;
      if (KIT.grow) { const gr = growAt(t, S.cf === KIT.build); S.cf = gr[0] + '#' + gr[1]; S.cDev = 0; S.hOt = gr[2]; S.hAbs = gr[3] } }
    S.cfName = S.cf ? S.cf.split('#')[0] : null;
    castNow = c; S.cast = c;
    const dt = lastT < 0 || t < lastT || t - lastT > .3 ? 1e3 : t - lastT, kk = 1 - Math.exp(-dt / (song.per * .25)); lastT = t;
    // the climb's two colours are neighbours on the wheel that travel together (a far pair mixed to olive at the dim end)
    if (KIT.grow) {   // the trance kit's colour journey: the climb walks round the wheel a step every 16 bars, a drop look that comes back comes back in a new colour
      // the build's hue is absolute, reached the short way round
      let ht = S.fld ? -.085 * (S.fld.dev || 0) : S.cf ? S.hOt || 0 : S.hO || 0; if (!S.fld && S.cf && S.hAbs !== undefined) { ht = S.hAbs - S.hA0; const ref = S.hO ?? ht; ht -= Math.round(ht - ref) } S.hO = dt > 100 || S.hO === undefined ? ht : S.hO + (ht - S.hO) * (1 - Math.exp(-dt / (4 * song.per)));
      const warm = !S.fld && S.cf && S.hAbs !== undefined, hA = S.hA0 + S.hO, hB = S.cf && !S.fld ? hA + (warm ? -.035 : .16 - .23 * Math.min(1, Math.max(0, (S.hO - .25) / .12))) : S.hB0 + S.hO * .6, sat = warm ? 1 : S.sat0, hc = warm ? 0 : S.hueChord;   // past violet the pair closes to near neighbours; the build is one hot colour and its shade
      hsl(hA + hc, sat, .5, S.A); hsl(hA + hc, sat, .28, S.Ad); hsl(hB, 1, .52, S.B);
      if (warm && S.build > 0) { const w = .5 * Math.pow(S.build, 1.5); for (const C of [S.A, S.B]) for (let i = 0; i < 3; i++) C[i] += (1 - C[i]) * w }   // white heat in the last bars before the drop
      hsl(hA - accent * .55, .9, .6, S.L); hsl(hA + S.hueChord, sat, .5, S.P) }
    ON.lead += ((c[0] ? 1 : 0) - ON.lead) * kk; ON.answer += ((c[1] ? .4 : 0) - ON.answer) * kk;   // the answer is quiet support, under the lead
    ON.ground += ((c[2] ? 1 : 0) - ON.ground) * kk; S.bl = (S.bl || 0) + (S.bassLead - (S.bl || 0)) * (1 - Math.exp(-dt / song.per)); S.on = ON;
    { const bp = song.bassP ? song.bassP[Math.min(song.bassP.length - 1, Math.max(0, Math.round(t * song.F)))] : NaN, k = dt > 100 ? 1 : 1 - Math.exp(-dt / .04);
      if (bp === bp) { const tg = .55 - 1.1 * Math.min(1, Math.max(0, (bp - bLo) / (bHi - bLo))); S.bv = S.bv === undefined || dt > 100 ? tg : S.bv + (tg - S.bv) * k; S.bLv = (S.bLv || 0) + (S.bass - (S.bLv || 0)) * k }
      else S.bLv = dt > .25 || dt < 0 ? 0 : (S.bLv || 0) * (1 - k * .5);   // after a seek no ghost of the old bass line
      S.bOn = 0; for (const h of recent(song.bassNotes || [], 'bn', t, .4)) S.bOn = Math.max(S.bOn, Math.exp(-(t - h[0]) * 7)) }
    // SINGER (melody / vocal): every note drawn in the kit's own way (melPix below); [age, pitch 0..1, strength, note index]
    { const M = S.mel || (S.mel = []); M.length = 0; for (const h of recent(song.notes, 'mel', t, 2.4)) M.push(t - h[0], ((h[3] - key + 12) % 12) / 11, Math.min(1, h[1]), h[2]);
      if (KIT.melody === 'comet') { const C = S.cm || (S.cm = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, e: 0, tr: [], tt: -1 });   // a comet springing from note to note, its trail the tune's shape
        if (dt > 100) { C.tr.length = 0; C.tt = -1 } let e = 0;
        if (M.length) { const p = M[1], an = -1.9 + p * 3.8; C.tx = .72 * Math.cos(an); C.ty = .78 * Math.sin(an) } for (let i = 0; i < M.length; i += 4) e = Math.max(e, M[i + 2] * Math.exp(-M[i] * 1.1)); C.e = e;
        const stp = 1 / 120; let tt = C.tt < 0 || dt > 100 ? t : C.tt; while (tt + stp <= t) { const w = 7, ax = (C.tx - C.x) * w * w - 2 * w * C.vx, ay = (C.ty - C.y) * w * w - 2 * w * C.vy; C.vx += ax * stp; C.vy += ay * stp; C.x += C.vx * stp; C.y += C.vy * stp; tt += stp;
          if (!C.tr.length || tt - C.tr[C.tr.length - 1][2] >= 1 / 30) C.tr.push([C.x, C.y, tt, e]) } C.tt = tt; while (C.tr.length && t - C.tr[0][2] > 1.4) C.tr.shift() } }
    // HEARTBEAT (kick): a thin ring sent out from the middle on each kick, its strength from the kick and the bass under it
    // PACE: the drums' speed right now (squared, so double-time drums read as about twice the motion); every drift clock runs on it, and a drop always runs faster than the song's usual pace
    { const pt = Math.min(2.5, Math.max(s.role === 'drop' ? 1.4 : .4, (song.pace?.[barOf(t)] ?? 1) ** 2)); S.pc = dt > 100 || S.pc === undefined ? pt : S.pc + (pt - S.pc) * (1 - Math.exp(-dt / (2 * song.per))) }
    { const er = Math.min(1, s.e / (S.eTop || (S.eTop = Math.max(.3, ...song.sections.map(q => q.e))))); S.eRel = dt > 100 || S.eRel === undefined ? er : S.eRel + (er - S.eRel) * (1 - Math.exp(-dt / (2 * song.per))) }
    S.calm = (s.role === 'intro' || s.role === 'breakdown' || s.role === 'outro') && S.pc < 1.1; S.hbL = S.calm ? 4 * song.per : song.per;
    S.hb = 0; S.hbA = -1; { let lk = -1e9; for (const h of recent(S.calm ? DK : song.kicks, S.calm ? 'hbb' : 'hb', t, S.calm ? 4 * song.per : .7)) { if (h[0] - lk < .6 * song.per) continue; lk = h[0]; const a = t - h[0], st = Math.min(1, h[1] * Math.sqrt(lv(song.bass, h[0] + .03)) * 1.3), e = st * (a < .025 ? a / .025 : Math.exp(-(a - .025) * 4 * song.per / S.hbL)); if (e > S.hb) { S.hb = e; S.hbA = a; S.hbT = h[0] } } }
    // each 8-bar phrase the pulse moves to a new place and colour, so a long groove reads as verses, not one loop
    { const ph = Math.floor(Math.max(0, t - (song.beats[0] || 0) + .05) / (32 * song.per)), P5 = [[0, 0], [-.42, -.38], [.42, .36], [-.38, .42], [.4, -.4]]; S.hbX = P5[ph % 5][0]; S.hbY = P5[ph % 5][1]; S.hbC = ph % 2 ? S.B : S.A }
    // CLAP (snare / clap): a spray of sparks at its own spot on the ceiling, opening and fading over half a second; each clap lands somewhere new
    S.cl = []; for (const h of recent(song.snares, 'cl', t, .7)) if (h[1] > .25) S.cl.push(t - h[0], Math.min(1, h[1]), h[2]);
    // SHELL (the drop): the stage goes black for half a beat, then one slow shell like the car's arrival, the drop revealed behind it
    S.sh = !soft ? S.shA : -1;
    S.cfo = S.shA >= 0 ? 0 : (S.cfo || 0) + ((S.cf ? 1 : 0) - (S.cfo || 0)) * kk;   // the drop is a cut: the climb does not linger into it
    if (S.cf) { if (S.cf !== S.cfN) { S.cfP = S.cfN; S.cfN = S.cf; S.cfX = 0 } S.cfX = Math.min(1, (S.cfX ?? 1) + (dt > 100 ? 1 : dt / 4)) }   // 4 s crossfade from one field to the next
    if (S.cfo > .01) { const p = Math.max(0, S.climb); S.Tc = dt > 100 || S.Tc === undefined ? t / song.per * .08 : S.Tc + dt / song.per * (.12 + .6 * p * p) * S.pc + dt * (S.cK || 0) * 1.2;   // a slow drift, and each kick pushes it on a step: the climb moves with the music, never holds
      // paced in beats, not seconds (Lloyd 19:08)
      S.Pc = S.Pc || {}; S.Pc.warp = S.bass; S.Pc.dense = p; S.Pc.open = 0; S.Pc.dev = S.cDev || 0;
      // the share of the ceiling the climb lights is set by the climb, not by which field it is: 3% at the start, 20% at the drop
      { const cov = Math.max(S.sec.role === 'outro' ? .3 : 0, .18 + .14 * Math.pow(p, 1.2) + .12 * (S.eRel || 0) ** 2), q = S.cQ || (S.cQ = new Float32Array(64)), th = S.cTh || (S.cTh = {}); for (const nm of [S.cfN, S.cfP]) { if (!nm) continue; let i = 0;
        const fn = fkey(nm); for (let jj = 0; jj < 8; jj++) for (let ii = 0; ii < 8; ii++) q[i++] = fn((ii + .5) / 4 - 1, (jj + .5) / 4 - 1, S.Tc, S.Pc).k; q.sort(); th[nm] = Math.min(.95, Math.max(.1, q[Math.min(63, Math.floor((1 - cov) * 64))])) } }
      S.cK = 0; if (S.calm) { for (const h of recent(DK, 'ckb', t, 1.5)) S.cK = Math.max(S.cK, Math.min(1, h[1]) * 1.6 * Math.exp(-(t - h[0]) * 2.2)) } else for (const h of recent(song.kicks, 'ck', t, .5)) S.cK = Math.max(S.cK, Math.min(1, h[1]) * Math.exp(-(t - h[0]) * 8)) }   // calm: one slow push a bar; busy: a push a kick
    // the shaker and the hats as twinkling (Lloyd 17:26: "a rattling shaker sound ... to me that would be presented as twinkling"):
    // every hat or shaker hit lights a fresh random scatter of single dots that fade fast; the busier the hats, the more stars
    { let n = 0, e = 0, ix = 0; for (const h of recent(song.hats, 'tw', t, .5)) { n++; const v = Math.min(1, h[1]) * Math.exp(-(t - h[0]) * 14); if (v > e) { e = v; ix = h[2] } }
      S.twE = e; S.twI = ix; S.twD = Math.min(.07, .01 + .008 * n) }
    S.fo = (S.fo || 0) + ((S.fld ? 1 : 0) - (S.fo || 0)) * kk; if (S.fld) S.fl = S.fld;
    if (S.fo > .01 && S.fl) { const P = S.P2 || (S.P2 = {});
      S.T = dt > 100 || S.T === undefined ? t / song.per * .04 : S.T + dt / song.per * .04 * S.pc;   // a slow drift counted in beats; the kicks step it
      { const ks = song.kicks; let i = S.kI ?? 0; if (dt > 100 || i > ks.length || (i > 0 && ks[i - 1][0] > t)) { i = 0; S.Tk = 0 } while (i < ks.length && ks[i][0] <= t) { S.Tk = (S.Tk || 0) + KW[i] * Math.min(1, ks[i][1]) * Math.sqrt(S.pc || 1); i++ } S.kI = i;
        let ease = 0; for (const h of recent(song.kicks, 'fe', t, 1)) ease += KW[h[2]] * Math.min(1, h[1]) * Math.exp(-(t - h[0]) * KE); S.Te = S.T * (KIT.step === 'flow' ? 4 : 1) + (S.Tk || 0) - ease }   // each kick moves the pattern one step, eased over ~40 ms, so it moves on the beat
      P.warp = S.bass; P.dense = S.fl.dense; P.dev = S.fl.dev || 0; P.open = S.dropA >= 0 ? Math.exp(-S.dropA * 1.2) : 0;
      // the drop always fills the ceiling: whatever field it is, about 35% of it carries light (a sparse field lowers its own cut, a dense one raises it: black stays part of the picture)
      { const q = S.fQ || (S.fQ = new Float32Array(64)); let i = 0; for (let jj = 0; jj < 8; jj++) for (let ii = 0; ii < 8; ii++) q[i++] = S.fl.fn((ii + .5) / 4 - 1, (jj + .5) / 4 - 1, S.Te ?? S.T, P).k; q.sort(); S.fTh = Math.max(.04, Math.min(.55, q[Math.floor(.65 * 64)])) } P.open = S.dropA >= 0 ? Math.exp(-S.dropA * 1.2) : 0;
      const shk = S.shk || (S.shk = []); shk.length = 0;
      for (const h of recent(song.kicks, 'fk', t, .9)) { const a = t - h[0], st = h[1] * Math.sqrt(lv(song.bass, h[0] + .03)); if (st < .15) continue;
        const bi = barOf(h[0]), q = Math.round((h[0] - song.bars[bi]) / (song.per / 4)) & 15, mo = motifOf('kick', h[0]), ang = q / 16 * 6.2832 - 1.5708 + padAng, rad = .3 + .12 * (mo % 3);
        shk.push(Math.cos(ang) * rad, Math.sin(ang) * rad, a, Math.min(1, st * (q % 4 ? 1.4 : 1))) }   // a kick off the beat hits harder: the syncopation is what the eye should catch (Lloyd 22:25, Wash Over)
      for (const h of recent(song.snares, 'fo', t, .9)) { const bi = barOf(h[0]), q = Math.round((h[0] - song.bars[bi]) / (song.per / 4)) & 15; if (!(q % 4) || h[1] < .3) continue;   // and so does an off-beat snare: its own wave from its own place
        const ang = q / 16 * 6.2832 + 1.5708 + padAng; shk.push(Math.cos(ang) * .35, Math.sin(ang) * .35, t - h[0], Math.min(1, h[1] * 1.1)) }
      S.sn = 0; for (const h of recent(song.snares, 'fs', t, .6)) S.sn = Math.max(S.sn, Math.min(1, h[1]) * Math.exp(-(t - h[0]) * 6));
      S.ht = 0; S.hix = 0; for (const h of recent(song.hats, 'fh', t, .2)) { const e = Math.min(1, h[1]) * Math.exp(-(t - h[0]) * 18); if (e > S.ht) { S.ht = e; S.hix = h[2] } } }
    let pi = S.pasI ?? 0; if (!(passages[pi] && passages[pi].t0 <= t && t < passages[pi].t1)) { pi = passages.findIndex(q => t >= q.t0 && t < q.t1); if (pi < 0) pi = t < passages[0].t0 ? 0 : passages.length - 1 } S.pasI = pi;
    const ps = passages[pi], sE = S.role === 'build' || S.role === 'gap' ? asMoment(ps, pi, S.role) : ps, kE = sE._k || pi; S.passage = ps;
    S.melo = c[0] === 'note' || c[1] === 'note'; if (c[0] === 'note') c[0] = null; if (c[1] === 'note') c[1] = null;   // the melody is drawn by its roll, never by a stock shape
    S.phr = null; if ((c[0] === 'kick' || c[0] === 'note') && !(soft && c[0] === 'kick')) { const ph = phraseAt(phrases[c[0]], t); if (ph) S.phr = { ph, g: pickG(c[0], 'lead', ph.motif, sE, kE) } }
    for (const j of ['lead', 'answer']) { pool.push(...evs[j]); gather(j, j === 'lead' && S.phr ? null : c[j === 'lead' ? 0 : 1], t, kE, sE) }
    // the ground: a bed for the passage, its level from its own layer
    S.groundF = null;   // the stock ground shapes are retired (the arch in every outro belonged to no sound, Joe 13 Dec)
    const G = S.G || (S.G = { ...E0 }); G.t = t; G.A = S.A; G.B = S.B; G.W = S.W; G.L = S.L; G.Ad = S.Ad; G.esc = s.esc || 0; G.p = ((root * 7) % 12) / 12;
    G.lv = c[2] === 'pad' ? S.pad : c[2] === 'bass' ? S.bass : 1; G.prog = S.role === 'build' ? S.build : S.role === 'gap' ? g : s.role === 'outro' ? S.prog : 0;
    { const div = song.per / (S.build > .75 ? 4 : S.build > .5 ? 2 : 1), b0 = song.beats[0] || 0, ph = ((t - b0) % div + div) % div; G.pulses = [ph, ph + div, ph + 2 * div].filter(a => a < .6); G.beat = Math.exp(-ph * 8) }
    for (const e of evs.lead.concat(evs.answer)) { e.A = S.A; e.B = S.B; e.W = S.W; e.L = S.L; e.Ad = S.Ad }
    S.dropF = !soft ? null : S.dropA >= 0 ? pick('drop', 'moment', 0, passages.find(q => q.si === si && q.a === s.a) || ps, passages.findIndex(q => q.si === si && q.a === s.a)) : null;
    if (S.dropF) { const D = S.D || (S.D = { ...E0 }); D.t = t; D.A = S.A; D.B = S.B; D.W = S.W; D.L = S.L; D.Ad = S.Ad; D.prog = S.dropA / 3 }
    return S;
  }
  // one ceiling dot. u across, v along the room, both -1..1; writes linear RGB into out. Black unless a speaker of this passage
  // draws here.
  let R = 0, Gc = 0, Bl = 0, kAll = 1; const O = { add: (c, k) => { if (k > .002) { R += c[0] * k * kAll; Gc += c[1] * k * kAll; Bl += c[2] * k * kAll } } };
  const _f = [0, 0, 0];
  function fieldPix(u, v, x, z, gate = 1) { const F = S.fl.fn(u, v, S.Te, S.P2); const th = S.fTh ?? .3; if (F.k < th) return; const k = Math.pow((F.k - th) / (1 - th), 2.2);   // only the field's crests light: black is most of it
    const sh = S.shk; let w = 0, p = 0;
    for (let i = 0; i < sh.length; i += 4) { const dx = u - sh[i], dy = v - sh[i + 1], d = Math.sqrt(dx * dx + dy * dy), a = sh[i + 2], st = sh[i + 3], rr = d - a * 8;
      w += st * (Math.exp(-rr * rr / .03) * Math.exp(-a * 6) + Math.exp(-d * d / .12) * Math.exp(-a * 9)); p = Math.max(p, st * Math.exp(-a * 9)) }   // on the hit, not after it: the whole field lifts at once, the wave crosses the room in ~0.2 s (Lloyd 17:13 "Timing is off": a 2.6/s wave lit most dots 130-235 ms after the kick)
    const base = S.bl > .5 ? .25 + .9 * S.bass : .45 + .35 * S.bass;   // between kicks only a faint trace; each kick's wave is what lights it
    const L = 1.8 * k * (base + 1.5 * p + 1.0 * w + .6 * S.P2.open) * S.fo * gate * (1 - .65 * (S.gap || 0)), sn = S.sn * k * k * k * .9 * S.fo * gate;
    const tm = Math.min(1, Math.min(1, Math.max(0, (F.tone - .55) / .3)) * .55 + S.sn * k * k);   // the field's own high tone, and the snare cracking its brightest veins, in the accent
    _f[0] = S.A[0] + (S.B[0] - S.A[0]) * tm; _f[1] = S.A[1] + (S.B[1] - S.A[1]) * tm; _f[2] = S.A[2] + (S.B[2] - S.A[2]) * tm; O.add(_f, L + sn);
    if (L > .8) O.add(S.W, (L - .8) * .6);   // a white-hot core only where the wave meets a vein
    if (S.ht > .05 && k > .55 && h2(Math.round(x * 997) + S.hix * 131, Math.round(z * 997)) < .1) O.add(S.W, S.ht * .7 * S.fo * gate) }
  function climbPix(u, v) { const p = Math.max(0, S.climb), lvl = (.5 + .5 * Math.pow(p, 1.3) + .3 * (S.eRel || 0) ** 2) * S.cfo * (1 + .7 * S.cK) * (S.sec.role === 'outro' ? 1.6 : 1) * (KIT.grow && S.cfName === KIT.build ? 1.35 : 1);   // the outro's look fills the room and carries while the music plays (Joe 14 Dec: dim corner scraps); true silence still goes dark
    const one = (name, w) => { if (w < .01 || !name) return; const F = fkey(name)(u, v, S.Tc, S.Pc), th = S.cTh?.[name] ?? .3; if (F.k <= th) return; const k = Math.pow((F.k - th) / (1 - th), 1.6) * w;
      const tm = KIT.grow ? (F.tone > .5 ? Math.min(1, .55 + .1 * (S.Pc.g || 0)) : 0) : Math.min(1, Math.max(0, (F.tone - .6) / .3)) * .4; _f[0] = S.A[0] + (S.B[0] - S.A[0]) * tm; _f[1] = S.A[1] + (S.B[1] - S.A[1]) * tm; _f[2] = S.A[2] + (S.B[2] - S.A[2]) * tm; O.add(_f, k * lvl) };
    const x = S.cfX ?? 1; one(S.cfN, x); if (x < 1) one(S.cfP, 1 - x) }
  // the melody, drawn the kit's way: bubbles rising (water), a spark burst per note (joy), dashes streaking along the room (grit),
  // a column falling in the note's lane (digital), one comet tracing the tune (dream), rings opening round a circle of pitches (trance)
  const MEL = KIT.melody;
  function melPix(u, v) { const M = S.mel; let k = 0;
    if (MEL === 'comet') { const C = S.cm, T = C.tr; for (let i = 1; i < T.length; i++) { const [x0, y0, t0] = T[i - 1], [x1, y1, , e1] = T[i], ex = x1 - x0, ey = y1 - y0, L2 = ex * ex + ey * ey + 1e-9, q = Math.max(0, Math.min(1, ((u - x0) * ex + (v - y0) * ey) / L2)), px = x0 + ex * q - u, py = y0 + ey * q - v, age = S.t - t0;
        k = Math.max(k, ln(Math.sqrt(px * px + py * py), .04) * (.25 + e1) * Math.max(0, 1 - age / 1.4) ** 1.5) }
      const d = Math.hypot(u - C.x, v - C.y); return k + C.e * (1.3 * ln(d, .06) + .5 * ln(d, .14)) }
    for (let i = 0; i < M.length; i += 4) { const a = M[i], p = M[i + 1], st = M[i + 2], id = M[i + 3], hA = h2(id, 5), hB = h2(id, 6), att = a < .03 ? a / .03 : 1;
      if (MEL === 'bubbles') { const cx = -.75 + 1.5 * hA, cy = .7 - 1.4 * p - a * .28, rad = .07 + .09 * Math.min(1, a * 1.5), d = Math.hypot(u - cx, v - cy); k += st * att * Math.exp(-a * 1.3) * 1.3 * (ln(d - rad, .04) + .7 * ln(d, .045) * Math.exp(-a * 5)) }
      else if (MEL === 'sparks') { const cx = -.8 + 1.6 * p, cy = (hB - .5) * 1.1, reach = .42 * (1 - Math.exp(-a * 4)), fade = Math.exp(-a * 2) * st * att * 1.4; if (Math.abs(u - cx) > .6 || Math.abs(v - cy) > .7) continue;
        k += fade * 1.4 * ln(Math.hypot(u - cx, v - cy), .06) * Math.exp(-a * 10);
        for (let j = 0; j < 7; j++) { const an = j / 7 * TAU + hA * TAU, sx = cx + Math.cos(an) * reach, sy = cy + Math.sin(an) * reach + a * a * .22; k += fade * ln(Math.hypot(u - sx, v - sy), .055) * (.7 + .3 * Math.sin(a * 40 + j * 2)) } }
      else if (MEL === 'dashes') { const y = .8 - 1.6 * p, dir = hA > .5 ? 1 : -1, head = dir * (-1.15 + a * 2.8), s0 = (head - u) * dir; if (s0 < 0 || s0 > .5) continue; k += st * att * ln(v - y, .035) * (1 - s0 / .5) * Math.exp(-a * 1.1) * 1.2 }
      else if (MEL === 'columns') { const x = -.85 + 1.7 * p, hy = -1.05 + a * 1.7, s0 = hy - v; if (s0 < -.08 || s0 > .65) continue; const fade = st * att * Math.exp(-a * .9); k += fade * ln(u - x, .035) * Math.pow(Math.max(0, 1 - s0 / .65), 1.5) + fade * .8 * ln(Math.hypot(u - x, v - hy), .05) }
      else { const an = p * TAU + S.t / song.per * .03, cx = .55 * Math.cos(an), cy = .55 * Math.sin(an), r = .04 + .5 * (1 - Math.exp(-a * 2.4)); k += st * att * ln(Math.hypot(u - cx, v - cy) - r, .03) * Math.exp(-a * 1.6) * 1.1 } }
    return k }
  function pix(u, v, x, z, out) {
    R = 0; Gc = 0; Bl = 0;
    if (S.groundF && ON.ground > .01) { kAll = ON.ground * (1 + 2.5 * (S.bl || 0)) * S.M * .5; S.groundF.fn(u, v, S.G, O) }
    // the last stretch of a climb: the tunnel leads, the melody's shapes step back
    if (ON.lead > .01) { kAll = ON.lead * (S.cfName === 'tunnel' ? .4 : 1); if (S.phr) drawPhrase(u, v, S.phr.ph, S.phr.g.path, S.phr.g.res, S.t, S.phr.ph.hits === undefined ? S.A : (castNow[0] === 'note' ? S.L : S.A), S.B, O.add); else for (const e of evs.lead) e.f.fn(u, v, e, O) }
    if (ON.answer > .01) { kAll = ON.answer; for (const e of evs.answer) e.f.fn(u, v, e, O) }
    let gate = 1; if (S.sh >= 0) { const a = S.sh, d = Math.sqrt(u * u + v * v), Rr = S.shEnd ? 1.15 * (1 - Math.exp(-a * .4)) : 1.7 * (1 - Math.exp(-a * .55)), q = (d - Rr) / .08, fade = Math.pow(1 - a / 7, 1.6),
        sp = h2(Math.round(x * 997), Math.round(z * 997)), tw = .5 + .5 * Math.sin(S.t / song.per * Math.PI * (2 + Math.floor(sp * 3) * 2) + sp * 40), gl = sp < .3 && tw > .7 ? (tw - .7) / .3 : 0;   // only some dots are glitter, and they catch the light in turn: with the light trail, every dot twinkling read as a solid disc
      gate = Math.min(1, Math.max(0, (Rr - d) / .35));   // the drop's own look returns behind the ring
      const e = (Math.exp(-q * q) * (.35 + gl * 1.2) + (d < Rr ? Math.exp(-(Rr - d) * 6) * gl * .8 : 0)) * fade * (S.shEnd ? 1.6 / (.35 + .65 * S.M) : 1.6), wh = Math.max(0, 1 - a * 1.4);   // the closing shell is not dimmed by the quiet outro, and it stays on the ceiling (slower, smaller) to glitter out
      kAll = 1; _f[0] = S.A[0] + (1 - S.A[0]) * wh; _f[1] = S.A[1] + (1 - S.A[1]) * wh; _f[2] = S.A[2] + (1 - S.A[2]) * wh; O.add(_f, e) }
    // the kick hops side to side, one side per beat
    if (S.hb > .02 && !S.black) { const hop = Math.round(((S.hbT || 0) - (song.beats[0] || 0)) / song.per) % 2 ? .3 : -.3, hu = u - (S.hbX * .5 + hop), hv = v - S.hbY, au = Math.abs(hu), av = Math.abs(hv), d = KIT.kick === 1 ? Math.max(au, av) : KIT.kick === 2 ? (au + av) * .72 : KIT.kick === 3 ? Math.max(au * .866 + av * .5, av) : Math.sqrt(hu * hu + hv * hv), rOf = a => .08 + (S.calm ? .75 : .5) * Math.pow(Math.min(1, Math.max(0, a) / S.hbL), .7), r = rOf(S.hbA), r1 = rOf(S.hbA - 1 / 30), dd = d < r1 ? r1 - d : d > r ? d - r : 0, q = dd / .03 / Math.sqrt(.03 / (.03 + r - r1)); kAll = 1; O.add(S.hbC, S.hb * (Math.exp(-q * q) * Math.sqrt(.03 / (.03 + r - r1)) + .35 * Math.exp(-d * d / .006)) * (S.fo > .5 ? .45 : .9) * gate) }   // the kick: a thin ring sent out from the middle and a small core, one per beat, like a pulse on a monitor; it takes the whole beat to open, so it never flashes past
    if (S.cl.length && !S.black) { kAll = 1; const C = S.cl; for (let i = 0; i < C.length; i += 3) { const a = C[i], st = C[i + 1];
        { const id = C[i + 2], cu = (h2(id, 7) - .5) * 1.1, cv = (h2(id, 13) - .5) * 1.1, du = u - cu, dv = v - cv, d = Math.sqrt(du * du + dv * dv), rr = .1 + .3 * (1 - Math.exp(-a * 5));
          if (d < rr) { const hk = h2(Math.round(x * 997) + id * 31, Math.round(z * 997)); if (hk < .09) O.add(S.B, st * 1.4 * (a < .02 ? a / .02 : Math.exp(-(a - .02) * 5)) * (1 - d / rr) * gate) } } } }
    if (S.fo > .01 && S.fl) { kAll = 1; fieldPix(u, v, x, z, gate) }
    if (S.bLv > .05 && !S.black && S.fo < .5) { const dv = v - S.bv, w = .014 + .014 * S.bLv, bd = Math.pow(.5 + .5 * Math.sin(u * 16 - S.t / song.per * Math.PI), 4); kAll = 1; O.add(S.B, Math.exp(-dv * dv / (w * w)) * S.bLv * (.35 + .9 * S.bOn) * (.25 + .75 * bd)) }   // the bass line: a thin string of beads whose place along the room is its pitch, the beads flowing one step per beat
    if (S.mel.length || (S.cm && S.cm.tr.length)) { kAll = S.fo > .5 ? .7 : 1; O.add(S.L, melPix(u, v)) }
    if (S.twE > .03 && !(S.fo > .5) && !S.black) { const hk = h2(Math.round(x * 997) + S.twI * 7919, Math.round(z * 997) - S.twI * 31); if (hk < S.twD) { kAll = 1; O.add(S.W, S.twE * (.5 + .5 * hk / S.twD) * .8) } }
    kAll = 1; if (S.hook && !(S.fo > .5)) constellation(u, v, O.add, 1);
    if (S.cut > .005) { const mx = Math.max(R, Gc, Bl); const f = mx > S.cut ? (mx - S.cut) / mx : 0; R *= f; Gc *= f; Bl *= f }   // cut on the shape's own level, before the arc dims it
    // the arc carries everything: a quiet start is dim, the drop is full
    const o = (1 - S.black) * (.35 + .65 * S.M); R *= o; Gc *= o; Bl *= o;
    { const ce = .2 + 1.1 * S.M, mx = Math.max(R, Gc, Bl); if (mx > ce * .5) { const f = ce * (1 - Math.exp(-mx / ce)) / mx; R *= f; Gc *= f; Bl *= f } }   // a ceiling that rises with the arc: no single shape outshines the moment it is in
    if (S.cfo > .01) { kAll = o; climbPix(u, v); kAll = 1 }   // after the cut: the climb's own level is the design
    if (S.dropF) S.dropF.fn(u, v, S.D, O);
    if (S.mDuck > 0) { const d = 1 - .55 * S.mDuck; R *= d; Gc *= d; Bl *= d }   // the motif speaks: the rest steps back
    if (ML.length && !S.black) { mAcc[0] = mAcc[1] = mAcc[2] = 0; motifPix(u, v, ML, mAcc); R += mAcc[0]; Gc += mAcc[1]; Bl += mAcc[2] }
    const q = 1 - (S.sil || 0); R *= q; Gc *= q; Bl *= q;
    if (S.gain !== 1) { R *= S.gain; Gc *= S.gain; Bl *= S.gain } S.aL += Math.sqrt(.2126 * R + .7152 * Gc + .0722 * Bl); S.aN++;   // perceived: many medium dots read brighter than a few hot ones
    if (memK > 0 && !S.black && !(S.sil >= 1)) { const key = Math.round(x * 997) * 65537 + Math.round(z * 997); let m = MEM.get(key); if (!m) { m = [0, 0, 0]; MEM.set(key, m) }
      R = Math.max(R, m[0] * memK); Gc = Math.max(Gc, m[1] * memK); Bl = Math.max(Bl, m[2] * memK); m[0] = R; m[1] = Gc; m[2] = Bl }
    else if (MEM.size) { const m = MEM.get(Math.round(x * 997) * 65537 + Math.round(z * 997)); if (m) { m[0] = R; m[1] = Gc; m[2] = Bl } }
    out.setRGB(R, Gc, Bl);
  }
  function status() { return ((soft && ROLE_SOFT[S.role]) || ROLE_WORD[S.role] || '') + ' · ' + Math.round(song.bpm) + ' BPM' }
  return { frame, pix, status, S, song };
}

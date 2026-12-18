// Flicker and per-sound detail of a whole generated show, measured on the rendered 44 x 34 panel at playback frame rate
// (Lloyd 2026-12-18 "High frequency flashing is bad. Unless it's a strobe effect intentionally" and "we have lost so much
// detail in the visual representation of the music"). Display curve as director/preview.mjs.
//  flicker: per light, the luminance minus its own 0.25 s running mean; the mean size of that fast part over lit lights,
//           relative to the mean lit luminance. A glide scores near 0, a figure that pops on every hit scores high.
//  flashes: per light, rise-and-fall swings of 0.12+ luminance (hysteresis); the share of lit light-seconds that carry 3 or
//           more such flashes in one second (the photosensitive line).
//  detail:  per onset of each sound (kick, snare, hat, note) heard alone (no other family within 70 ms; hats ignored for the others), the lights that rise
//           by 0.08+ more than the panel's mean rise, from 30 ms before to 60 ms after; visible = 4+ lights. Where: the centroid of that rise per family.
import { direct } from '../director/director.mjs';
import { sheetFromSong } from '../mus/cues.js';
import fs from 'fs';
export const W = 44, H = 34;
const F32 = ['pace', 'bassP', 'hat', 'bass', 'pad', 'energy', 'bright'];
export function loadSong(file) {
  const s = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const k of F32) if (s[k]) s[k] = Float32Array.from(s[k], v => v === null ? NaN : v);
  return s;
}
const lum = o => { const v = o.map(x => Math.sqrt(Math.max(0, x) / (Math.max(0, x) + .44))); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2] };
export function renderAt(sh, t, out) {
  sh.frame(t); const o = [0, 0, 0];
  for (let j = 0, n = 0; j < H; j++) for (let i = 0; i < W; i++, n++) { o[0] = o[1] = o[2] = 0; sh.add((i + .5) / 22 - 1, (j + .5) / 17 - 1, o); out[n] = lum(o) }
  return out;
}
export function measure(s, { fps = 60, from = 0, to = s.dur, show } = {}) {
  const sh = show || direct(sheetFromSong(s), 0, s), N = Math.floor((to - from) * fps), P = W * H;
  const L = new Float32Array(N * P), tmp = new Float32Array(P);
  for (let f = 0; f < N; f++) { renderAt(sh, from + f / fps, tmp); L.set(tmp, f * P) }
  const energy = t => { const v = s.energy[Math.min(s.energy.length - 1, Math.floor(t * s.F))]; return Number.isNaN(v) ? 0 : v };
  const e = Array.from({ length: N }, (_, f) => energy(from + f / fps));
  const cutLoud = e.slice().sort((a, b) => b - a)[Math.floor(N / 10)] ?? 1;
  const half = Math.round(fps * .125);
  let fastAll = 0, litAll = 0, nAll = 0, fastLoud = 0, litLoud = 0, nLoud = 0;
  const flashSec = new Uint16Array(Math.ceil(N / fps) * P);
  for (let p = 0; p < P; p++) {
    let run = 0; const at = f => L[f * P + p];
    for (let f = 0; f < Math.min(N, half); f++) run += at(f);
    let hi = -1, lo = 2, dir = 0;
    for (let f = 0; f < N; f++) {
      const a = f - half - 1, b = f + half; if (b < N) run += at(b); if (a >= 0) run -= at(a);
      const cnt = Math.min(N - 1, f + half) - Math.max(0, f - half) + 1, v = at(f), mean = run / cnt;
      if (mean > .06 || v > .06) { const fast = Math.abs(v - mean); fastAll += fast; litAll += v; nAll++; if (e[f] >= cutLoud) { fastLoud += fast; litLoud += v; nLoud++ } }
      // rise-and-fall swings with hysteresis .12
      if (dir >= 0) { hi = Math.max(hi, v); if (hi - v >= .12) { if (dir > 0) flashSec[Math.floor(f / fps) * P + p]++; dir = -1; lo = v } else if (dir === 0 && v - lo >= .12) dir = 1; lo = Math.min(lo, v) }
      else { lo = Math.min(lo, v); if (v - lo >= .12) { dir = 1; hi = v } }
    }
  }
  // the whole panel: its mean luminance per frame (what reads as the room flashing), its fast part and its flashes
  const G = new Float64Array(N);
  for (let f = 0; f < N; f++) { let g = 0; for (let p = 0; p < P; p++) g += L[f * P + p]; G[f] = g / P }
  let gFast = 0, gSum = 0, gFastLoud = 0, gSumLoud = 0, gRun = 0;
  for (let f = 0; f < Math.min(N, half); f++) gRun += G[f];
  for (let f = 0; f < N; f++) { const a = f - half - 1, b = f + half; if (b < N) gRun += G[b]; if (a >= 0) gRun -= G[a];
    const cnt = Math.min(N - 1, f + half) - Math.max(0, f - half) + 1, m = gRun / cnt, d = Math.abs(G[f] - m);
    gFast += d; gSum += G[f]; if (e[f] >= cutLoud) { gFastLoud += d; gSumLoud += G[f] } }
  // a flash of the room: a rise then a fall of 15 % of the running level or more; seconds with 3+ of them
  const gFl = new Uint16Array(Math.ceil(N / fps)); { let hi = 0, lo = 9, dir = 0;
    for (let f = 0; f < N; f++) { const v = G[f], th = .15 * Math.max(.02, hi);
      if (dir >= 0) { hi = Math.max(hi, v); if (hi - v >= th) { if (dir > 0) gFl[Math.floor(f / fps)]++; dir = -1; lo = v } else if (dir === 0 && v - lo >= .15 * Math.max(.02, v)) dir = 1; lo = Math.min(lo, v) }
      else { lo = Math.min(lo, v); if (v - lo >= .15 * Math.max(.02, v)) { dir = 1; hi = v } } } }
  const roomFlashSec = gFl.filter(x => x >= 3).length, roomFlashes = gFl.reduce((a, b) => a + b, 0);
  let bad = 0, litSec = 0;
  const S = Math.ceil(N / fps);
  for (let sec = 0; sec < S; sec++) for (let p = 0; p < P; p++) {
    let m = 0; for (let f = sec * fps; f < Math.min(N, (sec + 1) * fps); f++) m = Math.max(m, L[f * P + p]);
    if (m > .12) { litSec++; if (flashSec[sec * P + p] >= 3) bad++ } }
  // detail per sound
  const fam = { kick: s.kicks.map(x => x[0]), snare: s.snares.map(x => x[0]), hat: s.hats.map(x => x[0]), note: s.notes.map(x => x[0]) };
  const all = Object.entries(fam).flatMap(([k, ts]) => ts.map(t => [t, k])).sort((a, b) => a[0] - b[0]);
  const detail = {};
  for (const k in fam) detail[k] = { n: 0, vis: 0, loudN: 0, loudVis: 0, ex: new Float64Array(P), lex: new Float64Array(P), sizes: [] };
  for (let i = 0; i < all.length; i++) {
    const [t, k] = all[i];
    if (t < from + .05 || t > to - .1) continue;
    // heard alone: no other family within 70 ms; a hat (a small dot on the top edge) does not hide a kick, snare or note,
    // and a snare almost always lands with one, so for those only kick, snare and note count as another family
    const other = j => j >= 0 && j < all.length && Math.abs(all[j][0] - t) < .07 && all[j][1] !== k && (k === 'hat' || all[j][1] !== 'hat');
    let near = false; for (let j = i - 1; j >= 0 && all[j][0] > t - .07; j--) near ||= other(j); for (let j = i + 1; j < all.length && all[j][0] < t + .07; j++) near ||= other(j);
    if (near) continue;
    const f0 = Math.round((t - .03 - from) * fps), f1 = Math.round((t + .06 - from) * fps), c0 = Math.round((t - .15 - from) * fps), c1 = Math.round((t - .06 - from) * fps);
    if (c0 < 0) continue;
    if (f0 < 0 || f1 >= N) continue;
    // a rise of its own: above the whole panel's mean rise (a glide of the room is not an answer of one sound)
    // the hit's own rise: each light's rise over the 90 ms around the onset minus its rise over the 90 ms just before it (the
    // figure's own motion and the room's glide rise in both); visible = 4+ lights rise .08 more than they were already moving
    let rise = 0, ex = new Float64Array(P);
    for (let p = 0; p < P; p++) ex[p] = (L[f1 * P + p] - L[f0 * P + p]) - Math.max(0, L[c1 * P + p] - L[c0 * P + p]);
    for (let p = 0; p < P; p++) if (ex[p] > .08) rise++;
    const D = detail[k], loud = energy(t) >= cutLoud; D.n++; if (loud) D.loudN++;
    for (let p = 0; p < P; p++) { D.ex[p] += ex[p]; if (loud) D.lex[p] += ex[p] }
    if (rise >= 4) { D.vis++; D.sizes.push(rise); if (loud) D.loudVis++ }
  }
  const centre = m => { let x = 0, y = 0, w = 0; for (let p = 0; p < P; p++) if (m[p] > 0) { x += (p % W) * m[p]; y += ((p / W) | 0) * m[p]; w += m[p] } return w ? [+(x / w).toFixed(1), +(y / w).toFixed(1)] : null };
  for (const k in detail) { const D = detail[k]; D.visible = D.n ? D.vis / D.n : null; D.loudVisible = D.loudN ? D.loudVis / D.loudN : null; D.at = centre(D.ex); D.loudAt = centre(D.lex); const z = D.sizes.sort((a, b) => a - b); D.size = z.length ? z[z.length >> 1] : null; for (const q of ['ex', 'lex', 'sizes']) delete D[q] }
  return { frames: N, fps, room: gFast / Math.max(1e-9, gSum), roomLoud: gFastLoud / Math.max(1e-9, gSumLoud), roomFlashesPerMin: +(roomFlashes / (N / fps) * 60).toFixed(1), roomFlashSec, flicker: fastAll / Math.max(1e-9, litAll), flickerLoud: fastLoud / Math.max(1e-9, litLoud), flashShare: bad / Math.max(1, litSec), detail, cutLoud };
}
if (process.argv[1] && process.argv[1].endsWith('flicker-metrics.mjs')) {
  const BENCH = (process.env.BENCH_DIR || 'C:/Users/Lloyd Gibbs/Claude Projects/lotron-garage-benchmark').replace(/\/?$/, '/');
  const ids = process.argv.slice(2).filter(a => !a.startsWith('--'));
  const fps = +(process.argv.find(a => a.startsWith('--fps='))?.slice(6) || 60);
  for (const id of ids.length ? ids : ['dd', 'ih', 'wo', 'rb', 'uw']) {
    const t0 = Date.now(), r = measure(loadSong(BENCH + 'analysis/' + id + '.json'), { fps });
    console.log(JSON.stringify({ id, s: Math.round((Date.now() - t0) / 1000), ...r }));
  }
}

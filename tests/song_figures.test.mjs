// Other songs must not draw Dream Dog's figures (Lloyd 2026-12-17: "the other songs can't look like dream dog either").
// Colour alone was not enough: every song drew the same figure family (the V line, two bars, a ring, a diamond, a petal
// crown). This renders whole shows on the 44 x 34 ceiling at 1 frame a second and compares what the outlines are made of,
// colour-blind (stroke direction, symmetry order, where the light sits, proportions): see familyDistance below.
// Fixtures live outside the shipped site (nothing per-song is shipped): the song analyses in <benchmark>/analysis and the
// hand-made Dream Dog score in <benchmark>/director + cues. BENCH_DIR overrides the folder.
//   node --test tests/song_figures.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'fs'; import { pathToFileURL } from 'url';
import { direct } from '../director/director.mjs';
import { sheetFromSong } from '../mus/cues.js';
const BENCH = (process.env.BENCH_DIR || 'C:/Users/Lloyd Gibbs/Claude Projects/lotron-garage-benchmark').replace(/\/?$/, '/');
const W = 44, H = 34, F32 = ['pace', 'bassP', 'hat', 'bass', 'pad', 'energy', 'bright'];
function song(id) {
  const s = JSON.parse(fs.readFileSync(BENCH + 'analysis/' + id + '.json', 'utf8'));
  for (const k of F32) if (s[k]) s[k] = Float32Array.from(s[k], v => v === null ? NaN : v);
  return s;
}
// one frame a second, each pixel as the panel shows it (display curve of director/preview.mjs), luminance only
function frames(player, dur) {
  const out = [], rgb = [0, 0, 0];
  for (let t = 0; t < dur; t++) { player.frame(t); const Y = new Float32Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { rgb[0] = rgb[1] = rgb[2] = 0; player.add((i + .5) / 22 - 1, (j + .5) / 17 - 1, rgb);
      const v = rgb.map(x => Math.sqrt(Math.max(0, x) / (Math.max(0, x) + .44))); Y[j * W + i] = .2126 * v[0] + .7152 * v[1] + .0722 * v[2] }
    out.push(Y) }
  return out;
}
// a show's figure family, pooled over the song: O stroke direction (12 bins), K symmetry order (angular harmonics 1..8 of
// the lit area), R lit area over 8 rings from the centre, X proportions (width:height x fill of the bounding box, 5 x 5)
function signature(F) {
  const O = new Float64Array(12), K = new Float64Array(8), R = new Float64Array(8), X = new Float64Array(25);
  for (const Y of F) { let c = 0; for (const y of Y) if (y > .18) c++; if (c < W * H * .03) continue;
    const re = new Float64Array(9), im = new Float64Array(9); let x0 = W, x1 = 0, y0 = H, y1 = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = y * W + x;
      if (x > 0 && y > 0 && x < W - 1 && y < H - 1) { const gx = Y[k + 1] - Y[k - 1], gy = Y[k + W] - Y[k - W], m = Math.hypot(gx, gy);
        if (m > .05) O[Math.min(11, Math.floor((Math.atan2(gy, gx) + Math.PI) % Math.PI / Math.PI * 12))] += m }
      if (Y[k] > .18) { const u = (x + .5) / 22 - 1, v = (y + .5) / 17 - 1, th = Math.atan2(v, u);
        for (let h = 1; h <= 8; h++) { re[h] += Math.cos(h * th); im[h] += Math.sin(h * th) }
        R[Math.min(7, Math.floor(Math.hypot(u, v) / 1.42 * 8))]++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) } }
    const amp = []; for (let h = 1; h <= 8; h++) amp.push(Math.hypot(re[h], im[h]) / c); const as = amp.reduce((a, b) => a + b) || 1; amp.forEach((a, h) => K[h] += a / as);
    const w = x1 - x0 + 1, hh = y1 - y0 + 1, asp = Math.log2((w / 44) / (hh / 34));
    X[Math.min(4, Math.max(0, Math.floor((asp + 1.25) / .5))) * 5 + Math.min(4, Math.floor(c / (w * hh) * 5))]++ }
  const norm = a => { const s = a.reduce((x, y) => x + y, 0) || 1; return Array.from(a, x => x / s) };
  return { O: norm(O), K: norm(K), R: norm(R), X: norm(X) };
}
const overlap = (a, b) => 1 - a.reduce((s, x, i) => s + Math.min(x, b[i]), 0);
const familyDistance = (a, b) => (overlap(a.O, b.O) + overlap(a.K, b.K) + overlap(a.R, b.R) + overlap(a.X, b.X)) / 4;
const generated = id => { const s = song(id); return signature(frames(direct(sheetFromSong(s), 0, s), s.dur)) };
async function hand() {
  const sheet = JSON.parse(fs.readFileSync(BENCH + 'cues/dd.json', 'utf8'));
  const { play } = await import(pathToFileURL(BENCH + 'director/smooth.mjs').href);
  const { score, levels } = await import(pathToFileURL(BENCH + 'director/score.mjs').href);
  return signature(frames(play(sheet, score, levels), sheet.dur));
}
const OTHERS = ['ih', 'wo', 'rb', 'uw'];
// a machine without the benchmark folder skips (as tests/motif.test.mjs does without its audio) and says so
const skip = ['dd', ...OTHERS].every(id => fs.existsSync(BENCH + 'analysis/' + id + '.json')) && fs.existsSync(BENCH + 'cues/dd.json') ? false : 'fixtures not on this machine: ' + BENCH;
// Before this change (one shared figure family): hand Dream Dog vs these songs 0.14 .. 0.17, generated Dream Dog vs them
// 0.11 .. 0.16. Hand Dream Dog vs its own generated show was 0.06.
test('no other song draws the hand-made Dream Dog show\'s figures', { skip }, async () => {
  const H0 = await hand(), near = [];
  for (const id of OTHERS) { const d = familyDistance(H0, generated(id)); if (d < .19) near.push(id + ' ' + d.toFixed(3)) }
  assert.deepEqual(near, [], 'shows drawn from the hand Dream Dog figure family:\n' + near.join('\n'));
});
test('no other song draws the generated Dream Dog show\'s figures', { skip }, () => {
  const D = generated('dd'), near = [];
  for (const id of OTHERS) { const d = familyDistance(D, generated(id)); if (d < .13) near.push(id + ' ' + d.toFixed(3)) }
  assert.deepEqual(near, [], 'shows drawn from the generated Dream Dog figure family:\n' + near.join('\n'));
});

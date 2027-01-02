// Loud passages stay simple (Lloyd 2026-12-17: the generated show must match the quality of the hand-made Dream Dog show).
// A song's fold repeats its figure round the panel. balance() held the fold to the plain figure's light, not its area, so on
// a loud passage the repeats filled the room with a busy coloured filigree: the loudest 10 % of Dream Dog's frames lit 54 %
// of the panel (median), the hand show 40 %. This renders the loudest 10 % of every fixture song's frames at 10 fps, as the
// panel shows them (display curve of director/preview.mjs), and fails when they light too much of the panel.
//   lit share of a frame = pixels with luminance > .18 / all pixels
// A dark ceiling has no filigree either, and no white and no pieces: all three loud tests passed on a show that had gone
// black in the loud parts of two songs (2027-01-02), so a loud frame must light something too.
// Before the area ceiling: dd median 0.54 / 90th percentile 0.67, uw 0.46 / 0.60. Hand dd: 0.40 / 0.53.
// Fixtures live outside the shipped site (as tests/loud_calm.test.mjs); BENCH_DIR overrides the folder.
//   node --test tests/loud_simple.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'fs';
import { direct } from '../director/director.mjs';
import { sheetFromSong } from '../mus/cues.js';
const BENCH = (process.env.BENCH_DIR || 'C:/Users/Lloyd Gibbs/Claude Projects/lotron-garage-benchmark').replace(/\/?$/, '/');
const W = 44, H = 34, F32 = ['pace', 'bassP', 'hat', 'bass', 'pad', 'energy', 'bright'], SONGS = ['dd', 'ih', 'wo', 'rb', 'uw'];
const skip = SONGS.every(id => fs.existsSync(BENCH + 'analysis/' + id + '.json')) ? false : 'fixtures not on this machine: ' + BENCH;
function song(id) {
  const s = JSON.parse(fs.readFileSync(BENCH + 'analysis/' + id + '.json', 'utf8'));
  for (const k of F32) if (s[k]) s[k] = Float32Array.from(s[k], v => v === null ? NaN : v);
  return s;
}
const q = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(p * (s.length - 1))] };
export function loudLit(s) {
  const sh = direct(sheetFromSong(s), 0, s), N = Math.floor(s.dur * 10), o = [0, 0, 0];
  const e = Array.from({ length: N }, (_, i) => { const v = s.energy[Math.min(s.energy.length - 1, Math.floor(i / 10 * s.F))]; return Number.isNaN(v) ? 0 : v });
  const loud = new Set(e.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, Math.max(1, Math.floor(N / 10))).map(x => x[1]));
  const out = [];
  for (let f = 0; f < N; f++) { sh.frame(f / 10); if (!loud.has(f)) continue; let l = 0;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { o[0] = o[1] = o[2] = 0; sh.add((i + .5) / 22 - 1, (j + .5) / 17 - 1, o);
      const v = o.map(x => Math.sqrt(Math.max(0, x) / (Math.max(0, x) + .44))); if (.2126 * v[0] + .7152 * v[1] + .0722 * v[2] > .18) l++ }
    out.push(l / (W * H)) }
  return out;
}
test('loud frames never fill the panel with filigree', { skip }, () => {
  const bad = [];
  for (const id of SONGS) { const L = loudLit(song(id)), med = q(L, .5), p90 = q(L, .9);
    if (med < .08 || med > .47 || p90 > .65) bad.push(`${id}: lit median ${med.toFixed(3)}, p90 ${p90.toFixed(3)}`) }
  assert.deepEqual(bad, [], 'loud frames lit too much of the panel (or went dark):\n' + bad.join('\n'));
});

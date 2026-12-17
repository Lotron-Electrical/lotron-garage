// Loud passages stay clean (Lloyd 2026-12-17: the generated show must match the quality of the hand-made Dream Dog show).
// A drum crest used to whiten every lit pixel, so a loud passage (a strong kick on every beat) turned a folded figure into a
// dense white lace. The hand show keeps its loud frames coloured: white on at most about a third of the light (90th
// percentile 0.34 over its loudest 10 % of frames). This renders the loudest 10 % of every fixture song's frames at 10 fps,
// as the panel shows them (display curve of director/preview.mjs), and fails on white lace.
//   white share of a frame = lit pixels (luminance > .18) that read white (saturation < .3, luminance > .45) / lit pixels
//   lace frame             = white share > .5 (most of the figure's light is white)
// Fixtures live outside the shipped site (as tests/song_figures.test.mjs); BENCH_DIR overrides the folder.
//   node --test tests/loud_calm.test.mjs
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
export function loudWhite(s) {
  const sh = direct(sheetFromSong(s), 0, s), N = Math.floor(s.dur * 10), o = [0, 0, 0];
  const e = Array.from({ length: N }, (_, i) => { const v = s.energy[Math.min(s.energy.length - 1, Math.floor(i / 10 * s.F))]; return Number.isNaN(v) ? 0 : v });
  const idx = e.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, Math.max(1, Math.floor(N / 10))).map(x => x[1]);
  return idx.map(f => { sh.frame(f / 10); let w = 0, l = 0;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { o[0] = o[1] = o[2] = 0; sh.add((i + .5) / 22 - 1, (j + .5) / 17 - 1, o);
      const v = o.map(x => Math.round(255 * Math.sqrt(Math.max(0, x) / (Math.max(0, x) + .44))) / 255), Y = .2126 * v[0] + .7152 * v[1] + .0722 * v[2];
      if (Y > .18) { l++; const mx = Math.max(...v), mn = Math.min(...v); if ((mx - mn) / mx < .3 && Y > .45) w++ } }
    return l ? w / l : 0 });
}
// Before this change: white 90th percentile 0.44 .. 0.82 and 9 .. 19 % lace frames (white share > .5) per song. Hand show: 0.34.
test('loud frames never fill with white lace', { skip }, () => {
  const bad = [];
  for (const id of SONGS) { const Wh = loudWhite(song(id)), lace = Wh.filter(x => x > .5).length / Wh.length, p90 = q(Wh, .9);
    if (lace > .03 || p90 > .4) bad.push(`${id}: lace frames ${(100 * lace).toFixed(1)} %, white p90 ${p90.toFixed(2)}`) }
  assert.deepEqual(bad, [], 'loud frames filled with white:\n' + bad.join('\n'));
});

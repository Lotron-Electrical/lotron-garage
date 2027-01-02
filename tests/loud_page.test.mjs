// The three loud limits (loud_calm, loud_simple, loud_bold) on what the live page plays. Those tests read an analysis saved on
// 17 Dec 2026; the page has since learned to hear more (voices, resonances, tone edges), so it draws other figures from the same
// song. On 2027-01-02 two songs flooded white and one of his own tracks broke into pieces on the page, unseen by all three.
// Fixtures: page-analysis/<id>.bin, v8-serialised output of director/recording.mjs analyseRecording. After a
// change to what recording.mjs hears, make them again: node tools/analyser/page_analysis.mjs <song.mp3> <id>.bin. Only loud frames are
// drawn: a frame is a pure function of time. BENCH_DIR overrides the folder.
//   node --test tests/loud_page.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'fs'; import v8 from 'v8';
import { direct } from '../director/director.mjs';
import { sheetFromSong } from '../mus/cues.js';
const DIR = (process.env.BENCH_DIR || 'C:/Users/Lloyd Gibbs/Claude Projects/lotron-garage-benchmark').replace(/\/?$/, '/') + 'page-analysis/';
const W = 44, H = 34, SONGS = ['dd', 'ih', 'wo', 'rb', 'uw', 't1', 't5', 't7'];
const q = (a, p) => a.slice().sort((x, y) => x - y)[Math.floor(p * (a.length - 1))];
const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]], N4 = N8.slice(0, 4);
// lit shapes plus enclosed gaps of 3+ lights, as tests/loud_bold.test.mjs counts them
function pieces(L) {
  const seen = new Uint8Array(W * H); let count = 0;
  for (let p = 0; p < W * H; p++) if (!seen[p]) {
    const lit = L[p], st = [p]; seen[p] = 1; let n = 0, edge = false;
    while (st.length) { const c = st.pop(), x = c % W, y = (c / W) | 0; n++; if (!x || !y || x === W - 1 || y === H - 1) edge = true;
      for (const [dx, dy] of lit ? N4 : N8) { const a = x + dx, b = y + dy, r = b * W + a; if (a < 0 || b < 0 || a >= W || b >= H || seen[r] || L[r] !== lit) continue; seen[r] = 1; st.push(r) } }
    if (n >= 3 && (lit || !edge)) count++ }
  return count;
}
for (const id of SONGS) test(`${id}: loud frames on the page keep their colour, stay simple and bold, and stay lit`, { skip: fs.existsSync(DIR + id + '.bin') ? false : 'fixture not on this machine: ' + DIR + id + '.bin' }, () => {
  const s = v8.deserialize(fs.readFileSync(DIR + id + '.bin')), sh = direct(sheetFromSong(s), 0, s), N = Math.floor(s.dur * 10), o = [0, 0, 0], white = [], lit = [], cut = [];
  const loud = Array.from({ length: N }, (_, i) => [s.energy[Math.min(s.energy.length - 1, Math.floor(i / 10 * s.F))] || 0, i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, Math.max(1, Math.floor(N / 10)));
  for (const [, f] of loud) { sh.frame(f / 10); const L = new Uint8Array(W * H); let n = 0, w = 0;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { o[0] = o[1] = o[2] = 0; sh.add((i + .5) / 22 - 1, (j + .5) / 17 - 1, o);
      const v = o.map(x => Math.sqrt(Math.max(0, x) / (Math.max(0, x) + .44))), Y = .2126 * v[0] + .7152 * v[1] + .0722 * v[2];
      if (Y > .18) { L[j * W + i] = 1; n++; const hi = Math.max(...v); if ((hi - Math.min(...v)) / hi < .3 && Y > .45) w++ } }
    white.push(n ? w / n : 0); lit.push(n / (W * H)); cut.push(pieces(L)) }
  const lace = white.filter(x => x > .5).length / white.length, bad = [];
  if (lace > .03 || q(white, .9) > .4) bad.push(`white: ${(100 * lace).toFixed(1)} % of frames, p90 ${q(white, .9).toFixed(2)}`);
  if (q(lit, .5) < .08 || q(lit, .5) > .47 || q(lit, .9) > .65) bad.push(`lit: median ${q(lit, .5).toFixed(3)}, p90 ${q(lit, .9).toFixed(3)}`);
  if (q(cut, .5) > 6 || q(cut, .9) > 10) bad.push(`pieces: median ${q(cut, .5)}, p90 ${q(cut, .9)}`);
  assert.deepEqual(bad, []);
});

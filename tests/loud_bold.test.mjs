// Loud passages are a few bold shapes (Lloyd 2026-12-17 "So that means it didn't meet my brief that I asked for": the generated
// show must match the hand-made Dream Dog show, whose loud frames are a few bold bands). The earlier loud tests measured lit
// share and white share only, so a tangle of thin strokes passed once it was drawn smaller. This counts, per loud frame, the
// pieces a viewer has to read on the 44 x 34 panel:
//   shapes = 4-connected lit regions of 3+ lights (luminance > .18 after the display curve of director/preview.mjs)
//   gaps   = 8-connected dark regions of 3+ lights enclosed by the figure (not touching the panel edge)
// over the loudest 10 % of each whole song at 10 fps. Hand show (Dream Dog): median 6 pieces, 90th percentile 10.
// Before (e99fbd3): dd 8 / 16, ih 9 / 18, uw 7 / 20. Fixtures as tests/loud_simple.test.mjs; BENCH_DIR overrides.
//   node --test tests/loud_bold.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'fs';
import { direct } from '../director/director.mjs';
import { sheetFromSong } from '../mus/cues.js';
const BENCH = (process.env.BENCH_DIR || 'C:/Users/Lloyd Gibbs/Claude Projects/lotron-garage-benchmark').replace(/\/?$/, '/');
const W = 44, H = 34, F32 = ['pace', 'bassP', 'hat', 'bass', 'pad', 'energy', 'bright'], SONGS = ['dd', 'ih', 'wo', 'rb', 'uw'];
const HAND = { med: 6, p90: 10 };
const skip = SONGS.every(id => fs.existsSync(BENCH + 'analysis/' + id + '.json')) ? false : 'fixtures not on this machine: ' + BENCH;
function song(id) {
  const s = JSON.parse(fs.readFileSync(BENCH + 'analysis/' + id + '.json', 'utf8'));
  for (const k of F32) if (s[k]) s[k] = Float32Array.from(s[k], v => v === null ? NaN : v);
  return s;
}
const q = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(p * (s.length - 1))] };
export function pieces(L) {
  const seen = new Uint8Array(W * H); let shapes = 0, gaps = 0;
  const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]], N4 = N8.slice(0, 4);
  const fill = (s, lit, nb) => { const st = [s]; seen[s] = 1; let n = 0, edge = false;
    while (st.length) { const p = st.pop(), x = p % W, y = (p / W) | 0; n++; if (!x || !y || x === W - 1 || y === H - 1) edge = true;
      for (const [dx, dy] of nb) { const a = x + dx, b = y + dy; if (a < 0 || b < 0 || a >= W || b >= H) continue; const r = b * W + a;
        if (!seen[r] && L[r] === lit) { seen[r] = 1; st.push(r) } } }
    return [n, edge] };
  for (let p = 0; p < W * H; p++) if (!seen[p]) {
    if (L[p]) { if (fill(p, 1, N4)[0] >= 3) shapes++ } else { const [n, e] = fill(p, 0, N8); if (!e && n >= 3) gaps++ } }
  return shapes + gaps;
}
export function loudPieces(s) {
  const sh = direct(sheetFromSong(s), 0, s), N = Math.floor(s.dur * 10), o = [0, 0, 0];
  const e = Array.from({ length: N }, (_, i) => { const v = s.energy[Math.min(s.energy.length - 1, Math.floor(i / 10 * s.F))]; return Number.isNaN(v) ? 0 : v });
  const loud = new Set(e.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, Math.max(1, Math.floor(N / 10))).map(x => x[1]));
  const out = [];
  for (let f = 0; f < N; f++) { sh.frame(f / 10); if (!loud.has(f)) continue; const L = new Uint8Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { o[0] = o[1] = o[2] = 0; sh.add((i + .5) / 22 - 1, (j + .5) / 17 - 1, o);
      const v = o.map(x => Math.sqrt(Math.max(0, x) / (Math.max(0, x) + .44))); if (.2126 * v[0] + .7152 * v[1] + .0722 * v[2] > .18) L[j * W + i] = 1 }
    out.push(pieces(L)) }
  return out;
}
test('loud frames are a few bold shapes, no more pieces than the hand show', { skip }, () => {
  const bad = [];
  for (const id of SONGS) { const P = loudPieces(song(id)), med = q(P, .5), p90 = q(P, .9);
    if (med > HAND.med || p90 > HAND.p90) bad.push(`${id}: pieces median ${med}, p90 ${p90} (hand ${HAND.med} / ${HAND.p90})`) }
  assert.deepEqual(bad, [], 'loud frames are tangled:\n' + bad.join('\n'));
});

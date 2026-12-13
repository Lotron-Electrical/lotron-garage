// every song: the show draws every dot finite at 4 frames a second through the whole song; motif plan per song
import { load } from './load.mjs';
const c = { setRGB(r, g, b) { this.v = r + g + b } }; let bad = 0;
for (const id of ['wo', 'ih', 'rb', 'uw', 'strobe', 'dd']) { const { song, show } = await load(id); let lit = 0, n = 0;
  for (let t = 0; t < song.dur; t += .25) { show.frame(t); let s = 0; for (let j = 0; j < 46; j += 3) for (let i = 0; i < 40; i += 3) { show.pix((i + .5) / 20 - 1, (j + .5) / 23 - 1, i, j, c); if (!Number.isFinite(c.v)) bad++; s += c.v } n++; if (s > 1) lit++ }
  const P = song.motifPlan || []; const st = {}; for (const p of P) st[p.style] = (st[p.style] || 0) + 1;
  console.log(id, 'frames', n, 'lit', (100 * lit / n).toFixed(0) + '%', 'motif statements', P.length, JSON.stringify(st)) }
console.log(bad ? 'REGRESSION FAIL: ' + bad + ' non-finite dots' : 'REGRESSION PASS: all dots finite');

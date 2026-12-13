// time one show frame (frame + every dot) on and off a motif statement: the motif must not make the show slower to draw
import { load } from './load.mjs';
const { song, show } = await load('dd'); const c = { setRGB() {} };
const run = (t0, n) => { const a = performance.now(); for (let k = 0; k < n; k++) { show.frame(t0 + k / 30); for (let j = 0; j < 46; j++) for (let i = 0; i < 40; i++) show.pix((i + .5) / 20 - 1, (j + .5) / 23 - 1, i, j, c) } return (performance.now() - a) / n };
run(60, 30);
console.log('ms per frame, groove no motif (62 s):', run(62, 60).toFixed(2), '| during statement (69.6 s):', run(69.6, 60).toFixed(2), '| drop statement (172 s):', run(172, 60).toFixed(2), '| no motif drop (160 s):', run(160, 60).toFixed(2));
const { motifPix } = await import('../mus/motiffx.js'); const a = [0, 0, 0];
for (const t0 of [69.9, 70.6, 172.3, 173, 210.6]) { show.frame(t0); const L = show.S.ML, n = L.length / 11, s = performance.now(); for (let k = 0; k < 60; k++) for (let j = 0; j < 46; j++) for (let i = 0; i < 40; i++) motifPix((i + .5) / 20 - 1, (j + .5) / 23 - 1, L, a);
  console.log('motifPix', t0, 'prims', n, ((performance.now() - s) / 60).toFixed(2), 'ms') }

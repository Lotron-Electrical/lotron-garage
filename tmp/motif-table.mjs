// every onset of the motif in a song and what the lights do at it (markdown rows)
import { load } from './load.mjs';
const { song } = await load(process.argv[2] || 'dd'); const M = song.motif, P = song.motifPlan;
const NM = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], nn = m => NM[m % 12] + (Math.floor(m / 12) - 1), mm = t => Math.floor(t / 60) + ':' + (t % 60).toFixed(2).padStart(5, '0');
const DO = { comet: 'a comet streaks in and parks at its pitch', laser: 'laser fans from both near corners snap to its height', firework: 'a burst at its pitch', warp: 'stars streak out from its place', kaleido: 'a jewel at its pitch, mirrored six ways' };
console.log('| Statement | Note | Onset | Lights at the onset | Delay repeats (0.40 s apart) |'); console.log('|---|---|---|---|---|');
for (const p of P) { const o = M.occ.find(q => q[0] === p.t); for (let i = 0; i < 4; i++) { const t = p.t + M.ioi[i], ech = [1, 2, 3].map(e => mm(t + e * M.delay)).join(' ');
  console.log(`| ${mm(p.t)} ${p.style}, growth ${p.grow.toFixed(2)} | ${nn(o[1] + M.steps[i])} | ${mm(t)} | ${DO[p.style]}${i === 3 ? ' (the leap: biggest)' : ''} | smaller, colder copies at ${ech} ... |`) } }

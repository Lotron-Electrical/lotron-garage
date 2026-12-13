// node tmp/motif-check.mjs <id> [--fresh]: print the lead motif the analysis finds (notes, every statement, delay)
import { load } from './load.mjs';
const id = process.argv[2], fresh = process.argv.includes('--fresh');
const { song } = await load(id, { fresh });
const M = song.motif, mm = t => Math.floor(t / 60) + ':' + (t % 60).toFixed(1).padStart(4, '0');
const NM = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], nn = m => NM[m % 12] + (Math.floor(m / 12) - 1);
if (!M) { console.log(id, 'NO MOTIF'); process.exit(0) }
console.log(id, 'steps', M.steps.join(' '), 'ioi', M.ioi.join(' '), 'delay', M.delay, 'fb', M.fb, 'echoes', M.echoes, 'statements', M.occ.length);
for (const o of M.occ) console.log('  ', mm(o[0]), M.steps.map(s => nn(o[1] + s)).join(' '), 'strength', o[2]);

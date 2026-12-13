// per section: role, energy, and the mean light the show puts on the ceiling (old-code baseline for the peak check)
import { load } from './load.mjs';
const id = process.argv[2]; const { song, show } = await load(id); const S = show.S, c = { setRGB(r, g, b) { this.r = r; this.g = g; this.b = b } };
const rows = [];
for (const q of song.sections) { let sum = 0, n = 0, flux = 0, prev = null;
  for (let t = q.t0 + .5; t < q.t1 - .1; t += 1 / 15) { show.frame(t); let m = 0; const cur = [];
    for (let j = 0; j < 23; j++) for (let i = 0; i < 20; i++) { const u = (i + .5) / 10 - 1, v = (j + .5) / 11.5 - 1; show.pix(u, v, u, v, c); const l = c.r + c.g + c.b; m += l; cur.push(l) }
    sum += m / 460; n++; if (prev) { let d = 0; for (let k = 0; k < cur.length; k++) d += Math.abs(cur[k] - prev[k]); flux += d / 460 } prev = cur }
  rows.push(`${q.t0.toFixed(1)}-${q.t1.toFixed(1)} ${q.role.padEnd(9)} e=${q.e.toFixed(2)} lit=${(sum / n).toFixed(3)} motion=${(flux / n).toFixed(3)}`) }
console.log(song.bpm.toFixed(1) + ' BPM, drops ' + song.drops.map(x => x.toFixed(1)).join(' ') + '\n' + rows.join('\n'));

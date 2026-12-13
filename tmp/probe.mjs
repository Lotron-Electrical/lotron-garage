// per-second probe of the show state over a span: node tmp/probe.mjs <id> t0 t1
import { load } from './load.mjs';
const [id, a, b] = process.argv.slice(2); const { song, show } = await load(id); const S = show.S, c = { setRGB(r, g, b) { this.r = r; this.g = g; this.b = b } };
const eTop = Math.max(.3, ...song.sections.map(q => q.e)), F = song.F; let line = [];
for (let k = 0, t0 = Math.max(0, +a - 3); t0 + k / 30 < +b; k++) { const t = t0 + k / 30; show.frame(t); let m = 0; for (let j = 0; j < 46; j++) for (let i = 0; i < 40; i++) { const u = (i + .5) / 20 - 1, v = (j + .5) / 23 - 1; show.pix(u, v, u, v, c); m += c.r + c.g + c.b }
  if (t >= +a && k % 60 === 0) line.push(`${t.toFixed(0)} ${S.role} ${S.cfN || (S.fld && S.fld.name) || '-'} eN=${(song.energy[Math.round(t * F)] / eTop).toFixed(2)} M=${S.M.toFixed(2)} g=${S.gain.toFixed(2)} sil=${(S.sil||0).toFixed(2)} lit=${(m / 1840).toFixed(3)}`) }
console.log(line.join('\n'));

// loudness (dB, RMS) per N seconds, and mean ceiling light per N seconds from a rendered clip: node tmp/loud.mjs <id> [step] [clip]
import fs from 'fs'; import { spawnSync } from 'child_process'; import { SONGS } from './songs.mjs';
const [id, st = '3', clip] = process.argv.slice(2), step = +st; const raw = fs.readFileSync(SONGS[id].f32), f = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4), sr = 48000, n = f.length / 2;
let lum = null; if (clip) { const r = spawnSync('ffmpeg', ['-v', 'error', '-i', clip, '-vf', 'fps=2,scale=30:35', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 30 }); const b = r.stdout, fr = 30 * 35; lum = []; for (let i = 0; i * fr < b.length; i++) { let s = 0; for (let j = 0; j < fr; j++) s += b[i * fr + j]; lum.push(s / fr) } }
const out = []; for (let t = 0; t < n / sr; t += step) { let s = 0, c = 0; for (let i = Math.floor(t * sr); i < Math.min(n, (t + step) * sr); i += 4) { s += f[2 * i] ** 2 + f[2 * i + 1] ** 2; c += 2 } const db = 10 * Math.log10(s / c + 1e-12);
  let L = ''; if (lum) { let a = 0, k = 0; for (let i = Math.floor(t * 2); i < Math.floor((t + step) * 2) && i < lum.length; i++) { a += lum[i]; k++ } L = '/' + (k ? (a / k).toFixed(0) : '-') }
  out.push(Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0') + ' ' + db.toFixed(0) + L) }
console.log(out.join('  '));

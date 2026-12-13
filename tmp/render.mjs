// offline render of the real show code: the ceiling seen from below (40 x 46 dots), piped to ffmpeg with the song's audio.
// Adapted from the previous builder's render5.mjs; uses the cached analysis (load.mjs).  node tmp/render.mjs <id> <out.mp4> [t0] [dur] [fps]
import { spawn } from 'child_process'; import { load } from './load.mjs'; import { SONGS } from './songs.mjs';
const [id, OUT, T0 = '0', DUR, FPS = '30'] = process.argv.slice(2); const { song, show } = await load(id);
const W = 300, H = 350, NX = 40, NZ = 46, sp = W / NX, fps = +FPS, t0 = +T0, dur = DUR ? +DUR : song.dur - t0;
const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', W + 'x' + H, '-r', String(fps), '-i', '-', '-ss', String(t0), '-t', String(dur), '-i', SONGS[id].mp3, '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-crf', '20', '-c:a', 'aac', '-b:a', '160k', '-shortest', OUT], { stdio: ['pipe', 'inherit', 'inherit'] });
const img = Buffer.alloc(W * H * 3), acc = new Float32Array(W * H * 3), c = { r: 0, g: 0, b: 0, setRGB(r, g, b) { this.r = r; this.g = g; this.b = b } };
const tm = x => { x = Math.max(0, x) * .9; x = x / (1 + x) * 1.6; return Math.round(255 * Math.min(1, Math.pow(Math.min(1, x), 1 / 2.2))) };
// the dot splat kernel, precomputed once
const K = []; for (let dy = -Math.ceil(sp); dy <= Math.ceil(sp); dy++) for (let dx = -Math.ceil(sp); dx <= Math.ceil(sp); dx++) { const d = Math.hypot(dx, dy) / sp, w = d < .28 ? 1 : .18 * Math.exp(-Math.pow((d - .28) / .25, 2)); if (w >= .004) K.push(dx, dy, w) }
const roles = {}, t00 = Date.now();
for (let k = 0; k < Math.round(dur * fps); k++) { const t = t0 + k / fps; show.frame(t); roles[show.S.role] = (roles[show.S.role] || 0) + 1; acc.fill(0);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const u = (i + .5) / NX * 2 - 1, v = (j + .5) / NZ * 2 - 1; show.pix(u, v, u, v, c); if (c.r + c.g + c.b < 1e-4) continue; const cx = Math.round((i + .5) * sp), cy = Math.round((j + .5) * sp);
    for (let q = 0; q < K.length; q += 3) { const x = cx + K[q], y = cy + K[q + 1]; if (x < 0 || y < 0 || x >= W || y >= H) continue; const o = (y * W + x) * 3, w = K[q + 2]; acc[o] += c.r * w; acc[o + 1] += c.g * w; acc[o + 2] += c.b * w } }
  for (let o = 0; o < acc.length; o++) img[o] = tm(acc[o]);
  if (!ff.stdin.write(img)) await new Promise(r => ff.stdin.once('drain', r));
  if (k % 900 === 0) console.error(id, (t).toFixed(0) + 's', ((Date.now() - t00) / 1000).toFixed(0) + 's wall') }
ff.stdin.end(); await new Promise(r => ff.on('close', r)); console.log('done', OUT, ((Date.now() - t00) / 1000).toFixed(0) + 's', JSON.stringify(roles));

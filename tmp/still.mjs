// stills of the real show at given times (4 s of warm-up frames before each): node tmp/still.mjs <id> out.png t1 t2 ...
import { spawnSync } from 'child_process'; import { load } from './load.mjs';
const [id, OUT, ...ts] = process.argv.slice(2), NX = 40, NZ = 46, s = 5, W = NX * s, H = NZ * s, img = Buffer.alloc(ts.length * W * H * 3), c = { setRGB(r, g, b) { this.r = r; this.g = g; this.b = b } };
const tm = x => { x = Math.max(0, x) * .9; x = x / (1 + x) * 1.6; return Math.round(255 * Math.min(1, Math.pow(Math.min(1, x), 1 / 2.2))) };
for (const [n, T] of ts.entries()) { const { show } = await load(id); let mean = 0;
  for (let t = Math.max(0, +T - 4); t <= +T + 1e-6; t += 1 / 30) { show.frame(t); const last = +T - t < 1 / 60; mean = 0;
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const u = (i + .5) / NX * 2 - 1, v = (j + .5) / NZ * 2 - 1; show.pix(u, v, u, v, c); if (!last) continue; const R = tm(c.r), G = tm(c.g), B = tm(c.b); mean += (R + G + B) / 3;
      for (let y = 1; y < s - 1; y++) for (let x = 1; x < s - 1; x++) { const o = ((j * s + y) * ts.length * W + n * W + i * s + x) * 3; img[o] = R; img[o + 1] = G; img[o + 2] = B } } }
  console.log(T, show.S.role, show.S.cfN || (show.S.fld && show.S.fld.name), 'mean', (mean / NX / NZ).toFixed(1)) }
spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', ts.length * W + 'x' + H, '-i', '-', OUT], { input: img });

// stills of one field at each growth stage (P.g) or return (P.dev), two moments each: node tmp/grow.mjs out.png name g|dev n [dense]
import { spawnSync } from 'child_process'; import { pathToFileURL } from 'url';
const { FIELDS } = await import(pathToFileURL('C:/Users/Lloyd Gibbs/Claude Projects/lotron-garage-wt-variety-1214/mus/shade.js').href + '?' + Date.now());
const [OUT, name, key = 'g', N = '6', dense = '.5'] = process.argv.slice(2), NX = 40, NZ = 46, s = 4, W = NX * s, H = NZ * s, Ts = [7.3, 19.1], cols = +N, rows = 2;
const img = Buffer.alloc(cols * W * rows * H * 3);
for (let gi = 0; gi < cols; gi++) Ts.forEach((T, ti) => { const P = { dense: +dense, open: 0, warp: .5, dev: 0, g: 0 }; P[key] = gi; const ox = gi * W, oy = ti * H, q = [];
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) q.push(FIELDS[name]((i + .5) / NX * 2 - 1, (j + .5) / NZ * 2 - 1, T, P).k);
  const so = [...q].sort((a, b) => a - b), th = Math.min(.95, Math.max(.1, so[Math.floor(.72 * q.length)]));
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const r = FIELDS[name]((i + .5) / NX * 2 - 1, (j + .5) / NZ * 2 - 1, T, P), k = r.k > th ? Math.pow((r.k - th) / (1 - th), 1.4) : 0;
    for (let y = 1; y < s - 1; y++) for (let x = 1; x < s - 1; x++) { const o = ((oy + j * s + y) * cols * W + ox + i * s + x) * 3; img[o] = 255 * k * (.3 + .7 * r.tone); img[o + 1] = 255 * k * .6; img[o + 2] = 255 * k * (1 - .7 * r.tone) } } });
spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', cols * W + 'x' + rows * H, '-i', '-', OUT], { input: img });

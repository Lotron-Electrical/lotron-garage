// a still of every field (two moments each) as a dot ceiling: node tmp/fields.mjs out.png [names...]
import { spawnSync } from 'child_process'; import { pathToFileURL } from 'url';
const { FIELDS } = await import(pathToFileURL('C:/Users/Lloyd Gibbs/Claude Projects/lotron-garage-wt-variety-1214/mus/shade.js').href + '?' + Date.now());
const [OUT, ...only] = process.argv.slice(2), names = only.length ? only : Object.keys(FIELDS), NX = 40, NZ = 46, s = 4, W = NX * s, H = NZ * s, cols = 9, Ts = [7.3, 19.1];
const rows = Math.ceil(names.length * Ts.length / cols), img = Buffer.alloc(cols * W * rows * H * 3), P = { dense: .5, open: 0, warp: .5, dev: 1 };
names.forEach((n, ni) => Ts.forEach((T, ti) => { const c = ni * Ts.length + ti, ox = (c % cols) * W, oy = Math.floor(c / cols) * H; const q = []; for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) q.push(FIELDS[n]((i + .5) / NX * 2 - 1, (j + .5) / NZ * 2 - 1, T, P).k);
  const so = [...q].sort((a, b) => a - b), th = so[Math.floor(.65 * q.length)];
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const r = FIELDS[n]((i + .5) / NX * 2 - 1, (j + .5) / NZ * 2 - 1, T, P), k = r.k > th ? Math.pow((r.k - th) / (1 - th), 1.2) : 0;
    for (let y = 1; y < s - 1; y++) for (let x = 1; x < s - 1; x++) { const o = ((oy + j * s + y) * cols * W + ox + i * s + x) * 3; img[o] = 255 * k * (.4 + .6 * r.tone); img[o + 1] = 255 * k * .5; img[o + 2] = 255 * k * (1 - .6 * r.tone) } } }));
spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', cols * W + 'x' + rows * H, '-i', '-', OUT], { input: img });
console.log(names.map((n, i) => i + ':' + n).join(' '));

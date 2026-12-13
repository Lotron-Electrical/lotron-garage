// load a song's analysis (cached in tmp/cache/<id>.json; delete the cache if analyse() changes) and a fresh show
import fs from 'fs'; import { pathToFileURL } from 'url'; import { SONGS } from './songs.mjs';
const ROOT = decodeURIComponent(new URL('..', import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1');
const F32K = ['pace', 'bassP', 'hat', 'bass', 'pad', 'energy', 'bright'];
export async function load(id, { fresh = false } = {}) {
  const mod = await import(pathToFileURL(ROOT + 'mus/show.js').href + '?' + Date.now());
  const cf = ROOT + 'tmp/cache/' + id + '.json'; let song;
  if (!fresh && fs.existsSync(cf)) { song = JSON.parse(fs.readFileSync(cf, 'utf8'));
    for (const k of F32K) if (song[k]) song[k] = Float32Array.from(song[k], v => v === null ? NaN : v); }
  else { const raw = fs.readFileSync(SONGS[id].f32), f = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4), n = f.length / 2, L = new Float32Array(n), R = new Float32Array(n);
    for (let i = 0; i < n; i++) { L[i] = f[2 * i]; R[i] = f[2 * i + 1] }
    song = await mod.analyse({ sampleRate: 48000, numberOfChannels: 2, length: n, getChannelData: c => c ? R : L });
    fs.mkdirSync(ROOT + 'tmp/cache', { recursive: true });
    fs.writeFileSync(cf, JSON.stringify(song, (k, v) => ArrayBuffer.isView(v) ? Array.from(v, x => Number.isNaN(x) ? null : x) : v)); 
    for (const k of F32K) if (song[k]) song[k] = Float32Array.from(song[k]); }
  return { song, show: mod.makeShow(song), mod };
}

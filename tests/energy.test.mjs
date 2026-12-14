// The show's energy, measured on the cue show the page plays, frame by frame at 30 fps across the whole song (Lloyd 2026-12-15):
//   02:15 "Too much full screen wash. It loses the contrast impact of an effect"
//   02:16 "Full ceiling flashes are too much. Only okay for a very short amount of uses, not for long drawn out sections. Need to
//         consider the energy. The true climax shouldn't be drawn out too long"
//   02:16 "Smoother is better than slamming and snapping. No snapping"
// 1. most of the ceiling is dark most of the time: the median frame has under a quarter of its dots lit
// 2. full-ceiling frames (half the dots or more lit) total at most FULL_MAX_S seconds outside the song's one climax
// 3. no slam: the whole room's light never jumps by more than SLAM of its full level between two frames (a hit rises through an
//    eased attack, a scene hands over through an eased fade)
// The ceiling is sampled as 20 x 23 dots (as tests/cues.test.mjs). CUE_TRACKS=dd,ih narrows the songs.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'fs'; import { pathToFileURL } from 'url';
const ROOT = decodeURIComponent(new URL('..', import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1');
const TRACKS = process.env.CUE_TRACKS ? process.env.CUE_TRACKS.split(',') : JSON.parse(fs.readFileSync(ROOT + 'mus/cues/index.json', 'utf8')).map(x => x.id);
const GW = 20, GH = 23, FPS = 30, LIT = .45, FULL = .5, FULL_MAX_S = 1, DARK_MEDIAN = .25, SLAM = .2;
const px = { setRGB(r, g, b) { this.v = r + g + b } };

async function frames(id) {
  const cm = await import(pathToFileURL(ROOT + 'mus/cues.js').href), cp = await import(pathToFileURL(ROOT + 'mus/compose.js').href);
  const sheet = JSON.parse(fs.readFileSync(ROOT + 'mus/cues/' + id + '.json', 'utf8')), show = cm.makeCueShow(sheet);
  const cl = sheet.climax || (cp.climaxOf ? cp.climaxOf(sheet) : null), out = [];
  for (let t = 0; t < sheet.dur; t += 1 / FPS) { show.frame(t); let lit = 0, sum = 0;
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) { const u = (i + .5) / (GW / 2) - 1, v = (j + .5) / (GH / 2) - 1; show.pix(u, v, u, v, px); sum += Math.min(3, px.v); if (px.v > LIT) lit++ }
    out.push({ t, lit: lit / (GW * GH), mean: sum / (3 * GW * GH) }) }
  return { out, cl };
}

for (const id of TRACKS) test(`${id}: most of the ceiling dark, full-ceiling only in a short climax, no slams`, async () => {
  const { out, cl } = await frames(id);
  const med = out.map(f => f.lit).sort((a, b) => a - b)[out.length >> 1];
  const inCl = t => !!cl && t >= cl[0] && t < cl[1];
  const full = out.filter(f => f.lit >= FULL), fullOut = full.filter(f => !inCl(f.t));
  let slam = null; for (let k = 1; k < out.length; k++) { const d = Math.abs(out[k].mean - out[k - 1].mean); if (!slam || d > slam.d) slam = { d, t: out[k].t } }
  console.log(`${id}: median lit ${(med * 100).toFixed(1)} %, full-ceiling ${(full.length / FPS).toFixed(2)} s (outside the climax ${(fullOut.length / FPS).toFixed(2)} s), climax ${cl ? cl.map(x => x.toFixed(1)).join('-') : 'none'}, biggest frame-to-frame jump ${(slam.d * 100).toFixed(1)} % at ${slam.t.toFixed(2)} s`);
  assert.ok(med < DARK_MEDIAN, `the median frame has ${(med * 100).toFixed(1)} % of the ceiling lit (over ${DARK_MEDIAN * 100} %): a wash`);
  assert.ok(fullOut.length / FPS <= FULL_MAX_S, `${(fullOut.length / FPS).toFixed(2)} s of full-ceiling frames outside the climax (budget ${FULL_MAX_S} s), first at ${fullOut[0]?.t.toFixed(2)} s`);
  assert.ok(slam.d <= SLAM, `the room's light jumps ${(slam.d * 100).toFixed(1)} % in one frame at ${slam.t.toFixed(2)} s (a slam; limit ${SLAM * 100} %)`);
});

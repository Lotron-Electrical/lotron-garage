// The show's energy, measured on the cue show the page plays, frame by frame at 30 fps across the whole song (Lloyd 2026-12-15):
//   02:15 "Too much full screen wash. It loses the contrast impact of an effect"
//   02:16 "Full ceiling flashes are too much. Only okay for a very short amount of uses, not for long drawn out sections. Need to
//         consider the energy. The true climax shouldn't be drawn out too long"
//   02:16 "Smoother is better than slamming and snapping. No snapping"
// 1. most of the ceiling is dark most of the time: the median frame has under a quarter of its dots lit
// 2. full-ceiling frames (half the dots or more lit) total at most FULL_MAX_S seconds outside the song's one climax
// 3. no blink: no single frame much darker or brighter than both its neighbours
// 4. no slam: the whole room's light never jumps by more than SLAM of its full level between two frames (a hit rises through an
//    eased attack, a scene hands over through an eased fade)
// The ceiling is sampled as 20 x 23 dots (as tests/cues.test.mjs). CUE_TRACKS=dd,ih narrows the songs.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'fs'; import { pathToFileURL } from 'url';
// prepared cue sheets are test fixtures kept outside the shipped site (Lloyd 2026-12-17: nothing per-song is shipped); CUE_DIR overrides
const CUES = (process.env.CUE_DIR || 'C:/Users/Lloyd Gibbs/Claude Projects/lotron-garage-benchmark/cues').replace(/\/?$/, '/');
const ROOT = decodeURIComponent(new URL('..', import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1');
const TRACKS = process.env.CUE_TRACKS ? process.env.CUE_TRACKS.split(',') : JSON.parse(fs.readFileSync(CUES + 'index.json', 'utf8')).map(x => x.id);
// CLIMAX_FULL_S: the climax itself is not a drawn-out wash either (02:16 "The true climax shouldn't be drawn out too long"): its full
// frames add up to at most this many seconds (the lit pool under it, list 8, must not fill the room)
const GW = 20, GH = 23, FPS = 30, LIT = .45, FULL = .5, FULL_MAX_S = 1, CLIMAX_FULL_S = 1.5, DARK_MEDIAN = .25, SLAM = .2;
const px = { setRGB(r, g, b) { this.v = r + g + b } };

async function frames(id) {
  const cm = await import(pathToFileURL(ROOT + 'mus/cues.js').href), cp = await import(pathToFileURL(ROOT + 'mus/compose.js').href);
  const sheet = JSON.parse(fs.readFileSync(CUES + id + '.json', 'utf8')), show = cm.makeCueShow(sheet);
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
  assert.ok((full.length - fullOut.length) / FPS <= CLIMAX_FULL_S, `${((full.length - fullOut.length) / FPS).toFixed(2)} s of full-ceiling frames inside the climax (budget ${CLIMAX_FULL_S} s): drawn out`);
  assert.ok(fullOut.length / FPS <= FULL_MAX_S, `${(fullOut.length / FPS).toFixed(2)} s of full-ceiling frames outside the climax (budget ${FULL_MAX_S} s), first at ${fullOut[0]?.t.toFixed(2)} s`);
  // a blink: one frame much darker (or brighter) than both its neighbours while the room is lit (sceptic list 2 fault 2)
  const blinks = []; for (let k = 1; k + 1 < out.length; k++) { const [p, c, n] = [out[k - 1].mean, out[k].mean, out[k + 1].mean]; if (Math.min(p, n) > .01 && (c < .6 * Math.min(p, n) || c > 1.6 * Math.max(p, n) + .01)) blinks.push(out[k].t.toFixed(2)) }
  assert.deepEqual(blinks.slice(0, 8), [], `${blinks.length} single-frame blink(s) at ${blinks.slice(0, 8).join(', ')} s`);
  assert.ok(slam.d <= SLAM, `the room's light jumps ${(slam.d * 100).toFixed(1)} % in one frame at ${slam.t.toFixed(2)} s (a slam; limit ${SLAM * 100} %)`);
});

// The story (Lloyd 2026-12-15 03:00 "There needs to be a progressive story in each track. Sections in the music need to be understood
// and identified"): every section looks different from the one before it: another lead figure, another support, or a clearly
// different energy (arc x level apart by 0.15 or more); and the arc rises to the climax and falls after it
for (const id of TRACKS) test(`${id}: each section looks different from the last, and the arc builds to the one climax`, async () => {
  const sheet = JSON.parse(fs.readFileSync(CUES + id + '.json', 'utf8')), E = {}; for (const e of sheet.elements) E[e.id] = e.effect;
  const cl = sheet.climax; assert.ok(cl, 'the sheet names its climax');
  let last = null; const same = [];
  for (const s of sheet.sections) { const sc = sheet.scenes.filter(c => c.t0 >= s.t0 - .01 && c.t0 < s.t1 - .01 && !c.fill); if (!sc.length) continue;
    const a = sc[0], look = { lead: E[a.lead], sup: a.support, e: (a.arc ?? 1) * (a.level ?? .5) };
    if (last && look.lead === last.lead && look.sup === last.sup && Math.abs(look.e - last.e) < .15) same.push(s.t0.toFixed(1) + ' s');
    const z = sc[sc.length - 1]; last = { lead: E[z.lead], sup: z.support, e: (z.arc ?? 1) * (z.level ?? .5) } }
  assert.deepEqual(same, [], `sections that open looking like the one before (same lead figure, same support, same energy): ${same.join(', ')}`);
  const arcs = sheet.sections.map(s => sheet.scenes.find(c => c.t0 >= s.t0 - .01 && c.t0 < s.t1 - .01)?.arc ?? 1);
  const ci = sheet.sections.findIndex(s => s.t0 <= cl[0] + 1e-3 && s.t1 > cl[0] + 1e-3);
  for (let i = 1; i < ci; i++) assert.ok(arcs[i] >= arcs[i - 1], `the arc falls before the climax at section ${i}`);
  for (const c of sheet.scenes) if (!c.climax) assert.ok((c.arc ?? 1) < 1, `the scene at ${c.t0} s is drawn as strong as the climax`);
  const cp = sheet.scenes.filter(c => c.climax).map(c => c.pal.join()), other = sheet.scenes.filter(c => !c.climax && !c.fill).map(c => c.pal.join());
  assert.ok(cp.length && cp.every(p => !other.includes(p)), 'the climax wears a colour pair no other scene has');
});

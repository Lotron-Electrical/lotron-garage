// The show's motion, frame by frame against the song (Lloyd 2026-12-14 14:27 "the patterns are not moving in time with the music
// they seem to be glitching back and forth. Maybe they are reacting to too much"; on the drop "they seem to be jittering back and
// forth"; 14:29 "We don't like jittering"; 14:30 "the explosions were happening off to the side but this was a big effect and should
// have been centered"; 14:57 "can't you look at how the animations are executing against the sound waves").
// Every track's cue show is played at 60 frames a second (tests/motion-metrics.mjs) and each figure's head is followed:
//   1. no figure turns back on itself out of time: a reversal only on a beat line, on its own sound's onset or in the beat after a
//      scene line, and never two inside one bar (an arpeggio placed by pitch flicked left, right, left on every sixteenth)
//   2. the big hits land dead centre: every impact and the lead of every peak scene
//   3. the explosion with glitter (impact-flash, 14:29 "the complex explosion with glitter at a high frame rate looked fantastic")
//      is the bar: it never reverses. If this check ever fails it, the check is wrong
// Every analysed track (mus/cues/index.json); CUE_TRACKS=ih,dd narrows it.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'fs'; import { pathToFileURL } from 'url';
import { trace } from './motion-metrics.mjs';
// prepared cue sheets are test fixtures kept outside the shipped site (Lloyd 2026-12-17: nothing per-song is shipped); CUE_DIR overrides
const CUES = (process.env.CUE_DIR || 'C:/Users/Lloyd Gibbs/Claude Projects/lotron-garage-benchmark/cues').replace(/\/?$/, '/');
const ROOT = decodeURIComponent(new URL('..', import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1');
const TRACKS = process.env.CUE_TRACKS ? process.env.CUE_TRACKS.split(',') : JSON.parse(fs.readFileSync(CUES + 'index.json', 'utf8')).map(x => x.id);
const sheetOf = id => JSON.parse(fs.readFileSync(CUES + id + '.json', 'utf8'));
const runs = {}, run = async id => runs[id] ||= (async () => { const sh = sheetOf(id), cm = await import(pathToFileURL(ROOT + 'mus/cues.js').href);
  return { sh, r: trace(cm.makeCueShow(sh), sh, 0, sh.dur) } })();

for (const id of TRACKS) test(`${id}: no figure glitches back and forth out of time with the music`, async () => {
  const { r } = await run(id), rows = Object.entries(r.figures);
  console.log(`${id}: ` + rows.map(([el, f]) => `${el} ${f.reversals} turns (${f.offBeat} off the beat, ${f.crowded} twice in a bar)`).join('; '));
  for (const [el, f] of rows) {
    assert.equal(f.offBeat, 0, `${el}: ${f.offBeat} reversals off the beat and off its own sound (first at ${f.first.join(', ')} s)`);
    assert.equal(f.crowded, 0, `${el}: turned back twice inside one bar ${f.crowded} times (at ${f.crowdAt.join(', ')} s)`) }
});

for (const id of TRACKS) test(`${id}: the biggest hits land dead centre`, async () => {
  const { r } = await run(id), off = r.big.filter(b => Math.hypot(b.x, b.y) > .05);
  console.log(`${id}: ${r.big.length} frames of a big hit, ${off.length} off centre`);
  assert.equal(off.length, 0, `${off.length} frames of a big hit off centre, first ${off.slice(0, 3).map(b => `${b.f} at ${b.t.toFixed(2)} s (${b.x}, ${b.y})`).join('; ')}`);
});

test('the explosion with glitter is the bar: it never reverses on any track', async () => {
  let frames = 0;
  for (const id of TRACKS) { const { sh, r } = await run(id), imp = sh.elements.find(e => e.effect === 'impact-flash'); if (!imp) continue;
    frames += r.big.filter(b => b.f === 'impact-flash').length;
    const f = r.figures[imp.id]; assert.ok(!f || f.reversals === 0, `${id}: the explosion turned back ${f && f.reversals} times: the check is wrong, not the explosion`) }
  assert.ok(frames > 0, 'no explosion was drawn on any track, so nothing was checked');
});

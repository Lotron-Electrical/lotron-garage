// No constant flashing, and every sound visible again (Lloyd 2026-12-18 "High frequency flashing is bad. Unless it's a strobe
// effect intentionally" / "we have lost so much detail in the visual representation of the music"). Whole songs at playback
// frame rate (60 fps), measured on the rendered panel by tests/flicker-metrics.mjs:
//  - the room (the panel's mean light) has at most STROBE_S seconds with 3+ flashes: only the peak's short deliberate strobe;
//  - its fast part stays a glide (room index under ROOM);
//  - in the loudest 10 % every kick, snare, hat and note heard alone raises lights of its own (visible on VIS of onsets),
//    and kick, hat and note each answer in their own place: kick at the centre, hat on the top edge, note on the bottom.
// Before (80f509b): see chief-home/out/lotron-garage-flicker/before.jsonl. Fixtures as tests/loud_bold.test.mjs.
//   node --test tests/flicker.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'fs';
import { measure, loadSong } from './flicker-metrics.mjs';
const BENCH = (process.env.BENCH_DIR || 'C:/Users/Lloyd Gibbs/Claude Projects/lotron-garage-benchmark').replace(/\/?$/, '/');
const SONGS = ['dd', 'ih', 'wo', 'rb', 'uw'];
export const LIMIT = { STROBE_S: 4, ROOM: .05, VIS: .8 };
const skip = SONGS.every(id => fs.existsSync(BENCH + 'analysis/' + id + '.json')) ? false : 'fixtures not on this machine: ' + BENCH;
const runs = {};
const run = id => runs[id] ||= measure(loadSong(BENCH + 'analysis/' + id + '.json'), { fps: 60 });
test('the room glides: no constant flashing, only a short strobe', { skip }, () => {
  const bad = [];
  for (const id of SONGS) { const r = run(id);
    if (r.roomFlashSec > LIMIT.STROBE_S) bad.push(`${id}: ${r.roomFlashSec} s with 3+ room flashes (limit ${LIMIT.STROBE_S})`);
    if (r.room > LIMIT.ROOM) bad.push(`${id}: room flicker ${r.room.toFixed(3)} (limit ${LIMIT.ROOM})`) }
  assert.deepEqual(bad, [], 'the ceiling flickers:\n' + bad.join('\n'));
});
test('in loud passages kick, snare, hat and note each answer in their own place', { skip }, () => {
  const bad = [];
  for (const id of SONGS) { const d = run(id).detail;
    for (const k of ['kick', 'snare', 'hat', 'note']) { const D = d[k];
      if (D.loudN >= 5 && D.loudVisible < LIMIT.VIS) bad.push(`${id} ${k}: visible on ${(100 * D.loudVisible).toFixed(0)} % of loud onsets`) }
    const at = k => d[k].loudN >= 5 && d[k].loudAt;
    if (at('kick') && (Math.abs(at('kick')[0] - 21.5) > 6 || Math.abs(at('kick')[1] - 16.5) > 6)) bad.push(`${id} kick answers off centre at ${at('kick')}`);
    if (at('hat') && at('hat')[1] > 10) bad.push(`${id} hat answers at ${at('hat')}, not on the top edge`);
    if (at('note') && at('note')[1] < 22) bad.push(`${id} note answers at ${at('note')}, not on the bottom edge`) }
  assert.deepEqual(bad, [], 'a sound has no answer of its own:\n' + bad.join('\n'));
});

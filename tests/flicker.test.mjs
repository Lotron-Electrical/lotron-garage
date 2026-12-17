// No constant flashing, and every sound visible again (Lloyd 2026-12-18 "High frequency flashing is bad. Unless it's a strobe
// effect intentionally" / "we have lost so much detail in the visual representation of the music"). Whole songs at playback
// frame rate (60 fps), measured on the rendered panel by tests/flicker-metrics.mjs:
//  - the room (the panel's mean light) has at most STROBE_S seconds with 3+ flashes: only the peak's short deliberate strobe;
//  - its fast part stays a glide (room index under ROOM);
//  - in the loudest 10 % every kick, snare, hat and note heard alone raises lights of its own (visible on VIS of onsets),
//    (beyond the motion it already had), covering part of the panel, not the whole figure, each in a place of its own.
// Before (80f509b): see chief-home/out/lotron-garage-flicker/before.jsonl. Fixtures as tests/loud_bold.test.mjs.
//   node --test tests/flicker.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'fs';
import { measure, loadSong } from './flicker-metrics.mjs';
const BENCH = (process.env.BENCH_DIR || 'C:/Users/Lloyd Gibbs/Claude Projects/lotron-garage-benchmark').replace(/\/?$/, '/');
const SONGS = ['dd', 'ih', 'wo', 'rb', 'uw'];
export const LIMIT = { STROBE_S: 4, ROOM: .05, VIS: .8, SIZE: 130, APART: 3 };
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
    // its own answer, not the whole figure: the median rise covers under SIZE lights (before: 170-260, the whole figure
    // flashing on every hit), and two sounds never answer in the same place (before: every centroid at the panel centre)
    const fams = ['kick', 'snare', 'hat', 'note'].filter(k => d[k].loudN >= 5 && d[k].loudAt);
    for (const k of fams) if (d[k].size > LIMIT.SIZE) bad.push(`${id} ${k}: a hit lights ${d[k].size} lights, the whole figure`);
    for (let i = 0; i < fams.length; i++) for (let j = i + 1; j < fams.length; j++) {
      const [a, b] = [d[fams[i]].loudAt, d[fams[j]].loudAt];
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) < LIMIT.APART) bad.push(`${id}: ${fams[i]} and ${fams[j]} answer in the same place (${a} / ${b})`) } }
  assert.deepEqual(bad, [], 'a sound has no answer of its own:\n' + bad.join('\n'));
});

// Lloyd 2026-12-20 "the patterns and animations don't match the music" (and his 18 Dec note "Sections of the music not being
// represented properly"). Infohazard's whole-mix loudness is flat (0.94 to 1.00 in every part), so the page's section finder could
// not tell its parts apart: it called 0:00 to 2:16 "intro" twice and found no turn where the drums come in (1:50). The song's real
// turns are in how hard its low end and top drive (mus/show.js drive), and a silent tail at the end of the file squeezed those
// turns under the cut line.
// This writes a song with the same trouble: five 32 s parts at the same loudness (a pad alone, then pad and bass, then a kick and
// hats on top, back to pad and bass, the kick again) and 16 s of silence after it, runs the page's own analysis and cue sheet on
// it, and checks the parts are found and named as a listener would: the first is the intro, a quieter part after it is a
// breakdown, the kick's parts are drops, and no two parts in a row are both "intro".
//   node --test tests/sections-flat.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict';
import { analyse } from '../mus/show.js'; import { sheetFromSong } from '../mus/cues.js';

const fs = 44100, BPM = 120, per = 60 / BPM, PART = 32, PARTS = ['pad', 'bass', 'drive', 'bass', 'drive'], TAIL = 16;
function song() {
  const n = (PARTS.length * PART + TAIL) * fs, x = new Float32Array(n);
  let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296 - .5;
  PARTS.forEach((kind, p) => {
    const a = p * PART * fs, b = a + PART * fs, y = new Float32Array(b - a);
    for (let i = 0; i < y.length; i++) { const t = i / fs, bt = t % (per * 4);
      // the pad: a slow chord in the mids, in every part
      let v = .10 * (Math.sin(2 * Math.PI * 392 * t) + Math.sin(2 * Math.PI * 494 * t) + Math.sin(2 * Math.PI * 587 * t)) * (.8 + .2 * Math.sin(2 * Math.PI * t / (per * 8)));
      if (kind !== 'pad') v += .5 * Math.sin(2 * Math.PI * (bt < per * 2 ? 55 : 73.4) * t);                       // the bass, sustained
      if (kind === 'drive') { const kt = t % per; v += 1.1 * Math.sin(2 * Math.PI * (45 + 90 * Math.exp(-kt * 40)) * kt) * Math.exp(-kt * 9);   // a kick on every beat
        const ht = (t + per / 2) % per; v += .5 * rnd() * Math.exp(-ht * 90) * (ht < .06 ? 1 : 0) }                  // a hat on every off-beat
      y[i] = v }
    let ss = 0; for (const v of y) ss += v * v; const g = .18 / Math.sqrt(ss / y.length);                           // the same loudness in every part
    for (let i = 0; i < y.length; i++) x[a + i] = y[i] * g });
  return { sampleRate: fs, numberOfChannels: 1, length: n, duration: n / fs, getChannelData: () => x };
}

test('a song of one loudness: its parts are found and named by how it drives, not called intro twice', async () => {
  const s = await analyse(song()), sheet = sheetFromSong(s), roles = s.sections.map(q => q.role);
  const at = t => s.sections.find(q => q.t0 <= t + 1e-6 && q.t1 > t + 1e-6);
  assert.equal(s.flat, true, 'the analysis knows its loudness never moves');
  assert.equal(roles[0], 'intro', 'the first part is the intro: ' + roles);
  assert.ok(!roles.some((r, i) => i && r === 'intro' && roles[i - 1] === 'intro'), 'no two parts in a row are both intro: ' + roles);
  // the kick comes in at 64 s and again at 128 s: a turn within one block (4 bars, 8 s) of each, and those parts are drops or grooves
  for (const t of [64, 128]) { const cut = s.sections.find(q => Math.abs(q.t0 - t) <= 8); assert.ok(cut, `a turn near ${t} s: ` + s.sections.map(q => q.t0.toFixed(0))); }
  assert.ok(['drop', 'groove'].includes(at(80).role) && ['drop', 'groove'].includes(at(145).role), 'the kick parts are drops: ' + roles);
  assert.equal(at(48).role, 'breakdown', 'the pad and bass part between is a breakdown: ' + roles);
  // the cue sheet ranks the parts by their drive: the intro below the breakdown below the kick's part
  const lv = t => sheet.sections.find(q => q.t0 <= t && q.t1 > t).level;
  assert.ok(lv(16) < lv(48) && lv(48) < lv(80), `levels rise with the drive: ${lv(16)} ${lv(48)} ${lv(80)}`);
});

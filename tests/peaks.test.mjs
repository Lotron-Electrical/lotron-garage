// The peaks Lloyd named stay peaks through a re-analysis (Lloyd 2026-12-14: Infohazard 2:15 and 3:07; Track 2's last drop).
// The peak line once sat 6 % under the top section, inside the 2-3 % a re-analysis moves a section's intensity by: on 14 Dec
// Infohazard 3:07 slid from 94.5 % to 93.7 % and Track 2's 3:43 drop from 96.4 % to 93.9 %, and both stopped being peaks.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
// prepared cue sheets are test fixtures kept outside the shipped site (Lloyd 2026-12-17: nothing per-song is shipped); CUE_DIR overrides
const CUES = (process.env.CUE_DIR || 'C:/Users/Lloyd Gibbs/Claude Projects/lotron-garage-benchmark/cues').replace(/\/?$/, '/');
const ROOT = new URL('../', import.meta.url);
const sheet = id => JSON.parse(fs.readFileSync(CUES + `${id}.json`, 'utf8'));
const peakAt = (sh, t) => sh.sections.some(s => s.peak && s.t0 <= t && t < s.t1);

for (const [id, t, name] of [['ih', 140, 'Infohazard 2:20 (the 2:15 peak; its line lands on the bar at 2:16)'], ['ih', 190, 'Infohazard 3:10 (the 3:07 peak; line at 3:08)'], ['t1', 106, 'Track 2 1:46'], ['t1', 230, 'Track 2 3:50']])
  test(`${name} is a peak`, () => assert.ok(peakAt(sheet(id), t), `${name} (${t} s) is not in a peak section`));

test('the peak line sits clear of re-analysis noise: every section within 8 % of the top is a peak', () => {
  for (const { id } of JSON.parse(fs.readFileSync(CUES + 'index.json', 'utf8'))) {
    const S = sheet(id).sections, I = S.map(s => s.intensity), lo = Math.min(...I), hi = Math.max(...I);
    for (const s of S) assert.equal(s.peak, s.intensity >= lo + .92 * (hi - lo) - 1e-9, `${id} ${s.t0}: intensity ${(100 * (s.intensity - lo) / (hi - lo)).toFixed(1)} % of the range, peak ${s.peak}`);
  }
});

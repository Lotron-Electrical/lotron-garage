// The section name on screen follows the song's story (Lloyd 2026-12-15 03:00 "There needs to be a progressive story in each
// track. Sections in the music need to be understood and identified"). The designer already writes each scene's story beat
// (mus/compose.js storyOf: intro, build, drop, peak, climax, groove, breakdown, outro); the Music panel's line under the song name
// must name that beat, and a beat the song comes back to is numbered (Drop 1, Drop 2) so the viewer can follow the story.
// Red on the old status(), which named only the coarse section (Dream Dog read "Intro" through its whole build-up, never "Climax").
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'fs'; import { pathToFileURL } from 'url';
// prepared cue sheets are test fixtures kept outside the shipped site (Lloyd 2026-12-17: nothing per-song is shipped); CUE_DIR overrides
const CUES = (process.env.CUE_DIR || 'C:/Users/Lloyd Gibbs/Claude Projects/lotron-garage-benchmark/cues').replace(/\/?$/, '/');
const ROOT = decodeURIComponent(new URL('..', import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1');
const TRACKS = JSON.parse(fs.readFileSync(CUES + 'index.json', 'utf8')).map(x => x.id);
const sheetOf = id => JSON.parse(fs.readFileSync(CUES + id + '.json', 'utf8'));
const cm = await import(pathToFileURL(ROOT + 'mus/cues.js').href);
const nameAt = (show, t) => { show.frame(t); return show.status().split(' · ')[0] };

test('Dream Dog: the line names each beat of its story, in order', () => {
  const show = cm.makeCueShow(sheetOf('dd'));
  // hand-listened map (mus/UNDERSTANDING.md): pad intro, the chord loop rising into drop 1 at 0:51, the comedown, drop 2, the climax
  const want = [[5, 'Intro'], [35, 'Build-up 1'], [60, 'Drop 1'], [120, 'Breakdown'], [145, 'Build-up 2'], [158, 'Drop 2'], [170, 'Climax'], [230, 'Outro']];
  for (const [t, w] of want) assert.equal(nameAt(show, t), w, 'at ' + t + ' s');
});

test('every track: the line names the scene\'s own story beat, and the climax is named', () => {
  const WORD = { intro: 'Intro', build: 'Build-up', drop: 'Drop', peak: 'Peak', climax: 'Climax', groove: 'Groove', breakdown: 'Breakdown', outro: 'Outro' };
  for (const id of TRACKS) {
    const show = cm.makeCueShow(sheetOf(id)); let climax = false;
    for (const sc of show.scenes) { const t = (sc.t0 + sc.t1) / 2, n = nameAt(show, t); if (n === 'Climax') climax = true;
      assert.ok(sc.story in WORD, id + ' scene story ' + sc.story);
      assert.equal(n.replace(/ \d+$/, ''), WORD[sc.story], id + ' at ' + t.toFixed(1) + ' s') }
    if (show.scenes.some(sc => sc.story === 'climax')) assert.ok(climax, id + ': climax never named');
  }
});

test('a beat is numbered only when the song comes back to it, counting from 1 in play order', () => {
  for (const id of TRACKS) {
    const show = cm.makeCueShow(sheetOf(id)), seen = {};
    for (const sc of show.scenes) { const n = nameAt(show, (sc.t0 + sc.t1) / 2), m = n.match(/^(.*?)(?: (\d+))?$/), base = m[1], k = m[2] ? +m[2] : 0;
      (seen[base] = seen[base] || []).push(k) }
    // a drop the song comes back to must carry its number
    let drops = 0; show.scenes.forEach((sc, i) => { if (sc.story === 'drop' && show.scenes[i - 1]?.story !== 'drop') drops++ });
    if (drops > 1) assert.ok(seen.Drop && seen.Drop.includes(2), id + ': ' + drops + ' drops, never "Drop 2"');
    for (const [base, ks] of Object.entries(seen)) {
      const nums = [...new Set(ks)];
      if (nums.length === 1) { assert.equal(nums[0], 0, id + ': ' + base + ' heard once but numbered'); continue }
      assert.ok(!nums.includes(0), id + ': ' + base + ' numbered only some times ' + nums);
      for (let i = 1; i < ks.length; i++) assert.ok(ks[i] >= ks[i - 1], id + ': ' + base + ' numbers go backwards ' + ks);
      assert.equal(nums[0], 1, id + ': ' + base + ' starts at ' + nums[0]);
    }
  }
});

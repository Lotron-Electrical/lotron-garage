// A sung or played line that comes back is drawn as the same shape every time (Lloyd 2026-12-15 00:00, on the Dream Dog vocal
// clip: "Mrs random you need to find the patterns").
// Measured on what the show draws (mus/cues.js makeCueShow: the sheet's notes after the pace), per pitched part:
//   1. same shape  every play of a repeated phrase carries the same notes: same steps apart, same intervals (a note dropped or
//                  moved in one play is a different shape: the light reads random)
//   2. patterns    most of the vocal's written notes belong to a phrase heard 2+ times (Dream Dog before: 19 %; the tracker's
//                  slips made every return a different phrase)
//   3. no strays   no written phrase is a lone fragment under 3 sixteenths
//   4. whole       a pattern is a whole phrase: 3+ notes, or 2 held over half a bar. The first pass counted 2-note scraps as
//                  patterns (Dream Dog's hook came out as E4 D#4 x6 with the rest of each play grey), so 2 counted scraps, and
//                  its bar sat at 60 %; with scraps no longer counted the bar is 50 % (Infohazard's sung lines: 56 %)
//   5. the hook    Dream Dog's vocal hook (2:35-2:49, E4 E4 D#4 D#4 E4 C4 ...) is one pattern of 6+ notes heard 4+ times
// (2 and 3 read the written sheet: the pace thins what is drawn by scene, which is its own rule)
// Parts: every part the pattern pass ran on (tools/analyser/motifs.py marks it 'motifs'; Dream Dog's pad waits on Lloyd's answer
// to the pad clip). Tracks: every analysed sheet (mus/cues/index.json); PATTERN_TRACKS=dd narrows it.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'fs'; import { pathToFileURL } from 'url';
// prepared cue sheets are test fixtures kept outside the shipped site (Lloyd 2026-12-17: nothing per-song is shipped); CUE_DIR overrides
const CUES = (process.env.CUE_DIR || 'C:/Users/Lloyd Gibbs/Claude Projects/lotron-garage-benchmark/cues').replace(/\/?$/, '/');
const ROOT = decodeURIComponent(new URL('..', import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1');
const TRACKS = process.env.PATTERN_TRACKS ? process.env.PATTERN_TRACKS.split(',') : JSON.parse(fs.readFileSync(CUES + 'index.json', 'utf8')).map(x => x.id);
const PITCHED = /^(voice-ribbon|bass-bar|chord-bed|stars-)/;
const cm = await import(pathToFileURL(ROOT + 'mus/cues.js').href);
const drawn = id => { const sheet = JSON.parse(fs.readFileSync(CUES + id + '.json', 'utf8')); return { sheet, els: cm.makeCueShow(sheet).els } };

function plays(el) {   // phrase id -> play index -> its notes, as drawn
  const by = new Map();
  for (const e of el.events) { if (e[4] < 0) continue; const k = e[4]; if (!by.has(k)) by.set(k, new Map()); const m = by.get(k); if (!m.has(e[6])) m.set(e[6], []); m.get(e[6]).push(e) }
  return by;
}
const sig = (L, step) => { L = [...L].sort((a, b) => a[0] - b[0]); return L.map(e => Math.round((e[0] - L[0][0]) / step) + ':' + Math.round(e[2] - L[0][2])).join(' ') };

for (const id of TRACKS) {
  test(`${id}: every return of a phrase is drawn as the same shape`, () => {
    const { sheet, els } = drawn(id), step = sheet.per / 4, bad = [];
    for (const el of els) { if (!PITCHED.test(el.effect) || !el.motifs) continue;
      for (const [pid, m] of plays(el)) { if (m.size < 2) continue; const s = new Set([...m.values()].map(L => sig(L, step)));
        if (s.size > 1) bad.push(`${el.id} phrase ${pid}: ${s.size} different shapes over ${m.size} plays`) } }
    assert.deepEqual(bad.slice(0, 8), [], bad.length + ' phrase(s) drawn differently between plays');
  });
  test(`${id}: most of the vocal is patterns, not one-off notes`, () => {
    const { sheet } = drawn(id); const v = sheet.elements.find(e => e.effect === 'voice-ribbon'); if (!v || v.motifs?.from !== 'stem pitch') return;   // no voice, or not read off its own stem (no stems on disk for that run)
    const rep = new Set([...plays(v)].filter(([, m]) => m.size >= 2).map(([k]) => k));
    const share = v.events.filter(e => rep.has(e[4])).length / v.events.length;
    assert.ok(share >= .5, `only ${(100 * share).toFixed(0)} % of the vocal's ${v.events.length} notes are in a phrase heard twice or more`);
  });
  test(`${id}: no stray fragment under 3 sixteenths`, () => {
    const { sheet } = drawn(id), step = sheet.per / 4, bad = [];
    for (const el of sheet.elements) { if (!PITCHED.test(el.effect) || !el.motifs) continue;
      for (const [pid, m] of plays(el)) for (const [o, L] of m) { const t0 = Math.min(...L.map(e => e[0])), t1 = Math.max(...L.map(e => e[0] + e[1]));
        if (t1 - t0 < 2.5 * step) bad.push(`${el.id} phrase ${pid} play ${o} at ${t0.toFixed(2)} s`) } }
    assert.deepEqual(bad.slice(0, 8), [], bad.length + ' stray fragment(s)');
  });
  test(`${id}: every pattern is a whole phrase (3+ notes, or 2 held over half a bar), not a scrap`, () => {
    const { sheet } = drawn(id), bad = [];
    for (const el of sheet.elements) { if (!PITCHED.test(el.effect) || !el.motifs) continue;
      for (const p of el.phrases || []) { if (p.times.length < 2) continue; const span = p.rhythm[p.n - 1] + p.lens[p.n - 1] - p.rhythm[0];
        if (!(p.n >= 3 || (p.n === 2 && span >= 8))) bad.push(`${el.id} phrase ${p.id}: ${p.notes.join(' ')} x${p.times.length}`) } }
    assert.deepEqual(bad.slice(0, 8), [], bad.length + ' pattern(s) that are scraps');
  });
}
test('dd: the vocal hook at 2:35-2:49 is one pattern of 6+ notes heard 4+ times', t => {
  if (!TRACKS.includes('dd')) return t.skip('dd not in PATTERN_TRACKS');
  const v = JSON.parse(fs.readFileSync(CUES + 'dd.json', 'utf8')).elements.find(e => e.effect === 'voice-ribbon');
  const hook = (v.phrases || []).filter(p => p.n >= 6 && p.times.filter(x => x >= 155 && x < 170).length >= 4);
  assert.ok(hook.length >= 1, 'no 6+ note pattern plays 4+ times in 2:35-2:50; patterns there: ' + (v.phrases || []).filter(p => p.times.length > 1 && p.times.some(x => x >= 155 && x < 170)).map(p => p.notes.join(' ') + ' x' + p.times.length).join(' | '));
});

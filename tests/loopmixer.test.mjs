// The loop mixer (loops/mixer.js): garage big list #1 "Loop-mixer light show (real samples only, mix anything, song mode, section
// energy, vocals)" and Lloyd 2026-12-15 03:00 "There needs to be a progressive story in each track. Sections in the music need to be
// understood and identified". Runs in node: the plan and the cue sheet need no audio.
// Run: node --test tests/loopmixer.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CH, STORY, makePlan, replan, songSegs, sheetOf, loopSpec, segAt } from '../loops/mixer.js';
import { makeCueShow } from '../mus/cues.js';

const ALL = Object.fromEntries(CH.map(c => [c.id, true]));
function songSheet(on = ALL) {
  const P = makePlan(); P.mode = 'song'; P.segs = songSegs(0); P.songEnd = P.segs[P.segs.length - 1].b1;
  replan(P, on, 0, P.songEnd); return { P, sheet: sheetOf(P) };
}
// mean light over a grid of the ceiling across a window of song time
function meanLight(show, t0, t1) {
  let s = 0, n = 0; const o = [0, 0, 0];
  for (let t = t0; t < t1; t += .05) { show.frame(t); for (let u = -1; u <= 1; u += .2) for (let v = -1; v <= 1; v += .2) { show.add(u, v, o); s += o[0] + o[1] + o[2]; n++ } }
  return s / n;
}

test('song mode tells a story of named sections that rises to one peak', () => {
  const { sheet } = songSheet();
  assert.deepEqual(sheet.sections.map(s => s.name), ['Intro', 'Groove', 'Build-up', 'Drop', 'Breakdown', 'Build-up', 'Peak', 'Outro']);
  const L = sheet.sections.map(s => s.level), peaks = sheet.sections.filter(s => s.peak);
  assert.equal(peaks.length, 1, 'one peak');
  assert.equal(peaks[0].name, 'Peak');
  assert.ok(L.every((l, i) => i === 6 || l < L[6]), 'the peak is the highest section');
  assert.ok(L[0] < L[1] && L[1] < L[2] && L[2] < L[3], 'intro, groove, build-up, drop rise');
  assert.ok(L[5] > L[2] && L[5] < L[6], 'the second build-up is bigger than the first and leads into the peak');
  assert.ok(L[4] < L[3] && L[7] < L[6], 'breakdown and outro drop back');
  // every section line falls on a bar line and sections join end to end
  for (let i = 1; i < sheet.sections.length; i++) assert.equal(sheet.sections[i].t0, sheet.sections[i - 1].t1);
  for (const s of sheet.sections) assert.ok(sheet.bars.includes(s.t0));
});

test('the light show knows which section is playing', () => {
  const { sheet } = songSheet(), show = makeCueShow(sheet);
  sheet.sections.forEach((s, i) => { show.frame((s.t0 + s.t1) / 2); assert.equal(show.S.sec, i, s.name) });
  const peakSc = show.scenes.filter(sc => sc.peak); assert.ok(peakSc.length >= 1);
  const pk = sheet.sections.find(s => s.peak); assert.ok(peakSc.every(sc => sc.t0 >= pk.t0 - .01 && sc.t1 <= pk.t1 + .01), 'only the peak section composes as the peak');
});

test('the peak lights the ceiling more than the intro and the breakdown', () => {
  const { sheet } = songSheet(), show = makeCueShow(sheet), S = sheet.sections;
  const intro = meanLight(show, S[0].t0 + 2, S[0].t0 + 8), brk = meanLight(show, S[4].t0 + 2, S[4].t0 + 8), peak = meanLight(show, S[6].t0 + 2, S[6].t0 + 8);
  assert.ok(peak > intro * 1.5 && peak > brk * 1.5, `peak ${peak.toFixed(3)} intro ${intro.toFixed(3)} breakdown ${brk.toFixed(3)}`);
});

test('every sound drives its own light element, vocals included', () => {
  const { sheet } = songSheet(), ids = sheet.elements.map(e => e.id), effs = sheet.elements.map(e => e.effect);
  assert.equal(new Set(effs).size, effs.length, 'one owner per effect');
  for (const id of ['kick', 'snare', 'hat', 'cymbal', 'bass', 'synth-A', 'vocal', 'riser', 'impact']) assert.ok(ids.includes(id), id);
  const voc = sheet.elements.find(e => e.id === 'vocal').events;
  assert.ok(voc.every(v => v[2] >= 40 && v[2] <= 90), 'vocal notes are pitched');
  // a channel switched off is silent and dark everywhere
  const { sheet: s2, P } = songSheet({ ...ALL, kick: false, vocal: false });
  assert.ok(!s2.elements.some(e => e.id === 'kick' || e.id === 'vocal'));
  assert.ok(!P.A.some(a => a.ch === 'kick' || a.ch === 'vocal'));
});

test('a drop lands with a riser into it and an impact on it', () => {
  const { sheet } = songSheet(), ris = sheet.elements.find(e => e.id === 'riser').events, imp = sheet.elements.find(e => e.id === 'impact').events;
  for (const name of ['Drop', 'Peak']) {
    const d = sheet.sections.find(s => s.name === name);
    assert.ok(ris.some(r => Math.abs(r[0] + r[1] - d.t0) < .01), name + ': a riser ends on the drop');
    assert.ok(imp.some(r => Math.abs(r[0] - d.t0) < .01), name + ': an impact on the drop');
  }
});

test('loop mode: the channels that are on set the section energy and its name', () => {
  const none = loopSpec({}), keys = loopSpec({ keys: true, hat: true }), groove = loopSpec({ kick: true, hat: true, keys: true }),
    drop = loopSpec({ kick: true, bass: true, snare: true, hat: true, keys: true, vocal: true });
  assert.equal(none.role, 'intro'); assert.equal(keys.role, 'intro'); assert.equal(groove.role, 'groove'); assert.equal(drop.role, 'drop');
  assert.ok(keys.level < groove.level && groove.level < drop.level, 'more channels, more energy');
  assert.equal(loopSpec({ keys: true, vocal: true }, 'drop').name, 'Breakdown', 'the kick leaving after a drop is a breakdown');
});

test('loop mode: a change lands on the next bar and keeps what already played', () => {
  const on = { ...ALL }, P = makePlan(); P.segs = [{ ...loopSpec(on), b0: 0, b1: 1e9 }]; replan(P, on, 0, 32);
  const B = 9, tB = P.barT[B], before = P.A.filter(a => a.ch === 'kick' && a.t < tB).length;
  on.kick = false; P.segs[0].b1 = B; P.segs.push({ ...loopSpec(on, P.segs[0].role), b0: B, b1: 1e9 }); replan(P, on, B, 40);
  assert.equal(P.A.filter(a => a.ch === 'kick' && a.t < tB).length, before, 'the bars already played are kept');
  assert.ok(!P.A.some(a => a.ch === 'kick' && a.t >= tB - 1e-6), 'no kick from the next bar on');
  assert.notEqual(segAt(P, B).role, 'drop', 'without the kick it is no longer a drop');
  const sheet = sheetOf(P); assert.equal(sheet.sections.length, 2); assert.equal(sheet.sections[1].t0, tB);
});

test('real recorded samples only, every one credited', () => {
  const dir = fileURLToPath(new URL('../loops/', import.meta.url)), cr = readFileSync(dir + 'CREDITS.md', 'utf8');
  for (const f of [...CH.map(c => c.f), 'riser.mp3', 'impact.mp3', 'chop.mp3']) { assert.ok(existsSync(dir + f), f + ' exists'); assert.ok(cr.includes(f), f + ' credited') }
  assert.ok(!/real recording/i.test(cr) && !/recorded sounds/i.test(readFileSync(dir + 'mixer.js', 'utf8')), 'drum-machine samples are not called recordings');
  const src = readFileSync(dir + 'mixer.js', 'utf8');
  assert.ok(!/createOscillator|OscillatorNode|createPeriodicWave/.test(src), 'nothing synthesised');
});

test('the song is the length of its story', () => {
  const { sheet } = songSheet(), bars = STORY.reduce((s, x) => s + x.bars, 0);
  assert.ok(Math.abs(sheet.dur - bars * 240 / 124) < .05);
});

test('the riser plays forwards; only the stand-in crash is reversed (review 2026-12-15)', async () => {
  const { pickBuf } = await import('../loops/mixer.js');
  const R = { n: 'riser' }, C = { n: 'crash' }, K = { n: 'kick' }, V = { n: 'mine' };
  assert.deepEqual(pickBuf({ ch: 'riser' }, { riser: R, crash: C }, {}), { buf: R, rev: false }, 'the real riser rises');
  assert.deepEqual(pickBuf({ ch: 'riser' }, { crash: C }, {}), { buf: C, rev: true }, 'a missing riser: the crash backwards');
  assert.deepEqual(pickBuf({ ch: 'impact' }, { kick: K }, {}), { buf: K, rev: false });
  assert.deepEqual(pickBuf({ ch: 'vocal' }, { vocal: R }, { vocal: V }), { buf: V, rev: false }, 'your own sound wins');
  assert.equal(pickBuf({ ch: 'riser' }, {}, {}), null);
  const { P } = songSheet(); assert.ok(P.A.filter(a => a.ch === 'riser').every(a => !a.rev), 'no riser hit asks to be reversed');
});

test('the first Play is a Groove: the story starts low and one more channel lifts it into a Drop', async () => {
  const { createMixer } = await import('../loops/mixer.js');
  const on = { ...createMixer({}).on };
  assert.equal(loopSpec(on).role, 'groove');
  assert.equal(loopSpec({ ...on, snare: true }).role, 'drop');
});

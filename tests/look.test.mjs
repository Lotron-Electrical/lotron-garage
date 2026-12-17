// Each song gets its own look from its own music (Lloyd 2026-12-17: "the other songs can't look like dream dog either"):
// director/look.mjs reads only the song's analysed mood (key, minor, tempo, drive, brightness), never a name or id.
//   node --test tests/look.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict';
import { lookOf, metric } from '../director/look.mjs';
const BASE = { ice: [.015, .51, 1], gold: [1, .41, .017], rose: [1, .018, .24] };
const mood = o => ({ mood: { key: 9, minor: true, bpm: 150, drive: .67, bright: .46, ...o } });
const far = (a, b) => Object.keys(a).some(k => a[k].some((v, i) => Math.abs(v - b[k][i]) > .1));
test('a different key or tempo gives different inks', () => {
  const a = lookOf(mood({}), BASE).palette;
  assert.ok(far(a, lookOf(mood({ key: 2 }), BASE).palette), 'key');
  assert.ok(far(a, lookOf(mood({ minor: false, key: 4 }), BASE).palette), 'mode and key');
});
test('a relative major and minor share their place on the wheel', () => {
  assert.equal(lookOf(mood({ key: 9, minor: true }), BASE).fifths, lookOf(mood({ key: 0, minor: false }), BASE).fifths);
});
test('drive sets the outline: a soft song is rounder than a driving one', () => {
  assert.ok(lookOf(mood({ drive: .2 }), BASE).p > lookOf(mood({ drive: .9 }), BASE).p);
  const m = metric(1); assert.ok(Math.abs(m(.3, .4) - .7) < 1e-9); assert.ok(Math.abs(metric(2)(.3, .4) - .5) < 1e-9);
});
test('the look reads the music only: a name or id changes nothing', () => {
  const a = lookOf(mood({}), BASE), b = lookOf({ ...mood({}), id: 'dd', title: 'Dream Dog', name: 'x' }, BASE);
  assert.deepEqual(a, b);
});
// The figure space (Lloyd 2026-12-17: "the other songs can't look like dream dog either"): every song folds the figures its
// own way, never the plain shared drawing, and the fold is read from the music only.
import { spaceOf, warp } from '../director/look.mjs';
test('every song folds the figures: 3 to 6 points or a band, never the plain drawing', () => {
  const kinds = new Set(), folds = new Set();
  for (let key = 0; key < 12; key++) for (const minor of [false, true]) for (const bpm of [80, 100, 120, 140, 160]) for (const articulation of [.3, .9]) {
    const S = spaceOf(mood({ key, minor, bpm }), { articulation, depth: .6, hand: 1 });
    assert.ok(S.fold >= 3 && S.fold <= 6, 'fold ' + S.fold); kinds.add(S.kind); folds.add(S.fold);
    const [u, v] = warp(S).at(.7, .3); assert.ok(Math.hypot(u - .7, v - .3) > .02, 'plain drawing at ' + JSON.stringify(S));
  }
  assert.deepEqual([...kinds].sort(), ['band', 'rosette']); assert.equal(folds.size, 4);
});
test('the fold reads the music, never a name or id', () => {
  const g = { articulation: .5, depth: .6, hand: 1 };
  assert.deepEqual(spaceOf(mood({}), g), spaceOf({ ...mood({}), id: 'dd', title: 'Dream Dog', name: 'x' }, g));
  assert.notDeepEqual(spaceOf(mood({}), g), spaceOf(mood({ key: 2 }), g));
});

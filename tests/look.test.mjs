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

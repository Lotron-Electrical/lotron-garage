// Car edit (Lloyd 2027-01-01 "cool edit moves, angles and effects like this to the music. Make sure you understand the link between
// the music and the visuals"): the camera follows the rules measured in his 13 reels, and only the song's own hits move it.
//   node --test tests/edit.test.mjs        PLAN=1 prints the shot list of each real song on this machine
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'fs';
import { planEdit, castShots, editAt, liveEdit, hitsOf, STRONG, FLASH_GAP } from '../director/edit.mjs';
import { sheetFromSong } from '../mus/cues.js';

// a song made here: 8 bars quiet, 8 bars build, 16 bars drop, 8 bars quiet. `slip` moves every hit; `mute` drops the drums between two times
function made({ bpm = 124, slip = 0, mute = [-1, -1] } = {}) {
  const per = 60 / bpm, bar = 4 * per, K = [], S = [], H = [], N = [];
  const put = (L, t, s) => { if (t < mute[0] || t >= mute[1]) L.push([t + slip, .1, -1, s]) };
  for (let b = 0; b < 160; b++) { const t = b * per, i = b >> 2, loud = i >= 16 && i < 32;
    if (loud) { put(K, t, 1); if (b % 2) put(S, t, 1); put(H, t + per / 2, .8) } else if (b % 2 === 0) N.push([t + slip, .3, 60 + b % 5, .5]) }
  const sec = (a, b, role, level, peak = false) => ({ t0: a * bar, t1: b * bar, role, level, peak });
  return { dur: 160 * per, per, bpm, bars: Array.from({ length: 40 }, (_, i) => i * bar + slip), elements: [['kick', K], ['snare', S], ['hat', H], ['synth-A', N]].map(([id, events]) => ({ id, events })),
    sections: [sec(0, 8, 'intro', .3), sec(8, 16, 'breakdown', .4), sec(16, 32, 'drop', 1, true), sec(32, 40, 'outro', .3)] };
}
const near = (L, t) => L.reduce((m, x) => Math.min(m, Math.abs(x - t)), 9);
const beats = (s, per) => (s.t1 - s.t0) / per;

test('every cut in a loud part lands on a strong hit', () => {
  const p = planEdit(made()), strong = p.hits.filter(h => h.s >= STRONG).map(h => h.t), loud = p.shots.filter(s => s.kind === 'peak');
  assert.ok(loud.length > 20, 'too few shots: ' + loud.length);
  for (const s of loud) assert.ok(near(strong, s.t0) < 1e-6, `cut at ${s.t0.toFixed(3)} has no hit under it`);
});
test('the hits move the cuts: slide the drums and every cut slides with them, take them away and the cutting stops', () => {
  const a = planEdit(made()), b = planEdit(made({ slip: .037 }));
  const A = a.shots.filter(s => s.kind === 'peak').map(s => s.t0), B = b.shots.filter(s => s.kind === 'peak').map(s => s.t0);
  assert.equal(A.length, B.length); A.forEach((t, i) => assert.ok(Math.abs(B[i] - t - .037) < 1e-3));
  const per = 60 / 124, m = [80 * per - .01, 96 * per - .01], c = planEdit(made({ mute: m }));
  assert.equal(c.shots.filter(s => s.t0 > m[0] && s.t0 < m[1]).length, 0, 'a cut with no sound under it');
  assert.ok(a.shots.filter(s => s.t0 > m[0] && s.t0 < m[1]).length > 4);
});
test('a new part with nothing playing yet gets no cut: the camera waits for its first hit, and the drop is that hit', () => {
  const per = 60 / 124, m = [63 * per, 67 * per - .01], p = planEdit(made({ mute: m })), H = p.hits.map(h => h.t);
  for (const s of p.shots.slice(1)) assert.ok(near(H, s.t0) < 1e-6, `cut at ${s.t0.toFixed(3)} has no hit under it`);
  assert.ok(Math.abs(p.shots.find(s => s.arrive).t0 - 67 * per) < .02); assert.ok(Math.abs(p.drops[0] - 67 * per) < .02);
});
test('the shape of the reels: a wide held up to the drop, even one-beat close-ups from it, then a long shot that surges', () => {
  const p = planEdit(made()), d = p.shots.findIndex(s => s.arrive), per = p.per;
  assert.ok(d > 0 && Math.abs(p.shots[d].t0 - 64 * per) < .01, 'the drop is not a cut');
  assert.ok(!p.shots[d - 1].close && beats(p.shots[d - 1], per) >= 4, 'the shot before the drop is not held');
  for (let i = d; i < d + 4; i++) assert.ok(p.shots[i].close && Math.abs(beats(p.shots[i], per) - 1) < .1, `shot ${i - d} after the drop is ${beats(p.shots[i], per)} beats`);
  assert.ok(!p.shots[d + 4].close && p.shots[d + 4].surge.length >= 1, 'no long shot with a surge after the run');
});
test('a surge is fastest on its hit', () => {
  const p = planEdit(made()), s = p.shots.find(s => s.surge.length);
  for (const h of s.surge) { let best = 0, at = 0; for (let t = h.t - .2; t < h.t + .2; t += .002) { const v = editAt(p, t).surge; if (v > best) { best = v; at = t } } assert.ok(Math.abs(at - h.t) < .01, `${at} is not ${h.t}`) }
});
test('a flash only ever sits on a cut, the drop has the biggest, and there are never more than two a second', () => {
  const p = planEdit(made()), f = p.shots.filter(s => s.flash);
  assert.equal(Math.max(...f.map(s => s.flash)), p.shots.find(s => s.arrive).flash);
  for (let i = 1; i < f.length; i++) assert.ok(f[i].t0 - f[i - 1].t0 >= FLASH_GAP);
  for (let t = 0; t < p.dur; t += .01) if (editAt(p, t).flash > .5) assert.ok(near(p.shots.map(s => s.t0), t) < .1, 'a flash away from a cut at ' + t);
});
test('a whip or a spin only ever carries one shot into the next: out of a close-up run, into a long shot, turning one way through the cut', () => {
  const p = planEdit(made()), W = p.shots.filter(s => s.whip); assert.ok(W.length >= 2, W.length + ' whips');
  for (const s of W) { const q = p.shots[p.shots.indexOf(s) - 1]; assert.ok(q.close && !s.close, 'not from a close-up into a long shot');
    const a = editAt(p, s.t0 - .004), b = editAt(p, s.t0 + .001), k = s.whip === 'spin' ? 'spin' : 'whip'; assert.ok(Math.abs(a[k]) > .8 && Math.abs(b[k]) > .8 && a[k] * b[k] < 0, `${a[k]} then ${b[k]}`) }
  assert.ok(new Set(W.map(s => s.whip)).size === 2, 'whips and spins take turns');
  for (let t = 0; t < p.dur; t += .01) { const e = editAt(p, t); if (Math.abs(e.whip) + Math.abs(e.spin) > .05) assert.ok(near(W.map(s => s.t0), t) < .2, 'turning away from a cut at ' + t); const c = editAt(p, t, true); assert.equal(Math.abs(c.whip) + Math.abs(c.spin), 0) }
});
test('dark is the half beat before a drop, or a blink right before a run of close-ups, and no longer; reduced motion takes out flash, shake, punch and dark', () => {
  const p = planEdit(made()), t = p.drops[0]; let n = 0;
  const blink = p.shots.filter(s => s.blink).map(s => s.t0); assert.ok(blink.length >= 2, blink.length + ' blinks');
  for (const b of blink) { assert.ok(editAt(p, b - .005).dark > .8, 'not dark before ' + b); assert.equal(editAt(p, b + .001).dark, 0); assert.equal(editAt(p, b - .1).dark, 0) }
  for (let x = 0; x < p.dur; x += .01) if (editAt(p, x).dark > .5 && !blink.some(b => x > b - .1 && x < b)) n++;
  assert.ok(n * .01 < .5 * p.per + .02); assert.ok(editAt(p, t - .02).dark > .9); assert.equal(editAt(p, t + .01).dark, 0);
  for (let x = t - 1; x < t + 2; x += .01) { const e = editAt(p, x, true); assert.equal(e.flash + e.shake + e.punch + e.dark, 0) }
});
test('the camera goes one way through a shot and never leaves it; the same second always gives the same picture', () => {
  const p = planEdit(made()); let i = -1, q = 0;
  for (let t = 0; t < p.dur - .01; t += 1 / 60) { const e = editAt(p, t); assert.ok(e.p >= -1e-9 && e.p <= 1 + 1e-9, 'progress ' + e.p); if (e.i === i) assert.ok(e.p >= q - 1e-9, 'went back at ' + t); i = e.i; q = e.p }
  assert.deepEqual(editAt(p, 33.3), editAt(p, 33.3));
});
test('no angle twice running', () => {
  const p = castShots(planEdit(made()), [0, 1, 2, 3], [4, 5, 6]);
  for (let i = 1; i < p.shots.length; i++) assert.notEqual(p.shots[i].angle, p.shots[i - 1].angle);
});
test('a song with no hits at all still gives one steady shot', () => {
  const s = made(); s.elements = []; const p = planEdit(s); assert.ok(p.shots.length >= 1); assert.ok(Number.isFinite(editAt(p, 10).p));
});
// live: a kick every beat, then nothing, then kicks again, as FFT frames
function hum(L, seconds, kickAt) { const hz = 44100 / 2048; let t = 0;
  for (let i = 0; i < seconds * 60; i++) { t = i / 60; const d = kickAt(t), b = new Float32Array(1024).fill(-100); for (let k = 1; k < 8; k++) b[k] = d < .3 ? -20 - 60 * d : -80; for (let k = 100; k < 300; k++) b[k] = d < .05 ? -45 : -90; L.hear(t, 1 / 60, b, hz, .5) } return t }
test('live: cuts land on the hits heard, and none come while it is silent', () => {
  const L = liveEdit([0, 1, 2], [3, 4]);
  hum(L, 24, t => t > 10 && t < 14 ? 9 : t % .5);
  const c = L.plan.shots.slice(1).map(s => s.t0); assert.ok(c.length > 8, 'only ' + c.length + ' cuts');
  for (const t of c) assert.ok(Math.min(t % .5, .5 - t % .5) < .04, `cut at ${t} is off the kick`);
  assert.equal(c.filter(t => t > 10.1 && t < 13.95).length, 0);
});
test('live: the picture never jumps back inside a shot', () => {
  const L = liveEdit([0, 1, 2], [3, 4]); let n = -1, q = 0; const hz = 44100 / 2048;
  for (let i = 0; i < 1200; i++) { const t = i / 60, d = t % .5, b = new Float32Array(1024).fill(-100); for (let k = 1; k < 8; k++) b[k] = -20 - 60 * d; L.hear(t, 1 / 60, b, hz, .5);
    const e = editAt(L.plan, t), s = L.plan.shots[e.i]; if (s.n === n) assert.ok(e.p >= q - 1e-9, `back at ${t}: ${q} to ${e.p}`); n = s.n; q = e.p }
});

// the five real songs, where their analysis is on this machine
const BENCH = (process.env.BENCH_DIR || 'C:/Users/Lloyd Gibbs/Claude Projects/lotron-garage-benchmark').replace(/\/?$/, '/'), F32 = ['pace', 'bassP', 'hat', 'bass', 'pad', 'energy', 'bright'];
const REAL = ['dd', 'ih', 'wo', 'rb', 'uw'].filter(id => fs.existsSync(BENCH + 'analysis/' + id + '.json'));
for (const id of REAL) test('real song ' + id + ': cuts on strong hits, faster when it is loud', () => {
  const s = JSON.parse(fs.readFileSync(BENCH + 'analysis/' + id + '.json', 'utf8')); for (const k of F32) if (s[k]) s[k] = Float32Array.from(s[k], v => v === null ? NaN : v);
  const sheet = sheetFromSong(s), p = planEdit(sheet, s), strong = hitsOf(sheet).filter(h => h.s >= STRONG).map(h => h.t), loud = p.shots.filter(q => q.kind !== 'calm'), calm = p.shots.filter(q => q.kind === 'calm');
  if (process.env.PLAN) { console.log(`\n${id} ${s.dur.toFixed(0)} s ${sheet.bpm} bpm: ${p.shots.length} shots, drops ${p.drops.map(t => t.toFixed(1))}, flashes ${p.shots.filter(q => q.flash).length}`);
    for (const c of sheet.sections) { const q = p.shots.filter(x => x.t0 >= c.t0 - .3 && x.t0 < c.t1 - .3); console.log(`  ${c.t0.toFixed(1)}-${c.t1.toFixed(1)} ${c.role}${c.peak ? ' PEAK' : ''} ${c.level}: ${q.length} shots, beats ${q.slice(0, 24).map(x => beats(x, p.per).toFixed(1)).join(' ')}`) } }
  const on = loud.filter(q => near(strong, q.t0) < .001).length / Math.max(1, loud.length);
  assert.ok(on >= .9, `${id}: only ${on.toFixed(2)} of the loud cuts are on a strong hit`);
  const len = L => L.length ? L.reduce((a, q) => a + q.t1 - q.t0, 0) / L.length : 99;
  if (calm.length && loud.length) assert.ok(len(loud) < len(calm), `${id}: loud ${len(loud)} s, calm ${len(calm)} s`);
});

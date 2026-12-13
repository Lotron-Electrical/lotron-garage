// motiffx.js on made-up figures (no audio needed): Codex review 2026-12-14 findings, each kept from coming back
import test from 'node:test'; import assert from 'node:assert/strict';
import { motifFrame, motifPix, planMotif } from '../mus/motiffx.js';
const pal = { warm: [[1, .8, .3], [1, .6, .2], [1, .4, .3], [1, .9, .6]], cold: [.2, .5, 1] };
const M = (o = {}) => ({ steps: [0, -2, -3, 7], ioi: [0, .2, .4, .6], rh: [[0, .2, .4, .6]], occ: [[0, 62, 1, 0, 0], [2, 62, 1, 1, 0]], delay: .4, fb: .85, echoes: 6, ...o });
const plan = (styles) => styles.map((s, i) => ({ t: i * 2, style: s, grow: 0, e: .9, lift: 0, str: 1, ri: 0 }));
const total = (L, u, v) => { const a = [0, 0, 0]; motifPix(u, v, L, a); return a[0] + a[1] + a[2] };

test('a kaleidoscope statement does not fold another statement still sounding', () => {
  const L = []; motifFrame(M(), plan(['firework', 'kaleido']), 2.1, pal, L);
  const fw = []; motifFrame(M(), plan(['firework', 'comet']).map((p, i) => i ? { ...p, t: 99 } : p), 2.1, pal, fw);   // the firework alone
  // somewhere the firework alone is bright, the mixed frame is at least as bright (it was folded away before)
  // (looked for outside the mirror wedge, 0 to 30 degrees, where a fold moves the dot)
  let best = [0, 0, 0]; for (let j = 0; j < 46; j++) for (let i = 0; i < 40; i++) { const u = (i + .5) / 20 - 1, v = (j + .5) / 23 - 1, an = Math.atan2(v, u); if (an >= 0 && an <= Math.PI / 6) continue; const k = total(fw, u, v); if (k > best[2]) best = [u, v, k] }
  assert.ok(best[2] > .2, 'firework visible alone');
  const kal = []; motifFrame(M(), plan(['firework', 'kaleido']).map((p, i) => i ? p : { ...p, t: -99 }), 2.1, pal, kal);   // the kaleidoscope alone
  const mixed = total(L, best[0], best[1]) - total(kal, best[0], best[1]);   // what the firework adds in the mixed frame
  assert.ok(mixed >= best[2] * .99, `firework at ${best[0].toFixed(2)},${best[1].toFixed(2)} folded away: adds ${mixed.toFixed(2)}, alone ${best[2].toFixed(2)}`);
});

test('no figure ever builds more than its primitive cap, however dense', () => {
  const dense = M({ ioi: [0, .02, .04, .06], rh: [[0, .02, .04, .06]], delay: .15 }), L = [];
  for (let t = 0; t < 3; t += .05) { motifFrame(dense, plan(['firework', 'firework']), t, pal, L); assert.ok(L.length / 11 <= 160, `t ${t.toFixed(2)}: ${L.length / 11} primitives`) }
});

test('a figure with no delay behind it draws no repeats', () => {
  const dry = M({ echoes: 0 }), L = []; motifFrame(dry, plan(['firework']), .6 + .4 + .03, pal, L);
  assert.ok(L.tags.every(g => g < 4), 'only played notes (tag < 4), got ' + [...new Set(L.tags)].join(','));
});

test('planMotif: nothing found, nothing drawn', () => { assert.equal(planMotif(null, {}), null) });

test('two shows: one show drawing a firework does not turn off the other show\'s kaleidoscope (Codex 2nd pass)', () => {
  const A = [], B = []; motifFrame(M(), plan(['kaleido']), .7, pal, A); const before = total(A, .3, .05);
  motifFrame(M(), plan(['firework']), .7, pal, B); const after = total(A, .3, .05);
  assert.ok(before > .1 && Math.abs(after - before) < 1e-9, `kaleidoscope ${before.toFixed(2)} -> ${after.toFixed(2)}`);
});

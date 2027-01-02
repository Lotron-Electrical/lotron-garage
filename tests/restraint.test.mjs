// The white limit on the finished picture (director/restraint.mjs), on made-up frames, so it runs on any machine.
// The loud tests measure the same thing over whole songs but need the song fixtures.
//   node --test tests/restraint.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict';
import { restrain } from '../director/restraint.mjs';
const W = 44, H = 34, show = x => Math.sqrt(x / (x + .44));
function draw(paint, energy = 1) {
  const p = restrain({ frame() {}, add(x, y, o) { const c = paint(x, y); for (let k = 0; k < 3; k++) o[k] = c[k]; return o } }, () => energy), out = [];
  p.frame(0);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) out.push(p.add((i + .5) / 22 - 1, (j + .5) / 17 - 1, [0, 0, 0]).slice());
  return out;
}
const white = P => { let w = 0, n = 0; for (const c of P) { const v = c.map(show), y = .2126 * v[0] + .7152 * v[1] + .0722 * v[2], hi = Math.max(...v), lo = Math.min(...v); if (y > .18) { n++; if ((hi - lo) / hi < .3 && y > .45) w++ } } return w / n };
const ring = (x, y) => Math.max(0, 1 - Math.abs(Math.hypot(x, y) - .6) / .15);
test('a figure flashed white gets its colour back, its brightest part stays white, nothing gets dimmer', () => {
  const lace = (x, y) => { const k = ring(x, y); return [k, .8 * k, .75 * k] }, P = draw(lace);
  assert.ok(white(P) <= .34, `white share ${white(P).toFixed(2)}`); assert.ok(white(P) > .05, 'the core keeps its white');
  P.forEach((c, i) => { const was = lace((i % W + .5) / 22 - 1, (Math.floor(i / W) + .5) / 17 - 1); assert.ok(Math.abs(Math.max(...c) - Math.max(...was)) < 1e-9) });
});
test('a coloured figure with a little white is left alone', () => {
  const f = (x, y) => { const k = ring(x, y); return Math.hypot(x - .6, y) < .1 ? [k, k, k] : [k, .1 * k, .3 * k] };
  draw(f).forEach((c, i) => assert.deepEqual(c, f((i % W + .5) / 22 - 1, (Math.floor(i / W) + .5) / 17 - 1)));
});
test('a quiet scene keeps its white', () => {
  const f = (x, y) => { const k = ring(x, y); return [k, .8 * k, .75 * k] };
  draw(f, .549).forEach((c, i) => assert.deepEqual(c, f((i % W + .5) / 22 - 1, (Math.floor(i / W) + .5) / 17 - 1)));
});
test('black, pure white and a light with no colour at all never turn into bad numbers', () => {
  for (const c of [[0, 0, 0], [1, 1, 1], [50, 50, 50], [1e-9, 0, 0]]) for (const o of draw(() => c)) assert.ok(o.every(v => Number.isFinite(v) && v >= 0));
});

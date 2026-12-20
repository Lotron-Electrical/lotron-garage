// Lloyd 2026-12-20: "I've been using the music visualiser on the garage simulator and the patterns and animations don't match
// the music". Measured on the live show (Infohazard 1:50-4:06, the drum sections, where the kick shells of the weave layer own
// all the light): each beat's light crested half a beat AFTER its kick (median phase .54) and the ceiling was darker on the
// kick than over its beat 46 % of the time. A shell was born at .14 and held full energy while it grew, so its light rose with
// its outline and peaked on the off-beat. This drives the kick shells alone on a steady beat and checks that the light of
// every beat is brightest on its own kick and never swells after it.
//   node --test tests/kick-crest.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict';
import { layered } from '../director/weave.mjs';

const FPS = 60, W = 44, H = 34, per = .4054, F = 43.0664;
function show({ weight, open, split = .32, returning = false, sync = 1 }) {
  const t0 = 2, beats = 24, attacks = [], end = t0 + beats * per + 4;
  for (let i = 0; i < beats; i++) attacks.push({ at: t0 + i * per, v: .55 + .4 * (i % 4 === 0), depth: .5, air: .65, heat: .7, energy: .7, section: 0 });
  const changes = [{ at: t0, split, contour: [.05, .5, -.28, .05, -.5, .05, .3, -.1], open, weight, sync, returning }];
  const piece = { start: t0, end, kind: 'exchange', bar: { slots: [0, 2, 3, 4, 6, 7, 8, 10, 12, 14], pitches: [61, 66, 61, 53, 69, 62, 64, 66, 61, 57] },
    notes: [], replies: [], attacks, lift: [], upper: [], changes };
  const design = { lead: [.69, 1, .01], answer: [.47, .01, 1] };
  const story = { endOfMusic: end, scenes: [{ start: 0, A: 'a', B: 'b' }], composition: { parts: [{ layout: { design } }],
    id: { turn: -.1, curve: -.28, depth: .56, hand: 1, aspect: .66, phase: 2.69, pitchAxis: -.79 },
    weave: { pieces: [piece], ranges: [76, 83], ref: 1, per, downbeat: t0 } } };
  const n = Math.ceil(end * F) + 4, song = { F, spectrum: { E: [Float32Array.from({ length: n }, () => 1)] } };
  return { layer: layered(story, song, null), kicks: attacks.map(a => a.at) };
}
function light(layer, t) {
  layer.frame(t); let s = 0; const o = [0, 0, 0];
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { o[0] = o[1] = o[2] = 0; layer.add((i + .5) / 22 - 1, (j + .5) / 17 - 1, o);
    const v = o.map(x => Math.sqrt(Math.max(0, x) / (Math.max(0, x) + .44))); s += .2126 * v[0] + .7152 * v[1] + .0722 * v[2] }
  return s / W / H;
}
for (const mode of [{ weight: .09, open: 0 }, { weight: .5, open: .2 }, { weight: .92, open: .6, returning: true }])
  test(`kick shells (weight ${mode.weight}, open ${mode.open}): every beat is brightest on its kick`, () => {
    const { layer, kicks } = show(mode), crest = [], darker = [];
    for (let i = 4; i < kicks.length - 1; i++) {          // past the first bar, once shells overlap as in a song
      const f0 = Math.round(kicks[i] * FPS), f1 = Math.round(kicks[i + 1] * FPS), L = [];
      for (let f = f0; f < f1; f++) L.push(light(layer, f / FPS));
      const mean = L.reduce((a, b) => a + b) / L.length;
      crest.push(L.indexOf(Math.max(...L)) / L.length); darker.push(L[1] < mean);
    }
    const late = crest.filter(p => p > .15).length, dark = darker.filter(Boolean).length;
    console.log(`weight ${mode.weight}: crest phase ${crest.map(p => p.toFixed(2)).join(' ')}; kick darker than its beat ${dark} of ${darker.length}`);
    assert.equal(late, 0, `${late} of ${crest.length} beats crest after the first 15 % of the beat (phases ${crest.map(p => p.toFixed(2)).join(' ')})`);
    assert.equal(dark, 0, `${dark} of ${darker.length} kicks are darker than their own beat`);
  });

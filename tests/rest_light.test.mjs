// A loud scene is not dark while the music plays on (manager 2026-12-15 11:14, on Lloyd's "How's the music visualiser": Dream Dog
// 3:11-3:13 went near black over a kick rest; sceptic list 8 fault 1 "a loud scene whose lead rests is dark"). Measured on the cue
// show the page plays, 30 fps, the 20 x 23 dot sample and luminance of tests/contrast.test.mjs: a dark frame is a mean under DARK.
//   1. Dream Dog 3:09-3:12: the kick rests 3.2 s under the synth line; the support steps up (rest scene, mus/compose.js)
//   2. Dream Dog 0:51: the drop opens on a 2.9 s sub-bass note struck 0.1 s before its bar; it is drawn (carry, mus/cues.js) to its
//      end at 54.09 s (the 0.36 s to the next bass note is the music's own rest)
//   3. every track: no dark run over 1 s inside a drop, a peak or the climax while the music plays (Lloyd 2026-12-15 12:14 "the
//      pattern on the ceiling. This is ninajirachi infohazard. It's during the peak of the song and it's not reacting really much at
//      all"; 17 such runs on 772976c, 0 since mus/compose.js lightRests). A run where nothing sounds (no onset and no held note of any
//      element covers half of it) is a break in the music: dark by choice, listed, never counted (Track 5 3:58, 1.3 s of silence)
//   4. Infohazard's climax moves with its kick: the light's swing inside each beat is at least SWING (it was 0.26: the disc held lit)
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'fs'; import { pathToFileURL } from 'url';
const ROOT = decodeURIComponent(new URL('..', import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1');
const GW = 20, GH = 23, FPS = 30, DARK = .01;
const px = { setRGB(r, g, b) { this.v = .2126 * Math.min(1, r) + .7152 * Math.min(1, g) + .0722 * Math.min(1, b) } };
const cm = await import(pathToFileURL(ROOT + 'mus/cues.js').href);
const showOf = id => { const sheet = JSON.parse(fs.readFileSync(ROOT + 'mus/cues/' + id + '.json', 'utf8')); return { sheet, show: cm.makeCueShow(sheet) } };
const meanAt = (show, t) => { show.frame(t); let s = 0; for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) { const u = (i + .5) / (GW / 2) - 1, v = (j + .5) / (GH / 2) - 1; show.pix(u, v, u, v, px); s += px.v } return s / (GW * GH) };
const darkIn = (show, a, b) => { const out = []; for (let t = a; t < b; t += 1 / FPS) if (meanAt(show, t) < DARK) out.push(+t.toFixed(2)); return out };

test('Dream Dog 3:09-3:12: the kick rests, the synth line keeps the room lit', () => {
  const { show } = showOf('dd'), d = darkIn(show, 189.3, 191.6);
  assert.ok(d.length <= 3, `${d.length} dark frames in the rest (first ${d[0]} s)`);
  // and the melody holds the room, not a few dots at its edge: median frame at least 0.02 (0.016 with the support left at the side)
  const m = []; for (let t = 189.6; t < 191.6; t += 1 / FPS) m.push(meanAt(show, t)); m.sort((a, b) => a - b);
  assert.ok(m[m.length >> 1] >= .02, `median ${m[m.length >> 1].toFixed(4)} through the rest`);
});

test('Dream Dog 0:51: the drop opens on its sub-bass, lit', () => {
  const { show } = showOf('dd'), d = darkIn(show, 51.35, 54.05);
  assert.ok(d.length <= 3, `${d.length} dark frames after the drop line (first ${d[0]} s)`);
  show.frame(52); assert.ok(show.S.prims.some(q => q.el === 'bass'), 'the sub-bass note is not drawn at 52 s');
});

test('Dream Dog 0:54: the carried sub-bass lets go over its release, never cut in one frame', () => {
  // (review 15 Dec of 6774854: the carried note was drawn only to its end and vanished on the next frame)
  const { show } = showOf('dd'); let prev = meanAt(show, 53.9);
  for (let t = 53.9 + 1 / 60; t < 54.4; t += 1 / 60) { const m = meanAt(show, t);
    assert.ok(!(prev >= DARK && m < prev * .5), `the light fell from ${prev.toFixed(4)} to ${m.toFixed(4)} in one 60 fps frame at ${t.toFixed(3)} s`); prev = m }
});

const TRACKS = JSON.parse(fs.readFileSync(ROOT + 'mus/cues/index.json', 'utf8')).map(x => x.id);
// how much of [a, b] some sound of the song is heard in (an onset, or a note held through it), from the cue sheet's own events
const heard = (sheet, a, b) => { const S = []; for (const e of sheet.elements) for (const v of e.events) { const x0 = Math.max(a, v[0]), x1 = Math.min(b, v[0] + Math.max(v[1], .25)); if (x1 > x0) S.push([x0, x1]) }
  S.sort((x, y) => x[0] - y[0]); let n = 0, end = a; for (const [x0, x1] of S) { const s0 = Math.max(x0, end); if (x1 > s0) { n += x1 - s0; end = x1 } } return n / (b - a) };
export function loudHoles(sheet, show, min = 1) {
  const S = show.scenes, holes = [], breaks = []; let run = null;
  const close = t => { if (run !== null && t - run > min) (heard(sheet, run, t) >= .5 ? holes : breaks).push(run.toFixed(1)); run = null };
  for (let t = 0; t < sheet.dur; t += 1 / FPS) { const m = meanAt(show, t), sc = S[show.S.scene];
    const loud = sc.peak || sc.hot || sc.story === 'drop' || sc.story === 'climax' || sc.story === 'peak';
    if (loud && m < DARK) { run ??= t } else close(t) }
  close(sheet.dur); return { holes, breaks } }
for (const id of TRACKS) test(`${id}: no dark run over 1 s in a loud scene while the music plays`, () => {
  const { sheet, show } = showOf(id), { holes, breaks } = loudHoles(sheet, show);
  if (breaks.length) console.log(`${id}: dark breaks where nothing plays at ${breaks.join(', ')} s`);
  assert.deepEqual(holes, [], `${holes.length} dark runs over 1 s in loud scenes while the music plays, at ${holes.join(', ')} s`);
});

const SWING = .35;
test(`Infohazard's climax pulses with its kick (swing inside a beat at least ${SWING})`, () => {
  const { sheet, show } = showOf('ih'), [c0, c1] = sheet.climax, per = sheet.per, sw = [];
  for (let t = c0; t + per <= c1; t += per) { const b = []; for (let k = 0; k < per * FPS; k++) b.push(meanAt(show, t + k / FPS)); const mx = Math.max(...b); sw.push(mx > 0 ? (mx - Math.min(...b)) / mx : 0) }
  sw.sort((x, y) => x - y); const med = sw[sw.length >> 1];
  assert.ok(med >= SWING, `the climax's light swings ${med.toFixed(2)} of its peak inside a beat: it holds lit instead of answering the kick`);
});

// a phrase's joining line starts where the note before it is drawn, also across a rest scene's end (review 15 Dec of 035bc3a:
// Track 6 21.4 s, the line ended 0.29 away from a note pulled in toward the lamp)
test('every phrase line meets the note before it', () => {
  let off = 0, n = 0, first = null;
  for (const id of ['t5', 'dd', 't0', 't4']) { const { sheet, show } = showOf(id);
    for (let t = 0; t < sheet.dur; t += 1 / FPS) { show.frame(t); const P = show.S.prims;
      for (const q of P) if (q.link) { const p = P.find(o => o.el === q.el && o.i === q.i - 1); if (!p) continue; n++;
        if (Math.hypot(p.x - q.x2, p.y - q.y2) > 1e-6) { off++; first ??= `${id} ${t.toFixed(2)} s` } } } }
  assert.ok(n > 1000, 'too few phrase lines to test'); assert.equal(off, 0, `${off} of ${n} lines miss their note (first ${first})`);
});

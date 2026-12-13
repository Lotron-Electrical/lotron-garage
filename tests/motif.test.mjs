// Lloyd 2026-12-14 06:13: "There's a motif through the entire song. 4 notes and it's never represented."
// The lead motif must be FOUND (its notes, every statement, its delay) and LIT on every note's onset.
// Run: node --test tests/   (needs the Dream Dog audio at DD_F32, 48 kHz stereo float32; skipped when it is not on this machine)
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'fs'; import { pathToFileURL } from 'url';
const ROOT = decodeURIComponent(new URL('..', import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1');
const DD = process.env.DD_F32 || 'C:/Users/Lloyd Gibbs/AppData/Local/Temp/claude/s/706525054541/scratchpad/mus/dd.f32';
const have = fs.existsSync(DD);
let song, show;
async function dd() { if (song) return; const mod = await import(pathToFileURL(ROOT + 'mus/show.js').href);
  const raw = fs.readFileSync(DD), f = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4), n = f.length / 2, L = new Float32Array(n), R = new Float32Array(n);
  for (let i = 0; i < n; i++) { L[i] = f[2 * i]; R[i] = f[2 * i + 1] }
  song = await mod.analyse({ sampleRate: 48000, numberOfChannels: 2, length: n, getChannelData: c => c ? R : L }); show = mod.makeShow(song) }
// measured by hand from the track (pitch tracking, 14 Dec): D4 C4 B3 A4 every 8 bars through both loud passages
const WANT = [69.6, 82.4, 95.2, 108.0, 172.0, 184.8, 197.6, 210.4];

test('Dream Dog: the motif is found: D4 C4 B3 A4 (level, down, down, up), every statement, 0.4 s delay', { skip: !have && 'no Dream Dog audio here' }, async () => {
  await dd(); const M = song.motif;
  assert.ok(M, 'no motif found');
  assert.deepEqual(M.steps, [0, -2, -3, 7], 'notes of the figure');
  assert.equal(M.occ.length, WANT.length, 'statements: ' + M.occ.map(o => o[0]).join(' '));
  M.occ.forEach((o, i) => assert.ok(Math.abs(o[0] - WANT[i]) < .15, `statement ${i + 1} at ${o[0]} s, expected ${WANT[i]} s`));
  assert.ok(Math.abs(M.delay - .4) < .02, 'delay ' + M.delay);
});

test('Dream Dog: every note of every statement lights on its onset, and its delay repeats light after it', { skip: !have && 'no Dream Dog audio here' }, async () => {
  await dd(); const M = song.motif, { motifPix } = await import(pathToFileURL(ROOT + 'mus/motiffx.js').href), a = [0, 0, 0];
  // the motif's own light over the whole ceiling (40 x 46 dots), as the show draws it this frame
  const room = t => { show.frame(t); let s = 0; for (let j = 0; j < 46; j++) for (let i = 0; i < 40; i++) { a[0] = a[1] = a[2] = 0; motifPix((i + .5) / 20 - 1, (j + .5) / 23 - 1, show.S.ML, a); s += a[0] + a[1] + a[2] } return s };
  assert.ok(song.motifPlan && song.motifPlan.length === M.occ.length, 'every statement has a style');
  for (const o of M.occ) for (let i = 0; i < 4; i++) { const t = o[0] + M.ioi[i];
    const before = room(t - .045), on = room(t + .03);
    assert.ok(on > before * 1.25 + 2, `statement ${o[0]} note ${i + 1}: light ${before.toFixed(0)} -> ${on.toFixed(0)} across its onset ${t.toFixed(2)}`) }
  // the repeat of the last note, one delay later, lights again
  // (measured on that repeat's own light: the leap's big burst is still fading round it)
  const only = (t, tag) => { show.frame(t); const L = show.S.ML, sub = []; for (let n = 0; n < L.tags.length; n++) if (L.tags[n] === tag) sub.push(...L.slice(n * 11, n * 11 + 11)); sub.kal = L.kal;
    let s = 0; for (let j = 0; j < 46; j++) for (let i = 0; i < 40; i++) { a[0] = a[1] = a[2] = 0; motifPix((i + .5) / 20 - 1, (j + .5) / 23 - 1, sub, a); s += a[0] + a[1] + a[2] } return s };
  for (const o of M.occ) for (const e of [1, 2]) { const t = o[0] + M.ioi[3] + e * M.delay, before = only(t - .045, e * 4 + 3), on = only(t + .03, e * 4 + 3);
    assert.ok(on > 2 && on > before * 2, `statement ${o[0]} repeat ${e} of the leap at ${t.toFixed(2)}: ${before.toFixed(1)} -> ${on.toFixed(1)}`) }
});

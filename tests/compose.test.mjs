// The composed picture, measured (Lloyd 2026-12-14 12:01 on the Infohazard peak: "This is a mess"; on Dream Dog 1:22: "This
// is also extremely uninspired and looks like shit"). The earlier tests proved the show correct (owner, lag, loudness) and
// nothing looked at the picture: at the rejected 3:33 peak 4.9 figures were lit at once (up to 7), half the ceiling was lit and
// the strongest figure carried 36 % of the light. A lighting designer gives each moment one lead, at most one support, and dark.
//   1. the cue sheet carries the designer's scenes: one lead, at most one support, two hues, and the show moves on between
//      phrases (no two scenes in a row with the same lead, support and look)
//   2. one lead at a time over the whole track: at most 3 figures at once (lead, support, a one-off accent), on average under
//      2.2; under 35 % of the ceiling lit on average and under 60 % on 95 % of frames; the lead carries 60 %+ of the light.
//      An impact's firework shell may fill the room while it leads: that is the one big moment
//   3. a sound its scene keeps dark draws nothing
// Every analysed track (mus/cues/index.json); CUE_TRACKS=ih,dd narrows it.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'fs'; import { pathToFileURL } from 'url';
import { look, fig } from './compose-metrics.mjs';
// prepared cue sheets are test fixtures kept outside the shipped site (Lloyd 2026-12-17: nothing per-song is shipped); CUE_DIR overrides
const CUES = (process.env.CUE_DIR || 'C:/Users/Lloyd Gibbs/Claude Projects/lotron-garage-benchmark/cues').replace(/\/?$/, '/');
const ROOT = decodeURIComponent(new URL('..', import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1');
const TRACKS = process.env.CUE_TRACKS ? process.env.CUE_TRACKS.split(',') : JSON.parse(fs.readFileSync(CUES + 'index.json', 'utf8')).map(x => x.id);
const sheetOf = id => JSON.parse(fs.readFileSync(CUES + id + '.json', 'utf8'));
const showOf = async id => (await import(pathToFileURL(ROOT + 'mus/cues.js').href)).makeCueShow(sheetOf(id));
const ACC = id => id === 'impact' || id === 'riser';

for (const id of TRACKS) test(`${id}: the cue sheet carries the designer's scenes (one lead, one support, two hues, moving on)`, () => {
  const sh = sheetOf(id), S = sh.scenes; assert.ok(Array.isArray(S) && S.length, 'no scenes in the cue sheet (tools/analyser/compose.mjs)');
  const ids = new Set(sh.elements.map(e => e.id));
  for (const sc of S) { const main = sc.draw.filter(x => !ACC(x) && !/-echo$/.test(x));
    if (sc.lead === null) assert.ok(!sh.elements.some(e => !ACC(e.id) && e.events.some(v => v[0] >= sc.t0 + .2 && v[0] < sc.t1 - .2)), `${sc.t0}: no lead while sounds play`);
    else assert.ok(ids.has(sc.lead) && sc.draw.includes(sc.lead), `${sc.t0}: lead ${sc.lead} is not a drawn element`);
    assert.ok(main.length <= 2, `${sc.t0}: ${main.length} sounds drawn (${main.join(', ')}): one lead and one support at most`);
    for (const x of sc.draw) if (/-echo$/.test(x)) assert.ok(main.includes(x.slice(0, -5)), `${sc.t0}: echo ${x} drawn without its own line`);
    assert.equal(sc.pal.length, 2, `${sc.t0}: palette of ${sc.pal.length} hues`) }
  // (a fill cut by a rest piece, mus/compose.js lightRests, is still one fill: its pieces touch and share the scene)
  const per = sh.per || .5, fills = S.filter(s => s.fill).reduce((o, s) => { const p = o[o.length - 1]; if (p && p.n === s.n && Math.abs(s.t0 - p.t1) < 1e-3) o[o.length - 1] = { ...p, t1: s.t1 }; else o.push(s); return o }, []);
  for (let k = 1; k < fills.length; k++) assert.ok(fills[k].t0 - fills[k - 1].t1 >= 16 * per - .01, `${fills[k].t0}: two fills inside four bars hand the room back and forth`);
  const parts = S.filter(s => !s.fill).filter((s, k, a) => k === 0 || a[k - 1].n !== s.n);
  for (let k = 1; k < parts.length; k++) { const a = parts[k - 1], b = parts[k];
    assert.ok(a.lead !== b.lead || a.support !== b.support || a.look.origin.join() !== b.look.origin.join(), `${b.t0}: the scene repeats the one before it`) }
});

for (const id of TRACKS) test(`${id}: one lead at a time, dark around it (figures, lit area, lead share)`, async () => {
  const sh = sheetOf(id), show = await showOf(id); const rows = [];
  for (const sec of sh.sections) { let F = 0, mx = 0, LA = 0, LS = 0, n = 0; const lits = [];
    // the impact's firework shell is the one moment allowed to fill the room (the car-arrival firework is the bar): frames it
    // leads are held to the figure count only
    for (let t = sec.t0 + .25; t < sec.t1 - .1; t += 1 / 6) { const m = look(show, t); F += m.figures; mx = Math.max(mx, m.figures); n++;
      // and the climax's own 8 bars are the one stretch allowed to light most of the room (Lloyd 02:16: full flashes "only okay for
      // a very short amount of uses"; Joe 03:40: "the climax is the one place a full wash is earned"): held to the figure count only
      const clim = sh.climax && t >= sh.climax[0] && t < sh.climax[1];
      const shell = (m.per['impact-flash'] || 0) > 0 && m.per['impact-flash'] >= Math.max(...Object.values(m.per)); if (shell || clim) { LS += 1; continue } LA += m.lit; lits.push(m.lit); LS += m.share }
    if (!n) continue; lits.sort((a, b) => a - b); rows.push({ sec, F: F / n, mx, LA: LA / Math.max(1, lits.length), p95: lits.length ? lits[Math.floor(lits.length * .95)] : 0, LS: LS / n }) }
  console.log(`${id} composition per section:\n` + rows.map(r => `  ${r.sec.t0.toFixed(1)}-${r.sec.t1.toFixed(1)} ${r.sec.role}${r.sec.peak ? ' PEAK' : ''}: figures ${r.F.toFixed(2)} (max ${r.mx}), lit ${r.LA.toFixed(3)} (p95 ${r.p95.toFixed(3)}), lead share ${r.LS.toFixed(3)}`).join('\n'));
  for (const r of rows) { const w = `${r.sec.role} at ${r.sec.t0.toFixed(1)} s`;
    assert.ok(r.mx <= 3, `${w}: ${r.mx} figures lit at once`); assert.ok(r.F < 2.2, `${w}: ${r.F.toFixed(2)} figures lit on average`);
    assert.ok(r.LA < .35, `${w}: ${(r.LA * 100).toFixed(0)} % of the ceiling lit on average`); assert.ok(r.p95 < .6, `${w}: ${(r.p95 * 100).toFixed(0)} % of the ceiling lit on 1 frame in 20`);
    assert.ok(r.LS >= .6, `${w}: the strongest figure carries only ${(r.LS * 100).toFixed(0)} % of the light`) }
});

for (const id of TRACKS) test(`${id}: a sound its scene keeps dark draws nothing`, async () => {
  const sh = sheetOf(id), show = await showOf(id), S = sh.scenes; assert.ok(S && S.length, 'no scenes in the cue sheet');
  const sceneAt = t => { let k = 0; while (k + 1 < S.length && S[k + 1].t0 <= t + .03) k++; return S[k] };
  let bad = 0, n = 0, first = null;
  // (a held note struck just before a line and still sounding in a scene that draws it is taken up by that scene, mus/cues.js
  // carry: it counts against the scene now playing; Dream Dog's 0:51 drop opens on such a sub-bass note)
  for (let t = 1; t < sh.dur - 1; t += .29) { show.frame(t); for (const q of show.S.prims) { n++; if (!(q.carry ? show.scenes[q.cs] : sceneAt(q.t0)).draw.includes(q.el)) { bad++; first ??= `${q.el} at ${t.toFixed(2)} s` } } }
  assert.ok(n > 50, 'too few cues drawn to test'); assert.equal(bad, 0, `${bad} of ${n} drawn cues belong to sounds their scene keeps dark (first: ${first})`);
});

// a downbeat a hair before its scene line still belongs to that scene, and is drawn (review of c4ea315: Infohazard's first peak
// kick at 135.915 s fell 1 ms before the 135.916 s line, was given the previous scene, which keeps the kick dark, and vanished)
for (const id of TRACKS) test(`${id}: every lead's first hit at a scene line is drawn`, async () => {
  const sh = sheetOf(id), show = await showOf(id); let n = 0;
  for (const sc of sh.scenes) { if (!sc.lead) continue; const E = show.els.find(e => e.id === sc.lead);   // the hits it draws, after the pace
    const h = E.events.find(v => Math.abs(v[0] - sc.t0) <= .03); if (!h) continue; n++;
    show.frame(h[0] + .02); assert.ok(show.S.prims.some(q => q.el === sc.lead && q.t0 === h[0]), `${sc.lead} at ${h[0]} s (scene line ${sc.t0} s) is not drawn`) }
  console.log(`${id}: ${n} scene-line hits checked`);
});
// the desk's 'go': at a scene change a sound the new scene keeps dark clears within a fifth of a second; a sound the new scene
// still draws, and a riser, play on to their end
test('a scene change clears what the new scene keeps dark, and lets a held lead and a riser play on', async () => {
  const cm = await import(pathToFileURL(ROOT + 'mus/cues.js').href), sh = sheetOf('ih');
  const ev = (t, len, m = 60) => [t, len, m, 1, -1, 0, 0], el = id => sh.elements.find(e => e.id === id);
  sh.elements = sh.elements.filter(e => ['kick', 'synth-A', 'vocal'].includes(e.id)).concat([{ id: 'riser', effect: 'riser-fill', delay: 0, events: [ev(9, 4, -1)], phrases: [] }]);
  el('kick').events = [ev(9.9, .1, -1)]; el('vocal').events = [ev(9.5, 3)]; el('synth-A').events = [ev(9.6, 3)];
  const draw = ['riser']; sh.scenes = [{ t0: 0, t1: 10, n: 0, lead: 'kick', support: 'vocal', draw: ['kick', 'vocal', ...draw], pal: [.1, .6], look: { origin: [0, 0], turn: 1 }, peak: true, hot: true, level: 1 },
    { t0: 10, t1: 20, n: 1, lead: 'synth-A', support: 'vocal', draw: ['synth-A', 'vocal', ...draw], pal: [.3, .8], look: { origin: [0, 0], turn: 1 }, peak: false, hot: true, level: .7 }];
  const show = cm.makeCueShow(sh), drawn = t => { show.frame(t); return new Set(show.S.prims.filter(q => q.k > .02).map(q => q.el)) };
  assert.ok(drawn(10.45).has('vocal'), 'the held vocal note was cut at the line though the next scene still draws the vocal');
  assert.ok(drawn(10.45).has('riser'), 'the riser was cut at the scene line');
  assert.ok(!drawn(10.45).has('kick'), 'the kick the new scene keeps dark was still lit 0.45 s after the line');
  // in the 30 ms before the line (the new scene already owns onsets there) nothing outgoing is brightened by the fade
  const kAt = (sv, t) => { sv.frame(t); const q = sv.S.prims.find(q => q.el === 'kick'); return q ? q.k : 0 };
  const late = cm.makeCueShow({ ...sh, scenes: [sh.scenes[0], { ...sh.scenes[1], t0: 15 }] });
  for (const t of [9.975, 9.985, 9.995]) assert.ok(kAt(show, t) <= kAt(late, t) + 1e-9, `the kick flashed brighter at ${t} s, just before the line (${kAt(show, t).toFixed(3)} > ${kAt(late, t).toFixed(3)})`);
});
// a lead note held across a scene line is not a rest: no fill takes the room while it sounds (second review of cdfd494)
test('a lead note held into a scene is not cut by a fill', async () => {
  const { compose } = await import(pathToFileURL(ROOT + 'mus/compose.js').href), n = (t, len, m = 60) => [t, len, m, 1, -1, 0, 0];
  const sh = { id: 'x', per: .5, dur: 20, bars: Array.from({ length: 10 }, (_, i) => i * 2), sections: [{ t0: 0, t1: 10, role: 'groove', level: .6, peak: false }, { t0: 10, t1: 20, role: 'groove', level: .6, peak: false }],
    elements: [{ id: 'vocal', effect: 'voice-ribbon', events: [n(1, 1), n(3, 1), n(5, 1), n(7, 1), n(9.5, 4), n(14, 1), n(16, 1), n(18, 1)] }, { id: 'synth-A', effect: 'stars-a', events: [n(10.2, .1), n(10.4, .1), n(10.6, .1), n(10.8, .1)] }] };
  const S = compose(sh), f = S.find(s => s.fill && s.t0 < 13.5);
  assert.ok(!f, `a fill (${f && f.lead}) took the room at ${f && f.t0} s while the vocal's note held to 13.5 s`);
});

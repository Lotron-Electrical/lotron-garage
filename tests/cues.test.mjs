// The light show's three promises, measured on the show the page actually plays for a song (Lloyd 2026-12-14):
//   1. the peak out-reacts every quieter section (08:34 Infohazard: "during the peak of the song and it's not reacting")
//   2. one effect, one owner: a sound changes the light only where and when it sounds, and no mixed signal moves anything
//      (09:00 "We can't have multiple sounds triggering the same behaviour in the same effect")
//   3. the same sound gets the same reaction every time inside a section: same place, same size, same lag
//      (08:58 "they move all over the place. It's not consistent with the beat")
// The section map and each sound's hits are the stem analysis (mus/cues/<id>.json, tools/analyser); the show measured is the
// one index.html builds: the cue player when mus/cues.js exists, the older show (mus/show.js) otherwise, so the same file runs
// red on the old code and green on the fix.
// Needs the songs' audio for the older show only (tmp/songs.mjs); the cue player needs only the sheets in the repo.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'fs'; import { pathToFileURL } from 'url';
const ROOT = decodeURIComponent(new URL('..', import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1');
// every analysed track by default (mus/cues/index.json); CUE_TRACKS=ih,dd narrows it
const TRACKS = process.env.CUE_TRACKS ? process.env.CUE_TRACKS.split(',') : JSON.parse(fs.readFileSync(ROOT + 'mus/cues/index.json', 'utf8')).map(x => x.id);
const sheetOf = id => JSON.parse(fs.readFileSync(ROOT + 'mus/cues/' + id + '.json', 'utf8'));
const clone = x => JSON.parse(JSON.stringify(x));

async function played(id, edit = null) {
  const sheet = sheetOf(id);
  if (fs.existsSync(ROOT + 'mus/cues.js')) { const cm = await import(pathToFileURL(ROOT + 'mus/cues.js').href); const sh = edit ? edit.sheet(clone(sheet)) : sheet;
    // the sheet as the show plays it: its hits after the pace (mus/cues.js paced), so 'every repeat' means every hit it draws
    const show = cm.makeCueShow(sh); return { kind: 'cue', show, sheet: { ...sheet, elements: show.els.map(e => ({ ...e, events: e.events })) }, mixed: null } }
  const { load } = await import(pathToFileURL(ROOT + 'tmp/load.mjs').href); const { song, mod } = await load(id); const s2 = edit ? edit.song(clone(song), song) : song;
  for (const k of ['pace', 'bassP', 'hat', 'bass', 'pad', 'energy', 'bright']) if (s2[k] && !ArrayBuffer.isView(s2[k])) s2[k] = Float32Array.from(s2[k], v => v === null ? NaN : v);
  return { kind: 'old', show: mod.makeShow(s2), sheet, song: s2 };
}
// the ceiling as 20 x 23 dots, u across and v along the room, -1..1
const GW = 20, GH = 23, px = { setRGB(r, g, b) { this.v = r + g + b } };
// own: with the cue player, keep only the cue that started at that onset (a hit's reaction is its own figure; the shell of the hit
// before it travels on outward and fades, and is that hit's reaction, not this one's)
function grab(show, t, only, own = null) { show.frame(t, only); if (own !== null && show.S && show.S.prims) { const P = show.S.prims, k = P.filter(q => Math.abs(q.t0 - own) < 1e-6); P.length = 0; P.push(...k) } const o = new Float32Array(GW * GH);
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) { const u = (i + .5) / (GW / 2) - 1, v = (j + .5) / (GH / 2) - 1; show.pix(u, v, u, v, px); o[j * GW + i] = px.v } return o }
const sum = a => a.reduce((x, y) => x + y, 0);
const elOf = (sheet, id) => sheet.elements.find(e => e.id === id);
const OLD_KEY = { kick: 'kicks', snare: 'snares', hat: 'hats', bass: 'bassNotes' };

// ---------------------------------------------------------------- 1. the peak
// The climax out-reacts everything else (Lloyd 2026-12-15 02:16: "Need to consider the energy. The true climax shouldn't be drawn out
// too long"): the song's one short climax (mus/compose.js climaxOf: the first 8 bars of its loudest peak section) is brighter and moves
// more than every other stretch, the rest of the peak sections included
for (const id of TRACKS) test(`${id}: the climax out-reacts every other part of the song`, async () => {
  const { show, sheet } = await played(id); const rows = [];
  const { climaxOf } = await import(pathToFileURL(ROOT + 'mus/compose.js').href), cl = sheet.climax || climaxOf(sheet);
  assert.ok(cl, 'the analysis names a peak, so the song has a climax');
  const spans = [{ s: { t0: cl[0], t1: cl[1], role: 'CLIMAX', intensity: '' }, cl: 1 }];
  for (const s of sheet.sections) { if (s.t1 <= cl[0] || s.t0 >= cl[1]) spans.push({ s }); else { if (cl[0] - s.t0 >= 4) spans.push({ s: { ...s, t1: cl[0] } }); if (s.t1 - cl[1] >= 4) spans.push({ s: { ...s, t0: cl[1] } }) } }
  for (const { s, cl: c } of spans) { if (s.t1 - s.t0 < 4) continue; let L = 0, M = 0, n = 0, prev = null;
    for (let t = s.t0 + .5; t < s.t1 - .3; t += 1 / 12) { const f = grab(show, t); L += sum(f) / f.length; if (prev) { let d = 0; for (let k = 0; k < f.length; k++) d += Math.abs(f[k] - prev[k]); M += d / f.length } prev = f; n++ }
    rows.push({ s, c, light: L / n, motion: M / Math.max(1, n - 1) }) }
  console.log(`${id} per stretch (light = mean dot level, motion = mean change per frame):\n` + rows.map(r => `  ${r.s.t0.toFixed(1)}-${r.s.t1.toFixed(1)} ${r.s.role}${r.s.peak ? ' (peak)' : ''} light ${r.light.toFixed(3)} motion ${r.motion.toFixed(3)}`).join('\n'));
  const pk = rows.find(r => r.c), rest = rows.filter(r => !r.c);
  for (const r of rest) { assert.ok(pk.light > r.light, `climax light ${pk.light.toFixed(3)} is not above ${r.s.role} at ${r.s.t0.toFixed(1)} s (${r.light.toFixed(3)})`);
    assert.ok(pk.motion > r.motion, `climax motion ${pk.motion.toFixed(3)} is not above ${r.s.role} at ${r.s.t0.toFixed(1)} s (${r.motion.toFixed(3)})`) }
});

// ---------------------------------------------------------------- 2. one owner per effect, no mixed signal
for (const id of TRACKS) test(`${id}: a sound changes the light only while it sounds (remove its hits: nothing else moves)`, async () => {
  const base = await played(id);
  for (const el of ['kick', 'snare', 'bass']) { const E = elOf(base.sheet, el); if (!E) continue;
    const cut = await played(id, { sheet: sh => { elOf(sh, el).events = []; return sh }, song: s => { s[OLD_KEY[el]] = []; return s } });
    const hits = E.events.map(v => [v[0], v[0] + v[1] + 1.3]); let bad = 0, n = 0, first = null;
    for (let t = 1; t < base.sheet.dur - 1; t += .37) { if (hits.some(([a, b]) => t >= a - .05 && t <= b)) continue; n++;
      const a = grab(base.show, t), b = grab(cut.show, t); let d = 0; for (let k = 0; k < a.length; k++) d += Math.abs(a[k] - b[k]); if (d > 1e-6) { bad++; first = first ?? t } }
    assert.ok(n > 20, `${el}: too few quiet moments to test (${n})`);
    assert.equal(bad, 0, `${el}: taking its hits away changed the light at ${bad} of ${n} moments where it does not sound (first at ${first?.toFixed(2)} s): another effect reads it`) }
});
for (const id of TRACKS) test(`${id}: no mixed signal (whole-mix or band level) moves any light`, async () => {
  const base = await played(id);
  const pert = await played(id, { sheet: sh => { delete sh.fp; return sh }, song: s => { for (const k of ['bass', 'pad', 'energy', 'hat', 'bright']) if (s[k]) s[k] = Float32Array.from(s[k], (v, i) => v * (.4 + .6 * ((i * 7919) % 13) / 13)); return s } });
  let bad = 0, n = 0; for (let t = 2; t < base.sheet.dur - 1; t += 1.9) { n++; const a = grab(base.show, t), b = grab(pert.show, t); let d = 0; for (let k = 0; k < a.length; k++) d += Math.abs(a[k] - b[k]); if (d > 1e-6) bad++ }
  assert.equal(bad, 0, `changing the mix's band levels changed the light at ${bad} of ${n} moments`);
  if (base.kind === 'cue') for (const k of ['bass', 'pad', 'energy', 'hat', 'bright']) assert.ok(!(k in base.sheet), 'the cue sheet carries no band level ' + k);
});
test('the page plays a cue show with no live lift, gain or listening', () => {
  const html = fs.readFileSync(ROOT + 'index.html', 'utf8');
  const tick = html.slice(html.indexOf('function musTick('), html.indexOf('function musTick(') + 4000), show = html.slice(html.indexOf('function musShow('), html.indexOf('function musShow(') + 400);
  const ret = tick.indexOf('if(MU.show.cue){'), an = tick.indexOf('getFloatFrequencyData'), lift = tick.indexOf('MU.lift=(MU.lift');
  assert.ok(ret > 0 && ret < an && ret < lift, 'musTick: a cue show returns before the live analyser and the lift');
  assert.ok(show.indexOf('if(MU.show.cue)') > 0 && show.indexOf('if(MU.show.cue)') < show.indexOf('MU.lift'), 'musShow: a cue show draws its cues only');
  assert.match(html, /findSheet\(ab\)/, 'the page finds the song\'s cue sheet');
});

// ---------------------------------------------------------------- 3. the same sound, the same reaction
// each hit's reaction: the light it adds at onset + 0..150 ms. Place = where that light sits, size = how much, lag = when it
// peaks. With the cue player the sound's own effect is rendered alone and measured as it stands (a held bass note struck
// again shows no change across the hit, yet its figure is what has to match); the older show has no such switch, so its
// whole ceiling's change across the hit is measured (what the eye sees).
// Every hit of a group is measured over the same window, which ends before the group's quickest next hit: in a roll the
// next hit replaces this one (the same reaction again), so a longer look at a lone hit is not a different reaction.
function reaction(show, kind, eff, t, kmax = 9) {
  const pre = kind === 'cue' ? null : grab(show, t - .012, null); let best = -1, lag = 0, img = null;
  for (let k = 0; k <= kmax; k++) { const f = grab(show, t + .002 + k / 60, kind === 'cue' ? eff : null, kind === 'cue' ? t : null); const d = pre ? f.map((x, i) => Math.max(0, x - pre[i])) : f; const s = sum(d); if (s > best + 1e-9) { best = s; lag = k; img = d } }
  let cx = 0, cy = 0; for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) { const w = img[j * GW + i]; cx += w * i; cy += w * j }
  return { size: best, lag, x: best > 0 ? cx / best / GW : 0, y: best > 0 ? cy / best / GH : 0 };
}
for (const id of TRACKS) test(`${id}: every repeat of a sound in a scene gets the same reaction (kick, snare, hats, bass)`, async () => {
  // the longest peak scene when the sheet is composed (a reaction is fixed per scene: tests/compose.test.mjs), else the longest peak section
  // (a scene's pieces are one scene: a rest piece, mus/compose.js lightRests, steps its support up where the lead rests, so that
  // support's hits in a rest piece, and up to 0.3 s after it as the step eases down, are left out; the scene is all its pieces)
  const { show, sheet, kind } = await played(id), byN = {};
  // (a fill inside the scene is another look: every sound's hits in it are left out too)
  if (sheet.scenes && kind === 'cue') for (const s of sheet.scenes) if (s.peak) { const g = byN[s.n] ||= { t0: s.t0, t1: s.t1, plain: [] };
    if (s.fill) { g.plain.push([s.t0, s.t1, null]); continue } g.t0 = Math.min(g.t0, s.t0); g.t1 = Math.max(g.t1, s.t1); if (s.rest) g.plain.push([s.t0, s.t1, s.support]) }
  const PK = (sheet.scenes && kind === 'cue' ? Object.values(byN) : sheet.sections.filter(s => s.peak)).sort((a, b) => (b.t1 - b.t0) - (a.t1 - a.t0)).slice(0, kind === 'cue' ? 4 : 1);
  const per = sheet.per, bar = t => { let b = 0; for (let i = 0; i < sheet.bars.length; i++) if (sheet.bars[i] <= t + per / 8) b = i; return b };
  const keyOf = (el, v) => el === 'hat' ? Math.round((v[0] - sheet.bars[bar(v[0])]) / (per / 4)) & 15 : el === 'bass' ? v[2] : 0;
  const report = []; let tested = 0;
  for (const pk of PK) for (const el of ['kick', 'snare', 'hat', 'bass']) { const E = elOf(sheet, el); if (!E) continue;
    const inSec = E.events.filter(v => v[0] > pk.t0 + .5 && v[0] < pk.t1 - .5 && !(pk.plain || []).some(([a, b, who]) => (who === el || who === null) && v[0] >= a - .4 && v[0] < b + .3));
    const groups = {}; for (const v of inSec) (groups[keyOf(el, v)] ||= []).push(v);
    const g = Object.values(groups).sort((a, b) => b.length - a.length)[0]; if (!g || g.length < 6) continue;
    const nextOf = v => { const i = E.events.indexOf(v); return i + 1 < E.events.length ? E.events[i + 1][0] : Infinity };
    // a hit followed within 60 ms (a flam) is left out, so every hit compared is watched for at least 3 frames
    const G = g.filter(v => nextOf(v) - v[0] >= .06).slice(0, 8); if (G.length < 6) continue;
    const kmax = Math.max(3, Math.min(9, ...G.map(v => Math.floor((nextOf(v) - v[0] - .006) * 60))));
    const R = G.map(v => reaction(show, kind, E.effect, v[0], kmax)); tested++;
    const sd = a => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length) };
    const mSize = R.reduce((x, r) => x + r.size, 0) / R.length, row = { el, hits: R.length, place: Math.max(sd(R.map(r => r.x)), sd(R.map(r => r.y))), size: sd(R.map(r => r.size)) / (mSize || 1), lag: Math.max(...R.map(r => r.lag)) - Math.min(...R.map(r => r.lag)) };
    report.push(`  ${pk.t0}-${pk.t1} ${el}: ${row.hits} hits, place spread ${row.place.toFixed(3)} of the room, size spread ${(row.size * 100).toFixed(1)} %, lag spread ${row.lag} frames`);
    assert.ok(row.place < .02, `${el}: place moves hit to hit (spread ${row.place.toFixed(3)} of the room)`);
    assert.ok(row.size < .03, `${el}: size changes hit to hit (${(row.size * 100).toFixed(1)} %)`);
    assert.ok(row.lag <= 1, `${el}: timing against the hit changes by ${row.lag} frames`) }
  console.log(`${id} peak:\n` + report.join('\n'));
  assert.ok(tested >= 3, `only ${tested} sounds had 6+ repeats to compare`);
});

// ---------------------------------------------------------------- 4. the page finds the song's sheet and lines it up
// The picked file is decoded as the browser does (44.1 kHz stereo) and handed to findSheet: it must name the right song and
// line the cues up to within 10 ms, and a copy with 120 ms cut from its start must come back 120 ms later. Needs ffmpeg and
// the songs' audio (tmp/songs.mjs); skips without them.
import { execFileSync } from 'child_process';
async function decoded(file, cut = 0) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(cut), '-i', file, '-t', '62', '-ac', '2', '-ar', '44100', '-f', 'f32le', '-'], { maxBuffer: 1 << 26 });
  const f = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4), n = f.length / 2, c0 = new Float32Array(n), c1 = new Float32Array(n);
  for (let i = 0; i < n; i++) { c0[i] = f[2 * i]; c1[i] = f[2 * i + 1] }
  const dur = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString()) - cut;
  // findSheet reads only the first minute; length carries the whole file's duration for the index match
  return { sampleRate: 44100, numberOfChannels: 2, length: Math.round(dur * 44100), getChannelData: k => k ? c1 : c0 };
}
for (const id of TRACKS) test(`${id}: the page finds this song's cue sheet and lines it up to 10 ms`, async t => {
  let SONGS; try { ({ SONGS } = await import(pathToFileURL(ROOT + 'tmp/songs.mjs').href)) } catch { return t.skip('no tmp/songs.mjs') }
  const file = SONGS[id] && SONGS[id].mp3; if (!file || !fs.existsSync(file)) return t.skip('no audio for ' + id);
  assert.ok(fs.existsSync(ROOT + 'mus/cues.js'), 'no cue player (mus/cues.js)');
  const cm = await import(pathToFileURL(ROOT + 'mus/cues.js').href), get = async u => JSON.parse(fs.readFileSync(ROOT + u.replace(/^\.\//, ''), 'utf8'));
  const a = await cm.findSheet(await decoded(file), './mus/cues/', get), b = await cm.findSheet(await decoded(file, .12), './mus/cues/', get);
  console.log(`${id}: matched ${a && a.sheet.id} (${a && a.match}) offset ${a && a.offset.toFixed(3)} s; cut 120 ms: offset ${b && b.offset.toFixed(3)} s`);
  assert.equal(a && a.sheet.id, id); assert.ok(Math.abs(a.offset) <= .01, `offset ${a.offset} s on the analysed file`);
  assert.equal(b && b.sheet.id, id); assert.ok(Math.abs(b.offset - .12) <= .01, `a file starting 120 ms late lined up at ${b.offset} s`);
});

// ---------------------------------------------------------------- 5. one figure at a time
// A held sound (bass, chords, voice) shows only its newest note: once that note has faded the figure is dark, even while an
// older, longer note would still be sounding.
test('a faded newest note leaves its figure dark (no older note comes back)', async () => {
  if (!fs.existsSync(ROOT + 'mus/cues.js')) assert.fail('no cue player (mus/cues.js)');
  const cm = await import(pathToFileURL(ROOT + 'mus/cues.js').href), sh = clone(sheetOf(TRACKS[0]));
  // the short note comes 5 s after the long one, past any pace window (mus/cues.js paced: a note sooner than that carries the
  // held figure on instead of replacing it)
  const E = elOf(sh, 'bass'); E.events = [[10, 8, 40, 1, -1, 0, 0], [15, .05, 45, 1, -1, 0, 0]];
  const show = cm.makeCueShow(sh); const f = grab(show, 16.5, 'bass-bar'), g = grab(show, 10.5, 'bass-bar');
  assert.ok(sum(g) > 0, 'the long note lights before the short one'); assert.equal(sum(f), 0, 'the older long note came back after the newer one faded');
});

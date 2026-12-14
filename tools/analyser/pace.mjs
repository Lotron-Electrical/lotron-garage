// How often the picture resets: plays a cue sheet through the real cue show at 60 fps and counts the figures born per second
// (a new prim onset drawn), per scene and over the song, and the shortest gap between two births of one figure (Lloyd 16:40:
// "they shouldn't be too over the top in terms of the speed and frequency that they reset ... allow some time for effects to
// play out"). Counts the figures that start over (drum shells, the bass, chord and voice figures, the impact); a melody's notes
// are counted apart, as they add stars to the phrase's drawn arc rather than restarting the picture.
// FAIL: more than 1 restart per beat over the song, or, outside the peak, any restarting figure's median gap under 2 beats.
// usage: node tools/analyser/pace.mjs <sheet.json | id> [max restarts per beat]
import { readFileSync } from 'node:fs';
import { makeCueShow } from '../../mus/cues.js';
const a = process.argv[2], lim = +(process.argv[3] || 1);
const sheet = JSON.parse(readFileSync(a.endsWith('.json') ? a : new URL(`../../mus/cues/${a}.json`, import.meta.url)));
const show = makeCueShow(sheet);
const RESTART = /^(kick-frame|snare-close|cymbal-edge|hat-lane|bass-bar|chord-bed|voice-ribbon|impact-flash)$/, seen = new Set(), births = []; let t = 0;
for (; t < sheet.dur; t += 1 / 60) { show.frame(t); const pk = show.scenes[show.S.scene].peak; for (const q of show.S.prims) if (q.k > .05) { const k = q.el + '|' + q.t0, id = q.el; if (!seen.has(k)) { seen.add(k); births.push([t, id, RESTART.test(q.eff), pk]) } } }
const per = sheet.per, beats = sheet.dur / per, R = births.filter(b => b[2]), rate = R.length / beats; let slow = [];
const byId = {}; const isR = {}, off = {}; for (const [bt, id, r, pk] of births) { (byId[id] ||= []).push(bt); isR[id] = r; if (!pk) (off[id] ||= []).push(bt) }
console.log(`${sheet.id || a}: ${R.length} figure restarts in ${beats.toFixed(0)} beats = ${rate.toFixed(2)} per beat (${(R.length / sheet.dur).toFixed(1)} per second); ${births.length - R.length} melody stars added to drawn phrases`);
for (const [id, L] of Object.entries(byId)) { const g = L.slice(1).map((x, i) => x - L[i]).sort((x, y) => x - y); const mg = g[g.length >> 1] / per || 99, O = off[id] || [], go = O.slice(1).map((x, i) => x - O[i]).sort((x, y) => x - y), mo = go[go.length >> 1] / per || 99;
  if (isR[id] && O.length > 8 && mo < 1.95) slow.push(`${id} (${mo.toFixed(2)} beats outside the peak)`); console.log(`  ${id.padEnd(14)} ${isR[id] ? 'restarts' : 'stars   '} ${String(L.length).padStart(5)}, ${(L.length / beats).toFixed(2)} per beat, median gap ${mg.toFixed(2)} beats, ${mo.toFixed(2)} outside the peak`) }
const ok = rate <= lim && !slow.length; console.log(`${ok ? 'PASS' : 'FAIL'} ${sheet.id || a}: ${rate.toFixed(2)} restarts per beat (limit ${lim})${slow.length ? '; restarting too soon: ' + slow.join(', ') : ''}`); process.exit(ok ? 0 : 1);

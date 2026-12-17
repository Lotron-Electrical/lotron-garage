// The phone path: a song with no cue sheet (Lloyd 16:40, a Pijus track from his phone: "just a flashing rapidly. Not in time
// with the music ... they shouldn't be too over the top in terms of the speed and frequency that they reset").
// Each analysed song is run through the page's own no-sheet path (mus/show.js analyse, cues.js sheetFromSong, the composer) as
// if it had no sheet, and checked against its prepared sheet, which is checked against the song's split stems
// (tools/analyser/timing_check.py):
//   1. its kicks and snares land within 25 ms of the prepared sheet's (median), so the lights fall on the same hits. The
//      prepared sheets sit on the drum stem's attacks (tools/analyser/note_fit.py); the page has no stems, so a spread of
//      about +-15 ms per song is left (light ahead of sound by under 45 ms is below what viewers detect, ITU-R BT.1359)
//   2. it restarts its figures no faster than the pace allows (tools/analyser/pace.mjs: at most one a beat over the song, and
//      outside the peak no figure sooner than every 2 beats)
// Needs ffmpeg and the songs' audio (tmp/songs.mjs); skips without them. LIVE_TRACKS=dd,t0 narrows it (default: dd ih t0 t7).
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'fs'; import { pathToFileURL } from 'url';
import { execFileSync } from 'child_process';
// prepared cue sheets are test fixtures kept outside the shipped site (Lloyd 2026-12-17: nothing per-song is shipped); CUE_DIR overrides
const CUES = (process.env.CUE_DIR || 'C:/Users/Lloyd Gibbs/Claude Projects/lotron-garage-benchmark/cues').replace(/\/?$/, '/');
const ROOT = decodeURIComponent(new URL('..', import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1');
const TRACKS = (process.env.LIVE_TRACKS || 'dd,ih,t0,t7').split(',');
function decoded(file) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-ac', '2', '-ar', '44100', '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  const f = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4), n = f.length / 2, c0 = new Float32Array(n), c1 = new Float32Array(n);
  for (let i = 0; i < n; i++) { c0[i] = f[2 * i]; c1[i] = f[2 * i + 1] }
  return { sampleRate: 44100, numberOfChannels: 2, length: n, duration: n / 44100, getChannelData: k => k ? c1 : c0 };
}
const med = a => { const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1] };
for (const id of TRACKS) test(`${id}: a phone-loaded copy lands on the same hits as its prepared sheet, at a pace that lets figures play out`, async t => {
  let SONGS; try { ({ SONGS } = await import(pathToFileURL(ROOT + 'tmp/songs.mjs').href)) } catch { return t.skip('no tmp/songs.mjs') }
  const file = SONGS[id] && SONGS[id].mp3; if (!file || !fs.existsSync(file)) return t.skip('no audio for ' + id);
  const { analyse } = await import(pathToFileURL(ROOT + 'mus/show.js').href), cm = await import(pathToFileURL(ROOT + 'mus/cues.js').href);
  const live = cm.sheetFromSong(await analyse(decoded(file))), prep = JSON.parse(fs.readFileSync(CUES + id + '.json', 'utf8'));
  const rows = [];
  for (const el of ['kick', 'snare']) { const A = prep.elements.find(e => e.id === el), B = live.elements.find(e => e.id === el); if (!A || !B) continue;
    const L = B.events.map(v => v[0]), d = A.events.map(v => { let b = 1e9; for (const x of L) if (Math.abs(x - v[0]) < Math.abs(b)) b = x - v[0]; return b }).filter(x => Math.abs(x) < .05);
    if (d.length < 30) continue; const m = med(d); rows.push(`${el} ${(m * 1000).toFixed(1)} ms (${d.length} hits)`);
    assert.ok(Math.abs(m) <= .025, `${el}: the phone path's hits sit ${(m * 1000).toFixed(1)} ms from the prepared sheet's`) }
  assert.ok(rows.length, 'no kick or snare to compare');
  const tmp = ROOT + 'tests/.live-' + id + '.json'; fs.writeFileSync(tmp, JSON.stringify(live));
  try { const out = execFileSync('node', [ROOT + 'tools/analyser/pace.mjs', tmp], { encoding: 'utf8' }); console.log(`${id}: ${rows.join(', ')}; ${out.trim().split('\n').pop()}`) }
  catch (e) { assert.fail(`pace: ${(e.stdout || '').trim().split('\n').pop()}`) } finally { fs.rmSync(tmp, { force: true }) }
});

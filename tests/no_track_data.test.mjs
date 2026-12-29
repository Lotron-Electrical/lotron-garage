// The shipped site carries no per-song data and recognises no song (Lloyd 2026-12-17: "I wanted the dream dog show to use
// our code base to create a show that matches the quality of the one we did by hand ... I don't like shortcuts like this").
// Every show is generated from the audio alone. The hand-made Dream Dog score and the prepared cue sheets live outside this
// repository as a benchmark only (C:/Users/Lloyd Gibbs/Claude Projects/lotron-garage-benchmark), because GitHub Pages serves
// every file in it. This test fails if any of them, or anything that would pick them, comes back.
//   node --test tests/no_track_data.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'fs'; import path from 'path'; import { execFileSync } from 'child_process'; import { createHash } from 'crypto';
const ROOT = decodeURIComponent(new URL('..', import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1');
const files = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean).filter(f => fs.existsSync(path.join(ROOT, f)));
const text = files.filter(f => /\.(m?js|json|html)$/.test(f));
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
// code with its comments taken out, so a comment that cites a song's moment as an example is not a special case
const code = s => s.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/[^\n]*/g, '$1');
// the songs the benchmark knows by name (the hand score and the prepared sheets were made for these)
const TITLES = ['dream dog', 'infohazard', 'a king alone'];   // (the sheet titled Strobe is left out: strobe is an ordinary lighting word)
// files the site loads; tests/, tools/ and tmp/ are development files (still checked for data below)
const runtime = text.filter(f => !/^(tests|tools|tmp)\//.test(f));

// the one long table that is not a song: a recorded hand-held camera shake (CC0) the film camera moves by; no page loads it. Any change to the file ends the exception
const SHAKE = 'tools/film/handheld-motion.json', SHAKE_SHA = '761949b7341ade45390d13849b5c03a87a947c19629a177ad928260adc380fcd';
const sha = s => createHash('sha256').update(s.replace(/\r\n/g, '\n')).digest('hex');

test('no prepared per-song cue sheet, fingerprint or hand score is shipped', () => {
  const bad = [];
  for (const f of text) { const s = read(f);
    if (/^mus\/cues\//.test(f)) bad.push(f + ': prepared cue sheet folder');
    if (/"env1"\s*:/.test(s)) bad.push(f + ': song fingerprint (env1)');
    if (/"elements"\s*:\s*\[/.test(s) && /"bars"\s*:\s*\[/.test(s)) bad.push(f + ': per-song cue sheet (bars + elements)');
    if (/export\s+const\s+score\s*=/.test(s)) bad.push(f + ': hand score');
    if (!(f === SHAKE && sha(s) === SHAKE_SHA) && /(?:-?\d+(?:\.\d+)?\s*,\s*){200}/.test(s)) bad.push(f + ': precomputed table of 200+ numbers (a per-song table)');
  }
  assert.deepEqual(bad, [], 'per-song data is shipped:\n' + bad.join('\n'));
});

test('nothing in the site recognises a song', () => {
  const bad = [];
  for (const f of runtime) { const s = code(read(f));
    if (/\bfindSheet\b/.test(s)) bad.push(f + ': findSheet (matches an upload against prepared songs)');
    if (/mus\/cues\/|cues\/index\.json/.test(s)) bad.push(f + ': loads prepared cue sheets');
    if (/\bscore\.mjs\b|\bsmooth\.mjs\b/.test(s)) bad.push(f + ': loads the hand score player');
    if (/sheet\.id\s*===?\s*['"]|\.id\s*===?\s*['"]dd['"]/.test(s)) bad.push(f + ': picks a show by song id');
    for (const t of TITLES) if (s.toLowerCase().includes(t)) bad.push(f + ': names the song "' + t + '" in code');
  }
  assert.deepEqual(bad, [], 'the site recognises songs:\n' + bad.join('\n'));
});

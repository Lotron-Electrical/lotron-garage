// The phone path, run off the page: a song with no cue sheet is analysed by the page's own code (mus/show.js analyse, then
// mus/cues.js sheetFromSong and the composer) and the sheet it would play is written out, so its timing and its pace can be
// measured like any analysed track (Lloyd 16:40 on a Pijus track from his phone: "just a flashing rapidly. Not in time").
// usage: node tools/analyser/live_sheet.mjs <song mp3> <out.json>
// Resource cost: ffmpeg decodes the song to 44.1 kHz stereo float (about 85 MB for 4 min); the analysis is the page's, ~10 s CPU.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const [song, out] = process.argv.slice(2);
const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', song, '-f', 'f32le', '-ac', '2', '-ar', '44100', '-'], { maxBuffer: 1 << 30 });
const all = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.length / 4), n = all.length / 2;
const c0 = new Float32Array(n), c1 = new Float32Array(n); for (let i = 0; i < n; i++) { c0[i] = all[2 * i]; c1[i] = all[2 * i + 1] }
const ab = { sampleRate: 44100, numberOfChannels: 2, length: n, duration: n / 44100, getChannelData: k => k ? c1 : c0 };
const { analyse } = await import('../../mus/show.js'), { sheetFromSong } = await import('../../mus/cues.js'), { compose } = await import('../../mus/compose.js');
const sheet = sheetFromSong(await analyse(ab)); sheet.scenes = compose(sheet);
writeFileSync(out, JSON.stringify(sheet));
console.log(`${out}: ${sheet.elements.map(e => e.id + ' ' + e.events.length).join(', ')}; ${sheet.scenes.length} scenes, bpm ${sheet.bpm.toFixed(1)}`);

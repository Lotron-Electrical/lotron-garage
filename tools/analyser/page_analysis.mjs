// What the live page hears in a song, saved for tests/loud_page.test.mjs (v8-serialised analyseRecording output).
//   node tools/analyser/page_analysis.mjs <song.mp3> <BENCH_DIR/page-analysis/id.bin>      (needs ffmpeg)
import fs from 'node:fs'; import v8 from 'node:v8'; import { execFileSync } from 'node:child_process';
import { analyseRecording } from '../../director/recording.mjs';
const [, , mp3, out] = process.argv;
const raw = execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-i', mp3, '-ac', '2', '-ar', '44100', '-f', 'f32le', 'pipe:1'], { windowsHide: true, maxBuffer: 1 << 30 });
const a = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength >> 2), n = a.length >> 1, L = new Float32Array(n), R = new Float32Array(n);
for (let i = 0; i < n; i++) { L[i] = a[2 * i]; R[i] = a[2 * i + 1] }
const s = await analyseRecording({ sampleRate: 44100, numberOfChannels: 2, length: n, duration: n / 44100, getChannelData: c => c ? R : L });
for (const k in s) if (typeof s[k] === 'function') delete s[k];
fs.writeFileSync(out, v8.serialize(s)); console.log(out, s.dur.toFixed(1) + ' s');

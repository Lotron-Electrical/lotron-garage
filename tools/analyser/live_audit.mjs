// Every place a live or mixed signal can move a light while a song file plays (Lloyd 2026-12-14 09:00: "maybe it seems more
// so that the music is reacting to the wave form ... We can't have multiple sounds triggering the same behaviour").
// Lists each read of a whole-mix or band level in the page and the show code, and says whether a song with a cue show can
// reach it. The count that must be zero is "reachable while a song plays".
// usage: node tools/analyser/live_audit.mjs   (exit 1 when any is reachable)
import fs from 'fs';
const ROOT = decodeURIComponent(new URL('../..', import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1');
const html = fs.readFileSync(ROOT + 'index.html', 'utf8').split('\n');
const LIVE = /getFloatFrequencyData|getByteFrequencyData|MU\.(B|M|H|bS|hS|eS|bL|hL|eL|band|flash|lift|sg|onRate|build)\b/;
// which function each line sits in
let fn = '-'; const rows = [];
html.forEach((l, i) => { const m = l.match(/^\s*(?:async\s+)?function\s+(\w+)/); if (m) fn = m[1]; if (LIVE.test(l)) rows.push({ file: 'index.html', line: i + 1, fn, text: l.trim().slice(0, 110) }) });
// how each function is reached while a song with a cue show plays
const tick = html.join('\n'), cueRetTick = /\n\s*if\(MU\.show\.cue\)\{MU\.sg=1;MU\.lift=0;return\}/.test(tick), cueRetShow = /function musShow\(x,z,c\)\{if\(MU\.show\.cue\)\{MU\.show\.pix\(.*?\);return\}/.test(tick);
const why = r => {
  if (r.fn === 'musTick') { const l = html[r.line - 1]; if (/MU\.show\.frame|if\(MU\.show\.cue\)/.test(l)) return ['no', 'the cue return itself'];
    const ret = html.findIndex(x => /if\(MU\.show\.cue\)\{MU\.sg=1;MU\.lift=0;return\}/.test(x)) + 1; return ret > 0 && r.line > ret ? ['no', 'musTick returns at line ' + ret + ' for a cue show'] : ['YES', 'musTick before the cue return'] }
  if (r.fn === 'musShow') return cueRetShow ? ['no', 'musShow draws the cue show and returns first'] : ['YES', 'musShow adds the live lift over the show'];
  if (['vjLook', 'musK', 'musCol', 'vjBeat', 'vjSection', 'vjPick', 'vjTempo'].includes(r.fn)) return ['no', r.fn + ' runs only with no show (mic or tab audio) or through musShow\'s lift branch'];
  if (r.fn === 'musReset' || r.fn === 'musStop' || r.fn === 'musGraph') return ['no', 'state reset, not a light'];
  if (r.fn === 'musStatus') return ['no', 'panel text, not a light'];
  return ['CHECK', 'not classified'];
};
const out = rows.map(r => { const [reach, w] = why(r); return { ...r, reach, w } });
// the cue player itself: no level of the mix may be read at all
const cue = fs.existsSync(ROOT + 'mus/cues.js') ? fs.readFileSync(ROOT + 'mus/cues.js', 'utf8').split('\n') : [];
cue.forEach((l, i) => { if (/song\.(bass|pad|energy|hat|bright)\b|AnalyserNode|getFloatFrequencyData/.test(l) && !/^\s*\/\//.test(l)) out.push({ file: 'mus/cues.js', line: i + 1, fn: '-', text: l.trim().slice(0, 110), reach: 'YES', w: 'the cue player reads a mixed level' }) });
// with no cue player the page plays mus/show.js's own show, which reads the mix's band levels every frame
if (!cue.length) { const sj = fs.readFileSync(ROOT + 'mus/show.js', 'utf8').split('\n'), mk = sj.findIndex(l => /^export function makeShow/.test(l));
  sj.forEach((l, i) => { if (i > mk && /song\.(bass|pad|energy|hat|bright)\b/.test(l)) out.push({ file: 'mus/show.js', line: i + 1, fn: 'makeShow', text: l.trim().slice(0, 110), reach: 'YES', w: 'the show reads a band level of the whole mix' }) }) }
const reach = out.filter(r => r.reach !== 'no');
console.log(`live-signal reads found: ${out.length}; reachable while a song with a cue show plays: ${reach.length}${cueRetTick ? '' : ' (no cue return in musTick)'}`);
for (const r of out) console.log(`${r.reach.padEnd(5)} ${r.file}:${r.line} [${r.fn}] ${r.w} | ${r.text}`);
process.exit(reach.length || !cueRetTick ? 1 : 0);

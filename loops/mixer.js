// The loop mixer (garage big list #1, Lloyd 12-09: "Loop-mixer light show (real samples only, mix anything, song mode, section
// energy, vocals)"; 15 Dec 03:00: "There needs to be a progressive story in each track. Sections in the music need to be
// understood and identified").
//
// Real samples only (loops/CREDITS.md): nothing here is synthesised, every sound is a sample file played back, pitched
// by playback rate. Any channel can take the visitor's own sound (a file, or two seconds from the mic): "mix anything".
//
// Two ways to play:
//   Loop  the channels that are on loop; how many and which set the section's energy and its name (Intro, Groove, Drop,
//         Breakdown). A change starts a new section at the next bar. "Build to drop" plays a 4 bar build-up into a drop.
//   Song  the channels that are on are arranged into a story of named sections, each one rising toward the one peak:
//         Intro, Groove, Build-up, Drop, Breakdown, Build-up, Peak, Outro.
//
// The mixer places every hit itself, so it knows the song exactly: it writes the light show's cue sheet (mus/cues.js) with each
// sound as its own element and each section with its role, level and peak, and the page's own light show draws it. Nothing is
// guessed from the audio.
//
// Cost: one AudioContext while playing (closed on stop), one 25 ms scheduler interval while playing, one buffer source per hit
// scheduled at most 0.15 s ahead. The plan holds at most 64 bars ahead in Loop and the whole story (80 bars) in Song; anything
// older than 20 s is dropped at each re-plan.
import { makeCueShow } from '../mus/cues.js';

const BASE = new URL('./', import.meta.url).href;
// channel: label, sample file, the light element it drives, its level in the mix, and the note a pitched sample was recorded at
export const CH = [
  { id: 'kick', name: 'Kick', f: 'kick.wav', el: 'kick', g: .95 },
  { id: 'snare', name: 'Snare', f: 'snare.wav', el: 'snare', g: .6 },
  { id: 'clap', name: 'Clap', f: 'clap.wav', el: 'snare', g: .55 },
  { id: 'hat', name: 'Hats', f: 'hat.wav', el: 'hat', g: .38 },
  { id: 'ohat', name: 'Open hat', f: 'ohat.wav', el: 'hat', g: .28 },
  { id: 'crash', name: 'Crash', f: 'crash.wav', el: 'cymbal', g: .4 },
  { id: 'bass', name: 'Bass', f: 'bass.wav', el: 'bass', g: .8, root: 33 },
  { id: 'keys', name: 'Keys', f: 'keys.mp3', el: 'synth-A', g: .5, root: 72 },
  { id: 'vocal', name: 'Vocal', f: 'vocal.mp3', el: 'vocal', g: .55, root: 60 },
];
// extra sounds the arrangement uses on its own: the riser before a drop and the hit on it
const FX = [{ id: 'riser', f: 'riser.mp3' }, { id: 'impact', f: 'impact.mp3' }, { id: 'chop', f: 'chop.mp3' }];
const EFFECT = { kick: 'kick-frame', snare: 'snare-close', hat: 'hat-lane', cymbal: 'cymbal-edge', bass: 'bass-bar', 'synth-A': 'stars-a', vocal: 'voice-ribbon', riser: 'riser-fill', impact: 'impact-flash' };

// A minor: Am F C G, one chord a bar. Bass roots, the chord's notes for the keys, the vocal's note
const CHORDS = [{ b: 33, k: [57, 60, 64], v: 64 }, { b: 29, k: [57, 60, 65], v: 65 }, { b: 36, k: [55, 60, 64], v: 67 }, { b: 31, k: [55, 59, 62], v: 62 }];

// the story (Lloyd 03:00): every section has a role the light show understands, a level that rises toward the one peak, and
// which parts play at what intensity (0 sparse, 1 groove, 2 full). A part the visitor has switched off never plays.
export const STORY = [
  { name: 'Intro', role: 'intro', bars: 8, level: .25, p: { hat: 0, keys: 0 } },
  { name: 'Groove', role: 'groove', bars: 8, level: .45, p: { kick: 1, snare: 1, hat: 1, bass: 1, keys: 1 } },
  { name: 'Build-up', role: 'build', bars: 8, level: .6, build: 1, p: { kick: 1, snare: 'roll', clap: 'roll', hat: 2, bass: 1, keys: 2 } },
  { name: 'Drop', role: 'drop', bars: 16, level: .85, drop: 1, p: { kick: 1, snare: 1, clap: 1, hat: 1, ohat: 1, crash: 1, bass: 2, keys: 1, vocal: 2 } },
  { name: 'Breakdown', role: 'breakdown', bars: 8, level: .3, p: { hat: 0, keys: 1, vocal: 1 } },
  { name: 'Build-up', role: 'build', bars: 8, level: .7, build: 1, p: { kick: 1, snare: 'roll', clap: 'roll', hat: 2, bass: 1, keys: 2, vocal: 1 } },
  { name: 'Peak', role: 'drop', bars: 16, level: 1, peak: 1, drop: 1, p: { kick: 2, snare: 2, clap: 2, hat: 2, ohat: 1, crash: 2, bass: 2, keys: 2, vocal: 2 } },
  { name: 'Outro', role: 'outro', bars: 8, level: .25, out: 1, p: { kick: 1, hat: 1, keys: 0 } },
];
export const SONG_BARS = STORY.reduce((s, x) => s + x.bars, 0);
const WEIGHT = { kick: 3, snare: 1, clap: 1, hat: 1, ohat: 1, crash: .5, bass: 3, keys: 1, vocal: 1 };

// Loop mode: the section the channels that are on make. Its energy is their weight; the kick and the bass together make a drop
export function loopSpec(on, prevRole) {
  const ids = CH.map(c => c.id).filter(id => on[id]);
  const w = ids.reduce((s, id) => s + WEIGHT[id], 0), full = on.kick && on.bass && w >= 10;
  const role = !ids.length ? 'intro' : full ? 'drop' : on.kick ? 'groove' : prevRole === 'drop' || prevRole === 'groove' ? 'breakdown' : 'intro';
  const lv = role === 'drop' ? 2 : role === 'groove' ? 1 : 0, p = {};
  for (const id of ids) p[id] = (id === 'kick' || id === 'snare' || id === 'clap' || id === 'bass') ? Math.max(1, lv) : lv;
  const name = { intro: 'Intro', groove: 'Groove', drop: 'Drop', breakdown: 'Breakdown' }[role];
  return { name, role, level: +Math.min(1, .2 + w / 14).toFixed(2), drop: role === 'drop' ? 1 : 0, p };
}

// ---------------------------------------------------------------- one bar of the plan
// adds the bar's hits to A (the audio) and L (the light elements). seg: the section, k: the bar inside it, n: its length
export function genBar(A, L, on, seg, k, t0, bar) {
  const st = bar / 16, P = seg.p || {}, ch = CHORDS[((seg.b0 || 0) + k) % 4], last = k === seg.bars - 1;
  const hit = (id, s, o = {}) => { if (id in on && !on[id]) return; const t = +(t0 + s * st).toFixed(4); A.push({ t, ch: id, ...o }); return t };
  const lit = (el, t, dur, midi, str, ph = -1, i = 0, inst = 0) => { if (t === undefined) return; (L[el] || (L[el] = [])).push([t, +dur.toFixed(3), midi, +str.toFixed(2), ph, i, inst]) };
  const lv = id => P[id];
  // the build-up: the kick and bass leave for its last bars, the snare rolls faster and louder, the riser runs into the drop
  const bOut = seg.build && k >= seg.bars - 2;
  // kick
  if (lv('kick') !== undefined && !bOut && !(seg.out && k >= seg.bars - 2)) {
    const steps = lv('kick') === 0 ? [0, 8] : [0, 4, 8, 12];
    for (const s of steps) lit('kick', hit('kick', s, { g: 1 }), .1, -1, .9);
  }
  // snare and clap: on 2 and 4, a ghost before the turn at full intensity, a roll in a build-up
  for (const id of ['snare', 'clap']) {
    const v = lv(id); if (v === undefined) continue;
    if (v === 'roll') {
      const q = k / seg.bars, div = q < .5 ? 4 : q < .75 ? 8 : 16, gs = 16 / div;   // quarters, then eighths, then sixteenths
      for (let s = 0; s < 16; s += gs) { const g = .35 + .65 * ((k * 16 + s) / (seg.bars * 16)); lit('snare', hit(id, s, { g }), .08, -1, g) }
    } else {
      for (const s of [4, 12]) lit('snare', hit(id, s, { g: 1 }), .1, -1, .85);
      if (v === 2 && k % 4 === 3) lit('snare', hit(id, 15, { g: .45 }), .06, -1, .4);
    }
  }
  // hats: offbeats, then eighths, then sixteenths with the offbeat accented
  if (lv('hat') !== undefined) {
    const v = lv('hat'), steps = v === 0 ? [2, 6, 10, 14] : v === 1 ? [0, 2, 4, 6, 8, 10, 12, 14] : [...Array(16).keys()];
    for (const s of steps) { const acc = s % 4 === 2, g = acc ? 1 : v === 2 ? .5 : .7; lit('hat', hit('hat', s, { g }), .05, -1, g) }
  }
  if (lv('ohat') !== undefined && !bOut) for (const s of [2, 6, 10, 14]) lit('hat', hit('ohat', s, { g: .9 }), .2, -1, .7);
  // crash: the top of the section, then every 8 bars
  if (lv('crash') !== undefined && k % 8 === 0) lit('cymbal', hit('crash', 0, { g: 1 }), 1, -1, 1);
  // bass: on the offbeat (the house bounce); at full intensity a pickup an octave up
  if (lv('bass') !== undefined && !bOut) {
    const v = lv('bass'), steps = v === 0 ? [0] : [2, 6, 10, 14], d = v === 0 ? 3.6 * st : 1.6 * st;
    for (const s of steps) lit('bass', hit('bass', s, { m: ch.b, d, g: 1 }), d, ch.b, .9);
    if (v === 2) for (const s of [7, 15]) lit('bass', hit('bass', s, { m: ch.b + 12, d: .9 * st, g: .7 }), .9 * st, ch.b + 12, .6);
  }
  // keys: a phrase per chord, drawn as its own path on the ceiling (phrase id = the chord, so it returns the same way)
  if (lv('keys') !== undefined) {
    const v = lv('keys'), ph = ((seg.b0 || 0) + k) % 4, inst = Math.floor(((seg.b0 || 0) + k) / 4);
    if (v === 0) { ch.k.forEach((m, i) => lit('synth-A', hit('keys', 0, { m, d: bar * .95, g: .5 }), bar * .95, m, .5, ph, i, inst)) }   // a held chord
    else if (v === 1) { let i = 0; for (const s of [3, 6, 10]) for (const m of ch.k) lit('synth-A', hit('keys', s, { m, d: 2.2 * st, g: .75 }), 2.2 * st, m, .7, ph, i++, inst) }   // offbeat stabs
    else { const arp = [0, 1, 2, 1, 0, 1, 2, 1]; arp.forEach((j, i) => { const m = ch.k[j] + 12 * (i >= 4 ? 1 : 0); lit('synth-A', hit('keys', i * 2, { m, d: 1.8 * st, g: .7 }), 1.8 * st, m, .7, ph, i, inst) }) }   // an arpeggio
  }
  // vocal: a held note on the chord at the top of the bar; full intensity answers it on the offbeat of beat 3
  if (lv('vocal') !== undefined && !(seg.build && k < seg.bars / 2)) {
    const v = lv('vocal'), d = v >= 1 ? bar * .55 : bar * .9;
    lit('vocal', hit('vocal', 0, { m: ch.v, d, g: 1 }), d, ch.v, .9);
    if (v === 2 && k % 2 === 1) { const d2 = 4 * st; lit('vocal', hit('vocal', 10, { s: 'chop', d: d2, g: .8 }), d2, ch.v + 5, .7) }   // the 'ah yeah' chop answers every other bar
  }
  // the riser fills the last two bars of a build-up; the drop lands with an impact
  if (seg.build && k === seg.bars - 2) { const t = hit('riser', 0, { d: 2 * bar, g: .8 }); lit('riser', t, 2 * bar, -1, 1) }
  if (seg.drop && k === 0 && seg.afterBuild) lit('impact', hit('impact', 0, { g: 1 }), .8, -1, 1);
  void last;
}

// ---------------------------------------------------------------- the plan: segments in bars, generated into hits and a cue sheet
export function makePlan() {
  return { segs: [], barT: [0], A: [], L: {}, bpm: 124, horizon: 0, mode: 'loop', songEnd: Infinity };
}
const barLenOf = bpm => 240 / bpm;
function ensureBars(P, upto) { const bl = barLenOf(P.bpm); while (P.barT.length <= upto + 1) P.barT.push(+(P.barT[P.barT.length - 1] + bl).toFixed(4)) }
export const segAt = (P, b) => P.segs.find(s => b >= s.b0 && b < s.b1);
// drop everything from bar B on, then generate bars B..horizon again from the segments and the channels as they are now
export function replan(P, on, B, horizon) {
  const tB = P.barT[B] ?? Infinity;
  P.A = P.A.filter(e => e.t < tB - 1e-4);
  for (const k in P.L) P.L[k] = P.L[k].filter(e => e[0] < tB - 1e-4);
  ensureBars(P, horizon);
  for (let b = B; b < horizon; b++) { const s = segAt(P, b); if (!s) continue; genBar(P.A, P.L, on, s, b - s.b0, P.barT[b], P.barT[b + 1] - P.barT[b]) }
  P.A.sort((a, b) => a.t - b.t); for (const k in P.L) P.L[k].sort((a, b) => a[0] - b[0]);
  P.horizon = horizon;
}
// set the tempo from bar B on (earlier bars keep their times)
export function setTempo(P, bpm, B) { P.bpm = bpm; P.barT.length = Math.min(P.barT.length, B + 1) }
// the Song story laid out from bar B
export function songSegs(B) { const out = []; let b = B, prev = null;
  STORY.forEach((s, si) => { out.push({ ...s, si, b0: b, b1: b + s.bars, afterBuild: !!(prev && prev.build) }); prev = s; b += s.bars });
  return out }
// the cue sheet the light show plays: sections are the segments, elements are the sounds
export function sheetOf(P, keepFrom = -Infinity) {
  const bars = P.barT.slice(0, P.horizon + 1);
  const sections = P.segs.filter(s => s.b0 < P.horizon && P.barT[Math.min(s.b1, P.horizon)] > keepFrom).map(s => ({
    t0: P.barT[s.b0], t1: P.barT[Math.min(s.b1, P.horizon)], role: s.role, name: s.name, level: s.level, peak: !!s.peak, intensity: s.level }));
  if (!sections.length) sections.push({ t0: 0, t1: bars[bars.length - 1] || 1, role: 'intro', name: 'Intro', level: .2, peak: false, intensity: .2 });
  const elements = Object.keys(P.L).filter(k => P.L[k].length).map(k => ({ id: k, effect: EFFECT[k], delay: 0, events: P.L[k], phrases: [] }));
  return { v: 1, id: 'mix', title: 'Loop mixer', dur: bars[bars.length - 1], bpm: P.bpm, per: 60 / P.bpm, bars, sections, elements, fp: null, mixer: true };
}
export function prune(P, t) {
  const cut = t - 20; if (cut <= 0) return;
  P.A = P.A.filter(e => e.t + (e.d || 2) > cut);
  for (const k in P.L) P.L[k] = P.L[k].filter(e => e[0] + e[1] > cut);
}

// ---------------------------------------------------------------- sounds
const cache = {};
async function loadAll(ac) {
  // the channels must load; the riser and the impact are extras (a reversed crash and the kick stand in for them)
  const one = async c => { if (cache[c.id]) return; const r = await fetch(BASE + c.f); if (!r.ok) throw new Error('load ' + c.f);
    cache[c.id] = await ac.decodeAudioData(await r.arrayBuffer()) };
  await Promise.all([...CH.map(one), ...FX.map(c => one(c).catch(() => null))]);
}
// the buffer a hit plays: the visitor's own sound first, then the sample; a missing riser is the crash played backwards (so it
// swells into the drop) and a missing impact is the kick. Only that stand-in crash is reversed: the real riser already rises.
export function pickBuf(e, cache, own) {
  const b = (e.s && !own[e.ch] && cache[e.s]) || own[e.ch] || cache[e.ch];
  if (b) return { buf: b, rev: false };
  if (e.ch === 'riser' && cache.crash) return { buf: cache.crash, rev: true };
  if (e.ch === 'impact' && cache.kick) return { buf: cache.kick, rev: false };
  return null;
}
function reversed(ac, b) { const o = ac.createBuffer(b.numberOfChannels, b.length, b.sampleRate);
  for (let c = 0; c < b.numberOfChannels; c++) { const s = b.getChannelData(c), d = o.getChannelData(c); for (let i = 0; i < s.length; i++) d[i] = s[s.length - 1 - i] } return o }
// a visitor's sound: the first 4 s from where it starts (leading silence cut so a hit lands on the beat)
function trimmed(ac, b) {
  const c0 = b.getChannelData(0), m = Math.min(c0.length, b.sampleRate * 6); let i0 = 0, pk = 0;
  for (let i = 0; i < m; i++) pk = Math.max(pk, Math.abs(c0[i]));
  const th = Math.max(.01, .05 * pk); for (let i = 0; i < c0.length; i++) if (Math.abs(c0[i]) > th) { i0 = Math.max(0, i - 64); break }
  const n = Math.min(b.length - i0, Math.round(4 * b.sampleRate)); if (n <= 0) return b;
  const o = ac.createBuffer(b.numberOfChannels, n, b.sampleRate); for (let c = 0; c < b.numberOfChannels; c++) o.getChannelData(c).set(b.getChannelData(c).subarray(i0, i0 + n)); return o }

// ---------------------------------------------------------------- the mixer
export function createMixer(hooks) {
  const P = makePlan();
  // the first Play is a Groove, not a Drop (weight 9, a drop needs 10): the visitor adds channels to lift it, a story starts low
  const on = { kick: true, snare: false, clap: true, hat: true, ohat: false, crash: false, bass: true, keys: true, vocal: false };
  const own = {};                                  // channel id -> the visitor's own buffer (memory only)
  let ac = null, out = null, an = null, T0 = 0, iv = 0, ptr = 0, playing = false, show = null, msg = '';
  let rev = null;
  const S = { P, on, own, get playing() { return playing }, get msg() { return msg }, set msg(v) { msg = v } };
  const nowT = () => ac ? ac.currentTime - T0 : 0;
  const curBar = () => { const t = nowT(); let b = 0; while (b + 1 < P.barT.length && P.barT[b + 1] <= t) b++; return b };
  const nextBar = () => { if (!playing) return 0; const t = nowT() + .2; let b = 0; ensureBars(P, curBar() + 2); while (P.barT[b] <= t) { b++; ensureBars(P, b + 1) } return b };
  function rebuild(B) {
    const h = P.mode === 'song' ? Math.min(P.songEnd, Math.max(B, curBar()) + 200) : Math.max(B, curBar()) + 64;
    replan(P, on, B, h); if (playing) prune(P, nowT());
    // the scheduler's place: the first hit not yet sent
    const t = playing ? nowT() + .15 : -1; ptr = 0; while (ptr < P.A.length && P.A[ptr].t < t) ptr++;
    show = makeCueShow(sheetOf(P, playing ? nowT() - 20 : -Infinity)); show.status = status; hooks.show && hooks.show(show);
    hooks.change && hooks.change();
  }
  function status() { const b = curBar(), s = segAt(P, b); if (!s) return ''; return s.name + ' · bar ' + (b - s.b0 + 1) + (isFinite(s.b1 - s.b0) && s.b1 - s.b0 < 1e6 ? ' of ' + (s.b1 - s.b0) : '') + ' · ' + Math.round(P.bpm) + ' BPM' }
  function layoutFrom(B) {
    P.segs = P.segs.filter(s => s.b0 < B); for (const s of P.segs) if (s.b1 > B) s.b1 = B;
    if (P.mode === 'song') { const ss = songSegs(B); P.segs.push(...ss); P.songEnd = ss[ss.length - 1].b1 }
    else { const prev = P.segs.length ? P.segs[P.segs.length - 1].role : null; P.segs.push({ ...loopSpec(on, prev), b0: B, b1: 1e9 }); P.songEnd = Infinity }
  }
  function play1(e) {
    const pb = pickBuf(e, cache, own); if (!pb) return; const buf0 = pb.buf;
    let buf = buf0; if (pb.rev) { if (!rev || rev.src !== buf0) rev = { src: buf0, b: reversed(ac, buf0) }; buf = rev.b }
    const c = CH.find(x => x.id === e.ch), when = T0 + e.t, src = ac.createBufferSource(), g = ac.createGain();
    src.buffer = buf; let rate = 1;
    if (e.m !== undefined && !e.s && c && c.root !== undefined) rate = Math.pow(2, (e.m - c.root) / 12);
    if (e.ch === 'riser') rate = Math.min(1, Math.max(.35, buf.duration / e.d));   // a long riser plays its last part, a short one is slowed to fit
    src.playbackRate.value = rate;
    const lvl = (c ? c.g : .7) * (e.g ?? 1); g.gain.value = lvl;
    src.connect(g); g.connect(out);
    if (e.ch === 'riser') { const len = buf.duration / rate, off = Math.max(0, len - e.d) * rate; g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(lvl, when + Math.min(1, e.d / 2)); src.start(when + Math.max(0, e.d - len), off); src.stop(when + e.d + .05) }
    else if (e.d) { g.gain.setValueAtTime(lvl, when + e.d); g.gain.setTargetAtTime(0, when + e.d, .04); src.start(when); src.stop(when + e.d + .4) }
    else src.start(when);
    src.onended = () => { try { g.disconnect() } catch (_) {} };
  }
  function tick() {
    if (!playing) return; const t = nowT();
    while (ptr < P.A.length && P.A[ptr].t < t + .15) { const e = P.A[ptr++]; if (e.t >= t - .05) play1(e) }   // a hit more than 50 ms late is skipped, never bunched
    if (P.mode === 'song' && t > P.barT[Math.min(P.songEnd, P.barT.length - 1)] + 1.5) { hooks.end && hooks.end(); return }
    if (P.mode === 'loop' && curBar() > P.horizon - 16) rebuild(P.horizon);
  }
  // one start at a time: a second tap while the sounds load gets the same promise (two taps once made two contexts and two
  // schedulers, and the second start's takeover closed the context it had just made). cancel() (Off, a song or the mic tapped
  // while loading) makes the pending start close its context and never take over the music.
  let starting = null, gen = 0, sGen = -1;
  function start() { if (playing) return Promise.resolve(); if (starting && sGen === gen) return starting;   // a cancelled start never blocks the next Play
    const p = start1(); sGen = gen; starting = p; p.finally(() => { if (starting === p) starting = null }).catch(() => {}); return p }
  function cancel() { gen++ }
  async function start1() {
    const my = ++gen, AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { msg = 'This browser cannot play sound here'; hooks.change && hooks.change(); throw new Error('noaudio') }   // say why, never 'something went wrong'
    const c = new AC();
    if (c.state === 'suspended') try { await c.resume() } catch (_) {}
    try { await loadAll(c) } catch (e) { msg = 'Sounds did not load'; try { c.close() } catch (_) {} hooks.change && hooks.change(); throw e }
    if (my !== gen) { try { c.close() } catch (_) {} hooks.change && hooks.change(); return }
    ac = c; out = ac.createGain(); out.gain.value = .8; const comp = ac.createDynamicsCompressor(); comp.threshold.value = -10; comp.ratio.value = 4;
    an = ac.createAnalyser(); an.fftSize = 2048; out.connect(comp); comp.connect(ac.destination); comp.connect(an);
    Object.assign(P, { segs: [], barT: [0], A: [], L: {}, horizon: 0 }); layoutFrom(0);
    T0 = ac.currentTime + .12; playing = true; msg = ac.state !== 'running' ? 'Tap Play again' : ''; rebuild(0); ptr = 0;
    iv = setInterval(tick, 25); tick();
    hooks.started && hooks.started({ ac, an, clock, show });
  }
  // the page's music state stops the mixer through this clock (a song, the mic or Off taking over); it never closes the context
  // itself: the page does that
  function halt() { if (!playing) return; playing = false; clearInterval(iv); iv = 0; if (out) try { out.disconnect() } catch (_) {} out = null; an = null; ac = null; hooks.change && hooks.change() }
  const clock = { get currentTime() { return Math.max(0, nowT()) }, paused: false, seeking: false, playbackRate: 1,
    pause() { halt() }, removeAttribute() {}, load() {}, addEventListener() {} };
  function stop() { if (!playing) { if (starting) cancel(); return } hooks.stop ? hooks.stop() : (halt(), ac && ac.close()) }
  function setMode(m) { if (m === P.mode) return; P.mode = m; if (playing) { const B = nextBar(); layoutFrom(B); rebuild(B) } else hooks.change && hooks.change() }
  function toggle(id) { on[id] = !on[id]; changed() }
  function changed() { if (!playing) { hooks.change && hooks.change(); return } const B = nextBar();
    if (P.mode === 'loop') { const s = segAt(P, B); if (!s || !s.seq) layoutFrom(B)
      else { const tail = P.segs[P.segs.length - 1]; if (tail && !tail.seq) Object.assign(tail, loopSpec(on, 'drop')) } }   // inside a build-to-drop: it plays on, the loop after it takes the change
    rebuild(B) }
  function buildDrop() {
    if (!playing) return; P.mode = 'loop'; const B = nextBar(), base = loopSpec({ ...on, kick: true, bass: true }, 'groove');
    P.segs = P.segs.filter(s => s.b0 < B); for (const s of P.segs) if (s.b1 > B) s.b1 = B;
    const st = STORY[2], dr = STORY[3];
    P.segs.push({ ...st, bars: 4, b0: B, b1: B + 4, seq: 1 }, { ...dr, b0: B + 4, b1: B + 20, afterBuild: true, seq: 1, level: Math.max(.85, base.level) },
      { ...loopSpec(on, 'drop'), b0: B + 20, b1: 1e9 });
    void base;
    rebuild(B);
  }
  function tempo(d) { const bpm = Math.max(90, Math.min(160, P.bpm + d)); if (bpm === P.bpm) return; if (!playing) { P.bpm = bpm; P.barT = [0]; hooks.change && hooks.change(); return }
    const B = nextBar(); setTempo(P, bpm, B); rebuild(B) }
  // mix anything: a file or two seconds of the mic becomes this channel's sound (kept in memory only)
  async function useFile(id, file) {
    if (!file || file.size > 20e6) throw new Error('size');
    const tmp = ac || new (window.AudioContext || window.webkitAudioContext)();
    try { own[id] = trimmed(tmp, await tmp.decodeAudioData(await file.arrayBuffer())) } finally { if (tmp !== ac) try { tmp.close() } catch (_) {} }
    changed();
  }
  async function record(id, secs = 2) {
    const st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } });
    try {
      const rec = new MediaRecorder(st), parts = []; rec.ondataavailable = e => e.data.size && parts.push(e.data);
      const done = new Promise(r => rec.onstop = r); rec.start(); await new Promise(r => setTimeout(r, secs * 1000)); rec.stop(); await done;
      await useFile(id, new File(parts, 'mic', { type: rec.mimeType || 'audio/webm' }));
    } finally { st.getTracks().forEach(k => k.stop()) }
  }
  function original(id) { delete own[id]; changed() }
  return Object.assign(S, { start, cancel, get starting() { return !!starting }, stop, halt, setMode, toggle, buildDrop, tempo, useFile, record, original, status, curBar, nowT, clock, get show() { return show } });
}

// ---------------------------------------------------------------- the sheet
const CSS = `
#mixSheet{position:fixed;left:0;right:0;bottom:0;z-index:70;max-height:58vh;overflow:auto;overscroll-behavior:contain;background:rgba(12,10,16,.94);
 backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);border-radius:16px 16px 0 0;padding:16px 16px calc(16px + env(safe-area-inset-bottom,0px));
 color:var(--bone,#eee);font:400 14px/1.5 var(--sans,system-ui,sans-serif);box-shadow:0 -8px 24px rgba(0,0,0,.4)}
#mixSheet[hidden],#mixSheet [hidden]{display:none!important}
@media (min-width:760px){#mixSheet{left:16px;right:auto;bottom:16px;width:420px;border-radius:16px;max-height:calc(100vh - 32px)}}
#mixSheet .mx-hd{display:flex;align-items:center;gap:8px;margin-bottom:8px}
#mixSheet h3{margin:0;flex:1;font:500 16px/1.3 var(--sans,system-ui);letter-spacing:.02em}
#mixSheet button{font:inherit;color:inherit;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14);border-radius:8px;min-height:44px;padding:0 16px;cursor:pointer;touch-action:manipulation}
#mixSheet button:active{transform:scale(.97)}
#mixSheet .mx-x{width:44px;padding:0;font-size:20px;line-height:1}
#mixSheet .mx-row{display:flex;gap:8px;align-items:center;margin-bottom:8px;flex-wrap:wrap}
#mixSheet .mx-play{background:var(--gold,#d8b26a);color:#140f05;border-color:transparent;font-weight:600;min-width:88px}
#mixSheet .mx-seg{display:flex;border:1px solid rgba(255,255,255,.14);border-radius:8px;overflow:hidden}
#mixSheet .mx-seg button{border:0;border-radius:0;background:transparent}
#mixSheet .mx-seg button.on,#mixSheet .mx-pad.on{background:rgba(216,178,106,.28);border-color:var(--gold,#d8b26a)}
#mixSheet .mx-bpm{display:flex;align-items:center;gap:4px;margin-left:auto}
#mixSheet .mx-bpm span{min-width:56px;text-align:center;font-size:14px}
#mixSheet .mx-bpm button{width:44px;padding:0}
#mixSheet .mx-story{display:grid;grid-template-columns:repeat(8,1fr);gap:4px;margin:8px 0}
#mixSheet .mx-story div{font-size:12px;line-height:1.3;text-align:center;padding:8px 0;border-radius:4px;background:rgba(255,255,255,.06);color:var(--mute,#aaa);overflow:hidden;white-space:nowrap}
#mixSheet .mx-story div.hot{background:rgba(216,178,106,.16)}
#mixSheet .mx-story div.now{background:var(--gold,#d8b26a);color:#140f05;font-weight:600}
#mixSheet .mx-now{font-size:14px;margin:4px 0 8px;min-height:21px}
#mixSheet .mx-now b{font-weight:600;color:var(--gold,#d8b26a)}
#mixSheet .mx-pads{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
#mixSheet .mx-ch{display:flex;gap:4px}
#mixSheet .mx-pad{flex:1;padding:0 8px;text-align:left;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#mixSheet .mx-pad.own::after{content:' ●';color:var(--gold,#d8b26a)}
#mixSheet .mx-sw{width:44px;padding:0;flex:none;font-size:16px}
#mixSheet .mx-pick{margin-top:8px;padding:8px;border-radius:8px;background:rgba(255,255,255,.05)}
#mixSheet .mx-pick p{margin:0 0 8px;font-size:13px}
#mixSheet .mx-msg{color:#ffb4a0;font-size:13px;margin:8px 0 0}
#mixSheet .mx-foot{margin:16px 0 0;font-size:12px;color:var(--mute,#aaa)}
#mixSheet .mx-foot a{color:inherit}
`;
export function mountSheet(host, mx, { onClose } = {}) {
  if (!document.getElementById('mixCss')) { const s = document.createElement('style'); s.id = 'mixCss'; s.textContent = CSS; document.head.appendChild(s) }
  const canRec = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
  host.innerHTML = `<div class="mx-hd"><h3>Loop mixer</h3><button type="button" class="mx-x" data-a="close" aria-label="Close mixer">&times;</button></div>
   <div class="mx-row"><button type="button" class="mx-play" data-a="play">Play</button>
    <div class="mx-seg" role="group" aria-label="Mode"><button type="button" data-m="loop">Loop</button><button type="button" data-m="song">Song</button></div>
    <div class="mx-bpm"><button type="button" data-a="slower" aria-label="Slower">&minus;</button><span class="mx-bv"></span><button type="button" data-a="faster" aria-label="Faster">+</button></div></div>
   <div class="mx-story" aria-label="Song sections"></div>
   <div class="mx-row mx-loopx"><button type="button" data-a="build">Build to drop</button></div>
   <div class="mx-now" aria-live="polite"></div>
   <div class="mx-pads">${CH.map(c => `<div class="mx-ch"><button type="button" class="mx-pad" data-ch="${c.id}" aria-pressed="false">${c.name}</button><button type="button" class="mx-sw" data-sw="${c.id}" aria-label="${c.name}: use your own sound">&#9835;</button></div>`).join('')}</div>
   <div class="mx-pick" hidden><p></p><div class="mx-row"><button type="button" data-p="file">Pick a file</button>${canRec ? '<button type="button" data-p="rec">Record 2 s</button>' : ''}<button type="button" data-p="orig">Original</button><button type="button" data-p="cancel">Cancel</button></div></div>
   <p class="mx-msg" hidden></p>
   <p class="mx-foot">Real samples, free to use (<a href="loops/CREDITS.md" target="_blank" rel="noopener">credits</a>). Your own sounds stay on this device.</p>
   <input type="file" accept="audio/*" hidden>`;
  const $ = s => host.querySelector(s), story = $('.mx-story'), now = $('.mx-now'), pick = $('.mx-pick'), inp = host.querySelector('input[type=file]'), err = $('.mx-msg');
  story.innerHTML = STORY.map(s => `<div class="${s.drop ? 'hot' : ''}" title="${s.name}, ${s.bars} bars">${s.name === 'Build-up' ? 'Build' : s.name === 'Breakdown' ? 'Break' : s.name}</div>`).join('');
  let sw = null;
  const say = t => { err.hidden = !t; err.textContent = t || '' };
  function draw() {
    $('[data-a=play]').textContent = mx.playing ? 'Stop' : mx.starting ? 'Loading' : 'Play';
    host.querySelectorAll('[data-m]').forEach(b => b.classList.toggle('on', b.dataset.m === mx.P.mode));
    host.querySelectorAll('[data-ch]').forEach(b => { const on = !!mx.on[b.dataset.ch]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.classList.toggle('own', !!mx.own[b.dataset.ch]) });
    $('.mx-bv').textContent = Math.round(mx.P.bpm) + ' BPM';
    const song = mx.P.mode === 'song'; story.hidden = !song; $('.mx-loopx').hidden = song || !mx.playing;
    const cs = mx.playing && song ? segAt(mx.P, mx.curBar()) : null, si = cs && cs.si !== undefined ? cs.si : -1;
    [...story.children].forEach((d, i) => d.classList.toggle('now', i === si));
    const st = mx.playing ? mx.status() : '';
    now.innerHTML = st ? '<b>' + st.split(' · ')[0] + '</b> · ' + st.split(' · ').slice(1).join(' · ') : (song ? 'Song: your channels arranged into 8 sections' : 'Loop: tap channels to build the mix');
    if (mx.msg) say(mx.msg);
  }
  host.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return; say('');
    try {
      if (b.dataset.a === 'close') { pick.hidden = true; onClose && onClose(); return }
      if (b.dataset.a === 'play') { if (mx.playing) mx.stop(); else await mx.start() }
      else if (b.dataset.a === 'slower') mx.tempo(-2); else if (b.dataset.a === 'faster') mx.tempo(2);
      else if (b.dataset.a === 'build') mx.buildDrop();
      else if (b.dataset.m) mx.setMode(b.dataset.m);
      else if (b.dataset.ch) mx.toggle(b.dataset.ch);
      else if (b.dataset.sw) { sw = b.dataset.sw; pick.hidden = false; pick.querySelector('p').textContent = CH.find(c => c.id === sw).name + ': use your own sound'; }
      else if (b.dataset.p) {
        const p = b.dataset.p; if (p === 'cancel') { pick.hidden = true; return }
        if (p === 'file') { inp.click(); return }
        if (p === 'orig') { mx.original(sw); pick.hidden = true }
        if (p === 'rec') { b.textContent = 'Recording...'; b.disabled = true; try { await mx.record(sw); pick.hidden = true } catch (x) { say(x && x.name === 'NotAllowedError' ? 'Mic not allowed' : 'Could not record') } finally { b.textContent = 'Record 2 s'; b.disabled = false } }
      }
    } catch (x) { console.warn('mixer', x); if (!mx.msg) say('Something went wrong, try again') }
    draw();
  });
  inp.addEventListener('change', async () => { const f = inp.files && inp.files[0]; inp.value = ''; if (!f || !sw) return;
    try { await mx.useFile(sw, f); pick.hidden = true; say('') } catch (x) { say('That file would not play') } draw() });
  // the sheet redraws 4 times a second only while it is open
  let iv = 0; const live = () => { clearInterval(iv); iv = host.hidden ? 0 : setInterval(draw, 250) };
  draw(); live();
  return { draw, live };
}

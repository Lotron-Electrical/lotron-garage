// The cue player: a light show, not a visualiser (Lloyd 2026-12-14 09:00 "This is a light show not a visualizer").
// The song was analysed ahead of play into its separate sounds (tools/analyser/analyse.py: demucs stems, then kick, snare,
// hats, cymbals, bass notes, pads, each synth line, its echoes, vocals, risers, impacts), and a cue sheet was written from
// that. Here nothing listens: frame(t) only looks up which cues are sounding at song time t and draws them.
//
// The rules this file keeps (Lloyd 08:59, 09:00):
//   - every effect is owned by exactly ONE element; nothing else can fire it ("We can't have multiple sounds triggering the
//     same behaviour in the same effect")
//   - no mixed signal, band energy or live level drives anything: only the cue sheet's events
//   - inside a section every hit of a sound gets the SAME reaction: same place (set by the section and, for pitched sounds, the
//     note), same size, same brightness, lit on its onset; it changes only when the section changes ("they move all over the
//     place. It's not consistent with the beat")
//   - the peak section is full level and the biggest figures; every quieter section is ranked below it (Lloyd 08:34 on
//     Infohazard: "during the peak of the song and it's not reacting really much at all"; Joe 13 Dec: full brightness at the peak)
//
// Cost: frame() makes at most MAXP primitives (one per sounding cue), found by binary search per element; pix() tests each
// against its bounding box. No timers, no audio nodes, no memory between frames: frame(t) is a pure function of t.

const MAXP = 140, TAU = 6.2832;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const hsl = (h, s, l, o) => { h = ((h % 1) + 1) % 1; const a = s * Math.min(l, 1 - l), f = n => { const k = (n + h * 12) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)) };
  o[0] = f(0); o[1] = f(8); o[2] = f(4); return o };

// how long each effect stays lit after its onset (a held note adds its own length), and its fixed decay
const LIFE = { 'kick-frame': .5, 'snare-close': .42, 'hat-lane': .3, 'cymbal-edge': .6, 'bass-bar': .14, 'chord-bed': .45, 'voice-ribbon': .2,
  'riser-fill': 0, 'impact-flash': 1.2, stars: .35, echo: .3 };
const fam = eff => eff.startsWith('stars-') ? 'stars' : eff.startsWith('echo-') ? 'echo' : eff;
// two colours a section, like a lighting desk's palette: the section's hue and its opposite. Rhythm (kick, bass, chords) takes
// the home colour, the answering parts (snare, voice, lead) the opposite one, hats and cymbals stay near white. The section
// changes the palette; an element keeps its side of it
const HUE = { 'kick-frame': 0, 'snare-close': .5, 'hat-lane': 0, 'cymbal-edge': .5, 'bass-bar': 0, 'chord-bed': 0, 'voice-ribbon': .5,
  'riser-fill': 0, 'impact-flash': 0, 'stars-a': .5, 'stars-b': 0, 'stars-c': .5, 'stars-d': 0, 'echo-a': .5, 'echo-b': 0, 'echo-c': .5, 'echo-d': 0 };
const SAT = { 'hat-lane': .2, 'cymbal-edge': .25, 'impact-flash': 0, 'riser-fill': .5 };
const LANE = { a: .62, b: .2, c: -.22, d: -.62 };   // each synth line's own lane down the room
// one figure at a time: a new hit replaces the last, so a roll or a fast run does not stack into a bigger, brighter figure
const MONO = { 'chord-bed': 1, 'kick-frame': 1, 'snare-close': 1, 'cymbal-edge': 1, 'impact-flash': 1, 'bass-bar': 1, 'voice-ribbon': 1, 'hat-lane': 1 };

export function makeCueShow(sheet, { offset = 0 } = {}) {
  const per = sheet.per, bars = sheet.bars, secs = sheet.sections, els = sheet.elements;
  const owners = {}; for (const e of els) { if (owners[e.effect]) throw new Error('effect ' + e.effect + ' has two owners'); owners[e.effect] = e.id }
  // per pitched element: its pitch range, so a note always lands in the same place
  const range = {}; for (const e of els) { const p = e.events.map(v => v[2]).filter(m => m >= 0).sort((a, b) => a - b);
    range[e.id] = p.length ? [p[Math.floor(p.length * .03)], Math.max(p[Math.floor(p.length * .03)] + 7, p[Math.floor(p.length * .97)])] : [0, 1] }
  let seed = 0; for (const ch of sheet.id || 'x') seed = (seed * 31 + ch.charCodeAt(0)) % 997; seed /= 997;
  // the section rules: decided once per section, before play
  const home = seed;
  const rules = secs.map((s, i) => {
    const big = s.peak ? 1.3 : .85 + .3 * s.level;
    return { i, level: s.level, peak: !!s.peak, size: big, hue: home + .13 * i + (s.peak ? .5 : 0), sat: s.peak ? 1 : .85,
      origin: [[0, 0], [0, -.55], [0, .55]][i % 3],              // where the kick frame starts
      dir: i % 2 ? -1 : 1,                                      // which way the hats run down their lanes
      bed: s.peak ? .16 : .05 + .08 * s.level }                 // the chord bed's level: a tint under the cues, never a wash
  });
  const secAt = t => { let lo = 0, hi = secs.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (secs[m].t0 <= t) lo = m; else hi = m - 1 } return lo };
  const barAt = t => { let lo = 0, hi = bars.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (bars[m] <= t) lo = m; else hi = m - 1 } return lo };
  // the latest event index with onset <= t
  const upto = (ev, t) => { let lo = 0, hi = ev.length; while (lo < hi) { const m = (lo + hi) >> 1; if (ev[m][0] <= t) lo = m + 1; else hi = m } return lo - 1 };
  const maxLen = {}; for (const e of els) maxLen[e.id] = Math.max(0, ...e.events.map(v => v[1]));
  const P = [], S = { t: 0, sec: 0, prims: P, only: null };
  const col = (eff, r, o, l = .5) => hsl(r.hue + (HUE[eff] || 0), (SAT[eff] ?? 1) * r.sat, l, o);

  function frame(T, only = null) {
    const t = T + offset; S.t = t; S.only = only; P.length = 0;
    const si = secAt(t), r = rules[si]; S.sec = si; S.rule = r;
    for (const e of els) {
      if (only && e.effect !== only) continue;
      const f = fam(e.effect), life = LIFE[f], ev = e.events;
      let j = upto(ev, t);
      // walk back over every event that can still be lit (a held note's length plus its decay)
      for (; j >= 0 && P.length < MAXP; j--) {
        const v = ev[j], a = t - v[0];
        if (a > maxLen[e.id] + life + .05) break;
        const hold = f === 'kick-frame' || f === 'snare-close' || f === 'hat-lane' || f === 'impact-flash' || f === 'cymbal-edge' ? 0 : v[1];
        // a one-at-a-time figure shows only its newest hit: once that has faded the figure is dark, never an older held note
        if (f !== 'riser-fill' && a > hold + life) { if (MONO[f]) break; continue }
        if (f === 'riser-fill' && a > v[1]) continue;
        // the section the cue STARTED in sets its rule: a hit keeps its look even when its tail crosses a section line
        const rr = rules[secAt(v[0])];
        P.push(prim(e, f, v, a, hold, life, rr, j));
        if (MONO[f]) break;   // retrigger: a new hit replaces the one before, so every hit of the sound looks the same (a roll does not stack)
      }
    }
  }
  function prim(e, f, v, a, hold, life, r, j) {
    const env = a <= hold ? 1 : Math.exp(-(a - hold) / (life * .38));   // full on the onset, the same fall every time
    const k = env * (.45 + .55 * r.level) * (r.peak ? 1.25 : 1);
    const c = [0, 0, 0]; col(e.effect, r, c, f === 'bass-bar' ? .42 : r.peak ? .58 : .5);   // the peak runs hotter: nearer white
    const [lo, hi] = range[e.id], p = v[2] >= 0 ? clamp((v[2] - lo) / (hi - lo), 0, 1) : 0, z = r.size;
    const q = { f, el: e.id, eff: e.effect, i: j, t0: v[0], a, k, c, x: 0, y: 0, w: 0, x2: 0, y2: 0, bb: [-1.2, -1.2, 1.2, 1.2] };
    switch (f) {
      case 'kick-frame': { const g = Math.min(1, a / (per * .9)); q.x = r.origin[0]; q.y = r.origin[1]; q.w = .05 * z; q.rad = .12 + 1.15 * (1 - (1 - g) * (1 - g)); break }
      case 'snare-close': { const g = Math.min(1, a / (per * .75)); q.x = 1 - .85 * (1 - (1 - g) * (1 - g)); q.w = .045 * z; break }
      case 'hat-lane': { const st = ((Math.round((v[0] - bars[barAt(v[0])]) / (per / 4)) % 16) + 16) % 16; q.x = -.9 + st * 1.8 / 15; q.w = .03 * z;
        q.y = r.dir * (-1 + 2.6 * a / LIFE['hat-lane']); q.len = .28 * z; q.bb = [q.x - .06, -1.2, q.x + .06, 1.2]; break }
      case 'cymbal-edge': q.w = .035 * z; break;
      case 'bass-bar': q.y = -.85 + 1.7 * p; q.w = .07 * z; q.bb = [-1.2, q.y - .3, 1.2, q.y + .3]; break;
      case 'chord-bed': q.k = env * r.bed; hsl(r.hue + ((v[2] % 12) / 12) * .1, .9 * r.sat, .5, c); break;
      case 'voice-ribbon': q.x = -.75 + 1.5 * p; q.w = .045 * z; q.bb = [q.x - .25, -1.2, q.x + .25, 1.2]; break;
      case 'riser-fill': { const g = clamp(a / Math.max(.1, v[1]), 0, 1); q.g = g; q.k = (.25 + .75 * g) * (.45 + .55 * r.level); break }
      case 'impact-flash': c[0] = c[1] = c[2] = 1; q.k = Math.exp(-a / .28) * 1.6; q.rad = .25 + a * 2.2; break;
      case 'stars': case 'echo': {
        const line = e.effect.slice(-1); q.y = LANE[line] ?? 0; q.x = -.88 + 1.76 * p; q.w = (f === 'echo' ? .05 : .085) * z;
        if (f === 'echo') { q.k *= .55; hsl(r.hue + (HUE[e.effect] || 0), .55 * r.sat, .62, c) }
        // inside a phrase the star is joined to the note before it, so the phrase draws its own shape (the same shape each return)
        const pv = j > 0 ? e.events[j - 1] : null;
        if (f === 'stars' && pv && v[4] >= 0 && pv[4] === v[4] && pv[6] === v[6] && v[5] === pv[5] + 1) { const pp = pv[2] >= 0 ? clamp((pv[2] - lo) / (hi - lo), 0, 1) : p; q.x2 = -.88 + 1.76 * pp; q.y2 = q.y; q.link = 1 }
        q.bb = [Math.min(q.x, q.link ? q.x2 : q.x) - .2, q.y - .2, Math.max(q.x, q.link ? q.x2 : q.x) + .2, q.y + .2]; break }
    }
    return q;
  }
  // the light one cue puts on the dot at u, v
  function lightOf(q, u, v) {
    switch (q.f) {
      case 'kick-frame': { const d = Math.max(Math.abs(u - q.x) / 1, Math.abs(v - q.y) / 1) - q.rad; return Math.exp(-d * d / (q.w * q.w)) }
      case 'snare-close': { const d = Math.abs(Math.abs(u) - q.x); return Math.exp(-d * d / (q.w * q.w)) }
      case 'hat-lane': { const du = u - q.x, dv = (v - q.y) * (q.y > 0 ? 1 : 1); if (Math.abs(du) > .06) return 0; const along = Math.abs(dv) < q.len ? 1 - Math.abs(dv) / q.len : 0; return Math.exp(-du * du / (q.w * q.w)) * along }
      case 'cymbal-edge': { const d = 1 - Math.max(Math.abs(u), Math.abs(v)); return Math.exp(-Math.max(0, d) / q.w) }
      case 'bass-bar': { const d = v - q.y; return Math.exp(-d * d / (q.w * q.w)) }
      case 'chord-bed': return .25 + .75 * Math.exp(-Math.max(0, .95 - v) / .3);   // the chord glows from the far end, a faint tint elsewhere
      case 'voice-ribbon': { const d = u - q.x - .06 * Math.sin(v * 3.1); return Math.exp(-d * d / (q.w * q.w)) }
      case 'riser-fill': { const d = Math.abs(v) - (1 - q.g); return d > 0 ? .6 + .4 * Math.exp(-d / .05) : Math.exp(d / .04) * .8 }
      case 'impact-flash': { const d = Math.hypot(u, v) / q.rad; return Math.exp(-d * d) }
      case 'stars': case 'echo': { const d2 = (u - q.x) ** 2 + (v - q.y) ** 2; let l = Math.exp(-d2 / (q.w * q.w)) + .25 * Math.exp(-d2 / (q.w * q.w * 6));   // a star and its halo
        if (q.link) { const dx = q.x - q.x2, L2 = dx * dx + 1e-6, s = clamp(((u - q.x2) * dx) / L2, 0, 1), ex = q.x2 + dx * s - u, ey = q.y - v; l += .45 * Math.exp(-(ex * ex + ey * ey) / (q.w * q.w * .18)) * Math.exp(-q.a / .25) }
        return l }
    }
    return 0;
  }
  const acc = [0, 0, 0];
  function add(u, v, o) {
    o[0] = o[1] = o[2] = 0;
    for (let n = 0; n < P.length; n++) { const q = P[n], b = q.bb; if (u < b[0] || u > b[2] || v < b[1] || v > b[3]) continue; const l = lightOf(q, u, v) * q.k; if (l < .003) continue;
      o[0] += q.c[0] * l; o[1] += q.c[1] * l; o[2] += q.c[2] * l }
    return o;
  }
  function pix(u, v, x, z, out) { add(u, v, acc); out.setRGB(Math.min(2, acc[0]), Math.min(2, acc[1]), Math.min(2, acc[2])) }
  const ROLE = { intro: 'Intro', groove: 'Groove', drop: 'Drop', peak: 'Peak', breakdown: 'Breakdown', outro: 'Outro' };
  function status() { const s = secs[S.sec] || secs[0]; return (ROLE[s.role] || '') + ' · ' + Math.round(sheet.bpm) + ' BPM' }
  return { frame, pix, add, status, S, sheet, owners, rules, cue: true };
}

// ---------------------------------------------------------------- finding a song's cue sheet
// The page decodes the picked file; its loudness every second over the first minute is matched against each analysed song,
// then its 10 ms loudness over the first 30 s lines the cues up to the file to within 10 ms.
const dbq = (x, n) => { const o = new Float32Array(x.length); let mx = -1e9; for (let i = 0; i < x.length; i++) { o[i] = 10 * Math.log10(Math.max(1e-12, x[i])); mx = Math.max(mx, o[i]) } return Array.from(o, v => Math.max(0, Math.min(99, Math.round(v - mx + 99)))) };
export function envOf(ab, win, secs) {
  // frame i = samples round(i * win * sr) .. round((i + 1) * win * sr): the same frames the analyser uses at any sample rate
  const sr = ab.sampleRate, k = Math.min(Math.floor(ab.length / (win * sr)), Math.round(secs / win)), c0 = ab.getChannelData(0), c1 = ab.numberOfChannels > 1 ? ab.getChannelData(1) : c0, e = new Float64Array(k);
  for (let i = 0; i < k; i++) { const a = Math.round(i * win * sr), b = Math.round((i + 1) * win * sr); let s = 0; for (let j = a; j < b; j++) { const m = (c0[j] + c1[j]) / 2; s += m * m } e[i] = s / (b - a) } return dbq(e);
}
function corr(a, b, lag = 0) { let n = 0, sa = 0, sb = 0; for (let i = 0; i < a.length; i++) { const j = i + lag; if (j < 0 || j >= b.length) continue; sa += a[i]; sb += b[j]; n++ }
  if (n < 10) return -1; const ma = sa / n, mb = sb / n; let s = 0, xa = 0, xb = 0; for (let i = 0; i < a.length; i++) { const j = i + lag; if (j < 0 || j >= b.length) continue; const p = a[i] - ma, q = b[j] - mb; s += p * q; xa += p * p; xb += q * q }
  return s / Math.sqrt(xa * xb + 1e-9) }
export async function findSheet(ab, base = './mus/cues/', get = u => fetch(u).then(r => r.ok ? r.json() : null)) {
  const idx = await get(base + 'index.json').catch(() => null); if (!idx) return null;
  const e1 = envOf(ab, 1, 60), dur = ab.length / ab.sampleRate; let best = null, bc = .9;
  for (const x of idx) { if (Math.abs(x.dur - dur) > 2) continue; const c = corr(e1, x.env1); if (c > bc) { bc = c; best = x } }
  if (!best) return null;
  const sheet = await get(base + best.id + '.json').catch(() => null); if (!sheet) return null;
  const e100 = envOf(ab, .01, 30); let off = 0, oc = -2; for (let l = -25; l <= 25; l++) { const c = corr(e100, sheet.fp.env100, l); if (c > oc) { oc = c; off = l } }
  return { sheet, offset: off * .01, match: +bc.toFixed(3) };
}

// ---------------------------------------------------------------- a song with no cue sheet yet
// A file nobody has run through the analyser (the phone cannot separate stems): its in-browser analysis (show.js) is written
// into the same cue sheet shape, so playback still only runs cues, one effect per element. Its elements come from frequency
// bands of the whole mix, so they are not as clean as the stem analysis; analyse the song offline for the full show.
export function sheetFromSong(song) {
  const ev = (L, f) => L.map(f).filter(Boolean);
  const E = [];
  const add = (id, effect, events) => { if (events.length >= 6) E.push({ id, effect, delay: 0, events: events.map(x => x.concat([-1, 0, 0])), phrases: [] }) };
  add('kick', 'kick-frame', ev(song.kicks, h => [+h[0].toFixed(3), .1, -1, Math.min(1, h[1])]));
  add('snare', 'snare-close', ev(song.snares, h => [+h[0].toFixed(3), .1, -1, Math.min(1, h[1])]));
  add('hat', 'hat-lane', ev(song.hats, h => [+h[0].toFixed(3), .05, -1, Math.min(1, h[1])]));
  add('bass', 'bass-bar', ev(song.bassNotes || [], b => [+b[0].toFixed(3), +b[2].toFixed(3), Math.round(b[1]), Math.min(1, b[3])]));
  add('synth-A', 'stars-a', ev(song.notes, n => [+n[0].toFixed(3), .15, 60 + n[2], Math.min(1, n[1])]));
  const eMax = Math.max(...song.sections.map(s => s.e)), eMin = Math.min(...song.sections.map(s => s.e));
  const sections = song.sections.map(s => { const x = (s.e - eMin) / (eMax - eMin + 1e-9); return { t0: s.t0, t1: s.t1, role: s.role, level: s.e >= eMax - .03 ? 1 : +(.22 + .63 * x ** 1.3).toFixed(3), peak: s.e >= eMax - .03, intensity: s.e } });
  return { v: 1, id: 'live', title: '', dur: song.dur, bpm: song.bpm, per: song.per, bars: Array.from(song.bars), sections, elements: E, fp: null, approx: true };
}

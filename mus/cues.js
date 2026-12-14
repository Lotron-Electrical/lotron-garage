// The cue player: a light show, not a visualiser (Lloyd 2026-12-14 09:00 "This is a light show not a visualizer").
// The song was analysed ahead of play into its separate sounds (tools/analyser/analyse.py: demucs stems, then kick, snare,
// hats, cymbals, bass notes, pads, each synth line, its echoes, vocals, risers, impacts), and a cue sheet was written from
// that. Here nothing listens: frame(t) only looks up which cues are sounding at song time t and draws them.
//
// The rules this file keeps (Lloyd 08:59, 09:00, 12:01):
//   - every effect is owned by exactly ONE element; nothing else can fire it ("We can't have multiple sounds triggering the
//     same behaviour in the same effect")
//   - no mixed signal, band energy or live level drives anything: only the cue sheet's events
//   - a designer decides what is drawn (mus/compose.js, written into the cue sheet ahead of play): each scene has ONE lead
//     figure, at most one support, rare accents; every other sound stays dark for that scene ("This is a mess": at the rejected
//     3:33 peak five to seven figures were lit together over half the ceiling and none of them led)
//   - inside a scene every hit of a drum (kick, snare, cymbal, impact) and every bass note gets the SAME reaction: same place,
//     same size, same brightness, the same glitter (its sparkle runs on the hit's own age, never on the clock); it changes only
//     when the scene changes. A hat's glint sits at its sixteenth's step on a clock round the origin. Melodies and the voice
//     move on, one way, on the scene's beat clock (below)
//   - the peak is the biggest moment: full level, room-wide figures, white-hot on the hit
//   - motion follows the beat grid (Lloyd 14:27 "the patterns are not moving in time with the music they seem to be glitching
//     back and forth", 14:29 "We don't like jittering"): no figure is placed by its note's pitch. A melody walks one way round its
//     wheel on the song's clock (one turn every 8 bars), a voice sweeps one way across the room for a phrase of 4 bars and back the
//     next, a bass swell holds its line; rings and bursts are shells that travel outward and keep travelling while the next is
//     born at the same place, so nothing snaps back. The biggest hits (an impact, the lead of a drop or the peak) land dead
//     centre; a support, and the lead of a calmer scene, sit at the scene's side. A melody lead circles its wheel (wheel a
//     circles the centre) and a voice sweeps the room: they are lines, not hits (14:30 "the explosions were happening off to the side but this was a big effect
//     and should have been centered")
//   - the figures speak the arrival firework's language (index.html arrMix): rings and shells that travel, glitter, a white-hot
//     burst cooling into colour, black around them. No static rectangles ("extremely uninspired and looks like shit")
//
// Cost: frame() makes at most MAXP primitives (one per sounding cue of a drawn element), found by binary search per element;
// pix() tests each against its bounding box. No timers, no audio nodes, no memory between frames: frame(t) is a pure function of t.
import { compose, sceneOf } from './compose.js';

const MAXP = 60;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const hsl = (h, s, l, o) => { h = ((h % 1) + 1) % 1; const a = s * Math.min(l, 1 - l), f = n => { const k = (n + h * 12) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)) };
  o[0] = f(0); o[1] = f(8); o[2] = f(4); return o };
// a fixed random number per dot, and its glitter at a given age of the hit (so every hit sparkles the same way)
const hash = (u, v) => { const s = Math.sin(u * 127.1 + v * 311.7) * 43758.5453; return s - Math.floor(s) };
const glit = (sp, a) => { const tw = .5 + .5 * Math.sin(a * (9 + sp * 14) + sp * 40); return tw > .55 ? (tw - .55) * 4.4 : 0 };

// how long each figure stays lit after its onset (a held note adds its own length)
const LIFE = { 'kick-frame': .85, 'snare-close': .5, 'hat-lane': .3, 'cymbal-edge': .9, 'bass-bar': .35, 'chord-bed': .8, 'voice-ribbon': .3,
  'riser-fill': 0, 'impact-flash': 2.6, stars: 1.1, echo: .6 };   // a note stays about a second: a phrase shows its whole shape
const fam = eff => eff.startsWith('stars-') ? 'stars' : eff.startsWith('echo-') ? 'echo' : eff;
// each synth line draws on its own wheel: a note sits where the scene's beat clock is at its onset (one turn every TURN_BEATS),
// joined to the note before it, so a phrase draws its own arc one way round (Lloyd 08:59 "it will never just be 4 notes"; 14:27
// pitch placement flicked an arpeggio across the room on every sixteenth)
const WHEEL = { a: [0, 0, 1], b: [0, -.45, .55], c: [0, .45, .55], d: [-.45, 0, .5] };
// one figure at a time: a new hit replaces the last, so a roll or a fast run does not stack into a bigger, brighter figure
const MONO = { 'chord-bed': 1, 'impact-flash': 1, 'bass-bar': 1, 'voice-ribbon': 1, 'hat-lane': 1 };
// shells: a newer hit is born at the same place while the older one keeps travelling outward and dims in about a twentieth of a
// second, so a roll never stacks into a bigger, brighter figure (two shells at most: the newest and the one it outran) and a
// ring never snaps back to the middle
const SHELL = { 'kick-frame': 1, 'snare-close': 1, 'cymbal-edge': 1 }, SHELL_FADE = .05;
// the song's clock: a melody turns once round its wheel every 8 bars, a voice crosses the room in 4 bars
const TURN_BEATS = 32, SWEEP_BEATS = 16;
const NOHOLD = { 'kick-frame': 1, 'snare-close': 1, 'hat-lane': 1, 'impact-flash': 1, 'cymbal-edge': 1 };
const WHITEISH = { 'hat-lane': .35, 'cymbal-edge': .3 };
const GAIN = { lead: 1, support: .4, accent: 1 };

export function makeCueShow(sheet, { offset = 0 } = {}) {
  const per = sheet.per, bars = sheet.bars, secs = sheet.sections, els = sheet.elements;
  const owners = {}; for (const e of els) { if (owners[e.effect]) throw new Error('effect ' + e.effect + ' has two owners'); owners[e.effect] = e.id }
  // the designer's scenes: written by the analyser; a sheet built in the browser is composed here by the same rules
  const scenes = sheet.scenes && sheet.scenes.length ? sheet.scenes : compose(sheet);
  // where each scene's clock starts: a fill and the rest of its scene after it keep their scene's clock, so a melody walks on
  const clock0 = {}; for (const sc of scenes) if (!(sc.n in clock0) || sc.t0 < clock0[sc.n]) clock0[sc.n] = sc.t0;
  const roleOf = scenes.map(sc => { const r = {}; for (const id of sc.draw) r[id] = id === sc.lead ? 'lead' : id === sc.support ? 'support' : /-echo$/.test(id) ? (id.slice(0, -5) === sc.lead ? 'lead' : 'support') : 'accent'; return r });
  const at = (L, t) => { let lo = 0, hi = L.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (L[m].t0 <= t) lo = m; else hi = m - 1 } return lo };
  const barAt = t => { let lo = 0, hi = bars.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (bars[m] <= t) lo = m; else hi = m - 1 } return lo };
  const upto = (ev, t) => { let lo = 0, hi = ev.length; while (lo < hi) { const m = (lo + hi) >> 1; if (ev[m][0] <= t) lo = m + 1; else hi = m } return lo - 1 };
  const maxLen = {}; for (const e of els) maxLen[e.id] = Math.max(0, ...e.events.map(v => v[1]));
  const P = [], S = { t: 0, sec: 0, scene: 0, prims: P, only: null };

  function frame(T, only = null) {
    const t = T + offset; S.t = t; S.only = only; P.length = 0; S.sec = at(secs, t); S.scene = sceneOf(scenes, t);
    for (const e of els) {
      if (only && e.effect !== only) continue;
      const f = fam(e.effect), life = LIFE[f], ev = e.events;
      let newest = null, shells = 0;   // the newest shell drawn of this element, and how many: the newest and the one it outran
      for (let j = upto(ev, t); j >= 0 && P.length < MAXP; j--) {
        const v = ev[j], a = t - v[0];
        if (a > maxLen[e.id] + life + .05) break;
        const hold = NOHOLD[f] ? 0 : v[1];
        // a one-at-a-time figure shows only its newest hit: once that has faded the figure is dark, never an older held note
        if (f !== 'riser-fill' && a > hold + life) { if (MONO[f]) break; continue }
        if (f === 'riser-fill' && a > v[1]) continue;
        // the scene the cue STARTED in (an onset up to 30 ms early belongs to the next) decides whether it is drawn and how.
        // Measuring one effect alone (only) draws it in its own role, or as a support where the scene keeps it dark
        const si = sceneOf(scenes, v[0]), role = roleOf[si][e.id] || (only ? 'support' : null);
        // a scene change is a 'go' on the desk: a cue whose sound the new scene keeps dark clears in a tenth of a second, never
        // under the next look. A sound the new scene still draws (a lead held into a fill's end, the lead under a build) and a
        // one-off accent (a riser, an impact) play on to their end, in the look they started with
        const go = si < S.scene && !only && !roleOf[S.scene][e.id] ? Math.exp(-Math.max(0, t - scenes[S.scene].t0) / .1) : 1;   // never above 1 in the 30 ms before the line
        if (role && go > .03) { const q = prim(e, f, v, a, hold, life, scenes[si], role, j); q.k *= go;
          if (SHELL[f]) { if (newest === null) newest = v[0]; else q.k *= Math.exp(-(t - newest) / SHELL_FADE) }
          P.push(q); if (SHELL[f] && ++shells >= 2) break }
        if (MONO[f]) break;
      }
    }
  }
  function prim(e, f, v, a, hold, life, sc, role, j) {
    const env = a <= hold ? 1 : Math.exp(-(a - hold) / (life * .4));   // full on the onset, the same fall every time
    const lead = role === 'lead' || role === 'accent', z = (sc.peak ? 1 : sc.hot ? .85 : sc.calm ? .6 : .72) * (lead ? 1 : .7);
    // the peak is the biggest moment: it alone runs both layers near full; everything else sits well below it
    const k = env * (sc.peak ? 1.3 : .3 + .4 * sc.level) * (role === 'support' && sc.peak ? .55 : GAIN[role]) * (f === 'echo' ? .5 : 1);
    const hue = lead ? sc.pal[0] : sc.pal[1], c = [0, 0, 0];
    // white-hot on the hit, cooling into its colour (the firework's burst); the peak burns hotter
    const hotL = .5 + (sc.peak ? .42 : .28) * Math.max(0, 1 - a * 3.5);
    hsl(hue, WHITEISH[f] ?? 1, f === 'bass-bar' || f === 'chord-bed' ? .45 : hotL, c);
    // where it sits: the big hits (the lead of a drop or the peak) dead centre, a support or a calm scene's lead at the scene's side
    const big = (sc.peak || sc.hot) && role !== 'support', [ox, oy] = big ? [0, 0] : sc.look.origin, turn = sc.look.turn;
    // the beat clock of this cue: beats since its scene began (a melody walks one way on it, a voice sweeps on it)
    const beats = (v[0] - (clock0[sc.n] ?? sc.t0)) / per;
    const q = { f, el: e.id, eff: e.effect, role, i: j, t0: v[0], a, k, c, x: ox, y: oy, z, bb: [-1.3, -1.3, 1.3, 1.3] };
    switch (f) {
      case 'kick-frame': { q.pk = sc.peak && lead; q.R = .06 + z * (sc.peak ? 1.75 : 1.2) * (1 - Math.exp(-a * 3.4)); q.w = .045 * z + .04 * a; break }   // a shock ring from the scene's origin
      case 'snare-close': { q.R = .1 + z * 1.1 * (1 - Math.exp(-a * 4.5)); q.rot = turn > 0 ? 0 : .3927; break }               // a starburst of rays flying out
      case 'hat-lane': { const st = ((Math.round((v[0] - bars[barAt(v[0])]) / (per / 4)) % 16) + 16) % 16, ang = turn * st / 16 * 6.2832;   // a glint on a clock round the origin
        q.x = ox + .62 * z * Math.cos(ang); q.y = oy + .62 * z * Math.sin(ang); q.w = .06; q.bb = [q.x - .35, q.y - .35, q.x + .35, q.y + .35]; break }
      case 'cymbal-edge': { q.R = .2 + 1.5 * z * (1 - Math.exp(-a * 2.5)); break }                                                // a shimmer of sparks spreading out
      case 'bass-bar': q.y = oy; q.w = .13 * z; q.bb = [-1.3, q.y - .7, 1.3, q.y + .7]; break;                                  // a soft swell holding its line
      case 'chord-bed': q.ph = turn * beats / SWEEP_BEATS * 3; q.w = .24 * z; break;                                            // an aurora curtain drifting one way
      case 'voice-ribbon': { const ph = beats / SWEEP_BEATS, k = ph - Math.floor(ph), sw = Math.floor(ph) % 2 ? 1 - k : k;   // across in one phrase, back in the next
        q.x = -.75 + 1.5 * (turn > 0 ? sw : 1 - sw); q.w = .04 + .02 * z; q.bb = [q.x - .3, -1.3, q.x + .3, 1.3]; break }
      case 'riser-fill': { q.g = clamp(a / Math.max(.1, v[1]), 0, 1); q.k = (.3 + .7 * q.g) * (.5 + .5 * sc.level); break }   // a ring closing in from the walls
      case 'impact-flash': q.x = q.y = 0; q.k = Math.max(0, 1 - a / life) ** 1.6 * 1.8; q.R = 1.9 * (1 - Math.exp(-a * 1.1)); q.w = .16; q.h = hue; break;   // the firework shell, dead centre
      case 'stars': case 'echo': {
        // a note sits where the song's clock is at its onset, on its line's wheel: a phrase walks one way round it, never jumping
        // across the room from note to note (an arpeggio placed by pitch flicked left, right, left on every sixteenth: 'glitching')
        const line = e.effect.slice(-1), [cx, cy, R] = WHEEL[line] || WHEEL.a;
        const c0 = clock0[sc.n] ?? sc.t0, at = t0 => { const an = turn * ((t0 - c0) / per / TURN_BEATS) * 6.2832 - 1.5708, r = R * .75; return [cx + r * Math.cos(an), cy + r * Math.sin(an)] };
        [q.x, q.y] = at(v[0]); q.w = (f === 'echo' ? .06 : .1) * (.6 + .5 * z) * (sc.peak && lead ? 1.4 : 1);
        // inside a phrase the note is joined to the one before it, so the phrase draws its own path (the same path each return)
        const pv = j > 0 ? e.events[j - 1] : null;
        if (f === 'stars' && pv && v[4] >= 0 && pv[4] === v[4] && pv[6] === v[6] && v[5] === pv[5] + 1 && pv[0] >= c0 - .03) { [q.x2, q.y2] = at(pv[0]); q.link = 1 }
        const m = 4 * q.w + .1; q.bb = [Math.min(q.x, q.link ? q.x2 : q.x) - m, Math.min(q.y, q.link ? q.y2 : q.y) - m, Math.max(q.x, q.link ? q.x2 : q.x) + m, Math.max(q.y, q.link ? q.y2 : q.y) + m]; break }
    }
    return q;
  }
  // the light one cue puts on the dot at u, v (and, for the shell, its colour)
  function lightOf(q, u, v, sp) {
    const a = q.a;
    switch (q.f) {
      case 'kick-frame': { const d = Math.hypot(u - q.x, v - q.y), r = (d - q.R) / q.w;
        // the edge, the white-hot core on the hit, and at the peak the firework's glitter left behind inside the ring
        return Math.exp(-r * r) * (.5 + 1.1 * glit(sp, a)) + 1.4 * Math.exp(-d * d / .03) * Math.exp(-a / .07) + (q.pk && d < q.R && sp > .8 ? Math.exp(-(q.R - d) * 3) * glit(sp, a) * .8 : 0) }
      case 'snare-close': { const du = u - q.x, dv = v - q.y, d = Math.hypot(du, dv), ray = Math.cos(4 * (Math.atan2(dv, du) + q.rot)) ** 2, rr = (d - q.R) / .22;
        return ray ** 16 * Math.exp(-rr * rr) * (.6 + 1.2 * glit(sp, a)) * (d > .05 ? 1 : 0) }
      case 'hat-lane': { const du = u - q.x, dv = v - q.y, d2 = du * du + dv * dv, w2 = q.w * q.w; return Math.exp(-d2 / w2) + .35 * (Math.exp(-(du * du) / (w2 * .06) - dv * dv / (w2 * 4)) + Math.exp(-(dv * dv) / (w2 * .06) - du * du / (w2 * 4))) }
      case 'cymbal-edge': { if (sp < .82) return 0; const d = Math.hypot(u - q.x, v - q.y); return d < q.R ? (.4 + 1.4 * glit(sp, a)) * Math.exp(-(q.R - d) * 1.5) : 0 }
      case 'bass-bar': { const d = (v - q.y) / q.w; return Math.exp(-d * d) * (.8 + .2 * Math.cos(u * 2.2)) }
      case 'chord-bed': { const x0 = .55 * Math.sin(v * 1.7 + q.ph), d = (u - x0) / q.w; return Math.exp(-d * d) * (.65 + .35 * Math.sin(v * 5 + a * 2)) }
      case 'voice-ribbon': { const d = (u - q.x - .12 * Math.sin(v * 3.1 + a * 3)) / q.w; return Math.exp(-d * d) * (.7 + .8 * glit(sp, a)) }
      case 'riser-fill': { const d = Math.hypot(u, v), r = (d - 1.6 * (1 - q.g)) / .1; return Math.exp(-r * r) * (.5 + glit(sp, q.g * 4)) }
      case 'impact-flash': { const d = Math.hypot(u - q.x, v - q.y), r = (d - q.R) / q.w, gl = glit(sp, a);
        hsl(q.h + d * .12 + Math.atan2(v - q.y, u - q.x) / 6.2832, 1, .5 + .4 * Math.max(0, 1 - a * 1.6), q.c);
        return Math.exp(-r * r) * (.45 + gl * 1.6) + (d < q.R ? Math.exp(-(q.R - d) * 2) * gl * .9 : 0) }
      case 'stars': case 'echo': { const d2 = (u - q.x) ** 2 + (v - q.y) ** 2, w2 = q.w * q.w;
        if (q.f === 'echo') { const r = (Math.sqrt(d2) - (q.w + a * .3)) / .03; return Math.exp(-r * r) * .8 }   // the echo: a hollow ring where the note was
        let l = 1.4 * Math.exp(-d2 / (w2 * .35)) + .4 * Math.exp(-d2 / (w2 * 1.3)) * (.2 + 1.2 * glit(sp, a));   // a crisp head and a tight glittering halo
        // the line drawn from the note before: brightest at this note, glittering, fading with the note
        if (q.link) { const dx = q.x - q.x2, dy = q.y - q.y2, L2 = dx * dx + dy * dy + 1e-6, s = clamp(((u - q.x2) * dx + (v - q.y2) * dy) / L2, 0, 1), ex = q.x2 + dx * s - u, ey = q.y2 + dy * s - v;
          l += (.35 + .65 * s) * Math.exp(-(ex * ex + ey * ey) / (w2 * .14)) * (.7 + .6 * glit(sp, a)) }
        return l }
    }
    return 0;
  }
  function add(u, v, o) {
    o[0] = o[1] = o[2] = 0; const sp = hash(u, v);
    for (let n = 0; n < P.length; n++) { const q = P[n], b = q.bb; if (u < b[0] || u > b[2] || v < b[1] || v > b[3]) continue; const l = lightOf(q, u, v, sp) * q.k; if (l < .003) continue;
      o[0] += q.c[0] * l; o[1] += q.c[1] * l; o[2] += q.c[2] * l }
    return o;
  }
  const acc = [0, 0, 0];
  function pix(u, v, x, z, out) { add(u, v, acc); out.setRGB(Math.min(2, acc[0]), Math.min(2, acc[1]), Math.min(2, acc[2])) }
  const ROLE = { intro: 'Intro', groove: 'Groove', drop: 'Drop', peak: 'Peak', breakdown: 'Breakdown', outro: 'Outro' };
  function status() { const s = secs[S.sec] || secs[0]; return (ROLE[s.role] || '') + ' · ' + Math.round(sheet.bpm) + ' BPM' }
  return { frame, pix, add, status, S, sheet, owners, scenes, cue: true };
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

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
//   - inside a scene every DRAWN hit of a drum (kick, snare, cymbal, impact) and every bass note gets the SAME reaction (paced()
//     draws at most one a beat at a peak, fewer elsewhere): same place,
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
import { compose, sceneOf, climaxOf, EARLY } from './compose.js';

const MAXP = 60;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const hsl = (h, s, l, o) => { h = ((h % 1) + 1) % 1; const a = s * Math.min(l, 1 - l), f = n => { const k = (n + h * 12) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)) };
  o[0] = f(0); o[1] = f(8); o[2] = f(4); return o };
// a fixed random number per dot, and its glitter at a given age of the hit (so every hit sparkles the same way)
const hash = (u, v) => { const s = Math.sin(u * 127.1 + v * 311.7) * 43758.5453; return s - Math.floor(s) };
const glit = (sp, a) => { const tw = .5 + .5 * Math.sin(a * (9 + sp * 14) + sp * 40); return tw > .55 ? (tw - .55) * 4.4 : 0 };

// how long each figure stays lit after its onset. A drum hit is a shell that travels for its LIFE. A held sound (a note, the bass,
// a chord, the voice) is full on for exactly its length and lets go when the sound stops: a release of RELEASE s, gone in about
// 0.4 s (Lloyd 16:28 "it knows when a sound starts but what about when it sound ends"; a note used to glow on for a second)
const LIFE = { 'kick-frame': .85, 'snare-close': .5, 'hat-lane': .3, 'cymbal-edge': .9, 'riser-fill': 0, 'impact-flash': 2.6 };
const RELEASE = .16, HELD_LIFE = 4 * RELEASE;   // a held sound lets go over ~0.16 s (0.1 left a dark frame between a note's end and the next figure's attack)
// no slamming (Lloyd 2026-12-15 02:16: "Smoother is better than slamming and snapping. No snapping"): a hit comes up through a
// fast eased attack of ATTACK s (it still lands on the beat: half way up at 45 ms), and a scene change hands over through an eased fade of
// GO_S s, never a one-frame cut
const ATTACK = .09, GO_S = .3;   // 90 ms: half way up at 45 ms, inside what the eye takes as on the beat; 40 ms was 1-2 frames, a snap on screen (sceptic list 2)
const ease = x => { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x) };
const fam = eff => eff.startsWith('stars-') ? 'stars' : eff.startsWith('echo-') ? 'echo' : eff;
// each synth line draws on its own wheel: a note sits where the scene's beat clock is at its onset (one turn every TURN_BEATS),
// joined to the note before it, so a phrase draws its own arc one way round (Lloyd 08:59 "it will never just be 4 notes"; 14:27
// pitch placement flicked an arpeggio across the room on every sixteenth)
const WHEEL = { a: [0, 0, 1], b: [0, -.45, .55], c: [0, .45, .55], d: [-.45, 0, .5] };
// one figure at a time: a new hit replaces the last, so a roll or a fast run does not stack into a bigger, brighter figure
const MONO = { 'chord-bed': 1, 'impact-flash': 1, 'bass-bar': 1, 'voice-ribbon': 1, 'hat-lane': 1 };
// the sung line and the pad are legato (a short gap to the next note is held across); a bass note keeps its own length: every bass
// note gets the same reaction
const LEGATO = { 'chord-bed': 1, 'voice-ribbon': 1 };
// shells: a newer hit is born at the same place while the older one keeps travelling outward and dims in about a twentieth of a
// second, so a roll never stacks into a bigger, brighter figure (two shells at most: the newest and the one it outran) and a
// ring never snaps back to the middle
const SHELL = { 'kick-frame': 1, 'snare-close': 1, 'cymbal-edge': 1 }, SHELL_FADE = .05;
// the song's clock: a melody turns once round its wheel every 8 bars, a voice crosses the room in 4 bars
const TURN_BEATS = 32, SWEEP_BEATS = 16;
const NOHOLD = { 'kick-frame': 1, 'snare-close': 1, 'hat-lane': 1, 'impact-flash': 1, 'cymbal-edge': 1 };
const WHITEISH = { 'hat-lane': .35, 'cymbal-edge': .3 };
// a support in a drop or a peak (gainOf) answers at 0.5: at 0.4 it read near black when the lead rested (sceptic list 8)
const GAIN = { lead: 1, support: .4, accent: 1 }, LOUD_SUPPORT = .5;
// the pace: how often a figure may start again (Lloyd 16:40 "just a flashing rapidly ... they shouldn't be too over the top in
// terms of the speed and frequency that they reset ... allow some time for effects to play out but as long as it's in time").
// A drum figure starts on at most one hit per PACE beats of its scene: every beat at the peak (the kick every half beat: its
// syncopated kicks are the drop's groove, and at one a beat t5's peak went darker than its groove), every second beat in a hot
// scene or a groove, once a bar when it is calm. Only the song's one short climax runs the peak pace; the rest of a peak runs the
// kick once a beat and the rest at the hot pace (Lloyd 2026-12-15 02:16 'Need to consider the energy'; 14:27 'Maybe they are
// reacting to too much'). Hits on a beat line win, so what is kept is the pulse the ear counts; a fill's 16ths
// and a picker's double hits wait for the figure to play out. A held sound (bass, chord, voice) keeps the same pace, and a
// note that comes sooner carries the figure on, held to that note's end: a sung line is one figure that lets go when it stops.
// the light inside a loud scene's kick disc and inside the climax's (sceptic list 8, 15 Dec: "Every song is now a near-black ceiling")
const DISC_FILL = .45, CLIMAX_FILL = .4, DISC_LIFE = 1.4, CLIMAX_ATT = 1.5, REST_GAP = .7, REST_MAX = 1.15, REST_FADE = .15, REST_GLOW = .55;
const PACE = { peak: 1, kickPeak: 1, hot: 2, calm: 4 }, RESET = { 'kick-frame': 1, 'snare-close': 1, 'cymbal-edge': 1, 'hat-lane': 1 },
  HELD = { 'bass-bar': 1, 'chord-bed': 1, 'voice-ribbon': 1 };
export function paced(sheet, scenes) {
  const per = sheet.per, B = sheet.bars, beatOff = t => { let lo = 0, hi = B.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (B[m] <= t) lo = m; else hi = m - 1 }
    const q = (t - B[lo]) / per; return Math.abs(q - Math.round(q)) * per };
  return sheet.elements.map(e => {
    if (!RESET[e.effect] && !HELD[e.effect]) return e;
    const ev = e.events.map(v => v.slice()), keep = new Array(ev.length).fill(false), gapOf = v => {
      const sc = scenes[sceneOf(scenes, v[0])]; return (sc.peak && sc.climax !== false ? (e.effect === 'kick-frame' ? PACE.kickPeak : PACE.peak) : sc.peak ? (e.effect === 'kick-frame' ? PACE.peak : PACE.hot) : sc.calm ? PACE.calm : PACE.hot) * per - .03 };
    // pass 1: hits on a beat line, in time order; pass 2: the rest, each only where it does not crowd a kept hit
    const near = (i, g) => { for (let j = i - 1; j >= 0 && ev[i][0] - ev[j][0] < g; j--) if (keep[j]) return true;
      for (let j = i + 1; j < ev.length && ev[j][0] - ev[i][0] < gapOf(ev[j]); j++) if (keep[j]) return true; return false };
    // a phrase (tools/analyser/motifs.py: a motif's notes are the same in every play) is paced as one shape: which of its notes
    // stay is decided once, on its first play, at the widest gap any of its plays needs, so every return draws the same notes and
    // a phrase always keeps its first note (no lone tail left over) (Lloyd 2026-12-15 00:00 "Mrs random you need to find the patterns"); everything else is paced around it
    const lock = new Array(ev.length).fill(false);
    if (e.motifs) { const plays = new Map(), gap = new Map();
      for (const v of ev) if (v[4] >= 0) { if (!plays.has(v[4])) plays.set(v[4], new Set()); plays.get(v[4]).add(v[6]); gap.set(v[4], Math.max(gap.get(v[4]) || 0, gapOf(v))) }
      const kept = new Map();
      for (const [id, ps] of plays) { const first = ev.filter(v => v[4] === id && v[6] === Math.min(...ps)).sort((a, b) => a[0] - b[0]), k = new Set(); let last = -1e9;
        for (const v of first) if (v[0] - last >= gap.get(id)) { k.add(v[5]); last = v[0] } kept.set(id, k) }
      for (let i = 0; i < ev.length; i++) if (kept.has(ev[i][4])) { keep[i] = kept.get(ev[i][4]).has(ev[i][5]); lock[i] = true } }
    for (const pass of [0, 1]) for (let i = 0; i < ev.length; i++) if (!keep[i] && !lock[i] && (pass || beatOff(ev[i][0]) < .04) && !near(i, gapOf(ev[i]))) keep[i] = true;
    const out = []; for (let i = 0; i < ev.length; i++) { if (keep[i]) { out.push(ev[i]); continue }
      // a dropped note in a held part joins the kept note it follows on from, never across a rest (review 15 Dec: a bass bar
      // stayed lit through the silence before an anticipation note)
      const L = out[out.length - 1]; if (HELD[e.effect] && L && ev[i][0] - (L[0] + L[1]) <= per / 4 + .02) L[1] = +Math.max(L[1], ev[i][0] + ev[i][1] - L[0]).toFixed(4) }
    return { ...e, events: out };
  });
}

export function makeCueShow(sheet, { offset = 0 } = {}) {
  const per = sheet.per, bars = sheet.bars, secs = sheet.sections;
  const owners = {}; for (const e of sheet.elements) { if (owners[e.effect]) throw new Error('effect ' + e.effect + ' has two owners'); owners[e.effect] = e.id }
  // the designer's scenes: written by the analyser; a sheet built in the browser is composed here by the same rules
  const scenes = sheet.scenes && sheet.scenes.length ? sheet.scenes : compose(sheet), els = paced(sheet, scenes), RAW = Object.fromEntries(sheet.elements.map(e => [e.id, e.events.map(v => v[0])]));   // RAW: every onset the song has, before the pace thins them
  // where each scene's clock starts: a fill and the rest of its scene after it keep their scene's clock, so a melody walks on
  const clock0 = {}; for (const sc of scenes) if (!(sc.n in clock0) || sc.t0 < clock0[sc.n]) clock0[sc.n] = sc.t0;
  const roleOf = scenes.map(sc => { const r = {}; for (const id of sc.draw) r[id] = id === sc.lead ? 'lead' : id === sc.support ? 'support' : /-echo$/.test(id) ? (id.slice(0, -5) === sc.lead ? 'lead' : 'support') : 'accent'; return r });
  const at = (L, t) => { let lo = 0, hi = L.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (L[m].t0 <= t) lo = m; else hi = m - 1 } return lo };
  const barAt = t => { let lo = 0, hi = bars.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (bars[m] <= t) lo = m; else hi = m - 1 } return lo };
  const upto = (ev, t) => { let lo = 0, hi = ev.length; while (lo < hi) { const m = (lo + hi) >> 1; if (ev[m][0] <= t) lo = m + 1; else hi = m } return lo - 1 };
  const maxLen = {}; for (const e of els) maxLen[e.id] = Math.max(0, ...e.events.map(v => v[1]));
  const P = [], S = { t: 0, sec: 0, scene: 0, prims: P, only: null };
  // the song's one short climax (mus/compose.js climaxOf): full level and the room-wide burn only there
  const clim = sheet.climax || climaxOf(sheet), inClimax = t => !!clim && t >= clim[0] - EARLY && t < clim[1];
  const IMP = (els.find(e => e.effect === 'impact-flash') || {}).events || null;

  function frame(T, only = null) {
    const t = T + offset; S.t = t; S.only = only; P.length = 0; S.sec = at(secs, t); S.scene = sceneOf(scenes, t);
    // a burst takes the support's place while it plays: the support, an accent and a figure the last scene is letting go
    // eases out under it (50 ms: the burst rising over it hides the drop) and the support back after, so the
    // room never holds more than three figures (tests/compose.test.mjs) and the burst reads on its own
    let duck = 1; if (IMP && !only) { const j = upto(IMP, t); if (j >= 0) { const a = t - IMP[j][0], L = LIFE['impact-flash'] * .45;
      if (a < L) duck = 1 - Math.min(ease(a / .05), 1 - ease((a - .6 * L) / (.4 * L))) } }
    S.duck = duck;
    for (const e of els) {
      if (only && e.effect !== only) continue;
      // (a kick is looked for up to DISC_LIFE of its life back: the climax disc lives that much longer, below)
      const f = fam(e.effect), life = (LIFE[f] ?? HELD_LIFE) * (f === 'kick-frame' ? DISC_LIFE : 1), ev = e.events;
      let newest = null, nAtt = ATTACK, shells = 0, passed = false;   // the newest shell drawn of this element, and how many: the newest and the one it outran
      for (let j = upto(ev, t); j >= 0 && P.length < MAXP; j--) {
        const v = ev[j], a = t - v[0];
        if (a > maxLen[e.id] + life + .05) break;
        // a one-at-a-time line is legato: a gap under 0.35 s to its next note is held across, so the figure does not dip between
        // notes and the light's centre does not swing to another figure and back (sceptic list 5: 32 swings in a 12 s peak)
        const nx = ev[j + 1], hold = NOHOLD[f] ? 0 : LEGATO[f] && nx && nx[0] - (v[0] + v[1]) < .35 ? Math.max(v[1], nx[0] - v[0]) : v[1];
        // a one-at-a-time figure shows only its newest hit: once that has faded the figure is dark, never an older held note
        if (f !== 'riser-fill' && a > hold + life) { if (MONO[f]) break; continue }
        if (f === 'riser-fill' && a > v[1]) continue;
        // the scene the cue STARTED in (an onset up to 30 ms early belongs to the next) decides whether it is drawn and how.
        // Measuring one effect alone (only) draws it in its own role, or as a support where the scene keeps it dark
        let si = sceneOf(scenes, v[0]), role = roleOf[si][e.id] || (only ? 'support' : null), inAt = 1;
        // a held note that comes in ahead of the line (an anticipation) and sounds on into a scene that draws it is taken up at the
        // line, eased in over the attack: Dream Dog's drop at 0:51 opens on a 2.9 s sub-bass note struck 0.1 s before the bar, and the
        // build scene it began in does not draw the bass, so the biggest change in the song stayed black for 3.3 s
        // It is taken up by the first scene after its onset that draws it and starts while it still sounds, keeps that scene's role and
        // look to its end, and lets go over its normal release (review 15 Dec: cut at hold, the 0:51 bass snapped off in one frame)
        if (!role && !only && !NOHOLD[f] && f !== 'riser-fill' && si < S.scene && a < hold + life) {
          let k = si + 1; while (k <= S.scene && !(roleOf[k][e.id] && scenes[k].t0 < v[0] + hold)) k++;
          if (k <= S.scene) { si = k; role = roleOf[k][e.id]; inAt = ease((t - scenes[k].t0) / ATTACK) } }
        // a scene change is a 'go' on the desk: a cue whose sound the new scene keeps dark clears in a tenth of a second, never
        // under the next look. A sound the new scene still draws (a lead held into a fill's end, the lead under a build) and a
        // one-off accent (a riser, an impact) play on to their end, in the look they started with
        // into a fill the go is half as slow again: a fill's first note often comes a few frames after its line, and the look it
        // replaces must still be there to meet it (Track 1 4:02.9 dipped for one frame between them)
        const go = si < S.scene && !only && !roleOf[S.scene][e.id] ? 1 - ease((t - scenes[S.scene].t0) / (scenes[S.scene].fill ? 1.5 * GO_S : GO_S)) : 1;   // never above 1 in the 30 ms before the line
        const q0duck = go < 1 ? S.duck : 1;   // a figure the last scene is letting go also gives way to a burst
        if (role && go > .03) { const q = prim(e, f, v, a, hold, life, scenes[si], role, j); q.k *= go * q0duck * inAt; if (si !== sceneOf(scenes, v[0])) { q.carry = 1; q.cs = si } if (q.k <= 0 && SHELL[f]) continue;   // a kick past its own life (DISC_LIFE looks further back) adds no light
          // the shell it outran hands over while the new one comes up (a cut in 50 ms under a 90 ms attack dipped the room for a frame)
          if (SHELL[f]) { if (newest === null) { newest = v[0]; nAtt = q.att } else q.k *= 1 - ease((t - newest) / (nAtt * 1.5)) }   // over the new shell's own attack (a climax disc swelling up from dark takes longer)
          P.push(q); if (SHELL[f] && ++shells >= 2) break }
        // a one-at-a-time figure whose newest note falls in a scene that does not draw it (a note right on the line) lets the note
        // before it fade out with the scene's go, instead of the whole figure vanishing in one frame (Track 4 3:48.9)
        if (MONO[f]) { if (!role && !passed && !only) { passed = true; continue } break }
      }
    }
  }
  // a rest scene (mus/compose.js: a loud scene's lead rests three beats or more where a fill is not allowed): its support, drawing
  // only its own sound, steps up to the lead's gain and size, eased up over STEP_UP s from the rest's start and back down over STEP_DN s
  // so it is back as the lead's next hit starts. Dream Dog 3:09-3:12 went near black while the kick rested under the synth line
  // (manager 15 Dec 11:14 on Lloyd's "How's the music visualiser"; sceptic list 8 fault 1). Written into the cue sheet ahead of play:
  // no sound's light reads another sound (tests/cues.test.mjs)
  const STEP_UP = .35, STEP_DN = .2;
  const stepOf = (sc, t) => sc.rest ? Math.min(ease((t - sc.t0) / STEP_UP), 1 - ease((t - (sc.t1 - STEP_DN)) / STEP_DN)) : 0;
  // a small figure (a melody's stars, a hat's glint) that leads a drop or a peak is drawn LOUD_LEAD times its calm size, every hit the
  // same: alone in a loud scene at calm size it lit a handful of dots and the drop read black (Dream Dog 1:27-1:30, Infohazard 2:12)
  const LOUD_LEAD = 1.5;
  function prim(e, f, v, a, hold, life, sc, role, j) {
    // the climax disc lives DISC_LIFE times a kick's life: its taper began before the next kick and, with that kick swelling up
    // from its start, the room dipped for a frame between two climax kicks (Track 2 4:06.2); every other kick keeps its own life
    if (f === 'kick-frame') life /= sc.peak && (sc.climax ?? inClimax(sc.t0)) ? 1 : DISC_LIFE;
    // up through the eased attack; a hit falls the same way every time, a held sound lets go as it stops. A one-at-a-time figure
    // (a sung line, a bass line) takes each new note from the level the note before had when it came, not from dark: starting every
    // note from 0 blacked the vocal out for one frame on every note (sceptic list 2 fault 2, Dream Dog 2:33.1)
    let from = 0; if (MONO[f] && !NOHOLD[f] && j > 0) { const w = e.events[j - 1], b = v[0] - w[0], wh = LEGATO[f] && b - w[1] < .35 ? Math.max(w[1], b) : w[1]; from = b <= wh ? 1 : b <= wh + life ? Math.exp(-(b - wh) / RELEASE) : 0 }   // (wh: the legato hold, below)
    // and it reaches 0 at the end of its life through an eased taper over the last 30 % (it was cut from 8 % to 0 in one frame)
    // (a loud scene's filled kick disc tapers over the last half of its life: brighter now, cut over the last 30 % it fell 40 % in a
    // frame just before the next kick, a blink)
    const slowTail = f === 'kick-frame' && (sc.peak || sc.hot) && !(sc.peak && (sc.climax ?? inClimax(sc.t0))), tk = slowTail ? .5 : .3;
    const tail = life > 0 ? 1 - ease((a - hold - (1 - tk) * life) / (tk * life)) : 1;
    // the climax's disc swells in a little slower than a hit (CLIMAX_ATT) and decays slower,
    // so between beats it breathes rather than blinks
    // every climax kick swells up the same way, over CLIMAX_ATT x the attack (half way at about 70 ms): a whole disc lit in 90 ms after
    // a rest was a slam (list 6), and a swell that hung on how lit the disc still was gave each repeat its own size, against 'every
    // repeat the same reaction' (tests/cues.test.mjs). The 0.22 s it was put every climax kick a fifth of a beat late (review 15 Dec)
    const disc = f === 'kick-frame' && sc.peak && (sc.climax ?? inClimax(sc.t0)), att = disc ? ATTACK * CLIMAX_ATT : ATTACK;
    // a loud scene's kick disc lets go as slowly as the climax's: at 0.4 of its life it was dark half the beat, and a drop read as a
    // black room with a blink in it (sceptic list 8 fault 1: ceiling mostly dark in 99 % of frames)
    const slow = disc || f === 'kick-frame' && (sc.peak || sc.hot);
    let env = (from + (1 - from) * ease(a / att)) * (a <= hold ? 1 : Math.exp(-(a - hold) / (NOHOLD[f] ? life * (slow ? (disc ? .6 : .5) : .4) : RELEASE))) * tail;
    // a loud kick followed by a rest (the song has no kick for REST_GAP s: its own onsets, RAW, not the paced ones, which in a drop
    // sit two beats apart while the kick plays on; review 15 Dec) keeps a low glow until the next drawn kick takes it over across
    // its attack (the shells' hand-over in frame(): faded before it, the room dipped), or REST_MAX s after the hit. A loud scene went
    // black for 1-2.5 s whenever its kick rested, and the climax opened out of a black second (sceptic list 8 faults 4, 5: Dream Dog
    // 2:46, 3:01.9-3:12.7). REST_MAX keeps it inside the kick's own time (light only while it sounds, up to 1.3 s past its end)
    let rest = 0;
    // (the rest is measured from the song's last kick before the next drawn one: a kick the pace left out still plays)
    if (slow) { const R = RAW[e.id] || [], nx = e.events[j + 1], g = nx ? nx[0] - v[0] : Infinity;
      let lr = v[0]; for (const x of R) { if (x <= lr + .06) continue; if (x >= v[0] + g - .06) break; lr = x }
      const nr = R.find(x => x > lr + .06) ?? Infinity;
      if (nr - lr > REST_GAP) rest = ease(a / att) * (g <= REST_MAX ? 1 : 1 - ease((a - (REST_MAX - REST_FADE)) / REST_FADE)) }
    const top = sc.peak && (sc.climax ?? inClimax(sc.t0));   // per scene, so a scene never mixes two sizes of one hit   // the climax: a peak scene's cue inside the song's one short climax; the rest of a peak is drawn as a drop
    // (st: the support's step up in a rest scene, stepOf)
    const st = role === 'support' ? stepOf(sc, S.t) : 0;
    const lead = role === 'lead' || role === 'accent', z = (top ? 1 : sc.hot || sc.peak ? .85 : sc.calm ? .6 : .72) * (lead ? 1 : .7 + .3 * st);
    // the peak is the biggest moment: it alone runs both layers near full; everything else sits well below it
    // a build's light rises through it, from 0.7 of its arc at its start to all of it at its end (compose.js storyOf)
    const rise = sc.story === 'build' && sc.st1 > sc.st0 ? .7 + .3 * clamp((v[0] - sc.st0) / (sc.st1 - sc.st0), 0, 1) : 1;
    // a peak outside the climax runs at 1.15 (the climax 1.3): it is still a peak, never darker than the drop before it; the rest run
    // at 0.5-0.95 by level: a figure is clearly lit against the dark, it is the share of the ceiling that stays small (sceptic list 3)
    // a role's gain; a kick under a melody lead stays faint (at full support it pulled the light's centre to the lamp and back every
    // two beats, sceptic list 5 fault 1). A legato line whose role changes at a scene line eases from its old gain to the new one
    // over the go (Track 5 3:48.9: the voice fell from lead to support in one frame)
    // (the scene is passed in: the old gain of a legato line is its old scene's, review 15 Dec; the climax's support keeps its 0.6)
    const gainOf = (r, tp, s0) => (r === 'support' ? (tp ? .6 : s0.peak || s0.hot ? LOUD_SUPPORT : GAIN.support) : GAIN[r] ?? 0) * (r === 'support' && f === 'kick-frame' && !tp ? .5 : 1);
    let gain = gainOf(role, top, sc); if (st) gain += (GAIN.lead - gain) * st;
    // the glow is the same light whatever the kick's role: REST_GLOW at a support's 0.25 gain (a leading kick at full REST_GLOW lit
    // 35 % of Strobe's 4:44 peak; a climax support glowed brighter than a climax lead, review 15 Dec)
    if (rest) env = Math.max(env, REST_GLOW * rest * Math.min(1, .25 / gain));
    if (LEGATO[f] && j > 0) { const pi = sceneOf(scenes, e.events[j - 1][0]); if (pi !== sceneOf(scenes, v[0])) { const ps = scenes[pi], pr = roleOf[pi][e.id];
      if (pr) { const g0 = gainOf(pr, ps.peak && (ps.climax ?? inClimax(ps.t0)), ps); if (g0 !== gain) gain = g0 + (gain - g0) * ease(a / GO_S) } } }   // a support carried from a quiet scene into a loud one eases too
    const k = env * (top ? 1.3 : (sc.peak ? 1.15 : .5 + .45 * sc.level) * (sc.arc ?? 1) * rise)   // the story's arc: builds to the climax, falls after (compose.js arcOf)
       * gain * (f === 'echo' ? .5 : 1) * (role !== 'lead' && e.effect !== 'impact-flash' ? S.duck ?? 1 : 1);   // (S.duck: the burst's place, frame())
    const hue = lead ? sc.pal[0] : sc.pal[1], c = [0, 0, 0];
    // white-hot on the hit, cooling into its colour (the firework's burst); the peak burns hotter
    const hotL = .5 + (top ? .42 : .28) * Math.max(0, 1 - a * 3.5);
    hsl(hue, WHITEISH[f] ?? 1, f === 'bass-bar' || f === 'chord-bed' ? .45 : hotL, c);
    // where it sits: the big hits (the lead of a drop or the peak) dead centre, a support or a calm scene's lead at the scene's side
    const big = (sc.peak || sc.hot) && role !== 'support' || sc.climax, [ox, oy] = big ? [0, 0] : sc.look.origin, turn = sc.look.turn;   // at the climax every figure is centred
    // the beat clock of this cue: beats since its scene began (a melody walks one way on it, a voice sweeps on it)
    const beats = (v[0] - (clock0[sc.n] ?? sc.t0)) / per;
    const q = { f, el: e.id, eff: e.effect, role, i: j, t0: v[0], a, k, c, x: ox, y: oy, z, att, bb: [-1.3, -1.3, 1.3, 1.3] };
    switch (f) {
      case 'kick-frame': { q.pk = top && lead; q.gs = sc.cpart === 2 ? .3 : .45; q.hot = (sc.peak || sc.hot) && !top;   // the climax glitter: one dot in four of the band behind the ring, one in two in its second half (it develops; each half is one scene, so every hit in it reacts the same)
        // at the climax the kick does not travel: a disc round the lamp that swells a little on each hit and holds its place, so the
        // light pulses where it is instead of hopping from the lamp to the far rows every beat (sceptic list 5: 53 row hops in 13 s)
        if (top) { const Rc = sc.cpart === 2 ? .62 : .48; q.R = Rc * (.88 + .12 * ease(Math.min(1, a / .25))); q.w = .09; q.disc = 1; break }
        // in a drop or a peak too the kick holds its place: a ring flying out from the lamp every beat read, from Lloyd's seat, as
        // the light hopping from the lamp to the far rows and back (sceptic list 6: 7 swings in 15 s after the climax). A smaller
        // disc than the climax's, plain rim, no glitter field: the climax keeps its own look
        if (sc.peak || sc.hot) { q.R = (sc.peak ? .5 : .4) * (.88 + .12 * ease(Math.min(1, a / .25))); q.w = sc.peak ? .1 : .07; q.disc = 2; break }
        q.R = .06 + z * 1.2 * (1 - Math.exp(-a * 3.4)); q.w = .045 * z + .04 * a; break }   // a peak's ring is a thick band   // a shock ring from the scene's origin
      // (the climax's ring opens slower: crossing the room in a few frames lit a third of the ceiling in one frame, sceptic list 2)
      case 'snare-close': { q.R = (sc.peak || sc.hot ? .12 + z * .4 * (.85 + .15 * ease(Math.min(1, a / .2))) : .1 + z * 1.1 * (1 - Math.exp(-a * 4.5))); q.rot = turn > 0 ? 0 : .3927; break }   // in a loud section a star that flashes in place, not rays flying out               // a starburst of rays flying out
      case 'hat-lane': { const st = ((Math.round((v[0] - bars[barAt(v[0])]) / (per / 4)) % 16) + 16) % 16, ang = turn * st / 16 * 6.2832;   // a glint on a clock round the origin
        q.x = ox + .62 * z * Math.cos(ang); q.y = oy + .62 * z * Math.sin(ang); q.w = .06 * (lead && (sc.hot || sc.peak) && !top ? LOUD_LEAD : 1); q.bb = [q.x - .35, q.y - .35, q.x + .35, q.y + .35]; break }
      case 'cymbal-edge': { q.R = .2 + 1.5 * z * (1 - Math.exp(-a * 2.5)); break }                                                // a shimmer of sparks spreading out
      case 'bass-bar': q.y = oy; q.w = .13 * z * (sc.hot || sc.peak ? 1.6 : 1); q.bb = [-1.3, q.y - .7, 1.3, q.y + .7]; break;                                  // a soft swell holding its line
      case 'chord-bed': q.ph = turn * beats / SWEEP_BEATS * 3; q.w = .24 * z; break;                                            // an aurora curtain drifting one way
      case 'voice-ribbon': { const ph = beats / SWEEP_BEATS, k = ph - Math.floor(ph), sw = Math.floor(ph) % 2 ? 1 - k : k;   // across in one phrase, back in the next
        q.x = -.75 + 1.5 * (turn > 0 ? sw : 1 - sw); q.w = (.04 + .02 * z) * (sc.hot || sc.peak ? 2 : 1);   // a loud section's figures are broad (sceptic list 4: drops read black)
        q.bb = [q.x - .3, -1.3, q.x + .3, 1.3]; break }
      case 'riser-fill': { q.g = clamp(a / Math.max(.1, v[1]), 0, 1); q.k = (.3 + .7 * q.g) * (.5 + .5 * sc.level); break }   // a ring closing in from the walls
      case 'impact-flash': { // the firework shell, dead centre. Room-wide only at the climax (its start or inside it): anywhere else it is a smaller,
        // shorter burst, so a full-ceiling flash happens once a song (Lloyd 2026-12-15 02:16 "Full ceiling flashes are too much")
        // Outside the climax: a ring that opens to 0.6 of the room and fades, no glitter fill (never half the ceiling lit). At the
        // climax: the glitter explosion (14:29 "the complex explosion with glitter at a high frame rate looked fantastic"), its shell
        // crossing the whole room fast so the ceiling is full for under half a second (sceptic list 1 bar), the glitter trailing it
        const full = !!clim && v[0] >= clim[0] - .5 && v[0] < clim[1], L = full ? life : life * .45;
        q.full = full; q.x = q.y = 0; q.k = ease(a / (full ? .22 : ATTACK)) * Math.max(0, 1 - a / L) ** 1.6 * (full ? 1.8 : .75);   // the climax's burst rises over 0.22 s: out of a dark break, black to full in 4 frames read as a glitch (sceptic list 6 fault 3)
        q.R = (full ? 2.2 : .6) * (1 - Math.exp(-a * (full ? 2.4 : 2.2))); q.w = full ? .16 : .1; q.h = hue; break }
      case 'stars': case 'echo': {
        // a note sits where the song's clock is at its onset, on its line's wheel: a phrase walks one way round it, never jumping
        // across the room from note to note (an arpeggio placed by pitch flicked left, right, left on every sixteenth: 'glitching')
        const line = e.effect.slice(-1), [cx, cy, R] = WHEEL[line] || WHEEL.a;
        // in a rest scene the stepped-up support's notes come in toward the lamp and grow to the lead's size, each note by the step at
        // its own onset (placed once, never sliding), and walk back out as the lead returns: the melody takes the floor while the beat
        // rests (at the room's edge at lead strength it still read near black from Lloyd's seat, Dream Dog 3:10)
        // (each note by its own scene and role: the line from a note drawn in a rest scene meets it where it was drawn, review 15 Dec;
        // a note pulled in moves toward the lamp, whatever wheel it is on)
        const sn = t0 => { if (t0 === v[0]) return role === 'support' ? stepOf(sc, t0) : 0; const k = sceneOf(scenes, t0); return roleOf[k][e.id] === 'support' ? stepOf(scenes[k], t0) : 0 };
        const c0 = clock0[sc.n] ?? sc.t0, at = t0 => { const an = turn * ((t0 - c0) / per / TURN_BEATS) * 6.2832 - 1.5708, r = sc.climax ? .3 : R * .75, k = sc.climax ? 1 : 1 - .6 * sn(t0);   // at the climax every figure sits round the lamp (Lloyd 14:30 'should have been centered')
         return [(cx + r * Math.cos(an)) * k, (cy + r * Math.sin(an)) * k] };
        [q.x, q.y] = at(v[0]); q.w = (f === 'echo' ? .06 : .1) * (.6 + .5 * z) * (top && lead ? 1.4 : sc.hot || sc.peak ? 1.3 * (f === 'stars' ? (lead ? LOUD_LEAD : 1 + (LOUD_LEAD - 1) * sn(v[0])) : 1) : 1);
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
        // in a drop or peak the ring leaves a soft glow behind it that fades with the hit (the room reads lit while the music is loud)
        // the disc is filled, each dot a little different (a field of pixels, not a flat wash): at 0.16 inside, a drop's ceiling read
        // near black from Lloyd's seat (sceptic list 8: median 0.01, peaks 0.22 against the live show's 0.7); the disc stays its size
        if (q.disc === 2) return Math.exp(-r * r) * (.8 + .5 * glit(sp, a)) + (d < q.R ? DISC_FILL * (.6 + .8 * sp) : 0) + 1.2 * Math.exp(-d * d / .02) * Math.exp(-a / .1)
        if (q.disc) return Math.exp(-r * r) * (.7 + 1.3 * glit(sp, a)) + (d < q.R ? CLIMAX_FILL * (.6 + .8 * sp) + (sp > q.gs ? glit(sp, a) * 1.1 : 0) : 0) + 1.2 * Math.exp(-d * d / .02) * Math.exp(-a / .1)   // a bright rim, glitter inside, a hot core on the hit
        return Math.exp(-r * r) * (.5 + 1.1 * glit(sp, a)) + 1.4 * Math.exp(-d * d / .03) * Math.exp(-a / .07) + (q.hot && d < q.R ? .22 * Math.exp(-(q.R - d) * 2.5) : 0) + (q.pk && d < q.R && q.R - d < .35 && sp > q.gs ? (1 - (q.R - d) / .35) * glit(sp, a) * .8 : 0) }   // glitter in a band trailing the ring, not the whole disc
      case 'snare-close': { const du = u - q.x, dv = v - q.y, d = Math.hypot(du, dv), ray = Math.cos(4 * (Math.atan2(dv, du) + q.rot)) ** 2, rr = (d - q.R) / .22;
        return ray ** 16 * Math.exp(-rr * rr) * (.6 + 1.2 * glit(sp, a)) * (d > .05 ? 1 : 0) }
      case 'hat-lane': { const du = u - q.x, dv = v - q.y, d2 = du * du + dv * dv, w2 = q.w * q.w; return Math.exp(-d2 / w2) + .35 * (Math.exp(-(du * du) / (w2 * .06) - dv * dv / (w2 * 4)) + Math.exp(-(dv * dv) / (w2 * .06) - du * du / (w2 * 4))) }
      case 'cymbal-edge': { if (sp < .82) return 0; const d = Math.hypot(u - q.x, v - q.y); return d < q.R ? (.4 + 1.4 * glit(sp, a)) * Math.exp(-(q.R - d) * 1.5) : 0 }
      case 'bass-bar': { const d = (v - q.y) / q.w; return Math.exp(-d * d) * (.8 + .2 * Math.cos(u * 2.2)) }
      case 'chord-bed': { const x0 = .55 * Math.sin(v * 1.7 + q.ph), d = (u - x0) / q.w; return Math.exp(-d * d) * (.65 + .35 * Math.sin(v * 5 + a * 2)) }
      case 'voice-ribbon': { const d = (u - q.x - .12 * Math.sin(v * 3.1 + (q.t0 + a) * 3)) / q.w; return Math.exp(-d * d) * (.7 + .8 * glit(sp, a)) }   // the wiggle runs on the song's clock: on the note's age it jumped at every new note
      case 'riser-fill': { const d = Math.hypot(u, v), r = (d - 1.6 * (1 - q.g)) / .07;   // a thin ring: never half the room lit outside the climax
         return Math.exp(-r * r) * (.5 + glit(sp, q.g * 4)) }
      case 'impact-flash': { const d = Math.hypot(u - q.x, v - q.y), r = (d - q.R) / q.w, gl = glit(sp, a);
        hsl(q.h + d * .12 + Math.atan2(v - q.y, u - q.x) / 6.2832, 1, .5 + .4 * Math.max(0, 1 - a * 1.6), q.c);
        return Math.exp(-r * r) * (.45 + gl * 1.6) + (q.full && d < q.R ? Math.exp(-(q.R - d) * 3.5) * gl * .9 : 0) }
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
  // the line under the song's name names the scene's story beat (mus/compose.js storyOf), not the coarse section: Dream Dog's
  // build-up read "Intro" and its climax "Peak" (Lloyd 2026-12-15 03:00 "Sections in the music need to be understood and
  // identified"). A build, drop, peak or breakdown the song comes back to is numbered in play order (Drop 1, Drop 2), so the
  // story's progress can be followed; one heard once keeps its plain name. Worked out once here, never per frame.
  const ROLE = { intro: 'Intro', build: 'Build-up', drop: 'Drop', peak: 'Peak', climax: 'Climax', groove: 'Groove', breakdown: 'Breakdown', outro: 'Outro' };
  const NAME = (() => { const runs = scenes.map((sc, i) => sc.story && sc.story !== scenes[i - 1]?.story), tot = {}, k = {};
    scenes.forEach((sc, i) => { if (runs[i]) tot[sc.story] = (tot[sc.story] || 0) + 1 });
    let cur = ''; return scenes.map((sc, i) => { const st = sc.story; if (!st) return null; if (runs[i]) { k[st] = (k[st] || 0) + 1;
      cur = (ROLE[st] || '') + (tot[st] > 1 && /^(build|drop|peak|breakdown)$/.test(st) ? ' ' + k[st] : '') } return cur }) })();
  function status() { const s = secs[S.sec] || secs[0]; return (NAME[S.scene] ?? ROLE[s.role] ?? '') + ' · ' + Math.round(sheet.bpm) + ' BPM' }
  return { frame, pix, add, status, S, sheet, owners, scenes, els, cue: true };   // els: the hits it draws, after the pace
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
// the phone path's grid, refitted to its own drums (Lloyd 16:40, a Pijus track from his phone: "flashing rapidly. Not in time").
// The page's comb search finds the tempo to a few hundredths and its beat lines to a frame (23 ms); the kicks and snares are
// re-timed to the millisecond (mus/show.js), so the beat lines are fitted to them: every hit within a quarter beat of a line
// votes, a straight-line fit of hit time against beat number gives the tempo and phase, twice. Then, as the analyser does for a
// prepared song (tools/analyser/note_fit.py), in a song whose drums sit on the 16th grid every hit within half a 16th moves
// onto it and a kick more than 35 ms off it is dropped (the onset picker's double hits: 55 % of its kicks on Volatile Reaction
// were not on a heard hit).
const HEARD_LAG = .01;
function fitGrid(song) {
  let per = song.per, b0 = song.bars[0]; const H = [...song.kicks, ...song.snares].map(h => h[0]).sort((a, b) => a - b);
  for (let it = 0; it < 2; it++) { const P = []; for (const t of H) { const k = Math.round((t - b0) / per); if (Math.abs(t - b0 - k * per) < per / 4) P.push([k, t]) }
    if (P.length < 32) break; const n = P.length, mk = P.reduce((a, p) => a + p[0], 0) / n, mt = P.reduce((a, p) => a + p[1], 0) / n;
    let sxy = 0, sxx = 0; for (const [k, t] of P) { sxy += (k - mk) * (t - mt); sxx += (k - mk) ** 2 } per = sxy / sxx; b0 = mt - per * mk }
  const bars = []; for (let t = b0 + 4 * per * Math.ceil(-b0 / (4 * per) - 1e-9); t < song.dur; t += 4 * per) bars.push(+t.toFixed(4));
  return { per, bars, bpm: 60 / per };
}
function snapGrid(E, per, bars) {
  const s16 = per / 4, near = t => { const k = Math.round((t - bars[0]) / s16); return bars[0] + k * s16 }, kick = E.find(e => e.id === 'kick');
  if (!kick || kick.events.length < 16) return false;
  const on = kick.events.filter(v => Math.abs(near(v[0]) - v[0]) < .035).length / kick.events.length; if (on < .6) return false;
  kick.events = kick.events.filter(v => Math.abs(near(v[0]) - v[0]) < .035);
  for (const e of E) { const out = []; for (const v of e.events) { const n = near(v[0]), d = n - v[0];
      if (Math.abs(d) <= Math.min(.05, s16 / 2)) { const end = v[0] + v[1]; v[0] = +n.toFixed(4); v[1] = +Math.max(.03, end - v[0]).toFixed(4) }
      if (out.length && Math.abs(out[out.length - 1][0] - v[0]) < .001) out[out.length - 1][3] = Math.max(out[out.length - 1][3], v[3]); else out.push(v) }
    e.events = out }
  return true;
}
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
  // the peak is the loudest part, never most of the song: sections within 3 % of the loudest, taken loudest first until they
  // fill a quarter of it (Infohazard's whole-mix loudness is flat, so 70 % of it was 'peak' on the phone path: the fastest
  // pace and the brightest look ran from 0:57 to 4:07)
  const top = new Set(); { let fill = 0; for (const s of song.sections.filter(s => s.e >= eMax - .03).sort((a, b) => b.e - a.e)) { if (top.size && fill + (s.t1 - s.t0) > song.dur / 4) break; top.add(s); fill += s.t1 - s.t0 } }
  const sections = song.sections.map(s => { const x = (s.e - eMin) / (eMax - eMin + 1e-9), pk = top.has(s); return { t0: s.t0, t1: s.t1, role: s.role, level: pk ? 1 : +Math.min(.85, .22 + .63 * x ** 1.3).toFixed(3), peak: pk, intensity: s.e } });
  const G = fitGrid(song), q = snapGrid(E, G.per, G.bars);
  // the page's grid, fitted to its re-timed hits, sat about 10 ms before the hits' attacks (each hit's attack on its own drum
  // stem: the first 2.5 ms within 10 dB of its peak; measured on Dream Dog, Infohazard, t3 and t8 at -12, -10, -15 and -2 ms),
  // so the phone path's lights came that much before the sound
  G.bars = G.bars.map(t => +(t + HEARD_LAG).toFixed(4)); for (const e of E) for (const v of e.events) v[0] = +(v[0] + HEARD_LAG).toFixed(4);
  return { v: 1, id: 'live', title: '', dur: song.dur, bpm: G.bpm, per: G.per, bars: G.bars, sections, elements: E, fp: null, approx: true, fit: { grid: q } };
}

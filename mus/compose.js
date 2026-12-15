// The lighting designer's layer (Lloyd 2026-12-14 12:01 on the Infohazard peak: "This is a mess"; on Dream Dog: "extremely
// uninspired and looks like shit"). The analyser knows every sound; that does not mean every sound is drawn at once. At the
// rejected 3:33 peak five to seven figures were lit together, half the ceiling was lit and the strongest figure carried only a
// third of the light: nothing led. A designer picks what leads, what supports and what stays dark.
//
// compose(sheet) cuts each section into scenes on phrase lines (16 bars, never under 8) and gives each scene:
//   lead     the ONE element the room follows (full size, full level)
//   support  at most one element that answers it (smaller, dimmer)
//   accent   the one-off moments (impact, riser) are always allowed: they are rare and short
//   everything else stays dark for that scene; an element's echo is drawn only with its own line (it is that line's reflection)
//   pal      two hues, lead and support; the peak burns white-hot on its hits
//   look     where the lead figure sits (origin, turn), fixed for the scene so every repeat lands the same
// Consecutive scenes never share the same lead, support and look: the show moves on when the music moves on.
// The peak keeps the biggest moment: its lead is the beat (kick) when the kick keeps at least half the scene lit, else the hook
// or the busiest line; full-room figures, hottest colour.
// Pure function of the sheet: the analyser writes its result into the cue sheet (tools/analyser/compose.mjs); the page calls
// it only for a song with no cue sheet (sheetFromSong).

const MEL = ['synth-A', 'vocal', 'synth-B', 'synth-C', 'synth-D', 'pad', 'bass'];
const BEAT = ['kick', 'snare', 'hat', 'cymbal'];
const ACCENT = { impact: 1, riser: 1 };
const ORIGIN = [[0, 0], [0, -.35], [0, .35], [-.3, 0], [.3, 0]];   // kept inside the room: a ring is seen whole, never a cropped arc
export const SCENE_BARS = 16, MIN_BARS = 8;
// an onset up to 30 ms before a scene line belongs to the new scene: the analyser's onsets and bar lines are each placed to about
// 10 ms, so a downbeat can land a hair before its own line (Infohazard's peak kick at 135.915 s, line at 135.916 s)
export const EARLY = .03;
export const sceneOf = (scenes, t) => { let lo = 0, hi = scenes.length - 1; t += EARLY; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (scenes[m].t0 <= t) lo = m; else hi = m - 1 } return lo };
// colour pairs [lead, answer] as hues 0..1: magenta/cyan, amber/azure, violet/gold, red/ice blue, blue/orange, pink/teal
const HOT = [[.86, .52], [.08, .6], [.76, .12], [.99, .55], [.64, .06], [.93, .47]];
// calm pairs: neighbours (deep blue/violet, teal/blue, violet/magenta, amber/red, azure/teal)
const CALM = [[.62, .72], [.48, .6], [.74, .86], [.09, .01], [.57, .49]];
// the climax's own pair, in neither list: gold and violet
export const CLIMAX_PAL = [.15, .79];

export function scenesOf(sheet) {
  const bars = sheet.bars, out = [], cl = climaxOf(sheet);
  sheet.sections.forEach((s, si) => {
    const b = bars.filter(x => x >= s.t0 - 1e-3 && x < s.t1 - 1e-3); const cuts = [s.t0];
    for (let k = SCENE_BARS; k + MIN_BARS <= b.length; k += SCENE_BARS) cuts.push(b[k]);
    // the climax is a scene of its own (a reaction is fixed per scene: the climax's bigger hits never share a scene with smaller ones)
    // and it is two scenes, its first and second half, so it develops instead of repeating one figure (sceptic list 3 fault 6)
    const half = cl ? bars.find(x => x >= (cl[0] + cl[1]) / 2 - 1e-3) : null;
    if (cl && cl[0] >= s.t0 - 1e-3 && cl[0] < s.t1 - 1e-3) { for (const c of [cl[0], half, cl[1]].filter(x => x != null)) if (c > s.t0 + 1e-3 && c < s.t1 - 1e-3 && !cuts.some(x => Math.abs(x - c) < 1e-3)) cuts.push(c);
      cuts.sort((x, y) => x - y); for (let k = cuts.length - 1; k > 0; k--) if (cuts[k] - cuts[k - 1] < 2 * 4 * (sheet.per || .5) && Math.abs(cuts[k] - cl[0]) > 1e-3 && Math.abs(cuts[k] - cl[1]) > 1e-3 && Math.abs(cuts[k] - half) > 1e-3) cuts.splice(k, 1) }
    cuts.push(s.t1);
    for (let k = 0; k + 1 < cuts.length; k++) out.push({ t0: +cuts[k].toFixed(3), t1: +cuts[k + 1].toFixed(3), sec: si, climax: !!cl && cuts[k] >= cl[0] - 1e-3 && cuts[k] < cl[1] - 1e-3, cpart: cl && cuts[k] >= cl[0] - 1e-3 && cuts[k] < cl[1] - 1e-3 ? (half != null && cuts[k] >= half - 1e-3 ? 2 : 1) : 0 });
  });
  return out;
}

// the one true climax of a song (Lloyd 2026-12-15 02:16: "Full ceiling flashes are too much. Only okay for a very short amount of
// uses, not for long drawn out sections. Need to consider the energy. The true climax shouldn't be drawn out too long"): one
// CLIMAX_BARS-bar stretch of a peak section (chosen below). Only there does the show run full level, room-wide rings and the white-hot burn;
// every other peak scene is drawn as a drop, a step below it
export const CLIMAX_BARS = 8;
// where: of every 8-bar stretch that starts on an 8-bar line of a peak section, the one where the drums hit hardest (kick and
// snare hits times their loudness), scaled by the section's intensity. A peak that opens on a resting kick (Track 1 at 1:39) is
// not the climax; the stretch where the whole beat lands is
export function climaxOf(sheet) {
  const pk = (sheet.sections || []).filter(s => s.peak); if (!pk.length) return null;
  const bars = sheet.bars || [], barLen = 4 * (sheet.per || .5), drums = (sheet.elements || []).filter(e => e.id === 'kick' || e.id === 'snare');
  let best = null;
  for (const s of pk) { const b = bars.filter(x => x >= s.t0 - 1e-3 && x < s.t1 - 1e-3); const starts = [s.t0];
    for (let k = CLIMAX_BARS; k + CLIMAX_BARS / 2 <= b.length; k += CLIMAX_BARS) starts.push(b[k]);
    for (const t0 of starts) { const t1 = Math.min(s.t1, t0 + CLIMAX_BARS * barLen); if (t1 - t0 < 2 * barLen) continue;
      let w = 0; for (const e of drums) for (const v of e.events) if (v[0] >= t0 && v[0] < t1) w += v[3] ?? 1;
      const sc = (w / (t1 - t0) + .01) * (s.intensity ?? s.level ?? 1);
      if (!best || sc > best.sc + 1e-9) best = { sc, t0, t1 } } }
  return best && [+best.t0.toFixed(3), +best.t1.toFixed(3)];
}

// the arc: a scale on each section's light. Before the climax it rises with the song's progress toward it (0.6 at the start, 0.95
// just before); the climax's own section is 1; after it a peak holds 0.9, the rest falls back to 0.75, and the outro to 0.6
export function arcOf(sheet, cl = climaxOf(sheet)) {
  const S = sheet.sections || []; if (!cl) return S.map(() => 1);
  return S.map(s => s.t0 <= cl[0] + 1e-3 && s.t1 > cl[0] + 1e-3 ? 1 : s.t1 <= cl[0] + 1e-3 ? +(.6 + .35 * Math.min(1, s.t1 / cl[0])).toFixed(3)
    : s.role === 'outro' ? .6 : s.peak ? .9 : .75);   // a peak after the climax stays above the drop before it (sceptic list 3)
}

// the song's story, section by section (Lloyd 2026-12-15 03:00 "Sections in the music need to be understood and identified"): the
// analysis names intro, drop, peak, groove, breakdown and outro by level; on top of that, the section that leads into a drop or a peak
// and sits below it is the BUILD (its light rises through it, mus/cues.js), and the section holding the one climax is the CLIMAX
export function storyOf(sheet, cl = climaxOf(sheet)) {
  const S = sheet.sections || [];
  return S.map((s, i) => { const n = S[i + 1];
    if (cl && s.t0 <= cl[0] + 1e-3 && s.t1 > cl[0] + 1e-3) return 'climax';
    if (n && !s.peak && s.role !== 'drop' && (n.peak || n.role === 'drop') && (s.level ?? .5) < (n.level ?? .5) && (s.level ?? .5) >= .25 && i > 0) return 'build';
    return s.role }) }

export function compose(sheet) {
  const els = sheet.elements, byId = {}; for (const e of els) byId[e.id] = e;
  const scenes = scenesOf(sheet); let seed = 0; for (const ch of sheet.id || 'x') seed = (seed * 31 + ch.charCodeAt(0)) % 997; seed /= 997;
  const per = sheet.per || .5, barLen = per * 4;
  let prev = null;
  // the story (Lloyd 2026-12-15 03:00 "There needs to be a progressive story in each track. Sections in the music need to be
  // understood and identified"): the energy builds toward the song's one climax and falls away after it (arcOf), and a section
  // never opens on the same lead figure the section before it ended on, so the show develops section by section, not repeats
  const cl = climaxOf(sheet), arc = arcOf(sheet, cl), story = storyOf(sheet, cl), effOf = id => (byId[id] || {}).effect;
  scenes.forEach((sc, i) => {
    const s = sheet.sections[sc.sec], len = sc.t1 - sc.t0, bars = Math.max(1, len / barLen);
    // how much each element is heard in this scene: hits a bar (capped at 4: a hat run is not 'louder' than a melody) times loudness
    // and how much of it is a repeating phrase (a hook): the share of its notes that belong to a phrase the analyser found
    const sal = {}, hook = {}; for (const e of els) { if (ACCENT[e.id] || /-echo$/.test(e.id)) continue; let n = 0, v = 0, ph = 0;
      for (const x of e.events) if (x[0] >= sc.t0 - EARLY && x[0] < sc.t1 - EARLY) { n++; v += x[3]; if (x[4] >= 0) ph++ } sal[e.id] = n ? Math.min(4, n / bars) * (v / n) : 0; hook[e.id] = n ? ph / n : 0 }
    const rank = ids => ids.filter(id => (sal[id] || 0) > .05).sort((a, b) => sal[b] - sal[a]);
    const mel = rank(MEL), beat = rank(BEAT), hot = s.peak || s.role === 'drop', calm = !hot && (s.level ?? .5) < .45;
    // how much of the scene an element keeps lit: the time within a bar after each of its hits. A lead that rests every other
    // bar would hand the room back and forth every two seconds (Track 6's peak kick), which reads as glitching, not as a show
    const cover = id => { const e = byId[id]; if (!e) return 0; let c = 0, end = sc.t0;
      for (const x of e.events) { if (x[0] < sc.t0 - barLen || x[0] >= sc.t1) continue; const a = Math.max(end, x[0]), b = Math.min(sc.t1, x[0] + barLen); if (b > a) c += b - a; end = Math.max(end, b) }
      return c / len };
    // the order a designer would reach for a lead. The peak: the beat, so the room takes every kick (the biggest moment).
    // A drop: a hook melody when there is one (Dream Dog 1:22, the lead phrase and its echo), framed by the kick; else the beat
    const hk = mel.find(id => id !== 'bass' && id !== 'pad' && hook[id] >= .5 && sal[id] >= .5);
    const kick = (sal.kick || 0) >= .3 ? ['kick'] : [];
    const order = s.peak ? [...kick, ...(hk ? [hk] : []), ...mel, ...beat] : hot && hk ? [hk, ...kick, ...mel, ...beat]
      : hot ? [...kick, ...mel, ...beat] : [...mel, ...beat];
    const seen = new Set(), ord = order.filter(x => x && (sal[x] || 0) > .05 && !seen.has(x) && seen.add(x));
    // the peak's kick may rest more (half the scene lit is enough: it is the biggest moment and its rests are chosen dark)
    // a scene with only a stray note or two still has a lead: the room is never dark while a sound plays
    if (!ord.length) { const any = Object.keys(sal).filter(id => sal[id] > 0).sort((a, b) => sal[b] - sal[a]); if (any.length) ord.push(any[0]) }
    let lead = ord.find(id => cover(id) >= (s.peak && id === 'kick' ? .5 : .75)) || ord.slice().sort((a, b) => cover(b) - cover(a))[0];
    // a new section: if its lead would wear the figure the last section ended on, the next sound that keeps the room lit takes it
    // (in a drop or a peak a hook keeps the room: the sung line carried from a breakdown into its drop is the story, the drop's beat
    // joins it as support)
    if (prev && prev.sec !== sc.sec && lead && effOf(lead) === effOf(prev.lead) && !(hot && hook[lead] >= .5 && sal[lead] >= .5)) { const alt = ord.find(id => effOf(id) !== effOf(prev.lead) && cover(id) >= .5); if (alt) lead = alt }
    // the climax is the room taking every kick (the biggest moment of the song), whenever the kick plays through it at all
    if (sc.climax && s.peak && kick.length && cover('kick') >= .3) lead = 'kick';
    // the support answers the lead: the beat under a melody, a melody over the beat; calm scenes keep only a glint or a second line
    let cands = calm ? [...beat.filter(x => x === 'hat' || x === 'cymbal'), ...mel.slice(0, 2)]
      : BEAT.includes(lead) ? [...mel.slice(0, 3), 'snare', 'hat'] : ['kick', 'snare', 'hat', ...mel.slice(0, 2)];
    cands = cands.filter(x => x && x !== lead && (sal[x] || 0) > .05);
    // variety: the support turns between phrases (scene i takes the next candidate), and the look moves with it
    let support = cands.length ? cands[i % cands.length] : null, look = { origin: ORIGIN[i % ORIGIN.length], turn: i % 2 ? -1 : 1 };
    if (prev && prev.lead === lead && prev.support === support && cands.length > 1) support = cands[(i + 1) % cands.length];
    // a loud scene whose lead rests (no hit for two beats or more): the support is the sound that plays most in those rests, so the
    // room answers the music there instead of going black (sceptic list 8 fault 5: Dream Dog 3:03-3:12, the kick rested 4.4 s under
    // 56 synth notes while the rotation had picked the snare)
    if (hot && lead && byId[lead] && cands.length > 1) {
      // (a rest runs from the latest end so far, a note held in from before the scene counting: a held note is not a rest, as in
      // the fill pass below; only a rest of two beats or more counts, review 15 Dec)
      const L = byId[lead].events.filter(x => x[0] < sc.t1 && x[0] + x[1] > sc.t0 - per).sort((a, b) => a[0] - b[0]), R = [];
      let end = sc.t0; for (const x of L) { if (x[0] - end >= 2 * per) R.push([end, x[0]]); end = Math.max(end, x[0] + Math.max(x[1], per)) }
      if (sc.t1 - end >= 2 * per) R.push([end, sc.t1])
      const inR = id => byId[id] ? byId[id].events.filter(x => R.some(([a, b]) => x[0] >= a && x[0] < b)).length : 0;
      // (a hat counts a third here too: its glint alone cannot hold a loud room's rests, see the fill pass)
      const wR = id => byId[id] && byId[id].effect === 'hat-lane' ? inR(id) / 3 : inR(id), best = cands.filter(id => inR(id) >= 4).sort((a, b) => wR(b) - wR(a))[0];   // (weighted among those with 4 rest hits or more, review 15 Dec)
      // (not where it would open a new section in the last one's look: each section looks different, tests/energy.test.mjs)
      const same = prev && prev.sec !== sc.sec && prev.lead === lead && prev.support === best;
      if (best && !same && R.length && inR(best) > 2 * inR(support)) support = best }
    // the beat is always seen while it plays (Lloyd 16:21 "they still aren't in time with the music"): under a melody lead in a
    // scene with a kick or snare going, the support is that drum, never a second melody or a hat glint, so every beat lands in light
    const drum = !calm && !BEAT.includes(lead) && ['kick', 'snare'].find(x => (sal[x] || 0) >= .3);
    if (drum) support = drum;
    if (prev && prev.lead === lead && prev.support === support && prev.look.origin === look.origin) look = { origin: ORIGIN[(i + 1) % ORIGIN.length], turn: -look.turn };
    // two hues a scene, from a designer's colour pairs (strong, saturated, never the olive and khaki an even walk round the wheel
    // lands on); calm scenes pair two neighbours, hot ones two opposites; the song's seed picks where the walk starts
    const P = hot ? HOT : CALM; let pal = P[(Math.floor(seed * P.length) + i) % P.length].slice();
    // the climax wears a look no other scene has (sceptic list 2 fault 7: Infohazard's climax only got brighter): gold and violet
    if (sc.climax && s.peak) pal = CLIMAX_PAL.slice();
    // a scene where nothing but a one-off plays (silence, a tail) has no lead: it stays dark but for its accents
    if (!lead) { lead = null; support = null }
    const draw = lead ? [lead] : []; if (support) draw.push(support);
    for (const id of [lead, support]) if (id && byId[id + '-echo']) draw.push(id + '-echo');
    for (const e of els) if (ACCENT[e.id]) draw.push(e.id);
    Object.assign(sc, { n: i, lead, support, draw, pal, look, hot, calm, peak: !!s.peak, level: s.level ?? .5, climax: !!sc.climax && !!s.peak, cpart: sc.climax && s.peak ? sc.cpart : 0,
      // only the climax's own 8 bars are the climax: the rest of its section is a peak a step below (0.9 of the arc at most)
      arc: sc.climax && s.peak ? 1 : Math.min(arc[sc.sec], .9), story: sc.climax && s.peak ? 'climax' : story[sc.sec] === 'climax' ? 'peak' : story[sc.sec], st0: s.t0, st1: s.t1 });
    prev = sc;
  });
  // a fill: where the lead rests a bar or more after its last hit's beat inside a scene (a snare roll before the next phrase),
  // the sound that plays in the gap takes the room for that gap alone, in the scene's answering colour; the scene resumes after
  // it. The room is never dark while the music is busy (Infohazard 3:32: the kick rests 1.7 s under a snare roll, the room went black)
  // at most one fill in any four bars: a lead that rests every other bar keeps the room (the rest is darkness, chosen), it is
  // not handed back and forth every two seconds
  const out = []; let lastFill = -1e9;
  for (const sc of scenes) {
    // the climax keeps its look through a kick rest: a fill there swapped the centred disc for another figure and back (sceptic list 5)
    if (sc.climax) { out.push(sc); continue }
    // a held note is not a rest: each hit counts from its onset to the end of its note
    const L = byId[sc.lead], hits = L ? L.events.filter(x => x[0] >= sc.t0 - EARLY && x[0] < sc.t1 - EARLY).map(x => [x[0], x[0] + x[1]]) : [];
    hits.unshift([sc.t0 - per, sc.t0 - per]); hits.push([sc.t1 + .01, sc.t1 + .01]);   // a rest at the scene's start or end counts too
    let from = sc.t0; const gaps = [];
    // a lead note held in from before the line is sounding too: the scene starts 'held' until it ends
    let held = -1e9; if (L) for (const x of L.events) if (x[0] < sc.t0 - EARLY && x[0] + x[1] > held) held = x[0] + x[1];
    if (L) for (let k = 0; k + 1 < hits.length; k++) { held = Math.max(held, hits[k][1]); const g0 = Math.max(hits[k][0] + per, held);
      if (hits[k + 1][0] - g0 >= 3 * per) gaps.push([g0, hits[k + 1][0] - .01]) }
    for (const [g0, g1] of gaps) {
      const cnt = {}; for (const e of els) { if (ACCENT[e.id] || /-echo$/.test(e.id) || e.id === sc.lead) continue; cnt[e.id] = e.events.filter(x => x[0] >= g0 - EARLY && x[0] < g1 - EARLY).length }
      // in a drop or a peak a hat's glint alone cannot hold the room (Track 1 1:02-1:06: a 4 s fill of 37 hats read black under 17
      // snares and 19 synth notes): there the hat counts a third, so a snare or a line with hits of its own takes the fill
      const wt = id => (sc.peak || sc.hot) && byId[id] && byId[id].effect === 'hat-lane' ? cnt[id] / 3 : cnt[id];
      const who = Object.keys(cnt).filter(id => cnt[id] >= 3).sort((a, b) => wt(b) - wt(a))[0]; if (!who) continue;   // (weighted among those with 3 hits or more, review 15 Dec)
      // a rest the four-bar rule keeps from being a fill, in a drop or a peak, whose support plays on through it: a rest scene. Same
      // look, same figures; the support steps up to the lead's strength for the rest (mus/cues.js stepOf), so the room answers the
      // music instead of going near black, and nothing is handed back and forth (Dream Dog 3:09-3:12: the kick rested 3.2 s under the
      // synth line two bars after a fill; manager 15 Dec 11:14 on Lloyd's "How's the music visualiser")
      if (g0 - lastFill < 4 * barLen) {
        if ((sc.peak || sc.hot) && sc.support && (cnt[sc.support] || 0) >= 3) {
          if (g0 > from) out.push({ ...sc, t0: +from.toFixed(3), t1: +g0.toFixed(3) });
          out.push({ ...sc, t0: +g0.toFixed(3), t1: +g1.toFixed(3), rest: 1 }); from = g1 }
        continue }
      lastFill = g1;
      if (g0 > from) out.push({ ...sc, t0: +from.toFixed(3), t1: +g0.toFixed(3) });
      out.push({ ...sc, t0: +g0.toFixed(3), t1: +g1.toFixed(3), fill: 1, lead: who, support: null, pal: [sc.pal[1], sc.pal[0]],
        draw: [who, ...(byId[who + '-echo'] ? [who + '-echo'] : []), ...els.filter(e => ACCENT[e.id]).map(e => e.id)] });
      from = g1 }
    if (sc.t1 - from > .05) out.push(from === sc.t0 ? sc : { ...sc, t0: +from.toFixed(3) });
  }
  // a build: while a riser sounds (a long sweep into the drop) it is the support; the scene's own support stays dark under it
  const ris = (byId.riser ? byId.riser.events : []).filter(x => x[1] >= barLen).map(x => [x[0], x[0] + x[1]]);
  if (!ris.length) return lightRests(sheet, out);
  const res = [];
  for (const sc of out) { let from = sc.t0;
    for (const [r0, r1] of ris) { const a = Math.max(r0, from), b = Math.min(r1, sc.t1); if (b - a < .05 || !sc.support) continue;
      if (a > from) res.push({ ...sc, t0: +from.toFixed(3), t1: +a.toFixed(3) });
      res.push({ ...sc, t0: +a.toFixed(3), t1: +b.toFixed(3), build: 1, support: null, draw: sc.draw.filter(x => x !== sc.support && x !== sc.support + '-echo') }); from = b }
    if (sc.t1 - from > .05) res.push(from === sc.t0 ? sc : { ...sc, t0: +from.toFixed(3) }) }
  return lightRests(sheet, res);
}

// the pace: how often a figure may start again (Lloyd 16:40 "just a flashing rapidly ... they shouldn't be too over the top in
// terms of the speed and frequency that they reset ... allow some time for effects to play out but as long as it's in time").
// A drum figure starts on at most one hit per PACE beats of its scene: every beat at the peak (the kick every half beat: its
// syncopated kicks are the drop's groove, and at one a beat t5's peak went darker than its groove), every second beat in a hot
// scene or a groove, once a bar when it is calm. Only the song's one short climax runs the peak pace; the rest of a peak runs the
// kick once a beat and the rest at the hot pace (Lloyd 2026-12-15 02:16 'Need to consider the energy'; 14:27 'Maybe they are
// reacting to too much'). Hits on a beat line win, so what is kept is the pulse the ear counts; a fill's 16ths
// and a picker's double hits wait for the figure to play out. A held sound (bass, chord, voice) keeps the same pace, and a
// note that comes sooner carries the figure on, held to that note's end: a sung line is one figure that lets go when it stops.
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

// A loud room is lit while the music plays (Lloyd 2026-12-15 12:14 on Infohazard's peak: "It's during the peak of the song and it's
// not reacting really much at all"; 17 dark runs of 1 s or more were left in drops, peaks and climaxes on 772976c). Only the lead
// (and a one-off accent) lights a loud room: a support answers at half strength and alone it reads near black (Track 1 1:39.6, two
// support stars: mean 0.0055). So wherever the lead's figure has gone out in a drop, a peak or the climax while another sound plays
// on, that sound takes the floor for the rest: a rest piece of the same scene (same lead, look and colours) whose support is the
// sound heard most in it, stepped up to the lead's strength (mus/cues.js stepOf) and back down as the lead's next hit comes. The old
// rules missed most of these: the fill pass skipped the climax and rests under three beats and picked by hit count (Infohazard 4:13:
// a snare fill of four early hits, then 1.7 s of black under a held vocal), and the support stayed the scene's own even where it
// was silent (Track 6 0:19). Measured on the figures as they are drawn: the hits left after the pace (paced), each lit for what it
// shows on the ceiling (LIT), never a level read off the mix. A gap where nothing sounds stays dark: chosen darkness, a break.
// Lit after an onset: a drum's figure for LIT s; a held sound (bass, chord, voice, a melody's star) for its length and its release.
const LIT = { 'kick-frame': .6, 'snare-close': .3, 'hat-lane': .2, 'cymbal-edge': .5, 'impact-flash': 1.2 };
// REST_MIN: a shorter unlit stretch is the black between two hits that sells the next one; REST_LEAD: the stepped support starts
// coming up this long before the lead's figure is out, so the hand-over has no dip (mus/cues.js STEP_UP is 0.35 s)
export const REST_MIN = .5, REST_LEAD = .3;
const litOf = (eff, v) => eff === 'riser-fill' ? v[1] : LIT[eff] ?? Math.max(.25, v[1] + .16);
const spans = (ev, eff, a, b) => { const out = []; for (const v of ev) { const x0 = v[0], x1 = v[0] + litOf(eff, v); if (x1 <= a || x0 >= b) continue;
  const p = out[out.length - 1], s0 = Math.max(a, x0), s1 = Math.min(b, x1); if (p && s0 <= p[1]) p[1] = Math.max(p[1], s1); else out.push([s0, s1]) } return out };
export function lightRests(sheet, scenes) {
  const byId = {}; for (const e of paced(sheet, scenes)) byId[e.id] = e;
  const res = [];
  for (const sc of scenes) {
    if (!(sc.hot || sc.peak || sc.climax) || !sc.lead || !byId[sc.lead]) { res.push(sc); continue }
    // what keeps this room lit: the lead and the one-off accents (the support is too faint to hold it alone)
    const lit = []; for (const id of sc.draw) if (id === sc.lead || ACCENT[id]) { const e = byId[id]; if (e) lit.push(...spans(e.events, e.effect, sc.t0 - 2, sc.t1)) }
    lit.sort((x, y) => x[0] - y[0]); const gaps = []; let end = sc.t0;
    for (const [a, b] of lit) { if (a - end >= REST_MIN) gaps.push([end, a]); end = Math.max(end, b) }
    if (sc.t1 - end >= REST_MIN) gaps.push([end, sc.t1]);
    let from = sc.t0; const own = res.length;
    for (const [g0, g1] of gaps) {
      // who plays in the gap, from where the light went out: among the sounds heard within REST_MIN of that point, the one heard
      // longest in the rest of the gap (a hat counts a third: its glint alone cannot hold a room). The scene's own support keeps the
      // floor when it plays at least 0.6 as much, so the figure is not swapped needlessly. The owner keeps the floor while it plays
      // (its own breaks under REST_MIN bridged); if it stops and another sound goes on, that one takes the floor next. Where nothing
      // plays yet the room waits, dark, for the first sound (Track 6 1:06: a support that only came in 1.1 s into the rest held it black)
      let c = g0;
      while (g1 - c >= REST_MIN) {
        const sp = {}, cov = {}; for (const e of sheet.elements) { if (ACCENT[e.id] || /-echo$/.test(e.id) || e.id === sc.lead || !byId[e.id]) continue;
          const s = spans(byId[e.id].events, e.effect, c, g1); if (!s.length) continue; sp[e.id] = s; const n = s.reduce((k, [a, b]) => k + b - a, 0); cov[e.id] = e.effect === 'hat-lane' ? n / 3 : n }
        const ids = Object.keys(sp); if (!ids.length) break;
        const first = Math.min(...ids.map(id => sp[id][0][0]));
        if (first > c + REST_MIN) { c = first; continue }   // a silent stretch: dark by choice until the next sound
        const ok = ids.filter(id => sp[id][0][0] <= c + REST_MIN).sort((x, y) => cov[y] - cov[x]), best = ok[0];
        // (a drum support is held to the same 0.6 as any support: kept on two hits regardless (review 15 Dec of 7281094), Dream Dog's
        // kick took the floor from the synth line 165.8-166.4 s and the climax opened from 0.45 s of black over a playing synth note)
        const who = sc.support && ok.includes(sc.support) && cov[sc.support] >= .6 * cov[best] ? sc.support : best;
        // the owner's run: its spans with breaks under REST_MIN bridged; to the gap's end when it plays to within REST_MIN of it
        // (a drum's hits are thinned to one every two beats by the pace in a loud scene: its run bridges that spacing)
        const br = LIT[byId[who].effect] && byId[who].effect !== 'impact-flash' ? Math.max(REST_MIN, 2.1 * (sheet.per || .5)) : REST_MIN;
        let e1 = sp[who][0][1]; for (const [a, b] of sp[who].slice(1)) { if (a - e1 >= br) break; e1 = b }
        if (g1 - e1 < REST_MIN) e1 = g1;
        if (cov[who] < .15 * (g1 - c) && e1 - c < REST_MIN) { c = e1; continue }   // a stray tick: not worth a hand-over
        // (a piece never starts within 50 ms of the last line: the line would move and a downbeat on it change scene)
        let r0 = Math.max(from, c - (c === g0 ? REST_LEAD : 0)); if (r0 - from <= .05) r0 = from;
        if (e1 - r0 >= REST_MIN) {
          if (r0 > from + .05) res.push({ ...sc, t0: +from.toFixed(3), t1: +r0.toFixed(3) });
          const draw = [sc.lead, who, ...[sc.lead, who].map(x => x + '-echo').filter(x => byId[x]), ...sc.draw.filter(x => ACCENT[x])];
          res.push({ ...sc, t0: +r0.toFixed(3), t1: +e1.toFixed(3), rest: 1, support: who, draw: [...new Set(draw)] }); from = e1 }
        c = e1 }
    }
    // a last sliver under 50 ms joins this scene's own last piece; a scene with no piece of its own is kept whole (review 15 Dec of
    // 05ae079: the sliver stretched the scene before it, an input object, and dropped this one)
    if (sc.t1 - from > .05 || res.length === own) res.push(from === sc.t0 ? sc : { ...sc, t0: +from.toFixed(3) });
    else if (res[res.length - 1].t1 < sc.t1) res[res.length - 1].t1 = sc.t1;
  }
  return res;
}

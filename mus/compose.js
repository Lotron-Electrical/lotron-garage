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

export function scenesOf(sheet) {
  const bars = sheet.bars, out = [];
  sheet.sections.forEach((s, si) => {
    const b = bars.filter(x => x >= s.t0 - 1e-3 && x < s.t1 - 1e-3); const cuts = [s.t0];
    for (let k = SCENE_BARS; k + MIN_BARS <= b.length; k += SCENE_BARS) cuts.push(b[k]);
    cuts.push(s.t1);
    for (let k = 0; k + 1 < cuts.length; k++) out.push({ t0: +cuts[k].toFixed(3), t1: +cuts[k + 1].toFixed(3), sec: si });
  });
  return out;
}

export function compose(sheet) {
  const els = sheet.elements, byId = {}; for (const e of els) byId[e.id] = e;
  const scenes = scenesOf(sheet); let seed = 0; for (const ch of sheet.id || 'x') seed = (seed * 31 + ch.charCodeAt(0)) % 997; seed /= 997;
  const per = sheet.per || .5, barLen = per * 4;
  let prev = null;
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
    // the support answers the lead: the beat under a melody, a melody over the beat; calm scenes keep only a glint or a second line
    let cands = calm ? [...beat.filter(x => x === 'hat' || x === 'cymbal'), ...mel.slice(0, 2)]
      : BEAT.includes(lead) ? [...mel.slice(0, 3), 'snare', 'hat'] : ['kick', 'snare', 'hat', ...mel.slice(0, 2)];
    cands = cands.filter(x => x && x !== lead && (sal[x] || 0) > .05);
    // variety: the support turns between phrases (scene i takes the next candidate), and the look moves with it
    let support = cands.length ? cands[i % cands.length] : null, look = { origin: ORIGIN[i % ORIGIN.length], turn: i % 2 ? -1 : 1 };
    if (prev && prev.lead === lead && prev.support === support && cands.length > 1) support = cands[(i + 1) % cands.length];
    // the beat is always seen while it plays (Lloyd 16:21 "they still aren't in time with the music"): under a melody lead in a
    // scene with a kick or snare going, the support is that drum, never a second melody or a hat glint, so every beat lands in light
    const drum = !calm && !BEAT.includes(lead) && ['kick', 'snare'].find(x => (sal[x] || 0) >= .3);
    if (drum) support = drum;
    if (prev && prev.lead === lead && prev.support === support && prev.look.origin === look.origin) look = { origin: ORIGIN[(i + 1) % ORIGIN.length], turn: -look.turn };
    // two hues a scene, from a designer's colour pairs (strong, saturated, never the olive and khaki an even walk round the wheel
    // lands on); calm scenes pair two neighbours, hot ones two opposites; the song's seed picks where the walk starts
    const P = hot ? HOT : CALM, pal = P[(Math.floor(seed * P.length) + i) % P.length].slice();
    // a scene where nothing but a one-off plays (silence, a tail) has no lead: it stays dark but for its accents
    if (!lead) { lead = null; support = null }
    const draw = lead ? [lead] : []; if (support) draw.push(support);
    for (const id of [lead, support]) if (id && byId[id + '-echo']) draw.push(id + '-echo');
    for (const e of els) if (ACCENT[e.id]) draw.push(e.id);
    Object.assign(sc, { n: i, lead, support, draw, pal, look, hot, calm, peak: !!s.peak, level: s.level ?? .5 });
    prev = sc;
  });
  // a fill: where the lead rests a bar or more after its last hit's beat inside a scene (a snare roll before the next phrase),
  // the sound that plays in the gap takes the room for that gap alone, in the scene's answering colour; the scene resumes after
  // it. The room is never dark while the music is busy (Infohazard 3:32: the kick rests 1.7 s under a snare roll, the room went black)
  // at most one fill in any four bars: a lead that rests every other bar keeps the room (the rest is darkness, chosen), it is
  // not handed back and forth every two seconds
  const out = []; let lastFill = -1e9;
  for (const sc of scenes) {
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
      const who = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0]; if (!who || cnt[who] < 3 || g0 - lastFill < 4 * barLen) continue;
      lastFill = g1;
      if (g0 > from) out.push({ ...sc, t0: +from.toFixed(3), t1: +g0.toFixed(3) });
      out.push({ ...sc, t0: +g0.toFixed(3), t1: +g1.toFixed(3), fill: 1, lead: who, support: null, pal: [sc.pal[1], sc.pal[0]],
        draw: [who, ...(byId[who + '-echo'] ? [who + '-echo'] : []), ...els.filter(e => ACCENT[e.id]).map(e => e.id)] });
      from = g1 }
    if (sc.t1 - from > .05) out.push(from === sc.t0 ? sc : { ...sc, t0: +from.toFixed(3) });
  }
  // a build: while a riser sounds (a long sweep into the drop) it is the support; the scene's own support stays dark under it
  const ris = (byId.riser ? byId.riser.events : []).filter(x => x[1] >= barLen).map(x => [x[0], x[0] + x[1]]);
  if (!ris.length) return out;
  const res = [];
  for (const sc of out) { let from = sc.t0;
    for (const [r0, r1] of ris) { const a = Math.max(r0, from), b = Math.min(r1, sc.t1); if (b - a < .05 || !sc.support) continue;
      if (a > from) res.push({ ...sc, t0: +from.toFixed(3), t1: +a.toFixed(3) });
      res.push({ ...sc, t0: +a.toFixed(3), t1: +b.toFixed(3), build: 1, support: null, draw: sc.draw.filter(x => x !== sc.support && x !== sc.support + '-echo') }); from = b }
    if (sc.t1 - from > .05) res.push(from === sc.t0 ? sc : { ...sc, t0: +from.toFixed(3) }) }
  return res;
}

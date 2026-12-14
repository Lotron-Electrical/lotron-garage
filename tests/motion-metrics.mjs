// How each figure of a cue show moves, frame by frame, against the song's own clock (Lloyd 2026-12-14 14:27: "the patterns
// are not moving in time with the music they seem to be glitching back and forth"; 14:29 "We don't like jittering"; 14:57 "can't
// you look at how the animations are executing against the sound waves").
// trace(show, sheet, t0, t1) plays frame(t) at 60 fps and logs, per drawn element, its HEAD: the newest cue's place and size
// (x, y, R). A head that turns back on itself (this frame's step points against the last one) is a reversal. A reversal is in
// time only where the music turns it: on a beat line of the sheet's own grid or on an onset of the figure's own sound (within
// 2.5 frames) or in the beat after a scene line, and never twice inside one bar for that figure; any other is a glitch. A new cue born while the one before it is still drawn (a second ring while the first travels on) is a birth, not a
// step. The big hits (an impact, the lead ring or burst of a drop or the peak) are logged with their centre.
import { sceneOf } from '../mus/compose.js';
export const FPS = 60, NOISE = .004;
const beatGrid = sheet => { const out = [], per = sheet.per; for (let i = 0; i < sheet.bars.length; i++) { const b = sheet.bars[i], nb = i + 1 < sheet.bars.length ? sheet.bars[i + 1] : b + 4 * per;
  for (let k = 0; k < 4; k++) out.push(b + (nb - b) * k / 4) } return out };
const near = (G, t) => { let lo = 0, hi = G.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (G[m] < t) lo = m + 1; else hi = m } return Math.min(Math.abs(G[lo] - t), lo ? Math.abs(G[lo - 1] - t) : 1e9) };
// the figure's head: its newest cue (highest onset) and where it is drawn
// a cue under 5 % of full light is not seen, so it is not a head (a note's last glow is not a figure moving)
// (a cue still in its eased attack, the first RISE s after its onset, is the head already: it is the new note coming up, and the
// eye takes its place from the onset, not from the frame it passes 5 %)
const RISE = .1;
function heads(P, t) { const H = {}; for (const q of P) { if (q.k < .05 && !(t - q.t0 >= 0 && t - q.t0 < RISE)) continue; const h = H[q.el]; if (!h || q.t0 > h.t0) H[q.el] = q } return H }
export function trace(show, sheet, t0, t1) {
  const G = beatGrid(sheet), per = sheet.per, ons = {}; for (const e of sheet.elements) ons[e.id] = e.events.map(v => v[0]);
  // a new scene is a 'go' on the desk: a figure may turn round in the beat after a scene line (the phrase changed)
  const lines = show.scenes.map(sc => sc.t0), afterLine = t => { let lo = 0, hi = lines.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (lines[m] <= t) lo = m; else hi = m - 1 } return t - lines[lo] <= per + 1e-6 };
  const onAt = (el, t) => near(G, t) < 2.5 / FPS || (ons[el] && ons[el].length && near(ons[el], t) < 2.5 / FPS) || afterLine(t);
  const last = {}, dir = {}, rev = {}, big = [];
  // one direction per figure: every move it makes (a head travelling, a head jumping to the next cue, where the next shell is
  // born) is a step; a step against the one before is a reversal
  // the first cue of a figure in a new scene is the new look's first move, wherever the line fell: a figure that rests through
  // the line (its sound paused) turns at its first note after it, and that turn is the scene's 'go' too (15 Dec)
  const go = (el, d, t, newScene = false) => { if (Math.hypot(...d) <= NOISE) return; const p = dir[el];
    if (p && d[0] * p[0] + d[1] * p[1] + d[2] * p[2] < 0) (rev[el] ||= []).push({ t, on: onAt(el, t), cut: afterLine(t) || newScene }); dir[el] = d };
  for (let n = Math.ceil(t0 * FPS); n < t1 * FPS; n++) {
    const t = n / FPS; show.frame(t); const H = heads(show.S.prims, t);
    for (const el in H) { const q = H[el], s = [q.x, q.y, q.R || 0], L = last[el], d = L ? [s[0] - L.s[0], s[1] - L.s[1], s[2] - L.s[2]] : null;
      if (!L) {}
      else if (L.i === q.t0) go(el, d, t)                     // the same cue travelling
      else if (q.t0 < L.i) {}                                  // the newest note faded first: an older one is left, nothing moved
      // a new shell born while the last one travels on, or once that one has all but faded: where it is born is the step, its
      // size starts again (a ring cut off while still bright is a snap back, and counts in full below)
      else { const ns = sceneOf(show.scenes, q.t0) !== sceneOf(show.scenes, L.i);
        if (L.k < .15 || show.S.prims.some(x => x.el === el && x.t0 === L.i)) go(el, [d[0], d[1], 0], t, ns)
        else go(el, d, t, ns) }                                       // the next cue took the head and the old one is gone: the eye sees it jump
      last[el] = { i: q.t0, s, k: q.k };
      // the big hits: an impact, and the lead ring or burst of a drop or the peak, judged by the scene the cue started in
      const cs = show.scenes[sceneOf(show.scenes, q.t0)];
      if (q.f === 'impact-flash' || ((cs.peak || cs.hot) && q.role === 'lead' && (q.f === 'kick-frame' || q.f === 'snare-close'))) big.push({ t, el, f: q.f, x: q.x, y: q.y, k: q.k }) }
    for (const el in last) if (!H[el]) { delete last[el]; delete dir[el] } }
  // per figure: reversals off the beat and off its own sound, and two reversals inside one bar (a turn in the beat after a
  // scene line is the desk's 'go', a new look, so it never counts as the second of a pair)
  const out = {}; for (const el in rev) { const R = rev[el], off = R.filter(r => !r.on).length; let crowd = 0;
    for (let i = 1; i < R.length; i++) if (R[i].t - R[i - 1].t < per * 3.9 && !R[i].cut && !R[i - 1].cut) crowd++;
    out[el] = { reversals: R.length, offBeat: off, crowded: crowd, first: R.filter(r => !r.on).slice(0, 3).map(r => +r.t.toFixed(3)), crowdAt: R.filter((r, i) => i && r.t - R[i - 1].t < per * 3.9 && !r.cut && !R[i - 1].cut).slice(0, 6).map(r => +r.t.toFixed(3)) } }
  return { figures: out, big, secs: t1 - t0 };
}

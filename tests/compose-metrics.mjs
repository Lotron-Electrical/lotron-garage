// what the eye sees in one frame of a cue show (tests/compose.test.mjs): how many figures carry light, how much of the ceiling is lit, the lead's share
// Figures are counted per sound line: a line and its own echo are one figure (the echo is that line's reflection)
const GW = 20, GH = 23;
export const fig = eff => eff.replace(/^echo-/, 'stars-');
export function look(show, t) {
  show.frame(t); const P = show.S.prims, all = P.slice(), o = [0, 0, 0];
  const groups = {}; for (const q of all) (groups[fig(q.eff)] ||= []).push(q);
  const tot = new Float32Array(GW * GH), per = {};
  for (const g in groups) { P.length = 0; P.push(...groups[g]); let s = 0;
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) { const u = (i + .5) / (GW / 2) - 1, v = (j + .5) / (GH / 2) - 1; show.add(u, v, o); const l = Math.min(2, o[0]) + Math.min(2, o[1]) + Math.min(2, o[2]); tot[j * GW + i] += l; s += l }
    per[g] = s }
  P.length = 0; P.push(...all);
  const T = tot.reduce((a, b) => a + b, 0), vals = Object.values(per);
  return { figures: vals.filter(s => s > .04 * T && s > 2).length, lit: tot.filter(x => x > .15).length / tot.length, share: T > 2 ? Math.max(...vals) / T : 1, light: T / tot.length, per };
}

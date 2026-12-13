// Phone version of every A3 sheet. Request 2026-12-14 05:29 (via Joe): sheet 1 shown on Lloyd's phone came out with its
// smallest text at 1.5 dp (min 12), because the A3 print sheet was the only output and a phone shrinks it to 340 dp wide.
// The print sheets stay as they are. From the same sheet register (every text with its box and font size, svg.mjs) this
// cuts each sheet into panels small enough that the smallest text inside a panel reads at TARGET_DP or more when the
// panel fills the phone's picture width. check.mjs fails any panel under GATE_DP and any sheet text left out of every panel.
import { A3 } from './svg.mjs';

export const STAGE_DP = 340;     // picture width on his phone: 360 dp screen less the viewer's sides (voice-claude verify.py)
export const GATE_DP = 12;       // the floor (verify.py MIN_TEXT_DP, Material caption)
export const TARGET_DP = 14;     // what panels are cut for: 2 dp of room over the floor for the OCR's reading of ink height
export const MAX_TALL = 2.4;     // panel height / width: verify.py allows 2 phone screens (425 dp each) at width-fit = 2.5
export const PAD = 1.5;          // mm added round each panel so a label on a cut line shows whole in one of the two panels
const PX = 720;                  // panel picture width (2 px a dp)

const hit = (t, r) => t.x0 < r.x + r.w && t.x1 > r.x && t.y0 < r.y + r.h && t.y1 > r.y;
const sizeOf = t => t.size || (t.y1 - t.y0) / 1.02;
export const dpOf = (size, w) => size * STAGE_DP / w;

// Recursive cut: a region is a panel once its width (with pad) shows its smallest text at TARGET_DP and it is not taller
// than MAX_TALL widths; otherwise it is cut in two along the line, near the middle, that crosses the fewest texts.
export function panels(reg, target = TARGET_DP) {
  const T = reg.texts, m = A3.m, out = [];
  // k pieces along an axis, each cut nudged (up to 20 % of a piece) to cross the fewest texts
  const cut = (r, axis, k) => {
    const L = axis === 'x' ? r.w : r.h, o = axis === 'x' ? r.x : r.y, step = L / k, cs = [o];
    for (let i = 1; i < k; i++) { let best = null;
      for (let f = -.2; f <= .2001; f += .025) { const c = o + step * (i + f);
        const n = T.filter(t => hit(t, r) && (axis === 'x' ? t.x0 < c && t.x1 > c : t.y0 < c && t.y1 > c)).length, score = n * 10 + Math.abs(f);
        if (!best || score < best.score) best = { c, score } }
      cs.push(best.c) }
    cs.push(o + L);
    return cs.slice(1).map((c, i) => axis === 'x' ? { x: cs[i], y: r.y, w: c - cs[i], h: r.h } : { x: r.x, y: cs[i], w: r.w, h: c - cs[i] });
  };
  const go = (r, depth) => {
    const ts = T.filter(t => hit(t, r)); if (!ts.length) return;           // nothing to read here: the key map shows it
    const s = Math.min(...ts.map(sizeOf)), wMax = s * STAGE_DP / target - 2 * PAD;
    if (depth > 14) throw new Error(`phone: sheet ${reg.title.no} will not split (text ${s} mm)`);
    if (r.w > wMax) return cut(r, 'x', Math.ceil(r.w / wMax)).forEach(q => go(q, depth + 1));
    if (r.h + 2 * PAD > MAX_TALL * (r.w + 2 * PAD)) return cut(r, 'y', Math.ceil((r.h + 2 * PAD) / (MAX_TALL * (r.w + 2 * PAD)))).forEach(q => go(q, depth + 1));
    // shrink to what is in it (texts plus the region's own lines stay inside r), then pad
    const x0 = Math.max(r.x, Math.min(...ts.map(t => t.x0))), x1 = Math.min(r.x + r.w, Math.max(...ts.map(t => t.x1)));
    const y0 = Math.max(r.y, Math.min(...ts.map(t => t.y0))), y1 = Math.min(r.y + r.h, Math.max(...ts.map(t => t.y1)));
    const w = Math.max(x1 - x0, (y1 - y0) / MAX_TALL, 8) + 2 * PAD, h = y1 - y0 + 2 * PAD;
    const cx = (x0 + x1) / 2, p = { x: cx - w / 2, y: y0 - PAD, w, h };
    const inP = T.filter(t => hit(t, p)); p.min = Math.min(...inP.map(sizeOf)); p.dp = dpOf(p.min, p.w);
    if (p.dp < target - 1e-9) {                                             // padding pulled in a smaller text: cut again
      if (r.w > 4 * PAD) return cut(r, 'x', 2).forEach(q => go(q, depth + 1));
    }
    out.push(p);
  };
  go({ x: m, y: m, w: A3.w - 2 * m, h: A3.h - 2 * m }, 0);
  return out.map((p, i) => ({ n: i + 1, x: r3(p.x), y: r3(p.y), w: r3(p.w), h: r3(p.h), min: p.min, dp: r3(p.dp), px: [PX, Math.round(PX * p.h / p.w)] }));
}
const r3 = v => Math.round(v * 1000) / 1000;

// The phone check (gate): every panel shows its smallest text at GATE_DP or more; every sheet text is in a panel;
// no panel is taller than the viewer allows. Run on the plain A3 sheet too, to show it is what failed on his phone.
export function phoneChecks(reg, ps) {
  const S = 'S0' + reg.title.no, out = [], P = (rule, ok, why = '') => out.push({ rule, where: S + ' phone', ok, why });
  P('has a phone version', ps.length > 0, ps.length ? `${ps.length} panels` : 'no panels: the A3 sheet is the only output');
  const small = ps.filter(p => { const ts = reg.texts.filter(t => hit(t, p)); return ts.length && dpOf(Math.min(...ts.map(sizeOf)), p.w) < GATE_DP - 1e-9 });
  P(`smallest text on a phone panel at ${GATE_DP} dp or more`, !small.length, small.slice(0, 3).map(p => `panel ${p.n} ${dpOf(p.min, p.w).toFixed(1)} dp`).join('; '));
  const lost = reg.texts.filter(t => !ps.some(p => hit(t, p))).map(t => t.s);
  P('every sheet text is on a phone panel', !lost.length, lost.slice(0, 4).join('; '));
  const tall = ps.filter(p => p.h > 2.5 * p.w); P('no phone panel over 2 screens tall', !tall.length, tall.map(p => 'panel ' + p.n).join(' '));
  return out;
}
// The whole A3 sheet as one picture at phone width: what was dropped at 05:29. Its smallest text in dp.
export const wholeSheetDp = reg => dpOf(Math.min(...reg.texts.map(sizeOf)), A3.w);

// One panel as an SVG: the sheet cropped to the panel (viewBox), drawn PX wide.
export function panelSvg(svg, p) {
  return svg.replace(/^<svg[^>]*>/, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${p.x} ${p.y} ${p.w} ${p.h}" width="${p.px[0]}" height="${p.px[1]}" font-family="Arial, Helvetica, sans-serif">`);
}

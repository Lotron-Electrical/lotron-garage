// Phone version of every A3 sheet. Request 2026-12-14 05:29 (via Joe): sheet 1 shown on Lloyd's phone came out with its
// smallest text at 1.5 dp (min 12), because the A3 print sheet was the only output and a phone shrinks it to 340 dp wide.
// The print sheets stay as they are. From the same sheet register (every text with its box and font size, svg.mjs) this
// cuts each sheet into panels small enough that the smallest text inside a panel reads at TARGET_DP or more when the
// panel fills the phone's picture width. check.mjs fails any panel under GATE_DP and any sheet text left out of every panel.
import { A3 } from './svg.mjs';

export const STAGE_DP = 340;     // picture width on his phone: 360 dp screen less the viewer's sides (voice-claude verify.py)
export const GATE_DP = 12;       // the floor (verify.py MIN_TEXT_DP, Material caption)
export const TARGET_DP = 14;     // what panels are cut for: 2 dp of room over the floor for the OCR's reading of ink height
export const PAD = 1.5;          // mm added round each panel so a label on a cut line shows whole in one of the two panels
const PX = 720;                  // panel picture width (2 px a dp)

const hit = (t, r) => t.x0 < r.x + r.w && t.x1 > r.x && t.y0 < r.y + r.h && t.y1 > r.y;
const sizeOf = t => t.size || (t.y1 - t.y0) / 1.02;
export const dpOf = (size, w) => size * STAGE_DP / w;

// A plain grid, read row by row like a page: every panel the same size on a sheet, its width set by the sheet's smallest
// text (shown at TARGET_DP when the panel fills the phone's width) and its height SCREEN x width, the shape of the drawing
// area on a phone, so a panel is one screen with no scrolling. Neighbours overlap by 2 x PAD so a label on a cut line shows
// whole in one of them. Cells with no text are left out (the map still shows the whole sheet). An earlier cut-and-shrink
// version gave panels down to 8 mm wide and a map nobody could follow (shot S01-map, 06:13).
export const SCREEN = 1.8;       // drawing area height / width on a phone (360 x 780 dp less the two 57 dp bars)
export function panels(reg, target = TARGET_DP) {
  const T = reg.texts, m = A3.m, s = Math.min(...T.map(sizeOf)), w = s * STAGE_DP / target, h = w * SCREEN, sx = w - 2 * PAD, sy = h - 2 * PAD;
  const x0 = Math.max(m, Math.min(...T.map(t => t.x0))), x1 = Math.min(A3.w - m, Math.max(...T.map(t => t.x1)));
  const y0 = Math.max(m, Math.min(...T.map(t => t.y0))), y1 = Math.min(A3.h - m, Math.max(...T.map(t => t.y1)));
  const cols = Math.max(1, Math.ceil((x1 - x0 - 2 * PAD) / sx)), rows = Math.max(1, Math.ceil((y1 - y0 - 2 * PAD) / sy));
  const gx = (x0 + x1) / 2 - (cols * sx + 2 * PAD) / 2, gy = (y0 + y1) / 2 - (rows * sy + 2 * PAD) / 2, out = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const p = { x: gx + c * sx, y: gy + r * sy, w, h }, ts = T.filter(t => hit(t, p));
    if (!ts.length) continue; p.min = Math.min(...ts.map(sizeOf)); p.dp = dpOf(p.min, w); p.row = r + 1; p.col = c + 1; out.push(p) }
  return out.map((p, i) => ({ n: i + 1, x: r3(p.x), y: r3(p.y), w: r3(p.w), h: r3(p.h), row: p.row, col: p.col, min: p.min, dp: r3(p.dp), px: [PX, Math.round(PX * p.h / p.w)] }));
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

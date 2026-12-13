// A3 drawing sheet in millimetres. Every text, dimension and view it draws is also recorded (sheet.reg), so check.mjs can
// prove: no text overlaps another, nothing sits outside the border, every dimension's printed value equals its drawn
// length at the view's scale, and every view title states the scale it was drawn at.
export const A3 = { w: 420, h: 297, m: 10 };
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const CHW = .56;   // text width per character, x font size (Arial/Helvetica average incl. digits, measured on caps-heavy labels)
export class Sheet {
  constructor(no, title, total) { this.no = no; this.title = title; this.total = total; this.el = []; this.reg = { texts: [], dims: [], views: [] } }
  add(s) { this.el.push(s) }
  line(x1, y1, x2, y2, w = .25, c = '#000', dash) { this.add(`<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="${c}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`) }
  poly(pts, w = .25, c = '#000', dash, fill = 'none') { this.add(`<polyline points="${pts.map(p => f(p[0]) + ',' + f(p[1])).join(' ')}" fill="${fill}" stroke="${c}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`) }
  rect(x, y, w, h, sw = .25, c = '#000', fill = 'none', dash) { this.add(`<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${fill}" stroke="${c}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`) }
  circle(x, y, r, fill = '#000', sw = 0, c = 'none') { this.add(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${fill}"${sw ? ` stroke="${c}" stroke-width="${sw}"` : ''}/>`) }
  box(x, y, w, h) { return { x0: x, y0: y, x1: x + w, y1: y + h } }
  // text: anchor start|middle|end, baseline at y; records its box
  text(x, y, s, size = 2.5, anchor = 'start', opt = {}) {
    s = String(s); const w = s.length * size * CHW, x0 = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x;
    const b = { x0, y0: y - size * .8, x1: x0 + w, y1: y + size * .22, s, size, sheet: this.no, ignore: !!opt.ignore };
    if (!opt.noreg) this.reg.texts.push(b);
    this.add(`<text x="${f(x)}" y="${f(y)}" font-size="${f(size)}" text-anchor="${anchor}"${opt.bold ? ' font-weight="700"' : ''}${opt.fill ? ` fill="${opt.fill}"` : ''}>${esc(s)}</text>`);
    return b;
  }
  free(b, pad = .3) { return !this.reg.texts.some(t => !t.ignore && b.x0 - pad < t.x1 && b.x1 + pad > t.x0 && b.y0 - pad < t.y1 && b.y1 + pad > t.y0) }
  // first free spot among candidate [x, y, anchor]; draws a leader from (lx, ly) when the label moved off it
  label(cands, s, size, lx, ly, c = '#000') {
    for (const [x, y, a] of cands) {
      const w = s.length * size * CHW, x0 = a === 'middle' ? x - w / 2 : a === 'end' ? x - w : x, b = { x0, y0: y - size * .8, x1: x0 + w, y1: y + size * .22 };
      if (this.free(b) && b.x0 > A3.m + 1 && b.x1 < A3.w - A3.m - 1) { if (lx != null && Math.hypot(x - lx, y - ly) > 2.5) this.line(lx, ly, a === 'end' ? b.x1 : a === 'start' ? b.x0 : x, y - size * .3, .13, c); return this.text(x, y, s, size, a, { fill: c }) }
    }
    return null;
  }
  // linear dimension between two points on a view drawn at 1:scale (mm on paper); value = true length in mm
  dim(p1, p2, off, scale, value, size = 2.2) {
    const [x1, y1] = p1, [x2, y2] = p2, L = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / L, uy = (y2 - y1) / L, nx = -uy * off, ny = ux * off, g = Math.sign(off) * .8;
    const a = [x1 + nx, y1 + ny], b = [x2 + nx, y2 + ny];
    this.line(x1 + Math.sign(off) * -uy * .8, y1 + Math.sign(off) * ux * .8, a[0] - uy * g, a[1] + ux * g, .13);
    this.line(x2 + Math.sign(off) * -uy * .8, y2 + Math.sign(off) * ux * .8, b[0] - uy * g, b[1] + ux * g, .13);
    this.line(a[0], a[1], b[0], b[1], .13);
    for (const [p, s] of [[a, 1], [b, -1]]) this.poly([[p[0] + ux * s * 2 - uy * .6, p[1] + uy * s * 2 + ux * .6], p, [p[0] + ux * s * 2 + uy * .6, p[1] + uy * s * 2 - ux * .6]], .13, '#000', null, '#000');
    const label = String(Math.round(value)), mx = (a[0] + b[0]) / 2 + (-uy) * (Math.sign(off) * 1.2), my = (a[1] + b[1]) / 2 + ux * (Math.sign(off) * 1.2);
    const vert = Math.abs(uy) > .7;
    if (vert) { const w = label.length * size * CHW; this.reg.texts.push({ x0: mx - size, y0: my - w / 2, x1: mx + .3, y1: my + w / 2, s: label, size, sheet: this.no });
      this.add(`<text x="${f(mx)}" y="${f(my)}" font-size="${f(size)}" text-anchor="middle" transform="rotate(-90 ${f(mx)} ${f(my)})">${label}</text>`) }
    else this.text(mx, my + (Math.sign(off) > 0 ? size * .8 : 0), label, size, 'middle');
    this.reg.dims.push({ p1, p2, scale, value: Math.round(value), label });
  }
  textV(x, y, s, size = 1.6, fill) {   // reads bottom to top, centred on (x, y); registered for the overlap check
    const w = String(s).length * size * CHW; this.reg.texts.push({ x0: x - size * .8, y0: y - w / 2, x1: x + size * .25, y1: y + w / 2, s, size, sheet: this.no });
    this.add(`<text x="${f(x)}" y="${f(y)}" font-size="${f(size)}" text-anchor="middle"${fill ? ` fill="${fill}"` : ''} transform="rotate(-90 ${f(x)} ${f(y)})">${esc(s)}</text>`) }
  view(x, y, title, scale) { this.reg.views.push({ title, scale, x, y }); return this.text(x, y, `${title}, ${scale ? 'SCALE 1 : ' + scale : 'NOT TO SCALE'}`, 3, 'start', { bold: true }) }
  frame(meta) {
    const { w, h, m } = A3; this.rect(m, m, w - 2 * m, h - 2 * m, .5);
    const tw = 170, th = 45, x = w - m - tw, y = h - m - th; this.rect(x, y, tw, th, .35); this.reg.tb = { x, y, w: tw, h: th, from: this.reg.texts.length };
    const row = (yy, k, v, xx = x + 2, sz = 2.4) => { this.text(xx, yy, k, 1.8, 'start', { fill: '#555' }); this.text(xx, yy + 3.2, v, sz) };
    this.line(x, y + 11, x + tw, y + 11, .2); this.line(x, y + 22, x + tw, y + 22, .2);
    row(y + 3, 'COMPANY', 'Lotron Electrical'); row(y + 3, 'PROJECT', 'Garage lighting, wiring set', x + 50);
    row(y + 14, 'TITLE', this.title, x + 2, 2.6);
    row(y + 25, 'DRAWING', `LG-W-${String(this.no).padStart(2, '0')}`); row(y + 25, 'REV', meta.rev, x + 32); row(y + 25, 'DATE', meta.date, x + 46);
    row(y + 25, 'SCALE', meta.scale, x + 72); row(y + 25, 'UNITS', 'mm', x + 104); row(y + 25, 'SHEET', `${this.no} / ${this.total}`, x + 120); row(y + 25, 'VIEWS', meta.proj || 'Third angle', x + 140);
    this.line(x, y + 33, x + tw, y + 33, .2);
    row(y + 36, 'DRAWN', 'Lotron'); row(y + 36, 'CHECKED', 'Blind review, Codex', x + 24); row(y + 36, 'APPROVED', 'Not yet', x + 62); row(y + 36, 'REVISIONS', meta.change, x + 84, 1.8);
    this.reg.title = { no: this.no, total: this.total, rev: meta.rev, scale: meta.scale, change: meta.change };
  }
  svg() { return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${A3.w} ${A3.h}" width="${A3.w}mm" height="${A3.h}mm" font-family="Arial, Helvetica, sans-serif"><style>text{paint-order:stroke;stroke:#fff;stroke-width:.45px;stroke-linejoin:round}</style><rect width="${A3.w}" height="${A3.h}" fill="#fff"/>\n${this.el.join('\n')}\n</svg>\n` }
}
function f(v) { return (Math.round(v * 100) / 100).toString() }

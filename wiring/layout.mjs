// What goes in each enclosure, row by row on the mounting plate, and the full parts + fixings list.
// Sizes: datasheets in parts.json / the engine's PWR (OCTO 77.9 mm on the rail, SDR-480 85.5, fuse 18, isolator 36).
// Plate: the engine's own rule, usable rail = plate width less 100 mm, rows 160 mm apart (index.html PWR.encl).
import { r2, boxes as boxRow } from './calc.mjs';
export const SZ = { octo: { w: 77.9, h: 100.5 }, sdr: { w: 85.5, h: 125.2 }, fuse: { w: 18, h: 81 }, iso: { w: 36, h: 85 }, term: { w: 6.2, h: 47 },
  lrs: { w: 215, h: 115 }, hdr: { w: 17.5, h: 90 }, earth: { w: 4 * 6.2, h: 56 }, sw: { w: 22.5, h: 99 }, rowPitch: 160, band: 155, duct: 40 };
// maker's clearances, held here and not read from the sim, so this check stands on its own: SDR-480 install manual p1
// "5mm left and right, 40mm above and 20mm below" (row = 40 duct + 40 + 125.2 + 20); LRS-350 manual 10-15 cm to a heat source, so 100 mm all round (Codex 2026-12-14 #4: 175 left 60 mm).
export const CLR = { 48: { gap: 5, rowH: 225.2 }, 12: { gap: 100, rowH: 215 } };   // LRS: 115 tall + 100 to the next supply (the duct sits in that gap; a duct is not a heat source)

// first fit, in order, groups kept whole; returns rows or null when it does not fit
function fitRows(groups, rail, maxRows) {
  const rows = [];
  for (const g of groups) { const w = g.reduce((a, i) => a + i.w, 0); let r = rows.find(r => r.kind === g[0].row && r.used + w <= rail + 1e-9);
    if (!r) { r = { kind: g[0].row, used: 0, items: [] }; rows.push(r) } r.items.push(...g); r.used += w }
  return rows.length <= maxRows ? rows : null;
}
// rows on one plate: supplies in rows of their own (maker's side gap, row height with clearances and a duct), the rest in
// 160 mm DIN rows; first fit in order. Height used must stay inside the plate (box height less 100 mm, the engine's rule).
function plate(E, psuItems, dinGroups, P) {
  const uh = E.h * 1000 - 100, rows = [];
  for (const it of psuItems) { let r = rows.find(r => r.kind === 'psu' && r.used + it.w + P.gap <= E.rail + 1e-9); if (!r) rows.push(r = { kind: 'psu', used: 0, items: [], H: P.rowH }); r.items.push(it); r.used += it.w + P.gap }
  // a DIN group goes on a DIN row, else on the spare rail beside the supplies (past their side gap, rail added there), else a new row
  for (const g of dinGroups) { const w = g.reduce((a, i) => a + i.w, 0), hmax = Math.max(...g.map(i => i.h)); let r = rows.find(r => r.kind === 'din' && r.used + w <= E.rail + 1e-9) || rows.find(r => r.kind === 'psu' && hmax <= P.rowH - 40 - 20 && r.used + w <= E.rail + 1e-9); if (!r) rows.push(r = { kind: 'din', used: 0, items: [], H: SZ.rowPitch }); r.items.push(...g); r.used += w }
  const H = rows.reduce((a, r) => a + r.H, 0);
  return { rows, H, uh, ok: H <= uh + 1e-9 };
}
export function mainBoxes(o, D) {
  const E = D.E, P = { ...D.psu[48], ...CLR[48] }, per = D.per, psus = o.dBins.map((b, i) => ({ id: 'G' + (i + 1), I: b.I, feeds: b.items.filter(k => k < o.dsecs.length).map(k => o.dsecs[k]), octo: b.items.some(k => k >= o.dsecs.length) }));
  psus.forEach((p, i) => p.circ = Math.floor(i / per) + 1);
  const circ = Math.ceil(psus.length / per), boxes = [];
  let F = 0;
  // every OCTO the engine put on a 48 V supply gets its own fused feed from that supply (Codex 2026-12-14 #2: they were loaded
  // but never wired). Bin items past the dot feeds are, in order, the box OCTO then the ceiling OCTOs (calc.mjs dI).
  for (const [i, b] of o.dBins.entries()) for (const it of b.items.filter(k => k >= o.dsecs.length)) {
    const j = it - o.dsecs.length, n = j ? o.nodes[j - 1] : null, at = n ? n.at : null;
    psus[i].feeds.push({ octo: true, run: n ? n.id : 'OCTO', k: 1, n: 0, I: r2(D.ctl.W / 48 * 1000) / 1000, at, Lf: n ? (D.H - D.top) + Math.abs(at[0] - D.eq[0]) + Math.abs(at[1] - D.eq[1]) + D.tail : null });
  }
  // the OCTO lives in the box the sim measures every lead from (the row's middle, u = 0); a feeder is re-measured
  // from the box that really holds its supply, and re-sized at the same 2 % drop (blind review 2026-12-14, finding 3)
  const row = boxRow(D), kO = row.reduce((m, b, i) => Math.abs(b.u) < Math.abs(row[m].u) ? i : m, 0);
  const mhd = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]), along = D.eq[2][0] === 'x' ? u => [D.eq[0], D.eq[1] + u] : u => [D.eq[0] + u, D.eq[1]];
  for (let k = 0; k < D.nb; k++) {
    const cs = []; for (let c = 1; c <= circ; c++) if (Math.floor((c - 1) * D.nb / circ) === k) cs.push(c);
    const ps = psus.filter(p => cs.includes(p.circ)), feeds = ps.flatMap(p => p.feeds.map(s => ({ ...s, psu: p.id })));
    feeds.forEach(s => { s.fuse = 'F' + (++F); const at = along(row[k].u); if (s.octo && !s.at) { s.at = along(row[kO].u); s.Lf = .5 + Math.abs(row[kO].u); s.run = 'OCTO ' + String.fromCharCode(65 + kO) } s.Lf0 = s.Lf; s.Lf = r2(s.Lf - mhd([D.eq[0], D.eq[1]], s.at) + mhd(at, s.at)); let f; [s.csa, s.dv, f] = csaFor(D, s.I, s.Lf, 48); s.far = !!f || s.csa > D.csaMax });
    for (const p of ps) p.feeds = feeds.filter(s => s.psu === p.id);
    const din = [...(k === kO ? [[{ t: 'octo', id: 'OCTO', w: SZ.octo.w, h: SZ.octo.h }], ...(o.octTotal > D.ctl.chain ? [[{ t: 'sw', id: 'SW', w: SZ.sw.w, h: SZ.sw.h }, { t: 'hdr', id: 'G24', w: SZ.hdr.w, h: SZ.hdr.h }]] : [])] : []), [{ t: 'earth', id: 'E', w: SZ.earth.w, h: SZ.earth.h }], ...cs.map(c => [{ t: 'iso', id: 'Q' + c, w: SZ.iso.w, h: SZ.iso.h }]),
      ...feeds.map(s => [{ t: 'fuse', id: s.fuse, w: SZ.fuse.w, h: SZ.fuse.h }, { t: 'term', id: s.fuse + '-', w: SZ.term.w, h: SZ.term.h }])];
    const pl = plate(E, ps.map(p => ({ t: 'sdr', id: p.id, w: SZ.sdr.w, h: SZ.sdr.h })), din, P);
    const loss = ps.reduce((a, p) => a + p.I * 48 * (1 / P.eff - 1), 0) + (k === kO ? D.ctl.heat : 0);
    boxes.push({ id: String.fromCharCode(65 + k), model: E.n, sku: E.n.split(' ').pop(), w: E.w * 1000, h: E.h * 1000, d: E.d * 1000, rail: E.rail, ...pl, circ: cs, psus: ps, feeds, loss: r2(loss), octo: k === kO ? 1 : 0, u: row[k].u });
  }
  return { psus, boxes, circ };
}
// tape boxes: one per lit wall (calc.mjs). When one plate cannot hold it, a second box hangs beside it (50 mm apart, the
// engine's spacing), the OCTOs stay in the first so the 3 m leads measured from it hold, and feeds from a supply in the
// second box are lengthened by the step between the boxes and re-sized.
import { csaFor } from './calc.mjs';
export function tapeBoxes(o, D) {
  const P = { ...D.psu[12], ...CLR[12] }, per = Math.max(1, Math.floor(D.mains.cb * D.load / P.ain)), out = [];
  for (const t of o.tboxes) {
    let F = 0;
    const feeds = o.hsecs.filter(s => s.box === t.id).map(s => ({ ...s })), ps = t.bins.map((b, i) => ({ id: 'G' + (i + 1), I: b.I, feeds: b.items.filter(k => k < feeds.length).map(k => feeds[k]) }));
    ps.forEach(p => p.feeds.forEach(s => s.psu = p.id)); feeds.forEach(s => s.fuse = 'F' + (++F));
    const circ = Math.ceil(ps.length / per);
    ps.forEach((p, i) => p.circ = Math.floor(i / per) + 1);
    let res = null;
    for (let n = 1; n <= 3 && !res; n++) for (const E of D.encl) {
      const bx = [];
      for (let k = 0; k < n; k++) {
        const cs = []; for (let c = 1; c <= circ; c++) if ((c - 1) % n === k) cs.push(c);
        const myP = ps.filter(p => cs.includes(p.circ)), myF = myP.flatMap(p => p.feeds);
        const din = (k === 0 ? [...Array(t.oct)].map((_, j) => [{ t: 'octo', id: 'OCTO ' + (j + 1), w: SZ.octo.w, h: SZ.octo.h }]).concat([[{ t: 'hdr', id: 'G0', w: SZ.hdr.w, h: SZ.hdr.h }]]) : []).concat([[{ t: 'earth', id: 'E', w: SZ.earth.w, h: SZ.earth.h }]])
          .concat(cs.map(c => [{ t: 'iso', id: 'Q' + c, w: SZ.iso.w, h: SZ.iso.h }]))
          .concat(myF.map(s => [{ t: 'fuse', id: s.fuse, w: SZ.fuse.w, h: SZ.fuse.h }, { t: 'term', id: s.fuse + '-', w: SZ.term.w, h: SZ.term.h }]));
        bx.push({ k, cs, psus: myP, feeds: myF, ...plate(E, myP.map(p => ({ t: 'lrs', id: p.id, w: SZ.lrs.w, h: SZ.lrs.h })), din, P) });
      }
      if (bx.every(b => b.ok)) { res = { E, bx }; break }
    }
    if (!res) { out.push({ id: t.id, group: t.id, ok: false, rows: [], psus: ps, feeds, model: 'NONE FITS', w: 0, h: 0, d: 0 }); continue }
    const { E, bx } = res, step = E.w + .05;
    for (const b of bx) {
      const off = b.k === 0 ? 0 : (t.u < (t.wall === 'back' ? D.room.w : D.room.d) / 2 ? 1 : -1) * step * b.k;   // second box toward the wall's middle... or away from the nearer corner
      for (const s of b.feeds) if (off) { s.Lf = Math.round((s.Lf + Math.abs(off)) * 100) / 100; let f; [s.csa, s.dv, f] = csaFor(D, s.I, s.Lf, 12); s.far = !!f || s.csa > D.csaMax }
      const loss = b.psus.reduce((a, p) => a + p.I * 12 * (1 / P.eff - 1), 0) + (b.k === 0 ? t.oct * D.ctl.heat : 0);
      out.push({ id: b.k ? t.id + '.' + (b.k + 1) : t.id, group: t.id, k: b.k, off: r2(off), wall: t.wall, u: r2(t.u + off), model: E.n, sku: E.n.split(' ').pop(), w: E.w * 1000, h: E.h * 1000, d: E.d * 1000, rail: E.rail,
        rows: b.rows, H: b.H, uh: b.uh, ok: b.ok, circ: b.cs, psus: b.psus, feeds: b.feeds, oct: b.k === 0 ? t.oct : 0, ports: b.k === 0 ? t.ports : [], loss: r2(loss) });
    }
  }
  return out;
}
// sealed wall box temperature rise (DIN 57660-500 / IEC 60890 surface area method, wall mounted, k = 5.5 W/m2K for
// painted sheet steel: Rittal and Schneider ClimaSys guidance) at peak load
export function heatRise(lossW, wmm, hmm, dmm) { const W = wmm / 1000, H = hmm / 1000, Dd = dmm / 1000, A = 1.4 * W * (H + Dd) + 1.8 * Dd * H; return { A: r2(A), dT: r2(lossW / (5.5 * A)) } }

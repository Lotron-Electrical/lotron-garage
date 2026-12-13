// The seven A3 sheets. Plans and elevations at 1:50 (20 mm a metre), enclosure plates at 1:5; one-lines and tables NTS.
import { boxes as boxRow, boxSpan } from './calc.mjs';
import { Sheet } from './svg.mjs';
import { CLR } from './layout.mjs';
export const TOTAL = 7;
const COL = ['#d62728', '#1f77b4', '#2ca02c', '#9467bd', '#ff7f0e', '#17becf', '#8c564b', '#e377c2', '#7f7f7f', '#bcbd22'];
export const KCOL = { cove: '#b8860b', graze: '#c2185b', kick: '#00897b' };
export function sheets(D, B, K0) {
  const { o, M, T } = B, GW = D.room.w, GD = D.room.d, GH = D.room.h, out = [];
  const meta = scale => ({ rev: K0.REV, date: K0.DATE, scale, change: K0.CHANGE, proj: 'Third angle' });
  const lastBox = String.fromCharCode(64 + D.nb);
  // ---------- S01 ceiling plan 1:50 ----------
  {
    const s = new Sheet(1, 'Ceiling plan: dots, chains, controllers, cable routes', TOTAL), K = 20, X0 = 30, Y0 = 34;
    const P = ([x, z]) => [X0 + (x + GW / 2) * K, Y0 + (z + GD / 2) * K];
    s.view(X0, Y0 - 12, 'CEILING PLAN, VIEWED FROM ABOVE (NOT REFLECTED)', 50);
    s.rect(X0, Y0, GW * K, GD * K, .7);
    s.text(X0 + GW * K / 2, Y0 - 3, 'ROLLER DOOR', 2.2, 'middle');
    const rw = D.doors.roller.w; s.line(...P([-rw / 2, -GD / 2]), ...P([rw / 2, -GD / 2]), 1.4, '#fff'); s.line(...P([-rw / 2, -GD / 2]), ...P([rw / 2, -GD / 2]), .25, '#000', '2 1');
    const hd = D.doors.house; s.line(...P([GW / 2, hd.z0]), ...P([GW / 2, hd.z1]), 1.4, '#fff'); s.line(...P([GW / 2, hd.z0]), ...P([GW / 2, hd.z1]), .25, '#000', '2 1');
    { const [x, y] = P([GW / 2, (hd.z0 + hd.z1) / 2]); s.label([[x + 3, y + 1, 'start']], 'HOUSE DOOR', 2) }
    for (const h of o.hidden) { const off = { cove: .12, graze: .2, kick: .28 }[h.kind], n = h.wall === 'left' ? [1, 0] : h.wall === 'right' ? [-1, 0] : [0, -1];
      const a = [h.a[0] - n[0] * h.off + n[0] * off, h.a[1] - n[1] * h.off + n[1] * off], b = [h.b[0] - n[0] * h.off + n[0] * off, h.b[1] - n[1] * h.off + n[1] * off]; s.line(...P(a), ...P(b), .6, KCOL[h.kind]) }
    const dr = o.runs.filter(r => r.id[0] === 'D');
    dr.forEach((r, i) => { const c = COL[i % COL.length]; s.poly(r.pts.map(P), .12, c); for (const p of r.pts) s.circle(...P(p), .42, c) });
    for (const r of dr) for (const sc of r.secs) { const [x, y] = P(sc.at); s.rect(x - .6, y - .6, 1.2, 1.2, .15, '#000', '#000') }
    const route = (e, b) => e[2][0] === 'x' ? [[e[0], e[1]], [b[0], e[1]], [b[0], b[1]]] : [[e[0], e[1]], [e[0], b[1]], [b[0], b[1]]];
    M.boxes.forEach((b, bi) => { for (const f of b.feeds) if (f.at && !f.octo) s.poly(route([D.eq[0], D.eq[1] + b.u, D.eq[2]], f.at).map(q => P([q[0] - .04 - bi * .03, q[1] - .04])), .18, '#e65100') });   // each feeder leaves its own box (blind review 2)
    for (const b of M.boxes) for (const f of b.feeds) if (f.at && !f.octo) { const [x, y] = P(f.at); s.text(x - 1.2, y - 1.1, `${f.run}-${f.k}`, 1.3, 'end') }
    for (const r of dr) { const from = r.ctl === 'BOX' ? D.eq : [...o.nodes.find(n => n.id === r.ctl).at, D.eq[2]]; s.poly(route(from, r.start).map(q => P([q[0] + .04, q[1] + .04])), .3, '#1565c0') }
    for (const n of B.net) { const a = n.fromBox ? [D.eq[0], D.eq[1]] : (o.nodes.find(x => x.id === n.from) || {}).at, b = (o.nodes.find(x => x.id === n.to) || {}).at; if (a && b) s.poly(route([...a, D.eq[2]], b).map(P), .3, '#1565c0', '1.2 .8') }
    const bw = D.E.w * K, bd = D.E.d * K;
    boxRow(D).forEach((b, k) => { const [x, y] = P([D.eq[0], D.eq[1] + b.u]); s.rect(x - bd, y - bw / 2, bd, bw, .35, '#000', '#cfd0cb'); s.text(x - bd / 2, y + 1, String.fromCharCode(65 + k), 2.4, 'middle', { bold: true }) });
    for (const t of T) { const at = t.wall === 'left' ? [-GW / 2, t.u - GD / 2] : t.wall === 'right' ? [GW / 2, t.u - GD / 2] : [t.u - GW / 2, GD / 2], [x, y] = P(at), w = t.w / 1000 * K, d = t.d / 1000 * K;
      if (t.wall === 'back') s.rect(x - w / 2, y - d, w, d, .35, '#000', '#e0e0e0'); else s.rect(t.wall === 'left' ? x : x - d, y - w / 2, d, w, .35, '#000', '#e0e0e0');
      s.text(t.wall === 'back' ? x : t.wall === 'left' ? x + d / 2 : x - d / 2, y + (t.wall === 'back' ? -1.2 : 1), t.id, 2.2, 'middle', { bold: true }) }
    for (const n of o.nodes) { const [x, y] = P(n.at); s.rect(x - 1.6, y - 1.2, 3.2, 2.4, .3, '#000', '#ffeb3b'); s.label([[x - 3, y - 2.2, 'end'], [x - 3, y + 4.2, 'end'], [x - 12, y - 2.2, 'end'], [x - 12, y + 4.2, 'end']], n.id + ' OCTO', 2.2, x - 1.6, y) }
    dr.forEach((r, i) => { const [x, y] = P(r.start); s.label([[x - 4, y + 1, 'end'], [x - 4, y + 4.6, 'end'], [x - 4, y - 2.6, 'end'], [x - 20, y + 1, 'end'], [x - 20, y + 4.6, 'end'], [x - 20, y - 2.6, 'end']], `${r.id} ${r.lead.toFixed(2)} m`, 2, x, y, COL[i % COL.length]) });
    s.dim(P([-GW / 2, GD / 2]), P([GW / 2, GD / 2]), 8, 50, GW * 1000);
    s.dim(P([-GW / 2, -GD / 2]), P([-GW / 2, GD / 2]), 8, 50, GD * 1000);
    const sp = boxSpan(D); s.dim(P([GW / 2, -GD / 2]), P([GW / 2, sp.lo]), -14, 50, (sp.lo + GD / 2) * 1000);
    let ly = 40; const LX = 205, leg = (c, w, t, dash) => { s.line(LX, ly - .8, LX + 8, ly - .8, w, c, dash); s.text(LX + 10, ly, t, 2.2); ly += 4.6 };
    s.text(LX, 32, 'LEGEND', 2.6, 'start', { bold: true });
    leg('#d62728', .3, 'Dots, 150 mm pitch; the line is the data order'); leg('#1565c0', .3, 'SPI data, OCTO port to first dot (3 m max)'); leg('#1565c0', .3, 'Cat6 network, OCTO to OCTO', '1.2 .8');
    leg('#e65100', .2, '48 V feeders, box to each power injector'); { s.rect(LX + 3.1, ly - 1.7, 1.8, 1.8, .2, '#000', '#000'); s.text(LX + 10, ly, 'Power injector (feed point)', 2.2); ly += 4.6 } leg(KCOL.cove, .6, 'Cove strip (2686 mm up)'); leg(KCOL.graze, .6, 'Wall wash strip (2993 mm up)'); leg(KCOL.kick, .6, 'Floor glow strip (135 mm up)');
    ly += 2; s.text(LX, ly, 'NOTES', 2.6, 'start', { bold: true }); ly += 5;
    for (const n of [
      `1. ${D.dots} dots on a 150 mm grid in ${dr.length} chains. Setout table: right.`,
      '2. Run label = data cable from its OCTO to the first dot along the', '   route: up from the box, along the ceiling, + 0.5 m for the ends.',
      '3. Every chain is within 3 m (ENTTEC 73050 guide p7). Sheet 7 lists all.',
      `4. OCTOs ${o.nodes.map(n => n.id).join(', ')} sit above the plaster, an access panel under each.`,
      `5. Boxes A-${lastBox}: ceiling dots, 48 V (sheet 3). T1-T3: hidden lights, 12 V (sheet 4).`,
      '6. Feeders, data and network run square to the walls, 40 mm apart.',
      '7. Wall heights and box elevations: sheet 2. Cable sizes: sheets 5, 6.', '8. Injector tag D3-2 = run D3, feed 2, same as sheet 5.']) { s.text(LX, ly, n, 2.1); ly += 3.8 }
    // DETAIL 1 at 1:20: the box corner, where the leads, nodes and feeders crowd at 1:50
    { const K2 = 50, x0 = GW / 2 - 1.8, x1 = GW / 2, z0 = D.eq[1] - 1.25, z1 = D.eq[1] + .8, DX = 222, DY = 124;
      const cl = ([x, z]) => [Math.min(x1, Math.max(x0, x)), Math.min(z1, Math.max(z0, z))], Q = q => { const [x, z] = cl(q); return [DX + (x - x0) * K2, DY + (z - z0) * K2] }, inside = ([x, z]) => x >= x0 && x <= x1 && z >= z0 && z <= z1;
      const [cx0, cy0] = P([x0, z0]), [cx1, cy1] = P([x1, z1]); s.rect(cx0, cy0, cx1 - cx0, cy1 - cy0, .3, '#000', 'none', '2 1'); s.label([[cx0 - 2, cy0 + 3, 'end'], [cx0 - 2, cy1 - 1, 'end']], 'DETAIL 1', 2.2, cx0, cy0);
      s.view(DX, DY - 6, 'DETAIL 1, BOX CORNER', 20);
      s.rect(DX, DY, (x1 - x0) * K2, (z1 - z0) * K2, .3, '#000', 'none', '2 1');
      s.line(DX + (x1 - x0) * K2, DY, DX + (x1 - x0) * K2, DY + (z1 - z0) * K2, .7);
      dr.forEach((r, i) => { const c = COL[i % COL.length]; for (const p of r.pts) if (inside(p)) s.circle(...Q(p), .6, c) });
      for (const r of dr) for (const sc of r.secs) s.poly(route(D.eq, sc.at).map(q => Q([q[0] - .04, q[1] - .04])), .25, '#e65100');
      for (const r of dr) { const from = r.ctl === 'BOX' ? D.eq : [...o.nodes.find(n => n.id === r.ctl).at, D.eq[2]]; s.poly(route(from, r.start).map(q => Q([q[0] + .04, q[1] + .04])), .4, '#1565c0') }
      for (const n of B.net) { const a2 = n.fromBox ? [D.eq[0], D.eq[1]] : (o.nodes.find(x => x.id === n.from) || {}).at, b2 = (o.nodes.find(x => x.id === n.to) || {}).at; if (a2 && b2) s.poly(route([...a2, D.eq[2]], b2).map(q => Q([q[0] - .08, q[1] + .08])), .4, '#1565c0', '1.6 1') }
      boxRow(D).forEach((b, k) => { const [x, y] = Q([x1, D.eq[1] + b.u]), w = D.E.w * K2, d = D.E.d * K2; s.rect(x - d, y - w / 2, d, w, .35, '#000', '#cfd0cb'); s.text(x - d / 2, y + 1.2, String.fromCharCode(65 + k), 3, 'middle', { bold: true }) });
      for (const n of o.nodes) if (inside(n.at)) { const [x, y] = Q(n.at); s.rect(x - 4, y - 3, 8, 6, .3, '#000', '#ffeb3b'); s.text(x, y + 1, n.id, 2.4, 'middle', { bold: true }) }
      dr.forEach((r, i) => { if (!inside(r.start)) return; const [x, y] = Q(r.start); s.label([[DX - 3, y + 1, 'end'], [DX - 3, y + 4.5, 'end'], [DX - 3, y - 2.5, 'end'], [DX - 3, y + 8, 'end']], `${r.id} ${r.lead.toFixed(2)} m`, 2.2, x, y, COL[i % COL.length]) });
      s.dim([DX, DY + (z1 - z0) * K2], [DX + (x1 - x0) * K2, DY + (z1 - z0) * K2], 6, 20, (x1 - x0) * 1000);
      for (const r of dr) for (const sc of r.secs) if (inside(sc.at)) { const [x, y] = Q(sc.at); s.rect(x - .9, y - .9, 1.8, 1.8, .2, '#000', '#000') } }
    // setout: one origin, every position from it (blind review 2026-12-14, finding 1)
    { const [ox, oy] = P([-GW / 2, -GD / 2]); s.line(ox, oy, ox + 8, oy, .35); s.line(ox + 8, oy, ox + 6.5, oy - .8, .35); s.line(ox + 8, oy, ox + 6.5, oy + .8, .35);
      s.line(ox, oy, ox, oy + 8, .35); s.line(ox, oy + 8, ox - .8, oy + 6.5, .35); s.line(ox, oy + 8, ox + .8, oy + 6.5, .35); s.circle(ox, oy, .8, '#000');
      s.text(ox + 9, oy + 3.4, 'X', 2.2, 'start', { bold: true }); s.text(ox + 1.4, oy + 11, 'Y', 2.2, 'start', { bold: true });
      const SX = 318; let y = 124; const X = a => (a[0] + GW / 2).toFixed(3), Y = a => (a[1] + GD / 2).toFixed(3);
      s.text(SX, y - 6, 'SETOUT, METRES', 2.6, 'start', { bold: true }); s.text(SX, y - 2, 'X from the left wall, Y from the roller door wall', 1.8, 'start', { fill: '#555' }); y += 3;
      const t = (k, a, b) => { s.text(SX, y, k, 1.9); s.text(SX + 52, y, a, 1.9, 'end'); s.text(SX + 72, y, b, 1.9, 'end'); y += 3.4 };
      t('', 'X', 'Y'); const all = dr.flatMap(r => r.pts), x0 = Math.min(...all.map(p => p[0])), y0 = Math.min(...all.map(p => p[1])), x1 = Math.max(...all.map(p => p[0])), y1 = Math.max(...all.map(p => p[1]));
      t('First dot (corner nearest 0,0)', X([x0]), Y([0, y0])); t('Last dot (far corner)', X([x1]), Y([0, y1])); t('Dot pitch, both ways', '0.150', '0.150');
      for (const n of o.nodes) t(`${n.id} OCTO + access panel`, X(n.at), Y(n.at));
      boxRow(D).forEach((b, k) => t(`Box ${String.fromCharCode(65 + k)} centre, on the wall`, X([D.eq[0]]), Y([0, D.eq[1] + b.u])));
      for (const tb of T) { const at = tb.wall === 'left' ? [-GW / 2, tb.u - GD / 2] : tb.wall === 'right' ? [GW / 2, tb.u - GD / 2] : [tb.u - GW / 2, GD / 2]; t(`Box ${tb.id} centre, on the wall`, X(at), Y(at)) }
      t('Injectors: position of each on sheet 5', '', '') }
    s.frame(meta('AS SHOWN')); out.push(s);
  }
  // ---------- S02 wall elevations 1:50 ----------
  {
    const s = new Sheet(2, 'Wall elevations: enclosures, strips, cable rises', TOTAL), K = 20;
    const walls = [{ id: 'right', L: GD, title: 'RIGHT WALL, VIEWED FROM INSIDE', y: 16 }, { id: 'back', L: GW, title: 'END WALL, OPPOSITE THE ROLLER DOOR, VIEWED FROM INSIDE', y: 100 }, { id: 'left', L: GD, title: 'LEFT WALL, VIEWED FROM INSIDE', y: 184 }];
    for (const w of walls) {
      const X0 = 30, Y0 = w.y + 12, Hh = GH * K;
      // from inside: the right wall reads roller door (left of view) to back; the left wall reads back to roller door; the back wall reads left to right
      const U = u => w.id === 'left' ? X0 + (w.L - u) * K : X0 + u * K, Yv = y => Y0 + Hh - y * K;
      s.view(X0, w.y + 6, w.title, 50);
      s.rect(X0, Y0, w.L * K, Hh, .6);
      for (const h of o.hidden.filter(h => h.wall === w.id)) s.line(U(h.s0), Yv(h.y), U(h.s1), Yv(h.y), .7, KCOL[h.kind]);
      { const wallOf = a => a[0] > GW / 2 - .2 ? 'right' : a[0] < -GW / 2 + .2 ? 'left' : 'back', uOf = a => wallOf(a) === 'back' ? a[0] + GW / 2 : a[1] + GD / 2, seen = {};   // feed points and run tags (blind review 1)
        for (const t of T) for (const p of t.psus) for (const f of p.feeds) { if (wallOf(f.at) !== w.id) continue; const x = U(uOf(f.at)), y = Yv(f.y); s.rect(x - .7, y - .7, 1.4, 1.4, .15, '#000', '#000');
          const key = x.toFixed(1) + '@' + y.toFixed(1); (seen[key] = seen[key] || { x, y, up: f.y > 1.5, ids: new Set() }).ids.add(f.run) }
        for (const g of Object.values(seen)) s.text(g.x + 1.4, g.y + (g.up ? 3.4 : -1.6), [...g.ids].join(' '), 1.6, 'start') }
      if (w.id === 'right') { const z0 = D.doors.house.z0 + GD / 2, z1 = D.doors.house.z1 + GD / 2; s.rect(U(z0), Yv(2.04), (z1 - z0) * K, 2.04 * K, .35, '#000', 'none', '1.5 .8'); s.label([[U((z0 + z1) / 2), Yv(1.0), 'middle']], 'DOOR', 2) }
      const on = [];
      if ((D.eq[2] === 'x+' && w.id === 'right') || (D.eq[2] === 'x-' && w.id === 'left')) boxRow(D).forEach((b, k) => on.push({ id: String.fromCharCode(65 + k), u: D.eq[1] + b.u + GD / 2, w: D.E.w, h: D.E.h, y: D.boxY }));
      for (const t of T.filter(t => t.wall === w.id)) on.push({ id: t.id, u: t.u, w: t.w / 1000, h: t.h / 1000, y: D.boxY });
      for (const b of on) { const xl = Math.min(U(b.u - b.w / 2), U(b.u + b.w / 2)); s.rect(xl, Yv(b.y + b.h / 2), b.w * K, b.h * K, .35, '#000', b.id.length === 1 ? '#cfd0cb' : '#e0e0e0'); s.text(U(b.u), Yv(b.y) + 1, b.id, 2.4, 'middle', { bold: true });
        s.line(U(b.u), Yv(b.y + b.h / 2), U(b.u), Yv(GH), .3, '#1565c0', '1 .6') }
      s.dim([X0, Y0 + Hh], [X0 + w.L * K, Y0 + Hh], 7, 50, w.L * 1000);
      s.dim([X0 + w.L * K, Y0 + Hh], [X0 + w.L * K, Y0], 8, 50, GH * 1000);
      if (on.length) { const b = on[0], x = Math.min(U(b.u - b.w / 2), U(b.u + b.w / 2)) - 2; s.dim([x, Y0 + Hh], [x, Yv(b.y)], 3, 50, b.y * 1000) }
      [...new Set(o.hidden.filter(h => h.wall === w.id).map(h => h.kind))].forEach((k, i) => { const h = o.hidden.find(x => x.wall === w.id && x.kind === k), x = X0 + w.L * K + 18 + i * 9; s.dim([x, Y0 + Hh], [x, Yv(h.y)], -3, 50, h.y * 1000) });
      if (w.id === 'right') { const z0 = D.doors.house.z0 + GD / 2, z1 = D.doors.house.z1 + GD / 2; s.dim([U(z0), Yv(2.25)], [U(z1), Yv(2.25)], 0, 50, (z1 - z0) * 1000) }   // door opening
      { const b = on.find(b => b.id.length === 1); if (b) s.dim([U(0), Yv(2.35)], [U(b.u), Yv(2.35)], 0, 50, b.u * 1000) }   // box A centre; B, C in the table
      for (const t of T.filter(t => t.wall === w.id)) s.dim([U(0), Yv(.3)], [U(t.u), Yv(.3)], w.id === 'left' ? 3.5 : -3.5, 50, t.u * 1000);   // from the roller door end on every side wall (end wall: from the left wall)
    }
    let ly = 40; const LX = 262; s.text(LX, 32, 'NOTES', 2.6, 'start', { bold: true });
    for (const n of ['1. Boxes hang with their centre 1500 mm', '   above the finished floor.', 'Wall names follow the sim: the right', '   wall holds the house door, on your left', '   as you walk in the roller door.', `2. Grey: dot boxes A-${lastBox}. Light grey: tape boxes.`, '3. Blue dashed: cables rise from the box top', '   into the ceiling.',
      '4. Strip heights to the strip, from the floor:', `   cove ${Math.round((GH - .32 + .006) * 1000)} (on the cove shelf), wall wash`, `   ${Math.round((GH - .007) * 1000)} (in the pelmet, facing down, 158 off`, '   the wall), floor glow 135 (in the plinth).', '5. The roller door wall carries no strip, no box.', '   End wall = the wall facing the roller door.',
      '6. Each tape box cuts its wall\'s strips in two;', '   each half is fed from the box end (sheet 6).', '7. Along-wall sizes run from the roller door end', '   (end wall: from its left end as drawn), to box', '   centres. Black squares: strip feed points, tag =', '   run (sheet 6).', '8. Floor glow past the house door (H7): power from', '   its own feed (sheet 6), data from the end of H13', '   over a 0.64 m join.', '', 'BOX CENTRES, mm from the roller door end', ...boxRow(D).map((b, k) => `   Box ${String.fromCharCode(65 + k)}: ${Math.round((D.eq[1] + b.u + GD / 2) * 1000)} on the ${D.eq[2] === 'x+' ? 'right' : 'left'} wall`), ...T.map(t => `   Box ${t.id}: ${Math.round(t.u * 1000)} on the ${t.wall === 'back' ? 'end' : t.wall} wall`), `   House door: ${Math.round((D.doors.house.z0 + GD / 2) * 1000)} to ${Math.round((D.doors.house.z1 + GD / 2) * 1000)}, right wall`]) { s.text(LX, ly, n, 2.1); ly += 3.8 }
    s.frame(meta('1 : 50')); out.push(s);
  }
  // ---------- S03 / S04 enclosure plates 1:5 ----------
  const boxSheet = (no, title, list, notes) => {
    const s = new Sheet(no, title, TOTAL), K = .2, gap = 12;
    list.forEach((b, i) => {
      const X0 = 14 + i * (b.w * K + gap), Y0 = 34, W = b.w * K, H = b.h * K, m = 50 * K;
      s.view(X0, Y0 - 12, `BOX ${b.id}, DOOR OFF`, 5);
      s.rect(X0, Y0, W, H, .6, '#000', '#f4f4f2'); s.rect(X0 + m * .6, Y0 + m * .6, W - m * 1.2, H - m * 1.2, .2, '#777');
      let y = Y0 + m;
      for (const r of b.rows) {
        let x = X0 + m; s.rect(X0 + m, y, W - 2 * m, 40 * K, .15, '#9e9e9e', '#e8e8e8');
        const iy = y + 40 * K + (r.kind === 'psu' ? 20 * K : 4 * K);
        for (const it of r.items) {
          const w = it.w * K, h = it.h * K, fill = { octo: '#ffeb3b', sdr: '#90caf9', lrs: '#90caf9', fuse: '#ffcc80', term: '#bdbdbd', iso: '#ef9a9a', hdr: '#a5d6a7', earth: '#c5e1a5', sw: '#b39ddb' }[it.t];
          s.rect(x, iy, w, h, .15, '#000', fill);
          const lab = /^(sdr|lrs|hdr)$/.test(it.t) ? `${b.id}-${it.id}` : it.t === 'fuse' ? `${b.id}-${it.id}` : it.t === 'term' ? '' : it.id;   // box prefix, as on sheets 5 and 6
          if (lab && w > 8) s.text(x + w / 2, iy + h / 2 + .7, lab, Math.min(2, w / lab.length / .62), 'middle');
          else if (lab) s.textV(x + w / 2 + .55, iy + h / 2, lab, Math.min(1.6, w * .42));
          x += w + (it.t === 'lrs' ? CLR[12].gap : it.t === 'sdr' ? CLR[48].gap : 0) * K;
        }
        y += r.H * K;
      }
      // glands in the top face (seen edge on): one per feeder, circuit and data cable (blind review finding 4)
      const gBot = b.feeds.filter(f => f.y !== undefined && f.y < 1).length, g25 = b.feeds.filter(f => f.csa > 2.5).length, gData = b.octo ? o.runs.filter(r => r.ctl === 'BOX').length + 2 : (b.oct ? (b.ports || []).length + 2 : 0), g20 = b.feeds.length - g25 - gBot + b.circ.length + gData;   // floor glow leaves through the bottom
      { const gl = [...Array(g25).fill(25), ...Array(g20).fill(20)], pitch = Math.min(5.6, (W - 4) / Math.max(1, gl.length)); gl.forEach((d, i) => s.rect(X0 + 2 + i * pitch, Y0 - 1.6, d * K * .9, 1.6, .12, '#000', '#9e9e9e')); b.gl = { g20, g25, gBot }; for (let i = 0; i < gBot; i++) s.rect(X0 + 2 + i * 5.6, Y0 + H, 20 * K * .9, 1.6, .12, '#000', '#9e9e9e') }
      if (b.fan) { s.rect(X0 - .8, Y0 + H * .62, 1.6, 120 * K, .2, '#000', '#ffffff'); s.textV(X0 + 2.2, Y0 + H * .62 + 60 * K, 'FAN, LOW', 1.6); s.rect(X0 + W - .8, Y0 + H * .12, 1.6, 120 * K, .2, '#000', '#ffffff'); s.textV(X0 + W - 1.4, Y0 + H * .12 + 60 * K, 'GRILLE, HIGH', 1.6) }
      s.dim([X0, Y0 + H], [X0 + W, Y0 + H], 6, 5, b.w);
      s.dim([X0 + W, Y0 + H], [X0 + W, Y0], 5, 5, b.h);
      let ty = Y0 + H + 14; const t = (k, v) => { s.text(X0, ty, k, 1.9, 'start', { fill: '#555' }); s.text(X0 + 24, ty, v, 1.9); ty += 3.3 };
      const fz = b.feeds.map(f => f.fuse.split('-').pop());
      t('Model', b.sku); t('Supplies', b.psus.map(p => p.id).join(' ') || '-'); t('Circuits', b.circ.map(c => 'Q' + c).join(' '));
      t('Fuses', b.feeds.length ? `${fz[0]} to ${fz[fz.length - 1]} (${b.feeds.length})` : '-');
      t('Glands, top', `${b.gl.g20} x M20${b.gl.g25 ? ', ' + b.gl.g25 + ' x M25' : ''}`); if (b.gl.gBot) t('Glands, bottom', `${b.gl.gBot} x M20, floor glow`); t('Plate used', `${Math.round(b.H)} of ${b.uh} mm`); t('Heat, peak', `${Math.round(b.loss)} W, +${b.heat.dT} K`); t('Filter fan', b.fan ? 'yes, sheet 7' : 'no');
    });
    let ly = 250; const LX = 166;
    s.text(LX, 244, 'KEY', 2.6, 'start', { bold: true });
    for (const [c, k] of [['#ffeb3b', 'OCTO MK3'], ['#90caf9', 'Supply'], ['#a5d6a7', 'OCTO supply'], ['#ffcc80', 'Fuse 10 A'], ['#bdbdbd', '0 V terminal'], ['#ef9a9a', 'Isolator'], ['#c5e1a5', 'Earth terminals'], ['#b39ddb', 'Network switch'], ['#e8e8e8', 'Duct 40 x 60']]) { s.rect(LX, ly - 2.2, 4, 2.6, .15, '#000', c); s.text(LX + 6, ly, k, 2.1); ly += 4 }
    let ny = 244; s.text(20, ny, 'NOTES', 2.6, 'start', { bold: true }); ny += 4.4;
    for (const n of notes) { s.text(20, ny, n, 2); ny += 3.6 }
    s.frame(meta('1 : 5')); out.push(s);
  };
  boxSheet(3, 'Ceiling dot enclosures: plate layout', M.boxes, ['1. Plate usable area = box less 50 mm each side; DIN rows 160 mm apart. DIN gear may share a supply row past its gap.',
    '2. SDR-480-48: 5 mm each side, 40 mm above, 20 mm below (Mean Well manual p1); a supply row is 225 mm with its duct.',
    '3. Supplies mount input terminals down (Mean Well manual p2). Cables enter by glands in the top face.',
    '4. Each feed: 10 A fuse on +, its 0 V on the grey terminal beside it. Numbers match sheet 5. Glands: grey tabs, top edge.']);
  boxSheet(4, 'Tape (hidden light) enclosures: plate layout', T, ['1. LRS-350-12 lies flat, 100 mm clear all round (Mean Well manual: 10-15 cm to a heat source); a row is 215 mm.',
    '2. The OCTOs in a tape box take 12 V from their own HDR-15-12, not from the strip supplies.',
    '3. Cove and wall wash cables leave through the top face; floor glow cables through the bottom.',
    '4. Fuse numbers are per box (T1-F1 ...), listed on sheet 6. Glands: grey tabs on the top and bottom edges.']);
  // ---------- S05 / S06 one-lines ----------
  const XY = a => `${(a[0] + GW / 2).toFixed(2)}, ${(a[1] + GD / 2).toFixed(2)}`;   // setout X, Y (sheet 1)
  const dest = f => { if (f.octo) return `${f.run} power, 5 W` + (f.run[0] === 'N' ? ` at ${XY(f.at)}` : ''); const run = o.runs.find(x => x.id === f.run); return run.id[0] === 'D' ? `${run.id} feed ${f.k}, ${f.n} dots, injector at ${XY(f.at)}` : `${run.id} ${run.what.split(',')[0].toLowerCase()}, ${f.len.toFixed(2)} m` };
  const single = (no, title, groups, notes, extra, vt) => { if (typeof extra === "string") [vt, extra] = [extra, null];
    const s = new Sheet(no, title, TOTAL); let y = 34; const C = [22, 50, 76, 100, 124, 162];
    s.view(22, 26, vt, 0);
    for (const [hdr, x] of [['CIRCUIT', C[0]], ['ISOLATOR', C[1]], ['SUPPLY', C[2]], ['FUSE', C[3]], ['FEEDER', C[4]], ['FEEDS', C[5]]]) s.text(x, y, hdr, 2, 'start', { bold: true });
    y += 4;
    for (const g of groups) for (const p of g.psus) {
      const y0 = y; s.text(C[0], y + 2.4, `${g.box} C${p.circ}`, 1.9); s.text(C[1], y + 2.4, `${g.box}-Q${p.circ}`, 1.9); s.text(C[2], y + 2.4, `${g.box}-${p.id}`, 1.9);
      for (const f of p.feeds) { s.text(C[3], y + 2.4, `${g.box}-${f.fuse.split('-').pop()}`, 1.9); s.text(C[4], y + 2.4, `${f.csa} mm² x ${f.Lf.toFixed(2)} m`, 1.9); s.text(C[5], y + 2.4, dest(f), 1.9); y += 3.3 }
      s.line(C[2] - 2, y0 + .6, C[2] - 2, y - .4, .3); y += 1.2;
    }
    if (extra) extra(s);
    let ny = 34; const LX = 262; s.text(LX, ny, 'NOTES', 2.6, 'start', { bold: true }); ny += 4.4;
    for (const n of notes) { s.text(LX, ny, n, 2); ny += 3.6 }
    s.frame(meta('NTS')); out.push(s);
  };
  single(5, 'Power schedule: ceiling dots, 48 V', M.boxes.map(b => ({ box: b.id, psus: b.psus.map(p => ({ ...p, feeds: b.feeds.filter(f => f.psu === p.id) })) })),
    [`1. ${M.circ} circuits of 10 A, 30 mA RCBO, up to 3`, '   supplies each: 10 A x 80 % / 2.5 A input = 3.', '2. Supplies loaded to 80 % (8 A of 10 A).', '3. Feeder size: drop on the feeder at most 2 % of', '   48 V; copper per IEC 60228.', '   Injector at X, Y = setout on sheet 1, metres.',
     '4. Each feed ends at an ENTTEC 73023 injector.', `5. OCTO MK3 takes 5-60 V DC (ENTTEC 71522`, `   datasheet): box ${B.OB} and ${o.nodes.map(n => n.id).join(', ')} run off 48 V`, `   feeds here; tape box OCTOs off 12 V (sheet 4).`, '6. Mains lines are for the electrician to confirm', '   to AS/NZS 3000. Switchboard place: question 1.',
     `7. Peak input ${(B.dem.w48 / 1000).toFixed(1)} kW, ${B.dem.a48.toFixed(1)} A at 230 V (sim engine).`, `   Inrush ${B.dem.in48} A a supply (sim data): question 13.`,
     `8. 0 V BOND, ${B.bond.csa} mm²: ${B.bond.pairs.join(', ')}.`, '   One 0 V for each data run and its pixels.', `9. Box ${B.OB} OCTO is fed from box C: isolate C too.`, '   Chains fed from two boxes: isolate both.'], '48 V POWER SCHEDULE, ONE LINE PER FEED');
  single(6, 'Power schedule: hidden lights 12 V, and the network', T.map(t => ({ box: t.id, psus: t.psus.map(p => ({ ...p, circ: p.circ || 1 })) })),
    ['1. A tape feed every 4 m of strip (8PXA60: 4 m', '   a single feed at full white).', '2. Feeder drop at most 3 % of 12 V.', '3. Strip leads soldered at each feed (8PXA60 p2).', '4. Feeds of one strip from two supplies: cut', '   the strip +12 V between them (0 V stays).', `5. ${T.map(t => t.id).join(', ')} C1: 10 A, 30 mA RCBO each.`, `6. Peak input ${(B.dem.w12 / 1000).toFixed(1)} kW, ${B.dem.a12.toFixed(1)} A at 230 V.`, '7. Network: OCTO MK3 dual RJ45, daisy chained,',
     `   up to 8 a chain; ${B.octTotal} OCTOs = ${B.chains} chains${B.sw ? ', a switch' : ''}`, B.sw ? `   in box ${B.OB}.` : ''].filter(Boolean),
    s => { let y = 150; s.text(262, y, 'DATA NETWORK, Cat6', 2.4, 'start', { bold: true }); y += 4.4; s.text(262, y, `Show source (wiring page question 4) to box ${B.OB}${B.sw ? ' switch' : ''}`, 1.9); y += 3.4;
      for (const n of B.net) { s.text(262, y, `${n.from} to ${n.to}: ${n.L.toFixed(2)} m`, 1.9); y += 3.4 } }, '12 V POWER SCHEDULE AND NETWORK, ONE LINE PER FEED');
  // ---------- S07 runs and heat ----------
  {
    const s = new Sheet(7, 'SPI runs: 3 m check, and enclosure heat', TOTAL); let y = 34; const C = [22, 34, 88, 106, 124, 144, 162];
    s.view(22, 26, 'EVERY DATA RUN, OCTO PORT TO FIRST PIXEL', 0);
    for (const [h, x] of [['RUN', C[0]], ['WHAT', C[1]], ['PIXELS', C[2]], ['OCTO', C[3]], ['LEAD m', C[4]], ['LIMIT m', C[5]], ['RESULT', C[6]]]) s.text(x, y, h, 2, 'start', { bold: true });
    y += 4;
    for (const r of o.runs) { const ok = r.joined ? true : r.lead <= 3 + 1e-9, j = r.joined ? o.runs.find(q => q.id === r.joined).jumps.slice(-1)[0] : null;
      s.text(C[0], y, r.id, 1.9); s.text(C[1], y, r.what, 1.9); s.text(C[2], y, String(r.n), 1.9); s.text(C[3], y, r.joined ? 'via ' + r.joined : r.ctl === 'BOX' ? 'Box ' + B.OB : r.ctl, 1.9);
      s.text(C[4], y, r.joined ? 'join ' + j.toFixed(2) : r.lead.toFixed(2), 1.9); s.text(C[5], y, '3.00', 1.9); s.text(C[6], y, ok ? 'PASS' : 'FAIL', 1.9, 'start', { bold: !ok, fill: ok ? '#1b5e20' : '#b71c1c' }); y += 3.4 }
    let hy = 34; const HX = 206; s.text(HX, hy, 'ENCLOSURE HEAT AT PEAK (sealed box, IEC 60890 area method)', 2.2, 'start', { bold: true }); hy += 4.4;
    for (const [h, x] of [['BOX', HX], ['LOSS W', HX + 14], ['AREA m²', HX + 32], ['RISE K', HX + 52], ['INSIDE °C', HX + 70], ['FAN', HX + 92]]) s.text(x, hy, h, 1.9, 'start', { bold: true });
    hy += 3.8;
    for (const b of B.all) { s.text(HX, hy, b.id, 1.9); s.text(HX + 14, hy, String(Math.round(b.loss)), 1.9); s.text(HX + 32, hy, b.heat.A.toFixed(2), 1.9); s.text(HX + 52, hy, b.heat.dT.toFixed(1), 1.9); s.text(HX + 70, hy, (K0.AMBIENT + b.heat.dT).toFixed(1), 1.9); s.text(HX + 92, hy, b.fan ? 'YES' : 'no', 1.9); hy += 3.4 }
    hy += 4; for (const n of [`1. Garage air ${K0.AMBIENT} °C (assumed: open question 5, wiring page); supplies give full load to ${K0.PSU_DERATE} °C (Mean Well).`, '2. Loss = supply load x (1 / efficiency - 1) + OCTO heat (datasheets).', '3. A = 1.4 W (H + D) + 1.8 D H, wall mounted; k = 5.5 W/m²K: S3D is sheet steel.',
      '4. Rise = loss / (k A). Within 5 K of the limit: filter fan + grille (IP54).', '5. Lead = up or down from the box, along the route, + 0.5 m for the ends.', '6. A join is a strip fed over an interconnect (3 m max, ENTTEC p7).', ...(() => { const L = o.runs.filter(r => !r.joined).sort((p, q) => q.lead - p.lead)[0]; return [`7. Longest lead ${L.id} ${L.lead.toFixed(2)} m of 3.00: build to the setout, no detours.`] })(), '8. Ceiling framing unknown (wiring page question 3): find joists before setout.']) { s.text(HX, hy, n, 1.9); hy += 3.6 }
    s.frame(meta('NTS')); out.push(s);
  }
  return out;
}

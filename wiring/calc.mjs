// The garage wiring calculation, from the sim's own engine snapshot (design-garage.json, window.__power()).
// The ceiling dots come straight from the engine. The hidden-light tape (cove, wall wash, floor glow) is not in the
// engine (index.html pwCalc covers the ceiling only), so its runs are rebuilt here from hidBuild's own geometry
// (index.html hidBuild: walls, door gap, heights) and wired with the engine's bar rules (PWR.bar, PWR.psu[12]).
// Coordinates: metres, x right, z toward the house side (roller door on z-), y up; plan view looks down with z- at the top.
export const DOOR_HEAD = 2.1;   // house door head height above the floor, m: ASSUMED (the sim has no door height), question on the wiring page
export const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
const mh = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);

// smallest feeder keeping its drop inside the engine's feeder share (pwCsa in index.html)
export function csaFor(D, I, L, V) {
  const lim = D.vdF[V] * V; let o;
  for (const [s, r] of D.cu) { o = [s, 2 * I * L * r / 1000]; if (o[1] <= lim) return o }
  return [o[0], o[1], 1];
}
// first-fit decreasing at 80 % (the engine's pack())
export function pack(I, capA) {
  const bins = [];
  for (const x of I.map((v, i) => [v, i]).sort((p, q) => q[0] - p[0])) {
    const k = bins.findIndex(b => b.I + x[0] <= capA + 1e-9);
    if (k < 0) bins.push({ I: x[0], items: [x[1]] }); else { bins[k].I += x[0]; bins[k].items.push(x[1]) }
  }
  return bins;
}

// the enclosures: nb boxes side by side on the wall, centred on eq (pwDraw: bx = (k - (nb-1)/2) * (w + .05))
export function boxes(D) {
  const E = D.E, out = [];
  for (let k = 0; k < D.nb; k++) {
    const u = (k - (D.nb - 1) / 2) * (E.w + .05);
    out.push({ k, u, w: E.w, h: E.h, d: E.d, yc: D.boxY, y0: D.boxY - E.h / 2, y1: D.boxY + E.h / 2 });
  }
  return out;
}
// along-wall coordinate of the box centre and its span
export function boxSpan(D) {
  const b = boxes(D), c = D.eq[2][0] === 'x' ? D.eq[1] : D.eq[0];
  return { c, lo: c + b[0].u - D.E.w / 2, hi: c + b[b.length - 1].u + D.E.w / 2 };
}

// hidden light runs, the same spans hidBuild lays (index.html hidBuild)
export function hiddenRuns(D) {
  const GW = D.room.w, GD = D.room.d, GH = D.room.h, H = D.hidden;
  const dz = Math.min(GD / 2 - 1.1, GD / 2 - .86);
  const W = [{ id: 'left', b: [-GW / 2, -GD / 2], a: [0, 1], n: [1, 0], L: GD },
             { id: 'right', b: [GW / 2, -GD / 2], a: [0, 1], n: [-1, 0], L: GD, door: dz },
             { id: 'back', b: [-GW / 2, GD / 2], a: [1, 0], n: [0, -1], L: GW }];
  const spec = { cove: { y: GH - .32 + .006, off: .05, name: 'Cove' }, graze: { y: GH - .007, off: .06, name: 'Wall wash' }, kick: { y: .135, off: .09, name: 'Floor glow' } };
  const runs = [];
  for (const kind of ['cove', 'graze', 'kick']) {
    if (!H[kind]) continue;
    for (const wl of W) {
      const spans = kind === 'kick' && wl.door != null ? [[0, wl.door + GD / 2 - .6], [wl.door + GD / 2 + .6, wl.L]] : [[0, wl.L]];
      for (let [s0, s1] of spans) {
        s0 += .02; s1 -= .02; if (s1 - s0 < .4) continue;
        const P = s => [wl.b[0] + wl.a[0] * s + wl.n[0] * spec[kind].off, wl.b[1] + wl.a[1] * s + wl.n[1] * spec[kind].off];
        runs.push({ kind, name: spec[kind].name, wall: wl.id, s0: r3(s0), s1: r3(s1), L: r3(s1 - s0), y: r3(spec[kind].y), off: spec[kind].off, a: P(s0).map(r3), b: P(s1).map(r3) });
      }
    }
  }
  return runs;
}

// the cable route length from the enclosure to a point on a wall or in the ceiling, square to the walls.
// Ceiling target (y = H): up from the box top, then along (the engine's rise + manhattan). Wall target on the box's own
// wall: straight along the wall at the target's height (down from the box bottom or up from its top).
// Wall target on another wall: up into the ceiling, across, down to the strip.
export function routeLen(D, to, y) {
  const H = D.H, top = D.top, bot = D.boxY - D.E.h / 2, e = [D.eq[0], D.eq[1]];
  const onBoxWall = D.eq[2][0] === 'x' ? Math.abs(to[0] - D.eq[0]) < .2 : Math.abs(to[1] - D.eq[1]) < .2;
  if (y >= H - 1e-6) return H - top + mh(e, to);
  if (onBoxWall) return (y > top ? y - top : y < bot ? bot - y : 0) + mh(e, to);
  return (H - top) + mh(e, to) + (H - y);
}

export function calc(D) {
  const F = D.dot, C = D.ctl, out = { checks: [] };
  // ---- ceiling dots, as the engine chained them ----
  const nodes = D.nodes.map((n, i) => ({ id: 'N' + (i + 1), at: n.at, y: D.H, ports: [], kind: 'ceiling' }));
  const boxOct = Math.max(1, D.octM), boxPorts = [];
  const runs = D.chains.map((c, i) => {
    const start = c.pts[0], viaNode = c.node >= 0 ? nodes[c.node] : null;
    const lead = viaNode ? mh(viaNode.at, start) + D.tail : D.rise + mh([D.eq[0], D.eq[1]], start) + D.tail;
    const r = { id: 'D' + (i + 1), what: 'Ceiling dots', n: c.n, uni: c.uni, start, y: D.H, ctl: viaNode ? viaNode.id : 'BOX', lead: r2(lead), engineLead: c.lead, secs: c.secs, pts: c.pts };
    (viaNode ? viaNode.ports : boxPorts).push(r.id);
    return r;
  });
  // ---- hidden tape: one tape box per lit wall, at the wall's middle, every strip on that wall cut there and fed both ways ----
  // Why the middle: a strip's data must start within 3 m of its OCTO and its 12 V feeds must stay inside 6 mm2 at 3 %
  // (engine csaMax, vdF); from a corner the far end of an 8.5 m wall is 9-10 m away and needs 10 mm2. From the middle no
  // feed is more than about 6 m away. The 12 V gear lives in its own small box so the ceiling boxes keep exactly the
  // engine's 48 V layout, and every box stays at 1.5 m on a wall where it can be opened (Lloyd 00:57).
  const B = D.bar, TB = D.encl[0], hr = hiddenRuns(D), tboxes = [], GW = D.room.w, GD = D.room.d;
  const span = D.eq[2][0] === 'x' ? boxSpan(D) : null, hd = D.doors && D.doors.house;
  for (const wall of ['right', 'back', 'left']) {
    const on = hr.filter(h => h.wall === wall); if (!on.length) continue;
    const L = wall === 'back' ? GW : GD; let u = L / 2;                       // along-wall coordinate from the wall's base
    const keepOut = [];
    if (wall === (D.eq[2] === 'x+' ? 'right' : D.eq[2] === 'x-' ? 'left' : '-') && span) keepOut.push([span.lo + GD / 2 - .05, span.hi + GD / 2 + .05]);
    if (wall === 'right' && hd && hd.wall === 'x+') keepOut.push([hd.z0 - .07 + GD / 2 - .05, hd.z1 + .07 + GD / 2 + .05]);
    for (const [k0, k1] of keepOut) if (u + TB.w / 2 > k0 && u - TB.w / 2 < k1) u = (u < (k0 + k1) / 2) ? k0 - TB.w / 2 : k1 + TB.w / 2;
    const at = wall === 'left' ? [-GW / 2, u - GD / 2] : wall === 'right' ? [GW / 2, u - GD / 2] : [u - GW / 2, GD / 2];
    tboxes.push({ id: 'T' + (tboxes.length + 1), wall, u: r3(u), at: at.map(r3), y: D.boxY, ports: [], kind: 'tape box' });
  }
  // a route along the right wall past the house door at a height under its head goes up over the head and back down (blind
  // review 3 #2: H7's feeder was measured straight across the doorway at 135 mm). Head height is not in the sim: ASSUMED, a question.
  const HEAD = DOOR_HEAD + .1, crosses = (tb, uu) => tb.wall === 'right' && hd && hd.wall === 'x+' && Math.min(uu, tb.u) < hd.z1 + .07 + GD / 2 && Math.max(uu, tb.u) > hd.z0 - .07 + GD / 2;
  const tbLead = (tb, uu, y, pt) => { const top = tb.y + TB.h / 2, bot = tb.y - TB.h / 2;
    if (uu == null) return (D.H - top) + mh(tb.at, pt) + (D.H - y);   // another wall: up, across the ceiling, down
    if (crosses(tb, uu) && Math.min(y, top) < HEAD) return Math.max(0, HEAD - top) + Math.abs(uu - tb.u) + Math.max(0, HEAD - y);
    return (y > top ? y - top : y < bot ? bot - y : 0) + Math.abs(uu - tb.u) };
  const P = (h, s) => { const f = (s - h.s0) / h.L; return [h.a[0] + (h.b[0] - h.a[0]) * f, h.a[1] + (h.b[1] - h.a[1]) * f].map(r3) };
  let hi = 0; const hsecs = [];
  for (const tb of tboxes) for (const h of hr.filter(h => h.wall === tb.wall)) {
    // the strip's halves either side of the box: each starts at the box end and runs away from it
    const cut = Math.min(h.s1, Math.max(h.s0, tb.u)), halves = [[cut, h.s0], [cut, h.s1]].filter(([x, y]) => Math.abs(y - x) > .05);
    for (const [s0, s1] of halves) {
      const id = 'H' + (++hi), len = Math.abs(s1 - s0), dir = Math.sign(s1 - s0), n = Math.round(len * B.pxm);
      const r = { id, what: h.name + ', ' + (h.wall === 'back' ? 'end' : h.wall) + ' wall',   // 'end wall' faces the roller door (the sim calls it the front wall)
      kind: h.kind, wall: h.wall, n, L: r2(len), uni: Math.ceil(n / B.perU), start: P(h, s0), end: P(h, s1), y: h.y, ctl: tb.id, s0, s1, jumps: [] };
      r.lead = r2(tbLead(tb, s0, h.y) + h.off + D.tail);   // up/down from the box, along the wall, out to the channel, terminations
      tb.ports.push(id); runs.push(r);
      const k = Math.max(1, Math.ceil(len / B.inj - 1e-9));
      for (let i = 0; i < k; i++) {
        const sl = Math.min(B.inj, len - i * B.inj), sa = s0 + dir * i * B.inj, I = sl * B.am, Lf = tbLead(tb, sa, h.y) + h.off + D.tail;
        const [csa, dv, far] = csaFor(D, I, Lf, 12);
        hsecs.push({ run: id, box: tb.id, at: P(h, sa), y: h.y, len: r3(sl), I: r3(I), Lf: r2(Lf), csa, dv: r3(dv), far: !!far || csa > D.csaMax });
      }
    }
  }
  // a short piece the door cuts off (floor glow past the house door) is out of reach of its wall's box: it is joined on the
  // end of a strip that finishes within 3 m of it (an interconnect, the same 3 m data limit), never left over 3 m
  for (const r of runs.filter(r => r.id[0] === 'H' && r.lead > B.lead + 1e-9)) {
    const d3 = q => mh(q.end, r.start) + Math.abs(q.y - r.y), d3r = q => mh(q.end, r.end) + Math.abs(q.y - r.y);
    let best = null;
    for (const q of runs.filter(q => q.id[0] === 'H' && q !== r && !q.joined && (q.chainN || q.n) + r.n <= D.ctl.uOd * B.perU)) for (const [d, flip] of [[d3(q), false], [d3r(q), true]]) if (d + D.tail <= B.lead + 1e-9 && (!best || d < best.d)) best = { q, d, flip };
    if (!best) continue;
    const q = best.q, tb = tboxes.find(t => t.id === r.ctl);
    tb.ports.splice(tb.ports.indexOf(r.id), 1);
    if (best.flip) [r.start, r.end] = [r.end, r.start];
    r.joined = q.id; r.ctl = q.ctl; r.lead = null; q.jumps.push(r2(best.d + D.tail)); q.tail = r.id; q.chainN = (q.chainN || q.n) + r.n; q.uni = Math.ceil(q.chainN / B.perU);   // q.n stays its own pixels (Codex round 2 #1: H7 was counted in both rows)
    // power stays on the strip's own wall box: only the data rides the interconnect (Codex 2026-12-14 #6)
  }
  const C4 = D.ctl, P12 = D.psu[12], capA12 = P12.A * D.load;
  // the tape box OCTOs (5 W each, 5-60 V DC in) run off a small DIN supply of their own, Mean Well HDR-15-12 (12 V 1.25 A):
  // added to the strip supplies they would tip a full pair of LRS-350s into a third one for 10 W
  for (const t of tboxes) { t.oct = Math.ceil(t.ports.length / C4.ports); const I = hsecs.filter(s => s.box === t.id).map(s => s.I); t.bins = pack(I, capA12); t.feeds = I.length;
    t.octPsuA = r3(t.oct * C4.W / 12); if (t.octPsuA > 1.25 * D.load) out.checks.push({ rule: 'tape box OCTO supply within 80 %', run: t.id, value: t.octPsuA, limit: 1.25 * D.load, ok: false }) }
  // ---- the dot feeds onto their supplies, as the engine packed them (OCTO draw on the box supplies too) ----
  const dsecs = runs.filter(r => r.id[0] === 'D').flatMap(r => r.secs.map((s, i) => ({ ...s, run: r.id, k: i + 1 })));
  // the 48 V supplies also run the box OCTO and the ceiling OCTOs (engine: oct x C.W / V in the bins); the tape OCTOs
  // take their 5 W from the 12 V feed beside them (OCTO MK3: 5-60 V DC in)
  const P48 = D.psu[48], capA48 = P48.A * D.load, octCount = boxOct + nodes.length + tboxes.reduce((a, t) => a + t.oct, 0);
  const dI = dsecs.map(s => s.I).concat(Array(boxOct + nodes.length).fill(C.W / 48));
  const dBins = pack(dI, capA48);
  out.room = D.room; out.runs = runs; out.nodes = nodes; out.boxOct = boxOct; out.boxPorts = boxPorts;
  out.hidden = hr; out.hsecs = hsecs; out.tboxes = tboxes; out.dsecs = dsecs; out.dBins = dBins;
  out.octTotal = octCount;
  for (const s of hsecs) out.checks.push({ rule: 'tape feeder within ' + D.csaMax + ' mm2 at 3 % drop', run: s.run, value: s.csa, limit: D.csaMax, ok: !s.far });
  // ---- the 3 m rule, every run and every interconnect ----
  for (const r of runs) {
    if (r.joined) continue;   // its data comes over an interconnect, checked on the strip it hangs off
    out.checks.push({ rule: 'SPI first pixel within 3 m of its controller', run: r.id, value: r.lead, limit: B.lead, ok: r.lead <= B.lead + 1e-9 });
    for (const j of r.jumps || []) out.checks.push({ rule: 'SPI interconnect within 3 m', run: r.id, value: j, limit: B.lead, ok: j <= B.lead + 1e-9 });
  }
  // engine agreement: our measured lead equals the engine's own figure for every ceiling chain
  for (const r of runs.filter(r => r.id[0] === 'D')) out.checks.push({ rule: 'measured lead equals the sim engine', run: r.id, value: r.lead, limit: r.engineLead, ok: Math.abs(r.lead - r.engineLead) < .011 });
  // supplies agree with the engine
  out.checks.push({ rule: '48 V supply count equals the sim engine', run: 'all', value: dBins.length, limit: D.psus, ok: dBins.length === D.psus });
  // enclosures clear of the house door (architrave 70 mm, 50 mm gap: eqSnap)
  if (D.doors && D.doors.house && D.eq[2] === D.doors.house.wall) {
    const sp = boxSpan(D), d0 = D.doors.house.z0 - .07 - .05, d1 = D.doors.house.z1 + .07 + .05;
    out.checks.push({ rule: 'enclosures clear of the house door', run: 'box', value: r2(sp.hi), limit: r2(d0), ok: sp.hi <= d0 + 1e-9 || sp.lo >= d1 - 1e-9 });
  }
  return out;
}

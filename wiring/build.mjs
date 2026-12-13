// Builds the garage wiring set: wiring/sheets/S01-S07.svg (A3, mm, to scale), wiring/index.html (public: no prices),
// wiring/private/costed.json + .md (prices and lead times for Citadel, gitignored). Run: node wiring/build.mjs
// Lloyd 2026-12-14 00:53-00:57: "a maximum detail wiring simulation/schematic. Every part in the installation. Measured to
// scale. Every screw. Parts costed and lead times figured out" ... "At the start of any SPI run, the controller must be within
// 3m of the first pixel".
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { calc, boxes as boxRow, boxSpan, r2, DOOR_HEAD } from './calc.mjs';
import { mainBoxes, tapeBoxes, heatRise } from './layout.mjs';
import { sheets } from './sheets.mjs';
import { page, costed } from './page.mjs';
import { panels } from './phone.mjs';
import { viewer } from './viewer.mjs';

export const REV = 'A', DATE = '2026-12-14', CHANGE = 'A  2026-12-14  first issue';
export const AMBIENT = 35, PSU_DERATE = 50, FAN_MARGIN = 5;   // FAN_MARGIN: a fan once the box is within 5 K of the limit (blind review 3 #1)   // design garage air, deg C (ASSUMED, a question); SDR-480 full load to 50 deg C (Mean Well spec derating curve)
const mh = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);

export function build(D, PARTS) {
  const o = calc(D), M = mainBoxes(o, D), T = tapeBoxes(o, D), GW = D.room.w, GD = D.room.d, GH = D.room.h;
  for (const b of M.boxes) b.group = "main"; const all = [...M.boxes, ...T];
  const fno = f => +String(f.fuse).split('F').pop();   // list feeds in fuse order on the plates and one-lines
  for (const b of all) { b.feeds.sort((p, q) => fno(p) - fno(q)); for (const p of b.psus || []) if (p.feeds) p.feeds.sort((x, y) => fno(x) - fno(y)) }
  for (const b of all) { b.heat = heatRise(b.loss, b.w, b.h, b.d); b.fan = AMBIENT + b.heat.dT > PSU_DERATE - FAN_MARGIN }
  const octBox = M.boxes.find(b => b.octo) || M.boxes[0], OB = octBox.id;
  o.checks.push({ rule: 'box OCTO sits where the leads are measured from', run: 'box ' + OB, value: r2(Math.abs(octBox.u || 0) * 1000), limit: 0, ok: Math.abs(octBox.u || 0) < 1e-6 });
  for (const b of all) for (const f of b.feeds) o.checks.push({ rule: 'feeder within its drop and 6 mm²', run: b.id + '-' + String(f.fuse).split('-').pop(), value: f.csa, limit: D.csaMax, ok: !f.far && f.csa <= D.csaMax });
  for (const b of all) o.checks.push({ rule: 'enclosure plate holds its gear (rows x height)', run: b.id, value: r2(b.H), limit: b.uh, ok: !!b.ok });
  o.checks.push({ rule: 'ceiling enclosure count equals the sim engine', run: 'boxes', value: M.boxes.length, limit: D.nb, ok: M.boxes.length === D.nb && M.boxes.every(b => b.ok) });
  // the tape boxes, the ceiling boxes and the doors must keep 50 mm clear of each other on a wall
  const spans = [];
  { const sp = boxSpan(D), wall = { 'x+': 'right', 'x-': 'left', 'z+': 'back', 'z-': 'front' }[D.eq[2]], base = wall === 'back' ? -GW / 2 : -GD / 2; spans.push({ id: 'A-' + String.fromCharCode(64 + D.nb), wall, lo: sp.lo - base, hi: sp.hi - base }) }
  for (const t of T) spans.push({ id: t.id, wall: t.wall, lo: t.u - t.w / 2000, hi: t.u + t.w / 2000 });
  if (D.doors.house.wall === 'x+') spans.push({ id: 'house door', wall: 'right', lo: D.doors.house.z0 - .07 + GD / 2, hi: D.doors.house.z1 + .07 + GD / 2 });
  for (let i = 0; i < spans.length; i++) for (let j = i + 1; j < spans.length; j++) { const a = spans[i], b = spans[j]; if (a.wall !== b.wall) continue;
    const gap = Math.max(a.lo, b.lo) - Math.min(a.hi, b.hi); o.checks.push({ rule: 'clear of each other on the wall (50 mm)', run: a.id + ' / ' + b.id, value: r2(gap * 1000), limit: 50, ok: gap >= .05 - 1e-6 }) }
  // network: OCTO MK3 dual RJ45, daisy chained, up to 8 a chain (datasheet p2); a switch in box A when there are more
  const top = D.top, boxA = [D.eq[0], D.eq[1]], ceilNodes = o.nodes.slice().sort((p, q) => mh(boxA, p.at) - mh(boxA, q.at));
  const swNeeded = o.octTotal > D.ctl.chain, SW = OB + ' switch', BO = OB + ' OCTO';
  // every end named as the device it plugs into (Codex round 2 #2): the switch, the box OCTO, each ceiling OCTO, each tape box OCTO
  const net = []; let prev = { id: BO, at: boxA, box: true };
  if (swNeeded) net.push({ from: SW, to: BO, L: .5, patch: true, fromBox: true });
  for (const n of ceilNodes) { net.push({ from: prev.id, to: n.id, L: r2((prev.box ? D.H - top : 0) + mh(prev.at, n.at) + D.tail), fromBox: !!prev.box }); prev = n }
  const tOcto = T.filter(t => t.oct), wallOf = { 'x+': 'right', 'x-': 'left', 'z+': 'back' };
  // with a switch the tape boxes are a second chain from it; without one the chain carries on from the last ceiling OCTO
  prev = swNeeded ? { id: SW, at: boxA, wall: wallOf[D.eq[2]], box: true } : { id: prev.id, at: prev.at, wall: null, box: !!prev.box };
  for (const t of tOcto) { const at = t.wall === 'left' ? [-GW / 2, t.u - GD / 2] : t.wall === 'right' ? [GW / 2, t.u - GD / 2] : [t.u - GW / 2, GD / 2], down = D.H - (D.boxY + t.h / 2000);
    const L = prev.wall && prev.wall === t.wall ? mh(prev.at, at) : prev.wall ? (D.H - top) + mh(prev.at, at) + down : mh(prev.at, at) + down;
    net.push({ from: prev.id, to: `${t.id} OCTO 1`, L: r2(L + D.tail), fromBox: !!prev.box });
    for (let j = 2; j <= t.oct; j++) net.push({ from: `${t.id} OCTO ${j - 1}`, to: `${t.id} OCTO ${j}`, L: .5, patch: true });   // patch lead between the OCTOs in one box (Codex #7)
    prev = { id: `${t.id} OCTO ${t.oct}`, at, wall: t.wall } }
  // peak mains demand per side (blind review 3 #3): 48 V from the sim engine's own input power; 12 V from the tape feeds
  const P12 = D.psu[12], P48 = D.psu[48], w12 = o.hsecs.reduce((a, s) => a + s.I, 0) * 12 / P12.eff;
  const dem = { w48: D.pin, a48: D.ipk, in48: P48.inrush, w12: r2(w12), a12: w12 / 230 / P12.pf, in12: P12.inrush };
  // 0 V bond (blind review 3 #4): boxes that share a data run and its pixels between them get one 0 V
  const bondPairs = []; for (let i = 1; i < M.boxes.length; i++) bondPairs.push(M.boxes[i - 1].id + '-' + M.boxes[i].id);
  for (const r of o.runs.filter(r => r.joined)) { const pb = (o.hsecs.find(s => s.run === r.id) || {}).box, db = r.ctl; if (pb && db && pb !== db && !bondPairs.includes(pb + '-' + db)) bondPairs.push(pb + '-' + db) }
  const bondM = Math.ceil(bondPairs.reduce((a, pr) => { const [x, y] = pr.split('-'), bx = all.find(b => b.id === x), by = all.find(b => b.id === y);
    const n = net.find(n => n.from.startsWith(x + ' ') && n.to.startsWith(y + ' ')); return a + (n ? n.L : (bx.w + by.w) / 2000 + .05 + 2 * D.tail) }, 0));
  const bond = { csa: 6, pairs: bondPairs, m: bondM };
  const octTotal = o.octTotal, chains = swNeeded ? Math.ceil((1 + ceilNodes.length) / D.ctl.chain) + Math.ceil(tOcto.reduce((a, t) => a + t.oct, 0) / D.ctl.chain) : 1, sw = swNeeded;
  // bill of materials (public: quantities and sources)
  const feedsAll = all.flatMap(b => b.feeds.map(s => ({ csa: s.csa, Lf: s.Lf })));   // as laid out: each feeder measured from the box that holds its supply
  const runsD = o.runs.filter(r => r.id[0] === 'D'), runsH = o.runs.filter(r => r.id[0] === 'H');
  const strings = o.dsecs.reduce((a, s) => a + Math.ceil(s.n / D.dot.str), 0);
  const rolls = (() => { const b = []; for (const L of runsH.map(r => r.L).sort((x, y) => y - x)) { const k = b.findIndex(v => v + L <= 5 + 1e-9); if (k < 0) b.push(L); else b[k] += L } return b.length })();
  const tapeM = r2(runsH.reduce((a, r) => a + r.L, 0)), chanSticks = runsH.reduce((a, r) => a + Math.ceil(r.L / 2 - 1e-9), 0);
  const csaM = {}; for (const f of feedsAll) csaM[f.csa] = (csaM[f.csa] || 0) + f.Lf;
  const dataM = r2(o.runs.filter(r => !r.joined).reduce((a, r) => a + r.lead, 0) + o.runs.reduce((a, r) => a + (r.jumps || []).reduce((x, y) => x + y, 0), 0));
  const cat6M = r2(net.reduce((a, n) => a + n.L, 0));
  const circMain = M.circ, circTape = T.reduce((a, t) => a + (t.circ || []).length, 0), psu12 = T.reduce((a, t) => a + t.psus.length, 0);
  const railPieces = all.reduce((a, b) => a + b.rows.length, 0), railMax = Math.max(...all.map(b => b.rail)), railPer2m = Math.floor(2000 / railMax);
  const ductM = r2(all.reduce((a, b) => a + (b.rows.length * b.rail + 2 * b.H) / 1000, 0));
  const glands = { M20: 0, M25: 0 };
  for (const b of all) { for (const s of b.feeds) glands[s.csa > 2.5 ? 'M25' : 'M20']++; glands.M20 += b.circ.length }
  glands.M20 += o.runs.filter(r => !r.joined && (r.ctl === 'BOX' || /^T/.test(r.ctl))).length + net.length * 2 + 1;   // SPI leads out, Cat6 in and out, the show source in
  const stringCable = r2(runsD.reduce((a, r) => { let L = 0; for (let i = 1; i < r.pts.length; i++) L += Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]); return a + L }, 0));
  const ferr = feedsAll.length * 4 + (D.psus + psu12) * 5 + (circMain + circTape) * 4 + octTotal * 2;
  const chanClips = runsH.reduce((a, r) => a + Math.ceil(r.L / .6 - 1e-9) + 1, 0), tFeeds = T.reduce((a, t) => a + t.feeds.length, 0);
  const csaRuns = a => feedsAll.filter(f => f.csa == a).length;
  const bom = [
    ['dot', D.dots, 'dots', `${strings} strings of up to ${D.dot.str}, made to order at 150 mm pitch`],
    ['octo', octTotal, 'each', `${o.boxOct} in box ${OB}, ${o.nodes.length} in the ceiling, ${T.reduce((a, t) => a + t.oct, 0)} in the tape boxes`],
    ['inj', o.dsecs.length, 'each', 'one at the start of each dot feed'],
    ['cap', runsD.length, 'each', 'one at the end of each dot chain'],
    ['tape', rolls, '5 m rolls', `${tapeM} m in ${runsH.length} lengths, cut to fit the rolls`],
    ['sdr48', D.psus, 'each', 'ceiling dots, 3 a circuit'],
    ['lrs12', psu12, 'each', 'hidden lights, in the tape boxes'],
    ['hdr15', tOcto.length, 'each', 'tape box OCTO supply'],
    ['encl8', all.filter(b => b.sku === 'NSYS3D8625P').length, 'each', 'boxes ' + all.filter(b => b.sku === 'NSYS3D8625P').map(b => b.id).join(', ')],
    ...(all.some(b => b.sku === 'NSYS3D6420P') ? [['encl6', all.filter(b => b.sku === 'NSYS3D6420P').length, 'each', 'boxes ' + all.filter(b => b.sku === 'NSYS3D6420P').map(b => b.id).join(', ')]] : []),
    ['rail', Math.ceil(railPieces / railPer2m), '2 m lengths', `${railPieces} rows, cut to ${railMax} mm`],
    ['duct', Math.ceil(ductM / 2), '2 m lengths', `${ductM} m: over every row and both sides of each plate`],
    ['fuseh', feedsAll.length, 'each', 'one per feed'],
    ['fuse', Math.ceil(feedsAll.length / 10) * 10, 'each', `${feedsAll.length} feeds, sold in 10s`],
    ['term', feedsAll.length, 'each', 'the 0 V return of each feed'],
    ['iso', circMain + circTape, 'each', 'one per incoming circuit'],
    ['rcbo', circMain + circTape, 'each', 'at the switchboard'],
    ['earth', all.length * 4, 'each', '4 a box: door, plate, body, incoming earth'],
    ...(sw ? [['hdr24', 1, 'each', 'box ' + OB + ', for the network switch']] : []),
    ['fan', all.filter(b => b.fan).length, 'sets', 'boxes over the heat limit at peak (sheet 7)'],
    ['hatch', o.nodes.length, 'each', 'under each ceiling OCTO'],
    ['nodebox', o.nodes.length, 'each', 'one per ceiling OCTO'],
    ...(sw ? [['switch', 1, 'each', `${octTotal} OCTOs, ${chains} chains of up to ${D.ctl.chain}`]] : []),
    ['glandM20', glands.M20, 'each', 'feeders 2.5 mm², mains, data'],
    ['glandM25', glands.M25, 'each', 'feeders 4 and 6 mm²'],
    ['cat6', Math.ceil(cat6M + dataM), 'm', `network ${cat6M} m + SPI data leads ${dataM} m`],
    ...Object.entries(csaM).sort((a, b) => a[0] - b[0]).map(([a, m]) => ['fd' + a, Math.ceil(m), 'm', `${csaRuns(a)} feeders`]),
    ['bond', bond.m, 'm', `${bond.pairs.join(', ')}`],
    ['tps', null, 'm', `${circMain + circTape} circuits, switchboard to the boxes: distance unknown`],
    ['chan', chanSticks, '2 m lengths', `${tapeM} m of strip`],
  ].map(([id, qty, unit, note]) => ({ id, ...(PARTS[id] || { name: id, maker: '', sku: '', src: '' }), qty, unit, note }));
  // fixings and consumables: every screw, with where the count comes from
  const fx = [
    ['Dot fixing screws', D.dots * 2, 'DATASHEET', 'ENTTEC 73050 guide p10: 2 x 4.7 mm holes a dot, machine or self-tapping screws. Type depends on what is above the plaster: question 3'],
    ['Dot washers', D.dots * 2, 'DATASHEET', 'ENTTEC guide p11: "ENTTEC recommend the use of washers"'],
    ['String cable clips', Math.ceil(stringCable / .5), 'DATASHEET', `ENTTEC guide p10: a clip "every 0.5m"; ${stringCable} m of string cable along the chains`],
    ['End cap screws M5', runsD.length, 'DATASHEET', 'ENTTEC guide p5: end cap "secured ... using an M5 screw"'],
    ['Injector fixings', null, 'UNKNOWN', 'not stated in the ENTTEC guide: question 9'],
    ['Enclosure wall fixings', all.length * 4, 'ASSUMED', '4 a box. Bracket kit and screw size not in the Schneider datasheet; wall type unknown: questions 2 and 10'],
    ['DIN rail screws M5 x 10', railPieces * 3, 'ASSUMED', '3 a rail (both ends and the middle), rails up to 500 mm'],
    ['Duct screws M4 x 10', Math.ceil(ductM / .3), 'ASSUMED', 'one every 300 mm of duct'],
    ['LRS-350 screws M4 x 6', psu12 * 4, 'DATASHEET', 'Mean Well LRS-350 spec p4: 4-M4 holes, thread engagement 3 mm max'],
    ['OCTO DIN clip and screws', octTotal, 'DATASHEET', 'OCTO MK3 datasheet p2: in the box'],
    ['Ceiling OCTO box screws', o.nodes.length * 2, 'ASSUMED', '2 a box, to a joist'],
    ['Channel clips', chanClips, 'ASSUMED', 'one every 600 mm plus one at each end'],
    ['Channel clip screws 8g x 16', chanClips, 'ASSUMED', 'one a clip, into the joinery'],
    ['Tape feed joins (solder)', tFeeds * 2, 'DATASHEET', '8PXA60 datasheet p2: wire soldered to the strip for sections over 3 A (each feed is up to 7.3 A)'],
    ['Lever connectors 221-412', tFeeds * 2, 'DERIVED', 'feeder to strip tail, + and -, at each tape feed'],
    ['Bootlace ferrules', ferr, 'DERIVED', '4 a feed, 5 a supply, 4 an isolator, 2 an OCTO'],
    ['Cable ties 200 mm', Math.ceil((feedsAll.reduce((a, f) => a + f.Lf, 0) + cat6M + dataM) / .5), 'ASSUMED', 'one every 500 mm of cable in the ceiling and walls'],
    ['TPS clips 13 mm', null, 'UNKNOWN', 'one every 300 mm of mains cable; length unknown until the switchboard is located: question 1'],
  ].map(([what, qty, label, note]) => ({ what, qty, label, note }));
  const kindM = k => r2(o.hidden.filter(h => h.kind === k).reduce((a, h) => a + h.L, 0));
  const joinery = [
    ['Cove shelf 180 x 50 mm, top at ' + Math.round((GH - .32) * 1000) + ' mm', kindM('cove')], ['Cove fascia 130 x 16 mm', kindM('cove')],
    ['Wall wash pelmet 220 x 16 mm, 158 mm off the wall', kindM('graze')], ['Floor glow plinth 140 x 30 mm', kindM('kick')], ['Floor glow face 40 x 16 mm', kindM('kick')],
  ].map(([what, m]) => ({ what, m, src: 'sim hidBuild (index.html)' }));
  const Q = [
    'Where is the switchboard, and how far is it from the enclosures? The mains cable length and route wait on this.',
    'What are the walls made of where the enclosures hang (brick, block, stud and plaster)? This sets the wall fixings.',
    'What is above the plaster ceiling at the dots (battens, joists, a void)? This sets the dot screw type and the cable route.',
    `What sends the show to the controllers (a show PC, a player, a phone)? It needs a Cat6 run into box ${OB}; its place is unknown.`,
    'Garage air in summer: 35 °C is assumed. Hotter than that and the boxes need their filter fans sooner.',
    'ENTTEC prices and lead times: the dots, OCTO MK3, injectors, end caps and 12 V tape have no AUD price on a supplier page. Ask ENTTEC or its Australian dealer.',
    'The ceiling OCTOs sit above the plaster with an access panel under each. Keep that, or move them into wall boxes with longer data runs?',
    'Data lead from an OCTO port to the first pixel: Cat6 is drawn (one pair data, one ground). ENTTEC\'s OCTO user guide names the cable.',
    'How each power injector is fixed in the ceiling is not stated by ENTTEC.',
    'Schneider wall fixing bracket kit for the S3D boxes: part number and screw size are not in its datasheet.',
    `Spare ways in the switchboard for ${circMain + circTape} new RCBOs.`,
    `Inrush: up to 3 supplies start together on one 10 A Type C RCBO (${dem.in48} A each for the SDR-480, ${dem.in12} A for the LRS-350, sim data). Check against the RCBO curve; a Type D or a soft start may be needed.`,
    `House door head height: ${DOOR_HEAD} m is assumed. Feeders past the door go up over its head; a lower head is fine, a higher one lengthens them.`,
    ...(sw ? [`The network switch in box ${OB} runs on 24 V DC: a Mean Well HDR-15-24 is drawn for it. Confirm the switch model and its supply before ordering.`] : []),
  ];
  return { dem, bond, o, M, T, all, net, sw, chains, octTotal, OB, bom, fx, joinery, Q, tapeM, cat6M, dataM, stringCable, strings };
}

export function placements(D, B) {
  const GW = D.room.w, GD = D.room.d, wk = { right: 'x+', left: 'x-', back: 'z+' };
  return JSON.stringify({ dots: D.dots, eq: D.eq, tape: B.T.map(t => { const d = t.d / 1000, w = t.w / 1000, h = t.h / 1000;
    const [x, z] = t.wall === 'right' ? [GW / 2 - d / 2, t.u - GD / 2] : t.wall === 'left' ? [-GW / 2 + d / 2, t.u - GD / 2] : [t.u - GW / 2, GD / 2 - d / 2];
    return { id: t.id, wall: wk[t.wall], x: +x.toFixed(4), y: D.boxY, z: +z.toFixed(4), w, h, d } }) });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const HERE = new URL('.', import.meta.url), rd = f => JSON.parse(readFileSync(new URL(f, HERE), 'utf8'));
  let D, PARTS; try { D = rd('design-garage.json'); PARTS = rd('parts.json').parts } catch (e) { console.error('build: cannot read design-garage.json / parts.json:', e.message); process.exit(2) }
  let BUY = null; try { BUY = rd('private/buy.json').buy; for (const [k, v] of Object.entries(BUY)) if (PARTS[k]) PARTS[k] = { ...PARTS[k], buy: v } } catch (e) { console.log('build: no private/buy.json here, so no costed list this run') }
  const B = build(D, PARTS), sh = sheets(D, B, { REV, DATE, CHANGE, AMBIENT, PSU_DERATE });
  mkdirSync(new URL('sheets/', HERE), { recursive: true }); mkdirSync(new URL('private/', HERE), { recursive: true });
  for (const s of sh) { writeFileSync(new URL(`sheets/S0${s.no}.svg`, HERE), s.svg()); writeFileSync(new URL(`sheets/S0${s.no}.json`, HERE), JSON.stringify(s.reg)) }
  writeFileSync(new URL('index.html', HERE), page(D, B, sh, { REV, DATE }));
  const PP = Object.fromEntries(sh.map(s => [s.no, panels(s.reg)]));   // phone version: panels cut so the smallest text reads at 17 dp
  writeFileSync(new URL('phone.html', HERE), viewer(sh, PP));
  // placements the sim draws in 3D (index.html pwDraw), only while its design still matches this snapshot
  writeFileSync(new URL('placements.json', HERE), placements(D, B));
  if (BUY) { const C = costed(B, DATE); writeFileSync(new URL('private/costed.json', HERE), JSON.stringify(C, null, 1)); writeFileSync(new URL('private/costed.md', HERE), C.md); }
  const bad = B.o.checks.filter(c => !c.ok);
  console.log(`build: ${sh.length} sheets, ${B.o.runs.length} runs, ${B.bom.length} part lines, ${B.fx.length} fixing lines, ${B.Q.length} questions; checks ${B.o.checks.length - bad.length}/${B.o.checks.length} pass`);
  for (const c of bad) console.log('  FAIL', c.rule, c.run, c.value, '>', c.limit);
}

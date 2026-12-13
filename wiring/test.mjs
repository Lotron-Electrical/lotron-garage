// node --test wiring/test.mjs   (DESIGN=<snapshot.json> runs the same tests on another engine export, for red/green proofs)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { build } from './build.mjs';
import { sheets } from './sheets.mjs';
import { page } from './page.mjs';
import { checkSheets, checkPage } from './check.mjs';
const HERE = new URL('.', import.meta.url), J = f => JSON.parse(readFileSync(f, 'utf8'));
const D0 = J(process.env.DESIGN || new URL('design-garage.json', HERE)), PARTS = J(new URL('parts.json', HERE)).parts;
const K = { REV: 'A', DATE: '2026-12-14', CHANGE: 'test', AMBIENT: 35, PSU_DERATE: 50 };
const fresh = () => JSON.parse(JSON.stringify(D0)), fails = (B, re) => B.o.checks.filter(c => re.test(c.rule) && !c.ok);

test('every SPI run starts within 3 m of its controller', () => { const B = build(fresh(), PARTS); assert.deepEqual(fails(B, /SPI|interconnect/).map(c => c.run), []) });
test('cable leads equal the sim engine leads', () => { const B = build(fresh(), PARTS); assert.deepEqual(fails(B, /measured lead|48 V supply count/).map(c => c.run + ' ' + c.value + '/' + c.limit), []) });
test('enclosures stay clear of the house door and each other', () => { const B = build(fresh(), PARTS); assert.deepEqual(fails(B, /door|clear of each other/).map(c => c.run + ' ' + c.value), []) });
test('every enclosure plate holds its gear with datasheet clearances', () => { const B = build(fresh(), PARTS); assert.deepEqual(fails(B, /plate holds|enclosure count/).map(c => c.run + ' ' + c.value + '>' + c.limit), []) });
test('mutation: a longer cable allowance breaks the 3 m rule and is caught', () => { const D = fresh(); D.tail = 1.6; const B = build(D, PARTS); assert.ok(fails(B, /SPI/).length > 0) });
test('checker catches a dimension whose number does not match the drawing', () => {
  const D = fresh(), B = build(D, PARTS), sh = sheets(D, B, K), r = JSON.parse(JSON.stringify(sh[0].reg)); assert.ok(r.dims.length);
  assert.equal(checkSheets([r]).find(c => /dimension values/.test(c.rule)).ok, true); r.dims[0].value += 250;
  assert.equal(checkSheets([r]).find(c => /dimension values/.test(c.rule)).ok, false) });
test('checker catches overlapping text', () => { const D = fresh(), B = build(D, PARTS), r = JSON.parse(JSON.stringify(sheets(D, B, K)[0].reg)); r.texts.push({ ...r.texts[0], s: 'X' });
  assert.equal(checkSheets([r]).find(c => /overlaps/.test(c.rule)).ok, false) });
test('public page carries no price, and the checker would catch one', () => { const D = fresh(), B = build(D, PARTS), html = page(D, B, sheets(D, B, K), K);
  assert.ok(checkPage(html, PARTS).every(c => c.ok)); assert.equal(checkPage(html.replace('</main>', '<p>$410.01</p></main>'), PARTS)[0].ok, false) });
// Phone version (request 2026-12-14 05:29: sheet 1 on his phone, smallest text 1.5 dp, min 12). Loaded inside the tests so the
// old code, which has no phone output at all, shows red here instead of failing to load the file.
const phoneMod = () => import('./phone.mjs').catch(() => null), viewerMod = () => import('./viewer.mjs').catch(() => null);
test('phone: every sheet has panels whose smallest text reads at 12 dp or more, with no text left off', async () => {
  const ph = await phoneMod(); assert.ok(ph, 'no phone version: the A3 print sheet is the only output');
  const D = fresh(), B = build(D, PARTS), sh = sheets(D, B, K);
  for (const s of sh) { const ps = ph.panels(s.reg), bad = ph.phoneChecks(s.reg, ps).filter(c => !c.ok); assert.deepEqual(bad.map(c => `${c.where} ${c.rule} ${c.why}`), []) } });
test('phone: the whole A3 sheet at phone width is what failed (under 12 dp), and the gate refuses it', async () => {
  const ph = await phoneMod(); assert.ok(ph, 'no phone gate exists');
  const D = fresh(), B = build(D, PARTS), r = sheets(D, B, K)[0].reg; assert.ok(ph.wholeSheetDp(r) < 12, 'whole sheet ' + ph.wholeSheetDp(r));
  const whole = [{ n: 1, x: 10, y: 10, w: 400, h: 277, min: 1 }]; assert.equal(ph.phoneChecks(r, whole).find(c => /12 dp/.test(c.rule)).ok, false) });
test('phone: the phone page carries every sheet and its panels', async () => {
  const ph = await phoneMod(), vw = await viewerMod(); assert.ok(ph && vw, 'no phone page');
  const D = fresh(), B = build(D, PARTS), sh = sheets(D, B, K), html = vw.viewer(sh, Object.fromEntries(sh.map(s => [s.no, ph.panels(s.reg)])));
  const d = JSON.parse(html.match(/const D=(\{.*?\}),A=/)[1]); for (const s of sh) assert.ok(d.p[s.no].length > 0 && html.includes(`value="${s.no}"`), 'sheet ' + s.no) });
// Codex round 2 (2026-12-14 05:15): a joined strip counted in two rows, and network ends named as boxes, not devices.
test('run table pixels add up to the strips installed (a joined strip is not counted twice)', () => { const B = build(fresh(), PARTS), H = B.o.runs.filter(r => r.id[0] === 'H');
  for (const q of H.filter(r => r.tail)) { const t = H.find(r => r.id === q.tail); assert.equal(q.chainN, q.n + t.n, q.id + ' chain total') }
  const perM = H.filter(r => !r.tail)[0].n / H.filter(r => !r.tail)[0].L, want = H.reduce((a, r) => a + r.L * perM, 0), rows = H.reduce((a, r) => a + r.n, 0);
  assert.ok(Math.abs(rows - want) <= H.length, 'rows ' + rows + ' vs strips ' + want.toFixed(1)) });
test('network: every cable end is a device (switch or OCTO), and a switch has its patch lead to the box OCTO', () => { const B = build(fresh(), PARTS), ids = new Set(B.o.nodes.map(n => n.id));
  const dev = e => /( switch| OCTO( \d+)?)$/.test(e) || ids.has(e); assert.deepEqual(B.net.flatMap(n => [n.from, n.to]).filter(e => !dev(e)), []);
  if (B.sw) assert.ok(B.net.some(n => n.from === B.OB + ' switch' && n.to === B.OB + ' OCTO' && n.patch)) });
// Blind review 3 (2026-12-14): a feeder measured straight across the house doorway, a box at 49.9 °C against 50 with no fan,
// and no 0 V shared between boxes that split a data run from its pixels.
test('blind 3: a feeder past the house door at plinth height goes over the door head', () => { const D = fresh(), B = build(D, PARTS), hd = D.doors.house, head = 2.1 + .1;
  const tb = B.T.find(t => t.wall === 'right'); assert.ok(tb, 'a tape box on the right wall');
  const lo = hd.z0 + D.room.d / 2 - .07, hi = hd.z1 + D.room.d / 2 + .07, past = B.o.hsecs.filter(s => s.box === tb.id && s.y < head && ((tb.u < lo && s.at[1] + D.room.d / 2 > hi) || (tb.u > hi && s.at[1] + D.room.d / 2 < lo)));
  assert.ok(past.length > 0, 'a feed past the door'); for (const s of past) assert.ok(s.Lf >= (head - s.y) + Math.abs(s.at[1] + D.room.d / 2 - tb.u), `${s.run} ${s.Lf} m`) });
test('blind 3: no enclosure runs within 5 K of the supply limit without a fan', () => { const B = build(fresh(), PARTS);
  assert.deepEqual(B.all.filter(b => 35 + b.heat.dT > 50 - 5 && !b.fan).map(b => b.id + ' ' + (35 + b.heat.dT).toFixed(1)), []) });
test('blind 3: boxes that split a data run from its pixels share a 0 V bond', () => { const B = build(fresh(), PARTS); assert.ok(B.bond && B.bond.pairs.length, 'no 0 V bond');
  for (const r of B.o.runs.filter(r => r.joined)) { const pb = B.o.hsecs.find(s => s.run === r.id).box; if (pb !== r.ctl) assert.ok(B.bond.pairs.includes(pb + '-' + r.ctl) || B.bond.pairs.includes(r.ctl + '-' + pb), r.id) } });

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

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

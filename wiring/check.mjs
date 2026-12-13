// Drawing-QA gate 1 for the garage wiring set. Reads what build.mjs wrote and fails on anything a reader would trip on.
// Run: node wiring/check.mjs   (exit 0 = all pass, 1 = a failure, 2 = cannot read the build)
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from './build.mjs';
import { A3 } from './svg.mjs';
import { panels, phoneChecks } from './phone.mjs';
import { viewer } from './viewer.mjs';

export function checkSheets(regs) {
  const out = [], P = (rule, where, ok, why = '') => out.push({ rule, where, ok, why });
  for (const r of regs) {
    const S = 'S0' + r.title.no, T = r.texts, tb = r.tb;
    // 1. no two texts overlap (0.2 mm tolerance)
    let bad = [];
    for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) { const a = T[i], b = T[j];
      if (a.x0 + .2 < b.x1 && a.x1 - .2 > b.x0 && a.y0 + .2 < b.y1 && a.y1 - .2 > b.y0) bad.push(`"${a.s}" / "${b.s}"`) }
    P('no text overlaps text', S, !bad.length, bad.slice(0, 4).join('; '));
    // 2. every text inside the border, and none but the title block's own inside the title block
    bad = T.filter(t => t.x0 < A3.m || t.x1 > A3.w - A3.m || t.y0 < A3.m || t.y1 > A3.h - A3.m).map(t => t.s);
    P('all text inside the border', S, !bad.length, bad.slice(0, 4).join('; '));
    bad = tb ? T.slice(0, tb.from).filter(t => t.x1 > tb.x && t.x0 < tb.x + tb.w && t.y1 > tb.y && t.y0 < tb.y + tb.h).map(t => t.s) : ['no title block'];
    P('title block clear of drawing text', S, !bad.length, bad.slice(0, 4).join('; '));
    // 3. every dimension's number matches its drawn length at the view scale (0.5 %)
    bad = r.dims.filter(d => { const L = Math.hypot(d.p2[0] - d.p1[0], d.p2[1] - d.p1[1]) * d.scale; return Math.abs(L - d.value) > Math.max(1, d.value * .005) }).map(d => `${d.label} drawn ${Math.round(Math.hypot(d.p2[0] - d.p1[0], d.p2[1] - d.p1[1]) * d.scale)}`);
    P('dimension values match the drawing at scale', S, !bad.length, bad.slice(0, 4).join('; '));
    // 4. scale stated: every view names a scale or NTS; title block says the one scale, or AS SHOWN when views differ
    const sc = [...new Set(r.views.map(v => v.scale ? '1 : ' + v.scale : 'NTS'))];
    P('title block scale matches the views', S, sc.length > 1 ? r.title.scale === 'AS SHOWN' : r.title.scale === sc[0], `views ${sc.join(', ')}, title ${r.title.scale}`);
    P('title block complete (rev, sheet n of N, change note)', S, !!(r.title.rev && r.title.no && r.title.total === regs.length && r.title.change), '');
    // 5. dimensions only on scaled views
    P('no dimension on a not-to-scale view', S, !(r.dims.length && sc.every(x => x === 'NTS')), '');
  }
  return out;
}
// Phone gate (request 2026-12-14 05:29): every sheet has a phone version, its panels show the smallest text at 12 dp or
// more on a 340 dp picture, no text is left off, and phone.html carries every sheet's panels.
export function checkPhone(regs, phoneHtml) {
  const out = [];
  for (const r of regs) { let ps = []; try { ps = panels(r) } catch (e) {}
    const m = phoneHtml && phoneHtml.match(/const D=(\{.*?\}),A=/), got = m ? (JSON.parse(m[1]).p[r.title.no] || []) : [];
    out.push(...phoneChecks(r, got.map((p, i) => ({ n: i + 1, x: p[0], y: p[1], w: p[2], h: p[3], min: Math.min(...r.texts.filter(t => t.x0 < p[0] + p[2] && t.x1 > p[0] && t.y0 < p[1] + p[3] && t.y1 > p[1]).map(t => t.size || 9)) })))) }
  return out;
}
export function checkPage(html, parts) {
  const out = [], P = (rule, ok, why = '') => out.push({ rule, where: 'index.html', ok, why });
  const money = html.match(/\$\s?\d[\d,]*(\.\d+)?/g) || [];
  P('public page shows no price', !money.length, money.slice(0, 4).join(' '));
  const leaks = Object.values(parts).filter(p => p.buy && p.buy.url && html.includes(p.buy.url)).map(p => p.buy.url);
  P('public page carries no supplier buy link', !leaks.length, leaks.slice(0, 3).join(' '));
  P('public page has the viewport tag', /<meta name="viewport" content="width=device-width,initial-scale=1">/.test(html));
  P('every sheet image has alt text', !/<img(?![^>]*alt=")[^>]*>/.test(html));
  return out;
}
export function checkDesign(B) {
  const out = [], P = (rule, ok, why = '') => out.push({ rule, where: 'design', ok, why });
  for (const c of B.o.checks) P(c.rule, c.ok, `${c.run}: ${c.value} vs ${c.limit}`);
  const nosrc = B.bom.filter(b => !b.src).map(b => b.id); P('every part names its source', !nosrc.length, nosrc.join(' '));
  const nofx = B.fx.filter(f => !['DATASHEET', 'DERIVED', 'ASSUMED', 'UNKNOWN'].includes(f.label) || (f.qty == null) !== (f.label === 'UNKNOWN')).map(f => f.what);
  P('every fixing count is labelled, unknown only where marked', !nofx.length, nofx.join('; '));
  return out;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const HERE = new URL('.', import.meta.url), rd = f => readFileSync(new URL(f, HERE), 'utf8');
  let regs, html, D, parts;
  try { regs = readdirSync(new URL('sheets/', HERE)).filter(f => /^S0\d\.json$/.test(f)).sort().map(f => JSON.parse(rd('sheets/' + f))); html = rd('index.html'); D = JSON.parse(rd('design-garage.json')); parts = JSON.parse(rd('parts.json')).parts }
  catch (e) { console.error('check: run node wiring/build.mjs first:', e.message); process.exit(2) }
  try { const buy = JSON.parse(rd('private/buy.json')).buy; for (const [k, v] of Object.entries(buy)) if (parts[k]) parts[k].buy = v } catch (e) {}
  // nothing the site serves may carry a supplier cost: public data files must have no buy/price/cost key
  const pub = ['parts.json', 'design-garage.json', 'placements.json', ...readdirSync(new URL('sheets/', HERE)).map(f => 'sheets/' + f)], leak = [];
  for (const f of pub) if (/"(buy|price|cost|sell|margin)"\s*:/i.test(rd(f))) leak.push(f);
  const money = [...pub, 'index.html'].filter(f => /(\$\s?\d|AUD\s?\d|\d\s?AUD)/.test(rd(f)));
  // what is on disk must be what the code makes now (Codex 2026-12-14 #8): rebuild in memory and compare
  const { sheets } = await import('./sheets.mjs'), { page } = await import('./page.mjs'), bm = await import('./build.mjs');
  const pub2 = JSON.parse(rd('parts.json')).parts, B2 = bm.build(D, pub2), sh2 = sheets(D, B2, bm), stale = [];
  for (const x of sh2) { if (rd(`sheets/S0${x.no}.svg`) !== x.svg()) stale.push(`S0${x.no}.svg`); if (rd(`sheets/S0${x.no}.json`) !== JSON.stringify(x.reg)) stale.push(`S0${x.no}.json`) }
  if (rd('placements.json') !== bm.placements(D, B2)) stale.push('placements.json');   // every generated served file (Codex round 2 #3)
  if (rd('index.html') !== page(D, B2, sh2, bm)) stale.push('index.html');
  let ph = ''; try { ph = rd('phone.html') } catch (e) {}
  if (ph !== viewer(sh2, Object.fromEntries(sh2.map(s => [s.no, panels(s.reg)])))) stale.push('phone.html');
  const pubCheck = [{ rule: 'public data files carry no price or buy fields', where: 'wiring/', ok: !leak.length, why: leak.join(' ') },
    { rule: 'no money figure in any served wiring file', where: 'wiring/', ok: !money.length, why: money.join(' ') },
    { rule: 'served files match a fresh build (not stale)', where: 'wiring/', ok: !stale.length, why: stale.join(' ') + (stale.length ? ': run node wiring/build.mjs' : '') }];
  const all = [...pubCheck, ...checkDesign(build(D, parts)), ...checkSheets(regs), ...checkPhone(regs, ph), ...checkPage(html, parts)], bad = all.filter(c => !c.ok);
  for (const c of all) if (!c.ok || process.argv.includes('-v')) console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.where}  ${c.rule}${c.why ? '  (' + c.why + ')' : ''}`);
  console.log(`CHECK: ${all.length - bad.length} of ${all.length} pass`); process.exit(bad.length ? 1 : 0);
}

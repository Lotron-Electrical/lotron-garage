// The public page (no prices: a supplier cost never reaches the site) and the private costed list for Citadel.
const esc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const CSS = `:root{--bg:#0b0b0c;--fg:#efeae2;--mut:rgba(239,234,226,.66);--line:rgba(239,234,226,.14);--ok:#7bd88f;--bad:#ff7a7a;--acc:#d9b26f}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}
main{max-width:960px;margin:0 auto;padding:16px}a{color:var(--acc)}h1{font-size:24px;line-height:1.25;margin:8px 0}h2{font-size:18px;line-height:1.3;margin:32px 0 8px}
.sub{color:var(--mut);margin:0 0 16px}.back{display:inline-flex;align-items:center;min-height:48px;padding:0 16px 0 0}
.facts{display:grid;grid-template-columns:auto 1fr;gap:4px 16px;margin:16px 0}.facts dt{color:var(--mut)}.facts dd{margin:0;font-variant-numeric:tabular-nums}
.sheets{display:grid;grid-template-columns:1fr;gap:16px}@media(min-width:720px){.sheets{grid-template-columns:1fr 1fr}}
.sheet{display:block;border:1px solid var(--line);border-radius:8px;overflow:hidden;background:#141416;text-decoration:none;color:var(--fg)}.sheet img{display:block;width:100%;height:auto;background:#fff;aspect-ratio:420/297}
.sheet span{display:block;padding:8px 16px;font-size:14px}
.tw{overflow-x:auto;-webkit-overflow-scrolling:touch;border:1px solid var(--line);border-radius:8px}table{border-collapse:collapse;width:100%;font-size:14px;font-variant-numeric:tabular-nums}
th,td{padding:8px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}th{color:var(--mut);font-weight:600;white-space:nowrap}td:first-child{white-space:nowrap}
@media(max-width:600px){.tw{border:0;overflow:visible}.tw table,.tw tbody,.tw tr,.tw td{display:block}.tw thead{display:none}.tw tr{border:1px solid var(--line);border-radius:8px;margin:0 0 8px;padding:8px 0}.tw td{border:0;padding:4px 16px;white-space:normal;display:grid;grid-template-columns:88px 1fr;gap:8px}.tw td::before{content:attr(data-l);color:var(--mut);font-size:12px;line-height:21px;letter-spacing:.06em;text-transform:uppercase}}
.pass{color:var(--ok)}.fail{color:var(--bad);font-weight:700}ol{padding-left:24px;margin:0}li{margin:0 0 8px}.foot{color:var(--mut);font-size:14px;margin:32px 0 16px}`;
export function page(D, B, sh, K) {
  const runs = B.o.runs, spiBad = B.o.checks.filter(c => /^SPI/.test(c.rule) && !c.ok);
  const maxLead = Math.max(...runs.filter(r => !r.joined).map(r => r.lead)), circ = B.M.circ + B.T.reduce((a, t) => a + t.circ.length, 0);
  let HEAD = [];
  const row = cells => `<tr>${cells.map((c, i) => `<td data-l="${HEAD[i] || ''}">${esc(c)}</td>`).join('')}</tr>`, ok = r => r.joined || r.lead <= 3 + 1e-9;
  const table = (head, rowsFn) => { HEAD = head; const rows = rowsFn(); return `<div class="tw"><table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>\n${rows.join('\n')}\n</tbody></table></div>` };
  return `<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Garage wiring set | Lotron Electrical</title><meta name="description" content="Every part, cable and screw for the garage pixel ceiling, drawn to scale.">
<style>${CSS}</style></head><body><main>
<a class="back" href="../">&larr; Back to the garage</a>
<h1>Garage wiring set</h1>
<p class="sub">Every part, cable and screw for the garage pixel ceiling and its hidden lights, drawn to scale.</p>
<dl class="facts">
<dt>Design</dt><dd>${esc(D.design.garage)}, ${esc(D.design.dots)} dots, ${esc(D.design.hidden.toLowerCase())}</dd>
<dt>Pixels</dt><dd>${D.dots.toLocaleString('en-AU')} dots, ${B.tapeM} m of tape</dd>
<dt>Data runs</dt><dd>${runs.length}, longest ${maxLead.toFixed(2)} m</dd>
<dt>3 m rule</dt><dd class="${spiBad.length ? 'fail' : 'pass'}">${spiBad.length ? spiBad.length + ' FAIL' : 'Every run passes'}</dd>
<dt>Controllers</dt><dd>${B.octTotal} × ENTTEC OCTO MK3</dd>
<dt>Enclosures</dt><dd>${B.all.length} wall boxes</dd>
<dt>Mains</dt><dd>${circ} × 10 A circuits, 30 mA RCBO</dd>
</dl>
<h2>Sheets</h2><p class="sub">Tap a sheet to read it on your phone, panel by panel.</p>
<div class="sheets">${sh.map(s => `<a class="sheet" href="phone.html#s=${s.no}&amp;p=1"><img src="sheets/S0${s.no}.svg" alt="Sheet ${s.no}: ${esc(s.title)}" loading="lazy" width="420" height="297"><span>${s.no}. ${esc(s.title)}</span></a>`).join('\n')}</div>
<p class="sub">A3 print size: ${sh.map(s => `<a href="sheets/S0${s.no}.svg">sheet ${s.no}</a>`).join(', ')}.</p>
<h2>Data runs</h2><p class="sub">Cable from the controller to the first pixel. The limit is 3 m.</p>
${table(['Run', 'What', 'Controller', 'Lead', 'Result'], () => runs.map(r => `<tr><td data-l="Run">${r.id}</td><td data-l="What">${esc(r.what)}</td><td data-l="Controller">${r.joined ? 'via ' + r.joined : esc(r.ctl === 'BOX' ? 'Box A' : r.ctl)}</td><td data-l="Lead">${r.joined ? 'joined' : r.lead.toFixed(2) + ' m'}</td><td data-l="Result" class="${ok(r) ? 'pass' : 'fail'}">${ok(r) ? 'Pass' : 'FAIL'}</td></tr>`))}
<h2>Parts</h2>
${table(['Qty', 'Part', 'Maker', 'Code', 'Where', 'Source'], () => B.bom.map(b => row([b.qty == null ? 'ask' : /^\d/.test(b.unit) ? `${b.qty} × ${b.unit}` : `${b.qty} ${b.unit}`, b.name, b.maker, b.sku, b.note, b.src])))}
<h2>Screws, fixings and joins</h2>
${table(['Qty', 'Item', 'From', 'Rule'], () => B.fx.map(f => row([f.qty == null ? 'ask' : f.qty, f.what, f.label, f.note])))}
<h2>Joinery for the hidden lights</h2>
${table(['Length', 'Piece', 'Source'], () => B.joinery.map(j => row([j.m + ' m', j.what, j.src])))}
<h2>Open questions</h2><p class="sub">Nothing below is guessed on the sheets. Each waits on a site visit or a supplier.</p>
<ol>${B.Q.map(q => `<li>${esc(q)}</li>`).join('\n')}</ol>
<p class="foot">Rev ${K.REV}, ${K.DATE}. Built from the garage simulation's own power engine.</p>
</main></body></html>
`;
}
export function costed(B, DATE) {
  const lines = B.bom.map(b => { const k = b.buy || {}, unitCost = k.price == null ? null : (k.gst === 'inc' ? k.price / 1.1 : k.price);
    const ext = unitCost == null || b.qty == null ? null : Math.round(unitCost * b.qty * 100) / 100;
    return { part: b.name, sku: b.sku, qty: b.qty, unit: b.unit, unitCostExGst: unitCost == null ? null : Math.round(unitCost * 1000) / 1000, priceUnit: k.unit || null, gstOnPage: k.gst || null,
      extExGst: ext, supplier: k.supplier || null, url: k.url || null, read: k.price == null ? null : DATE, lead: k.lead || null, note: k.note || null } });
  const known = lines.filter(l => l.extExGst != null), unknown = lines.filter(l => l.extExGst == null);
  const C = { built: DATE, note: 'PRIVATE: supplier costs. Never on the public site. Quantities from wiring/build.mjs; prices read from the supplier pages named, on the date named. GST "unstated" = the page did not say; taken as ex GST.',
    lines, knownExGst: Math.round(known.reduce((a, l) => a + l.extExGst, 0) * 100) / 100, knownLines: known.length, unknownLines: unknown.length, unknown: unknown.map(l => l.part) };
  C.recorded = B.bom.filter(b => b.buy && b.buy.recorded && b.qty != null).map(b => ({ part: b.name, qty: b.qty, unit: b.unit, each: b.buy.recorded.price, ext: Math.round(b.buy.recorded.price * b.qty * 100) / 100, src: b.buy.recorded.src }));
  C.md = ['# Garage wiring set: costed parts (PRIVATE)', '', C.note, '', '| Qty | Part | Unit ex GST | Ext ex GST | Supplier | Lead time | Link |', '|---|---|---|---|---|---|---|',
    ...lines.map(l => `| ${l.qty ?? 'UNKNOWN'} ${l.unit} | ${l.part} ${l.sku || ''} | ${l.unitCostExGst ?? 'UNKNOWN'}${l.priceUnit ? ' per ' + l.priceUnit : ''} | ${l.extExGst ?? 'UNKNOWN'} | ${l.supplier || 'UNKNOWN'} | ${l.lead || 'UNKNOWN'} | ${l.url || ''} |`),
    '', `Known: ${C.knownLines} lines, $${C.knownExGst} ex GST. Price UNKNOWN: ${C.unknownLines} lines (${C.unknown.join('; ')}).`, '',
    '## Recorded trade costs (not a supplier page; confirm with ENTTEC before quoting)', '', ...C.recorded.map(r => `- ${r.part}: ${r.qty} ${r.unit} x $${r.each.toFixed(2)} = $${r.ext.toFixed(2)} (${r.src})`),
    `- With these: $${(C.knownExGst + C.recorded.reduce((a, r) => a + r.ext, 0)).toFixed(2)} ex GST, still missing ${C.unknownLines - C.recorded.length} lines.`, ''].join('\n');
  return C;
}

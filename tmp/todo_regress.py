# Regression for the todo-1215 branch: features Lloyd already uses, at 390x844 and 362x600, no ?bom (the public page).
# python tmp/todo_regress.py <repo_dir> <port>      prints PASS/FAIL per line and REGRESSION: PASS n of n
import sys, json, threading, http.server, functools
from playwright.sync_api import sync_playwright
ROOT, PORT = sys.argv[1], int(sys.argv[2])
http.server.SimpleHTTPRequestHandler.log_message = lambda *a: None
srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
res = []
def ok(n, c, i=''):
    res.append(bool(c)); print(('PASS ' if c else 'FAIL ') + n + (' ' + json.dumps(i) if i != '' else ''), flush=True)
try:
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
        try:
            for vw, vh in [(390, 844), (362, 600)]:
                pg = b.new_page(viewport={'width': vw, 'height': vh}, device_scale_factor=2, is_mobile=True, has_touch=True)
                errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
                pg.goto(f'http://127.0.0.1:{PORT}/index.html', wait_until='load', timeout=90000)
                pg.wait_for_function('()=>window.__enter&&window.__hid&&window.__lux&&window.__lux().n>0', timeout=120000); pg.wait_for_timeout(1500)
                pg.evaluate("window.__enter('garage')"); pg.wait_for_selector('#selOk', state='visible', timeout=120000); pg.wait_for_timeout(2000)
                pg.click('#selOk'); pg.wait_for_timeout(8000)
                t = f'{vw}x{vh}'
                ok(f'{t} prices stay hidden (no ?prices/?bom)', pg.evaluate("()=>document.documentElement.classList.contains('noprice')&&document.getElementById('inst').hidden"))
                r = pg.evaluate("()=>{const a=__lux().mean;__hid({cove:true});const b=__lux().mean,h=__hid();__hid({cove:false});return {a,b,m:h.m,price:h.price}}")
                ok(f'{t} cove still builds and prices per metre', r['m'] > 0 and r['price'] > 0 and r['b'] > r['a'], r)
                s = pg.evaluate("()=>{const o=__ins(0);const n=o.n,ts=[];for(let i=0;i<n;i++)ts.push(__ins(i).step);__ins(null);return {n,ts,closed:document.getElementById('insCard').hidden}}")
                ok(f'{t} install walkthrough without hidden lights: 10 steps, closes', s['n'] == 10 and s['closed'], s['ts'])
                w = pg.evaluate("()=>{const p=__power();return {bom:p.bom.length,hid:p.bom.filter(x=>/Hidden/.test(x.part)).length}}")
                ok(f'{t} parts list unchanged with hidden lights off', w['bom'] > 5 and w['hid'] == 0, w)
                lx = pg.evaluate("()=>{const r=__lux();return r}")
                ok(f'{t} floor lux figure as before (896 dots, 250 mm)', lx['mean'] == 593 if vw == 390 else lx['mean'] > 0, lx)
                art = pg.evaluate("()=>!!document.querySelector('[data-dec=\"art\"],[data-k=\"art\"],[data-v=\"art\"]')")
                ok(f'{t} wall art toggle still present (0c11ffd)', art)
                ok(f'{t} no page errors', not errs, errs[:3])
                pg.close()
        finally: b.close()
finally: srv.shutdown()
print(f'REGRESSION: {"PASS" if all(res) else "FAIL"} {sum(res)} of {len(res)}'); sys.exit(0 if all(res) else 1)

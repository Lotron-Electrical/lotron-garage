"""The Design panel opens straight onto its final phone layout and stays there; the scroll hint never shows over the panel or the DESIGN button.
Headless phone (412x846 touch, Lloyd's Chrome viewport). usage: python tests/panel_open_stable.py <out dir> [tag] [page or live url]
Rows: garage-panel-open-stable (REGRESSION-CHECKLIST.md). Checks, on the Ceiling page: the pager state and panel height read 60 ms after
the DESIGN tap equal the ones 2 s later and after a browser-bar resize; no scroll inside the panel; the hint is invisible within 60 ms of
opening and its box never overlaps the DESIGN button when closed; the panel closes by HIDE PANEL. Resource cost: one headless Chromium and
one local HTTP server thread, closed in finally. Exits 1 on any FAIL."""
import sys, os, json, base64, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright
ROOT = os.environ.get('RC_ROOT') or os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OUT = sys.argv[1]; TAG = sys.argv[2] if len(sys.argv) > 2 else 'run'; PAGE = sys.argv[3] if len(sys.argv) > 3 else 'index.html'
os.makedirs(OUT, exist_ok=True); res = {'tag': TAG, 'page': PAGE, 'checks': []}
def ok(name, cond, detail=''):
    res['checks'].append({'name': name, 'pass': bool(cond), 'detail': detail}); print(('PASS ' if cond else 'FAIL ') + name, detail, flush=True)
def shot(pg, name):
    p = os.path.join(OUT, f'{TAG}-{name}.png'); cdp = pg.context.new_cdp_session(pg)
    open(p, 'wb').write(base64.b64decode(cdp.send('Page.captureScreenshot', {'format': 'png'})['data'])); cdp.detach(); return p
READ = """()=>{const d=document.getElementById('designer'),pg=d.querySelector('.phpg'),r=d.getBoundingClientRect(),s=document.querySelector('.hero a.seework'),
  sr=s.getBoundingClientRect(),cs=getComputedStyle(s),c=document.getElementById('collapse').getBoundingClientRect();
  return {min:d.classList.contains('min'),h:Math.round(r.height),scroll:d.scrollHeight-d.clientHeight,pager:pg&&!pg.hidden?pg.querySelector('span').textContent:'none',
    hintOp:+cs.opacity,hintVis:cs.display!=='none'&&cs.visibility!=='hidden'&&+cs.opacity>0.05,
    hintOverPanel:!(sr.bottom<=r.top||sr.top>=r.bottom||sr.right<=r.left||sr.left>=r.right),
    hintOverBtn:!(sr.bottom<=c.top||sr.top>=c.bottom||sr.right<=c.left||sr.left>=c.right),hint:[sr.top,sr.bottom].map(Math.round),btn:[c.top,c.bottom].map(Math.round)}}"""
srv = None
if PAGE.startswith('http'): URL = PAGE
else:
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=ROOT)); srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start(); URL = f'http://127.0.0.1:{srv.server_address[1]}/{PAGE}'
try:
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True, args=['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'])
        try:
            pg = b.new_page(viewport={'width': 412, 'height': 846}, device_scale_factor=2, is_mobile=True, has_touch=True)
            errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.goto(URL, wait_until='load'); pg.wait_for_function('window.__enter && window.__IM && window.__IM()', timeout=120000); pg.wait_for_timeout(1500)
            pg.evaluate("window.__enter()"); pg.wait_for_timeout(4000)
            pg.evaluate("{const o=document.getElementById('selOk');if(o&&o.offsetParent)o.click()}"); pg.wait_for_timeout(2500)
            pg.evaluate("{const d=document.getElementById('designer');if(!d.classList.contains('min'))document.getElementById('collapse').click()}"); pg.wait_for_timeout(1500)
            c = pg.evaluate(READ); shot(pg, '1-closed'); print('closed', json.dumps(c))
            ok('closed: the hint does not touch the DESIGN button', c['min'] and not c['hintOverBtn'], json.dumps(c))
            pg.evaluate("window.__ph&&window.__ph('ceil')")
            pg.evaluate("dispatchEvent(new PointerEvent('pointerdown'))"); pg.wait_for_timeout(900)   # a touch wakes the controls: the hint is up when the tap lands
            v = pg.evaluate(READ); ok('closed and awake: the hint shows', v['hintVis'], json.dumps(v)); shot(pg, '1b-closed-awake')
            pg.evaluate("document.getElementById('collapse').click()"); pg.wait_for_timeout(60); a = pg.evaluate(READ); shot(pg, '2-open-60ms')
            pg.wait_for_timeout(2000); z = pg.evaluate(READ); shot(pg, '3-open-2s')
            print('60ms', json.dumps(a)); print('2s', json.dumps(z))
            ok('open: hint hidden within 60 ms', not a['hintVis'], json.dumps(a))
            ok('open: hint never over the panel at 2 s', not (z['hintVis'] and z['hintOverPanel']), json.dumps(z))
            ok('open: the first layout is the final one (pager)', a['pager'] == z['pager'], f"{a['pager']} -> {z['pager']}")
            ok('open: the first layout is the final one (height)', abs(a['h'] - z['h']) <= 2, f"{a['h']} -> {z['h']}")
            ok('open: no scroll inside the panel', z['scroll'] <= 1 and a['scroll'] <= 1, f"{a['scroll']} / {z['scroll']}")
            pg.set_viewport_size({'width': 412, 'height': 902}); pg.wait_for_timeout(800); y = pg.evaluate(READ); shot(pg, '4-bar-hidden')
            pg.set_viewport_size({'width': 412, 'height': 846}); pg.wait_for_timeout(800); w = pg.evaluate(READ)
            print('bar', json.dumps(y), json.dumps(w))
            ok('browser bar in and out: the layout holds', y['pager'] == z['pager'] == w['pager'] and abs(w['h'] - z['h']) <= 2, f"{z['pager']} {y['pager']} {w['pager']} h {z['h']} {y['h']} {w['h']}")
            pg.evaluate("document.getElementById('collapse').click()"); pg.wait_for_timeout(1200); e = pg.evaluate(READ); shot(pg, '5-closed-again')
            ok('closes by its own button', e['min'], json.dumps(e))
            ok('no page errors', not errs, json.dumps(errs[:3]))
        finally: b.close()
finally:
    if srv: srv.shutdown(); srv.server_close()
fails = [c['name'] for c in res['checks'] if not c['pass']]; res['result'] = 'PASS' if not fails else 'FAIL'
json.dump(res, open(os.path.join(OUT, f'{TAG}-panel_open_stable.json'), 'w'), indent=1)
print(f"panel_open_stable: {res['result']} {len(res['checks']) - len(fails)} of {len(res['checks'])}", flush=True); sys.exit(1 if fails else 0)

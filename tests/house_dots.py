"""No dot lights inside the walk-through house; the garage keeps its dots. Headless phone (390x844 touch).
usage: python tests/house_dots.py <out dir> [tag] [page or live url]   (page: a file in the repo root, default index.html)
Rows: house-no-dots (REGRESSION-CHECKLIST.md), Lloyd 2026-12-20 "No dots inside the house like this. Looks gross as hell".
Checks: the garage studio opens on its dot ceiling; entering the house at the hallway, every room but the house's garage
has a ceiling with no dot pixel in it (no PXL60 dot, no dot cables), the garage room keeps its dots; shots of the hallway.
Resource cost: one headless Chromium + one local HTTP server thread, both closed in finally. Exits 1 on any FAIL."""
import sys, os, json, base64, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = os.environ.get('RC_ROOT') or os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OUT = sys.argv[1]
TAG = sys.argv[2] if len(sys.argv) > 2 else 'run'
PAGE = sys.argv[3] if len(sys.argv) > 3 else 'index.html'
os.makedirs(OUT, exist_ok=True)
res = {'tag': TAG, 'page': PAGE, 'checks': []}

def ok(name, cond, detail=''):
    res['checks'].append({'name': name, 'pass': bool(cond), 'detail': detail}); print(('PASS ' if cond else 'FAIL ') + name, detail, flush=True)

def shot(pg, name):
    p = os.path.join(OUT, f'{TAG}-{name}.png'); cdp = pg.context.new_cdp_session(pg)
    open(p, 'wb').write(base64.b64decode(cdp.send('Page.captureScreenshot', {'format': 'png'})['data'])); cdp.detach(); return p

srv = None
if PAGE.startswith('http'): URL = PAGE
else:
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=ROOT)); srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    URL = f'http://127.0.0.1:{srv.server_address[1]}/{PAGE}'
try:
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True, args=['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'])
        try:
            pg = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
            errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.goto(URL, wait_until='load')
            pg.wait_for_function('window.__enter && window.__IM && window.__IM()', timeout=120000); pg.wait_for_timeout(2000)
            g = pg.evaluate("({n:window.__IM().count,px:!!document.querySelector('.designer [data-k=style][data-v=dots].on')})")
            ok('garage studio keeps its dot ceiling', g['n'] > 100 and g['px'], json.dumps(g))
            t = pg.evaluate("['hallway','theatre','bathroom','bedroom','kitchen','lounge','garage'].map(id=>[id,window.__roomLook?window.__roomLook(id).style:'?'])")
            ok('street view: the house rooms show no dots, its garage does', all((s == 'dots') == (i == 'garage') for i, s in t), json.dumps(t))
            pg.evaluate("window.__enter('hallway')"); pg.wait_for_timeout(6000)
            pg.evaluate("{const d=document.getElementById('designer');if(d)d.classList.add('min')}"); pg.wait_for_timeout(1500)
            shot(pg, 'hallway')
            h = pg.evaluate("window.__houseLights?window.__houseLights():null")
            ok('house lights readable', bool(h), json.dumps(h))
            for r in (h or []):
                if r['id'] == 'garage': ok('house garage keeps its dots', r['kind'] == 'dot' and r['n'] > 0 and r.get('pxVis', 0) > 0, json.dumps(r))
                else: ok(f"no dots in the {r['id']}", r['kind'] != 'dot' and not r['px'] and r['n'] > 0 and r.get('pxVis', 1) == 0, json.dumps(r))
            on = pg.evaluate("[...document.querySelectorAll('.designer [data-k=style].on')].filter(b=>!b.hidden).map(b=>b.dataset.v)")
            ok('hallway panel shows its ceiling style picked', len(on) == 1 and on[0] != 'dots', json.dumps(on))
            hall = next((r for r in (h or []) if r['id'] == 'hallway'), {})
            # the garage's bar spacing never reaches the house: dense 300 mm bars in the garage, then the same hallway bar count
            pg2 = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
            pg2.on('pageerror', lambda e: errs.append(str(e)))
            pg2.goto(URL, wait_until='load'); pg2.wait_for_function('window.__enter && window.__IM && window.__IM()', timeout=120000); pg2.wait_for_timeout(1500)
            pg2.evaluate("document.querySelector('[data-bsp=\"300\"]').click()"); pg2.wait_for_timeout(800)
            g1 = pg2.evaluate("window.__IM().count")
            pg2.evaluate("window.__enter('hallway')"); pg2.wait_for_timeout(6000)
            h2 = pg2.evaluate("window.__houseLights()"); hall2 = next((r for r in h2 if r['id'] == 'hallway'), {})
            ok('garage 300 mm bars leave the house bars alone', hall2.get('n') == hall.get('n') and hall2.get('kind') == 'bar', f"garage bars {g1}, hallway {hall.get('n')} -> {hall2.get('n')}")
            pg2.evaluate("window.__space('garage')"); pg2.wait_for_timeout(2500)   # the garage reopens on its own default ceiling (old code too)
            pg2.evaluate("document.querySelector('.designer [data-k=style][data-v=linear]').click()"); pg2.wait_for_timeout(1200)
            g2 = pg2.evaluate("window.__IM().count")
            ok('back in the garage, Linear is still at its 300 mm', g2 == g1, f"{g1} -> {g2}")
            pg2.close()
            ok('no page errors', not errs, json.dumps(errs[:3]))
        finally: b.close()
finally:
    if srv: srv.shutdown(); srv.server_close()
fails = [c['name'] for c in res['checks'] if not c['pass']]
res['result'] = 'PASS' if not fails else 'FAIL'
json.dump(res, open(os.path.join(OUT, f'{TAG}-house_dots.json'), 'w'), indent=1)
print(f"house_dots: {res['result']} {len(res['checks']) - len(fails)} of {len(res['checks'])}", flush=True)
sys.exit(1 if fails else 0)

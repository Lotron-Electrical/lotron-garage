"""Regression for the wall art change: the things around it that Lloyd already uses still work.
  python tmp/wallart_regress.py      (repo root; serves it on a free port and stops the server itself)
  1 page loads into the garage with no page errors
  2 every Decor toggle turns on and off and the decor rebuilds (mirror, cases, art, sign, turntable, logo, lounge, workshop)
  3 Wall art off fetches no art files (nothing extra on a phone that never turns it on)
  4 the ceiling colour picker still recolours the room (__hue changes the ceiling scheme)
  5 photo mode opens and traces with the new prints hanging, then closes
Prints PASS/FAIL per check, exits 1 on any FAIL.
"""
import http.server, os, socket, sys, threading
from functools import partial
from playwright.sync_api import sync_playwright

s = socket.socket(); s.bind(('127.0.0.1', 0)); PORT = s.getsockname()[1]; s.close()


class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), partial(Q, directory=os.getcwd()))
threading.Thread(target=srv.serve_forever, daemon=True).start()
fails = []


def check(n, ok, d):
    print(('PASS ' if ok else 'FAIL ') + n + ': ' + d)
    if not ok: fails.append(n)


try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
        pg = b.new_context(viewport={'width': 412, 'height': 915}, is_mobile=True, has_touch=True).new_page()
        errs, art_req = [], []
        pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        pg.on('request', lambda r: '/art/' in r.url and art_req.append(r.url))
        pg.goto(f'http://127.0.0.1:{PORT}/index.html'); pg.wait_for_function('!!(window.__enter&&window.__dec)', timeout=60000); pg.wait_for_timeout(2500)
        pg.evaluate("__enter('garage')"); pg.wait_for_selector('#selOk', state='visible', timeout=60000); pg.wait_for_timeout(1500); pg.click('#selOk'); pg.wait_for_timeout(4000)
        check('1 load', not errs, 'garage entered, no page errors' if not errs else ' | '.join(errs[:3]))
        bad = []
        for k in ['mirror', 'cab', 'art', 'sign', 'turn', 'logo', 'lounge', 'shop']:
            on = pg.evaluate('k=>{const r=__dec({[k]:true});return r[k]}', k)
            pg.wait_for_timeout(150)
            off = pg.evaluate('k=>{const r=__dec({[k]:false});return r[k]}', k)
            btn = pg.evaluate("k=>{const b=document.querySelector(`[data-dec=${k}]`);return b&&b.getAttribute('aria-pressed')}", k)
            if not (on is True and off is False and btn == 'false'): bad.append(f'{k}:{on}/{off}/{btn}')
        check('2 decor toggles', not bad and not errs, 'all 8 on/off, buttons back to unpressed' if not bad else ', '.join(bad))
        n_after_toggle = len(art_req)
        pg2 = b.new_context(viewport={'width': 412, 'height': 915}, is_mobile=True, has_touch=True).new_page(); req2 = []
        pg2.on('request', lambda r: '/art/' in r.url and req2.append(r.url))
        pg2.goto(f'http://127.0.0.1:{PORT}/index.html'); pg2.wait_for_function('!!(window.__enter&&window.__dec)', timeout=60000); pg2.wait_for_timeout(1500)
        pg2.evaluate("__enter('garage')"); pg2.wait_for_selector('#selOk', state='visible', timeout=60000); pg2.click('#selOk'); pg2.wait_for_timeout(3000)
        pg2.evaluate('__dec({mirror:true,cab:true,sign:true})'); pg2.wait_for_timeout(1500)
        check('3 no fetch when off', not req2, 'Wall art off: 0 art files fetched' if not req2 else f'{len(req2)} fetched: {req2[:2]}')
        pg2.close()
        c0 = pg.evaluate('__ceil().hi'); pg.evaluate('__hue(200)'); pg.wait_for_timeout(500); c1 = pg.evaluate('__ceil().hi')
        check('4 colour picker', c0 != c1 and pg.evaluate('__ceil().col') == 'pick', f'ceiling hi {c0} -> {c1}')
        pg.evaluate('__dec({art:true})'); pg.wait_for_function('__art().every(x=>x.a&&x.b)', timeout=30000)
        sel = '#photoBtn' if pg.evaluate("!!document.querySelector('#photoBtn')") else None
        if sel:
            pg.evaluate(f"document.querySelector('{sel}').click()")
            try:
                pg.wait_for_function('__photo().samples>=1', timeout=200000); smp = pg.evaluate('__photo().samples')
                pg.evaluate("document.querySelector('#phX').click()"); pg.wait_for_timeout(800); closed = not pg.evaluate('__photo().on')
                check('5 photo mode', closed and not errs, f'traced {smp} samples with the prints up, closed again' + ('' if not errs else ' | ' + errs[0]))
            except Exception as e:
                check('5 photo mode', False, 'no samples: ' + str(e)[:150] + ' ' + str(pg.evaluate('__photo()')))
        else:
            check('5 photo mode', False, 'photo button not found')
        b.close()
finally:
    srv.shutdown(); srv.server_close()
print('REGRESSION:', 'FAIL ' + ', '.join(fails) if fails else 'PASS')
sys.exit(1 if fails else 0)

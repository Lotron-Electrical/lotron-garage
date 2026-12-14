"""Phone-width shots of the wall art in the live view (bloom, tone map, real lights).
  python tmp/wallart_shots.py <out dir> <prefix> [hue ...]     (run from the repo root; serves it, stops the server itself)
Right wall from the room's left side, then left wall from the right side, then (for each hue) the colour-change print, then
the lenticular road print from its left and its right. Works on the old page too (before shots): it only uses __dec/__fly.
"""
import http.server, os, socket, sys, threading
from functools import partial
from playwright.sync_api import sync_playwright

OUT, PRE = sys.argv[1], sys.argv[2]; HUES = [int(h) for h in sys.argv[3:]]
os.makedirs(OUT, exist_ok=True)
s = socket.socket(); s.bind(('127.0.0.1', 0)); PORT = s.getsockname()[1]; s.close()


class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), partial(Q, directory=os.getcwd()))
threading.Thread(target=srv.serve_forever, daemon=True).start()
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
        pg = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True).new_page()
        pg.goto(f'http://127.0.0.1:{PORT}/index.html'); pg.wait_for_function('!!(window.__enter&&window.__dec)', timeout=60000); pg.wait_for_timeout(2500)
        pg.evaluate("__enter('garage')"); pg.wait_for_selector('#selOk', state='visible', timeout=60000); pg.wait_for_timeout(1500); pg.click('#selOk'); pg.wait_for_timeout(4000)
        pg.evaluate('__dec({art:true,mirror:false})'); pg.wait_for_timeout(2500)
        if pg.is_visible('#fsBtn'): pg.evaluate("document.getElementById('fsBtn').click()"); pg.wait_for_timeout(1500)   # phone full screen: the 3D view fills the screen
        W, D = pg.evaluate('__GW()'), pg.evaluate('__GD()')

        def fly(tag, pos, tgt, wait=4500):
            pg.evaluate('([p,t])=>__fly(p,t)', [pos, tgt]); pg.wait_for_timeout(wait)
            pg.screenshot(path=os.path.join(OUT, f'{PRE}-{tag}.png')); print('shot', tag)
        fly('right-wall', [-W / 2 + .8, 1.6, -D / 2 + 1.0], [W / 2, 1.5, 0])
        fly('left-wall', [W / 2 - .8, 1.6, -D / 2 + 1.0], [-W / 2, 1.5, 0])
        L = D - 2
        for h in HUES:
            pg.evaluate('h=>__hue(h)', h); pg.wait_for_timeout(2500)
            fly(f'cc-hue{h}', [W / 2 - .7, 1.65, L / 4], [-W / 2, 1.55, L / 4])
        fly('road-from-left', [W / 2 - .7, 1.65, -L / 4 - 1.3], [-W / 2, 1.55, -L / 4])
        fly('road-from-right', [W / 2 - .7, 1.65, -L / 4 + 1.3], [-W / 2, 1.55, -L / 4])
        b.close()
finally:
    srv.shutdown(); srv.server_close()

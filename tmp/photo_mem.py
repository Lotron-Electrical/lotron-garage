"""Photo mode alone, with or without ?person: python tmp/photo_mem.py [person]. Prints samples and seconds; hwq prints peak memory."""
import http.server, os, socket, sys, threading, time
from functools import partial
from playwright.sync_api import sync_playwright
s = socket.socket(); s.bind(('127.0.0.1', 0)); PORT = s.getsockname()[1]; s.close()
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), partial(Q, directory=os.getcwd()))
threading.Thread(target=srv.serve_forever, daemon=True).start()
q = '?person' if 'person' in sys.argv else ''
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
        pg = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True).new_page()
        pg.goto(f'http://127.0.0.1:{PORT}/index.html{q}'); pg.wait_for_function('!!(window.__enter&&window.__carObj)', timeout=90000); pg.wait_for_timeout(2000)
        pg.evaluate("__enter('garage')"); pg.wait_for_selector('#selOk', state='visible', timeout=90000); pg.wait_for_timeout(1500); pg.click('#selOk')
        pg.wait_for_function('!!__carObj()', timeout=90000); pg.wait_for_timeout(5000)
        if q: pg.wait_for_function('__person().placed', timeout=60000)
        t0 = time.time(); pg.evaluate("document.querySelector('#photoBtn').click()")
        try:
            pg.wait_for_function('__photo().samples>=1', timeout=280000); print('PHOTO', q or 'no-person', 'samples', pg.evaluate('__photo().samples'), f'{time.time()-t0:.0f}s')
        except Exception as e: print('PHOTO', q or 'no-person', 'TIMEOUT', f'{time.time()-t0:.0f}s')
        b.close()
finally:
    srv.shutdown()

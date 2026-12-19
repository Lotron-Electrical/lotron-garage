# The whole garage page with "This device" on: frames a second before and during, errors, and shots of the ceiling.
#   python tests/live_show.py <site dir> <out dir> <label> [git ref]     needs live-track.wav from live_page.py in <out dir>
import functools, http.server, json, os, socketserver, subprocess, sys, threading
from playwright.sync_api import sync_playwright
SITE, OUT, LABEL = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2]), sys.argv[3]; REF = sys.argv[4] if len(sys.argv) > 4 else None
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        p = self.path.split('?')[0].lstrip('/'); body = None
        if p == 'player.html': body, ct = b'<!doctype html><title>LIVETRACK</title><audio id=a src=live-track.wav loop></audio>', 'text/html'
        elif p == 'live-track.wav': body, ct = open(f'{OUT}/live-track.wav', 'rb').read(), 'audio/wav'
        elif REF and (p == 'index.html' or p.startswith('director/')):
            r = subprocess.run(['git', 'show', f'{REF}:{p}'], cwd=SITE, capture_output=True)
            if r.returncode == 0: body, ct = r.stdout, 'text/html' if p.endswith('html') else 'text/javascript'
        if body is None: return super().do_GET()
        self.send_response(200); self.send_header('content-type', ct); self.send_header('content-length', str(len(body))); self.end_headers(); self.wfile.write(body)
socketserver.ThreadingTCPServer.request_queue_size = 64   # the default 5 drops script files when a page asks for many at once
S = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(H, directory=SITE)); S.daemon_threads = True
threading.Thread(target=S.serve_forever, daemon=True).start(); BASE = f'http://127.0.0.1:{S.server_address[1]}/'
FPS = "new Promise(r=>{let n=0,t=performance.now();const f=()=>{n++;performance.now()-t<4000?requestAnimationFrame(f):r(+(n/4).toFixed(1))};f()})"
try:
    with sync_playwright() as pw:
        br = pw.chromium.launch(channel='chrome', headless=True, ignore_default_args=['--mute-audio'], args=['--disable-audio-output', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required',
            '--auto-select-tab-capture-source-by-title=LIVETRACK', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'])
        ctx = br.new_context(viewport={'width': 960, 'height': 600}); play = ctx.new_page(); play.goto(BASE + 'player.html')
        pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200])); pg.on('console', lambda m: errs.append(m.text[:200]) if 'Director Live' in m.text else None)
        pg.goto(BASE + 'index.html?nopeople', wait_until='load', timeout=90000); pg.wait_for_function('!!(window.__enter&&window.__carObj)', timeout=90000); pg.wait_for_timeout(1500)
        pg.evaluate("__enter('garage')"); pg.wait_for_selector('#selOk', state='visible', timeout=90000); pg.wait_for_timeout(1000); pg.evaluate("document.querySelector('#selOk').click()"); pg.wait_for_function('!!__carObj()', timeout=90000); pg.wait_for_timeout(2500); pg.bring_to_front()
        res = dict(label=LABEL, before=pg.evaluate(FPS)); play.evaluate("a.play()"); pg.evaluate("document.querySelector('#musDev').click()"); pg.wait_for_function("window.__mu.on&&window.__mu.kind==='dev'", timeout=60000)
        pg.bring_to_front()   # starting a share puts the shared tab in front, and Chrome holds the tab behind it to about 1 frame a second
        pg.wait_for_timeout(12000); res['during'] = pg.evaluate(FPS); res['status'] = pg.evaluate('window.__mu.show.status()')
        for k in range(4): pg.screenshot(path=f'{OUT}/show-{LABEL}-{k}.png'); pg.wait_for_timeout(350)
        res['errors'] = errs; br.close(); print(json.dumps(res), flush=True)
finally: S.shutdown()

# The garage page's Mic mode on the live beat clock: python tests/live_mic.py <site dir> <folder holding live-track.wav from live_page.py>
# Plays the known 124 BPM track in as the microphone and checks the page finds the tempo, raises no error and lets go on Off.
import functools, http.server, os, socketserver, sys, threading
from playwright.sync_api import sync_playwright
SITE, OUT = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2])
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
socketserver.ThreadingTCPServer.request_queue_size = 64   # the default 5 drops script files when a page asks for many at once
S = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(H, directory=SITE)); S.daemon_threads = True
threading.Thread(target=S.serve_forever, daemon=True).start()
ok = off = False; res = None
try:
    with sync_playwright() as pw:
        br = pw.chromium.launch(channel='chrome', headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required',
            '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', f'--use-file-for-fake-audio-capture={os.path.join(OUT, "live-track.wav")}'])
        ctx = br.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=1); pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:200])); pg.on('console', lambda m: errs.append(m.text[:200]) if 'Mic beat' in m.text else None)
        pg.goto(f'http://127.0.0.1:{S.server_address[1]}/index.html?nopeople', wait_until='load', timeout=90000); pg.wait_for_function('!!(window.__enter&&window.__carObj)', timeout=90000); pg.wait_for_timeout(1500)
        pg.evaluate("document.querySelector('#musRow [data-mus=\"mic\"]').click()"); pg.wait_for_function('window.__mu.on&&!!window.__mu.ear', timeout=40000)
        seen = []
        for _ in range(7):
            pg.wait_for_timeout(3000); seen.append(pg.evaluate("(()=>{const m=window.__mu,s=m.ear.state(m.ac.currentTime);return [s.locked,+m.bpm.toFixed(1),m.mode,s.section,m.beatN]})()"))
        print('mic', seen); ok = seen[-1][0] and abs(seen[-1][1] / 124 - 1) < .02 and not errs
        # what the tracker costs a slow phone: processor slowed 6 times, frames a second with it and then without it
        FPS = "new Promise(r=>{let n=0,t=performance.now();const f=()=>{n++;performance.now()-t<5000?requestAnimationFrame(f):r(+(n/5).toFixed(1))};f()})"
        cdp = ctx.new_cdp_session(pg); cdp.send('Emulation.setCPUThrottlingRate', {'rate': 6}); pg.wait_for_timeout(1500); w1 = pg.evaluate(FPS)
        pg.evaluate("window.__mu.ear.destroy()"); pg.wait_for_timeout(1000); wo = pg.evaluate(FPS)
        cdp.send('Emulation.setCPUThrottlingRate', {'rate': 1}); print('processor slowed 6x: frames a second with the tracker', w1, 'without', wo)
        pg.evaluate("document.querySelector('#musRow [data-mus=\"off\"]').click()"); pg.wait_for_timeout(500); off = pg.evaluate('window.__mu.ear===null&&!window.__mu.on')
        print('PASS' if ok and off else 'FAIL', 'tempo found', seen[-1][1], 'released on Off', off, 'errors', errs); br.close()
finally: S.shutdown()
sys.exit(0 if ok and off else 1)

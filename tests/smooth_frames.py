# Keep-test for Lloyd 2026-12-20 "The garage simulation is hitting lag sometimes", at phone size (390x844, touch, real GPU, processor slowed 2 times):
#   the page freezes when a car is picked (a copy of a car must not write out its pictures), and stutters while the other cars are got ready.
#   python -u tests/smooth_frames.py <site dir> [hang|quiet]      hang = the index worker's code never arrives, quiet = it stops answering after 5 parts: the car must still become solid
#   about a minute and a half; run it on a machine with a graphics card that is not busy
import functools, http.server, os, socketserver, sys, threading, time
from playwright.sync_api import sync_playwright
SITE = sys.argv[1]; HANG = 'hang' in sys.argv; QUIET = 'quiet' in sys.argv
HOOK = (b"{const P=WebGL2RenderingContext.prototype,f=P.linkProgram;window.__links=0;P.linkProgram=function(...a){window.__links++;return f.apply(this,a)}}{const W=Worker;window.__ix=[];window.Worker=class extends W{constructor(u,o){super(u,o);if(o&&o.type==='module'){__ix.push(this);this.n=0;this.addEventListener('message',()=>this.n++)}}terminate(){this.gone=1;super.terminate()}}}window.__roots=()=>Object.values(libCache);{const p=THREE.BufferGeometry.prototype,f=p.computeBoundsTree;window.__onPage=0;p.computeBoundsTree=function(...a){window.__onPage++;return f.apply(this,a)}};window.__camPos=")
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        if self.path.split('?')[0] in ('/', '/index.html'):
            b = open(os.path.join(SITE, 'index.html'), 'rb').read().replace(b'window.__camPos=', HOOK, 1)
            if HANG: b = b.replace(b'https://cdn.jsdelivr.net/npm/three-mesh-bvh@0.7.6/+esm', b'http://%s/hang.js' % self.headers['Host'].encode())
            if QUIET: b = b.replace(b'postMessage({id:d.id,roots', b'self.n=(self.n||0)+1;if(self.n>5)return;postMessage({id:d.id,roots')
            self.send_response(200); self.send_header('Content-Type', 'text/html'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b); return
        if self.path == '/hang.js': time.sleep(120); return
        return super().do_GET()
Q.extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.mjs': 'text/javascript'}
HTTP = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=SITE)); HTTP.daemon_threads = True; threading.Thread(target=HTTP.serve_forever, daemon=True).start()
fails = []
def check(n, ok, d):
    print(('PASS ' if ok else 'FAIL ') + n + ': ' + str(d)[:400], flush=True)
    if not ok: fails.append(n)
FRAMES = "(()=>{window.__F=[];let l=performance.now();const f=()=>{const n=performance.now();__F.push(n-l);l=n;requestAnimationFrame(f)};requestAnimationFrame(f)})()"
STILL = "!document.querySelector('.hero').classList.contains('car-moving')"
with sync_playwright() as p:
    br = p.chromium.launch(channel=os.environ.get('PW_CHANNEL') or None, args=['--use-angle=d3d11', '--enable-gpu-rasterization', '--ignore-gpu-blocklist', '--force_high_performance_gpu'])
    cx = br.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, device_scale_factor=2); pg = cx.new_page(); errs = []; pg.set_default_timeout(90000)
    pg.on('pageerror', lambda e: errs.append(str(e)[:300])); pg.add_init_script(FRAMES); cd = cx.new_cdp_session(pg)
    pg.goto(f'http://127.0.0.1:{HTTP.server_address[1]}/index.html', wait_until='load'); pg.wait_for_function('!!(window.__enter&&window.__roots)')
    cd.send('Emulation.setCPUThrottlingRate', {'rate': 2}); click = lambda s: pg.evaluate("s=>{const b=document.querySelector(s);b&&b.click()}", s)
    pg.wait_for_function("document.getElementById('intro').classList.contains('ready')"); click('#enter'); pg.wait_for_selector('#selOk', state='visible'); pg.wait_for_timeout(1500)
    click('#selOk'); pg.wait_for_timeout(700); click('[data-cst=keep]'); pg.wait_for_function('!!__carObj()'); pg.wait_for_function("document.querySelector('.hero').classList.contains('car-moving')"); l0 = pg.evaluate('__links'); pg.wait_for_timeout(1500); pg.wait_for_function(STILL); l1 = pg.evaluate('__links'); HANG or QUIET or check('solid-by-the-time-it-parks', pg.evaluate('!!__carObj().userData.src.userData.bvh'), 'the first car has its collision index when the drive-in ends'); check('no-other-car-prepared-during-the-drive-in', l1 == l0, f'shaders built while the first car drove in: {l1 - l0}'); pg.wait_for_timeout(9000)
    if HANG or QUIET:
        t = time.time(); pg.wait_for_function('__carObj().userData.src.userData.bvh', timeout=40000); check('solid-without-the-worker', pg.evaluate('__onPage') > 0, f"{pg.evaluate('__onPage')} parts indexed on the page, {time.time()-t:.0f} s after arriving")
        got = pg.evaluate('__ix.map(w=>w.n)'); check('worker-answered-as-staged', got == ([5] if QUIET else [0]), f'answers per worker before it went quiet: {got}')
        check('no-page-errors', not errs, errs[:3]); br.close(); print('RESULT', 'FAIL' if fails else 'ALL PASS'); os._exit(1 if fails else 0)
    def frames(ms): pg.evaluate('()=>{__F.length=0}'); pg.wait_for_timeout(ms); return sorted(pg.evaluate('__F'))
    v = frames(25000); n = len(v); d = f'{n} frames, middle {v[n//2]:.0f} ms, 95th {v[int(n*.95)]:.0f}, worst {v[-1]:.0f}, over 100 ms: {sum(x > 100 for x in v)}; cars ready: ' + str(pg.evaluate('__roots().length'))
    check('smooth-while-cars-load', sum(x > 100 for x in v) <= 6, d)
    pg.wait_for_function('__roots().length>=3'); sz = pg.evaluate("()=>__roots().map(r=>{let n=0;r.traverse(o=>{try{n+=JSON.stringify(o.userData).length}catch(e){n=1e9}});return n})")
    check('a-car-copies-without-its-pictures', max(sz) < 20000, f'characters written out per copy: {sz}')
    check('collision-index-off-the-page', pg.evaluate("()=>__roots().some(r=>r.userData.bvh)&&__onPage===0"), pg.evaluate("()=>({onPage:__onPage,ready:__roots().filter(r=>r.userData.bvh).length})"))
    name = pg.evaluate("document.getElementById('carlbl').textContent"); pg.evaluate('()=>{__F.length=0}'); pg.evaluate('__select()'); pg.wait_for_timeout(1500); pg.evaluate('__selGo(2)'); pg.wait_for_timeout(2500); click('#selOk'); pg.wait_for_timeout(900)
    click('[data-cst=car]'); pg.wait_for_timeout(1500); pg.wait_for_function(STILL); v = sorted(pg.evaluate('__F')); now = pg.evaluate("document.getElementById('carlbl').textContent")
    check('no-freeze-picking-a-car', v[-1] < 400 and now != name, f'worst frame {v[-1]:.0f} ms, {name} to {now}')
    pg.wait_for_function('__carObj()&&__carObj().userData.src&&__carObj().userData.src.userData.bvh'); hit = pg.evaluate("()=>{let t=0;__carObj().traverse(m=>{if(m.isMesh&&m.geometry.boundsTree)t++});return t}")
    check('the-car-is-still-solid', hit > 5, f'{hit} parts indexed'); check('no-page-errors', not errs, errs[:3])
    pg.wait_for_function('__roots().length>=13&&__roots().every(r=>r.userData.bvh)'); pg.wait_for_timeout(5000); ix = pg.evaluate('__ix.map(w=>!!w.gone)')
    check('one-helper-thread-then-none', ix == [True] and pg.evaluate('__onPage') == 0, f"index workers started {len(ix)}, still running {ix.count(False)}, parts built on the page {pg.evaluate('__onPage')}")
    br.close(); HTTP.shutdown()
print('RESULT', 'FAIL ' + ', '.join(fails) if fails else 'ALL PASS'); sys.exit(1 if fails else 0)

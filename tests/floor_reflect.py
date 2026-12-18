# Floor reflection keep-test (Lloyd 2026-12-19 08:12 "Currently in the garage simulator the floor isn't very reflective").
# Garage floor hid its mirror (mirror.visible=false, floor opacity 1). Goes red if the garage floor stops reflecting the ceiling dots/car.
#   python tests/floor_reflect.py <site dir> <out dir> [tag]
# Checks at phone size (390x844, touch, headless Chrome, GPU on):
#   1 mirror   Garage: the floor Reflector is visible and the floor material is see-through enough to show it.
#   2 pixels   Floor pixels are brighter with the mirror on than hidden (the reflection really lands on screen).
#   3 phone    Phone mirror texture is at most half the screen size (no lag come back).
#   5 flake    Black epoxy carries white flecks (a floor map; flecks lift the floor-band brightness over Plain black) and still reflects (check 2).
#   4 fps      Frame rate over 6 s printed (FPS <n>) and must stay at 85% of the mirror-hidden rate.
import functools, http.server, io, os, socketserver, sys, threading
from playwright.sync_api import sync_playwright
SITE, OUT = sys.argv[1], sys.argv[2]; TAG = sys.argv[3] if len(sys.argv) > 3 else 'run'
os.makedirs(OUT, exist_ok=True)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
HTTP = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=SITE)); HTTP.daemon_threads = True
threading.Thread(target=HTTP.serve_forever, daemon=True).start()
URL = os.environ.get('LIVE_URL') or f'http://127.0.0.1:{HTTP.server_address[1]}/index.html'   # LIVE_URL=<live page> proves the published page
fails = []
def check(n, ok, d):
    print(('PASS ' if ok else 'FAIL ') + n + ': ' + d, flush=True)
    if not ok: fails.append(n)
FPS = "()=>new Promise(r=>{let n=0,t0=performance.now();const f=()=>{n++;if(performance.now()-t0<6000)requestAnimationFrame(f);else r(n/6)};requestAnimationFrame(f)})"
MIR = "()=>{let m=null;__S.traverse(o=>{if(o.isReflector&&Math.abs(o.rotation.x+Math.PI/2)<1e-3&&!m)m=o});if(!m)return null;const t=m.getRenderTarget();return {vis:m.visible,w:t.width,h:t.height,sw:innerWidth*devicePixelRatio}}"
FLOOR = "()=>{let o=null;__S.traverse(x=>{if(x.material&&x.material.transparent&&x.material.polygonOffset&&x.geometry&&x.geometry.type==='PlaneGeometry'&&!o)o=x});return o?o.material.opacity:null}"
SETVIS = "v=>{__S.traverse(o=>{if(o.isReflector&&Math.abs(o.rotation.x+Math.PI/2)<1e-3)o.visible=v})}"
def luma(png):
    from PIL import Image
    im = Image.open(io.BytesIO(png)).convert('L'); w, h = im.size
    c = im.crop((0, int(h*.72), w, int(h*.9))); d = list(c.getdata()); return sum(d)/len(d)
def lstd(png):
    from PIL import Image, ImageFilter, ImageChops
    im = Image.open(io.BytesIO(png)).convert('L'); w, h = im.size; c = im.crop((0, int(h*.72), w, int(h*.9)))
    d = ImageChops.subtract(c, c.filter(ImageFilter.GaussianBlur(2))); px = list(d.getdata()); return 1000 * sum(1 for v in px if v > 9) / len(px)   # white flecks: pixels clearly brighter than their blurred neighbours, per 1000
try:
    with sync_playwright() as pw:
        br = pw.chromium.launch(channel='chrome', headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
        pg = br.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2).new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        pg.goto(URL + '?nopeople', wait_until='load', timeout=90000); pg.wait_for_function('!!(window.__enter&&window.__carObj)', timeout=90000); pg.wait_for_timeout(2000)
        pg.evaluate("__enter('garage')"); pg.wait_for_selector('#selOk', state='visible', timeout=90000); pg.wait_for_timeout(1500); pg.evaluate("document.querySelector('#selOk').click()")
        pg.wait_for_function('!!__carObj()', timeout=90000); pg.wait_for_timeout(5000)
        m = pg.evaluate(MIR); op = pg.evaluate(FLOOR)
        check('1 mirror', bool(m and m['vis']) and op is not None and op < 0.95, f'mirror={m} floor opacity={op}')
        PAIR = """()=>{const set=v=>__S.traverse(o=>{if(o.isReflector&&Math.abs(o.rotation.x+Math.PI/2)<1e-3)o.visible=v});const p=[2.6,1.3,__GD()/2-.5],t=[2.6,0,-2];
          set(true);const a=__shot(p,t);set(false);const b=__shot(p,t);set(true);return [a,b]}"""   # same frame of the show twice: mirror on, then off
        import base64, numpy as np
        from PIL import Image
        def px(u): return np.asarray(Image.open(io.BytesIO(base64.b64decode(u.split(',', 1)[1]))).convert('L'), dtype=float)
        gs = []
        for _ in range(6):
            a, b = [px(u) for u in pg.evaluate(PAIR)]; h = a.shape[0]; gs.append(float(np.maximum(0, a[int(h*.55):] - b[int(h*.55):]).mean())); pg.wait_for_timeout(250)
        a = float(np.mean(gs)); b = 0.0
        check('2 pixels', a >= 0.05, f'the floor reflection adds {a:.2f} of 255 to the floor of a fixed view (same frame, mirror on vs off); page state vis={m and m["vis"]}')
        pg.screenshot(path=f'{OUT}/floor_{TAG}_true.png')
        def setv(v): pg.evaluate('('+SETVIS+')('+v+')'); pg.wait_for_timeout(1000)
        fh = []; fo = []
        for _ in range(2):
            setv('false'); fh.append(pg.evaluate(FPS)); setv('true'); fo.append(pg.evaluate(FPS))
        fh = max(fh); fo = max(fo)   # best of two each: a busy GPU only ever lowers a run
        print(f'FPS mirror-hidden {fh:.1f} mirror-on {fo:.1f}', flush=True)
        check('3 phone', bool(m) and m['w'] <= m['sw'] * 0.55, f"mirror texture {m and m['w']} of screen {m and m['sw']}")
        check('4 fps', fo >= fh * 0.85, f'{fo:.1f} vs {fh:.1f}')
        if pg.query_selector('[data-k=floor][data-v=plain]'):   # a page from before the flake step has no Plain black switch
            FM = "()=>{let o=null;__S.traverse(x=>{if(x.material&&x.material.transparent&&x.material.polygonOffset&&x.geometry&&x.geometry.type==='PlaneGeometry'&&!o)o=x});return !!(o&&o.material.map)}"
            PAIRF = """()=>{const c=v=>document.querySelector('[data-k=floor][data-v='+v+']').click();const p=[2.6,1.3,__GD()/2-.5],t=[2.6,0,-2];c('epoxy');const a=__shot(p,t);c('plain');const b=__shot(p,t);c('epoxy');return [a,b]}"""
            def specks(g):
                from PIL import ImageFilter
                im = Image.fromarray(g[int(g.shape[0]*.55):].astype('uint8')); d = np.asarray(im, dtype=float) - np.asarray(im.filter(ImageFilter.GaussianBlur(2)), dtype=float); return 1000 * float((d > 9).mean())
            sf = []; sp = []
            for _ in range(4):
                u1, u2 = pg.evaluate(PAIRF); sf.append(specks(px(u1))); sp.append(specks(px(u2))); pg.wait_for_timeout(250)
            lf, lp = float(np.mean(sf)), float(np.mean(sp)); hasmap = pg.evaluate(FM) ; pg.evaluate("document.querySelector('[data-k=floor][data-v=plain]').click()"); plainmap = pg.evaluate(FM)
            check('5 flake', hasmap and not plainmap and lf > lp * 1.5 + 1, f'flake map={hasmap} plain map={plainmap}; specks per 1000 px of floor: flake {lf:.1f} vs plain {lp:.1f} (same frame)')
            pg.evaluate("document.querySelector('[data-k=floor][data-v=epoxy]').click()"); setv('true'); pg.wait_for_timeout(1500)
            pg.screenshot(path=f'{OUT}/floor_{TAG}_flake_reflect.png')
            setv('false'); pg.evaluate("document.querySelector('[data-k=floor][data-v=plain]').click()"); setv('true'); pg.wait_for_timeout(1500); pg.screenshot(path=f'{OUT}/floor_{TAG}_plain_reflect.png')
        check('0 errors', not errs, str(errs[:2]))
        br.close()
finally:
    HTTP.shutdown()
print('FAILS: ' + ','.join(fails) if fails else 'ALL PASS'); sys.exit(1 if fails else 0)

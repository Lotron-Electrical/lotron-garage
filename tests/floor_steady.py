# Floor reflection steadiness keep-test (Lloyd 2026-12-19 09:49 "Reflections flickering").
# Cause: on phones the floor Reflector redrew every 2nd frame while the ceiling light show changes every frame, so the reflection
# was a frame older than the scene on half the frames (alternating, seen as flicker). Goes red if the reflection stops redrawing every frame.
#   python tests/floor_steady.py <site dir> <out dir> [tag]    (LIVE_URL=<page> tests the published page; records a video into out dir)
# Checks at phone size (390x844, touch, headless Chrome, GPU on), over 8 s of the running light show:
#   1 fresh    Every frame the screen draws has a fresh floor reflection (mirror redraws >= 98% of frames).
import functools, http.server, os, socketserver, sys, threading
from playwright.sync_api import sync_playwright
SITE, OUT = sys.argv[1], sys.argv[2]; TAG = sys.argv[3] if len(sys.argv) > 3 else 'run'
os.makedirs(OUT, exist_ok=True)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
HTTP = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=SITE)); HTTP.daemon_threads = True
threading.Thread(target=HTTP.serve_forever, daemon=True).start()
URL = os.environ.get('LIVE_URL') or f'http://127.0.0.1:{HTTP.server_address[1]}/index.html'
fails = []
def check(n, ok, d):
    print(('PASS ' if ok else 'FAIL ') + n + ': ' + d, flush=True)
    if not ok: fails.append(n)
# counts animation frames and floor-mirror redraws for 8 s
COUNT = """()=>new Promise(r=>{let m=null;__S.traverse(o=>{if(o.isReflector&&Math.abs(o.rotation.x+Math.PI/2)<1e-3&&!m)m=o});
  const tgt=m.getRenderTarget();let frames=0,draws=0;const rr=__R.render;
  __R.render=function(...a){if(this.getRenderTarget()===tgt)draws++;return rr.apply(this,a)};   // a real draw into the floor reflection texture
  const t0=performance.now();const f=()=>{frames++;if(performance.now()-t0<8000)requestAnimationFrame(f);else{__R.render=rr;r({frames,draws})}};requestAnimationFrame(f)})"""
try:
    with sync_playwright() as pw:
        br = pw.chromium.launch(channel='chrome', headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
        ctx = br.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=1, record_video_dir=f'{OUT}/vid_{TAG}', record_video_size={'width': 390, 'height': 844})
        pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        pg.goto(URL + ('&' if '?' in URL else '?') + 'nopeople', wait_until='load', timeout=90000); pg.wait_for_function('!!(window.__enter&&window.__carObj)', timeout=90000); pg.wait_for_timeout(2000)
        pg.evaluate("__enter('garage')"); pg.wait_for_selector('#selOk', state='visible', timeout=90000); pg.wait_for_timeout(1500); pg.evaluate("document.querySelector('#selOk').click()")
        pg.wait_for_function('!!__carObj()', timeout=90000); pg.wait_for_timeout(5000)
        c = pg.evaluate(COUNT); ratio = c['draws'] / max(1, c['frames'])
        check('1 fresh', ratio >= 0.98, f"{c['draws']} floor-reflection redraws over {c['frames']} frames ({ratio:.2f})")
        check('0 errors', not errs, str(errs[:2]))
        vp = pg.video.path(); ctx.close(); br.close()
        dst = f'{OUT}/floor_steady_{TAG}.webm'
        if os.path.exists(dst): os.remove(dst)
        os.replace(vp, dst); print('VIDEO ' + dst, flush=True)
finally:
    HTTP.shutdown()
print('FAILS: ' + ','.join(fails) if fails else 'ALL PASS'); sys.exit(1 if fails else 0)

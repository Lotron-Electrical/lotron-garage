# Floor reflection follows the music show, seen from a view that holds the ceiling dots and the floor together
# (Lloyd 2026-12-19 09:56 "The floor didn't reflect the ceiling animations either" / "During the music visualizer"; Joe: the orbit camera sat low
# behind the car, ceiling dark, floor out of frame, so the first clip proved nothing).
#   python tests/floor_music_view.py <site dir> <out dir> [tag]    (LIVE_URL=<page> tests the published page)
# Plays a synthetic 60 s track through the page's own Song visualiser on a 390x844 touch phone. The camera is held on the garage's default
# view (ceiling dots at the top, car in the middle, floor at the bottom) by re-posing it whenever its place is asked for. Then 20 frames, 0.7 s apart:
# each frame is shot with the floor mirror on, then 120 ms later with it off; the part the mirror adds is the reflection.
#   1 hue     One frame of the show is drawn three times: open floor beside the car with the mirror on, then off, and the piece of ceiling that floor
#             reflects. In every lit frame the reflection has that piece's colour (mean cosine >= 0.75; random colours give about 0.5). The floor is
#             epoxy, so this is the colour of a glow, not of crisp dots (Lloyd 2026-12-31).
#   2 steps   The lit ceiling's colour really changes across the 20 frames (so 1 is not a constant), and the floor's reflected colour changes with it.
# Outputs: floor_music_view_<tag>.webm (the held-view recording), strip_<tag>.png (frames side by side: picture on top, reflection-only below).
import base64, functools, http.server, io, os, socketserver, sys, threading, wave
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
SITE, OUT = sys.argv[1], sys.argv[2]; TAG = sys.argv[3] if len(sys.argv) > 3 else 'run'
os.makedirs(OUT, exist_ok=True)
WAV = os.path.join(OUT, 'synthetic-show-track.wav')
if not os.path.exists(WAV):
    import importlib.util
    spec = importlib.util.spec_from_file_location('fm', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'floor_music.py'))
    src = open(spec.origin).read(); i = src.index('def make_track'); j = src.index('if not os.path.exists(WAV)')
    ns = {'np': np, 'wave': wave}; exec(src[i:j], ns); ns['make_track'](WAV)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
HTTP = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=SITE)); HTTP.daemon_threads = True
threading.Thread(target=HTTP.serve_forever, daemon=True).start()
URL = os.environ.get('LIVE_URL') or f'http://127.0.0.1:{HTTP.server_address[1]}/index.html'
fails = []
def check(n, ok, d):
    print(('PASS ' if ok else 'FAIL ') + n + ': ' + d, flush=True)
    if not ok: fails.append(n)
SETV = "v=>{__S.traverse(o=>{if(o.isReflector&&Math.abs(o.rotation.x+Math.PI/2)<1e-3)o.visible=v})}"
# hold the camera on the pose it had on the default view: every picture of a frame (the floor reflection is drawn before the main one) asks the camera for its place first
HOLD = """()=>{const C=__C,p=C.position.clone(),q=C.quaternion.clone(),up=C.updateMatrixWorld;window.__heldPose=[p.toArray(),q.toArray()];
  C.updateMatrixWorld=function(...a){this.position.copy(p);this.quaternion.copy(q);return up.apply(this,a)}}"""
SAME = """()=>{const set=v=>__S.traverse(o=>{if(o.isReflector&&Math.abs(o.rotation.x+Math.PI/2)<1e-3)o.visible=v}),p=[2.6,1.6,1.5],t=[2.6,0,.3];
  set(true);const a=__shot(p,t);set(false);const b=__shot(p,t);set(true);return [a,b,__shot([2.6,.05,.3],[2.6,3,-1.95])]}"""
def url(u): return img(base64.b64decode(u.split(',', 1)[1]))
def img(png): return np.asarray(Image.open(io.BytesIO(png)).convert('RGB'), dtype=float)
def unit(v):
    n = np.linalg.norm(v); return v / n if n > 1e-6 else v
try:
    with sync_playwright() as pw:
        br = pw.chromium.launch(channel='chrome', headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
        ctx = br.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=1, record_video_dir=f'{OUT}/vid_{TAG}', record_video_size={'width': 390, 'height': 844})
        pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        pg.route('**/__synth.wav', lambda r: r.fulfill(status=200, body=open(WAV, 'rb').read(), headers={'content-type': 'audio/wav'}))
        pg.goto(URL + ('&' if '?' in URL else '?') + 'nopeople', wait_until='load', timeout=90000); pg.wait_for_function('!!(window.__enter&&window.__carObj)', timeout=90000); pg.wait_for_timeout(2000)
        pg.evaluate("__enter('garage')"); pg.wait_for_selector('#selOk', state='visible', timeout=90000); pg.wait_for_timeout(1500); pg.evaluate("document.querySelector('#selOk').click()")
        pg.wait_for_function('!!__carObj()', timeout=90000); pg.wait_for_timeout(4000)
        pg.evaluate("fetch('__synth.wav').then(r=>r.blob()).then(b=>window.__musFile(new File([b],'synth.wav',{type:'audio/wav'})))")
        pg.wait_for_function('!!(window.__mu&&window.__mu.on&&window.__mu.show)', timeout=120000)
        pg.evaluate("document.body.classList.remove('orbiting')"); pg.evaluate(HOLD); pg.wait_for_timeout(2500)
        print('held pose', pg.evaluate('window.__heldPose'), flush=True)
        frames = []
        for k in range(20):
            pg.evaluate('(' + SETV + ')(true)'); a = img(pg.screenshot()); pg.evaluate('(' + SETV + ')(false)'); pg.wait_for_timeout(120); b = img(pg.screenshot()); pg.evaluate('(' + SETV + ')(true)')
            h = a.shape[0]; L = lambda im: .2126 * im[..., 0] + .7152 * im[..., 1] + .0722 * im[..., 2]
            on, off, top = [url(u) for u in pg.evaluate(SAME)]; lit = L(top) > 30
            cv = top[lit].mean(0) if lit.sum() > 40 else np.zeros(3)
            fl = np.maximum(0, on - off); fb = L(fl) > 1   # one frame drawn twice, only the floor mirror switched between: what differs is the reflection, wherever it lands
            fv = fl[fb].mean(0) if fb.sum() > 15 else np.zeros(3)
            frames.append((a, np.clip(np.abs(a - b) * 6, 0, 255), cv, fv, int(lit.sum()))); pg.wait_for_timeout(700)
        pg.evaluate('(' + SETV + ')(true)')
        sf = frames[::2]
        Image.fromarray(np.vstack([np.hstack([f[0] for f in sf[:5]]), np.hstack([f[1] for f in sf[:5]]), np.hstack([f[0] for f in sf[5:]]), np.hstack([f[1] for f in sf[5:]])]).astype('uint8')).save(f'{OUT}/strip_{TAG}.png')
        cos, used = [], []
        for a, d, cv, fv, nlit in frames:
            if nlit > 40 and np.linalg.norm(fv) > 1: cos.append(float(unit(cv) @ unit(fv))); used.append((unit(cv), unit(fv)))
        print('lit frames', len(cos), 'of 20; cosines', [round(c, 2) for c in cos], flush=True)
        check('1 hue', len(cos) >= 4 and float(np.mean(cos)) >= 0.75, f'reflected colour matches the lit ceiling colour in {len(cos)} lit frames: mean cosine {np.mean(cos) if cos else 0:.2f} (needs 4+ frames, 0.75+)')
        cs = [u[0] for u in used]; fs = [u[1] for u in used]
        spread = max((1 - float(x @ y) for x in cs for y in cs), default=0); fspread = max((1 - float(x @ y) for x in fs for y in fs), default=0)
        check('2 steps', spread > 0.02 and fspread > 0.02, f'ceiling colour moves across frames (direction spread {spread:.3f}) and so does the reflection (spread {fspread:.3f}); needs 0.02+ both')
        check('0 errors', not errs, str(errs[:2]))
        vp = pg.video.path(); ctx.close(); br.close()
        dst = f'{OUT}/floor_music_view_{TAG}.webm'
        if os.path.exists(dst): os.remove(dst)
        os.replace(vp, dst); print('VIDEO ' + dst, flush=True)
finally:
    HTTP.shutdown()
print('FAILS: ' + ','.join(fails) if fails else 'ALL PASS'); sys.exit(1 if fails else 0)

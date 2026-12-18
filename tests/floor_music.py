# Floor reflection follows the music show (Lloyd 2026-12-19 09:56 "The floor didn't reflect the ceiling animations either" / "During the music visualizer").
#   python tests/floor_music.py <site dir> <out dir> [tag]    (LIVE_URL=<page> tests the published page; records a video into out dir)
# Plays a synthetic 60 s track (kick, snare, hats, bass, arpeggio) through the page's own Song visualiser on a 390x844 touch phone, then samples
# the screen every ~350 ms for 14 s:
#   1 visible While the show plays, the floor reflection adds at least 0.25 (of 255) to the floor band of a fixed camera looking down open floor beside the car: the same frame of the show
#             drawn twice, floor mirror on then off, over 24 pairs. Below that the floor "doesn't reflect the ceiling".
import functools, http.server, io, math, os, socketserver, sys, threading, wave
import numpy as np
from playwright.sync_api import sync_playwright
SITE, OUT = sys.argv[1], sys.argv[2]; TAG = sys.argv[3] if len(sys.argv) > 3 else 'run'
os.makedirs(OUT, exist_ok=True)
WAV = os.path.join(OUT, 'synthetic-show-track.wav')
def make_track(path, secs=60, sr=44100, bpm=124):
    n = secs * sr; t = np.arange(n) / sr; y = np.zeros(n); beat = 60 / bpm; rng = np.random.default_rng(7)
    def add(at, sig, g):
        i = int(at * sr); j = min(n, i + len(sig)); y[i:j] += g * sig[:j - i]
    tk = np.arange(int(.35 * sr)) / sr; kick = np.sin(2 * np.pi * (55 + 90 * np.exp(-tk * 30)) * tk) * np.exp(-tk * 9)
    sn = rng.standard_normal(int(.2 * sr)) * np.exp(-np.arange(int(.2 * sr)) / sr * 24); hat = rng.standard_normal(int(.05 * sr)) * np.exp(-np.arange(int(.05 * sr)) / sr * 90)
    notes = [55, 55, 65.4, 49]; scale = [220, 261.6, 329.6, 392, 440, 392, 329.6, 261.6]
    for b in range(int(secs / beat)):
        at = b * beat
        add(at, kick, .9)
        if b % 2: add(at, sn, .35)
        add(at, hat, .15); add(at + beat / 2, hat, .12)
        f = notes[(b // 4) % 4]; d = np.arange(int(beat * sr)) / sr; add(at, np.sin(2 * np.pi * f * d) * np.exp(-d * 3), .45)
        for k in range(2):
            fl = scale[(b * 2 + k) % 8] * (2 if (b // 16) % 2 else 1); d = np.arange(int(beat / 2 * sr)) / sr; add(at + k * beat / 2, np.sin(2 * np.pi * fl * d) * np.exp(-d * 6), .22)
    y = y / max(1, np.abs(y).max()) * .85
    w = wave.open(path, 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes((y * 32767).astype('<i2').tobytes()); w.close()
if not os.path.exists(WAV): make_track(WAV)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
HTTP = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=SITE)); HTTP.daemon_threads = True
threading.Thread(target=HTTP.serve_forever, daemon=True).start()
URL = os.environ.get('LIVE_URL') or f'http://127.0.0.1:{HTTP.server_address[1]}/index.html'
fails = []
GMIN, TMIN = float(os.environ.get('GMIN', 0.25)), float(os.environ.get('TMIN', 0.3))   # live page before the fix measured 0.07 and 0.15; the fix 0.42 and 0.49
def check(n, ok, d):
    print(('PASS ' if ok else 'FAIL ') + n + ': ' + d, flush=True)
    if not ok: fails.append(n)
SETVIS = "v=>{__S.traverse(o=>{if(o.isReflector&&Math.abs(o.rotation.x+Math.PI/2)<1e-3)o.visible=v})}"
def bands(png_or_url):
    import base64
    from PIL import Image
    raw = base64.b64decode(png_or_url.split(',', 1)[1]) if isinstance(png_or_url, str) else png_or_url
    im = np.asarray(Image.open(io.BytesIO(raw)).convert('RGB'), dtype=float); h = im.shape[0]
    return im[:int(h * .4)].mean((0, 1)), im[int(h * .55):].mean((0, 1))   # ceiling band, floor band of that camera looking down the room
PAIR = """()=>{const set=v=>__S.traverse(o=>{if(o.isReflector&&Math.abs(o.rotation.x+Math.PI/2)<1e-3)o.visible=v});
  const p=[2.6,1.3,__GD()/2-.5],t=[2.6,0,-2];set(true);const a=__shot(p,t);set(false);const b=__shot(p,t);set(true);return [a,b]}"""   # same frame of the show twice, mirror on then off   # the page's own fixed-camera shot: same view every time, the show's colours as drawn that frame
def lum(v): return float(.2126 * v[0] + .7152 * v[1] + .0722 * v[2])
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
        origin = URL.rsplit('/', 1)[0]
        pg.evaluate("fetch('__synth.wav').then(r=>r.blob()).then(b=>window.__musFile(new File([b],'synth.wav',{type:'audio/wav'})))")
        pg.wait_for_function('!!(window.__mu&&window.__mu.on&&window.__mu.show)', timeout=120000); pg.wait_for_timeout(3000)
        gains, ceil, gimgs = [], [], []
        from PIL import Image
        def px(u):
            import base64
            return np.asarray(Image.open(io.BytesIO(base64.b64decode(u.split(',', 1)[1]))).convert('RGB'), dtype=float)
        for k in range(24):
            a, b = [px(u) for u in pg.evaluate(PAIR)]; h = a.shape[0]
            fa, fb = a[int(h * .55):], b[int(h * .55):]
            L = lambda im: .2126 * im[..., 0] + .7152 * im[..., 1] + .0722 * im[..., 2]
            gi = np.maximum(0, L(fa) - L(fb)); gimgs.append(gi); gains.append(float(gi.mean())); ceil.append(float(L(a[:int(h * .4)]).mean()))
            if k == 3: pg.screenshot(path=f'{OUT}/floor_music_{TAG}_still.png'); Image.fromarray(np.hstack([b, a]).astype('uint8')).save(f'{OUT}/floor_music_{TAG}_off_on.png')
            pg.wait_for_timeout(300)
        spread = float(np.std(ceil)); G = float(np.mean(gains)); C = float(np.mean(ceil))
        Tm = float(np.std(np.stack(gimgs), axis=0).mean())   # how much the reflection-only picture changes over time, per pixel
        check('1 visible', G >= GMIN, f'the floor reflection adds {G:.2f} of 255 to the floor band while the show plays (needs {GMIN}+); per frame {min(gains):.2f}..{max(gains):.2f}')
        check('2 moves', Tm >= TMIN, f'the reflection-only picture changes with the show: per-pixel std over time {Tm:.2f} (needs {TMIN}+)')
        check('0 errors', not errs, str(errs[:2]))
        vp = pg.video.path(); ctx.close(); br.close()
        dst = f'{OUT}/floor_music_{TAG}.webm'
        if os.path.exists(dst): os.remove(dst)
        os.replace(vp, dst); print('VIDEO ' + dst, flush=True)
finally:
    HTTP.shutdown()
print('FAILS: ' + ','.join(fails) if fails else 'ALL PASS'); sys.exit(1 if fails else 0)

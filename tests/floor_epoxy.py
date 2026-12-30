# The floor is epoxy, not a mirror (Lloyd 2026-12-19 13:12 "Also the floor doesn't look like speckled epoxy floor. It's too reflective I think";
# 2026-12-31 "The floor is too reflective. It should be an epoxy floor, so not fully mirror": every downlight showed in it as a crisp dot).
#   python tests/floor_epoxy.py <site dir> [out dir]     PC GPU, about 50 s     (LIVE_URL=<page> tests the published page)
# Phone size. Every ceiling dot is held at one white level and the same frame is drawn with the floor mirror on, then off: the difference is the
# reflection alone. Read on the landing view, and in the garage on open floor for each epoxy finish.
#   1 soft    no crisp dots in it: how far its pixels stand off their own 6 px surroundings, as a share of its brightness, is 0.2 or less (the mirror: 0.35 to 1.2, the epoxy: 0.02 to 0.14)
#   2 dim     its brightest spots are under half as bright as the ceiling's
#   3 there   it still lights the floor (0.25 of 255 or more, the grey one 0.1): the floor must follow the show
#   4 photo   the ray-traced photo's floor is as rough as the live one, never a perfect mirror
#   5 flecks  the default floor shows its white flecks on the landing view: three times as many bright specks as Plain black
#   0 errors  no page error
import base64, functools, http.server, io, os, socketserver, sys, threading
import numpy as np
from PIL import Image, ImageFilter
from playwright.sync_api import sync_playwright
SITE, OUT = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else ''
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
HTTP = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=SITE)); HTTP.daemon_threads = True
threading.Thread(target=HTTP.serve_forever, daemon=True).start()
URL = os.environ.get('LIVE_URL') or f'http://127.0.0.1:{HTTP.server_address[1]}/index.html'
fails, errs = [], []
def check(n, ok, d):
    print(('PASS ' if ok else 'FAIL ') + n + ': ' + d, flush=True)
    if not ok: fails.append(n)
WHITE = "()=>{window.__pixSrc=(a,ds,t,B)=>{for(let i=0;i<ds.length*3;i++)a[i]=.6*B;return true}}"
PAIR = """open=>{const C=__C,T=__THREE,set=v=>__S.traverse(o=>{if(o.isReflector&&Math.abs(o.rotation.x+Math.PI/2)<1e-3)o.visible=v});let p=[2.6,1.3,__GD()/2-.5],t=[2.6,0,-2];
  if(!open){p=C.position.toArray();t=C.position.clone().add(new T.Vector3(0,-.55,-1).applyQuaternion(C.quaternion)).toArray()}
  set(true);const a=__shot(p,t);set(false);const b=__shot(p,t);set(true);return [a,b,__shot([0,1.2,2],[0,3,-1])]}"""   # last: the ceiling, looking up
def grey(u): return np.asarray(Image.open(io.BytesIO(base64.b64decode(u.split(',', 1)[1]))).convert('L'), dtype=float)
def blur(a, r): return np.asarray(Image.fromarray((a * 4).astype('uint8')).filter(ImageFilter.GaussianBlur(r)), dtype=float) / 4   # a: 0 to 63
def reflection(pg, name, open_):
    a, b, up = pg.evaluate(PAIR, open_); ga, gb, gu = grey(a), grey(b), grey(up); h = ga.shape[0]; r = np.clip(ga - gb, 0, 63)[int(h * .45):]
    m = float(r.mean()); smooth = blur(r, 1)   # one pixel of smoothing takes out the picture file's own grain
    hf = float(np.abs(smooth - blur(smooth, 6)).mean() / max(m, 1.)); top, lamp = float(np.percentile(ga - gb, 99.8)), float(np.percentile(gu, 99.5))
    check('1 soft ' + name, hf <= .2, f'crispness of the reflection {hf:.2f} (0.2 or less)')
    check('2 dim ' + name, top < lamp * .5, f'brightest reflection {top:.0f}, ceiling lights {lamp:.0f} of 255')
    need = .1 if 'grey' in name else .25   # grey epoxy is the most solid of the three: the mirror itself only added 0.27 to it
    check('3 there ' + name, m >= need, f'adds {m:.2f} of 255 to the floor ({need} or more)')
    if OUT:
        os.makedirs(OUT, exist_ok=True); Image.open(io.BytesIO(base64.b64decode(a.split(',', 1)[1]))).save(f'{OUT}/epoxy_{name.replace(" ", "_")}.png')
PICK = "v=>document.querySelector('[data-k=floor][data-v='+v+']').click()"
def specks(pg): g = grey(pg.evaluate(PAIR, False)[0]); g = g[int(g.shape[0] * .45):]; return 1000 * float((g - blur(np.clip(g, 0, 63), 2) > 6).mean())
PHOTO = """async()=>{const m=await import(document.baseURI.replace(/[^/]*$/,'')+'photo/photo.js'),b=m.buildScene(__S);let r=null;b.scene.traverse(o=>{if(!o.isMesh||o.material.metalness!==1||!isFinite(o.material.attenuationDistance))return;
  o.geometry.computeBoundingBox();const k=o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);if(k.max.y-k.min.y<.01&&k.max.y<.05)r=o.material.roughness});b.made.forEach(x=>x.dispose&&x.dispose());return r}"""
try:
    with sync_playwright() as pw:
        br = pw.chromium.launch(channel='chrome', headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
        pg = br.new_context(viewport={'width': 412, 'height': 700}, device_scale_factor=3, is_mobile=True, has_touch=True).new_page(); pg.set_default_timeout(120000)
        pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        pg.goto(URL, wait_until='load'); pg.wait_for_function('!!(window.__enter&&window.__carObj&&window.__R)'); pg.wait_for_timeout(5000)
        pg.evaluate(WHITE); pg.wait_for_timeout(600); reflection(pg, 'landing', False)
        f = specks(pg); pg.evaluate(PICK, 'plain'); pg.wait_for_timeout(300); p = specks(pg); pg.evaluate(PICK, 'epoxy'); pg.wait_for_timeout(300)
        check('5 flecks', f >= 3 * p + 1, f'bright specks per 1000 px of floor: white fleck {f:.1f}, plain black {p:.1f}')
        r = pg.evaluate(PHOTO); check('4 photo', r is not None and r >= .15, f"roughness of the photo's floor mirror {r} (0.15 or more)")
        pg.evaluate("__enter('garage')"); pg.wait_for_selector('#selOk', state='visible'); pg.wait_for_timeout(1500); pg.evaluate("document.querySelector('#selOk').click()"); pg.wait_for_function('!!__carObj()'); pg.wait_for_timeout(9000)   # parked: a car still driving in crosses this view
        for v in ('grey', 'plain', 'epoxy'): pg.evaluate(PICK, v); pg.wait_for_timeout(400); reflection(pg, 'garage ' + v, True)
        check('0 errors', not errs, str(errs[:2])); br.close()
finally:
    HTTP.shutdown()
print('RESULT', 'FAIL ' + ', '.join(fails) if fails else 'ALL PASS', flush=True); sys.exit(1 if fails else 0)

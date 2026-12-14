"""Wall art test (Lloyd 2026-12-13 21:53 "Also the wall art was that made with lenticular art or the colour changing one",
"Maybe some art with realistic looking people"). Goes red if any of the three kinds stops working.

  python tmp/wallart_test.py [--shots DIR]      (run from the repo root; serves it on a free port, stops the server itself)

Checks, in the real page (headless Chromium, GPU on):
  kinds   Wall art on hangs a people photo, a lenticular print and a colour-change print, with and without the mirror wall,
          and every picture file loaded (none fell back).
  lent    Each lenticular print shows a different picture from the left than from the right (colour + pattern correlation
          low), while a plain photo print seen from the same two spots stays the same picture (correlation high).
  cc      The colour-change print shows a different picture under red light than under blue (pattern correlation low),
          far lower than a plain colour photo under the same two lights (a coloured photo shifts a little, never swaps).
Prints PASS/FAIL per check and exits 1 on any FAIL.
"""
import http.server, json, os, socket, sys, threading
from functools import partial
from io import BytesIO
from PIL import Image
import numpy as np
from playwright.sync_api import sync_playwright

ROOT = os.getcwd()
SHOTS = sys.argv[sys.argv.index('--shots') + 1] if '--shots' in sys.argv else None
if SHOTS: os.makedirs(SHOTS, exist_ok=True)


def free_port():
    s = socket.socket(); s.bind(('127.0.0.1', 0)); p = s.getsockname()[1]; s.close(); return p


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


PORT = free_port()
srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
fails = []


def check(name, ok, detail):
    print(('PASS ' if ok else 'FAIL ') + name + ': ' + detail)
    if not ok: fails.append(name)


def corr(a, b):
    a = a - a.mean(); b = b - b.mean(); d = np.sqrt((a * a).sum() * (b * b).sum())
    return float((a * b).sum() / d) if d > 0 else 0.0


# world centre, inward normal and size of a hung print, from the scene itself
FIND = """k=>{let r=null;__S.traverse(o=>{if(!r&&o.userData.art===k){const T=__THREE,p=new T.Vector3(),q=new T.Quaternion();o.getWorldPosition(p);o.getWorldQuaternion(q);
  const n=new T.Vector3(0,0,1).applyQuaternion(q),t=new T.Vector3(1,0,0).applyQuaternion(q);r={p:p.toArray(),n:n.toArray(),t:t.toArray(),w:o.geometry.parameters.width,h:o.geometry.parameters.height}}});return r}"""
# place the camera, render one frame by hand (live view held), return the print's screen rectangle
# render one frame from a placed camera into an offscreen target (page layout and scroll play no part), read back the pixels
# under a grid of world points on the print; returns [[r,g,b],...] 0..255 linear
SHOT = """([P,L,pts])=>{const T=__THREE,C=__C,R=__R,w=600,h=600;window.__wrt=window.__wrt||new T.WebGLRenderTarget(w,h);
  const asp=C.aspect;C.clearViewOffset();C.aspect=1;C.updateProjectionMatrix();C.position.set(...P);C.lookAt(...L);C.updateMatrixWorld();
  const prev=R.getRenderTarget();R.setRenderTarget(__wrt);R.render(__S,C);const buf=new Uint8Array(w*h*4);R.readRenderTargetPixels(__wrt,0,0,w,h,buf);R.setRenderTarget(prev);
  const out=pts.map(v=>{const q=new T.Vector3(...v).project(C),x=Math.min(w-1,Math.max(0,Math.round((q.x+1)/2*w))),y=Math.min(h-1,Math.max(0,Math.round((q.y+1)/2*h))),o=(y*w+x)*4;return [buf[o],buf[o+1],buf[o+2]]});
  C.aspect=asp;C.updateProjectionMatrix();return out}"""


def patch(pg, info, side, tag):
    p, n, t = np.array(info['p']), np.array(info['n']), np.array(info['t'])
    d = 3.0
    cam = p + n * d + t * (side * 0.22 * d)            # s = tan(sideways angle) = +-0.22
    cam[1] = p[1]
    NX, NY = 40, 28                                    # a grid on the middle 70% of the print, read back through the camera
    pts = [list(p + t * ((i + .5) / NX - .5) * info['w'] * .7 + np.array([0, (.5 - (j + .5) / NY) * info['h'] * .7, 0])) for j in range(NY) for i in range(NX)]
    g = np.array(pg.evaluate(SHOT, [list(cam), list(p), pts]), dtype=np.float64).reshape(NY, NX, 3)
    if SHOTS: Image.fromarray(np.clip(np.sqrt(g / 255) * 255, 0, 255).astype(np.uint8)).resize((NX * 8, NY * 8), Image.NEAREST).save(os.path.join(SHOTS, tag + '.png'))
    return g


def pat(g): return g.max(axis=2)                    # brightest channel: the picture's pattern whatever the light colour


def rgb(g): return g.reshape(-1)                    # pattern AND colour: a day/night flip of one scene changes colour more than shape


try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
        pg = b.new_context(viewport={'width': 412, 'height': 915}, is_mobile=True, has_touch=True).new_page()
        errs = []; pg.on('console', lambda m: m.type == 'error' and errs.append(m.text[:300])); pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
        pg.goto(f'http://127.0.0.1:{PORT}/index.html'); pg.wait_for_function('!!(window.__enter&&window.__dec)', timeout=60000); pg.wait_for_timeout(2500)
        pg.evaluate("__enter('garage')"); pg.wait_for_selector('#selOk', state='visible', timeout=60000); pg.wait_for_timeout(1500); pg.click('#selOk'); pg.wait_for_timeout(4000)
        has = pg.evaluate('typeof window.__art==="function"')
        check('hook', has, 'window.__art present' if has else 'no window.__art: the page has no print kinds at all')
        if has:
            for mirror in (False, True):
                pg.evaluate('m=>__dec({art:true,mirror:m})', mirror)
                pg.wait_for_function('__art().length&&__art().every(x=>x.a&&x.b)', timeout=30000)
                art = pg.evaluate('__art()'); kinds = {x['kind'] for x in art}
                check(f'kinds mirror={mirror}', {'photo', 'lent', 'cc'} <= kinds, json.dumps(art))
            fell = [x['key'] for x in pg.evaluate('__art()') if not x['real']]
            check('files', not fell, 'all prints are the real images' if not fell else 'fell back: ' + ', '.join(fell))
            pg.evaluate('__dec({art:true,mirror:false})'); pg.wait_for_function('__art().every(x=>x.a&&x.b)', timeout=30000)
            pg.evaluate('__hue(0)'); pg.wait_for_timeout(300); pg.evaluate('__hold(true)')
            people = pg.evaluate(FIND, 'people')
            pc = corr(rgb(patch(pg, people, -1, 'photo-left')), rgb(patch(pg, people, 1, 'photo-right')))
            for key in ('road', 'portrait'):
                info = pg.evaluate(FIND, key)
                lc = corr(rgb(patch(pg, info, -1, f'lent-{key}-left')), rgb(patch(pg, info, 1, f'lent-{key}-right')))
                check(f'lent {key}', lc < .5 and pc > .8, f'lenticular left/right corr {lc:.2f} (want < 0.5), plain photo corr {pc:.2f} (want > 0.8)')
            pats = {}
            for hue, name in ((0, 'red'), (240, 'blue')):
                pg.evaluate('__hold(false)'); pg.evaluate('h=>__hue(h)', hue); pg.wait_for_timeout(2500); pg.evaluate('__hold(true)')
                cc = pg.evaluate(FIND, 'cc')
                pats[name] = (patch(pg, cc, 0, f'cc-{name}'), patch(pg, people, 0, f'photo-{name}'))
            ccc, pcc = corr(pat(pats['red'][0]), pat(pats['blue'][0])), corr(pat(pats['red'][1]), pat(pats['blue'][1]))
            check('cc', ccc < .4 and pcc - ccc > .2, f'colour-change red/blue corr {ccc:.2f} (want < 0.4 and 0.2 below the plain photo), plain photo corr {pcc:.2f}')
            if '--soak' in sys.argv:
                pg.evaluate('__hold(false)')
                # warm-up: one pass through every state first. The sign letters, mirror target and lounge build caches the
                # first time they appear (they grow with the wall art off too); the soak measures repeat rebuilds after that.
                for i in range(6):
                    pg.evaluate('i=>{__dec({art:true,mirror:!!(i%2),sign:!!(i%3)});__R.render(__S,__C)}', i)
                # the page keeps loading models and textures in the background for a minute or two after entry (counters
                # climb with the wall art off and nothing rebuilt), so settle first: wait until the counters hold still
                # for 12 s (max 150 s), then measure the rebuild cycles
                pg.evaluate('__dec({art:true,mirror:false,sign:false});__R.render(__S,__C)')
                last, still = None, 0
                for _ in range(75):
                    pg.wait_for_timeout(2000); pg.evaluate('__R.render(__S,__C)')
                    cur = pg.evaluate('[__R.info.memory.textures,__R.info.memory.geometries]')
                    still = still + 1 if cur == last else 0; last = cur
                    if still >= 6: break
                m0 = pg.evaluate('({t:__R.info.memory.textures,g:__R.info.memory.geometries,p:__R.info.programs.length})')
                for i in range(int(sys.argv[sys.argv.index('--soak') + 1])):
                    pg.evaluate('i=>{__dec({art:true,mirror:!!(i%2),sign:!!(i%3)});__R.render(__S,__C)}', i)
                pg.evaluate('__dec({art:true,mirror:false,sign:false});__R.render(__S,__C)')
                m1 = pg.evaluate('({t:__R.info.memory.textures,g:__R.info.memory.geometries,p:__R.info.programs.length})')
                check('soak', m1['t'] <= m0['t'] and m1['g'] <= m0['g'] + 2 and m1['p'] <= m0['p'] + 1, f'GPU textures/geometries/programs before {m0} after {m1}')
        shader = [e for e in errs if 'THREE.WebGLProgram' in e or 'Shader' in e or 'shader' in e]
        check('shader', not shader, 'no shader or page errors' if not shader else ' | '.join(shader[:3]))
        b.close()
finally:
    srv.shutdown(); srv.server_close()
print('RESULT:', 'FAIL ' + ', '.join(fails) if fails else 'PASS')
sys.exit(1 if fails else 0)

"""Person-at-the-car test (Lloyd 2026-12-12 08:24 "a person leaning or posing on the car", MetaHuman route first proof).
Goes red if the person stops loading, stops standing on the floor at the car, outgrows the phone budget, or leaks to visitors.

  python tmp/person_test.py [--shots DIR] [--file person.glb]   (run from the repo root; serves it on a free port, stops it itself)

Checks, in the real page at phone size (390x844, touch, headless Chromium, GPU on):
  1 off     Without ?person nothing from people/ is fetched and window.__person() is null (visitors get nothing new).
  2 placed  With ?person the model loads with no page error and stands in the scene.
  3 budget  Triangles, file bytes and largest texture are inside the phone budget the page declares.
  4 floor   Feet on the floor (lowest point within 3 cm of y=0), standing 1.76 m tall (+-3 cm).
  5 clear   Feet stand outside the car's outline (no clipping into the body), within 1 m of it (reads as posing at the car).
  6 seen    The person is wholly on screen in the garage view on a phone (all 8 box corners inside the middle 92% of the width).
  7 facing  He stands on the camera's side of the car and faces the camera (Lloyd sees a face, not a back), within 45 degrees.
  8 resize  After the garage is resized to Single he is still beside the car (0.05-1 m), not left at the old spot (code review 14 Dec).
  9 nocar   In a space with no car (Bar) he is not shown; back in the garage he is shown again.
Prints PASS/FAIL per check and exits 1 on any FAIL.
"""
import http.server, os, socket, sys, threading
from functools import partial
from playwright.sync_api import sync_playwright

ROOT = os.getcwd()
SHOTS = sys.argv[sys.argv.index('--shots') + 1] if '--shots' in sys.argv else None
FILE = sys.argv[sys.argv.index('--file') + 1] if '--file' in sys.argv else ''
if SHOTS: os.makedirs(SHOTS, exist_ok=True)
s = socket.socket(); s.bind(('127.0.0.1', 0)); PORT = s.getsockname()[1]; s.close()


class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), partial(Q, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
fails = []


def check(n, ok, d):
    print(('PASS ' if ok else 'FAIL ') + n + ': ' + d, flush=True)
    if not ok: fails.append(n)


def enter(pg, q):
    pg.goto(f'http://127.0.0.1:{PORT}/index.html{q}'); pg.wait_for_function('!!(window.__enter&&window.__carObj)', timeout=90000); pg.wait_for_timeout(2000)
    pg.evaluate("__enter('garage')"); pg.wait_for_selector('#selOk', state='visible', timeout=90000); pg.wait_for_timeout(1500); pg.click('#selOk')
    pg.wait_for_function('!!__carObj()', timeout=90000); pg.wait_for_timeout(5000)


# the person's box corners through the live camera: how much of it lands inside the frame
SEEN = """()=>{const T=__THREE,C=__C,p=__person();if(!p||!p.box)return null;const [a,b]=p.box;let n=0,inF=0,x0=1,x1=-1,y0=1,y1=-1;
  for(const x of [a[0],b[0]])for(const y of [a[1],b[1]])for(const z of [a[2],b[2]]){const v=new T.Vector3(x,y,z),c=v.clone().applyMatrix4(C.matrixWorldInverse);
    const q=v.project(C);n++;if(c.z<0&&Math.abs(q.x)<=.92&&Math.abs(q.y)<=1)inF++;x0=Math.min(x0,q.x);x1=Math.max(x1,q.x);y0=Math.min(y0,q.y);y1=Math.max(y1,q.y)}
  return {inF,n,h:(y1-y0)/2}}"""

# which way he faces (+z of his model, in world) against the way to the camera; and whether the car stands between them
FACING = """()=>{const T=__THREE,C=__C,S=__S;let g=null;S.traverse(o=>{if(o.name==='__person')g=o});const car=__carObj();if(!g||!car)return null;
  const f=new T.Vector3(0,0,1).applyQuaternion(g.getWorldQuaternion(new T.Quaternion()));f.y=0;f.normalize();
  const to=C.position.clone().sub(g.position);to.y=0;to.normalize();
  const cp=car.getWorldPosition(new T.Vector3());return {deg:Math.acos(Math.max(-1,Math.min(1,f.dot(to))))*180/Math.PI,
    near:g.position.distanceTo(C.position)<cp.distanceTo(C.position)}}"""

# a close render of him and the car's nose from 3.2 m, eye height, offscreen (the live view and page scroll play no part)
CLOSE = """()=>{const T=__THREE,C=__C,R=__R,S=__S;let g=null;S.traverse(o=>{if(o.name==='__person')g=o});const w=720,h=1080;
  const rt=new T.WebGLRenderTarget(w,h,{colorSpace:T.SRGBColorSpace});const cam=new T.PerspectiveCamera(40,w/h,.05,200);
  const f=new T.Vector3(0,0,1).applyQuaternion(g.quaternion);cam.position.copy(g.position).addScaledVector(f,3.2).add(new T.Vector3(0,1.5,0));
  cam.lookAt(g.position.x,1.0,g.position.z);const prev=R.getRenderTarget();R.setRenderTarget(rt);R.render(S,cam);
  const b=new Uint8Array(w*h*4);R.readRenderTargetPixels(rt,0,0,w,h,b);R.setRenderTarget(prev);rt.dispose();return {w,h,d:Array.from(b)}}"""

try:
    with sync_playwright() as pw:
        br = pw.chromium.launch(headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
        ctx = dict(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2)
        pg0 = br.new_context(**ctx).new_page(); req0 = []
        pg0.on('request', lambda r: '/people/' in r.url and req0.append(r.url))
        enter(pg0, '')
        v0 = pg0.evaluate('typeof __person==="function"?__person():"no hook"')
        check('1 off', not req0 and v0 is None, f'no ?person: {len(req0)} people/ fetches, __person()={v0!r}')
        if SHOTS: pg0.screenshot(path=os.path.join(SHOTS, 'before-no-person.png'))
        pg0.context.close()

        pg = br.new_context(**ctx).new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        enter(pg, '?person' + ('=' + FILE if FILE else ''))
        try: pg.wait_for_function('typeof __person==="function"&&__person()&&(__person().placed||__person().err)', timeout=120000)
        except Exception: pass
        p = pg.evaluate('typeof __person==="function"?__person():null')
        check('2 placed', bool(p and p.get('placed')) and not errs, f"person={'placed' if p and p.get('placed') else (p and p.get('err')) or 'no hook'}, page errors={errs[:2]}")
        if p and p.get('placed'):
            st, bd = p['stats'], p['budget']
            check('3 budget', st['fits'], f"{st['tris']} tris (<= {bd['tris']}), {st['bytes']/1e6:.2f} MB (<= {bd['bytes']/1e6:.0f}), largest texture {st['tex']} px (<= {bd['tex']})")
            (a, b) = p['box']
            check('4 floor', abs(a[1]) <= .03 and abs((b[1] - a[1]) - 1.76) <= .03, f'feet at y={a[1]:.3f} m, height {b[1]-a[1]:.3f} m')
            check('5 clear', p['gap'] is not None and 0.05 <= p['gap'] <= 1.0, f"feet {p['gap']:.2f} m outside the car outline")
            sn = pg.evaluate(SEEN)
            check('6 seen', bool(sn) and sn['inF'] == 8 and sn['h'] > .08, f"{sn and sn['inF']}/8 box corners in frame, {sn and round(sn['h']*100)}% of frame height")
            fc = pg.evaluate(FACING)
            check('7 facing', bool(fc) and fc['near'] and fc['deg'] <= 45, f"camera side={fc and fc['near']}, turned {fc and round(fc['deg'])} deg from the camera")
            if SHOTS: pg.evaluate('scrollTo(0,0)'); pg.wait_for_timeout(1500); pg.screenshot(path=os.path.join(SHOTS, 'after-person.png'))
            pg.evaluate('__setSize(3.6,6.5,2.7)'); pg.wait_for_timeout(4000); r = pg.evaluate('__person()')
            check('8 resize', r.get('shown', True) and r['gap'] is not None and .05 <= r['gap'] <= 1.0, f"Single garage: shown={r.get('shown', True)}, {r['gap'] if r['gap'] is None else round(r['gap'],2)} m from the car")
            pg.evaluate('__setSize(7.5,8.5,3)'); pg.wait_for_timeout(3000)
            if SHOTS:
                px = pg.evaluate(CLOSE)
                from PIL import Image
                Image.frombytes('RGBA', (px['w'], px['h']), bytes(px['d'])).transpose(Image.FLIP_TOP_BOTTOM).convert('RGB').save(os.path.join(SHOTS, 'person-close.png'))
            pg.evaluate("__space('bar')"); pg.wait_for_timeout(4000); a1 = pg.evaluate('__person()')
            pg.evaluate("__space('garage')"); pg.wait_for_timeout(6000); a2 = pg.evaluate('__person()')
            check('9 nocar', not a1.get('shown', a1['placed']) and a2.get('shown', a2['placed']), f"Bar: shown={a1.get('shown', a1['placed'])}; back in Garage: shown={a2.get('shown', a2['placed'])}")
        else:
            for n in ('3 budget', '4 floor', '5 clear', '6 seen', '7 facing', '8 resize', '9 nocar'): check(n, False, 'no person placed')
        br.close()
finally:
    srv.shutdown()
print('RESULT: ' + ('PASS' if not fails else 'FAIL ' + ', '.join(fails)))
sys.exit(1 if fails else 0)

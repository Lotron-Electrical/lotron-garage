# People-at-the-car keep-test (to-do item 5 "MetaHuman people in the scene", Lloyd 12 Dec 08:25 and 11:33, 13 Dec 21:53 and 22:06
# "It's supposed to be on the to-do list"; Lloyd 15 Dec 03:00 "Go through the whole to do list. Don't wait on me for anything").
# Goes red if the two people stop loading, stop standing on the floor at the car, outgrow the phone budget, fall off a phone
# screen, stop facing the viewer, stand in each other, freeze (the idle animation), or the Decor > People switch stops working.
#
#   python tests/people_check.py <site dir> <out dir> [tag]   (serves the folder itself, stops it itself; screenshots in out dir)
#   Run it under hwq: hwq run --gb 6 -- python -u tests/people_check.py . <out>
#
# Checks, in the real page at phone size (390x844, touch, headless Chrome, GPU on):
#   1 none     ?nopeople: nothing from people/ is fetched, __people() is empty, the People button is hidden.
#   2 default  Both models stay unloaded and the People control is available but off until tapped.
#   2 placed   After a tap both people load with no page error and stand beside the parked car.
#   3 budget   Each: triangles, file bytes and largest texture inside the phone budget the page declares.
#   4 floor    Each: feet on the floor (lowest point within 4 cm of y=0) and at its own height (+-4 cm).
#   5 clear    Each: feet outside the car's outline (no clipping into the body), within 1.2 m of it.
#   6 seen     Both wholly on screen in the garage view on a phone (all 8 box corners inside the middle 92% of the width).
#   7 facing   Each on the camera's side of the car, turned at most 60 degrees from the camera (a face, not a back).
#   8 apart    Their feet at least 0.5 m apart, and side by side on screen (the second's box overlaps the first's by under 35% of its width).
#   9 alive    The animated one moves: her idle clock runs (2+ s in 3 s) and some bone moves 0.5 cm+ in her own frame.
#  10 switch   A real tap on Decor > People removes both; a second tap brings both back.
#  11 resize   After the garage is resized to Single both are still beside the car (0.05-1.2 m).
#  12 nocar    In a space with no car (Bar) neither is shown; back in the garage both are.
#  13 restore  People tapped off, then a saved design with people on restored (the __dec path): both come back.
#  14 reload   A fresh visit after enabling People starts off again.
# Prints PASS/FAIL per check, exits 1 on any FAIL.
import functools, http.server, os, socketserver, sys, threading
from playwright.sync_api import sync_playwright

SITE, OUT = sys.argv[1], sys.argv[2]
TAG = sys.argv[3] if len(sys.argv) > 3 else 'run'
os.makedirs(OUT, exist_ok=True)

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
HTTP = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=SITE))
HTTP.daemon_threads = True
threading.Thread(target=HTTP.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{HTTP.server_address[1]}/index.html'
fails = []

def check(n, ok, d):
    print(('PASS ' if ok else 'FAIL ') + n + ': ' + d, flush=True)
    if not ok: fails.append(n)

def wake(pg):
    pg.keyboard.press('Shift'); pg.wait_for_timeout(250)   # the phone UI fades after 3 s still; a key press brings it back

def rtap(pg, loc, tries=8):
    err = None
    for _ in range(tries):
        wake(pg)
        try: loc.tap(timeout=10000); return
        except Exception as e: err = e
    raise err

def enter(pg, q):
    pg.goto(URL + q, wait_until='load', timeout=90000); pg.wait_for_function('!!(window.__enter&&window.__carObj)', timeout=90000); pg.wait_for_timeout(2000)
    pg.evaluate("__enter('garage')"); pg.wait_for_selector('#selOk', state='visible', timeout=90000); pg.wait_for_timeout(1500); pg.evaluate("document.querySelector('#selOk').click()")   # setup step, not under test: the nav logo can sit over it mid-fade
    pg.wait_for_function('!!__carObj()', timeout=90000); pg.wait_for_timeout(5000)

def ppl(pg): return pg.evaluate('typeof __people==="function"?__people():[]')

def check_default(pg, requests, name):
    pg.wait_for_function('!!__carObj() && !document.querySelector(".hero").classList.contains("car-moving")', timeout=30000)
    people = ppl(pg)
    button = pg.locator('#decRow [data-dec=people]')
    pressed = button.get_attribute('aria-pressed')
    unloaded = len(people) == 2 and all(not p['placed'] and p['stats'] is None for p in people)
    check(name, unloaded and not requests and pressed == 'false' and not button.evaluate('b=>b.hidden'),
          f"People pressed={pressed}, unloaded={unloaded}, {len(requests)} model requests")

# every person's box corners through the live camera
SEEN = """()=>{const T=__THREE,C=__C;return __people().filter(p=>p.box).map(p=>{const [a,b]=p.box;let inF=0,y0=1,y1=-1;
  for(const x of [a[0],b[0]])for(const y of [a[1],b[1]])for(const z of [a[2],b[2]]){const v=new T.Vector3(x,y,z),c=v.clone().applyMatrix4(C.matrixWorldInverse);
    const q=v.project(C);if(c.z<0&&Math.abs(q.x)<=.92&&Math.abs(q.y)<=1)inF++;y0=Math.min(y0,q.y);y1=Math.max(y1,q.y)}return {inF,h:(y1-y0)/2}})}"""
# which way each faces (+z of the model) against the way to the camera; whether the car stands between them; feet positions
FACING = """()=>{const T=__THREE,C=__C,S=__S,car=__carObj(),gs=[];S.traverse(o=>{if(o.name==='__person')gs.push(o)});const cp=car.getWorldPosition(new T.Vector3());
  return gs.map(g=>{const f=new T.Vector3(0,0,1).applyQuaternion(g.getWorldQuaternion(new T.Quaternion()));f.y=0;f.normalize();
    const to=C.position.clone().sub(g.position);to.y=0;to.normalize();
    return {deg:Math.acos(Math.max(-1,Math.min(1,f.dot(to))))*180/Math.PI,near:g.position.distanceTo(C.position)<cp.distanceTo(C.position),x:g.position.x,z:g.position.z}})}"""
# world position of the animated person's right hand (or the last bone if no hand is named)
# every bone of the animated person, in its own body's frame (so walking the whole body would not count): the most-moved one wins
HAND = """()=>{const T=__THREE,S=__S,gs=[];S.traverse(o=>{if(o.name==='__person')gs.push(o)});for(const g of gs){let sk=null;g.traverse(m=>{if(m.isSkinnedMesh&&!sk)sk=m.skeleton});
  if(!sk)continue;const inv=g.matrixWorld.clone().invert();return sk.bones.map(b=>[b.name,b.getWorldPosition(new T.Vector3()).applyMatrix4(inv).toArray()])}return null}"""

# screen-space overlap of the two people's boxes, as a share of the narrower one (0 = side by side, 1 = one wholly in front of the other)
SIDE = """()=>{const T=__THREE,C=__C,P=__people().filter(p=>p.box);if(P.length<2)return null;const sx=p=>{const [a,b]=p.box;let x0=9,x1=-9;
  for(const x of [a[0],b[0]])for(const y of [a[1],b[1]])for(const z of [a[2],b[2]]){const q=new T.Vector3(x,y,z).project(C);x0=Math.min(x0,q.x);x1=Math.max(x1,q.x)}return [x0,x1]};
  const [a0,a1]=sx(P[0]),[b0,b1]=sx(P[1]);return Math.max(0,Math.min(a1,b1)-Math.max(a0,b0))/Math.min(a1-a0,b1-b0)}"""

def find_people_button(pg):
    # the phone Design sheet is paged: open the Decor page and page on until the People button is on screen
    pg.evaluate('scrollTo(0,0)'); pg.wait_for_timeout(300)
    if pg.evaluate("document.body.classList.contains('orbiting')"): pg.touchscreen.tap(195, 200); pg.wait_for_timeout(1500)
    if pg.evaluate("document.getElementById('designer').classList.contains('min')"): rtap(pg, pg.locator('#collapse')); pg.wait_for_timeout(900)
    rtap(pg, pg.locator('#designer .phnav [data-ph="decor"]')); pg.wait_for_timeout(400)
    btn = pg.locator('#decRow [data-dec=people]')
    for _ in range(12):
        if btn.is_visible(): return btn
        pn = pg.locator('#designer .phpg .pn')
        if pn.is_visible() and pn.is_enabled(): rtap(pg, pn); pg.wait_for_timeout(400)
        else: break
    return btn

try:
    with sync_playwright() as pw:
        br = pw.chromium.launch(channel='chrome', headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
        ctx = dict(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2)

        pg0 = br.new_context(**ctx).new_page(); req0 = []
        pg0.on('request', lambda r: '/people/' in r.url and req0.append(r.url))
        enter(pg0, '?nopeople')
        v0 = pg0.evaluate('typeof __people==="function"?__people():"no hook"')
        hid = pg0.evaluate("(()=>{const b=document.querySelector('#decRow [data-dec=people]');return b?b.hidden:'no button'})()")
        check('1 none', not req0 and v0 == [] and hid is True, f'?nopeople: {len(req0)} people/ fetches, __people()={v0!r}, button hidden={hid}')
        pg0.context.close()

        pg = br.new_context(**ctx).new_page(); errs = []; requests = []
        pg.on('request', lambda r: '/people/' in r.url and requests.append(r.url))
        pg.on('pageerror', lambda e: errs.append(str(e)[:200]))   # any page error fails (the compileAsync 'isReady' error, to-do item 6, is fixed)
        enter(pg, '')
        check_default(pg, requests, '2 default')
        pg.screenshot(path=os.path.join(OUT, f'{TAG}-parked-default.png'))
        btn = find_people_button(pg)
        pg.screenshot(path=os.path.join(OUT, f'{TAG}-decor-people-default.png'))
        rtap(pg, btn)
        try: pg.wait_for_function('typeof __people==="function"&&__people().length&&__people().every(p=>p.placed||p.err)', timeout=120000)
        except Exception: pass
        P = ppl(pg)
        check('2 placed', len(P) == 2 and all(p['placed'] for p in P) and btn.get_attribute('aria-pressed') == 'true' and not errs,
              f"{[(p['url'], 'placed' if p['placed'] else p['err']) for p in P]}, page errors={errs[:2]}")
        if len(P) == 2 and all(p['placed'] for p in P):
            check('3 budget', all(p['stats']['fits'] for p in P), '; '.join(f"{p['url']}: {p['stats']['tris']} tris, {p['stats']['bytes']/1e6:.2f} MB, tex {p['stats']['tex']} px" for p in P))
            fl = [(p['url'], round(p['box'][0][1], 3), round(p['box'][1][1] - p['box'][0][1], 3), p['h']) for p in P]
            check('4 floor', all(abs(y) <= .04 and abs(hh - h) <= .04 for _, y, hh, h in fl), f'(file, feet y, height, wanted) {fl}')
            check('5 clear', all(p['gap'] is not None and .05 <= p['gap'] <= 1.2 for p in P), f"gaps {[round(p['gap'], 2) for p in P]} m")
            sn = pg.evaluate(SEEN)
            check('6 seen', len(sn) == 2 and all(s['inF'] == 8 and s['h'] > .06 for s in sn), f"corners in frame {[s['inF'] for s in sn]}/8, heights {[round(s['h']*100) for s in sn]}% of frame")
            fc = pg.evaluate(FACING)
            check('7 facing', len(fc) == 2 and all(f['near'] and f['deg'] <= 60 for f in fc), f"camera side {[f['near'] for f in fc]}, turned {[round(f['deg']) for f in fc]} deg")
            d = ((fc[0]['x'] - fc[1]['x'])**2 + (fc[0]['z'] - fc[1]['z'])**2) ** .5 if len(fc) == 2 else 0
            sb = pg.evaluate(SIDE)
            check('8 apart', d >= .5 and sb is not None and sb < .35, f'feet {d:.2f} m apart, on screen her box overlaps his by {sb if sb is None else round(sb*100)}% of the narrower width')
            t1 = [p['animT'] for p in ppl(pg) if p['anim']]; h1 = pg.evaluate(HAND); pg.wait_for_timeout(3000); h2 = pg.evaluate(HAND); t2 = [p['animT'] for p in ppl(pg) if p['anim']]
            mv, nm = 0, None
            for (n1, a), (_, b) in zip(h1 or [], h2 or []):
                d = sum((x - y)**2 for x, y in zip(a, b)) ** .5
                if d > mv: mv, nm = d, n1
            adv = (t2[0] - t1[0]) if t1 and t2 else 0
            check('9 alive', bool(h1) and mv > .005 and adv >= 2.0, f"idle clock ran {adv:.1f} s in 3 s; most-moved bone {nm} moved {mv*100:.1f} cm")
            pg.evaluate('scrollTo(0,0)'); pg.wait_for_timeout(1200); pg.screenshot(path=os.path.join(OUT, f'{TAG}-people.png'))
            try:
                btn = find_people_button(pg)
                pg.screenshot(path=os.path.join(OUT, f'{TAG}-decor-people-on.png'))
                rtap(pg, btn); pg.wait_for_timeout(1500); off = ppl(pg); pressed_off = btn.get_attribute('aria-pressed')
                pg.screenshot(path=os.path.join(OUT, f'{TAG}-decor-people-off.png'))
                rtap(pg, btn); pg.wait_for_timeout(2500); on = ppl(pg); pressed_on = btn.get_attribute('aria-pressed')
                check('10 switch', not any(p['shown'] for p in off) and all(p['shown'] for p in on) and pressed_off == 'false' and pressed_on == 'true',
                      f"tap 1: shown {[p['shown'] for p in off]} pressed={pressed_off}; tap 2: shown {[p['shown'] for p in on]} pressed={pressed_on}")
            except Exception as e:
                check('10 switch', False, 'could not tap Decor > People: ' + str(e).splitlines()[0][:160])
            pg.evaluate('__setSize(3.6,6.5,2.7)'); pg.wait_for_timeout(4000); r = ppl(pg)
            check('11 resize', all(p['shown'] and p['gap'] is not None and .05 <= p['gap'] <= 1.2 for p in r), f"Single garage: shown {[p['shown'] for p in r]}, gaps {[p['gap'] if p['gap'] is None else round(p['gap'], 2) for p in r]} m")
            pg.evaluate('__setSize(7.5,8.5,3)'); pg.wait_for_timeout(3000)
            pg.evaluate("__space('bar')"); pg.wait_for_timeout(4000); a1 = ppl(pg)
            pg.evaluate("__space('garage')"); pg.wait_for_timeout(6000); a2 = ppl(pg)
            check('12 nocar', not any(p['shown'] for p in a1) and all(p['shown'] for p in a2), f"Bar: shown {[p['shown'] for p in a1]}; back in Garage: shown {[p['shown'] for p in a2]}")
            # the code-review case: People switched off with the button (they are removed), then a saved design with people on restored
            try:
                btn = find_people_button(pg); rtap(pg, btn); pg.wait_for_timeout(1500); r0 = ppl(pg)
            except Exception as e:
                r0 = [{'shown': True}]; print('13 restore: could not tap People off:', str(e).splitlines()[0][:120])
            pg.evaluate('__dec({people:true})'); pg.wait_for_timeout(3000); r1 = ppl(pg)
            check('13 restore', not any(p['shown'] for p in r0) and len(r1) == 2 and all(p['shown'] for p in r1), f"People tapped off: shown {[p['shown'] for p in r0]}; saved design with people on restored: shown {[p['shown'] for p in r1]}")
            requests.clear()
            enter(pg, '')
            check_default(pg, requests, '14 reload')
            check('errors', not errs, f'page errors during the run: {errs[:3]}')
        else:
            for n in ('3 budget', '4 floor', '5 clear', '6 seen', '7 facing', '8 apart', '9 alive', '10 switch', '11 resize', '12 nocar', '13 restore'): check(n, False, 'people not placed')
        br.close()
finally:
    HTTP.shutdown()
print('RESULT: ' + ('PASS' if not fails else 'FAIL ' + ', '.join(fails)))
sys.exit(1 if fails else 0)

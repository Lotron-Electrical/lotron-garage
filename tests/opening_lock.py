# Camera lock keep-test (Lloyd 2026-12-19 21:08 "when the user first loads the garage simulator, they shouldn't be able to move the
# camera around themselves", "and same for when the car is driving in and during the car picker").
#   python tests/opening_lock.py <site dir> <out dir> [tag]    (LIVE_URL=<page> tests the published page, ONLY=phone|desk|hung runs one part)
# Real input (CDP touch on a 390x844 phone, mouse and keys on a 1440x900 desk) in each phase. Locked phases: the input moves nothing.
# Free phases: the same input moves the camera. A phase that ended while the input ran fails, so a late check cannot pass by luck.
import functools, http.server, math, os, socketserver, sys, threading, time
from playwright.sync_api import sync_playwright
SITE, OUT = sys.argv[1], sys.argv[2]; TAG = sys.argv[3] if len(sys.argv) > 3 else 'run'
os.makedirs(OUT, exist_ok=True)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
HTTP = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=SITE)); HTTP.daemon_threads = True
threading.Thread(target=HTTP.serve_forever, daemon=True).start()
URL = os.environ.get('LIVE_URL') or f'http://127.0.0.1:{HTTP.server_address[1]}/index.html'
fails, n, T0 = [], 0, time.time()
def check(name, ok, d):
    global n; n += 1
    print(('PASS ' if ok else 'FAIL ') + name + ': ' + d, flush=True)
    if not ok: fails.append(name)
# look = the view angle; riding in the car, the car's own heading is taken out, so a bend in the drive is not read as a drag
POSE = """()=>{const c=document.querySelector('.hero').classList,w=document.querySelector('.sel'),[y,p]=__yaw();let look=y;
  if(window.__riding){const a=__carObj().rotation.y,N=__NOSE(),f=Math.atan2(-N*Math.sin(a),-N*Math.cos(a));look=Math.atan2(Math.sin(y-f),Math.cos(y-f))}
  return {pos:__camPos().split(',').map(Number),look,pitch:p,intro:c.contains('intro-on'),sel:c.contains('sel-on'),wait:w.classList.contains('wait'),moving:c.contains('car-moving'),
    mode:(document.querySelector('button[data-mode].on')||{dataset:{}}).dataset.mode,sticks:document.querySelectorAll('.joy.on').length}}"""
def diff(a, b, ride):
    w = a['look'] - b['look']; t = math.hypot(math.atan2(math.sin(w), math.cos(w)), a['pitch'] - b['pitch'])
    return t if ride else t + math.dist(a['pos'], b['pos'])
class Hand:
    def __init__(s, pg, ctx): s.pg, s.cdp = pg, ctx.new_cdp_session(pg)
    def t(s, typ, pts): s.cdp.send('Input.dispatchTouchEvent', {'type': typ, 'touchPoints': [{'x': x, 'y': y, 'id': i} for i, (x, y) in enumerate(pts)]})
    def drag(s, y=200):
        s.t('touchStart', [(90, y)])
        for i in range(1, 13): s.t('touchMove', [(90 + i * 16, y + i * 3)]); s.pg.wait_for_timeout(25)
        s.t('touchEnd', [])
    def pinch(s, y=220):
        s.t('touchStart', [(120, y), (170, y)])
        for i in range(1, 11): s.t('touchMove', [(120, y), (170 + i * 18, y)]); s.pg.wait_for_timeout(25)
        s.t('touchEnd', [])
    def stick(s, sel, dx, dy):
        x, y = s.pg.evaluate("s=>{const r=document.querySelector(s).getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]}", sel)
        s.t('touchStart', [(x, y)]); s.t('touchMove', [(x + dx, y + dy)]); s.pg.wait_for_timeout(1200); s.t('touchEnd', [])
    def thumbs(s):   # a thumb pushed on each spot where the MOVE and LOOK sticks sit
        s.t('touchStart', [(68, 770), (321, 770)]); s.t('touchMove', [(68, 730), (361, 770)]); s.pg.wait_for_timeout(500); s.t('touchEnd', [])
    def mode(s): s.pg.evaluate("document.querySelector('button[data-mode=wander]').click()")
    def mouse(s):
        m = s.pg.mouse; m.move(520, 300); m.down(); m.move(760, 340, steps=12); m.up()
    def keys(s):
        for k in ('w', 'ArrowLeft'): s.pg.keyboard.down(k); s.pg.wait_for_timeout(350); s.pg.keyboard.up(k)
    def wheel(s):
        s.pg.mouse.move(520, 300); s.pg.mouse.wheel(0, -300)
    def dbl(s): s.pg.mouse.dblclick(520, 600)
def settled(pg, ride, t=12):   # the page's own camera glide into the phase is over: two looks 250 ms apart are the same
    end, a = time.time() + t, pg.evaluate(POSE)
    while time.time() < end:
        pg.wait_for_timeout(250); b = pg.evaluate(POSE)
        if diff(a, b, ride) < .015: return
        a = b
LOCKED = .12   # a free drag, pinch, stick or key press moves the camera by more than this (see the free phases)
# the opening screen's own slow turn (0.06 rad a second about 4 m out) may start between two looks once the page is 10 s old
def an_turns(pg): return pg.evaluate("performance.now()>9000")
def phase(pg, name, acts, locked, still, ride=False, exact=False):
    pg.evaluate('r=>{window.__riding=r}', ride)
    for an, act in acts:
        settled(pg, ride)
        # a to b: what the page does by itself (its slow turn round the car on the opening screen); the same pace is taken off b to c
        a, t0 = pg.evaluate(POSE), time.time(); pg.wait_for_timeout(400); b, t1 = pg.evaluate(POSE), time.time()
        act(); pg.wait_for_timeout(350); c, t2 = pg.evaluate(POSE), time.time(); held = still(b) and still(c)
        own = max(diff(a, b, ride) / (t1 - t0), .32 if still is opening and not exact and an_turns(pg) else 0)
        d = diff(b, c, ride) if exact else max(0, diff(b, c, ride) - (own * (t2 - t1) if locked else 0))
        ok = held and ((d < (.01 if exact else LOCKED) and c['mode'] == b['mode'] and c['sticks'] == 0) if locked else d > LOCKED)
        tilt = math.hypot(b['pitch'] - c['pitch'], b['pos'][1] - c['pos'][1])   # the opening's slow turn keeps its height and tilt; a drag does not, so these get no allowance
        if still is opening: ok = ok and tilt < .01
        check(f'{name} / {an}', ok, f"[{time.time() - T0:.0f} s] camera moved {d:.3f} (by itself before: {diff(a, b, ride):.3f}), tilt and height {tilt:.4f}, mode {b['mode']}->{c['mode']}, sticks {c['sticks']}, phase {'held' if held else 'OVER'}")
    if locked: spots = pg.evaluate("getComputedStyle(document.getElementById('spots')).display"); check(f'{name} / no set-point markers to click', spots == 'none', f'display {spots}')
    pg.screenshot(path=f"{OUT}/{TAG}-{name.replace(' ', '-')}.png")
opening = lambda s: s['intro']
first_drive = lambda s: s['sel'] and s['wait'] and s['moving']
picker = lambda s: s['sel'] and not s['wait']
driving = lambda s: s['moving'] and not s['sel']
free = lambda s: not (s['intro'] or s['sel'] or s['moving'])
MOVING = "document.querySelector('.hero').classList.contains('car-moving')"
CST = 'window.__cst?__cst().on:false'
def take(pg, during=None):   # press Select; another car may ask which ceiling first (Lloyd 2026-12-19): the camera stays locked there, then its own ceiling is taken
    pg.evaluate("document.getElementById('selOk').click()"); pg.wait_for_timeout(500)
    if pg.evaluate(CST):
        if during: during()
        pg.evaluate("document.querySelector('[data-cst=car]').click()")
    elif during: check('ceiling step came up', False, 'it did not ask')
KIND = lambda phone: dict(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=1) if phone else dict(viewport={'width': 1440, 'height': 900})
AIM = '(()=>{const p=__selPose();return [p.ang,...p.pos]})()'
def drive_acts(pg, W, acts, last):   # returns the inputs the drive-in was already over for; on the last go those fail
    late = []
    for an, act in acts:
        b, aim = pg.evaluate(POSE), pg.evaluate(AIM); act(); pg.wait_for_timeout(150); c, aim2 = pg.evaluate(POSE), pg.evaluate(AIM); held = first_drive(b) and first_drive(c)
        if not held and not last and aim == aim2 and b['mode'] == c['mode']: late.append((an, act)); continue
        check(f'{W} 2 first drive-in / {an}', held and aim == aim2 and b['mode'] == c['mode'] and c['sticks'] == 0, f"view aimed for {aim} -> {aim2}, mode {b['mode']}->{c['mode']}, sticks {c['sticks']}, phase {'held' if held else 'OVER'}")
    return late
def walk(br, phone):
    W = 'phone' if phone else 'desk'
    ctx = br.new_context(**KIND(phone))
    pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200])); h = Hand(pg, ctx)
    wait = lambda js: pg.wait_for_function(js, timeout=90000)
    click = lambda i: pg.evaluate("i=>document.getElementById(i).click()", i)
    sticks = [('both thumbs on the stick spots', h.thumbs)] if phone else []
    mode = [('mode button', h.mode)]
    move = [('drag', h.drag), ('pinch', h.pinch)] if phone else [('mouse drag', h.mouse), ('keys', h.keys), ('wheel', h.wheel), ('double-click', h.dbl)]
    pg.goto(URL + ('&' if '?' in URL else '?') + 'nopeople', wait_until='load', timeout=90000); wait('!!(window.__enter&&window.__carObj&&window.__yaw&&window.__NOSE)')
    phase(pg, f'{W} 1 opening', move + sticks + [('mode button', h.mode)], True, opening)
    wait("document.getElementById('intro').classList.contains('ready')")
    pg.evaluate('scrollTo(0,0)'); phase(pg, f'{W} 1 opening button up', move + sticks + mode, True, opening)
    click('enter'); wait(MOVING)
    # the page glides to its own view during the first drive-in, at its own time (an untouched visit moves about 1 m here), so the camera
    # moving says nothing: what counts is the view it aims for, the mode, and that it ends up standing exactly there
    late = drive_acts(pg, W, move + sticks + mode, False)
    pg.screenshot(path=f'{OUT}/{TAG}-{W}-2-first-drive-in.png')
    wait("!document.querySelector('.sel').classList.contains('wait')"); pg.wait_for_timeout(1500)
    for go in (1, 2, 3):   # a slow PC can miss the few seconds of the first drive-in: an input that came too late gets a fresh visit, and must be judged there
        if not late: break
        c2 = br.new_context(**KIND(phone)); p2 = c2.new_page(); h2 = Hand(p2, c2); p2.goto(pg.url, wait_until='load', timeout=90000)
        p2.wait_for_function("window.__enter&&window.__carObj&&window.__yaw&&document.getElementById('intro').classList.contains('ready')", timeout=90000)
        p2.evaluate("document.getElementById('enter').click()"); p2.wait_for_function(MOVING, timeout=90000)
        late = drive_acts(p2, W, [(an, getattr(h2, act.__name__)) for an, act in late], go == 3); c2.close()
    end, aim = pg.evaluate(POSE)['pos'], pg.evaluate(AIM)[1:]; check(f'{W} 2 camera ends on the page\'s own view', math.dist(end, aim) < .05, f'{end} for {aim}')
    phase(pg, f'{W} 3 picker', move + sticks + [('mode button', h.mode)], True, picker)
    pg.evaluate('scrollTo(0,0)'); take(pg); pg.wait_for_timeout(400); wait('!' + MOVING); pg.wait_for_timeout(1500)
    phase(pg, f'{W} 4 free after the picker', move[:2], False, free)
    if phone: phase(pg, f'{W} 4 free sticks', [('look stick', lambda: h.stick('#joyL', 40, 0)), ('move stick', lambda: h.stick('#joy', 0, 40))], False, free)
    # the picker again from the garage, another car: locked in the picker and until that car has parked
    pg.evaluate('__select()'); pg.wait_for_timeout(3000)
    phase(pg, f'{W} 5 picker again', move + sticks + mode, True, picker)
    click('selNext'); click('selNext'); pg.wait_for_timeout(1500); take(pg, lambda: phase(pg, f'{W} 5 ceiling choice', move + sticks + mode, True, picker)); wait(MOVING); pg.wait_for_timeout(300)
    phase(pg, f'{W} 6 chosen car drives in', mode + sticks + move, True, driving)
    pg.evaluate('scrollTo(0,0)'); wait('!' + MOVING); pg.wait_for_timeout(500)
    phase(pg, f'{W} 7 free once parked', move[:1], False, free)
    pg.evaluate('__drive()'); wait(MOVING); pg.wait_for_timeout(300)
    phase(pg, f'{W} 8 ride look round still works', move[:1], False, driving, ride=True)
    wait('!' + MOVING); wait("['points','roam'].includes(__exit())"); pg.wait_for_timeout(3500)
    phase(pg, f'{W} 9 free after the ride', move[:1], False, free)
    # no car: the old one leaves, nothing drives in, control comes straight back
    pg.evaluate('__select()'); pg.wait_for_timeout(1500); click('selNone'); pg.wait_for_timeout(700)
    phase(pg, f'{W} 10 free with no car', move[:1], False, lambda s: not s['sel'])
    wait('!' + MOVING); pg.wait_for_timeout(500)
    check(f'{W} no page error', not errs, str(errs[:2])); ctx.close()
TURN = 'performance.now()-idleT<10000'   # the page waits this long, then turns slowly round the car by itself on the opening screen
def exact(br, phone):   # the opening again with only that slow turn switched off: now any movement at all is the visitor's, so nothing is allowed for
    W = 'phone' if phone else 'desk'
    ctx = br.new_context(**KIND(phone))
    pg = ctx.new_page(); h = Hand(pg, ctx)
    def still(r):
        if r.request.resource_type != 'document': return r.continue_()
        got = r.fetch(); t = got.text(); assert t.count(TURN) == 1, 'the slow turn is written differently now: update TURN'
        r.fulfill(response=got, body=t.replace(TURN, 'true'))
    pg.route('**/*', still); pg.goto(URL + ('&' if '?' in URL else '?') + 'nopeople', wait_until='load', timeout=90000)
    pg.wait_for_function("window.__carObj&&window.__yaw&&document.getElementById('intro').classList.contains('ready')", timeout=90000); pg.evaluate('scrollTo(0,0)')
    acts = [('drag', h.drag), ('pinch', h.pinch), ('both thumbs on the stick spots', h.thumbs)] if phone else [('mouse drag', h.mouse), ('keys', h.keys), ('wheel', h.wheel), ('double-click', h.dbl)]
    phase(pg, f'{W} 0 opening, slow turn off', [('no input', lambda: None)] + acts, True, opening, exact=True); ctx.close()
def hung(br):   # the chosen car's download hangs: locked while the garage waits for it, let go 30 s after the old car set off, locked again when it drives in
    ctx = br.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=1); pg = ctx.new_page(); h = Hand(pg, ctx); held = []
    pg.route('**/mclaren-senna.glb*', lambda r: held.append(r)); wait = lambda js: pg.wait_for_function(js, timeout=90000)
    pg.goto(URL + ('&' if '?' in URL else '?') + 'nopeople', wait_until='load', timeout=90000); wait("window.__enter&&document.getElementById('intro').classList.contains('ready')")
    pg.evaluate("document.getElementById('enter').click()"); wait("document.querySelector('.hero').classList.contains('car-moving')"); wait("!document.querySelector('.sel').classList.contains('wait')"); pg.wait_for_timeout(1500)
    pg.evaluate("[...document.querySelectorAll('#selStrip button')].find(b=>/Senna/.test(b.title)).click()"); pg.wait_for_timeout(400)
    take(pg); wait(MOVING); t = time.time(); pg.wait_for_timeout(9000)   # the old car is long gone
    phase(pg, 'phone 11 waiting for a slow download', [('drag', h.drag), ('pinch', h.pinch), ('both thumbs on the stick spots', h.thumbs), ('mode button', h.mode)], True, driving)
    pg.wait_for_timeout(max(0, 31000 - (time.time() - t) * 1000))
    phase(pg, 'phone 12 download hangs past 30 s', [('drag', h.drag)], False, driving)
    for r in held: r.continue_()
    pg.unroute('**/mclaren-senna.glb*'); wait('window.__camLocked?__camLocked():true'); phase(pg, 'phone 13 it drives in after all', [('drag', h.drag)], True, driving)
    wait('!' + MOVING); pg.wait_for_timeout(500); phase(pg, 'phone 14 free once it has parked', [('drag', h.drag)], False, free); ctx.close()
try:
    with sync_playwright() as pw:
        br = pw.chromium.launch(channel='chrome', headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
        try:
            for w in ('phone', 'desk'):
                if os.environ.get('ONLY', w) == w: exact(br, w == 'phone'); walk(br, w == 'phone')
            if os.environ.get('ONLY', 'hung') == 'hung': hung(br)
        finally: br.close()
finally:
    HTTP.shutdown()
print(f'{n - len(fails)} of {n} ' + ('FAILS: ' + '; '.join(fails) if fails else 'ALL PASS')); sys.exit(1 if fails else 0)

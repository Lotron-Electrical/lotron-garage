# UX walk at 390x844 (touch): hidden lights on by tapping, the install walkthrough's new step opened, used, closed;
# the Power page's Hidden lights group; the ?bom trade view rows. Real taps on the page's own buttons.
# python tests/hidden_ux.py <repo_dir> <out_dir> <tag> [port]       exit 0 = UX PASS
# Needs installed Chrome with WebGL on the GPU (it prints RENDERER and fails on SwiftShader): run it on the PC, e.g. hwq run --gb 4 -- python tests/hidden_ux.py ...
import sys, os, re, json, threading, http.server, functools, time, base64
from playwright.sync_api import sync_playwright
try: import psutil   # only to print the PC's processor load beside each shot; the walk runs without it
except ImportError: psutil = None
ROOT, OUT, TAG = os.path.abspath(sys.argv[1]), sys.argv[2], sys.argv[3]; PORT = int(sys.argv[4]) if len(sys.argv) > 4 else 8773
os.makedirs(OUT, exist_ok=True)
http.server.SimpleHTTPRequestHandler.log_message = lambda *a: None
srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
res = []
def ok(name, cond, info=''):
    res.append(bool(cond)); print(('PASS ' if cond else 'FAIL ') + name + (' ' + json.dumps(info) if info != '' else ''), flush=True)
def shot(pg, n):
    # Chrome's own capture, as tests/ceiling_view.py, house_dots.py, panel_open_stable.py: Playwright's pg.screenshot hung past 30 s
    # after "fonts loaded" on this WebGL page in 3 of 5 soak runs (soak2/run1-3.log); a 60 s watchdog ends a hung capture as a named FAIL.
    # A capture waits for the page to draw a new frame, and in the 10:4x soak the garage page drew 0 to 2 frames in 3 s
    # (probe-frames/run2.log). So count the page's frames for 1 s and read the PC's processor load first: a hang then says whether the
    # page had stopped drawing (STARVED) and how busy the PC was. The watchdog covers the count too.
    p = os.path.join(OUT, f'{TAG}-{n}.png'); t0 = time.time(); why = ['while counting frames']
    dog = threading.Timer(60, lambda: (print('SHOT-HANG', n, 'no frame in 60 s;', why[0], flush=True), os._exit(3))); dog.daemon = True; dog.start()
    try:
        fr = pg.evaluate("()=>new Promise(r=>{let n=0,on=1;const f=()=>{if(!on)return;n++;requestAnimationFrame(f)};requestAnimationFrame(f);setTimeout(()=>{on=0;r(n)},1000)})")
        cpu = f'{psutil.cpu_percent(interval=0.5)}%' if psutil else 'unknown'
        print('FRAMES-1s', n, fr, 'cpu', cpu, flush=True)
        why[0] = f'STARVED page drew {fr} frames in 1 s, PC processor {cpu} busy' if fr < 5 else f'page drew {fr} frames in 1 s before the shot, PC processor {cpu} busy'
        cdp = pg.context.new_cdp_session(pg)
        try: open(p, 'wb').write(base64.b64decode(cdp.send('Page.captureScreenshot', {'format': 'png'})['data']))
        finally: cdp.detach()
    finally: dog.cancel()
    print('SHOT', p, f'{int((time.time() - t0) * 1000)} ms', flush=True); return p
def page_to(pg, sel):
    # a phone pages the Design sheet (c7ae5c3); since the Ceiling rows grew taller (35 px to 56 px) the Hidden row sits on page 2 of 2:
    # turn the pager's < and > like a thumb until the control is on the page showing (a control on a hidden page takes no touch)
    paged_off = "s=>{const e=document.querySelector(s);return !!e&&!!e.closest('.pg-off')}"
    if not pg.evaluate(paged_off, sel): return
    for i in range(8):
        if pg.evaluate("()=>{const b=document.querySelector('.phpg .pp');return !b||b.disabled||!!b.closest('[hidden]')}"): break
        tap(pg, '.phpg .pp'); pg.wait_for_timeout(400)   # back to page 1, then forward to the control
    for i in range(8):
        if not pg.evaluate(paged_off, sel): break
        if pg.evaluate("()=>{const b=document.querySelector('.phpg .pn');return !b||b.disabled}"): break
        tap(pg, '.phpg .pn'); pg.wait_for_timeout(400)
    print('PAGED-MISS' if pg.evaluate(paged_off, sel) else 'PAGED', sel, pg.evaluate("()=>{const p=document.querySelector('.phpg');return p&&!p.hidden?p.querySelector('span').textContent:'none'}"), flush=True)
def tap(pg, sel):
    if not sel.startswith('.phpg'): page_to(pg, sel)
    # the page fades every control out after 5 s still and a touch brings it back (33d574f): touch the room first, like a thumb
    js ="s=>{const e=document.querySelector(s);e.scrollIntoView({block:'center'});scrollTo({top:0,behavior:'instant'});const r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,t=document.elementFromPoint(x,y);return [x,y,!!t&&(t===e||e.contains(t))]}"
    pg.evaluate("s=>{document.querySelector(s).scrollIntoView({block:'center',behavior:'instant'});scrollTo({top:0,behavior:'instant'})}", sel); pg.wait_for_timeout(700)   # let any smooth scroll settle before aiming
    r = pg.evaluate(js, sel)
    if not r[2] and not sel.startswith('#collapse') and pg.evaluate("()=>document.getElementById('designer').classList.contains('min')"):
        c = pg.evaluate(js, '#collapse'); pg.touchscreen.tap(c[0], c[1]); pg.wait_for_timeout(600); r = pg.evaluate(js, sel)   # panel was hidden: reopen it from its pill
    if not r[2]: pg.touchscreen.tap(195, 120); pg.wait_for_timeout(450); r = pg.evaluate(js, sel)   # faded out: a touch on the room brings the controls back
    pg.wait_for_timeout(150); pg.touchscreen.tap(r[0], r[1])   # a real touch at the control's centre: whatever is on top gets it
def onscreen(pg, sel):
    return pg.evaluate("""s=>{const e=document.querySelector(s);if(!e)return null;const r=e.getBoundingClientRect();
      return {t:Math.round(r.top),b:Math.round(r.bottom),l:Math.round(r.left),r:Math.round(r.right),in:r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth&&r.width>0}}""", sel)
try:
    try:   # one browser test at a time: the machine-wide browser slot every Playwright test on the PC queues for (chief-home/bin/browser_slots.py)
        sys.path.insert(0, os.environ.get('BROWSER_SLOTS_BIN', r'C:/Users/Lloyd Gibbs/Claude Projects/voice-claude/chief-home/bin')); import browser_slots
        print('SLOT', 'taken per launch' if browser_slots.install() else 'off', flush=True)
    except Exception as e: print('SLOT none', e, flush=True)
    with sync_playwright() as p:
        b = p.chromium.launch(channel='chrome', headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])   # WebGL on the GPU, not SwiftShader on the CPU (as tests/wander_flow.py)
        try:
            pg = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
            pg.goto(f'http://127.0.0.1:{PORT}/index.html?bom', wait_until='load', timeout=90000)
            pg.wait_for_function('()=>window.__ph&&window.__hid&&window.__lux&&window.__lux().n>0', timeout=120000); pg.wait_for_timeout(2500)
            rnd = pg.evaluate("()=>{const g=document.createElement('canvas').getContext('webgl');const x=g&&g.getExtension('WEBGL_debug_renderer_info');return g?(x?g.getParameter(x.UNMASKED_RENDERER_WEBGL):g.getParameter(g.RENDERER)):null}")
            print('RENDERER', b.version, rnd, flush=True)
            ok('WebGL on the GPU, not SwiftShader on the CPU', bool(rnd) and not re.search('swiftshader|llvmpipe|software', rnd, re.I), rnd)
            shot(pg, '0-before')
            pg.wait_for_function('()=>!!window.__enter', timeout=120000); pg.wait_for_timeout(2000)
            pg.evaluate("window.__enter('garage')")   # the Start your design flow, garage picked (as tests/wander_flow.py)
            pg.wait_for_selector('#selOk', state='visible', timeout=120000); pg.wait_for_timeout(2500)
            # Select the car with the button's own click, as ceiling_view, compile_dispose, decor_overlap and dot_closeup do (the car
            # picker is not what this walk checks): pg.click waits for the button to sit still over drawn frames while the page scrolls
            # to the picker, and in the 10:4x soak that never settled in 30 s (soak3/run2.log, run4.log: Page.click Timeout 30000ms on #selOk).
            # The wait after it confirms a car was picked (as decor_overlap), polled every 500 ms rather than on drawn frames.
            pg.evaluate("document.getElementById('selOk').click()")
            pg.wait_for_function('()=>!!window.__carObj&&!!__carObj()', timeout=90000, polling=500)
            pg.wait_for_timeout(9000); pg.evaluate("scrollTo({top:0,behavior:'instant'})"); pg.wait_for_timeout(500)
            shot(pg, '0b-in-garage')
            if pg.evaluate("()=>document.getElementById('designer').classList.contains('min')"): tap(pg, '#collapse'); pg.wait_for_timeout(600)
            pg.evaluate("()=>__ph('ceil')"); pg.wait_for_timeout(500)
            for k in ['cove', 'graze', 'kick']: tap(pg, f'#hidRow [data-hid="{k}"]'); pg.wait_for_timeout(250)
            h = pg.evaluate('()=>__hid()'); ok('three hidden buttons tapped on', h['cove'] and h['graze'] and h['kick'], h['m'])
            est = pg.evaluate("()=>document.getElementById('est').innerText")
            ok('lux line counts the hidden lights', 'lux' in est, est.replace('\n', ' | ')[-120:]); shot(pg, '1-ceiling-hidden-on')
            pg.evaluate("()=>__ph('view')"); pg.wait_for_timeout(500)
            tap(pg, '#insOpen'); pg.wait_for_timeout(900)
            for i in range(5): tap(pg, '#insCard [data-ins="next"]'); pg.wait_for_timeout(350)
            pg.wait_for_timeout(2200)
            t = pg.evaluate("()=>document.querySelector('#insCard .ins-t').textContent")
            ok('step 6 is Fit the hidden lights', t == 'Fit the hidden lights', t)
            card = onscreen(pg, '#insCard'); x = onscreen(pg, '#insCard [data-ins="close"]'); nx = onscreen(pg, '#insCard [data-ins="next"]')
            ok('card, Close and Next all on screen', bool(card and card['in'] and x and x['in'] and nx and nx['in']), {'card': card, 'close': x, 'next': nx})
            fs = pg.evaluate("()=>Math.min(...[...document.querySelectorAll('#insCard *')].filter(e=>e.offsetParent&&e.textContent.trim()&&!e.children.length).map(e=>parseFloat(getComputedStyle(e).fontSize)))")
            ok('card text at least 12 px', fs >= 12, fs)
            cue = pg.evaluate("()=>{const e=document.querySelector('.seework');if(!e)return true;const c=getComputedStyle(e);return c.display==='none'||c.opacity==='0'&&c.pointerEvents==='none'}")
            ok('scroll cue hidden under the card', cue); shot(pg, '2-install-hidden-step')
            tap(pg, '#insCard [data-ins="back"]'); pg.wait_for_timeout(400)
            ok('Back works', pg.evaluate("()=>document.querySelector('#insCard .ins-t').textContent") != 'Fit the hidden lights')
            tap(pg, '#insCard [data-ins="close"]'); pg.wait_for_timeout(600)
            ok('Close shuts the walkthrough', pg.evaluate("()=>document.getElementById('insCard').hidden"))
            if pg.evaluate("()=>document.getElementById('designer').classList.contains('min')"): tap(pg, '#collapse'); pg.wait_for_timeout(600)   # the walkthrough tucks the panel away on a phone
            pg.evaluate("()=>__ph('power')"); pg.wait_for_timeout(1500)
            grp = pg.evaluate("""()=>{const l=[...document.querySelectorAll('#pwSec .rig-lbl')].find(e=>/Hidden lights/.test(e.textContent));if(!l)return null;l.id='hidFold';
              l.scrollIntoView({block:'start',behavior:'instant'});scrollTo({top:0,behavior:'instant'});const s=l.nextElementSibling,f=Math.min(...[...s.children].map(c=>parseFloat(getComputedStyle(c).fontSize)));return {txt:s.innerText.slice(0,160),fs:f}}""")
            pg.wait_for_timeout(400)
            ok('Power page shows the Hidden lights group', bool(grp), grp)
            ok('Hidden lights rows at least 12 px', bool(grp) and grp['fs'] >= 12, grp and grp['fs'])
            if pg.evaluate("()=>document.getElementById('hidFold').classList.contains('fold')"):   # a phone folds each group: open it like a thumb
                lr = pg.evaluate("()=>{const l=document.getElementById('hidFold'),r=l.getBoundingClientRect(),t=document.elementFromPoint(r.left+40,r.top+r.height/2);return [r.left+40,r.top+r.height/2,!!t&&l.contains(t)]}")
                print('FOLD', lr); pg.touchscreen.tap(lr[0], lr[1]); pg.wait_for_timeout(600)   # its own spot on the Power page, no scrolling
            vis = pg.evaluate("()=>{const l=[...document.querySelectorAll('#pwSec .rig-lbl')].find(e=>/Hidden lights/.test(e.textContent));l.scrollIntoView({block:'start',behavior:'instant'});scrollTo({top:0,behavior:'instant'});const s=l.nextElementSibling,r=s.getBoundingClientRect();return {h:Math.round(r.height),b:Math.round(r.bottom),vh:innerHeight}}")
            ok('Hidden lights group opens and its rows show', vis['h'] > 0, vis)   # the pager may carry later rows to the next page
            shot(pg, '3a-power-hidden-open')
            rows = lambda: pg.evaluate("()=>{const l=[...document.querySelectorAll('#pwSec .rig-lbl')].find(e=>/Hidden lights/.test(e.textContent));return [...l.nextElementSibling.children].filter(c=>c.getClientRects().length&&!c.closest('.pg-off')&&!c.classList.contains('pg-off')).length}")
            seen = rows(); tap(pg, '.phpg .pn'); pg.wait_for_timeout(500); seen2 = rows()
            ok('the rest of the Hidden lights rows on the next page', seen2 > 0 and (seen + seen2) >= 14, [seen, seen2])
            ov = pg.evaluate("()=>{const l=[...document.querySelectorAll('#pwSec .rig-lbl')].find(e=>/Hidden lights/.test(e.textContent));return [...l.nextElementSibling.querySelectorAll('.rk')].filter(k=>k.scrollWidth>k.clientWidth+1||k.getBoundingClientRect().right>k.nextElementSibling.getBoundingClientRect().left+1).map(k=>k.textContent)}")
            ok('no key runs into its value', not ov, ov); shot(pg, '3-power-hidden-group')
            pg.evaluate("()=>__ph('price')"); pg.wait_for_timeout(500)
            for i in range(4):   # the Price page can run to a second page: turn it with the pager's > like a thumb
                if pg.evaluate("()=>document.getElementById('inst').getBoundingClientRect().height>0"): break
                tap(pg, '.phpg .pn'); pg.wait_for_timeout(500)
            tap(pg, '#inst summary'); pg.wait_for_timeout(800)
            ok('trade view opens from its summary', pg.evaluate("()=>document.getElementById('inst').open"))
            pg.evaluate("()=>{const e=[...document.querySelectorAll('#inst .inst-m span')].find(s=>/Hidden lights/.test(s.textContent));if(e)e.scrollIntoView({block:'center'});scrollTo({top:0,behavior:'instant'})}"); pg.wait_for_timeout(300)
            n = pg.evaluate("()=>[...document.querySelectorAll('#inst .inst-m span')].filter(s=>/Hidden lights/.test(s.textContent)).length")
            if not n: print('INST', pg.evaluate("()=>{const d=document.getElementById('inst');const r=d.getBoundingClientRect();return {open:d.open,hidden:d.hidden,r:[r.top,r.height],m:d.querySelector('.inst-m').children.length}}"))
            ifs = pg.evaluate("()=>Math.min(...[...document.querySelectorAll('#inst .inst-m > *')].map(e=>parseFloat(getComputedStyle(e).fontSize)))")
            ok('trade view lists 7 hidden parts', n == 7, n); ok('trade view rows at least 12 px', ifs >= 12, ifs); shot(pg, '4-trade-view-hidden')
            print('SUM', pg.evaluate("()=>{const e=document.querySelector('#inst summary'),r=e.getBoundingClientRect(),t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return {r:[r.top,r.height],hit:t&&(t.className||t.tagName),open:e.parentElement.open,min:document.getElementById('designer').className}}"))
            tap(pg, '#inst summary'); pg.wait_for_timeout(300)
            print('SUM2', pg.evaluate("()=>({open:document.getElementById('inst').open,min:document.getElementById('designer').className})"))
            ok('trade view closes', not pg.evaluate("()=>document.getElementById('inst').open"))
            print('PILL', pg.evaluate("()=>{const e=document.getElementById('collapse'),r=e.getBoundingClientRect(),t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return {r:[r.top,r.height],hit:t&&(t.id||t.className||t.tagName)}}"))
            m0 = pg.evaluate("()=>document.getElementById('designer').classList.contains('min')")
            if m0: tap(pg, '#collapse'); pg.wait_for_timeout(500)
            tap(pg, '#collapse'); pg.wait_for_timeout(500)
            ok('Design panel closes from its pill', pg.evaluate("()=>document.getElementById('designer').classList.contains('min')")); shot(pg, '5-panel-closed')
        finally: b.close()
finally: srv.shutdown()
print(f'UX: {"PASS" if all(res) else "FAIL"} {sum(res)} of {len(res)}'); sys.exit(0 if all(res) else 1)

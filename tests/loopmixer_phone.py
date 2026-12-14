# Loop mixer phone test (garage big list #1; Lloyd 2026-12-15 03:00 "Go through the whole to do list"). Drives the real page in
# headless Chrome with touch at 390x844 (and once at desk size) and fails (exit 1) unless the mixer can be OPENED, USED and CLOSED:
#   open    Music row > Mix opens the sheet, every control in it on screen, not covered, text 12 px or more
#   use     Play starts the mixer as the page's music (a cue show the ceiling draws, lights lit); channels toggle; Build to drop;
#           Song mode names its sections and marks the one playing; your own sound from a file; tempo
#   close   the X, the phone's back gesture and Escape each close it; the music plays on; Stop and Off end it
# python tests/loopmixer_phone.py <site dir> <out dir> [tag]   (serves the folder itself; screenshots + <tag>-mixer.json in out dir)
# Run it under hwq: hwq run --gb 6 -- python -u tests/loopmixer_phone.py . <out>
import json, os, sys, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

SITE, OUT = sys.argv[1], sys.argv[2]
TAG = sys.argv[3] if len(sys.argv) > 3 else 'run'
os.makedirs(OUT, exist_ok=True)

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
HTTP = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=SITE))
HTTP.daemon_threads = True
threading.Thread(target=HTTP.serve_forever, daemon=True).start()

# every visible control and text inside the sheet: on screen (or inside the sheet's own scroll), not covered, 12 px or more
AUDIT = r"""()=>{const h=document.getElementById('mixSheet'),vw=innerWidth,vh=innerHeight,out={tiny:[],clip:[],cover:[],small:[]};if(!h||h.hidden)return null;
const sb=h.getBoundingClientRect();const lab=e=>(e.dataset.a||e.dataset.ch||e.dataset.sw||e.dataset.m||e.dataset.p||e.className||e.tagName)+' "'+(e.getAttribute('aria-label')||e.textContent||'').trim().slice(0,24)+'"';
const vis=e=>{const r=e.getBoundingClientRect();if(r.width<1||r.height<1)return false;let n=e;while(n&&n!==document.body){const cs=getComputedStyle(n);if(cs.display==='none'||cs.visibility==='hidden'||+cs.opacity<.05)return false;n=n.parentElement}return true};
if(sb.left<-1||sb.right>vw+1||sb.top<-1||sb.bottom>vh+1)out.clip.push('sheet '+[sb.left|0,sb.top|0,sb.right|0,sb.bottom|0]);
for(const e of h.querySelectorAll('*')){if(!vis(e))continue;const t=[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim());const fs=parseFloat(getComputedStyle(e).fontSize);if(t&&fs<12)out.tiny.push(lab(e)+' '+fs+'px')}
for(const e of h.querySelectorAll('button,a[href]')){if(!vis(e))continue;const r=e.getBoundingClientRect();
  if(e.tagName==='BUTTON'&&(r.height<43.5||r.width<43.5))out.small.push(lab(e)+' '+(r.width|0)+'x'+(r.height|0));
  const inView=r.top>=sb.top-1&&r.bottom<=sb.bottom+1;if(!inView)continue;   // below the fold of the sheet: reachable by its scroll
  if(r.left<-1||r.right>vw+1)out.clip.push(lab(e));const c=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);if(c&&c!==e&&!e.contains(c))out.cover.push(lab(e)+' under '+(c.id||c.className))}
out.scroll=h.scrollHeight>h.clientHeight+1;return out}"""

R, MISS, NOTE = [], [], []
def snap(page, name, wait=500):
    page.wait_for_timeout(wait)
    page.screenshot(path=os.path.join(OUT, f'{TAG}-{name}.png'), timeout=20000)
    a = page.evaluate(AUDIT)
    if a is not None:
        a['name'] = name; R.append(a); print(name, *(f'{k} {len(a[k])}' for k in ('tiny', 'clip', 'cover', 'small')), flush=True)
def wake(page):
    # on a touch phone the page's controls fade after 3 s still and let taps through until a first touch brings them back
    # (tests/phone_declutter.py); a key press is that touch without tapping the scene
    page.keyboard.press('Shift'); page.wait_for_timeout(250)
def rtap(page, loc, tries=8):
    err = None
    for _ in range(tries):
        wake(page)
        try: loc.tap(timeout=2500); return
        except Exception as e: err = e
    raise err
def tap(page, sel, wait=400):
    rtap(page, page.locator(sel).first); page.wait_for_timeout(wait)
def check(name, ok, info=''):
    print(('PASS ' if ok else 'FAIL ') + name + (' ' + str(info) if info else ''), flush=True)
    (NOTE if ok else MISS).append(name + (' ' + str(info) if info else ''))
def step(name, fn):
    try: fn()
    except Exception as e: MISS.append(f'{name}: {str(e).splitlines()[0][:200]}'); print('STEP FAILED', name, str(e).splitlines()[0][:200], flush=True)
MU = "(()=>{const m=window.__mu;return {on:m.on,kind:m.kind,cue:!!(m.show&&m.show.cue),prims:m.show&&m.show.S?m.show.S.prims.length:0,tip:(document.getElementById('musTip')||{}).innerText||''}})()"
def openD(page):
    if page.evaluate("document.body.classList.contains('orbiting')"): page.mouse.click(195, 200); page.wait_for_timeout(1500)
    if page.evaluate("document.getElementById('designer').classList.contains('min')"): rtap(page, page.locator('#collapse')); page.wait_for_timeout(900)
def toMix(page):
    page.evaluate('scrollTo(0,0)'); page.wait_for_timeout(300); openD(page)
    if page.evaluate("typeof window.__ph==='function'"):
        page.evaluate("window.__ph('show')"); page.wait_for_timeout(400)
        for _ in range(6):
            if page.locator('#musMix').is_visible(): break
            pn = page.locator('#designer .phpg .pn')
            if pn.is_visible() and pn.is_enabled(): rtap(page, pn); page.wait_for_timeout(300)
            else: break
    page.locator('#musMix').scroll_into_view_if_needed(timeout=5000)

AUD = os.path.join(SITE, 'loops', 'clap.wav')
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
    for W, H, mob, tagx in [(390, 844, True, 'phone'), (1280, 800, False, 'desk')]:
        ctx = b.new_context(viewport={'width': W, 'height': H}, device_scale_factor=2 if mob else 1, is_mobile=mob, has_touch=True)
        ctx.add_init_script("(()=>{const A=window.AudioContext;window.__acs={made:0,closed:0};window.AudioContext=class extends A{constructor(...a){super(...a);window.__acs.made++}close(){window.__acs.closed++;return super.close()}}})()")
        page = ctx.new_page(); errs = []
        page.on('pageerror', lambda e: errs.append(str(e)[:200]))
        page.goto(f'http://127.0.0.1:{HTTP.server_address[1]}/index.html', wait_until='load', timeout=90000)
        page.wait_for_timeout(5000)
        def arrive():
            tap(page, '#enter', 1000); page.wait_for_timeout(15000)
            if page.locator('#sel').is_visible(): tap(page, '#selOk', 3000)
        step(tagx + ' arrive', arrive)
        def flow():
            toMix(page); snap(page, f'{tagx}-00-music-row', 300)
            tap(page, '#musMix', 2500); check(f'{tagx} open: Mix opens the sheet', page.locator('#mixSheet').is_visible()); snap(page, f'{tagx}-01-open')
            check(f'{tagx} use: Loop mode hides the song strip and Build to drop before Play', page.locator('#mixSheet .mx-story').is_hidden() and page.locator('#mixSheet .mx-loopx').is_hidden())
            a0 = page.evaluate('window.__acs.made-window.__acs.closed')
            page.evaluate("(()=>{const b=document.querySelector('#mixSheet [data-a=play]');b.click();b.click()})()"); page.wait_for_timeout(3500)
            check(f'{tagx} use: a double tap on Play starts one mixer (one open audio context)', page.evaluate('window.__acs.made-window.__acs.closed') - a0 == 1 and page.evaluate('window.__mix().playing'), page.evaluate('window.__acs'))
            s = page.evaluate(MU)
            check(f'{tagx} use: Play makes the mixer the page music as a cue show', s['on'] and s['kind'] == 'mix' and s['cue'], s)
            check(f'{tagx} use: the ceiling draws the mixer (figures lit)', page.evaluate("(()=>{let n=0;for(let i=0;i<40;i++){window.__mu.show.frame(window.__mu.el.currentTime-i*.05);n=Math.max(n,window.__mu.show.S.prims.length)}return n})()") > 0)
            check(f'{tagx} use: the music line names the mixer and the section', 'Loop mixer' in s['tip'] and ('Groove' in s['tip'] or 'Intro' in s['tip'] or 'Drop' in s['tip']), s['tip'].replace('\n', ' / '))
            snap(page, f'{tagx}-02-playing-loop', 1500)
            check(f'{tagx} use: the first Play starts low, a Groove', page.evaluate("window.__mix().status()").startswith('Groove'), page.evaluate("window.__mix().status()"))
            for ch in ['snare', 'ohat', 'crash', 'vocal']: tap(page, f'#mixSheet [data-ch={ch}]', 200)
            page.wait_for_timeout(4500); st = page.evaluate("window.__mix().status()")
            check(f'{tagx} use: more channels lift the loop into a Drop', st.startswith('Drop'), st)
            snap(page, f'{tagx}-03-drop', 600)
            tap(page, '#mixSheet [data-ch=kick]', 200); page.wait_for_timeout(4500); st2 = page.evaluate("window.__mix().status()")
            check(f'{tagx} use: kick out after the drop names a Breakdown', st2.startswith('Breakdown'), st2)
            tap(page, '#mixSheet [data-ch=kick]', 200)
            tap(page, '#mixSheet [data-a=build]', 300); page.wait_for_timeout(4500); st3 = page.evaluate("window.__mix().status()")
            check(f'{tagx} use: Build to drop plays a build-up', st3.startswith('Build-up'), st3)
            tap(page, '#mixSheet [data-a=faster]', 300); check(f'{tagx} use: tempo up', page.evaluate("window.__mix().P.bpm") == 126)
            tap(page, '#mixSheet [data-sw=vocal]', 300); check(f'{tagx} use: your own sound chooser opens', page.locator('#mixSheet .mx-pick').is_visible()); snap(page, f'{tagx}-04-own-sound')
            with page.expect_file_chooser(timeout=10000) as fc: tap(page, '#mixSheet [data-p=file]', 200)
            fc.value.set_files(AUD); page.wait_for_timeout(2500)
            check(f'{tagx} use: a file becomes the vocal sound', page.evaluate("!!window.__mix().own.vocal") and page.locator('#mixSheet [data-ch=vocal].own').count() == 1)
            tap(page, '#mixSheet [data-m=song]', 4500); st4 = page.evaluate("window.__mix().status()")
            now = page.locator('#mixSheet .mx-story div.now')
            check(f'{tagx} use: Song mode starts its story on Intro and marks it', st4.startswith('Intro') and now.count() == 1 and now.inner_text() == 'Intro', st4)
            check(f'{tagx} use: Song mode shows its 8 sections', page.locator('#mixSheet .mx-story div').count() == 8 and page.locator('#mixSheet .mx-story').is_visible())
            check(f'{tagx} use: Song mode hides Build to drop', page.locator('#mixSheet .mx-loopx').is_hidden())
            snap(page, f'{tagx}-05-song', 600)
            tap(page, '#mixSheet [data-a=close]', 800)
            check(f'{tagx} close: X closes the sheet, music plays on', page.locator('#mixSheet').is_hidden() and page.evaluate(MU)['on'])
            snap(page, f'{tagx}-06-closed-playing', 600)
            toMix(page); tap(page, '#musMix', 800); check(f'{tagx} open: reopens while playing', page.locator('#mixSheet').is_visible())
            page.go_back(); page.wait_for_timeout(800)
            check(f'{tagx} close: back gesture closes the sheet and stays on the page', page.locator('#mixSheet').is_hidden() and page.url.endswith('/index.html'))
            toMix(page); tap(page, '#musMix', 800); page.keyboard.press('Escape'); page.wait_for_timeout(500)
            check(f'{tagx} close: Escape closes the sheet', page.locator('#mixSheet').is_hidden())
            toMix(page); tap(page, '#musMix', 800); tap(page, '#mixSheet [data-a=play]', 800)
            check(f'{tagx} close: Stop ends the music', not page.evaluate(MU)['on'] and not page.evaluate("window.__mix().playing"))
            tap(page, '#mixSheet [data-a=play]', 2500); tap(page, '#mixSheet [data-a=close]', 600); toMix(page)
            tap(page, '#musRow [data-mus=off]', 800)
            check(f'{tagx} close: Off in the Music row stops the mixer', not page.evaluate(MU)['on'] and not page.evaluate("window.__mix().playing"))
            check(f'{tagx} close: Mix button not lit after Off', page.locator('#musMix.on').count() == 0)
            toMix(page); tap(page, '#musMix', 800)
            page.evaluate("(()=>{document.querySelector('#mixSheet [data-a=play]').click();document.querySelector('#musRow [data-mus=off]').click()})()"); page.wait_for_timeout(3000)
            check(f'{tagx} close: Off tapped while the mixer loads stops it taking over', not page.evaluate(MU)['on'] and not page.evaluate('window.__mix().playing'))
            page.evaluate("(()=>{const p=()=>document.querySelector('#mixSheet [data-a=play]').click();p();document.querySelector('#musRow [data-mus=off]').click();p()})()"); page.wait_for_timeout(3500)   # Play, Off, Play in one tick
            check(f'{tagx} use: Play after a cancelled start plays', page.evaluate('window.__mix().playing') and page.evaluate(MU)['kind'] == 'mix')
            tap(page, '#mixSheet [data-a=play]', 600); tap(page, '#mixSheet [data-a=close]', 600)
            check(f'{tagx} close: every audio context the mixer opened is closed', page.evaluate('window.__acs.made-window.__acs.closed') == a0, page.evaluate('window.__acs'))
        step(tagx + ' mixer', flow)
        known = ("Cannot read properties of undefined (reading 'isReady')",)
        for e in errs:
            if not e.startswith(known): MISS.append(f'{tagx} page error: {e}')
        ctx.close()
    b.close()
HTTP.shutdown()
bad = {k: sorted({f"{x} ({r['name']})" for r in R for x in r[k]}) for k in ('tiny', 'clip', 'cover', 'small')}
for k, v in bad.items():
    for x in v: MISS.append(f'{k}: {x}')
json.dump({'audits': R, 'pass': NOTE, 'fail': MISS}, open(os.path.join(OUT, f'{TAG}-mixer.json'), 'w'), indent=1)
for m in MISS: print('FAIL', m)
print(f'checks passed {len(NOTE)}  faults {len(MISS)}')
print('LOOP MIXER PHONE:', 'PASS' if not MISS else f'FAIL ({len(MISS)})')
sys.exit(0 if not MISS else 1)

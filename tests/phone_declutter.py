# Phone declutter keep-test (Lloyd 2026-12-15 03:00 "Go through the whole to do list"; TODO big list #8 "Phone declutter review over
# everything (390x844)"; brief: "text on the page at least 12 dp", every control reachable, no dead controls).
# Walks every phone screen of the garage page at 390x844 (touch, mobile) and fails (exit 1) on:
#   tiny    visible text under 12 px (font-size 0 is an icon-only control and is skipped)
#   clip    a visible control partly off the screen and not inside a scroller
#   cover   a visible control whose centre is under another element, unless an open dialog is meant to cover it
#   overlap the install walkthrough card has the Design pill or the scroll prompt drawn over it
#   navtext the Design icon row shows more than one word (the open page names itself, the other symbols carry no text)
# python tests/phone_declutter.py <site dir> <out dir> [tag]   (serves the folder itself; screenshots + <tag>-audit.json in out dir)
# Run it under hwq: hwq run --gb 6 -- python -u tests/phone_declutter.py . <out>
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

AUDIT = r"""(name)=>{const vw=innerWidth,vh=innerHeight,out={name,tiny:[],clip:[],cover:[],overlap:[],navtext:[]};
const op=e=>{let o=1,n=e;while(n&&n.nodeType===1){const cs=getComputedStyle(n);if(cs.display==='none'||cs.visibility==='hidden')return 0;o*=+cs.opacity;n=n.parentElement}return o};
const lab=e=>(e.id?'#'+e.id:'')+'.'+[...e.classList].join('.')+' "'+(e.getAttribute('aria-label')||e.textContent||'').trim().replace(/\s+/g,' ').slice(0,30)+'"';
const scroller=e=>{let n=e.parentElement;while(n&&n!==document.body){const cs=getComputedStyle(n);if(/(auto|scroll)/.test(cs.overflowY+cs.overflowX)&&(n.scrollHeight>n.clientHeight+1||n.scrollWidth>n.clientWidth+1))return n;n=n.parentElement}return null};
const xscroller=e=>{let n=e.parentElement;while(n&&n!==document.body){const cs=getComputedStyle(n);if(/(auto|scroll)/.test(cs.overflowX)&&n.scrollWidth>n.clientWidth+1)return n;n=n.parentElement}return null};   // only a sideways scroller can bring a control back from off the side (Codex 3rd pass)
const fixedish=e=>{let n=e;while(n&&n!==document.body){const p=getComputedStyle(n).position;if(p==='fixed'||p==='sticky')return true;n=n.parentElement}return false};
const inHero=e=>!!e.closest('header.hero,.photo,.wl,.enq,.draw,nav');
const modal=[...document.querySelectorAll('.wl,.enq,.photo,.draw')].find(m=>!m.hidden&&op(m)>.05&&m.getBoundingClientRect().height>0);
const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);const seen=new Set();
while(w.nextNode()){const t=w.currentNode;if(!t.textContent.trim())continue;const e=t.parentElement;if(!e||seen.has(e))continue;seen.add(e);
  if(e.closest('script,style,noscript'))continue;const r=e.getBoundingClientRect();if(r.width<1||r.height<1)continue;
  if(r.bottom<0||r.top>vh||r.right<0||r.left>vw)continue;if(op(e)<.05)continue;const fs=parseFloat(getComputedStyle(e).fontSize);
  if(fs>0&&fs<12)out.tiny.push(lab(e)+' '+fs+'px')}
// words drawn by ::before / ::after (the phone scroll prompt is one) count as text too (Codex 2026-12-15)
for(const e of document.querySelectorAll('header.hero *,nav *,.photo *,.wl *,.enq *')){for(const ps of ['::before','::after']){const cs=getComputedStyle(e,ps),c=cs.content;
  if(!c||c==='none'||c==='normal'||!/[A-Za-z0-9]/.test(c.replace(/\\[0-9a-f]+/gi,'')))continue;const r=e.getBoundingClientRect();if(r.width<1||r.height<1||r.bottom<0||r.top>vh||op(e)<.05)continue;
  const fs=parseFloat(cs.fontSize);if(fs>0&&fs<12)out.tiny.push(lab(e)+ps+' '+fs+'px')}}
for(const e of document.querySelectorAll('button,a[href],input:not([type=hidden]),select,summary,[role=tab],[role=button]')){
  const r=e.getBoundingClientRect();if(r.width<1||r.height<1||op(e)<.05)continue;
  if(getComputedStyle(e).pointerEvents==='none')continue;
  if(modal&&!modal.contains(e))continue;   // an open dialog covers the page on purpose
  const sc=scroller(e),pinned=inHero(e)||fixedish(e);   // the page below the hero scrolls, so only pinned controls can be cut off for good
  if(!xscroller(e)&&(r.left<-1||r.right>vw+1))out.clip.push(lab(e)+` off the side [${r.left|0},${r.right|0}]`);   // nothing scrolls sideways: off the side is out of reach everywhere
  else if(pinned&&!sc&&((fixedish(e)&&(r.top<-1||r.bottom>vh+1))||(!fixedish(e)&&(r.top<-1||r.bottom>vh+1)&&!(r.bottom<0||r.top>vh))))out.clip.push(lab(e)+` [${r.left|0},${r.top|0},${r.right|0},${r.bottom|0}]`);
  if(r.bottom<0||r.top>vh||r.right<0||r.left>vw)continue;
  // hit-test the centre and four inset points: covered at the centre, or at 3+ of the 4 corners, is a dead tap
  const own=h=>h&&(h===e||e.contains(h)||(e.closest('label')&&e.closest('label').contains(h))||(sc&&h===sc));   // a scroller clipping its own child is not a cover
  const pt=(fx,fy)=>{const x=Math.min(vw-1,Math.max(0,r.left+r.width*fx)),y=Math.min(vh-1,Math.max(0,r.top+r.height*fy));if(sc){const b=sc.getBoundingClientRect();if(y<b.top||y>b.bottom)return null}return document.elementFromPoint(x,y)};
  const hdr=h=>!pinned&&h&&fixedish(h);   // page-body controls scroll out from under the fixed header: not a dead tap
  const c=pt(.5,.5),corners=[pt(.15,.2),pt(.85,.2),pt(.15,.8),pt(.85,.8)].filter(h=>h!==null);
  if(c&&!own(c)&&!hdr(c))out.cover.push(lab(e)+' under '+lab(c));else if(corners.filter(h=>!own(h)&&!hdr(h)).length>=3)out.cover.push(lab(e)+' mostly under '+lab(corners.find(h=>!own(h))))}
const ic=document.getElementById('insCard');
if(ic&&!ic.hidden&&op(ic)>.05){const a=ic.getBoundingClientRect();
  for(const e of document.querySelectorAll('#designer.min,.hero .seework')){const b=e.getBoundingClientRect();if(op(e)<.05||b.width<1)continue;
    if(b.left<a.right&&b.right>a.left&&b.top<a.bottom&&b.bottom>a.top)out.overlap.push(lab(e)+' over the install card')}}
const nav=document.querySelector('#designer .phnav');
if(nav&&op(nav)>.05){const words=[...nav.querySelectorAll('span')].filter(s=>op(s)>.05&&s.getBoundingClientRect().width>0);if(words.length>1)out.navtext.push(words.length+' words in the icon row')}
return out}"""

R = []
def snap(page, name, wait=600, wake=True, shot=True):
    page.wait_for_timeout(wait)
    if wake:
        page.keyboard.press('Shift'); page.wait_for_timeout(300)
    if shot:
        page.screenshot(path=os.path.join(OUT, f'{TAG}-{name}.png'), timeout=20000)
    a = page.evaluate(AUDIT, name)
    R.append(a)
    print(name, *(f'{k} {len(a[k])}' for k in ('tiny', 'clip', 'cover', 'overlap', 'navtext')), flush=True)
    return a

def rtap(page, loc, tries=8):
    # a real tap that keeps the UI awake: the phone UI fades JOY_SHOW (3 s) after the last touch and lets taps through, and a
    # Playwright tap that keeps retrying sends no event, so it would wait out the fade forever; wake, try 2.5 s, wake again
    err = None
    for _ in range(tries):
        wake(page)
        try: loc.tap(timeout=2500); return
        except Exception as e: err = e
    raise err

def tap(page, sel, wait=500):
    # a real tap: Playwright waits for the control to be visible, steady, enabled and not covered, else the step fails (Codex 2026-12-15)
    rtap(page, page.locator(sel).first)
    page.wait_for_timeout(wait)

def wake(page):
    # on a touch phone every control fades after JOY_SHOW still and lets taps through until the first touch brings it back
    # (Lloyd 2026-12-12 20:14); a key press is that first touch without tapping the scene
    page.keyboard.press('Shift'); page.wait_for_timeout(250)

def openD(page):
    if page.evaluate("document.body.classList.contains('orbiting')"):
        page.touchscreen.tap(195, 200); page.wait_for_timeout(1500)   # a tap on the scene leaves orbit or Wander
    if page.evaluate("document.getElementById('designer').classList.contains('min')"):
        rtap(page, page.locator('#collapse')); page.wait_for_timeout(900)

def ph(page, k):
    page.evaluate('scrollTo(0,0)'); page.wait_for_timeout(300)   # a tap that scrolled the page away must not hide the next screen
    openD(page)
    rtap(page, page.locator(f'#designer .phnav [data-ph="{k}"]')); page.wait_for_timeout(300)   # the real icon

MISS = []
def step(name, fn):
    try: fn()
    except Exception as e:
        MISS.append(f'{name}: {str(e).splitlines()[0][:160]}'); print('STEP FAILED', name, str(e).splitlines()[0][:160], flush=True)

with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    page = ctx.new_page()
    errs = []
    page.on('pageerror', lambda e: errs.append(str(e)[:200]))
    page.goto(f'http://127.0.0.1:{HTTP.server_address[1]}/index.html', wait_until='load', timeout=90000)
    page.wait_for_timeout(5000)
    snap(page, '01-intro')
    def arrive():
        tap(page, '#enter', 1000); page.wait_for_timeout(15000); snap(page, '02-picker')
        if page.locator('#sel').is_visible(): tap(page, '#selOk', 3000)
        snap(page, '04-design')
    step('arrive', arrive)
    def pages():
        for k in ['size', 'decor', 'ceil', 'show', 'price', 'car', 'view', 'rig', 'power']:
            ph(page, k); snap(page, f'10-ph-{k}', 500)
            for i in range(2, 14):
                pn = page.locator('#designer .phpg .pn')
                if pn.is_visible() and pn.is_enabled(): rtap(page, pn); snap(page, f'10-ph-{k}-p{i}', 400)
                else: break
            else: raise RuntimeError(f'{k}: the pager never ran out after 12 pages')
            for _ in range(6):
                pp = page.locator('#designer .phpg .pp')
                if pp.is_visible() and pp.is_enabled(): rtap(page, pp); page.wait_for_timeout(150)
                else: break
    step('design pages', pages)
    step('collapsed', lambda: (ph(page, 'size'), tap(page, '#collapse', 800), snap(page, '20-collapsed')))
    step('car picker', lambda: (ph(page, 'car'), tap(page, '#carname', 2000), snap(page, '30-picker'), tap(page, '#selBack', 2000)))
    def wl():
        ph(page, 'price')
        for _ in range(5):
            pn = page.locator('#designer .phpg .pn')
            if pn.is_visible() and pn.is_enabled(): rtap(page, pn); page.wait_for_timeout(200)
            else: break
        tap(page, '#wlOpen', 800); snap(page, '40-waitlist'); tap(page, '#wlClose', 600)
    step('waiting list', wl)
    def mode(m):
        ph(page, 'view'); rtap(page, page.locator(f'#designer [data-mode="{m}"]').first); page.wait_for_timeout(4000)
        snap(page, f'50-mode-{m}')
    for m in ['roam', 'points']: step('mode ' + m, lambda m=m: mode(m))
    def ins():
        # every step, then out by its last button; then in again and out by Close (Codex 2026-12-15: two steps were not enough)
        ph(page, 'view'); tap(page, '#insOpen', 3000); snap(page, '60-install-01')
        for i in range(2, 14):
            if page.locator('#insCard').is_hidden(): break
            tap(page, '.ins-next', 1500)
            if page.locator('#insCard').is_visible(): snap(page, f'60-install-{i:02d}')
        if page.locator('#insCard').is_visible(): raise RuntimeError('the walkthrough did not close after its last step')
        ph(page, 'view'); tap(page, '#insOpen', 3000); tap(page, '.ins-x', 1500)
        if page.locator('#insCard').is_visible(): raise RuntimeError('Close left the walkthrough open')
    step('install', ins)
    def photo():
        tap(page, '#photoBtn', 1500); snap(page, '80-photo', shot=False); tap(page, '#phX', 1500)
    step('photo', photo)
    def body():
        y, i = 844, 0   # every screenful down to the footer, never a fixed count
        while page.evaluate('scrollY+innerHeight') < page.evaluate('document.documentElement.scrollHeight') - 1:
            if i >= 40: raise RuntimeError('the page did not end after 40 screens')
            page.evaluate(f'scrollTo(0,{y})'); snap(page, f'90-scroll-{i:02d}', 700); y += 700; i += 1
    step('page body', body)
    b.close()
HTTP.shutdown()

bad = {k: sorted({f"{x} ({r['name']})" for r in R for x in r[k]}) for k in ('tiny', 'clip', 'cover', 'overlap', 'navtext')}
json.dump({'results': R, 'errors': errs, 'missed_steps': MISS, 'bad': bad}, open(os.path.join(OUT, f'{TAG}-audit.json'), 'w'), indent=1)
# One page error is known and is not a phone-layout fault: three.js r165 compileAsync polls each material's currentProgram on a
# timer and throws when a material was disposed mid-compile (live main has it too; lotron-garage/QUEUE.md item 6). Any other error fails.
KNOWN = ("Cannot read properties of undefined (reading 'isReady')",)
new_errs = [e for e in errs if not e.startswith(KNOWN)]
n = sum(len(v) for v in bad.values()) + len(MISS) + len(new_errs)
for e in new_errs: print('FAIL page error', e)
for e in errs:
    if e not in new_errs: print('KNOWN page error (QUEUE.md item 6)', e)
for k, v in bad.items():
    for x in v[:40]: print('FAIL', k, x)
for m in MISS: print('FAIL step', m)
print(f'screens {len(R)}  faults {n}  page errors {len(errs)}')
print('PHONE DECLUTTER:', 'PASS' if n == 0 else f'FAIL ({n})')
sys.exit(0 if n == 0 else 1)

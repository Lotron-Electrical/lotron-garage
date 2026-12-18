# Design panel fit keep-test (Lloyd 2026-12-18 14:29 "UI needs to fit on a phone not go off the screen").
# At 360, 390 and 430 px wide (touch phone) it opens every Design icon page and every 1/n, 2/n pager page and fails (exit 1) when
#   panel   the panel's scrollWidth is wider than its clientWidth, or the panel box leaves the screen sideways
#   child   a visible control or label inside the panel reaches past the panel's own edge
#   page    the whole page scrolls sideways
# (the icon row's own label is checked against the panel edge, not its cell)
#   panel   also fails when the panel scrolls up and down (a scrollbar), at the phone height given as the 6th argument
#   steady  (Lloyd 2026-12-18 16:36 "UI is jumping up and down. It should be consistent") the panel top, panel height, HIDE PANEL bar, icon row and pager sit at the SAME screen
#           position on every tab and every page at one width: any two pages that differ by more than 1 px fail
# python tests/panel_fit.py <site dir> <out dir> [tag] [widths comma list] [collapsed|''] [phone height]   (serves the folder itself; screenshot per width, tab and page)
# Run it under hwq: hwq run --gb 6 -- python -u tests/panel_fit.py . <out>
import json, os, sys, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

SITE, OUT = sys.argv[1], sys.argv[2]
TAG = sys.argv[3] if len(sys.argv) > 3 else 'run'
WIDTHS = [int(x) for x in (sys.argv[4] if len(sys.argv) > 4 else '360,390,430').split(',')]
HT = int(sys.argv[6]) if len(sys.argv) > 6 else 800   # phone height: Lloyd's own phone shows about 635 px of page under the browser bars
ONLY = sys.argv[5] if len(sys.argv) > 5 else ''   # 'collapsed' walks only the Hide panel pill
os.makedirs(OUT, exist_ok=True)

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
HTTP = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=SITE))
HTTP.daemon_threads = True
threading.Thread(target=HTTP.serve_forever, daemon=True).start()

FIT = r"""(name)=>{const d=document.getElementById('designer'),vw=innerWidth,out={name,vw,panel:[],child:[],page:[]};
const dr=d.getBoundingClientRect();const T=s=>{const e=d.querySelector(s);if(!e||!e.getClientRects().length)return null;const r=e.getBoundingClientRect();return Math.round(r.top*10)/10};
out.geo={panelTop:Math.round(dr.top*10)/10,panelH:Math.round(dr.height*10)/10,bar:T('#collapse'),icons:T('.phnav'),pager:T('.phpg')};
if(d.scrollWidth>d.clientWidth+1)out.panel.push(`scrollWidth ${d.scrollWidth} > clientWidth ${d.clientWidth}`);
if(d.scrollHeight>d.clientHeight+1)out.panel.push(`scrolls vertically: scrollHeight ${d.scrollHeight} > clientHeight ${d.clientHeight}`);
if(dr.left<-1||dr.right>vw+1)out.panel.push(`panel box [${dr.left|0},${dr.right|0}] outside 0..${vw}`);
const vis=e=>{let n=e;while(n&&n!==d){const cs=getComputedStyle(n);if(cs.display==='none'||cs.visibility==='hidden')return false;n=n.parentElement}return true};
const lab=e=>(e.id?'#'+e.id:'')+'.'+[...e.classList].join('.')+' "'+(e.getAttribute('aria-label')||e.textContent||'').trim().replace(/\s+/g,' ').slice(0,24)+'"';
for(const e of d.querySelectorAll('*')){if(e.closest('svg')&&e.tagName!=='svg')continue;const r=e.getBoundingClientRect();if(r.width<1||r.height<1||!vis(e))continue;
  if(r.right>dr.right+1||r.left<dr.left-1)out.child.push(lab(e)+` [${r.left|0},${r.right|0}] panel [${dr.left|0},${dr.right|0}]`)}
for(const e of d.querySelectorAll('button:not([data-ph])')){if(!vis(e))continue;const r=e.getBoundingClientRect();if(r.width<1)continue;if(e.scrollWidth>e.clientWidth+1)out.child.push(lab(e)+` text ${e.scrollWidth} wider than its button ${e.clientWidth}`)}
const de=document.documentElement;if(de.scrollWidth>de.clientWidth+1)out.page.push(`page scrollWidth ${de.scrollWidth} > ${de.clientWidth}`);
return out}"""

R = []; MISS = []; TAPFALL = []
def wake(page):
    page.keyboard.press('Shift'); page.wait_for_timeout(250)
def rtap(page, loc, tries=8):
    err = None
    for _ in range(tries):
        wake(page)
        try: loc.tap(timeout=2500); return
        except Exception as e: err = e
    TAPFALL.append(str(loc)[:80]); loc.dispatch_event('click')   # a tap that stays covered by the 3D scene: the click still lands, and is counted in the report
def openD(page):
    if page.evaluate("document.body.classList.contains('orbiting')"):
        page.touchscreen.tap(page.viewport_size['width'] // 2, 200); page.wait_for_timeout(1500)
    if page.evaluate("document.getElementById('designer').classList.contains('min')"):
        rtap(page, page.locator('#collapse')); page.wait_for_timeout(900)
def snap(page, w, name):
    page.wait_for_timeout(400); wake(page)
    a = page.evaluate(FIT, f'{w}/{name}'); R.append(a)   # measure first: a slow screenshot must not lose the numbers
    for _ in range(3):
        try: page.screenshot(path=os.path.join(OUT, f'{TAG}-{w}-{name}.png'), timeout=30000); break
        except Exception: page.wait_for_timeout(1500)
    print(f'{w}/{name}', *(f'{k} {len(a[k])}' for k in ('panel', 'child', 'page')), 'top', a['geo']['panelTop'], 'h', a['geo']['panelH'], 'pager', a['geo']['pager'], flush=True)

with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
    for w in WIDTHS:
        ctx = b.new_context(viewport={'width': w, 'height': HT}, device_scale_factor=2, is_mobile=True, has_touch=True)
        page = ctx.new_page(); errs = []
        page.on('pageerror', lambda e: errs.append(str(e)[:200]))
        try:
            page.goto(f'http://127.0.0.1:{HTTP.server_address[1]}/index.html', wait_until='load', timeout=90000)
            page.wait_for_timeout(5000)
            rtap(page, page.locator('#enter')); page.wait_for_timeout(16000)
            if page.locator('#sel').is_visible(): rtap(page, page.locator('#selOk')); page.wait_for_timeout(3000)
            keys = page.evaluate("[...document.querySelectorAll('#designer .phnav button')].map(b=>b.dataset.ph)")
            for k in ([] if ONLY == 'collapsed' else keys):
              try:
                page.evaluate('scrollTo(0,0)'); openD(page)
                rtap(page, page.locator(f'#designer .phnav [data-ph="{k}"]')); page.wait_for_timeout(500)
                snap(page, w, f'{k}-p1')
                for i in range(2, 14):
                    pn = page.locator('#designer .phpg .pn')
                    if pn.is_visible() and pn.is_enabled(): rtap(page, pn); snap(page, w, f'{k}-p{i}')
                    else: break
              except Exception as e:
                MISS.append(f'{w}/{k}: {str(e).splitlines()[0][:160]}'); print('STEP FAILED', w, k, str(e).splitlines()[0][:120], flush=True)
            page.evaluate('scrollTo(0,0)'); openD(page)
            rtap(page, page.locator('#collapse')); page.wait_for_timeout(1500); snap(page, w, 'collapsed')   # the pill settles after its fade
        except Exception as e:
            MISS.append(f'{w}: {str(e).splitlines()[0][:160]}'); print('STEP FAILED', w, str(e).splitlines()[0][:160], flush=True)
        for e in errs: MISS.append(f'{w} page error {e}')
        ctx.close()
    b.close()
HTTP.shutdown()
STEADY = []
for w in WIDTHS:
    rs = [r for r in R if r['name'].startswith(f'{w}/') and not r['name'].endswith('/collapsed')]
    for key in ('panelTop', 'panelH', 'bar', 'icons', 'pager'):
        vals = [(r['geo'][key], r['name']) for r in rs if r['geo'][key] is not None]
        if vals and max(v for v, _ in vals) - min(v for v, _ in vals) > 1:
            lo, hi = min(vals), max(vals)
            STEADY.append(f'{w}: {key} moves {hi[0] - lo[0]:.1f}px between pages: {lo[0]} at {lo[1]}, {hi[0]} at {hi[1]}')
bad = {k: sorted({f"{x} ({r['name']})" for r in R for x in r[k]}) for k in ('panel', 'child', 'page')}
bad['steady'] = STEADY
json.dump({'results': R, 'missed': MISS, 'bad': bad}, open(os.path.join(OUT, f'{TAG}-fit.json'), 'w'), indent=1)
print('fallback clicks', len(TAPFALL), TAPFALL[:5])
n = sum(len(v) for v in bad.values()) + len(MISS)
for k, v in bad.items():
    for x in v[:60]: print('FAIL', k, x)
for m in MISS: print('FAIL step', m)
print(f'screens {len(R)}  faults {n}')
print('PANEL FIT:', 'PASS' if n == 0 else f'FAIL ({n})')
sys.exit(0 if n == 0 else 1)

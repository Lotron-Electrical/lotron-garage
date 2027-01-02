# Changing the room leaves nothing behind on the graphics card (work order wo-20261231-062210-feeb: 22 buffers held after 6 ceiling changes, 34 after 18).
#   hwq run --gb 8 -- python -u tests/gpu_buffers.py <site dir> [ceil|rooms]   about a minute, headless, 390x844 touch phone; both parts run side by side unless one is named
#   LIVE_URL=<page url> tests the published page instead of the folder.
# Counts every WebGL buffer the page makes and deletes, and presses the panel's own buttons. The first lap is a warm-up (shared parts are made on first
# use and kept on purpose); after it, the same room must hold the same number of buffers lap after lap.
#   ceil    all seven ceilings, then the light layouts, 4 laps
#   rooms   every garage size under a slat ceiling, then other spaces and the walk-through house and back, 4 laps
#   drawn   the changes really reached the card: each lap made new buffers (a page that stopped drawing would pass the count)
#   errors  no page errors
import functools, http.server, os, socketserver, subprocess, sys, threading

SITE = sys.argv[1] if len(sys.argv) > 1 else '.'
if len(sys.argv) < 3:
    ps = [subprocess.Popen([sys.executable, '-u', os.path.abspath(__file__), SITE, p]) for p in ('ceil', 'rooms')]
    bad = [p.wait() for p in ps]
    print('GPU BUFFERS:', 'FAIL' if any(bad) else 'PASS'); sys.exit(1 if any(bad) else 0)
PART = sys.argv[2]
from playwright.sync_api import sync_playwright


class Q(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.mjs': 'text/javascript', '.js': 'text/javascript'}

    def log_message(self, *a): pass


HTTP = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=SITE)); HTTP.daemon_threads = True
threading.Thread(target=HTTP.serve_forever, daemon=True).start()
URL = os.environ.get('LIVE_URL') or f'http://127.0.0.1:{HTTP.server_address[1]}/index.html'
fails = []


def check(n, ok, d):
    print(('PASS ' if ok else 'FAIL ') + PART + ' ' + n + ': ' + str(d)[:600], flush=True)
    if not ok: fails.append(n)


HOOK = """(()=>{const P=WebGL2RenderingContext.prototype,live=new Map(),W=window.__gb={live,made:0},mk=P.createBuffer,rm=P.deleteBuffer,bd=P.bufferData,bb=P.bindBuffer;let at={};
P.createBuffer=function(){const b=mk.call(this);live.set(b,0);W.made++;return b};
P.deleteBuffer=function(b){live.delete(b);return rm.call(this,b)};
P.bindBuffer=function(t,b){at[t]=b;return bb.call(this,t,b)};
P.bufferData=function(t,d,...r){if(live.has(at[t]))live.set(at[t],typeof d==='number'?d:d?d.byteLength:0);return bd.call(this,t,d,...r)}})()"""
# one change, then wait until the scene has been drawn a few times with it
STEP = """async([kind,v])=>{
  if(kind==='space')__space(v);
  else{const b=[...document.querySelectorAll('.designer button[data-k="'+kind+'"]')].find(b=>b.dataset.v===v);if(!b)throw Error('no button '+kind+' '+v);b.click()}
  const f0=__R.info.render.frame;await new Promise((ok,no)=>{const t0=performance.now(),f=()=>__R.info.render.frame-f0>=24?ok():performance.now()-t0>20000?no(Error('not drawing')):requestAnimationFrame(f);requestAnimationFrame(f)})}"""
# other cars load in the background and into the extra bays: read once the count has held still for 2 s
SETTLE = "()=>new Promise(r=>{let n=-1,t=0;const t0=performance.now(),i=setInterval(()=>{const now=performance.now(),k=__gb.live.size;if(k!==n){n=k;t=now}if(now-t>2000||now-t0>25000){clearInterval(i);r(now-t>2000)}},100)})"
READ = "()=>({n:__gb.live.size,kb:Math.round([...__gb.live.values()].reduce((a,b)=>a+b,0)/1024),made:__gb.made})"
SIZES = ['3.6,6.5,2.7', '9.5,7.5,3', '12.4,8,3', '7.5,8.5,3']
GROUPS = {
    'ceil': {'ceilings': [('ceil', c) for c in ('bondek', 'warehouse', 'concrete', 'timber', 'grid', 'slats', 'plaster')],
             'layouts': [('style', s) for s in ('linear', 'dots')]},
    'rooms': {'sizes': [('ceil', 'slats')] + [('size', s) for s in SIZES] + [('ceil', 'plaster')],
              'spaces': [('space', s) for s in ('warehouse', 'bar', 'house', 'garage')]},
}[PART]

with sync_playwright() as p:
    br = p.chromium.launch(channel=os.environ.get('PW_CHANNEL') or 'chrome', headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
    try:
        pg = br.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2).new_page(); pg.set_default_timeout(90000)
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200])); pg.add_init_script(HOOK)
        pg.goto(URL, wait_until='load'); pg.wait_for_function('!!(window.__enter&&window.__carObj&&window.__R)'); pg.wait_for_timeout(1500)
        pg.evaluate("__enter('garage')"); pg.wait_for_selector('#selOk', state='visible'); pg.wait_for_timeout(1000); pg.evaluate("document.querySelector('#selOk').click()")
        pg.wait_for_function('!!__carObj()&&!__arr().on', polling=250); pg.wait_for_timeout(3000); pg.evaluate(SETTLE)
        for name, steps in GROUPS.items():
            laps = []
            for _ in range(4):
                for s in steps: pg.evaluate(STEP, list(s))
                pg.evaluate(SETTLE); laps.append(pg.evaluate(READ))
            n = [l['n'] for l in laps]; made = [b['made'] - a['made'] for a, b in zip(laps, laps[1:])]
            check(name, n[3] <= n[1], f'buffers held after each lap of {len(steps)} changes {n}, KB {[l["kb"] for l in laps]}')
            check(name + ' drawn', min(made) >= len(steps), f'new buffers made per lap {made}')
        check('errors', not errs, errs[:4] or 'none')
    finally:
        br.close(); HTTP.shutdown()
sys.exit(1 if fails else 0)

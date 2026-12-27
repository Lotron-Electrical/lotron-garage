# Speed budget (Lloyd 2026-12-27, the "fix the lag" reel: 16 to 60 fps, 147 MB to 1.4 MB). Counts work and bytes, not frames a second, so a busy computer cannot change the answer.
#   python tests/draw_budget.py <site dir>      about a minute, headless, 390x844 touch phone; needs the internet (three.js comes from its CDN)
#   1 first-load   What downloads before anybody scrolls or taps: at most 6 MB (14.1 MB before: animated pictures and a video far down the page, an uncompressed car).
#   2 lower-page   Those pictures and that video still arrive, and the video plays, once they are scrolled to; nothing on the page changes height as they do.
#   3 triangles    Garage with the car parked: at most 3 million a frame (7.5 million before: every ceiling dot at full detail in all 8 pictures a frame).
#   4 draw-calls   At most 420 a frame (560 before: door leaves, skirtings, corner shading and wheel spokes drawn part by part).
#   5 dots-whole   Between frames every ceiling dot is its full self again (photo mode and the exports read it), and close to the ceiling the view draws the full dot.
#   6 car-files    Every car served from this site is compressed: no car file over 5.2 MB, no uncompressed geometry.
#   7 cars-open    The three cars compressed for this page open through the page's own loader, and the copy for a page opened from disk is the same file.
#   8 errors       No page errors.
import base64, functools, glob, http.server, json, os, socketserver, struct, sys, threading
from playwright.sync_api import sync_playwright
SITE = sys.argv[1]


class Q(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.mjs': 'text/javascript', '.js': 'text/javascript'}

    def log_message(self, *a): pass


HTTP = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=SITE)); HTTP.daemon_threads = True
threading.Thread(target=HTTP.serve_forever, daemon=True).start()
URL = os.environ.get('LIVE_URL') or f'http://127.0.0.1:{HTTP.server_address[1]}/index.html'
fails = []


def check(n, ok, d):
    print(('PASS ' if ok else 'FAIL ') + n + ': ' + str(d)[:400], flush=True)
    if not ok: fails.append(n)


COUNT = r"""(()=>{const P=WebGL2RenderingContext.prototype,W=window.__n={c:0,t:0,big:0};
for(const [k,n,i] of [['drawElements',1,-1],['drawArrays',2,-1],['drawElementsInstanced',1,4],['drawArraysInstanced',2,3]]){const f=P[k];P[k]=function(...a){W.c++;W.t+=a[n]/3*(i<0?1:a[i]);if(i>0&&a[i]>100)W.big=Math.max(W.big,a[n]/3);return f.apply(this,a)}}})()"""
FRAMES = """n=>new Promise(r=>{const a={...__n};__n.big=0;let k=0;const f=()=>{if(++k>n)r({calls:(__n.c-a.c)/n,mtris:(__n.t-a.t)/n/1e6,dot:__n.big});else requestAnimationFrame(f)};requestAnimationFrame(f)})"""
for f in glob.glob(os.path.join(SITE, 'cars', '*.glb')):
    b = open(f, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; ext = json.loads(b[20:20 + n]).get('extensionsUsed', [])
    if len(b) > 5.2e6 or not {'EXT_meshopt_compression', 'KHR_draco_mesh_compression'} & set(ext): fails.append(os.path.basename(f))
check('car-files', not fails, fails or 'all compressed')
with sync_playwright() as p:
    br = p.chromium.launch(channel=os.environ.get('PW_CHANNEL') or 'chrome', headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] if os.name == 'nt' else ['--enable-unsafe-swiftshader'])
    cx = br.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2)
    pg = cx.new_page(); pg.set_default_timeout(90000); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200])); pg.add_init_script(COUNT)
    cd = cx.new_cdp_session(pg); cd.send('Network.enable'); by = {}; url = {}
    cd.on('Network.responseReceived', lambda e: url.__setitem__(e['requestId'], e['response']['url'])); cd.on('Network.loadingFinished', lambda e: by.__setitem__(e['requestId'], e['encodedDataLength']))
    cd.on('Network.dataReceived', lambda e: by.__setitem__(e['requestId'], by.get(e['requestId'], 0) + e['encodedDataLength']))
    pg.goto(URL, wait_until='load'); pg.wait_for_function("document.getElementById('intro').classList.contains('ready')"); pg.wait_for_timeout(3000)
    top = sorted(((v, url.get(k, '?').split('/')[-1][:40]) for k, v in by.items()), reverse=True)[:4]; mb = sum(by.values()) / 1e6
    check('first-load', mb <= 6, f'{mb:.1f} MB; largest: ' + ', '.join(f'{u} {v/1e6:.2f}' for v, u in top))
    # stepped, as a finger scrolls: every picture is asked for as it comes near
    H = "document.querySelector('#work').getBoundingClientRect().height"; h0 = pg.evaluate(H)
    pg.evaluate("()=>{const w=document.querySelector('#work').getBoundingClientRect();scrollTo({top:scrollY+w.top-500,behavior:'instant'})}")
    for _ in range(12): pg.evaluate("()=>scrollBy({top:200,behavior:'instant'})"); pg.wait_for_timeout(250)
    pg.wait_for_function("[...document.querySelectorAll('#work img')].every(i=>i.complete&&i.naturalWidth)", timeout=60000)
    pg.evaluate("document.querySelector('#work video').scrollIntoView({block:'center',behavior:'instant'})")
    try: pg.wait_for_function("(v=>!v.paused&&v.currentTime>0)(document.querySelector('#work video'))", timeout=40000); play = True
    except Exception: play = False
    h1 = pg.evaluate(H); check('lower-page', play and abs(h1 - h0) < 1, f'pictures in, video playing: {play}, section height {h0:.0f} then {h1:.0f}')
    pg.evaluate("scrollTo({top:0,behavior:'instant'})"); pg.wait_for_timeout(500)
    pg.evaluate("document.getElementById('enter').click()"); pg.wait_for_selector('#selOk', state='visible'); pg.wait_for_timeout(1500)
    pg.evaluate("document.querySelector('#selOk').click()"); pg.wait_for_timeout(700); pg.evaluate("document.querySelector('[data-cst=keep]')?.click()")
    pg.wait_for_function('!!__carObj()'); pg.wait_for_timeout(1500); pg.wait_for_function("!document.querySelector('.hero').classList.contains('car-moving')"); pg.wait_for_timeout(3000)
    m = pg.evaluate(FRAMES, 12); check('triangles', m['mtris'] <= 3, f"{m['mtris']:.2f} million a frame"); check('draw-calls', m['calls'] <= 420, f"{m['calls']:.0f} a frame")
    full = pg.evaluate("__IM().geometry.index.count/3"); pg.evaluate("()=>{__fly([1.2,2.45,1.2],[1.1,2.8,.7])}")
    # there and at rest, however slow the computer
    pg.wait_for_function("()=>{const p=__C.position,q=window.__last;window.__last=p.clone();return q&&p.y>2&&q.distanceTo(p)<1e-3}", polling=700); n = pg.evaluate(FRAMES, 6)
    check('dots-whole', full > 900 and n['dot'] == full, f"a dot between frames: {full:.0f} triangles; drawn with the camera under the ceiling: {n['dot']:.0f}")
    CARS = ['cars/hypercar-concept.glb', 'cars/nissan-skyline-gt-r-r34.glb', 'cars/ford-mustang-gt-2005.glb']
    ready = pg.evaluate("async us=>{const r=[];for(const u of us){const e=__LIB().find(e=>e.url===u);try{await __loadEntry(e)}catch(x){r.push(String(x))}r.push(!!e&&__libReady(e))}return r}", CARS)
    same = [base64.b64encode(open(os.path.join(SITE, u), 'rb').read()) in open(os.path.join(SITE, u + '.js'), 'rb').read() if os.path.exists(os.path.join(SITE, u + '.js')) else False for u in CARS]
    check('cars-open', ready == [True] * 3 and all(same), f'opened {ready}, disk copy the same {same}')
    check('errors', not errs, errs[:3]); br.close()
HTTP.shutdown(); print('RESULT', 'FAIL ' + ', '.join(fails) if fails else 'ALL PASS'); sys.exit(1 if fails else 0)

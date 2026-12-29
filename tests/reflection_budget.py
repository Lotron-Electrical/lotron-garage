# The car's reflection is redrawn only as much as it changed (Lloyd 2026-12-29 "quite laggy", "Are we rendering things out of the cameras view?"). Counts work, not frames a second.
#   hwq run --gb 3 -- python -u tests/reflection_budget.py <site dir> [calm|music|door]      headless, his phone's screen size; no part = all, or run the parts side by side
#   1 calm        Car parked, ceiling drifting: at most 60 % of the reflection's drawing a frame (all six faces every frame before).
#   2 out-of-view Looking up, no car in the picture: the reflection is not drawn at all.
#   3 back        Looking at the car again: it is drawn again.
#   4 music       In a light show the whole reflection is drawn every frame: in step with the music, never half behind it.
#   5 touch       So it is right after a tap.
#   6 plain       At most 3 whole-screen multisample copies a frame (5 before): only the 3D pictures are multisampled.
#     smooth      The main picture is still drawn with 4 samples a pixel (the reflection's own picture reads 0, so the reading tells them apart).
#     off-screen  Scrolled down the page, the garage draws nothing; scrolled back, it draws again within 3 frames and goes on.
#   7 door        The shut door is drawn joined up, and as its own moving leaves again once it opens.
#   8 errors      No page errors.
import functools, http.server, io, json, math, os, random, socketserver, struct, sys, threading, wave
from playwright.sync_api import sync_playwright
SITE = sys.argv[1]; PART = sys.argv[2] if len(sys.argv) > 2 else 'all'; fails = []


def song():
    r, n = 22050, 22050 * 40; b = io.BytesIO(); w = wave.open(b, 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(r); g = random.Random(3); d = bytearray()
    for i in range(n):
        t = i / r; k = t % .5; h = (t + .25) % .5
        d += struct.pack('<h', int(20000 * max(-1, min(1, .8 * math.exp(-k * 14) * math.sin(6.283 * 55 * k) + .15 * math.exp(-h * 50) * (g.random() * 2 - 1) + .12 * math.sin(6.283 * 220 * t)))))
    w.writeframes(bytes(d)); w.close(); return b.getvalue()


class Q(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.mjs': 'text/javascript', '.js': 'text/javascript'}

    def log_message(self, *a): pass


socketserver.ThreadingTCPServer.request_queue_size = 64   # the default 5 refuses the page's own files on a busy computer
HTTP = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=SITE)); HTTP.daemon_threads = True
threading.Thread(target=HTTP.serve_forever, daemon=True).start()
URL = os.environ.get('LIVE_URL') or f'http://127.0.0.1:{HTTP.server_address[1]}/index.html'


def check(n, ok, d):
    print(('PASS ' if ok else 'FAIL ') + n + ': ' + str(d)[:400], flush=True)
    if not ok: fails.append(n)


# a face of the reflection is the only thing drawn into a 256 x 256 picture; __f holds the draws of each finished page frame
COUNT = r"""(()=>{const P=WebGL2RenderingContext.prototype,W=window.__n={face:0,big:0,vp:[0,0],smp:-1,fs:-1};window.__f=[];
const v=P.viewport;P.viewport=function(x,y,w,h){W.vp=[w,h];return v.call(this,x,y,w,h)};
for(const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']){const f=P[k];P[k]=function(...a){if(W.vp[0]===256&&W.vp[1]===256){W.face++;if(W.fs<0)W.fs=this.getParameter(this.SAMPLES)}else if(W.smp<0&&a.length>4&&a[a.length-1]>100&&W.vp[0]===this.canvas.width&&W.vp[1]===this.canvas.height)W.smp=this.getParameter(this.SAMPLES);return f.apply(this,a)}}
const b=P.blitFramebuffer;P.blitFramebuffer=function(...a){if(a[2]===this.canvas.width&&a[3]===this.canvas.height)W.big++;return b.apply(this,a)};
const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=cb=>raf(t=>{if(cb.name!=='frame')return cb(t);W.face=W.big=0;W.smp=-1;cb(t);__f.push([W.face,W.big,W.smp])})})()"""
FR = "n=>new Promise(r=>{__f.length=0;const go=()=>__f.length>=n?r(__f.slice(0,n)):setTimeout(go,20);go()})"
mean = lambda f, i=0: sum(x[i] for x in f) / len(f)
with sync_playwright() as p:
    br = p.chromium.launch(channel=os.environ.get('PW_CHANNEL') or 'chrome', headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] if os.name == 'nt' else ['--enable-unsafe-swiftshader'])
    pg = br.new_context(viewport={'width': 412, 'height': 892}, is_mobile=True, has_touch=True, device_scale_factor=3.5).new_page(); pg.set_default_timeout(60000); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200])); pg.add_init_script(COUNT)
    S = song(); pg.route('**/__song.wav', lambda r: r.fulfill(status=200, body=S, headers={'content-type': 'audio/wav'}))
    pg.goto(URL, wait_until='commit'); pg.wait_for_function("document.getElementById('intro')?.classList.contains('ready')")
    pg.evaluate("document.getElementById('enter').click()"); pg.wait_for_selector('#selOk', state='visible'); pg.wait_for_timeout(1500)
    pg.evaluate("document.querySelector('#selOk').click()"); pg.wait_for_timeout(700); pg.evaluate("document.querySelector('[data-cst=keep]')?.click()")
    pg.wait_for_function('!!__carObj()'); pg.wait_for_timeout(1500); pg.wait_for_function("!document.querySelector('.hero').classList.contains('car-moving')"); pg.wait_for_timeout(12000)   # the arrival show has ended
    pg.evaluate("document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))"); tap = pg.evaluate(FR, 8); full = max(x[0] for x in tap)
    if PART in ('all', 'calm'):
        check('touch', full > 60 and min(x[0] for x in tap) >= .9 * full, f'draws a frame into the reflection after a tap: {[x[0] for x in tap]}')
        pg.wait_for_timeout(2500); calm = pg.evaluate(FR, 40); check('calm', mean(calm) <= .6 * full, f'{mean(calm):.0f} draws a frame, all of it is {full}')
        check('plain', mean(calm, 1) <= 3, f'{mean(calm, 1):.1f} whole-screen copies a frame'); fs = pg.evaluate('__n.fs'); check('smooth', all(x[2] == 4 for x in calm) and fs == 0, f'samples a pixel under the ceiling dots: {sorted({x[2] for x in calm})}, in the reflection {fs}')
        pg.evaluate("()=>{__fly([0,1.7,1.5],[0,2.95,1])}"); pg.wait_for_function("()=>{const p=__C.quaternion,q=window.__lq;window.__lq=p.clone();return q&&Math.abs(q.dot(p))>.999999}", polling=700); up = pg.evaluate(FR, 20)
        check('out-of-view', mean(up) == 0, f'{mean(up):.0f} draws a frame looking up')
        pg.evaluate("()=>{__fly([2.2,1.5,3.4],[0,.8,-.6])}"); pg.wait_for_timeout(3000); bk = pg.evaluate(FR, 20); check('back', mean(bk) > .3 * full, f'{mean(bk):.0f} draws a frame looking at the car')
        pg.evaluate("document.querySelector('#work').scrollIntoView({behavior:'instant'})"); pg.wait_for_timeout(1500); pg.evaluate("__f.length=0"); pg.wait_for_timeout(1500); off = pg.evaluate("__f.filter(x=>x[2]>=0).length")
        pg.evaluate("scrollTo({top:0,behavior:'instant'})"); on = pg.evaluate(FR, 15)[3:];   # the browser reports the return a frame late: 16 returns measured, drawing by the second frame every time
         check('off-screen', off == 0 and mean(on, 2) == 4, f'garage pictures drawn in 1.5 s while scrolled away: {off}; drawing again once back: {mean(on, 2) == 4}')
    if PART in ('all', 'music'):
        pg.evaluate("fetch('__song.wav').then(r=>r.blob()).then(b=>window.__musFile(new File([b],'song.wav',{type:'audio/wav'})))"); pg.wait_for_function('!!(window.__mu&&window.__mu.on&&window.__mu.show)'); pg.wait_for_timeout(3000)
        mu = pg.evaluate(FR, 60); check('music', min(x[0] for x in mu) >= .9 * full, f'fewest draws in any of 60 frames: {min(x[0] for x in mu)} of {full}')
    if PART in ('all', 'door'):
        # the car drives out and the next one in: the door opens and shuts
        D = "()=>{let n=0;__IM().parent.traverseVisible(o=>{if(o.name==='doorShut')n++});return [__doorK(),n]}"; shut = pg.evaluate(D)
        pg.evaluate("window.__dr=[];(function look(){let n=0;__IM().parent.traverseVisible(o=>{if(o.name==='doorShut')n++});__dr.push([__doorK(),n]);setTimeout(look,60)})()")
        pg.evaluate("__select()"); pg.wait_for_timeout(1200); pg.evaluate("__selGo(1)"); pg.wait_for_timeout(500); pg.evaluate("__selClose(1)")   # Select: only then does the car drive in
        pg.wait_for_function("__doorK()>.5"); pg.wait_for_function("__doorK()===0"); pg.wait_for_timeout(300)   # once the next car has loaded
        seen = pg.evaluate("__dr"); mv = [x[1] for x in seen if x[0] > 0]; check('door', shut[1] > 0 and len(mv) > 3 and max(mv) == 0 and seen[-1] == shut, f'joined pieces shown: shut {shut[1]}, at most {max(mv)} in {len(mv)} looks while it moved, shut again {seen[-1][1]}')
    check('errors', not errs, errs[:3]); br.close()
HTTP.shutdown(); print('RESULT', 'FAIL ' + ', '.join(fails) if fails else 'ALL PASS'); sys.exit(1 if fails else 0)

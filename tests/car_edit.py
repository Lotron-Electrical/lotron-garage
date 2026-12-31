# Car edit on a phone (Lloyd 2027-01-01 "a viewing mode in the garage sim that does cool edit moves, angles and effects like this to the music").
#   python tests/car_edit.py <site dir> <out dir> [part]      part: use (default) | sheet | fps | clip | soak     LIVE_URL=<page> tests the published page
#   use    opens it from the panel with a finger, checks every cut on screen lands on a hit, then leaves by tap, Escape, Back and song end
#   sheet  one still per angle, for looking at (SONG=<mp3>)
#   clip   <out>/clip.mp4: SONG from AT for LEN seconds, drawn frame by frame on the song's own clock, 60 a second, with its sound
#   fps    frames a second with the same song: Orbit on OLD=<old index.html> and on this page, then Car edit, turn about
import functools, http.server, json, math, os, socketserver, sys, threading, wave
import numpy as np
from playwright.sync_api import sync_playwright
SITE, OUT = sys.argv[1], sys.argv[2]; PART = sys.argv[3] if len(sys.argv) > 3 else 'use'; os.makedirs(OUT, exist_ok=True)
SONG = os.environ.get('SONG') or os.path.join(OUT, 'edit-track.wav')
def make_track(path, sr=44100, bpm=124):   # 6 bars quiet, 10 bars loud, 2 bars quiet
    beat = 60 / bpm; bars = 18; n = int(bars * 4 * beat * sr); y = np.zeros(n); rng = np.random.default_rng(7)
    def add(at, sig, g):
        i = int(at * sr); j = min(n, i + len(sig)); y[i:j] += g * sig[:j - i]
    tk = np.arange(int(.35 * sr)) / sr; kick = np.sin(2 * np.pi * (55 + 90 * np.exp(-tk * 30)) * tk) * np.exp(-tk * 9)
    sn = rng.standard_normal(int(.2 * sr)) * np.exp(-np.arange(int(.2 * sr)) / sr * 24); hat = rng.standard_normal(int(.05 * sr)) * np.exp(-np.arange(int(.05 * sr)) / sr * 90)
    for b in range(bars * 4):
        at = b * beat; loud = 24 <= b < 64; d = np.arange(int(beat * sr)) / sr
        add(at, np.sin(2 * np.pi * [220, 261.6, 329.6, 392][b // 2 % 4] * d) * np.exp(-d * 3), .16)
        if loud:
            add(at, kick, .9); add(at, hat, .15); add(at + beat / 2, hat, .15); add(at, np.sin(2 * np.pi * [55, 55, 65.4, 49][b // 4 % 4] * d) * np.exp(-d * 3), .45)
            if b % 2: add(at, sn, .4)
    y = y / np.abs(y).max() * .85; w = wave.open(path, 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes((y * 32767).astype('<i2').tobytes()); w.close()
if not os.environ.get('SONG') and not os.path.exists(SONG): make_track(SONG)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        if self.path.split('?')[0] == '/old.html':
            b = open(os.environ['OLD'], 'rb').read(); self.send_response(200); self.send_header('content-type', 'text/html'); self.send_header('content-length', str(len(b))); self.end_headers(); self.wfile.write(b); return
        super().do_GET()
HTTP = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=SITE)); HTTP.daemon_threads = True; threading.Thread(target=HTTP.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{HTTP.server_address[1]}/'; URL = os.environ.get('LIVE_URL') or BASE + 'index.html'
fails = []
def check(n, ok, d):
    print(('PASS ' if ok else 'FAIL ') + n + ': ' + str(d), flush=True)
    if not ok: fails.append(n)
def enter(ctx, url, errs):
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)[:200])); pg.on('console', lambda m: m.type == 'error' and 'favicon' not in m.text and errs.append(m.text[:200]))
    pg.goto(url + ('&' if '?' in url else '?') + 'nopeople', wait_until='load', timeout=120000); pg.wait_for_function('!!(window.__enter&&window.__carObj)', timeout=120000); pg.wait_for_timeout(1500)
    pg.evaluate("__enter('garage')"); pg.wait_for_selector('#selOk', state='visible', timeout=120000); pg.wait_for_timeout(1200)
    for _ in range(40):   # CAR=<part of a name>: step the picker to that car
        nm = pg.evaluate("document.getElementById('selName').textContent")
        if os.environ.get('CAR', '').lower() in nm.lower(): break
        pg.evaluate("document.getElementById('selNext').click()"); pg.wait_for_timeout(1500)
    print('CAR', nm, flush=True)
    pg.evaluate("document.querySelector('#selOk').click()"); pg.wait_for_timeout(1200)
    if pg.evaluate("__cst().on"): pg.evaluate("document.querySelector('#selCeil [data-cst]').click()")   # another car asks which ceiling
    try: pg.wait_for_function('!!__carObj()&&!window.__camLocked()', timeout=90000)
    except Exception: print('NO CAR YET', pg.evaluate("[!!__carObj(),__camLocked(),document.querySelector('.hero').className,document.getElementById('carnote').textContent,document.getElementById('carlbl').textContent]"), pg.is_visible('#selOk'), errs[:4], flush=True); pg.screenshot(path=f'{OUT}/stuck.png'); raise
    pg.wait_for_timeout(2500); return pg
def button(pg):   # the way a visitor gets there: the panel, the View tab, the button; returns its box once a finger can reach it
    pg.evaluate("()=>{const d=document.getElementById('designer');if(d.classList.contains('min'))document.getElementById('collapse').click();const t=[...document.querySelectorAll('.tabs button')].find(b=>b.dataset.tab==='view');t&&t.click()}"); pg.wait_for_timeout(700)
    pg.locator('button[data-mode="edit"]').scroll_into_view_if_needed(timeout=5000); pg.wait_for_timeout(400)
    return pg.evaluate("()=>{const b=document.querySelector('button[data-mode=\"edit\"]'),r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,h=document.elementFromPoint(x,y);return {x,y,w:r.width,h:r.height,hit:!!h&&(h===b||b.contains(h)),font:parseFloat(getComputedStyle(b).fontSize)}}")
def start(pg):    # finger on the button, pick the song in the phone's own picker
    b = button(pg)
    with pg.expect_file_chooser(timeout=15000) as fc: pg.touchscreen.tap(b['x'], b['y'])
    fc.value.set_files(SONG)
    try: pg.wait_for_function('window.__edit&&__edit().on&&__edit().shot!==null', timeout=300000)
    except Exception: print('NOT STARTED', pg.evaluate("[document.getElementById('musWait').textContent,__mu.on,__mu.kind,__exit()]"), errs[:4], flush=True); raise
    return b
REC = """()=>{window.__log=[];let n=-1;const f=()=>{const e=__edit();if(e.on){if(e.shot!==n){__log.push({n:e.shot,t:e.t,t0:e.t0,angle:e.angle});n=e.shot}requestAnimationFrame(f)}};f()}"""
FPS = "s=>new Promise(r=>{let n=0,t0=0,a=[],l=0;const f=t=>{if(!t0)t0=t;else a.push(t-l);l=t;n++;if(t-t0<s*1000)requestAnimationFrame(f);else{a.sort((x,y)=>x-y);r({fps:1000*(n-1)/(t-t0),med:a[a.length>>1],p95:a[Math.floor(a.length*.95)]})}};requestAnimationFrame(f)})"
try:
    with sync_playwright() as pw:
        args = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] + (['--disable-frame-rate-limit', '--disable-gpu-vsync'] if PART == 'fps' else [])
        br = pw.chromium.launch(channel='chrome', headless=True, args=args); errs = []
        ctx = br.new_context(viewport=dict(zip(('width', 'height'), map(int, os.environ.get('SIZE', '390x844').split('x')))), is_mobile=True, has_touch=True, device_scale_factor={'fps': 1.5, 'clip': 2}.get(PART, 1))
        if PART == 'use':
            pg = enter(ctx, URL, errs); button(pg); pg.wait_for_function('__arr().lamp===0', timeout=30000)   # the drive-in's own lights have faded out
            VIEW = "({mode:__exit(),pos:__C.position.toArray(),q:__C.quaternion.toArray(),fov:__C.fov,off:__C.view&&__C.view.enabled?[__C.view.offsetX,__C.view.offsetY]:0,slider:document.getElementById('fovOut').textContent,lamps:__arr().lamp})"; before = pg.evaluate(VIEW)
            b = start(pg); pg.evaluate(REC); check('1 a finger reaches the button', b['hit'] and b['h'] >= 32 and b['font'] >= 12, b)
            pg.wait_for_timeout(500); pg.screenshot(path=f'{OUT}/edit_open.png')
            ui = pg.evaluate("[...document.querySelectorAll('nav,#designer,.joy,#spots,.hint')].filter(e=>e.offsetParent&&+getComputedStyle(e).opacity>.05).length"); check('2 the screen is only the garage', ui == 0, f'{ui} controls showing')
            pg.wait_for_timeout(700); n0 = pg.evaluate("__R.info.programs.length"); pg.evaluate("__mu.el.currentTime=9.2"); pg.wait_for_timeout(9000); n1 = pg.evaluate("__R.info.programs.length")
            r = pg.evaluate("()=>{const p=__edit().plan;return {log:__log.filter(x=>x.t>9.3),hits:p.hits.map(h=>h.t),drops:p.drops,shots:p.shots.map(s=>[s.t0,s.t1,s.kind,s.angle])}}")
            cuts = [x for x in r['log'] if x['t0'] > 9.3]; late = [x['t'] - x['t0'] for x in cuts]; off = [min(abs(x['t0'] - h) for h in r['hits']) for x in cuts]
            check('3 it cuts', len(cuts) >= 8, f"{len(cuts)} cuts in 9 s, drops {r['drops']}")
            check('4 every cut is on a hit', bool(off) and max(off) < .001, f'furthest {max(off or [9]) * 1000:.1f} ms from a hit')
            check('5 the picture cuts in time', bool(late) and float(np.median(late)) < .05 and min(late) >= -.001, f'drawn {np.median(late or [9]) * 1000:.0f} ms after the hit (median), worst {max(late or [9]) * 1000:.0f} ms')
            check('5b no other car is made ready behind it (that froze a cut for 0.2 s)', n1 - n0 <= 3, f'{n0} shaders at the start, {n1} after 9 s')
            same = [a['angle'] for a, c in zip(cuts, cuts[1:]) if a['angle'] == c['angle']]; check('6 no angle twice running', not same, same)
            pg.touchscreen.tap(195, 300); pg.wait_for_timeout(1200)
            a = pg.evaluate("({on:__edit().on,mode:__exit(),music:__mu.on,min:document.getElementById('designer').classList.contains('min'),pos:__C.position.toArray(),state:!!(history.state&&history.state.edit),blur:__edit().blur})")
            check('7 a tap leaves it, music on, view and panel back', not a['on'] and a['mode'] == 'points' and a['music'] and not a['min'] and not a['blur'] and not a['state'], a); pg.screenshot(path=f'{OUT}/edit_after_tap.png'); pg.wait_for_timeout(1500); after = pg.evaluate(VIEW)
            check('7b the camera, lens and car lights are as they were', math.dist(before['pos'], after['pos']) < .03 and abs(sum(x * y for x, y in zip(before['q'], after['q']))) > .9995 and abs(before['fov'] - after['fov']) < .1 and before['off'] == after['off'] and before['slider'] == after['slider'] and abs(before['lamps'] - after['lamps']) < .05, [before, after])
            b = button(pg); url = pg.url; pg.touchscreen.tap(b['x'], b['y']); pg.wait_for_timeout(900); on = pg.evaluate('__edit().on'); pg.go_back(); pg.wait_for_timeout(900)
            check('8 with music on it starts at once; Back leaves it and stays on the page', on and not pg.evaluate('__edit().on') and pg.url == url and pg.evaluate('__mu.on'), [on, pg.url == url])
            b = button(pg); pg.touchscreen.tap(b['x'], b['y']); pg.wait_for_timeout(900); on = pg.evaluate('__edit().on'); pg.keyboard.press('Escape'); pg.wait_for_timeout(900); check('9 Escape leaves it', on and not pg.evaluate('__edit().on'), on)
            b = button(pg); pg.touchscreen.tap(b['x'], b['y']); pg.wait_for_timeout(700); pg.evaluate("__mu.el.currentTime=__mu.el.duration-1"); pg.wait_for_timeout(3500)
            try: pg.wait_for_function(f"__R.info.programs.length>{n1 + 3}", timeout=60000); more = True
            except Exception: more = False
            check('11 left again, the other cars go on loading', more, f'{n1} shaders inside, {pg.evaluate("__R.info.programs.length")} after')
            check('10 the end of the song ends it', not pg.evaluate('__edit().on') and pg.evaluate('__exit()') == 'points', pg.evaluate('__exit()'))
            check('0 no errors', not errs, errs[:3])
        if PART == 'sheet':
            from PIL import Image, ImageDraw
            tall = os.environ.get('SIZE', '390x844') == '390x844'
            pg = enter(ctx, URL, errs); start(pg); print(pg.evaluate("({angles:__edit().angles,geo:__wanderGeo()})"), flush=True); pg.evaluate("__mu.el.pause()")
            at = float(os.environ.get('AT', 13)); n = pg.evaluate("t=>{const S=__edit().plan.shots,i=S.findIndex(s=>s.t0>=t&&!s.close);window.__i=i;return [__edit().angles.length,S[i].t0,S[i].t1]}", at); ims = []
            for k in range(n[0]):
                for t in (n[1] + .3, n[2] - .1):   # every angle over the same loud shot, near its start and at its end
                    pg.evaluate("([k,t])=>{__edit().plan.shots[__i].angle=k;__mu.el.currentTime=t}", [k, t]); pg.wait_for_timeout(300); p = f'{OUT}/_s.png'; pg.screenshot(path=p); im = Image.open(p).convert('RGB').resize((195, 422) if tall else (420, 195)); ImageDraw.Draw(im).text((4, 4), pg.evaluate('__edit().angle') or '?', fill=(255, 255, 0)); ims.append(im)
            tw, th, c = (195, 422, 10) if tall else (420, 195, 5); sh = Image.new('RGB', (tw * c, th * math.ceil(len(ims) / c)))
            for i, im in enumerate(ims): sh.paste(im, (tw * (i % c), th * (i // c)))
            sh.save(f"{OUT}/angles{os.environ.get('TAG', '')}.jpg", quality=85); print('SHEET', len(ims), errs[:3], flush=True)
        if PART == 'soak':
            pg = enter(ctx, URL, errs); start(pg); cdp = ctx.new_cdp_session(pg)
            def state():
                cdp.send('HeapProfiler.collectGarbage'); m = pg.evaluate("({geo:__R.info.memory.geometries,tex:__R.info.memory.textures,prog:__R.info.programs.length,hist:history.length})"); m['heap'] = cdp.send('Runtime.getHeapUsage')['usedSize'] / 1e6; return m
            S = []; old = None; pg.touchscreen.tap(195, 300)
            for _ in range(20):   # the page goes on loading its other cars for a while: start counting once that is done
                pg.wait_for_timeout(3000); now = state(); print('settling', now, flush=True)
                if old and (now['geo'], now['tex'], now['prog']) == (old['geo'], old['tex'], old['prog']): break
                old = now
            for k in range(24):   # in, jump to a loud part, play half a second, out
                pg.evaluate("t=>{__mu.el.currentTime=t;if(!__edit().on)document.querySelector('button[data-mode=\"edit\"]').click()}", 12 + k % 12); pg.wait_for_timeout(500); assert pg.evaluate('__edit().on')
                pg.touchscreen.tap(195, 300); pg.wait_for_timeout(450); assert not pg.evaluate('__edit().on')
                if k in (3, 13, 23): S.append(state()); print(k + 1, S[-1], flush=True)
            a, b = S[0], S[-1]; check('S1 20 more goes leave nothing behind', b['geo'] <= a['geo'] and b['tex'] <= a['tex'] and b['prog'] <= a['prog'] and b['hist'] == a['hist'] and b['heap'] < a['heap'] + 6, [a, b])
            pg.evaluate("__dec({turn:true})"); pg.wait_for_timeout(2500); pg.evaluate("__mu.el.currentTime=12;document.querySelector('button[data-mode=\"edit\"]').click()"); pg.wait_for_timeout(2500)
            check('S2 on the turntable the car stands square for it', pg.evaluate("__edit().on&&__dec().ang===0"), pg.evaluate("__dec().ang")); pg.touchscreen.tap(195, 300); pg.wait_for_timeout(600)
            for w, d, h in ((3.2, 6, 2.4), (6, 6, 2.4), (9, 9, 3.5)):
                pg.evaluate("a=>__setSize(...a)", [w, d, h]); pg.wait_for_timeout(1500); pg.evaluate("__mu.el.currentTime=12;document.querySelector('button[data-mode=\"edit\"]').click()"); pg.wait_for_timeout(700)
                r = pg.evaluate("({on:__edit().on,n:__edit().angles.length,k:__edit().angles,hint:document.getElementById('hint').textContent,car:!!__carObj(),cls:document.querySelector('.hero').className})"); check(f'S3 room {w} x {d} x {h}', r['on'] and r['n'] >= 5, r); pg.touchscreen.tap(195, 300); pg.wait_for_timeout(600)
            check('S0 no errors', not errs, errs[:3])
        if PART == 'clip':
            import base64, subprocess
            at, ln, F = float(os.environ.get('AT', 13)), float(os.environ.get('LEN', 20)), 60; tmp = f'{OUT}/clip-video.mp4'
            pg = enter(ctx, URL, errs); start(pg); pg.evaluate("__mu.el.pause()"); W, H = pg.evaluate("[__R.domElement.width&~1,__R.domElement.height&~1]")
            ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', str(F), '-i', '-', '-vf', f'crop={W}:{H}:0:0', '-c:v', 'libx264', '-threads', '4', '-crf', '19', '-preset', 'fast', '-pix_fmt', 'yuv420p', tmp], stdin=subprocess.PIPE)
            GRAB = "([t0,n,f])=>new Promise(async ok=>{const o=[],raf=()=>new Promise(r=>requestAnimationFrame(r));for(let i=0;i<n;i++){__mu.el.currentTime=t0+i/f;await raf();await raf();o.push(__R.domElement.toDataURL('image/jpeg',.93).slice(23))}ok(o)})"
            N = int(ln * F)
            for i in range(0, N, 30):
                for u in pg.evaluate(GRAB, [at + i / F, min(30, N - i), F]): ff.stdin.write(base64.b64decode(u))
                if i % 300 == 0: print('frame', i, 'of', N, flush=True)
            ff.stdin.close(); check('C1 video written', ff.wait() == 0, f'{W}x{H}')
            q = subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', tmp, '-ss', str(at), '-t', str(ln), '-i', SONG, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-af', f'afade=in:st=0:d=0.05,afade=out:st={ln - 0.6:.2f}:d=0.6', '-movflags', '+faststart', f'{OUT}/clip.mp4'])
            json.dump(pg.evaluate("([a,b])=>__edit().plan.shots.filter(s=>s.t1>a&&s.t0<b).map(s=>({t:+(s.t0-a).toFixed(3),angle:__edit().angles[s.angle],kind:s.kind,flash:s.flash,arrive:!!s.arrive,surge:s.surge.map(h=>+(h.t-a).toFixed(3))}))", [at, at + ln]), open(f'{OUT}/clip-shots.json', 'w'), indent=0)
            os.remove(tmp); check('C2 sound added', q.returncode == 0, 'clip.mp4'); check('C0 no errors', not errs, errs[:3])
        if PART == 'fps':
            data = open(SONG, 'rb').read(); ctx.route('**/__song', lambda r: r.fulfill(status=200, body=data)); res = {}
            play = "fetch('__song').then(r=>r.blob()).then(b=>window.__musFile(new File([b],'s.'+(b.size%2?'mp3':'mp3'))))"; at = float(os.environ.get('AT', 13))
            for k in range(2):   # one page open at a time, old and new turn about, so a busy machine slows both alike
                for name, url in (('before', BASE + 'old.html'), ('after', URL)):
                    p = enter(ctx, url, errs); p.evaluate(play); p.wait_for_function('__mu.on', timeout=150000)
                    for mode in ('orbit',) if name == 'before' else ('orbit', 'edit'):
                        for j in range(2):
                            p.evaluate("([n,t])=>{__mu.el.currentTime=t;if(n==='edit'?!__edit().on:__exit()!==n){const b=document.querySelector(`button[data-mode=\"${n}\"]`);b.click()}}", [mode, at]); p.wait_for_timeout(600); r = p.evaluate(FPS, 4)
                            key = 'car edit' if mode == 'edit' else 'orbit ' + name; assert p.evaluate('__exit()') == mode; res.setdefault(key, []).append(r); print(key, {q: round(v, 2) for q, v in r.items()}, flush=True)
                    p.close()
            m = {k: float(np.median([x['fps'] for x in v])) for k, v in res.items()}; json.dump({'median': m, 'runs': res}, open(f'{OUT}/fps.json', 'w'), indent=1)
            print(m); check('F1 the page is as fast as before', m['orbit after'] >= .93 * m['orbit before'], m); check('F2 Car edit is no slower than Orbit', m['car edit'] >= .9 * m['orbit before'], m); check('F0 no errors', not errs, errs[:3])
        br.close()
finally: HTTP.shutdown()
print('FAILS: ' + ', '.join(fails) if fails else 'ALL PASS'); sys.exit(1 if fails else 0)

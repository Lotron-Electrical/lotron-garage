"""Room playback, optional ceiling view, and the visitor files it must survive, on a headless phone (390x844 touch).
usage: python tests/ceiling_view.py <songs dir> <out dir> [tag] [live url]   (songs dir: dd.mp3 = Dream Dog; long.mp3 optional, a 10 min track)
Rows: garage-ceiling-view-phone (REGRESSION-CHECKLIST.md). Exits 1 on any FAIL.
Regression: car picker, Design panel, Photo open/close, Music Song with Dream Dog (a show generated from its audio, Lloyd 2026-12-17) in the 3D room, orbit, then open/use/close the optional viewer.
Visitor device: long track (10.6 min), odd track (7 s mono 22 kHz), silent track, broken file: each bounded in time, page stays alive.
Resource cost: one headless Chromium + one local HTTP server thread, both closed in finally."""
import sys, os, json, time, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

import wave, math, tempfile
ROOT = os.environ.get('RC_ROOT') or os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SONGS, OUT = sys.argv[1], sys.argv[2]
TAG = sys.argv[3] if len(sys.argv) > 3 else 'run'
LIVE = sys.argv[4] if len(sys.argv) > 4 else None
DD, LONG = os.path.join(SONGS, 'dd.mp3'), os.path.join(SONGS, 'long.mp3')
TMP = tempfile.mkdtemp(prefix='ceiling_view_')
def wav(name, secs, rate, ch, f):
    w = wave.open(os.path.join(TMP, name), 'wb'); w.setnchannels(ch); w.setsampwidth(2); w.setframerate(rate)
    w.writeframes(b''.join(int(8000 * f(i / rate)).to_bytes(2, 'little', signed=True) * ch for i in range(int(secs * rate)))); w.close()
wav('odd-7s-mono22k.wav', 7, 22050, 1, lambda t: math.sin(2 * math.pi * 330 * t))
wav('silent-20s.wav', 20, 48000, 2, lambda t: 0)
open(os.path.join(TMP, 'broken.mp3'), 'wb').write(os.urandom(300000))
os.makedirs(OUT, exist_ok=True)
res = {'tag': TAG, 'checks': []}

def ok(name, cond, detail=''):
    res['checks'].append({'name': name, 'pass': bool(cond), 'detail': detail}); print(('PASS ' if cond else 'FAIL ') + name, detail, flush=True)

def shot(pg, name):
    p = os.path.join(OUT, f'{TAG}-{name}.png')
    try:
        import base64; cdp = pg.context.new_cdp_session(pg)
        open(p, 'wb').write(base64.b64decode(cdp.send('Page.captureScreenshot', {'format': 'png'})['data'])); cdp.detach()
    except Exception as e: print('SHOT FAILED', name, str(e)[:80], flush=True); res.setdefault('shot_fail', []).append(name)
    return p

def boot(pg):
    pg.goto(URL, wait_until='load')
    pg.wait_for_function('window.__enter && window.__musFile && window.__IM && window.__IM()', timeout=120000)
    pg.wait_for_timeout(3000)

srv = None
if not LIVE:
    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=ROOT)); srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = LIVE or f'http://127.0.0.1:{srv.server_address[1]}/index.html'
try:
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True, args=['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--autoplay-policy=no-user-gesture-required'])
        try:
            pg = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
            errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
            boot(pg); shot(pg, '00-load')
            pg.evaluate('window.__enter()'); pg.wait_for_timeout(5000); shot(pg, '01-picker')
            ok('car picker shows', pg.evaluate("!!document.getElementById('selOk') && document.getElementById('selOk').offsetParent!==null"))
            pg.evaluate("document.getElementById('selOk').click()"); pg.wait_for_timeout(3000)
            pg.wait_for_function('!window.__arr().on', timeout=120000, polling=500); pg.wait_for_timeout(1000); shot(pg, '02-garage')
            ok('Design panel present', pg.evaluate("!!document.getElementById('designer') && document.getElementById('designer').getBoundingClientRect().height>0"))
            pg.evaluate("document.getElementById('photoBtn').click()"); pg.wait_for_timeout(2500)
            po = pg.evaluate("!document.getElementById('photo').hidden"); shot(pg, '03-photo-open')
            pg.evaluate("document.getElementById('phX').click()"); pg.wait_for_timeout(1000)
            ok('photo opens and closes', po and pg.evaluate("document.getElementById('photo').hidden"))
            has_ceiling = pg.evaluate("!!document.getElementById('ceilingShow')")
            if LIVE: ok('live page carries the ceiling view', has_ceiling)

            def play(path, wait_s):
                t0 = time.time()
                pg.evaluate("window.__mu.show=null")
                with pg.expect_file_chooser() as fc:
                    pg.evaluate("document.querySelector('#musRow [data-mus=song]').click()")
                fc.value.set_files(path)
                try:
                    pg.wait_for_function("(window.__mu.on && window.__mu.show) || window.__mu.fail || (!window.__mu.wait && !window.__mu.el)", timeout=wait_s * 1000, polling=250)
                except Exception:
                    return {'secs': round(time.time() - t0, 1), 'timeout': True}
                pg.wait_for_timeout(800)
                return {'secs': round(time.time() - t0, 1), 'on': pg.evaluate('!!window.__mu.on'), 'show': pg.evaluate('!!window.__mu.show'),
                        'fail': pg.evaluate('!!window.__mu.fail'), 'sheet': pg.evaluate('window.__sheet&&window.__sheet.id'),
                        'song': pg.evaluate('!!window.__song'),
                        'ceiling': pg.evaluate("!!document.getElementById('ceilingShow') && !document.getElementById('ceilingShow').hidden")}

            r = play(DD, 120); res['dd'] = r; print('dd', r, flush=True); shot(pg, '04-dd-start')
            ok('Dream Dog plays a show generated from its own audio (no hand score, no recognition)', r.get('on') and r.get('sheet') == 'live' and r.get('song'), json.dumps(r))
            if has_ceiling:
                ok('Song starts in the room with Orbit', not r.get('ceiling') and pg.evaluate("window.__exit()==='orbit' && !window.__wander().on && !window.__arr().on"))
                before = pg.evaluate("[__C.position.toArray(),__IM().instanceColor.version]")
                pg.wait_for_timeout(1300)
                after = pg.evaluate("[__C.position.toArray(),__IM().instanceColor.version]")
                ok('Orbit moves and the ceiling keeps updating', before[0] != after[0] and after[1] > before[1])
                pg.touchscreen.tap(180, 335)
                pg.wait_for_timeout(500)
                ok('Tap releases the camera while the song continues', pg.evaluate("__exit()!=='orbit' && !__mu.el.paused && document.getElementById('ceilingShow').hidden"))
                pg.evaluate("document.getElementById('ceilingOpen').click()")
                ok('Ceiling opens only on request', pg.evaluate("!document.getElementById('ceilingShow').hidden"))
                pg.evaluate("window.__mu.el.currentTime=170"); pg.wait_for_timeout(1500); shot(pg, '04-ceiling-dd-170s')
                pg.evaluate("""(()=>{const c=document.getElementById('ceilingGrid'),x=c.getContext('2d');window.__cv=[];window.__cvT=performance.now();
                  const f=()=>{const d=x.getImageData(0,0,440,340).data;let s=0;for(let i=0;i<d.length;i+=97)s+=d[i];window.__cv.push(s);if(performance.now()-window.__cvT<3000)requestAnimationFrame(f)};requestAnimationFrame(f)})()""")
                pg.wait_for_timeout(3300)
                cv = pg.evaluate('window.__cv'); ch = sum(1 for i in range(1, len(cv)) if cv[i] != cv[i - 1])
                res['ceiling_frames'] = {'frames': len(cv), 'changed': ch}
                ok('ceiling view repaints while playing', ch >= len(cv) * 0.9, f'{ch} of {len(cv)} frames changed in 3 s')
                lit = pg.evaluate("(()=>{const d=document.getElementById('ceilingGrid').getContext('2d').getImageData(0,0,440,340).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i]+d[i+1]+d[i+2]>120)n++;return n/(d.length/4)})()")
                ok('ceiling view shows a lit figure', 0.005 < lit < 0.9, f'lit share {lit:.3f}')
                pg.mouse.click(195, 300); pg.wait_for_timeout(700)  # the controls fade while the song plays: a tap on the show brings them back first
                pg.evaluate("document.getElementById('ceilingPlay').click()"); pg.wait_for_timeout(500); paused = pg.evaluate('window.__mu.el.paused')
                pg.evaluate("document.getElementById('ceilingPlay').click()"); pg.wait_for_timeout(500); playing = not pg.evaluate('window.__mu.el.paused')
                ok('ceiling Pause and Play work', paused and playing)
                pg.evaluate("(()=>{const s=document.getElementById('ceilingTime');s.value=60;s.dispatchEvent(new Event('input'))})()"); pg.wait_for_timeout(400)
                ok('ceiling seek bar moves the song', abs(pg.evaluate('window.__mu.el.currentTime') - 60) < 2)
                box = pg.locator('#ceilingTools').bounding_box(); ok('ceiling controls inside the screen', box and box['y'] + box['height'] <= 844, json.dumps(box))
                for sel in ['#ceilingPlay', '#ceilingRoom', '#ceilingStop']:
                    bb = pg.locator(sel).bounding_box(); ok(f'{sel} tap target >= 48x48 px', bb and bb['height'] >= 48 and bb['width'] >= 48, json.dumps(bb))
                # Lloyd 2026-12-18 "WHAT THE FUCK IS THIS DISGUSTING UI": slim icons, not peach slabs; fade while playing; back on tap; never over the lights
                icons = pg.evaluate("""[...document.querySelectorAll('#ceilingTools button')].map(b=>({svg:!!b.querySelector('svg'),label:b.getAttribute('aria-label')||'',bg:getComputedStyle(b).backgroundColor,fs:parseFloat(getComputedStyle(b).fontSize)}))""")
                ok('player buttons are slim labelled icons, no filled text slabs', len(icons) == 3 and all(i['svg'] and i['label'] and i['bg'] == 'rgba(0, 0, 0, 0)' and i['fs'] <= 12 for i in icons), json.dumps(icons))
                gap = pg.evaluate("document.getElementById('ceilingTools').getBoundingClientRect().top - document.getElementById('ceilingGrid').getBoundingClientRect().bottom")
                ok('player controls never sit over the ceiling lights', gap >= 0, f'gap {gap:.1f} px')
                pg.wait_for_timeout(4500); shot(pg, '04b-idle-playing')
                faded = pg.evaluate("(()=>{const s=getComputedStyle(document.getElementById('ceilingTools'));return {o:+s.opacity,pe:s.pointerEvents}})()")
                ok('controls fade away while music plays untouched', faded['o'] < 0.05 and faded['pe'] == 'none', json.dumps(faded))
                # a finger lands where the faded Stop sits: it only brings the controls back, the song plays on
                sb = pg.locator('#ceilingStop').bounding_box()
                pg.touchscreen.tap(sb['x'] + sb['width'] / 2, sb['y'] + sb['height'] / 2)
                try: pg.wait_for_function("+getComputedStyle(document.getElementById('ceilingTools')).opacity>0.95", timeout=2500, polling=50)
                except Exception: pass
                back = pg.evaluate("+getComputedStyle(document.getElementById('ceilingTools')).opacity"); shot(pg, '04c-tap-back')
                ok('a tap on a faded control only brings the controls back (song plays on)', back > 0.95 and pg.evaluate('!!window.__mu.on && !window.__mu.el.paused && !document.getElementById("ceilingShow").hidden'), f'opacity {back}')
                pg.evaluate("document.getElementById('ceilingPlay').click()"); pg.wait_for_timeout(4500)
                held = pg.evaluate("+getComputedStyle(document.getElementById('ceilingTools')).opacity"); shot(pg, '04d-paused')
                ok('paused: controls stay on screen', held > 0.95 and pg.evaluate('window.__mu.el.paused'), f'opacity {held}')
                pg.evaluate("document.getElementById('ceilingPlay').click()"); pg.wait_for_timeout(300); pg.mouse.click(195, 300); pg.wait_for_timeout(300)
                pg.evaluate("document.getElementById('ceilingRoom').click()"); pg.wait_for_timeout(800); shot(pg, '05-room-after-close')
                ok('Room closes the ceiling view, music plays on, reopen button shows', pg.evaluate("document.getElementById('ceilingShow').hidden && !document.getElementById('ceilingOpen').hidden && !window.__mu.el.paused"))
                ok('no ceiling button over the room (Lloyd 2026-12-18)', pg.evaluate("document.getElementById('ceilingOpen').closest('#musRow') && document.getElementById('ceilingOpen').getBoundingClientRect().width===0"))
                pg.evaluate("document.getElementById('ceilingOpen').click()"); pg.wait_for_timeout(500); shot(pg, '05b-reopened')
                url0 = pg.url; pg.go_back(); pg.wait_for_timeout(1000)
                back_ok = pg.url == url0 and pg.evaluate("document.getElementById('ceilingShow').hidden")
                ok('Android back closes the ceiling view and stays on the page', back_ok, f'url {pg.url}')
                if pg.url != url0:
                    boot(pg); pg.evaluate('window.__enter()'); pg.wait_for_timeout(5000); pg.evaluate("document.getElementById('selOk').click()"); pg.wait_for_timeout(3000)
                else:
                    pg.evaluate("document.getElementById('ceilingOpen').click()"); pg.wait_for_timeout(300); pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
                    ok('Escape closes the ceiling view', pg.evaluate("document.getElementById('ceilingShow').hidden"))
                    pg.evaluate("document.getElementById('ceilingOpen').click()"); pg.wait_for_timeout(300); pg.evaluate("document.getElementById('ceilingStop').click()"); pg.wait_for_timeout(800)
                    ok('Stop ends the music and closes the view', pg.evaluate("document.getElementById('ceilingShow').hidden && document.getElementById('ceilingOpen').hidden && !window.__mu.on")); shot(pg, '06-after-stop')
            for name, path, lim in ([('long-10min', LONG, 150)] if os.path.exists(LONG) else []) + [ ('odd-7s-mono22k', TMP + '/odd-7s-mono22k.wav', 60), ('silent-20s', TMP + '/silent-20s.wav', 60), ('broken-file', TMP + '/broken.mp3', 60)]:
                if pg.evaluate('!!(window.__mu&&window.__mu.on)'): pg.evaluate("document.querySelector('#musRow [data-mus=off]').click()"); pg.wait_for_timeout(500)
                r = play(path, lim); r['errors_so_far'] = len(errs); res[name] = r
                alive = pg.evaluate('1+1') == 2
                if name == 'broken-file':
                    ok(f'visitor {name}: bounded, page alive', not r.get('timeout') and alive, json.dumps(r))
                else:
                    ok(f'visitor {name}: plays within {lim}s', r.get('on') and r.get('show') and not r.get('timeout') and alive, json.dumps(r))
                shot(pg, f'07-{name}')
                if name.startswith('long') and r.get('on'):
                    pg.evaluate("window.__mu.el.currentTime=300"); pg.wait_for_timeout(2000); shot(pg, f'07-{name}-300s')
                    fr = pg.evaluate("new Promise(r=>{let n=0;const t=performance.now();const f=()=>{n++;performance.now()-t<2000?requestAnimationFrame(f):r(n/2)};requestAnimationFrame(f)})")
                    ok('long track: page keeps frame rate while playing', fr >= 15, f'{fr} fps')
            if pg.evaluate('!!(window.__mu&&window.__mu.on)'): pg.evaluate("document.querySelector('#musRow [data-mus=off]').click()")
            if has_ceiling and not LIVE:
                # the room tools (render_check, frame_audit, render_clip) start songs through __musFile and read the 3D room
                pg.evaluate("document.querySelector('#musRow [data-mus=off]').click()"); pg.wait_for_timeout(500)
                pg.route('**/__dd.mp3', lambda r: r.fulfill(status=200, body=open(DD, 'rb').read(), headers={'content-type': 'audio/mpeg'}))
                pg.evaluate("fetch('/__dd.mp3').then(r=>r.blob()).then(b=>window.__musFile(new File([b],'dd.mp3',{type:'audio/mpeg'})))")
                pg.wait_for_function('window.__mu.on && window.__mu.show', timeout=120000); pg.wait_for_timeout(800)
                ok('the __musFile hook leaves the room on screen for the room tools', pg.evaluate("document.getElementById('ceilingShow').hidden"))
                pg.evaluate("document.querySelector('#musRow [data-mus=off]').click()")
            res['pageerrors'] = errs[:20]
            ok('no page errors', not errs, '; '.join(errs[:3]))
        finally:
            b.close()
finally:
    if srv: srv.shutdown(); srv.server_close()
json.dump(res, open(os.path.join(OUT, f'{TAG}-phone.json'), 'w'), indent=1)
import shutil; shutil.rmtree(TMP, ignore_errors=True)
n = sum(c['pass'] for c in res['checks']); print(f'{TAG}: {n} of {len(res["checks"])} PASS')
sys.exit(0 if n == len(res['checks']) else 1)

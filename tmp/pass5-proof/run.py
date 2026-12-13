# wander pass 5 proof: headless Chromium against a local static server on this worktree.
#  A. every wander move, start frame and end frame, portrait 412x915 and landscape 915x412, with the song held at a loud drop
#     and at its quiet intro (the camera held still by __wanderHold so each frame is exactly the start or end of its move)
#  B. turning the phone mid-move keeps the same move and re-chooses its version; the wide scene is exactly the screen
#  C. the six-point check: no console errors, six songs light the ceiling, wander on by default, tap leaves, car tap opens no picker
# python tmp/pass5-proof/run.py [url]   -> frames + results.json here; then sheet.py builds sheet.jpg
import json, os, sys, time
from playwright.sync_api import sync_playwright
from PIL import Image, ImageStat

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8743/index.html'
OUT = os.path.dirname(os.path.abspath(__file__))
A = 'C:/Users/Lloyd Gibbs/AppData/Local/Temp/claude/s/706525054541/scratchpad/mus/'
SONGS = [('wo', A + 'wo/wo.mp3'), ('uw', A + 'uw/uw.mp3'), ('rb', A + 'rb/rb.mp3'),
         ('ih', A + 'ih/ih.mp3'), ('dd', A + 'dd.mp3'), ('strobe', A + 'lloyd/t9.mp3')]
DROP, QUIET, END_T = 141.0, 5.0, 9.5
UI_SEL = ['nav', '#designer', '.joy', '.fs', '#musTip', '.hint', '#photoBtn', '#collapse']
UI_JS = """sels=>sels.map(s=>[...document.querySelectorAll(s)].map(e=>{const r=e.getBoundingClientRect(),cs=getComputedStyle(e);
  let o=1,n=e;while(n&&n!==document){o*=+getComputedStyle(n).opacity;n=n.parentElement}
  return {s,vis:!e.hidden&&cs.display!=='none'&&cs.visibility!=='hidden'&&r.width>0&&r.height>0&&o>.05}})).flat().filter(x=>x.vis).map(x=>x.s)"""
CV_JS = "(()=>{const r=__R.domElement.getBoundingClientRect();return {w:Math.round(r.width),h:Math.round(r.height),ih:innerHeight,iw:innerWidth,asp:+__C.aspect.toFixed(3)}})()"
R = {'console': [], 'failed': [], 'bad_status': [], 'songs': {}, 'wander': [], 'moves': {}, 'turn': {}}
T0 = time.time()


def log(*a):
    print(f'[{time.time() - T0:7.1f}s]', *a, flush=True)


def save():
    json.dump(R, open(os.path.join(OUT, 'results.json'), 'w'), indent=1)


def shot(page, name):
    p = os.path.join(OUT, name)
    page.screenshot(path=p)
    im = Image.open(p).convert('L')
    w, h = im.size
    f = lambda a, b: round(ImageStat.Stat(im.crop((0, int(h * a), w, int(h * b)))).mean[0], 1)
    return {'file': name, 'mean': round(ImageStat.Stat(im).mean[0], 1), 'top': f(0, .34), 'mid': f(.33, .67), 'bot': f(.66, 1)}


def mu(page):
    return page.evaluate("""()=>{const m=window.__mu;return {on:m.on,kind:m.kind,show:!!m.show,fail:!!m.fail,t:m.el?+m.el.currentTime.toFixed(2):null,
      dur:m.el?+(m.el.duration||0).toFixed(1):null,paused:m.el?m.el.paused:null,lm:m.lm!=null?+m.lm.toFixed(4):null,status:m.show?m.show.status():''}}""")


def lit_sample(page, n=8, gap=250):
    xs = []
    for _ in range(n):
        xs.append(page.evaluate('window.__mu.lm||0'))
        page.wait_for_timeout(gap)
    return {'lm_min': round(min(xs), 4), 'lm_mean': round(sum(xs) / len(xs), 4), 'lm_max': round(max(xs), 4)}


def state(page):
    return {'wander': page.evaluate('window.__wander()'), 'orbiting': page.evaluate("document.body.classList.contains('orbiting')"),
            'wandering': page.evaluate("document.body.classList.contains('wandering')"), 'ui': page.evaluate(UI_JS, UI_SEL), 'cv': page.evaluate(CV_JS),
            'picker_open': page.evaluate("!document.getElementById('sel').hidden||document.querySelector('.hero').classList.contains('sel-on')")}


def car_tap(page, name):
    rc = page.evaluate('window.__carRect()')
    x, y = rc['x'] + rc['w'] / 2, rc['y'] + rc['h'] / 2
    hit = page.evaluate("""([x,y])=>{const T=__THREE,c=__carObj(),r=__R.domElement.getBoundingClientRect(),ray=new T.Raycaster();
      ray.setFromCamera(new T.Vector2((x-r.left)/r.width*2-1,-(y-r.top)/r.height*2+1),__C);return ray.intersectObject(c,true).filter(h=>h.object.visible).length>0}""", [x, y])
    before = state(page)
    page.touchscreen.tap(x, y)
    page.wait_for_timeout(2500)
    after = state(page)
    r = {'tap': [round(x), round(y)], 'ray_hits_car': hit, 'picker_before': before['picker_open'], 'picker_after': after['picker_open'], 'shot': shot(page, name)}
    log('car tap', r)
    return r


def start_song(page, path):
    page.set_input_files('#musFile', path)
    page.wait_for_function("window.__mu&&window.__mu.on&&window.__mu.el&&window.__mu.el.currentTime>0.2", timeout=600000)
    page.wait_for_timeout(1500)


def moves_phase(page, tag, vw, vh):
    # every move's start and end frame, at the drop and at the quiet intro
    page.set_viewport_size({'width': vw, 'height': vh})
    page.wait_for_timeout(1500)
    page.evaluate('scrollTo(0,0)')
    page.evaluate('window.__wanderHold(true)')
    page.wait_for_timeout(500)
    geo = page.evaluate('window.__wanderGeo()')
    out = {'cv': page.evaluate(CV_JS), 'moves': [m[0] for m in geo['moves']], 'frames': []}
    log(tag, 'moves', out)
    for part, t_song in (('drop', DROP), ('quiet', QUIET)):
        for i in range(len(geo['moves'])):
            for which, mt in (('start', 0.0), ('end', END_T)):
                page.evaluate(f'window.__mu.el.currentTime={t_song}')
                page.wait_for_timeout(1300)
                k = page.evaluate(f'window.__wanderSeek({i},{mt})')
                page.wait_for_timeout(500)
                w = page.evaluate('window.__wander()')
                m = mu(page)
                name = f'{tag}-{part}-{i}{which[0]}.png'
                s = shot(page, name)
                sh = page.evaluate('window.__wanderShare(20)')
                f = {'part': part, 'i': i, 'k': k, 'which': which, 'mi': w['mi'], 'mt': w['mt'], 'fov': w['fov'], 'song_t': m['t'], 'status': m['status'][:24],
                     'lm': m['lm'], 'share': sh, 'shot': s, 'ui': page.evaluate(UI_JS, UI_SEL)}
                out['frames'].append(f)
                log(tag, part, i, which, k[:28], w['mi'], m['status'][:12], m['lm'], sh, s['mean'])
    page.evaluate('window.__wanderHold(false)')
    R['moves'][tag] = out
    save()


with sync_playwright() as pw:
    b = pw.chromium.launch(headless=True, args=['--autoplay-policy=no-user-gesture-required', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2, is_mobile=True, has_touch=True)
    page = ctx.new_page()
    page.set_default_timeout(300000)
    page.on('console', lambda m: R['console'].append([m.type, m.text, m.location.get('url', '') if m.location else '']))
    page.on('pageerror', lambda e: R['console'].append(['pageerror', str(e), '']))
    page.on('requestfailed', lambda q: R['failed'].append([q.url, q.failure]))
    page.on('response', lambda s: s.status >= 400 and R['bad_status'].append([s.url, s.status]))
    page.goto(URL, wait_until='load', timeout=300000)
    page.wait_for_function('!!(window.__enter&&window.__wander&&window.__musFile&&window.__wanderSeek&&window.__wanderHold)', timeout=300000)
    page.wait_for_timeout(5000)
    page.evaluate("window.__enter('garage')")
    page.wait_for_selector('#selOk', state='visible', timeout=300000)
    page.wait_for_timeout(4000)
    page.click('#selOk')
    page.wait_for_timeout(10000)
    page.evaluate('scrollTo(0,0)')
    page.wait_for_timeout(800)
    R['garage'] = state(page)
    shot(page, 'c-00-garage.png')
    # C5 before any song
    R['car_tap_1'] = car_tap(page, 'c-50-car-tap-before-song.png')
    save()
    # C2/C3: six songs
    for i, (sid, path) in enumerate(SONGS):
        log('song', sid)
        start_song(page, path)
        st0 = state(page)
        m0 = mu(page)
        page.wait_for_timeout(3500)
        S = {'start': {'mu': m0, 'state': st0}, 'a': {'mu': mu(page), 'lit': lit_sample(page), 'shot': shot(page, f'c-1{i}-{sid}-a.png')}}
        if i == 0:
            for k in range(6):
                w = page.evaluate('window.__wander()')
                R['wander'].append({'t_song': mu(page)['t'], 'w': w, 'ui': page.evaluate(UI_JS, UI_SEL), 'shot': shot(page, f'c-30-wander-{k + 1}.png')})
                log('wander', k, w['mi'], w['kind'])
                page.wait_for_timeout(5000)
        dur = S['a']['mu']['dur'] or 0
        page.evaluate(f'window.__mu.el.currentTime={dur * .75:.2f}')
        page.wait_for_timeout(4000)
        S['c'] = {'seek_to': round(dur * .75, 1), 'mu': mu(page), 'lit': lit_sample(page), 'shot': shot(page, f'c-1{i}-{sid}-c.png')}
        R['songs'][sid] = S
        log(sid, S['a']['lit'], S['a']['mu']['status'], S['c']['lit'], S['c']['mu']['status'], st0['wander']['on'], st0['ui'])
        save()
        if i == 0:
            # C4: a tap leaves wander, the UI comes back, the song keeps playing
            pre = state(page)
            page.touchscreen.tap(206, 300)
            page.wait_for_timeout(1200)
            post = state(page)
            R['tap'] = {'before': pre, 'after': post, 'song_on': page.evaluate('window.__mu.on'), 'shot': shot(page, 'c-40-after-tap.png')}
            log('tap', R['tap']['before']['wander']['on'], R['tap']['after']['wander']['on'], post['ui'])
            page.wait_for_timeout(1500)
            R['car_tap_2'] = car_tap(page, 'c-51-car-tap-song-playing.png')
            save()
    # A: moves, with wo playing (wander restarts with the new song)
    start_song(page, SONGS[0][1])
    R['wo_restart'] = state(page)
    moves_phase(page, 'p', 412, 915)
    moves_phase(page, 'l', 915, 412)
    # B: turn the phone mid-move: same move, new version, scene = screen
    page.set_viewport_size({'width': 412, 'height': 915})
    page.wait_for_timeout(1500)
    page.evaluate(f'window.__mu.el.currentTime={DROP}')
    page.evaluate('window.__wanderSeek(3,2)')
    page.wait_for_timeout(800)
    b0 = page.evaluate('window.__wander()')
    page.set_viewport_size({'width': 915, 'height': 412})
    page.wait_for_timeout(1200)
    b1 = page.evaluate('window.__wander()')
    cv1 = page.evaluate(CV_JS)
    shot(page, 'b-turned-landscape.png')
    page.set_viewport_size({'width': 412, 'height': 915})
    page.wait_for_timeout(1200)
    b2 = page.evaluate('window.__wander()')
    R['turn'] = {'portrait': b0, 'landscape': b1, 'landscape_cv': cv1, 'back': b2}
    log('turn', b0['mi'], b0['kind'], '->', b1['mi'], b1['kind'], cv1, '->', b2['mi'], b2['kind'])
    # B2: leaving wander sideways puts the scene back to its normal size (560 px floor)
    page.set_viewport_size({'width': 915, 'height': 412})
    page.wait_for_timeout(1200)
    page.touchscreen.tap(450, 200)
    page.wait_for_timeout(1500)
    R['turn']['after_tap_landscape'] = state(page)
    log('after tap landscape', R['turn']['after_tap_landscape']['cv'], R['turn']['after_tap_landscape']['wander']['on'])
    page.evaluate("document.querySelector('[data-mus=off]')&&document.querySelector('[data-mus=off]').click()")
    page.wait_for_timeout(1000)
    save()
    ctx.close()
    b.close()
errs = [c for c in R['console'] if c[0] in ('error', 'pageerror')]
R['errors'] = errs
save()
log('console errors', len(errs), errs[:10])
log('failed requests', R['failed'][:10])
log('bad status', R['bad_status'])

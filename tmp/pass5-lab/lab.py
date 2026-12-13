# wander pass 5 lab: one long-lived headless page with a song held at its drop. Drop a request file req-<n>.js in this folder
# (the source of a shot-list function like wdShots in index.html, or "null" for the page's own list); the lab renders the start
# and end frame of every move in portrait 412x915 and landscape 915x412, measures each, and writes res-<n>.json + sheet-<n>.jpg.
# python tmp/pass5-lab/lab.py [url]   (stop it by writing a file named STOP here)
import json, os, sys, time, glob
from playwright.sync_api import sync_playwright
from PIL import Image, ImageStat, ImageDraw

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8743/index.html'
OUT = os.path.dirname(os.path.abspath(__file__))
SONG = 'C:/Users/Lloyd Gibbs/AppData/Local/Temp/claude/s/706525054541/scratchpad/mus/wo/wo.mp3'
DROP = 141.0
END_T = 9.5
T0 = time.time()


def log(*a):
    print(f'[{time.time() - T0:7.1f}s]', *a, flush=True)


def regions(p):
    im = Image.open(p).convert('L')
    w, h = im.size
    f = lambda a, b: round(ImageStat.Stat(im.crop((0, int(h * a), w, int(h * b)))).mean[0], 1)
    return {'mean': round(ImageStat.Stat(im).mean[0], 1), 'top': f(0, .34), 'mid': f(.33, .67), 'bot': f(.66, 1)}


def run(page, n, src):
    page.evaluate('window.__wanderHold(true)')
    res = {'n': n, 'asp': {}}
    tiles = []
    for tag, vw, vh in (('p', 412, 915), ('l', 915, 412)):
        page.set_viewport_size({'width': vw, 'height': vh})
        page.wait_for_timeout(1200)
        page.evaluate('scrollTo(0,0)')
        page.wait_for_timeout(300)
        log(tag, 'layout', page.evaluate('({ih:innerHeight,iw:innerWidth,sy:scrollY,cv:__R.domElement.getBoundingClientRect().toJSON(),asp:__C.aspect})'))
        names = page.evaluate('s=>window.__wanderLab(s)', src)
        rows = []
        for i, k in enumerate(names):
            for which, t in (('a', 0.0), ('b', END_T)):
                if (i * 2 + (which == 'b')) % 6 == 0:
                    page.evaluate(f'window.__mu.el.currentTime={DROP}')
                    page.wait_for_timeout(900)
                page.evaluate(f'window.__wanderSeek({i},{t})')
                page.wait_for_timeout(500)
                fn = os.path.join(OUT, f'f-{n}-{tag}{i}{which}.png')
                page.screenshot(path=fn)
                sh = page.evaluate('window.__wanderShare(20)')
                lm = page.evaluate('window.__mu.lm||0')
                r = {'i': i, 'k': k, 'w': which, 'share': sh, 'px': regions(fn), 'lm': round(lm, 3), 'fov': page.evaluate('__C.fov')}
                rows.append(r)
                tiles.append((tag, fn, f'{tag}{i}{which} {k[:22]}', f"c{sh['ceil']:.2f} car{sh['car']:.2f} up{sh['carUp']:.2f} f{sh['floor']:.2f} w{sh['wall']:.2f}",
                              f"px {r['px']['mean']} t{r['px']['top']} m{r['px']['mid']} b{r['px']['bot']} lm{lm:.2f}"))
                log(tag, i, which, k[:30], sh, r['px'])
        res['asp'][tag] = rows
    json.dump(res, open(os.path.join(OUT, f'res-{n}.json'), 'w'), indent=1)
    sheet(tiles, os.path.join(OUT, f'sheet-{n}.jpg'))


def sheet(tiles, path):
    P = [t for t in tiles if t[0] == 'p']
    L = [t for t in tiles if t[0] == 'l']
    pw, ph = 150, 333
    lw, lh = 300, 135
    lab = 36
    cols_p = 8
    H = 2 * (ph + lab) + 4 * (lh + lab) + 10
    W = max(cols_p * pw, 4 * lw)
    im = Image.new('RGB', (W, H), (25, 25, 25))
    d = ImageDraw.Draw(im)
    y = 0
    for j, t in enumerate(P):
        x = (j % cols_p) * pw
        yy = (j // cols_p) * (ph + lab)
        im.paste(Image.open(t[1]).convert('RGB').resize((pw, ph)), (x, yy + lab))
        for q, s in enumerate(t[2:]):
            d.text((x + 2, yy + 1 + q * 11), s[:30], fill=(255, 220, 90) if q == 0 else (220, 220, 220))
    y0 = 2 * (ph + lab) + 10
    for j, t in enumerate(L):
        x = (j % 4) * lw
        yy = y0 + (j // 4) * (lh + lab)
        im.paste(Image.open(t[1]).convert('RGB').resize((lw, lh)), (x, yy + lab))
        for q, s in enumerate(t[2:]):
            d.text((x + 2, yy + 1 + q * 11), s[:50], fill=(255, 220, 90) if q == 0 else (220, 220, 220))
    im.save(path, quality=85)


with sync_playwright() as pw:
    b = pw.chromium.launch(headless=True, args=['--autoplay-policy=no-user-gesture-required', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=1, is_mobile=True, has_touch=True)
    page = ctx.new_page()
    page.set_default_timeout(300000)
    page.on('pageerror', lambda e: log('PAGEERROR', e))
    page.on('console', lambda m: m.type == 'error' and log('CONSOLE', m.text))
    page.goto(URL, wait_until='load', timeout=300000)
    page.wait_for_function('!!(window.__enter&&window.__wander&&window.__musFile&&window.__wanderSeek)', timeout=300000)
    page.wait_for_timeout(4000)
    page.evaluate("window.__enter('garage')")
    page.wait_for_selector('#selOk', state='visible', timeout=300000)
    page.wait_for_timeout(3000)
    page.click('#selOk')
    page.wait_for_timeout(9000)
    page.set_input_files('#musFile', SONG)
    page.wait_for_function("window.__mu&&window.__mu.on&&window.__mu.el&&window.__mu.el.currentTime>0.2", timeout=600000)
    page.wait_for_timeout(1500)
    log('ready', page.evaluate('window.__wander()'), page.evaluate('window.__wanderGeo()'))
    open(os.path.join(OUT, 'READY'), 'w').write(json.dumps(page.evaluate('window.__wanderGeo()')))
    done = set()
    while not os.path.exists(os.path.join(OUT, 'STOP')):
        reqs = sorted(glob.glob(os.path.join(OUT, 'req-*.js')))
        todo = [r for r in reqs if r not in done and not os.path.exists(r.replace('req-', 'res-')[:-3] + '.json')]
        if not todo:
            # keep the song alive at the drop
            if page.evaluate('window.__mu.el.paused||window.__mu.el.currentTime>' + str(DROP + 40)):
                page.evaluate(f'window.__mu.el.currentTime={DROP}')
            time.sleep(2)
            continue
        r = todo[0]
        done.add(r)
        n = os.path.basename(r)[4:-3]
        src = open(r).read().strip()
        log('request', n)
        if src.startswith('eval:'):
            try:
                v = page.evaluate(src[5:])
            except Exception as e:
                v = 'ERR ' + str(e)
            open(os.path.join(OUT, f'res-{n}.json'), 'w').write(json.dumps(v, indent=1))
            log('eval', n, str(v)[:300])
            continue
        try:
            run(page, n, None if src == 'null' else src)
            log('done', n)
        except Exception as e:
            log('FAILED', n, e)
            open(os.path.join(OUT, f'res-{n}.json'), 'w').write(json.dumps({'error': str(e)}))
    ctx.close()
    b.close()
log('stopped')

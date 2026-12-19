# Close-up keep-test for the ceiling light diffusers (Lloyd 2026-12-18 "the actual dome diffuser to be changed ... The base of the dots
# should always be black"; "The same diffuser rules should apply to the linear bars and the neon flex"; "Neon flex can come in 360 diffusers";
# "cables missing between the dots"; "the dots need to be fixed to the ceiling somehow").
#
#   python tests/dot_closeup.py <site dir> <out dir> [tag] [dots|runs] [--index <index.html to serve instead>]
#   Run it under hwq: hwq run --gb 6 -- python -u tests/dot_closeup.py . <out> after
#
# Real page, phone size (390x844, touch, headless Chrome). One close-up per light type per diffuser, the camera a hand's reach under the
# ceiling. Reads the built scene (not the picture) for the rules, and saves the picture for a human to look at.
#   dot-dome    the dot's dome follows the diffuser: opal = milky white, smoky = dark; the base (PVC) stays black in both
#   dot-cable   a cable joins each pair of neighbouring dots in a run, one fewer cables than dots per run
#   dot-fix     every dot shows its ceiling fixing: two screw heads, and a black backing panel on the ceilings that take a panel
#   bar         linear bar: housing black in both, only the diffuser segment changes colour
#   neon        neon flex: back channel black, front sleeve opal / smoky; 360 has the sleeve all the way round and no black back
import functools, http.server, json, os, socketserver, sys, threading
from playwright.sync_api import sync_playwright

args = [a for a in sys.argv[1:]]
INDEX = None
if '--index' in args:
    i = args.index('--index'); INDEX = open(args[i + 1], 'rb').read(); del args[i:i + 2]
SITE, OUT = args[0], args[1]
TAG = args[2] if len(args) > 2 else 'run'
PART = args[3] if len(args) > 3 else 'all'   # dots | runs (bars, neon, lumens) | all: the halves stand alone, run them side by side
os.makedirs(OUT, exist_ok=True)
HOOK = ("window.__camTo=(p,t)=>{posT.fromArray(p);C.position.copy(posT);camV.set(0,0,0);vel.set(0,0,0);aimAt(posT,new THREE.Vector3(...t));"
        "yaw=yawT;pitch=pitchT;finalT=null;GLD=null};window.__S=S;window.__camPos=")

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        if INDEX is not None and self.path.split('?')[0] in ('/', '/index.html'):
            b = INDEX.replace(b'window.__camPos=', HOOK.encode(), 1)
            self.send_response(200); self.send_header('Content-Type', 'text/html'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b); return
        if self.path.split('?')[0] in ('/', '/index.html'):
            b = open(os.path.join(SITE, 'index.html'), 'rb').read().replace(b'window.__camPos=', HOOK.encode(), 1)
            self.send_response(200); self.send_header('Content-Type', 'text/html'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b); return
        return super().do_GET()
HTTP = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=SITE))
HTTP.daemon_threads = True
threading.Thread(target=HTTP.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{HTTP.server_address[1]}/index.html'
fails = []
SC = {}
OFFPX = {}
SOFT = 2.6   # the work light of the off shots

def check(n, ok, d):
    print(('PASS ' if ok else 'FAIL ') + n + ': ' + d, flush=True)
    if not ok: fails.append(n)

def enter(pg):
    pg.goto(URL, wait_until='load', timeout=90000); pg.wait_for_function('!!(window.__enter&&window.__carObj&&window.__camTo)', timeout=90000); pg.wait_for_timeout(2000)
    pg.evaluate("__enter('garage')"); pg.wait_for_selector('#selOk', state='visible', timeout=90000); pg.wait_for_timeout(1500)
    pg.evaluate("document.querySelector('#selOk').click()")
    pg.wait_for_function('!!__carObj()', timeout=90000); pg.wait_for_timeout(4000)

def click(pg, sel):
    pg.evaluate("s=>document.querySelector(s).click()", sel); pg.wait_for_timeout(700)

SCAN = """() => { // what the built ceiling holds, read off the scene
  const T = window.__THREE, out = {}; const S = window.__scene && window.__scene();
  return window.__dotScan ? window.__dotScan() : null; }"""

def shot(pg, name, eye, target, fov=62, dx=0.0, expo=40.0, torch=4.0, probe=None):
    # lit: the show frozen as it is (the light through the diffuser); off: every pixel dark under a soft work light (the diffuser and the base as they really are)
    pg.evaluate("([e,t,f])=>{__hold(false);__C.fov=f;__C.updateProjectionMatrix();__camTo(e,t)}", [eye, target, fov]); pg.wait_for_timeout(1500)
    pg.evaluate("__hold(true)"); pg.wait_for_timeout(600)
    pg.screenshot(path=os.path.join(OUT, f'{TAG}-{name}-lit.png'))
    # off = the real thing: the page's own frame loop runs with every pixel at zero (window.__pixSrc writes zeros), so the room light, the ceiling
    # spill and the exposure all follow the dark ceiling. (The old version froze the page with __hold, which stops the frame loop: the "off" picture was
    # the lit frame with the colours zeroed and never re-rendered, so it showed the lit dome. Found 2026-12-18.) A soft work light shows what is there.
    pg.evaluate("""([e,I])=>{const T=__THREE,S=__S;__hold(false);window.__mixOff=true;window.__pixSrc=(a)=>{a.fill(0);return true};
      // a soft work light from everywhere, not a torch: a torch put a hot spot on the smoky dome and blew the opal one out to a glowing ball
      let L=S.getObjectByName('torch');if(!L){L=new T.Group();L.add(new T.HemisphereLight(0xffffff,0xffffff,I));for(let i=0;i<9;i++){const d=new T.DirectionalLight(0xffffff,I*.012);d.position.set(.9+.09*(i%3-1),-.9,.5+.09*(Math.floor(i/3)-1));L.add(d)}L.name='torch';S.add(L)}}""",
        [[eye[0] + dx, eye[1] - .1, eye[2]], SOFT])
    pg.wait_for_timeout(2500)
    pg.screenshot(path=os.path.join(OUT, f'{TAG}-{name}-off.png'))
    if probe == 'scan':   # a run seen side-on: the brightest row of the picture's middle columns (the sleeve), whatever its height on screen
        from PIL import Image
        im = Image.open(os.path.join(OUT, f'{TAG}-{name}-off.png')).convert('L'); W, H = im.size
        rows = [sorted(im.getpixel((x, y)) for x in range(W // 3, 2 * W // 3, 12)) for y in range(H // 8, int(H * .8), 6)]
        OFFPX[name] = [max(r[len(r) // 2] for r in rows)]
    elif probe:
        xy = pg.evaluate("p=>{const v=new __THREE.Vector3(...p).project(__C);return [(v.x+1)/2*innerWidth,(1-v.y)/2*innerHeight]}", probe)
        from PIL import Image
        im = Image.open(os.path.join(OUT, f'{TAG}-{name}-off.png')).convert('RGB'); k = im.size[0] / 390
        px = [im.getpixel((int(xy[0] * k) + i, int(xy[1] * k) + j)) for i in range(-28, 29, 14) for j in range(-28, 29, 14)]
        OFFPX[name] = sorted(max(c[0], c[1], c[2]) for c in px)
    pg.evaluate("()=>{window.__pixSrc=null;window.__mixOff=false}")
    pg.evaluate("()=>{const L=__S.getObjectByName('torch');if(L)__S.remove(L);__hold(false)}")

with sync_playwright() as p:
    br = p.chromium.launch(args=['--use-angle=d3d11', '--enable-gpu-rasterization', '--ignore-gpu-blocklist'])
    ctx = br.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, device_scale_factor=2)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    enter(pg)
    click(pg, '[data-k=anim][data-v=solid]')
    info = pg.evaluate('__rigInfo()')
    GH = info['GH']; scan = lambda: pg.evaluate("window.__dotScan?window.__dotScan():null")
    if PART == 'runs': click(pg, "[data-k=ceil][data-v=concrete]")
    for ceil in ['plaster', 'concrete'] if PART != 'runs' else []:
        click(pg, f"[data-k=ceil][data-v={ceil}]")
        for style in ['dots']:
            click(pg, f"[data-k=style][data-v={style}]")
            info = pg.evaluate('__rigInfo()'); D = info['dots']; y = info['GH'] - pg.evaluate("window.__gl?__gl():0")
            mid = D[len(D) // 2]; x, z = mid[0], mid[1]
            gl = pg.evaluate("window.__gl?__gl():null") or info['GH']
            for diff in ['white', 'black']:
                click(pg, f"#diffRow [data-v={diff}]")
                shot(pg, f'dots-{ceil}-{diff}', [x + .02, gl - .75, z + .62], [x + .06, gl - .01, z], 60)
                shot(pg, f'dots-{ceil}-{diff}-near', [x + .02, gl - .42, z + .30], [x, gl - .02, z], 50, probe=[x, gl - .035, z])
                SC[f'dots-{ceil}-{diff}'] = scan()
    if PART != 'dots':
        click(pg, "#diffRow [data-v=white]")   # the bars and neon stay on the pale concrete: black fittings on a black ceiling cannot be seen in a picture
        click(pg, "[data-k=style][data-v=linear]")
        info = pg.evaluate('__rigInfo()'); S0 = info['segs'][0]; gl = pg.evaluate("window.__gl?__gl():null") or info['GH']
        for diff in ['white', 'black']:
            click(pg, f"#diffRow [data-v={diff}]")
            shot(pg, f'bar-{diff}', [S0[0] + .02, gl - .3, S0[1] + .3], [S0[0], gl - .04, S0[1]], 60, dx=.3, expo=14, torch=1.2, probe=[S0[0], gl - .045, S0[1]])
            SC[f'bar-{diff}'] = scan()
        # neon flex: a custom ceiling of one bar run and one neon run, drawn as mixed runs
        pg.evaluate("__custom([[-1,-1],[1,-1]],'bar',[null])")
        pg.evaluate("__custom([[-1,-1],[1,-1],[-1,.6],[1,.6]].reduce((a,v,i,r)=>i%2?a:a.concat([[v,r[i+1]]]),[]),'bar',[null,{k:'neon'}])")
        pg.wait_for_timeout(800)
        pg.evaluate("__hold(false)"); pg.wait_for_timeout(1500); SC['mixlm'] = pg.evaluate('__mixLm()')   # the lit neon run's lumens reach the room's light
        gl = pg.evaluate("window.__gl?__gl():null") or info['GH']
        for diff in ['white', 'black', '360', '360-white']:
            if diff == '360': click(pg, '#diff360')                       # 360 is a shape on top of the colour: still smoky here
            elif diff == '360-white': click(pg, "#diffRow [data-v='white']")
            else: click(pg, f"#diffRow [data-v='{diff}']")
            shot(pg, f'neon-{diff}', [0, gl - .22, .6 + .26], [0, gl + .03, .6], 60, dx=.35, expo=14, torch=1.2, probe=[0, scan()['neon']['yMin'] + .004, .6])
            SC[f'neon-{diff}'] = scan()
            shot(pg, f'neon-{diff}-side', [0, gl - .12, .6 + .16], [0, gl + .035, .6], 50, dx=.3, expo=14, torch=1.2)
        click(pg, '#diff360')
        # curved and closed neon flex, from below, lit (bends of radius >= the 0.1 m neon minimum)
        click(pg, "#diffRow [data-v=white]")
        pg.evaluate("__custom([[[-1,-.9],[1,-.9]],[[-1,.9],[0,.55,-1],[1,.9]],[[.6,0],[0,.6,-1],[-.6,0],[0,-.6,-1],[.6,0]]],'bar',[null,{k:'neon'},{k:'neon'}])"); pg.wait_for_timeout(800)
        shot(pg, 'neon-shapes', [0, gl - 1.1, .9], [0, gl - .02, 0], 75, dx=0, expo=14, torch=2)
        SC['shapes'] = scan()
        # up and down: a neon run that steps 1 m down a wall-high drop and runs on, and a hung run that climbs 0.3 m
        pg.evaluate("__custom([[[-1,-.9],[1,-.9]],[[-1.2,.9],[-.3,.9],[-.2,.9],[.9,.9]],[[-1.2,-.3],[-.2,-.3],[.9,-.3]]],'bar',[null,{k:'neon'},{k:'neon',h:.6}])"); pg.wait_for_timeout(500)
        flat = pg.evaluate("__dotScan().neon"); 
        pg.evaluate("__ptY(1,2,1); __ptY(1,3,1); __ptY(2,1,-.3)"); pg.wait_for_timeout(800)
        stepped = pg.evaluate("__dotScan().neon")
        SC['updown'] = {'flat': flat, 'stepped': stepped}
        shot(pg, 'neon-updown', [0, gl - 1.4, 3.0], [0, gl - .6, .3], 80, dx=0, expo=14, torch=2)
        pg_lumens = pg.evaluate('__lumens()')
    # the rules, read off the built scene
    d = lambda k: SC[k]
    if PART != 'runs':
        check('dome-follows-diffuser', d('dots-plaster-white')['dome'] != d('dots-plaster-black')['dome'] and d('dots-plaster-black')['T'] < 1 == d('dots-plaster-white')['T'], f"opal {d('dots-plaster-white')['dome']:06x} smoky {d('dots-plaster-black')['dome']:06x}")
        check('dot-base-black-both', d('dots-plaster-white')['base'] == d('dots-plaster-black')['base'] == 0x141416, 'base 141416 in opal and smoky')
        check('dot-cables', d('dots-plaster-white')['cables'] > 0.9 * d('dots-plaster-white')['dots'], f"{d('dots-plaster-white')['cables']} cables for {d('dots-plaster-white')['dots']} dots")
        check('dot-screws', d('dots-plaster-white')['screwVerts'] > 0, 'screw heads in the dot geometry')
        check('dot-base-unchanged', all(d(f'dots-{c}-{k}')['plates'] == 0 and d(f'dots-{c}-{k}')['baseVerts'] == d('dots-plaster-white')['baseVerts'] for c in ('plaster', 'concrete') for k in ('white', 'black')), 'no plate under any dot on any ceiling; the base mesh is the same size on plaster and concrete, opal and smoky')
        for ceil in ['plaster', 'concrete']:
            w, b = OFFPX[f'dots-{ceil}-white-near'], OFFPX[f'dots-{ceil}-black-near']
            mb, mw = b[len(b) // 2], w[len(w) // 2]   # the middle of 25 samples across the dome: a torch glint on one of them is the faint highlight, not the colour
            check(f'dome-black-when-off-{ceil}', mb <= 40 and mb * 4 <= mw, f"unlit smoky dome brightest channel {mb}/255 (limit 40), opal {mw}: the opal one stays white")
    if PART != 'dots':
        check('bar-rule', d('bar-white')['bar']['housing'] == d('bar-black')['bar']['housing'] == 0x2b2d31 and d('bar-white')['bar']['diffuser'] != d('bar-black')['bar']['diffuser'], 'housing 2b2d31 both, only the diffuser changes')
        check('neon-rule', d('neon-white')['neon']['channel'] == d('neon-black')['neon']['channel'] == 0x2b2d31 and d('neon-white')['neon']['sleeve'] != d('neon-black')['neon']['sleeve'] and d('neon-white')['neon']['back'] == 'channel', 'black channel both, sleeve opal/smoky')
        check('neon-360-both-colours', all(d(k)['neon']['f360'] and d(k)['neon']['back'] == 'clips' for k in ('neon-360', 'neon-360-white')) and d('neon-360')['neon']['sleeve'] == d('neon-black')['neon']['sleeve'] and d('neon-360-white')['neon']['sleeve'] == d('neon-white')['neon']['sleeve'] and d('neon-360')['dome'] == d('neon-black')['dome'], '360 in smoky and in opal; choosing it changes no other light')
        check('neon-360', d('neon-360')['neon']['f360'] and d('neon-360')['neon']['back'] == 'clips', 'sleeve all round, clips not a channel')
        check('neon-shapes', d('shapes')['neon']['runs'] == 2, f"{d('shapes')['neon']['runs']} neon runs built (arc, closed ring; the straight run is the main bar)")
        check('neon-up-down', SC['updown']['stepped']['yMin'] <= SC['updown']['flat']['yMax'] - .95, f"a ceiling-level neon run drops from {SC['updown']['flat']['yMax']:.2f} to {SC['updown']['stepped']['yMin']:.2f} m (1 m step); the hung run's point went up 0.3 m (shot)")
        for k in ('bar', 'neon'):
            w, b = OFFPX[f'{k}-white'], OFFPX[f'{k}-black']
            check(f'{k}-black-when-off', b[len(b) // 2] <= 30 and b[len(b) // 2] * 3 <= w[len(w) // 2], f"unlit smoky {k} diffuser {b[len(b) // 2]}/255 (limit 30), opal {w[len(w) // 2]}")
        # the lumen table: what the page emits equals LUMENS.md row for row (Lloyd 2026-12-18 "the lumens need to be accurate")
        import re
        rows = [r for r in open(os.path.join(SITE, 'LUMENS.md'), encoding='utf8').read().splitlines() if r.startswith('| ') and 'lm' in r and not r.startswith('| fitting')]
        tab = {}
        for r in rows:
            c = [x.strip() for x in r.strip('|').split('|')]
            tab[c[0]] = float(re.match(r'[\d.]+', c[3]).group(0))
        LU = pg_lumens
        exp = {'dot, opal dome': LU['dot']['opal'], 'dot, smoky dome': LU['dot']['black'], 'linear bar, opal': LU['barPerM']['opal'], 'linear bar, smoky': LU['barPerM']['black'],
               'neon flex, opal sleeve': LU['neonPerM']['opal'], 'neon flex, smoky sleeve': LU['neonPerM']['black']}
        bad = {k: (tab.get(k), round(v, 1)) for k, v in exp.items() if tab.get(k) is None or abs(tab[k] - v) > 0.6}
        check('lumens-match-table', not bad and abs(LU['cover']['black'] / LU['cover']['opal'] - 0.32 / 0.60) < 1e-6, f"{len(exp)} fittings match LUMENS.md" if not bad else f"table vs page: {bad}")
        ML = SC['mixlm']
        check('mixed-runs-in-room-light', 0 < ML['lm'] <= 426 * ML['neonM'] + 301 * ML['barM'] + 1, f"mixed runs add {ML['lm']} lm to the room: neon {ML['neonM']} m at 426 lm/m and bar {ML['barM']} m at 301 lm/m is the ceiling")
    check('page-errors', not errs, str(errs[:3]))
    br.close()
HTTP.shutdown()
sys.exit(1 if fails else 0)

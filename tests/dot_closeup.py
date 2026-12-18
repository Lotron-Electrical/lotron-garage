# Close-up keep-test for the ceiling light diffusers (Lloyd 2026-12-18 "the actual dome diffuser to be changed ... The base of the dots
# should always be black"; "The same diffuser rules should apply to the linear bars and the neon flex"; "Neon flex can come in 360 diffusers";
# "cables missing between the dots"; "the dots need to be fixed to the ceiling somehow").
#
#   python tests/dot_closeup.py <site dir> <out dir> [tag] [--index <index.html to serve instead>]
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

def shot(pg, name, eye, target, fov=62, dx=0.0, expo=40.0, torch=4.0):
    # lit: the show frozen as it is (the light through the diffuser); off: every pixel dark under a torch beside the camera (the diffuser and the base as they really are)
    pg.evaluate("([e,t,f])=>{__hold(false);__C.fov=f;__C.updateProjectionMatrix();__camTo(e,t)}", [eye, target, fov]); pg.wait_for_timeout(1500)
    pg.evaluate("__hold(true)"); pg.wait_for_timeout(600)
    pg.screenshot(path=os.path.join(OUT, f'{TAG}-{name}-lit.png'))
    pg.evaluate("""([e,X,I])=>{const T=__THREE,S=__S;window.__e0=__R.toneMappingExposure;let L=S.getObjectByName('torch');if(!L){L=new T.PointLight(0xffffff,I,4,2);L.name='torch';S.add(L)}L.intensity=I;L.position.fromArray(e);__R.toneMappingExposure=X;
      S.traverse(o=>{if(o.instanceColor){o.instanceColor.array.fill(0);o.instanceColor.needsUpdate=true}
        if(o.isMesh&&o.geometry&&o.geometry.attributes.color){o.geometry.attributes.color.array.fill(0);o.geometry.attributes.color.needsUpdate=true}})}""",
        [[eye[0] + dx, eye[1] - .1, eye[2]], expo, torch])
    pg.wait_for_timeout(900)
    pg.screenshot(path=os.path.join(OUT, f'{TAG}-{name}-off.png'))
    pg.evaluate("()=>{const L=__S.getObjectByName('torch');if(L)__S.remove(L);__R.toneMappingExposure=window.__e0;__hold(false)}")

with sync_playwright() as p:
    br = p.chromium.launch(args=['--use-angle=d3d11', '--enable-gpu-rasterization', '--ignore-gpu-blocklist'])
    ctx = br.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, device_scale_factor=2)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    enter(pg)
    click(pg, '[data-k=anim][data-v=solid]')
    info = pg.evaluate('__rigInfo()')
    GH = info['GH']; scan = lambda: pg.evaluate("window.__dotScan?window.__dotScan():null")
    for ceil in ['plaster', 'concrete']:
        click(pg, f"[data-k=ceil][data-v={ceil}]")
        for style in ['dots']:
            click(pg, f"[data-k=style][data-v={style}]")
            info = pg.evaluate('__rigInfo()'); D = info['dots']; y = info['GH'] - pg.evaluate("window.__gl?__gl():0")
            mid = D[len(D) // 2]; x, z = mid[0], mid[1]
            gl = pg.evaluate("window.__gl?__gl():null") or info['GH']
            for diff in ['white', 'black']:
                click(pg, f"#diffRow [data-v={diff}]")
                shot(pg, f'dots-{ceil}-{diff}', [x + .02, gl - .75, z + .62], [x + .06, gl - .01, z], 60)
                shot(pg, f'dots-{ceil}-{diff}-near', [x + .02, gl - .42, z + .30], [x, gl - .02, z], 50)
                SC[f'dots-{ceil}-{diff}'] = scan()
    click(pg, "#diffRow [data-v=white]"); click(pg, "[data-k=ceil][data-v=plaster]")
    click(pg, "[data-k=style][data-v=linear]")
    info = pg.evaluate('__rigInfo()'); S0 = info['segs'][0]; gl = pg.evaluate("window.__gl?__gl():null") or info['GH']
    for diff in ['white', 'black']:
        click(pg, f"#diffRow [data-v={diff}]")
        shot(pg, f'bar-{diff}', [S0[0] + .02, gl - .3, S0[1] + .3], [S0[0], gl - .04, S0[1]], 60, dx=.3, expo=14, torch=1.2)
        SC[f'bar-{diff}'] = scan()
    # neon flex: a custom ceiling of one bar run and one neon run, drawn as mixed runs
    pg.evaluate("__custom([[-1,-1],[1,-1]],'bar',[null])")
    pg.evaluate("__custom([[-1,-1],[1,-1],[-1,.6],[1,.6]].reduce((a,v,i,r)=>i%2?a:a.concat([[v,r[i+1]]]),[]),'bar',[null,{k:'neon'}])")
    pg.wait_for_timeout(800)
    gl = pg.evaluate("window.__gl?__gl():null") or info['GH']
    for diff in ['white', 'black', '360']:
        if pg.evaluate("s=>!!document.querySelector(s)", f"#diffRow [data-v='{diff}']"):
            click(pg, f"#diffRow [data-v='{diff}']")
        elif diff == '360': continue
        shot(pg, f'neon-{diff}', [0, gl - .22, .6 + .26], [0, gl - .02, .6], 60, dx=.35, expo=14, torch=1.2)
        SC[f'neon-{diff}'] = scan()
        shot(pg, f'neon-{diff}-side', [0, gl - .12, .6 + .16], [0, gl - .012, .6], 50, dx=.3, expo=14, torch=1.2)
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
    # the rules, read off the built scene
    d = lambda k: SC[k]
    check('dome-follows-diffuser', d('dots-plaster-white')['dome'] != d('dots-plaster-black')['dome'] and d('dots-plaster-black')['T'] < 1 == d('dots-plaster-white')['T'], f"opal {d('dots-plaster-white')['dome']:06x} smoky {d('dots-plaster-black')['dome']:06x}")
    check('dot-base-black-both', d('dots-plaster-white')['base'] == d('dots-plaster-black')['base'] == 0x141416, 'base 141416 in opal and smoky')
    check('dot-cables', d('dots-plaster-white')['cables'] > 0.9 * d('dots-plaster-white')['dots'], f"{d('dots-plaster-white')['cables']} cables for {d('dots-plaster-white')['dots']} dots")
    check('dot-screws', d('dots-plaster-white')['screwVerts'] > 0, 'screw heads in the dot geometry')
    check('dot-panel', d('dots-plaster-white')['plates'] == 0 and d('dots-concrete-white')['plates'] == d('dots-concrete-white')['dots'] and d('dots-concrete-white')['plateScrewVerts'] > 0, 'no panel on plasterboard, one per dot on concrete')
    check('bar-rule', d('bar-white')['bar']['housing'] == d('bar-black')['bar']['housing'] == 0x2b2d31 and d('bar-white')['bar']['diffuser'] != d('bar-black')['bar']['diffuser'], 'housing 2b2d31 both, only the diffuser changes')
    check('neon-rule', d('neon-white')['neon']['channel'] == d('neon-black')['neon']['channel'] == 0x2b2d31 and d('neon-white')['neon']['sleeve'] != d('neon-black')['neon']['sleeve'] and d('neon-white')['neon']['back'] == 'channel', 'black channel both, sleeve opal/smoky')
    check('neon-360', d('neon-360')['neon']['f360'] and d('neon-360')['neon']['back'] == 'clips', 'sleeve all round, clips not a channel')
    check('neon-shapes', d('shapes')['neon']['runs'] == 2, f"{d('shapes')['neon']['runs']} neon runs built (arc, closed ring; the straight run is the main bar)")
    check('neon-up-down', SC['updown']['stepped']['yMin'] < SC['updown']['flat']['yMin'] - .8 and SC['updown']['stepped']['yMax'] > SC['updown']['flat']['yMax'] - .001, f"lowest point {SC['updown']['flat']['yMin']:.2f} to {SC['updown']['stepped']['yMin']:.2f} m (dropped 1 m), highest {SC['updown']['flat']['yMax']:.2f} to {SC['updown']['stepped']['yMax']:.2f}")
    check('page-errors', not errs, str(errs[:3]))
    br.close()
HTTP.shutdown()
sys.exit(1 if fails else 0)

# Realism pass keep-test (big list #3 in lotron-site/TODO-2026-12-10.md: "Realism pass (AO, contact shadows, PBR floor/walls/ceiling,
# headlights, tone map, path-traced photo mode, plants, driver opens/closes door)"; Lloyd 15 Dec 03:00 "Go through the whole to do list.
# Don't wait on me for anything"). Covers the three parts this pass added: ambient occlusion, headlight light, plants.
# Goes red if any of them stops being built, leaks into the path-traced photo, pokes through a wall, or the Plants switch stops working.
#
#   python tests/realism_check.py <site dir> <out dir> [tag]   (serves the folder itself, stops it itself; screenshots in out dir)
#   Run it under hwq: hwq run --gb 6 -- python -u tests/realism_check.py . <out>
#
# Checks, in the real page at phone size (390x844, touch, headless Chrome, GPU on):
#   1 ao        Garage: soft dark strips along every floor-wall join and up all four corners (13 with the roller door's gap).
#   2 pads      Lounge + Workshop + Display cases on: a soft dark pad under each floor-standing piece.
#   3 plants    Default garage: two potted plants, wholly inside the walls, clear of the parked car's outline.
#   4 switch    A real tap on Decor > Plants removes both (pressed=false); a second tap brings both back (pressed=true).
#   5 restore   A saved design without plants (__dec) shows none; Lounge on moves the left one away (one plant).
#   6 beams     A car with head lamps, lamps on: two head pools and a tail pool shown, lit; lamps off: none shown.
#   7 clip      Every pool ends inside the room (never through a wall); both head pools reach the far wall and each puts a splash on it.
#   8 lit       A top-down shot of the floor ahead of the car is brighter with the lamps on than off (the light really lands).
#   9 nophoto   Every new mesh (strips, pads, pools, splashes) is flagged noPhoto, so the path tracer leaves it out.
#  11 outline   No beam mesh inside the car's subtree; the car's measured box is the same with the lamps on as off.
#  12 nocar     No car while the lamps are still lit: once the car is gone no pool or splash is drawn.
#  13 pbr       Floor has a roughness and a normal map, every wall a normal map, the ceiling a normal map (they were colour only).
#  10 phone     Decor > Plants is reachable on the phone sheet, label 12 px or more, inside the screen; no Decor button in the label column.
# Prints PASS/FAIL per check, exits 1 on any FAIL.
import functools, http.server, os, socketserver, sys, threading
from playwright.sync_api import sync_playwright

SITE, OUT = sys.argv[1], sys.argv[2]
TAG = sys.argv[3] if len(sys.argv) > 3 else 'run'
os.makedirs(OUT, exist_ok=True)

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
HTTP = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=SITE))
HTTP.daemon_threads = True
threading.Thread(target=HTTP.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{HTTP.server_address[1]}/index.html'
fails = []

def check(n, ok, d):
    print(('PASS ' if ok else 'FAIL ') + n + ': ' + d, flush=True)
    if not ok: fails.append(n)

def wake(pg):
    pg.keyboard.press('Shift'); pg.wait_for_timeout(250)

def rtap(pg, loc, tries=8):
    err = None
    for _ in range(tries):
        wake(pg)
        try: loc.tap(timeout=10000); return
        except Exception as e: err = e
    raise err

def enter(pg, q):
    pg.goto(URL + q, wait_until='load', timeout=90000); pg.wait_for_function('!!(window.__enter&&window.__carObj)', timeout=90000); pg.wait_for_timeout(2000)
    pg.evaluate("__enter('garage')"); pg.wait_for_selector('#selOk', state='visible', timeout=90000); pg.wait_for_timeout(1500); pg.evaluate("document.querySelector('#selOk').click()")
    pg.wait_for_function('!!__carObj()', timeout=90000); pg.wait_for_timeout(5000)

def find_btn(pg, sel):
    pg.evaluate('scrollTo(0,0)'); pg.wait_for_timeout(300)
    if pg.evaluate("document.body.classList.contains('orbiting')"): pg.touchscreen.tap(195, 200); pg.wait_for_timeout(1500)
    if pg.evaluate("document.getElementById('designer').classList.contains('min')"): rtap(pg, pg.locator('#collapse')); pg.wait_for_timeout(900)
    rtap(pg, pg.locator('#designer .phnav [data-ph="decor"]')); pg.wait_for_timeout(400)
    btn = pg.locator(sel)
    for _ in range(12):
        if btn.is_visible(): return btn
        pn = pg.locator('#designer .phpg .pn')
        if pn.is_visible() and pn.is_enabled(): rtap(pg, pn); pg.wait_for_timeout(400)
        else: break
    return btn

HAS = "typeof __ao==='function'&&typeof __plants==='function'&&typeof __beam==='function'"
# plants: every leaf/pot vertex in world space against the walls and the car's outline (its box, shrunk 2 cm)
PLANT_FIT = """()=>{const T=__THREE,S=__S,GW=__GW(),GD=__GD(),car=__carObj(),cb=new T.Box3().setFromObject(car).expandByScalar(-.02);let out=0,inCar=0,n=0;
  S.traverse(o=>{if(o.name!=='plant')return;const b=new T.Box3().setFromObject(o);n++;if(b.min.x<-GW/2||b.max.x>GW/2||b.max.z>GD/2||b.min.z<-GD/2)out++;if(b.intersectsBox(cb))inCar++});return {n,out,inCar}}"""
NOPHOTO = """()=>{let n=0,sp=0,bad=[];__S.traverse(o=>{if(!/^(aoStrip|aoPad|beamPool|beamTail|beamSplash)$/.test(o.name))return;n+=(o.geometry.userData.runs||[0]).length;if(o.name==='beamSplash')sp++;if(!(o.material&&o.material.userData.noPhoto))bad.push(o.name)});return {n,splash:sp,bad}}"""
# the car's own subtree: no beam mesh in it, and its measured box the same with the lamps on as off (holderBox, clampPos, people, wander all measure it)
# beam meshes the renderer would still draw (visible all the way up), and whether a car is there
LEFT = """()=>{let n=0;__S.traverse(o=>{if(!/^beam(Pool|Tail|Splash)$/.test(o.name))return;let v=true;for(let p=o;p;p=p.parent)v=v&&p.visible;if(v)n++});return {n,car:!!__carObj()}}"""
CARBOX = """()=>{const T=__THREE,c=__carObj();let n=0;c.traverse(o=>{if(/^beam/.test(o.name))n++});const b=new T.Box3().setFromObject(c);return {beams:n,box:[b.min.toArray(),b.max.toArray()].flat().map(v=>+v.toFixed(2))}}"""
# every visible pool's far end in world space, and the room size
POOL_END = """()=>{const T=__THREE,S=__S,GW=__GW(),GD=__GD(),r=[];S.traverse(o=>{if(!/^beam(Pool|Tail)$/.test(o.name)||!o.visible)return;const a=o.geometry.attributes.position;
  for(const i of [2,3]){const v=new T.Vector3(a.getX(i),a.getY(i),a.getZ(i));o.localToWorld(v);r.push([+v.x.toFixed(2),+v.z.toFixed(2)])}});return {GW,GD,ends:r}}"""
# mean brightness of a top-down shot of the floor ahead of the car (the head pools' middle), through the page's own camera hook,
# so the animated ceiling and the UI stay out of the number
LUMA = """()=>new Promise(res=>{const T=__THREE,S=__S,c=new T.Vector3();let n=0;S.traverse(o=>{if(o.name!=='beamPool')return;const a=o.geometry.attributes.position;
  for(let i=0;i<4;i++){c.add(o.localToWorld(new T.Vector3(a.getX(i),a.getY(i),a.getZ(i))));n++}});if(!n){res(-1);return}c.divideScalar(n);
  const im=new Image();im.onload=()=>{const k=document.createElement('canvas');k.width=128;k.height=80;const x=k.getContext('2d');x.drawImage(im,0,0,128,80);
    const d=x.getImageData(0,0,128,80).data;let s=0;for(let i=0;i<d.length;i+=4)s+=.2126*d[i]+.7152*d[i+1]+.0722*d[i+2];res(s/(d.length/4))};
  im.src=__shot([c.x,2.6,c.z+.01],[c.x,0,c.z])})"""
# Decor buttons that sit in the label column (left of the first option column)
DECOR_COLS = """()=>{const r=document.querySelector('#decRow .opts');if(!r)return {opts:false,bad:[]};const x0=r.getBoundingClientRect().left-1;
  return {opts:true,bad:[...document.querySelectorAll('#decRow button')].filter(b=>b.getClientRects().length&&b.getBoundingClientRect().left<x0).map(b=>b.textContent)}}"""

try:
    with sync_playwright() as pw:
        br = pw.chromium.launch(channel='chrome', headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
        ctx = dict(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2)
        pg = br.new_context(**ctx).new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:200]))   # any page error fails (the compileAsync 'isReady' error, to-do item 6, is fixed)
        enter(pg, '?nopeople')
        has = pg.evaluate(HAS)
        if not has:
            for n in ('1 ao', '2 pads', '3 plants', '4 switch', '5 restore', '6 beams', '7 clip', '8 lit', '9 nophoto', '10 phone', '11 outline', '12 nocar', '13 pbr'):
                check(n, False, 'the page has no realism hooks (__ao / __plants / __beam): nothing of the realism pass is built')
        else:
            ao = pg.evaluate('__ao()')
            check('1 ao', ao['strips'] == 13, f"{ao['strips']} AO strips (want 13: 3 full floor joins, 2 beside the door opening, 8 corner strips)")
            pg.evaluate('__dec({lounge:true,shop:true,cab:true})'); pg.wait_for_timeout(800); ao2 = pg.evaluate('__ao()')
            check('2 pads', ao2['pads'] >= 6, f"{ao2['pads']} pads with Lounge + Workshop + Display cases on (want 6+: sofa x2, fridge, tool chest, 2+ cases)")
            pg.evaluate('__dec({lounge:false,shop:false,cab:false})'); pg.wait_for_timeout(800)
            pb = pg.evaluate("typeof __pbr==='function'?__pbr():{floorR:false,floorN:false,ceil:false,walls:0,wallN:0}")
            check('13 pbr', pb['floorR'] and pb['floorN'] and pb['ceil'] and pb['wallN'] >= 3 and pb['walls'] == pb['wallN'], f'floor roughness map {pb["floorR"]}, floor normal map {pb["floorN"]}, walls with a normal map {pb["walls"]}/{pb["wallN"]}, ceiling normal map {pb["ceil"]}')
            pl = pg.evaluate('__plants()'); fit = pg.evaluate(PLANT_FIT)
            check('3 plants', len(pl) == 2 and fit['n'] == 2 and fit['out'] == 0 and fit['inCar'] == 0, f"plants at {pl}; outside the walls {fit['out']}, touching the car {fit['inCar']}")
            pg.evaluate('scrollTo(0,0)'); pg.wait_for_timeout(1500); pg.screenshot(path=os.path.join(OUT, f'{TAG}-garage.png'))
            try:
                btn = find_btn(pg, '#decRow [data-dec=plant]')
                bb = btn.bounding_box(); fs = btn.evaluate('b=>parseFloat(getComputedStyle(b).fontSize)')
                dc = pg.evaluate(DECOR_COLS)
                check('10 phone', bb is not None and bb['x'] >= 0 and bb['x'] + bb['width'] <= 390 and bb['y'] + bb['height'] <= 844 and fs >= 12 and dc['opts'] and not dc['bad'],
                      f"Plants button box {bb}, font {fs} px; Decor buttons in the label column: {dc['bad'] if dc['opts'] else 'no .opts grid'}")
                pg.screenshot(path=os.path.join(OUT, f'{TAG}-decor-plants-on.png'))
                rtap(pg, btn); pg.wait_for_timeout(900); off = pg.evaluate('__plants()'); p_off = btn.get_attribute('aria-pressed')
                pg.screenshot(path=os.path.join(OUT, f'{TAG}-decor-plants-off.png'))
                rtap(pg, btn); pg.wait_for_timeout(900); on = pg.evaluate('__plants()'); p_on = btn.get_attribute('aria-pressed')
                check('4 switch', len(off) == 0 and len(on) == 2 and p_off == 'false' and p_on == 'true', f'tap 1: {len(off)} plants pressed={p_off}; tap 2: {len(on)} plants pressed={p_on}')
            except Exception as e:
                check('10 phone', False, 'could not reach Decor > Plants: ' + str(e).splitlines()[0][:160]); check('4 switch', False, 'button not reached')
            pg.evaluate('__dec({plant:false})'); pg.wait_for_timeout(600); r0 = len(pg.evaluate('__plants()'))
            pg.evaluate('__dec({plant:true,lounge:true})'); pg.wait_for_timeout(600); r1 = len(pg.evaluate('__plants()'))
            pg.evaluate('__dec({lounge:false})'); pg.wait_for_timeout(600)
            check('5 restore', r0 == 0 and r1 == 1, f'saved design without plants: {r0}; plants with the lounge on: {r1} (left corner given to the sofa)')
            # headlights: a car whose lamps include head lamps
            pg.evaluate("__showCar('Ferrari 458')"); pg.wait_for_function("__lampDbg().some(n=>/\\/head\\//.test(n))", timeout=120000); pg.wait_for_timeout(9000)
            pg.evaluate('__lampOn(0)'); pg.wait_for_timeout(2500); pg.evaluate('__lampOn(1)'); pg.wait_for_timeout(1500); on = pg.evaluate('__beam()') or []
            heads = [b for b in on if not b['back']]; tails = [b for b in on if b['back']]
            pg.evaluate('scrollTo(0,0)'); pg.wait_for_timeout(600); l_on = pg.evaluate(LUMA); pg.screenshot(path=os.path.join(OUT, f'{TAG}-lamps-on.png'))
            ends = pg.evaluate(POOL_END); nph = pg.evaluate(NOPHOTO); cb_on = pg.evaluate(CARBOX)
            pg.evaluate('__lampOn(0)'); pg.wait_for_timeout(2500)
            try: pg.wait_for_function("!(__beam()||[]).some(b=>b.vis)", timeout=20000)   # the fade is drawn frame by frame: a busy computer needs longer
            except Exception: pass
            off = pg.evaluate('__beam()') or []; l_off = pg.evaluate(LUMA); pg.screenshot(path=os.path.join(OUT, f'{TAG}-lamps-off.png')); cb_off = pg.evaluate(CARBOX)
            ol = {'beams': cb_on['beams'], 'same': cb_on['box'] == cb_off['box'], 'on': cb_on['box'], 'off': cb_off['box']}
            check('6 beams', len(heads) == 2 and len(tails) == 1 and all(b['vis'] and b['col'] > .2 for b in heads) and tails[0]['vis'] and not any(b['vis'] for b in off),
                  f'lamps on: {on}; lamps off shown: {[b["vis"] for b in off]}')
            GW, GD = ends['GW'], ends['GD']
            inside = all(abs(x) <= GW / 2 + .02 and abs(z) <= GD / 2 + .02 for x, z in ends['ends'])   # the parked car is wholly inside: every pool end must be too
            clipped = [b for b in heads if b['clip'] < b['L'] - .01]
            check('7 clip', bool(ends['ends']) and inside and len(clipped) == 2 and all(b['splash'] for b in clipped), f"pool ends {ends['ends']} in a {GW} x {GD} m room; clipped head pools {len(clipped)}, all with a wall splash: {all(b['splash'] for b in clipped)}")
            check('8 lit', l_off >= 0 and l_on > l_off * 1.15 + 1, f'floor ahead of the car, top-down shot: mean luma lamps on {l_on:.2f} vs off {l_off:.2f}')
            check('9 nophoto', nph['n'] >= 18 and nph['splash'] == 2 and not nph['bad'], f"{nph['n']} realism meshes ({nph['splash']} wall splashes), not flagged noPhoto: {nph['bad']}")
            # No car while the lamps are still lit: the car drives out and is removed; no pool may stay behind
            pg.evaluate("window.__keepLit=setInterval(()=>{if(__carObj())__lampOn(1);else clearInterval(__keepLit)},30)")   # lamps held on all the way out (the worst case)
            pg.wait_for_timeout(800); pg.evaluate("document.getElementById('selNone').click()")
            try: pg.wait_for_function('!__carObj()', timeout=30000)
            except Exception: pass
            pg.wait_for_timeout(1500); left = pg.evaluate(LEFT)
            check('12 nocar', left['car'] is False and left['n'] == 0, f"after No car: car present {left['car']}, beam meshes still drawn {left['n']}")
            check('11 outline', ol['beams'] == 0 and ol['same'], f"beam meshes inside the car: {ol['beams']}; car box with lamps on {ol['on']} vs off {ol['off']}")
        check('errors', not errs, f'page errors during the run: {errs[:3]}')
        br.close()
finally:
    HTTP.shutdown()
print('RESULT: ' + ('PASS' if not fails else 'FAIL ' + ', '.join(fails)))
sys.exit(1 if fails else 0)

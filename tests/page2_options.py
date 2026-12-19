# Keep-test for the options Lloyd asked for on 2026-12-19 between 21:09 and 22:11, at phone size (390x844, touch, headless Chrome):
#   light  "warm white, neutral white, cool white, and black (off)"; "an option to include the walls in the music visualiser"
#   ceil   "When the cars are picked, it should show the option to choose the ceiling and pattern that goes with it. Or stick with what is already there"
#   walls  "a cool feature wall could be a rock wall", "a more rocky one, like boulders", "a tropical fish aquarium ... replace one of the walls"
#   bar    "the linear bar lights need to be like the lights we did for the ngv render"
#   plant  the leaves "should realistically move out of the way when the camera goes through it"
#   hwq run --gb 3 -- python -u tests/page2_options.py <site dir> <out dir> [tag] [light|ceil|walls|bar|plant]
# Each part stands alone, about a minute each: run them side by side. Everything is tapped as a visitor taps it, so it fails on the page as it was.
import functools, http.server, os, socketserver, sys, threading
from playwright.sync_api import sync_playwright
SITE, OUT = sys.argv[1], sys.argv[2]; TAG = sys.argv[3] if len(sys.argv) > 3 else 'run'; PART = sys.argv[4] if len(sys.argv) > 4 else 'all'; os.makedirs(OUT, exist_ok=True)
HOOK = (b"window.__camTo=(p,t)=>{posT.fromArray(p);C.position.copy(posT);camV.set(0,0,0);vel.set(0,0,0);aimAt(posT,new THREE.Vector3(...t));yaw=yawT;pitch=pitchT;finalT=null;GLD=null};"
        b"window.__S=S;window.__muT=()=>MU;window.__px=()=>IM;window.__sv=()=>svDesign();window.__ld=d=>svBuild(d);window.__sg=i=>{selGo(i,1)};window.__cur=()=>curEntry.name;window.__camPos=")
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        if self.path.split('?')[0] in ('/', '/index.html'):
            b = open(os.path.join(SITE, 'index.html'), 'rb').read().replace(b'window.__camPos=', HOOK, 1)
            self.send_response(200); self.send_header('Content-Type', 'text/html'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b); return
        return super().do_GET()
Q.extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.mjs': 'text/javascript'}
HTTP = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=SITE)); HTTP.daemon_threads = True; threading.Thread(target=HTTP.serve_forever, daemon=True).start()
fails = []
def check(n, ok, d):
    print(('PASS ' if ok else 'FAIL ') + n + ': ' + str(d)[:420], flush=True)
    if not ok: fails.append(n)
MEAN = "n=>{let m=null;__S.traverse(o=>{if(n?o.name===n:o===__px())m=o});if(!m||!m.instanceColor)return null;const a=m.instanceColor.array,r=[0,0,0];for(let i=0;i<a.length;i++)r[i%3]+=a[i];return r.map(v=>+(v/(a.length/3)).toFixed(4))}"
with sync_playwright() as p:
    br = p.chromium.launch(args=['--use-angle=d3d11', '--enable-gpu-rasterization', '--ignore-gpu-blocklist'])
    pg = br.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, device_scale_factor=2).new_page(); errs = []; pg.set_default_timeout(60000)
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text[:400]) if m.type == 'error' and ('shader' in m.text.lower() or 'THREE' in m.text) else None)
    pg.goto(f'http://127.0.0.1:{HTTP.server_address[1]}/index.html?nopeople', wait_until='load', timeout=90000); 
    try: pg.wait_for_function('!!(window.__enter&&window.__carObj&&window.__camTo)', timeout=60000)
    except Exception: print('PAGE DID NOT START:', errs[:3], flush=True); br.close(); HTTP.shutdown(); sys.exit(1)
    pg.wait_for_timeout(1500)
    pg.evaluate("__enter('garage')"); pg.wait_for_selector('#selOk', state='visible', timeout=90000); pg.wait_for_timeout(1500); pg.evaluate("document.querySelector('#selOk').click()"); pg.wait_for_function('!!__carObj()', timeout=90000); pg.wait_for_timeout(1000); pg.wait_for_function("!document.querySelector('.hero').classList.contains('car-moving')", timeout=90000); pg.wait_for_timeout(1500)   # the car brings its own ceiling once it has parked
    click = lambda s, w=400: (pg.evaluate("s=>document.querySelector(s)&&document.querySelector(s).click()", s), pg.wait_for_timeout(w)); has = lambda s: pg.evaluate("s=>!!document.querySelector(s)", s)
    shot = lambda n: pg.screenshot(path=os.path.join(OUT, f'{TAG}-{n}.png')); R = pg.evaluate('__rigInfo()'); GW, GD, GH = R['GW'], R['GD'], R['GH']
    def look(n, eye, tgt, fov=66, wait=900):
        pg.evaluate("([e,t,f])=>{__C.fov=f;__C.updateProjectionMatrix();__camTo(e,t)}", [eye, tgt, fov]); pg.wait_for_timeout(wait); pg.evaluate("([e,t])=>__camTo(e,t)", [eye, tgt]); pg.wait_for_timeout(250); pg.evaluate("document.body.classList.add('clean')"); shot(n)
    def light():
        click('[data-k=anim][data-v=solid]'); got = {}; room = {}
        for k in ('ww', 'nw', 'cw', 'off'):
            click(f'[data-k=col][data-v={k}]', 3600); m = pg.evaluate(MEAN, None); got[k] = m; look('light-' + k, [0, 1.6, -GD / 2 + .7], [0, 1.7, 1]); room[k] = pg.evaluate('__lum().rgb')
        rb = lambda m: m[2] / max(m[0], 1e-6)
        check('whites-warm-neutral-cool', got['ww'] != got['cw'] and rb(got['ww']) < rb(got['nw']) < rb(got['cw']) and rb(got['cw']) > 1, got); off_by = {k: max(abs(a / room[k][1] - b / got[k][1]) for a, b in zip(room[k], got[k])) for k in ('ww', 'nw', 'cw')}; check('room-is-lit-in-the-same-white', max(off_by.values()) < .06, off_by); check('black-is-off', max(got['off']) < .001, got['off'])
        click('[data-k=col][data-v=ww]', 1500); check('lights-come-back-on', max(pg.evaluate(MEAN, None)) > .2, pg.evaluate(MEAN, None))
        pg.evaluate("document.body.classList.remove('clean')"); pg.evaluate("()=>{const d=document.getElementById('designer');if(d.classList.contains('min'))document.getElementById('collapse').click()}"); pg.evaluate("__ph('show')"); pg.wait_for_timeout(1500); shot('light-panel')   # opened by its own handle, as a person does: the tab is laid out only once the panel is up
        vis = "s=>{const b=document.querySelector(s);if(!b)return null;const r=b.getBoundingClientRect();return r.width>0&&r.height>=30&&r.left>=0&&r.right<=innerWidth&&b.scrollWidth<=b.clientWidth+1}"
        check('walls-row-greyed-without-wall-lights', pg.evaluate("()=>{const b=[...document.querySelectorAll('#musWRow button')];return b.length===2&&b.every(x=>x.disabled===true)}"), 'in its place, greyed'); PH = "()=>[document.querySelector('#designer').offsetHeight,(document.querySelector('#musWRow')||{}).offsetHeight||0]"; top = pg.evaluate(PH)   # the panel is open on this page since the picture above
        click('#wallRow [data-wall=wrap]', 600); check('walls-row-live-with-wall-lights', pg.evaluate("()=>{const b=[...document.querySelectorAll('#musWRow button')];return b.length===2&&b.every(x=>x.disabled===false)}"), 'row'); now = pg.evaluate(PH); check('panel-does-not-jump', top == now and top[1] > 30, [top, now])
        # a stand-in show: the near half plain red, the far half dark, the same call the real visualiser makes
        pg.evaluate("()=>{__muT().on=true;__muT().kind='test';__muT().show={cue:true,status:()=>'',frame(){},pix(u,v,x,z,c){c.setRGB(v>0?1:0,0,0)}}}"); pg.wait_for_timeout(500); off = pg.evaluate(MEAN, 'wallLights'); click('#musWRow [data-musw="1"]', 500); on = pg.evaluate(MEAN, 'wallLights')
        check('walls-off-keep-their-own-light', bool(off) and off[1] > .05, off); check('walls-join-the-music', bool(on) and on[0] > .1 and on[1] < .02, on)
        sv = pg.evaluate("()=>{const d=__sv();return [d.wallMus,d.state.col]}"); check('saved-with-the-design', sv == [True, 'ww'], sv); pg.evaluate("()=>{__muT().on=false;__muT().show=null}")
    def ceil():
        def pick(i): pg.evaluate("__select()"); pg.wait_for_timeout(1500); pg.evaluate("i=>__sg(i)", i); pg.wait_for_timeout(2500); h = pg.evaluate("document.querySelector('#sel').getBoundingClientRect().height"); click('#selOk', 900); return h
        was = pg.evaluate('__ceil()'); h0 = pick(1); st = pg.evaluate("()=>window.__cst?__cst():null"); check('ceiling-step-asks', bool(st) and st['on'] and st['a'] > 50 and st['b'] > 50, st)
        if not st: return
        h1 = pg.evaluate("document.querySelector('#sel').getBoundingClientRect().height"); check('picker-keeps-its-size', abs(h0 - h1) < 1, [h0, h1]); shot('ceil-step')
        grab = "()=>{const c=document.querySelector('#cstCv'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let a=0,b=0,h=0;for(let i=0;i<d.length;i+=4){const l=d[i]+d[i+1]+d[i+2],x=(i/4)%c.width;if(l>150){x<c.width/2?a++:b++;h=(h*31+i+l)|0}}return [a,b,h]}"
        g1 = pg.evaluate(grab); n1 = pg.evaluate('__cst().n'); pg.wait_for_timeout(2000); g2 = pg.evaluate(grab); s2 = pg.evaluate('__cst()'); check('both-plans-drawn-and-moving', min(g1[:2]) > 100 and g1[2] != g2[2], [g1, g2]); check('at-most-15-a-second', 4 <= s2['n'] - n1 <= 32 and s2['ms'] < 12, [s2['n'] - n1, s2['ms']])
        box = pg.evaluate("()=>[...document.querySelectorAll('[data-cst],#cstBack')].map(b=>{const r=b.getBoundingClientRect(),e=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return [Math.round(r.width),Math.round(r.height),r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&b.contains(e)]})"); check('choices-in-reach', all(b[1] >= 44 and b[2] for b in box), box)
        click('#cstBack', 500); check('back-to-the-cars', pg.evaluate("()=>!__cst().on&&!document.querySelector('#sel').hidden&&getComputedStyle(document.querySelector('#selStrip')).visibility==='visible'"), 'back'); click('#selOk', 600); click('[data-cst=keep]', 600)
        pg.wait_for_function("!document.querySelector('.hero').classList.contains('car-moving')", timeout=90000); pg.wait_for_timeout(1500); now = pg.evaluate('__ceil()'); check('keep-keeps-it', [now[k] for k in ('style', 'anim', 'n')] == [was[k] for k in ('style', 'anim', 'n')], [was, now])
        pick(2); click('[data-cst=car]', 600); pg.wait_for_function("!document.querySelector('.hero').classList.contains('car-moving')", timeout=90000); pg.wait_for_timeout(1500); new = pg.evaluate('__ceil()'); check('car-ceiling-comes-in', (new['style'], new['anim']) != (now['style'], now['anim']), new)
        pg.evaluate("__select()"); pg.wait_for_timeout(1200); click('#selOk', 700); check('same-car-is-not-asked', pg.evaluate("()=>!__cst().on&&document.querySelector('#sel').hidden"), 'closed')
    def walls():
        eye, t = [GW / 2 - .5, 1.65, -GD / 2 + 1.6], [-.5, 1.25, GD / 2]
        for k in ('stack', 'boulder', 'aquarium'):
            click('[data-k=col][data-v=nw]', 100); click('[data-k=anim][data-v=solid]', 100); click(f'#featRow [data-feat={k}]', 300)
            try: pg.wait_for_function("k=>window.__feat&&__feat().feat===k&&__feat().ready", arg=k, timeout=30000)
            except Exception: check('wall-' + k, False, 'never came up'); continue
            pg.wait_for_timeout(1500); look('wall-' + k, eye, t, 74); look('wall-' + k + '-near', [.6, 1.6, GD / 2 - 2.4], [-.3, 1.35, GD / 2], 70)
            q = pg.evaluate("()=>{const r=[];__S.traverse(o=>{if(/^(stone|tank_|fish_|farWall)/.test(o.name))r.push([o.name,o.visible])});return {far:r.find(x=>x[0]==='farWall'),n:r.filter(x=>x[0]!=='farWall').length}}"); check('wall-' + k, q['n'] >= 1 and q['far'][1] is False, q)
            fps = pg.evaluate("()=>new Promise(r=>{let k=0,t=performance.now();const f=()=>{k++;performance.now()-t<2000?requestAnimationFrame(f):r(k/2)};requestAnimationFrame(f)})"); print(f'INFO {k}: {fps:.0f} fps here', flush=True)
        click('#featRow [data-feat=boulder]', 3000); lit = pg.evaluate('__feat().wash'); click('[data-k=col][data-v=off]', 3000); dark = pg.evaluate('__feat().wash'); click('[data-k=col][data-v=nw]', 3000); check('stone-light-goes-out-with-black', (lit or 0) > 1 and dark == 0 and pg.evaluate('__feat().wash') > 1, [lit, dark]); click('#featRow [data-feat=aquarium]', 1500)
        FB = "document.querySelector('#wallRow [data-wall=field]').disabled"; glass = pg.evaluate(FB)
        a = pg.evaluate('__feat().fish'); pg.wait_for_timeout(1500); b = pg.evaluate('__feat().fish'); mv = [sum((x - y) ** 2 for x, y in zip(i, j)) ** .5 for i, j in zip(a or [], b or [])]; check('fish-swim', len(mv) == 54 and min(mv) > .02 and max(mv) < 1.2, [len(mv), min(mv or [0]), max(mv or [0])]); check('fish-stay-in-the-tank', all(abs(f[0]) < GW / 2 and -.9 < f[2] < -.02 and .4 < f[1] < GH for f in b or [[9] * 3]), 'inside')
        click('#featRow [data-feat=none]', 600); check('pixel-wall-off-on-glass-and-back', [glass, pg.evaluate(FB)] == [True, False], [glass, pg.evaluate(FB)]); check('plain-wall-comes-back', pg.evaluate("()=>{let v=0;__S.traverse(o=>{if(o.name==='farWall')v=o.visible});return v}") is True, 'none')
    def bar():
        click('[data-k=style][data-v=linear]', 2500); click('[data-k=anim][data-v=solid]'); click('[data-k=col][data-v=warm]', 1500)
        q = pg.evaluate("()=>{const T=__THREE,g=__px().geometry;g.computeBoundingBox();const b=g.boundingBox,i=__rigInfo(),G=g.attributes.aGlow;return {w:+(b.max.x-b.min.x).toFixed(4),face:+(.05-b.min.y).toFixed(4),from:+(.05-b.max.y).toFixed(4),glow:G?[Math.min(...G.array),Math.max(...G.array)]:null,seg:i.segs[0],n:i.segs.length}}"); check('bar-is-the-ngv-size', q['w'] == .02 and abs(q['face'] - .049) < 1e-4 and abs(q['from'] - .038) < 1e-4 and q['glow'] and q['glow'][1] == 1, q)
        x, z, a, L = q['seg'][:4]; z0 = z - L / 2; gl = GH
        for d in ('white', 'black'): click(f'#diffRow [data-v={d}]', 500); look('bar-' + d, [x + .11, gl - .12, z0 - .13], [x, gl - .028, z0 + .03], 40)
        click('#diffRow [data-v=white]'); look('bar-room', [GW / 2 - .6, 1.5, -GD / 2 + .9], [-.4, 2.2, 1.5], 74)
    def plant():
        click('[data-k=col][data-v=nw]', 100); click('[data-k=anim][data-v=solid]', 2500)
        x, z = pg.evaluate('__plants()')[0]; LF = "()=>{let m=null;__S.traverse(o=>{if(o.name==='leaves'&&!m)m=o});const v=new __THREE.Vector3(),p=m.geometry.attributes.position;let d=9,s=0;for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld);d=Math.min(d,v.distanceTo(__C.position));s+=v.x*3+v.y*5+v.z*7}return [d,s/p.count]}"
        eye = lambda k: [x + .75 - 1.5 * k, 1.2, z - .75 + .9 * k]; look('plant-before', eye(0), [x, 1.1, z], 60); rest = pg.evaluate(LF); near = []
        for i in range(1, 15):
            k = i / 14; pg.evaluate("([e,t])=>__camTo(e,t)", [eye(k), [eye(k)[0] - .8, 1.15, eye(k)[2] + .5]]); pg.wait_for_timeout(90); near.append(round(pg.evaluate(LF)[0], 3))
            if i in (4, 7): shot(f'plant-through{i}')
        check('leaves-clear-the-lens', min(near) > .1, near); pg.evaluate("([e,t])=>__camTo(e,t)", [eye(0), [x, 1.1, z]]); pg.evaluate("e=>__camTo(e,[0,1,0])", [x + 2.2, 1.3, z - 2.2]); pg.wait_for_timeout(3500); back = pg.evaluate(LF); check('leaves-settle-back', abs(back[1] - rest[1]) < 1e-3, [rest, back]); look('plant-after', eye(0), [x, 1.1, z], 60)
    for n, f in (('light', light), ('ceil', ceil), ('walls', walls), ('bar', bar), ('plant', plant)):
        if PART in ('all', n): f()
    check('page-errors', not errs, errs[:3]); br.close()
HTTP.shutdown(); print('RESULT', 'FAIL ' + ', '.join(fails) if fails else 'ALL PASS'); sys.exit(1 if fails else 0)

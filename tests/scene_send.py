# Send scene keep-test (Lloyd 2026-12-20 15:51 "build the scene in the garage simulator and then send you the scene set up"; 15:53 "all of
# the settings including the decor on the walls and everything"). At phone width, with taps only: change every page of the design panel,
# tap View > Send scene, catch the file handed to the phone's share sheet, and check it holds every setting.
# python tests/scene_send.py <site dir> <out dir> [set: a | b | default | extras | decor | house]     run it under hwq
import base64, functools, http.server, json, os, socketserver, sys, threading
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'tools', 'film'))
from playwright.sync_api import sync_playwright, TimeoutError as PWTimeout
SITE, OUT, SET = sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else 'a'; os.makedirs(OUT, exist_ok=True)
SETS = {'default': dict(car=None, paint=None, page={}),
 'a': dict(car='Nissan Skyline GT-R R34', paint=3, page={   # nothing left as the page starts
  'size': ['[data-k="wall"][data-v="timber"]', '[data-k="floor"][data-v="grey"]'],
  'decor': ['[data-feat="slat"]', '[data-dec="mirror"]', '[data-dec="cab"]', '[data-dec="art"]', '[data-dec="sign"]', '[data-dec="lounge"]', '[data-dec="shop"]', '[data-gdoor="roll"]', '[data-glight="off"]'],
  'ceil': ['[data-sp="400"]', '[data-k="diff"][data-v="black"]', '[data-hid="kick"]', '[data-wall="skirt"]'],
  'show': ['[data-k="anim"][data-v="spiral"]', '[data-lc]:nth-of-type(4)', '[data-haze="3"]']}),
 'b': dict(car='Koenigsegg Jesko Attack', paint=1, page={
  'size': ['[data-k="size"][data-v="9.5,7.5,3"]', '[data-k="wall"][data-v="concrete"]', '[data-k="floor"][data-v="tiles"]', '[data-k="ceil"][data-v="grid"]'],
  'decor': ['[data-feat="aquarium"]', '[data-dec="art"]', '[data-dec="logo"]', '[data-dec="people"]', '[data-dec="plant"]', '[data-gdoor="sect"]'],
  'ceil': ['[data-k="style"][data-v="linear"]', '[data-bsp="900"]', '[data-hid="cove"]', '[data-hid="graze"]', '[data-wall="cols"]', '[data-lx="1"]'],
  'show': ['[data-k="anim"][data-v="solid"]', '[data-k="col"][data-v="nw"]', '[data-haze="0"]']})}
# what a design panel tap alone does not reach: sign text typed in small letters, the running-cost inputs, the equipment box dragged along the wall; and two rooms of the house set differently
SETS['extras'] = dict(car=None, paint=None, page={'decor': ['[data-dec="sign"]'], 'size': ['[data-k="wall"][data-v="timber"]']}, js=["const e=document.getElementById('signTxt');e.focus();e.value='lloyd';e.dispatchEvent(new Event('input',{bubbles:true}))",
  "const e=document.querySelector('#run [data-run=hrs]');e.value=5;e.dispatchEvent(new Event('input',{bubbles:true}))"], box=True)
# every piece that stands in the room, under plain bright light (one bay: the turntable needs it)
SETS['decor'] = dict(car=None, paint=None, page={'size': ['[data-k="wall"][data-v="white"]', '[data-k="floor"][data-v="concrete"]'],
  'decor': ['[data-feat="slat"]', '[data-dec="turn"]', '[data-dec="lounge"]', '[data-dec="shop"]', '[data-dec="sign"]'], 'ceil': ['[data-k="style"][data-v="linear"]'], 'show': ['[data-k="anim"][data-v="solid"]', '[data-k="col"][data-v="nw"]', '[data-haze="0"]']})
SETS['house'] = dict(car=None, paint=None, page={'size': ['[data-k="wall"][data-v="timber"]']}, rooms=('kitchen', 'hallway'))
# the page's own Space and Room pickers
GO = "id=>{const s=document.getElementById('spaceSel'),r=document.getElementById('roomSel');if(s.value!=='house'){s.value='house';s.dispatchEvent(new Event('change'))}r.value=String(['garage','hallway','theatre','bathroom','bedroom','kitchen','lounge','outdoor'].indexOf(id));r.dispatchEvent(new Event('change'))}"
fails = []
def check(n, ok, why=''): print(('PASS ' if ok else 'FAIL ') + n, why); ok or fails.append(n)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=SITE)); srv.daemon_threads = True; threading.Thread(target=srv.serve_forever, daemon=True).start()
with sync_playwright() as p:
    b = p.chromium.launch(channel=os.environ.get('SC_CHANNEL', 'chromium'), headless=True, timeout=600000, args=['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--force_high_performance_gpu'])
    try:
        cx = b.new_context(viewport={'width': 412, 'height': 915}, has_touch=True, is_mobile=True, device_scale_factor=float(os.environ.get("SC_DPR", 2))); pg = cx.new_page(); pg.set_default_timeout(240000); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        sent = []; pg.on('request', lambda r: r.method != 'GET' and sent.append(r.url))
        # the phone's share sheet, stood in for: keeps the file the page hands it and whether the tap was still fresh
        pg.add_init_script("""navigator.canShare=o=>!!(o&&o.files&&o.files.length);navigator.share=async o=>{const f=o.files[0],a=new Uint8Array(await f.arrayBuffer());let s='';for(let i=0;i<a.length;i+=32768)s+=String.fromCharCode(...a.subarray(i,i+32768));window.__got={name:f.name,type:f.type,text:o.text||'',fresh:navigator.userActivation.isActive,b64:btoa(s)}}""")
        bad = []; pg.on('requestfailed', lambda r: bad.append(r.url[:120] + ' ' + str(r.failure)))
        pg.goto('http://127.0.0.1:%d/index.html' % srv.server_address[1], wait_until='commit', timeout=240000)
        for go in range(36):   # up to 6 minutes on a busy machine; a browser that came up with no 3D graphics is named at once
            try: pg.wait_for_function('!!(window.__enter && window.__IM && window.__IM())', timeout=10000); break
            except PWTimeout:
                if any('WebGL' in e for e in errs): sys.exit('NO 3D GRAPHICS in this browser: run it again')
        else: sys.exit('the page never started: %s %s' % (bad[-4:], errs[-3:]))
        pg.wait_for_timeout(1500)
        pg.evaluate("window.__enter('garage')"); pg.wait_for_selector('#selOk', state='visible', timeout=360000); pg.wait_for_timeout(500); pg.evaluate("document.querySelector('#selOk').click()")
        pg.wait_for_function('!!window.__carObj() && !window.__arr().on', timeout=360000, polling=500); pg.wait_for_timeout(1500); st = SETS[SET]
        if st['car']: pg.evaluate('n => window.__showCar(n)', st['car']); pg.wait_for_function('n => window.__svDesign().car === n && !window.__arr().on', arg=st['car'], timeout=360000, polling=1000); pg.wait_for_timeout(3000)
        pg.evaluate("()=>{setInterval(()=>document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Shift',bubbles:true})),900)}")   # a busy PC draws slowly: hold the controls awake between taps
        def rtap(loc):   # the phone's controls fade 3 s after the last touch and let taps through: a key press wakes them (as tests/phone_declutter.py)
            for i in range(6):
                pg.keyboard.press('Shift'); pg.wait_for_timeout(200)
                try: loc.tap(timeout=30000); return
                except Exception:
                    if i == 5: raise
        if pg.evaluate("document.getElementById('designer').classList.contains('min')"): rtap(pg.locator('#collapse')); pg.wait_for_timeout(900)
        def tap(sel):   # a real tap where it is on screen; a control on the panel's second page is reached by its pager
            for _ in range(6):   # from the section's first page
                pp = pg.locator('#designer .phpg .pp').first
                if not (pp.is_visible() and pp.is_enabled()): break
                rtap(pp); pg.wait_for_timeout(200)
            for _ in range(6):
                q = pg.locator('#designer ' + sel).first
                if q.is_visible(): rtap(q); pg.wait_for_timeout(350); return True
                n = pg.locator('#designer .phpg .pn').first
                if not n.is_visible() or not n.is_enabled(): return False
                rtap(n); pg.wait_for_timeout(350)
            return False
        if st.get('rooms'): pg.evaluate(GO, st['rooms'][0]); pg.wait_for_function("id => window.__inSpace() === id", arg=st['rooms'][0], timeout=360000, polling=500); pg.wait_for_timeout(3000)
        for page, sels in st['page'].items():
            for s in sels:
                rtap(pg.locator('#designer .phnav [data-ph="%s"]' % page).first); pg.wait_for_timeout(250); check('tap %s %s' % (page, s), tap(s))
        if st['paint'] is not None: rtap(pg.locator('#designer .phnav [data-ph="car"]').first); pg.wait_for_timeout(250); pg.locator('#sws button, #sws .sw').nth(st['paint']).scroll_into_view_if_needed(); rtap(pg.locator('#sws button, #sws .sw').nth(st['paint'])); pg.wait_for_timeout(500)
        for j in st.get('js', []): pg.evaluate('()=>{' + j + '}'); pg.wait_for_timeout(500)
        if st.get('box'):
            rtap(pg.locator('#designer .phnav [data-ph="rig"]').first); pg.wait_for_timeout(1500); w0 = pg.evaluate('window.__pwBox()'); q0 = w0 and [w0['x'], w0['y']]
            if q0: pg.evaluate("([x,y])=>{const c=document.getElementById('garage');const f=(t,x,y)=>c.dispatchEvent(new PointerEvent(t,{pointerId:1,clientX:x,clientY:y,button:0,bubbles:true}));c.setPointerCapture=()=>{};f('pointerdown',x,y);f('pointermove',x+60,y);f('pointermove',x+110,y);f('pointerup',x+110,y)}", q0); pg.wait_for_timeout(1500)
            w1 = pg.evaluate('window.__pwBox()'); check('the equipment box moved', bool(w0 and w1 and w0['world'] != w1['world']), str((w0, w1)))
        if st.get('rooms'): pg.evaluate(GO, st['rooms'][1]); pg.wait_for_function("id => window.__inSpace() === id", arg=st['rooms'][1], timeout=360000, polling=500); pg.wait_for_timeout(3000)
        if SET != 'default':
            rtap(pg.locator('#designer .phnav [data-ph="view"]').first); pg.evaluate("()=>{const e=document.getElementById('fovIn');e.value=96;e.dispatchEvent(new Event('input',{bubbles:true}))}"); pg.wait_for_timeout(300)
            pg.mouse.move(200, 250); pg.mouse.down(); pg.mouse.move(120, 235, steps=8); pg.mouse.up(); pg.wait_for_timeout(1500)
        pg.wait_for_timeout(4000); rtap(pg.locator('#designer .phnav [data-ph="view"]').first); pg.wait_for_timeout(500)
        if not pg.locator('#scSend').count(): check('Send scene is on the View page', False, 'no such button'); print('SCENE SEND: FAIL'); sys.exit(1)
        q = pg.locator('#scSend'); bx = q.bounding_box(); check('Send scene is on the View page', q.is_visible(), str(bx)); check('finger size', bool(bx) and bx['height'] >= 40, str(bx))
        check('whole button on screen', bool(bx) and bx['x'] >= 0 and bx['x'] + bx['width'] <= 412 and bx['y'] + bx['height'] <= 915)
        pg.keyboard.press('Shift'); pg.wait_for_timeout(400); pg.screenshot(path=OUT + '/%s-panel.png' % SET); rtap(q); pg.wait_for_function('!!window.__got', timeout=120000); g = pg.evaluate('window.__got'); pg.wait_for_timeout(300)
        b2 = q.bounding_box(); said = pg.locator('#scSay').inner_text(); pg.screenshot(path=OUT + '/%s-after.png' % SET)   # read first: the word clears after 6 s
        check('the button stays put when the word appears beside it', bool(b2) and said != '' and all(abs(b2[k] - bx[k]) < .6 for k in ('x', 'y', 'width', 'height')), '%s %s' % (bx, b2))
        raw = base64.b64decode(g['b64']); f = OUT + '/%s-sent.jpg' % SET; open(f, 'wb').write(raw)
        check('one tap opened the share sheet in time', g['fresh']); check('a picture the Joe app takes', g['type'] == 'image/jpeg' and g['name'].endswith('.jpg'), g['name'] + ' %d KB' % (len(raw) // 1024))
        # a phone that refuses the share sheet once (the tap went stale while the picture was made): the picture is kept, the word says tap
        # again, and the next tap shares that same picture at once
        pg.wait_for_timeout(500); pg.evaluate("()=>{const s=navigator.share;window.__got=null;window.__refuse=1;navigator.share=async o=>{if(window.__refuse){window.__refuse=0;throw new DOMException('not now','NotAllowedError')}return s(o)}}")
        rtap(q); pg.wait_for_function("document.getElementById('scSay').textContent==='Ready. Tap again'", timeout=120000)
        check('a refused share sheet keeps the picture and says tap again', pg.evaluate('window.__got') is None)
        rtap(q); pg.wait_for_function("!!window.__got && document.getElementById('scSay').textContent==='Shared'", timeout=30000); g2 = pg.evaluate('window.__got')
        check('the second tap shares the kept picture', len(base64.b64decode(g2['b64'])) > 50000 and g2['fresh'], '%s %d KB' % (g2['name'], len(base64.b64decode(g2['b64'])) // 1024))
        import scene_file
        s = scene_file.read(f); on = s['panel']; print(json.dumps(scene_file.summary(s))); json.dump(on, open(OUT + '/%s-panel.json' % SET, 'w'), indent=1)
        # each pressed control on the page, by name, must be a pressed key in the file. The one exception is the song source (data-mus), which
        # the file carries as its own field 'music' (null when Off): it is checked against that field instead.
        live = pg.evaluate("""()=>[...document.querySelectorAll('#designer .pane button')].filter(b=>(b.classList.contains('on')||b.getAttribute('aria-pressed')==='true')&&Object.keys(b.dataset).some(k=>k!=='ph')&&b.dataset.k!=='size').map(b=>({n:b.id||Object.entries(b.dataset).filter(([k])=>k!=='ph').map(q=>q.join('=')).join('&'),mus:b.dataset.mus||null}))""")
        keys = [k for k, v in on.items() if v == 1]
        lost = [c['n'] for c in live if not c['mus'] and not any(k == c['n'] or k.endswith(' ' + c['n']) for k in keys)]
        mus = [c['mus'] for c in live if c['mus']]
        check('the song source is in the file', all((m == 'off') == (s.get('music') is None) for m in mus), '%s on the page, music %s in the file' % (mus, s.get('music')))
        check('every chosen control is in the file', not lost, '%d on the page, %d in the file, missing %s' % (len(live), len(keys), lost))
        if SET == 'extras': check('sign, hours and box are in the file', s['dec']['txt'] == 'LLOYD' and s['run']['hrs'] == 5 and bool(s['eq']), str((s['dec']['txt'], s['run'], s['eq'])))
        if SET == 'house': check('every room is in the file, the kitchen with its timber walls and the hallway without', len(s['house']) > 3 and s['house'][5]['st']['wall'] == 'timber' and s['house'][1]['st']['wall'] != 'timber' and s['state']['wall'] != 'timber', str([h['st']['wall'] for h in s['house']]))
        check('nothing left the page except by the share sheet', not sent, str(sent[:3])); check('no page errors', not errs, str(errs[:3]))
        rtap(pg.locator('#collapse').first); pg.wait_for_timeout(900); check('the panel closes', pg.evaluate("document.getElementById('designer').classList.contains('min')")); pg.screenshot(path=OUT + '/%s-closed.png' % SET)
    finally: b.close(); srv.shutdown()
print('SCENE SEND: %s' % ('FAIL ' + ', '.join(fails) if fails else 'PASS')); sys.exit(1 if fails else 0)

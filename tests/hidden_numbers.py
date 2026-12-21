# Hidden lights in the numbers (TODO 2026-12-10 "Indirect lighting designs": "Priced per metre/dot like ceiling; included in lux,
# install walkthrough and parts list"). Red on d1b4a0b..eb7ec62, where turning the cove, wall wash and floor glow on changed only
# the price. Uses only page hooks that predate the fix (__hid, __lux, __power, __ins, #inst) so it can run red on the old page.
# python tests/hidden_numbers.py <repo_dir> [port]       exit 0 = all PASS, 1 = a FAIL, 2 = the page never came up
import sys, os, json, threading, http.server, functools
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(sys.argv[1]); PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 8771
H = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
http.server.SimpleHTTPRequestHandler.log_message = lambda *a: None
srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()
fails = []
def check(name, ok, got):
    print(('PASS ' if ok else 'FAIL ') + name + ' ' + json.dumps(got)); (None if ok else fails.append(name))
try:
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])   # WebGL on the GPU, not SwiftShader on the CPU (as tests/wander_flow.py)
        try:
            pg = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
            # The page draws its wall and floor finishes with random specks (speckle(), flake: Math.random), and texMean()
            # turns them into the room reflectance, so each load's floor lux moved a little (rho 0.00772-0.00817 over 4 loads,
            # mean 593.47-593.61: the rounded figure flipped 593/594 and 'restores every figure' went red 2 runs in 6).
            # Every load of this test gets the same seeded Math.random (mulberry32), so both loads draw the same finishes.
            pg.add_init_script("(()=>{let a=20261221;Math.random=()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);"
                               "t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}})()")
            pg.goto(f'http://127.0.0.1:{PORT}/index.html?bom', wait_until='load', timeout=90000)
            try: pg.wait_for_function('()=>window.__hid&&window.__lux&&window.__power&&window.__ins&&window.__lux().n>0', timeout=120000)
            except Exception as e: print('NOPAGE', e); sys.exit(2)
            off = pg.evaluate("""()=>{__hid({cove:false,graze:false,kick:false});const l=__lux(),pw=__power(),s=__ins(0);__ins(null);
              const tot=document.querySelector('#inst summary .rv');return {lux:l.mean,bom:pw.bom.map(x=>x.part),steps:s.n}}""")
            pg.wait_for_timeout(400)
            on = pg.evaluate("""()=>{const h=__hid({cove:true,graze:true,kick:true});const l=__lux(),pw=__power(),s=__ins(0);__ins(null);
              return {m:h.m,lux:l.mean,bom:pw.bom.map(x=>x.part),steps:s.n,names:Array.from({length:s.n},(_,i)=>__ins(i).step)}}""")
            pg.evaluate('()=>__ins(null)')
            check('hidden lights add floor lux', on['m'] > 0 and on['lux'] > off['lux'], {'m': on['m'], 'off': off['lux'], 'on': on['lux']})
            hid = [x for x in on['bom'] if 'Hidden lights' in x]
            check('hidden lights in the parts list (strip, channel, supply, controller)', len(hid) >= 4 and not any('Hidden' in x for x in off['bom']), hid)
            check('install walkthrough has a hidden light step', on['steps'] == off['steps'] + 1 and any('hidden' in n.lower() for n in on['names']), on['names'])
            # power pane: open the Rig tab's power section text through the page's own builder
            pg.wait_for_timeout(1500)   # pwSoon rebuilds the Rig pane's power section (#pwSec) after a change
            rows = pg.evaluate("()=>{const e=document.getElementById('pwSec');return e?e.textContent:'NO #pwSec'}")
            check('power pane shows a Hidden lights group', 'Hidden lights' in rows, rows[:60] if 'Hidden lights' not in rows else 'Hidden lights group present')
            # trade view (?bom): hidden strip, supply and controller are priced
            pg.evaluate("()=>{const d=document.getElementById('inst');if(d){d.open=true;d.dispatchEvent(new Event('toggle'))}}"); pg.wait_for_timeout(600)
            txt = pg.evaluate("()=>{const d=document.getElementById('inst');return d?d.innerText:''}")
            check('trade view prices the hidden parts', 'Hidden lights' in txt, txt.count('Hidden lights'))
            # Codex review 2026-12-15: the hidden gear gets its own enclosure; the public comparison counts the hidden lights;
            # a design with no ceiling pixels still shows the hidden lights' floor lux
            check('hidden gear has its own enclosure row', any('Hidden lights: Schneider' in x for x in on['bom']), [x for x in on['bom'] if 'Schneider' in x])
            pub = pg.evaluate("""()=>{const v=()=>+document.querySelector('#inst summary .rv').textContent.split('public ')[1].replace(/[^0-9]/g,'');
              const a=v();__hid({cove:false,graze:false,kick:false});document.getElementById('inst').dispatchEvent(new Event('toggle'));const b=v();
              __hid({cove:true,graze:true,kick:true});document.getElementById('inst').dispatchEvent(new Event('toggle'));return {on:a,off:b}}""")
            check('public comparison counts the hidden lights', pub['on'] > pub['off'], pub)
            # second Codex pass: the walkthrough's power, gear and test counts include the hidden gear; __inst().pub matches the view
            wk = pg.evaluate("""()=>{const d=i=>{__ins(i);return document.querySelector('#insCard .ins-d').textContent};const on=[d(1),d(2),d(7)];__ins(null);
              __hid({cove:false,graze:false,kick:false});const off=[d(1),d(2),d(6)];__ins(null);const p0=__inst().pub;__hid({cove:true,graze:true,kick:true});const p1=__inst().pub;return {on,off,p0,p1}}""")
            num = lambda x: int(''.join(c for c in x.split(' ')[[i for i, w in enumerate(x.split(' ')) if w.isdigit()][0]] if c.isdigit()))
            check('walkthrough counts the hidden circuits, boxes and data runs', all(num(a) > num(b) for a, b in zip(wk['on'], wk['off'])), wk)
            check('__inst().pub counts the hidden lights', wk['p1'] > wk['p0'], [wk['p0'], wk['p1']])
            nod = pg.evaluate("()=>{__custom([],'dots');const l=__lux();return {n:l.n,mean:l.mean}}")
            check('no ceiling pixels: hidden lights still light the floor', nod['n'] == 0 and nod['mean'] > 0, nod)
            pg.evaluate("()=>{__ins(null)}"); pg.goto(f'http://127.0.0.1:{PORT}/index.html?bom', wait_until='load', timeout=90000)
            pg.wait_for_function('()=>window.__hid&&window.__lux&&window.__power&&window.__ins&&window.__lux().n>0', timeout=120000); pg.wait_for_timeout(400)
            # off again: everything back as it was
            back = pg.evaluate("()=>{__hid({cove:false,graze:false,kick:false});return {lux:__lux().mean,bom:__power().bom.map(x=>x.part),steps:__ins(0).n}}")
            pg.evaluate('()=>__ins(null)')
            # 'back' is read on a second page load; the seeded Math.random above makes it draw the same finishes as the first
            check('turning them off restores every figure', back['lux'] == off['lux'] and back['bom'] == off['bom'] and back['steps'] == off['steps'], {'off': off['lux'], 'back': back['lux']})
            pg.screenshot(path=os.path.join(os.environ.get('SHOT_DIR', ROOT), 'hidden_numbers_390.png'))
        finally:
            b.close()
finally:
    srv.shutdown()
print('RESULT', 'PASS' if not fails else 'FAIL ' + ', '.join(fails)); sys.exit(1 if fails else 0)

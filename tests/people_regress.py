# Regression for the people-at-the-car change: what Lloyd already uses on the garage page still works with the people in.
#   python tests/people_regress.py <site dir>   (serves the folder itself, stops it itself)
#   Run it under hwq: hwq run --gb 6 -- python -u tests/people_regress.py .
#   1 load         page loads into the garage at phone size with no page errors
#   2 car swap     the car picker still swaps cars, the new car parks, and both people stand beside the new car (two, never four)
#   3 colour       the ceiling colour picker still recolours the room
#   4 photo mode   photo mode opens, traces with the people in the scene (one is a skinned, animated body), then closes
#   5 no people    ?nopeople: the page loads and swaps cars exactly as before, with nobody in the scene
# Prints PASS/FAIL per check, exits 1 on any FAIL.
import functools, http.server, socketserver, sys, threading
from playwright.sync_api import sync_playwright

SITE = sys.argv[1] if len(sys.argv) > 1 else '.'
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

def enter(pg, q):
    pg.goto(URL + q, wait_until='load', timeout=90000); pg.wait_for_function('!!(window.__enter&&window.__carObj)', timeout=90000); pg.wait_for_timeout(2000)
    pg.evaluate("__enter('garage')"); pg.wait_for_selector('#selOk', state='visible', timeout=90000); pg.wait_for_timeout(1500); pg.evaluate("document.querySelector('#selOk').click()")   # setup step, not under test: the nav logo can sit over it mid-fade
    pg.wait_for_function('!!__carObj()', timeout=90000); pg.wait_for_timeout(4000)

NP = "()=>{let n=0;__S.traverse(o=>{if(o.name==='__person')n++});return n}"
PLACED = '__people().length===2&&__people().every(p=>p.placed)'
def page(b, ctx):
    pg = b.new_context(**ctx).new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:200]))   # any page error fails (the compileAsync 'isReady' error, to-do item 6, is fixed)
    return pg, errs

try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel='chrome', headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
        ctx = dict(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
        pg, errs = page(b, ctx)
        enter(pg, '')
        check('1 load', not errs, 'garage entered at 390x844, no page errors' if not errs else ' | '.join(errs[:3]))
        pg.evaluate('__dec({people:true})')  # opt in for the car swap and photo checks
        pg.wait_for_function(PLACED, timeout=120000)
        names = pg.evaluate('__libNames()'); c0 = pg.evaluate('__carObj().uuid')
        pg.evaluate('n=>__showCar(n)', names[2]); pg.wait_for_function(f'u=>__carObj()&&__carObj().uuid!==u&&{PLACED}', arg=c0, timeout=120000); pg.wait_for_timeout(2500)
        P = pg.evaluate('__people()'); n = pg.evaluate(NP)
        check('2 car swap', n == 2 and all(p['gap'] is not None and .05 <= p['gap'] <= 1.2 for p in P) and not errs,
              f'{names[0]} -> {names[2]}: new car parked, {n} people in scene, {[round(p["gap"], 2) for p in P]} m from it' + ('' if not errs else ' | ' + errs[0]))
        h0 = pg.evaluate('__ceil().hi'); pg.evaluate('__hue(200)')
        try: pg.wait_for_function('h=>__ceil().hi!==h', arg=h0, timeout=20000)
        except Exception: pass
        h1 = pg.evaluate('__ceil().hi')
        check('3 colour', h0 != h1, f'ceiling hi {h0} -> {h1}')
        pg.evaluate("document.querySelector('#photoBtn').click()")
        try:
            pg.wait_for_function('__photo().samples>=1', timeout=480000); smp = pg.evaluate('__photo().samples')
            pg.evaluate("document.querySelector('#phX').click()"); pg.wait_for_timeout(800); closed = not pg.evaluate('__photo().on')
            check('4 photo mode', closed and not errs, f'traced {smp} samples with both people in, closed again' + ('' if not errs else ' | ' + errs[0]))
        except Exception as e:
            check('4 photo mode', False, 'no samples: ' + str(e).splitlines()[0][:150] + (' | ' + errs[0] if errs else ''))
        pg.context.close()
        pg, errs = page(b, ctx)
        enter(pg, '?nopeople')
        c0 = pg.evaluate('__carObj().uuid'); pg.evaluate('n=>__showCar(n)', names[1])
        pg.wait_for_function('u=>__carObj()&&__carObj().uuid!==u', arg=c0, timeout=120000); pg.wait_for_timeout(2500)
        n = pg.evaluate(NP)
        check('5 no people', n == 0 and not errs, f'?nopeople: car swapped to {names[1]}, {n} people in scene' + ('' if not errs else ' | ' + errs[0]))
        b.close()
finally:
    HTTP.shutdown()
print('REGRESSION:', 'FAIL ' + ', '.join(fails) if fails else 'PASS')
sys.exit(1 if fails else 0)

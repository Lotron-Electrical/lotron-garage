"""Regression for the person-at-the-car change: what Lloyd already uses on the garage page still works, with and without ?person.
  python tmp/person_regress.py      (repo root; serves it on a free port and stops the server itself)
  1 page loads into the garage at phone size with no page errors (no ?person: the page visitors get)
  2 the car picker still swaps cars (no ?person), and the new car parks
  3 with ?person, swapping cars re-places the person beside the new car (one person, never two, never left at the old car)
  4 the ceiling colour picker still recolours the room
  5 photo mode opens, traces with the person in the scene, then closes
Prints PASS/FAIL per check, exits 1 on any FAIL.
"""
import http.server, os, socket, sys, threading
from functools import partial
from playwright.sync_api import sync_playwright

s = socket.socket(); s.bind(('127.0.0.1', 0)); PORT = s.getsockname()[1]; s.close()


class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), partial(Q, directory=os.getcwd()))
threading.Thread(target=srv.serve_forever, daemon=True).start()
fails = []


def check(n, ok, d):
    print(('PASS ' if ok else 'FAIL ') + n + ': ' + d, flush=True)
    if not ok: fails.append(n)


def enter(pg, q):
    pg.goto(f'http://127.0.0.1:{PORT}/index.html{q}'); pg.wait_for_function('!!(window.__enter&&window.__carObj)', timeout=90000); pg.wait_for_timeout(2000)
    pg.evaluate("__enter('garage')"); pg.wait_for_selector('#selOk', state='visible', timeout=90000); pg.wait_for_timeout(1500); pg.click('#selOk')
    pg.wait_for_function('!!__carObj()', timeout=90000); pg.wait_for_timeout(4000)

NPERSON = "()=>{let n=0;__S.traverse(o=>{if(o.name==='__person')n++});return n}"
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
        ctx = dict(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
        pg = b.new_context(**ctx).new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        enter(pg, '')
        check('1 load', not errs, 'garage entered at 390x844, no page errors' if not errs else ' | '.join(errs[:3]))
        names = pg.evaluate('__libNames()'); c0 = pg.evaluate('__carObj().uuid')
        pg.evaluate('n=>__showCar(n)', names[1]); pg.wait_for_function('u=>__carObj()&&__carObj().uuid!==u', arg=c0, timeout=120000); pg.wait_for_timeout(2500)
        check('2 car swap', not errs, f'{names[0]} -> {names[1]}, new car parked' + ('' if not errs else ' | ' + errs[0]))
        c0 = pg.evaluate('__hue&&__ceil().hi'); pg.evaluate('__hue(200)'); pg.wait_for_timeout(500); c1 = pg.evaluate('__ceil().hi')
        check('4 colour picker', c0 != c1, f'ceiling hi {c0} -> {c1}')
        pg.context.close()

        pg = b.new_context(**ctx).new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        enter(pg, '?person'); pg.wait_for_function('__person()&&__person().placed', timeout=120000)
        g0 = pg.evaluate('__person().gap'); c0 = pg.evaluate('__carObj().uuid')
        pg.evaluate('n=>__showCar(n)', names[2]); pg.wait_for_function('u=>__carObj()&&__carObj().uuid!==u&&__person().placed', arg=c0, timeout=120000); pg.wait_for_timeout(2500)
        p = pg.evaluate('__person()'); n = pg.evaluate(NPERSON)
        check('3 swap re-places', n == 1 and p['placed'] and p['gap'] is not None and .05 <= p['gap'] <= 1 and not errs,
              f'{names[2]}: {n} person in scene, {p["gap"]:.2f} m from the new car (was {g0:.2f} m from the old)')
        pg.evaluate("document.querySelector('#photoBtn').click()")
        try:
            pg.wait_for_function('__photo().samples>=1', timeout=200000); smp = pg.evaluate('__photo().samples')
            pg.evaluate("document.querySelector('#phX').click()"); pg.wait_for_timeout(800); closed = not pg.evaluate('__photo().on')
            check('5 photo mode', closed and not errs, f'traced {smp} samples with the person in, closed again' + ('' if not errs else ' | ' + errs[0]))
        except Exception as e:
            check('5 photo mode', False, 'no samples: ' + str(e)[:150])
        b.close()
finally:
    srv.shutdown(); srv.server_close()
print('REGRESSION:', 'FAIL ' + ', '.join(fails) if fails else 'PASS')
sys.exit(1 if fails else 0)

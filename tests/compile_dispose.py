# Keep-test for to-do item 6 (Lloyd 2026-12-15 "Go through the whole to do list"): no page error from a shader compile that
# outlives its material. three.js r165 compileAsync polls each material's program on a timer; a material disposed before its
# program linked made that poll throw "Cannot read properties of undefined (reading 'isReady')" and left the promise pending
# for ever. The one place the page did it: closing Photo while the path tracer was still compiling (photo.js freeTracer).
#   python tests/compile_dispose.py <site dir> [cycles]   (serves the folder itself, stops it itself)
#   Run it under hwq: hwq run --gb 5 -- python -u tests/compile_dispose.py . 5
#   1 direct     a material compiled with R.compileAsync and disposed at once: the wait still ends, no page error
#   2 photo      Photo opened and closed early, <cycles> times, at least once while the tracer is compiling: no page error
#                (Codex: a close that never lands mid-compile proves nothing about the race)
#   3 freed      every closed Photo's tracer was freed after its compile settled, and no free step threw (three-gpu-pathtracer
#                0.0.23's own dispose() throws on a missing field, so photo.js frees its parts itself)
#   4 load       the whole run, page load included, raised no page error of any kind (nothing is filtered as "known")
# Prints PASS/FAIL per check, exits 1 on any FAIL.
import functools, http.server, socketserver, sys, threading
from playwright.sync_api import sync_playwright

SITE = sys.argv[1] if len(sys.argv) > 1 else '.'
CYCLES = int(sys.argv[2]) if len(sys.argv) > 2 else 5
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

DIRECT = """async()=>{const R=__R,m=new __THREE.MeshStandardMaterial({color:0x123456}),o=new __THREE.Mesh(new __THREE.BoxGeometry(),m);
  o.material.defines={NONCE:String(Math.random())};   // a program no other material shares, so it is still linking when disposed
  const pr=R.compileAsync(o,__C,__S);m.dispose();o.geometry.dispose();
  return await Promise.race([pr.then(()=>'ended'),new Promise(r=>setTimeout(()=>r('hung'),4000))])}"""

try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel='chrome', headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
        pg = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True).new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        pg.goto(URL, wait_until='load', timeout=90000); pg.wait_for_function('!!(window.__enter&&window.__carObj&&window.__R)', timeout=90000); pg.wait_for_timeout(2000)
        pg.evaluate("__enter('garage')"); pg.wait_for_selector('#selOk', state='visible', timeout=90000); pg.wait_for_timeout(1500); pg.evaluate("document.querySelector('#selOk').click()")
        pg.wait_for_function('!!__carObj()', timeout=90000); pg.wait_for_timeout(4000)
        load_errs = len(errs)

        n0 = len(errs); r = pg.evaluate(DIRECT); pg.wait_for_timeout(500)
        check('direct', r == 'ended' and len(errs) == n0, f'compile wait {r}, page errors {len(errs) - n0}')

        n0 = len(errs); at = []
        CLOSE = "()=>{const s=__photo();document.getElementById('phX').click();return s.samples<0?'building':s.compiling?'compiling':s.samples<1?'first-sample':'tracing'}"
        for i in range(CYCLES):
            pg.evaluate("document.getElementById('photoBtn').click()")
            # close in the two states the old code threw from: odd cycles while the scene is still being built (the tracer
            # starts compiling as start() returns), even cycles once the tracer exists and is compiling
            if i % 2: pg.wait_for_function("document.getElementById('phT').textContent.startsWith('Building')", timeout=20000, polling=10); pg.wait_for_timeout(200)
            else:
                try: pg.wait_for_function("__photo().samples>=0", timeout=60000, polling=5)   # the tracer exists: its first sample compiles
                except Exception: pass
            at.append(pg.evaluate(CLOSE))
            pg.wait_for_timeout(2000)
        try: pg.wait_for_function(f"(window.__photoFreed||{{n:0}}).n>={CYCLES}", timeout=90000, polling=200)   # a close mid-build frees once the build ends
        except Exception: pass
        fr = pg.evaluate("window.__photoFreed||{n:0,bad:0}")
        check('photo', len(errs) == n0 and 'compiling' in at, f'{CYCLES} open/close cycles, closed while {",".join(at)}, page errors {len(errs) - n0}')
        check('freed', fr['n'] == CYCLES and fr['bad'] == 0, f'tracers freed {fr["n"]} of {CYCLES}, free steps that threw {fr["bad"]}')
        check('load', not errs, f'page errors over the whole run {len(errs)} (on load {load_errs})' + ''.join('\n    ' + e for e in errs[:5]))
        b.close()
finally:
    HTTP.shutdown()
print('COMPILE DISPOSE:', 'PASS' if not fails else 'FAIL ' + ' '.join(fails))
sys.exit(1 if fails else 0)

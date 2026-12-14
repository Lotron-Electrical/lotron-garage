# Loop mixer soak (engineering standard SOAK: the mixer runs a 25 ms timer and makes an audio context and a node per hit).
# Opens the real page headless, opens Mix, then for --cycles cycles: Play, toggle channels, switch Loop/Song, Build to drop,
# let it run, Stop. Samples every --every cycles: SYSTEM counters (paged / nonpaged pool, commit, handles, threads, disk free),
# the browser's own handles / threads / memory, the page's JS heap and its open audio contexts.
# Fails (exit 1) when: system pools grow over 100 MB, the browser's handles grow over 500 or threads over 20 (trend after
# warm-up), the JS heap grows over 30 MB, or any audio context is left open after Stop.
# python tests/loopmixer_soak.py <site dir> <out dir> [--cycles 60] [--every 10]   (run it under hwq)
import argparse, ctypes, functools, http.server, json, os, shutil, socketserver, sys, tempfile, threading, time
import psutil
from playwright.sync_api import sync_playwright

class _PI(ctypes.Structure):
    _fields_ = [(n, ctypes.c_size_t) for n in ('cb', 'CommitTotal', 'CommitLimit', 'CommitPeak', 'PhysicalTotal', 'PhysicalAvailable',
                'SystemCache', 'KernelTotal', 'KernelPaged', 'KernelNonpaged', 'PageSize')] + \
               [(n, ctypes.c_ulong) for n in ('HandleCount', 'ProcessCount', 'ThreadCount')]
def sysc():
    pi = _PI(); pi.cb = ctypes.sizeof(pi); ctypes.windll.psapi.GetPerformanceInfo(ctypes.byref(pi), pi.cb); mb = pi.PageSize / 1048576.0
    return {'paged_pool_MB': round(pi.KernelPaged * mb, 1), 'nonpaged_pool_MB': round(pi.KernelNonpaged * mb, 1), 'commit_MB': round(pi.CommitTotal * mb),
            'sys_handles': pi.HandleCount, 'sys_threads': pi.ThreadCount, 'disk_free_GB': round(shutil.disk_usage(tempfile.gettempdir()).free / 2 ** 30, 2)}
def browser(me):
    h = t = r = 0
    for c in me.children(recursive=True):
        try:
            if 'chrome' in c.name().lower(): h += c.num_handles(); t += c.num_threads(); r += c.memory_info().rss
        except psutil.Error: pass
    return {'br_handles': h, 'br_threads': t, 'br_rss_MB': round(r / 1048576)}

ap = argparse.ArgumentParser(); ap.add_argument('site'); ap.add_argument('out'); ap.add_argument('--cycles', type=int, default=60); ap.add_argument('--every', type=int, default=10)
a = ap.parse_args(); os.makedirs(a.out, exist_ok=True)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *x): pass
HTTP = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=a.site)); HTTP.daemon_threads = True
threading.Thread(target=HTTP.serve_forever, daemon=True).start()
INIT = "(()=>{const A=window.AudioContext;window.__acs={made:0,closed:0};window.AudioContext=class extends A{constructor(...x){super(...x);window.__acs.made++}close(){window.__acs.closed++;return super.close()}}})()"
me, samples, fails = psutil.Process(), [], []
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--enable-precise-memory-info'])
    ctx = b.new_context(viewport={'width': 1280, 'height': 800}); ctx.add_init_script(INIT); page = ctx.new_page()
    page.goto(f'http://127.0.0.1:{HTTP.server_address[1]}/index.html', wait_until='load', timeout=90000); page.wait_for_timeout(5000)
    page.evaluate("document.getElementById('musMix').click()"); page.wait_for_timeout(3000)
    a0 = page.evaluate('window.__acs.made-window.__acs.closed')
    click = lambda sel: page.evaluate(f"document.querySelector('#mixSheet {sel}').click()")
    def sample(i):
        page.evaluate('window.gc&&window.gc()')
        s = {'cycle': i, **sysc(), **browser(me), 'heap_MB': round(page.evaluate('performance.memory?performance.memory.usedJSHeapSize:0') / 1048576, 1),
             'open_ctx': page.evaluate('window.__acs.made-window.__acs.closed') - a0, 'playing': page.evaluate('window.__mix().playing')}
        samples.append(s); print(json.dumps(s), flush=True)
    sample(0)
    for i in range(1, a.cycles + 1):
        click('[data-a=play]'); page.wait_for_timeout(1500)
        if not page.evaluate('window.__mix().playing'): fails.append(f'cycle {i}: Play did not start')
        for ch in ('snare', 'vocal', 'crash'): click(f'[data-ch={ch}]')
        page.wait_for_timeout(600); click('[data-m=song]'); page.wait_for_timeout(600); click('[data-m=loop]'); page.wait_for_timeout(300)
        click('[data-a=build]'); page.wait_for_timeout(900)
        for ch in ('snare', 'vocal', 'crash'): click(f'[data-ch={ch}]')
        click('[data-a=play]'); page.wait_for_timeout(400)
        if page.evaluate('window.__mix().playing'): fails.append(f'cycle {i}: still playing after Stop')
        if i % a.every == 0: sample(i)
    ctx.close(); b.close()
HTTP.shutdown()
base, last = samples[1] if len(samples) > 2 else samples[0], samples[-1]   # the first sampled cycle is the warm-up baseline
for k, lim in (('paged_pool_MB', 100), ('nonpaged_pool_MB', 100)):
    if last[k] - base[k] > lim: fails.append(f'{k} grew {last[k] - base[k]:.1f} MB')
for k, lim in (('br_handles', 500), ('br_threads', 20), ('heap_MB', 30)):
    if last[k] - base[k] > lim: fails.append(f'{k} grew {last[k] - base[k]}')
for k, lim in (('sys_handles', 40000), ('sys_threads', 4000)):
    if last[k] - base[k] > lim: fails.append(f'{k} grew {last[k] - base[k]} (fleet margin {lim})')
if base['disk_free_GB'] - last['disk_free_GB'] > 2: fails.append('disk free fell more than 2 GB')
if any(s['open_ctx'] for s in samples): fails.append('audio contexts left open: ' + str([s['open_ctx'] for s in samples]))
json.dump({'samples': samples, 'fails': fails}, open(os.path.join(a.out, 'soak.json'), 'w'), indent=1)
for f in fails: print('FAIL', f)
keys = ('paged_pool_MB', 'nonpaged_pool_MB', 'commit_MB', 'sys_handles', 'sys_threads', 'disk_free_GB', 'br_handles', 'br_threads', 'heap_MB', 'open_ctx')
print('SOAK: %s %d cycles, %d samples, base %s last %s' % ('FAIL' if fails else 'PASS', a.cycles, len(samples), {k: base[k] for k in keys}, {k: last[k] for k in keys}))
sys.exit(1 if fails else 0)

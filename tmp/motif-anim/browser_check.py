import subprocess, sys, time, socket
from playwright.sync_api import sync_playwright
root, out = sys.argv[1], sys.argv[2]
s = socket.socket(); s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]; s.close()
srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(port), '--bind', '127.0.0.1', '--directory', root], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, creationflags=0x08000000)
try:
    time.sleep(1.0)
    with sync_playwright() as p:
        for name, bt, dev in [('chromium', p.chromium, None), ('webkit', p.webkit, 'iPhone 13')]:
            b = bt.launch(headless=True)
            ctx = b.new_context(**p.devices[dev]) if dev else b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
            pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
            for t in ['70.0', '70.6', '211.2']:
                pg.goto(f'http://127.0.0.1:{port}/tmp/motif-browser.html?t={t}')
                pg.wait_for_function("document.getElementById('o').textContent.startsWith('MOTIF-OK') || document.getElementById('o').textContent.startsWith('ERR')", timeout=60000)
                txt = pg.inner_text('#o'); shot = f'{out}/browser-{name}-t{t}.png'; pg.screenshot(path=shot)
                print(name, t, txt, 'errors:', errs or 'none', shot)
            b.close()
finally:
    srv.terminate(); srv.wait(5); print('server stopped', srv.returncode is not None)

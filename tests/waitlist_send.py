# The 2027 waiting list form reaches Citadel (work order wo-20261225-004727-4b66: the live form had no destination and lost every name).
#   python tests/waitlist_send.py <site dir> <out dir> [http://127.0.0.1:<port of a LOCAL Citadel>]
#       Fills and sends the real form at 390x844. Nothing leaves the PC: Chrome is told that the page's host and Citadel's host are
#       both this script, so the page runs unedited, at its real origin, with the browser's own CORS preflight. Citadel is a stand-in
#       with the same CORS rule unless a local Citadel is named. Run it under hwq: hwq run --gb 6 -- python -u tests/waitlist_send.py . <out>
#   python tests/waitlist_send.py --live
#       After a deploy, no entry is sent: reads the live page, takes the address its form posts to, and asks that address the browser's
#       preflight question. Red when the live form has no destination or the destination would turn the page away.
import http.client, http.server, json, mimetypes, os, re, socketserver, ssl, subprocess, sys, threading, time, urllib.error, urllib.request
from urllib.parse import unquote, urlsplit

PAGE_HOST, PAGE_PATH = 'lotron-electrical.github.io', '/lotron-garage/'
ORIGIN = 'https://' + PAGE_HOST
API_HOST, API_PATH = 'citadel-dws5.onrender.com', '/api/public/waitlist'
DEST = re.compile(r"const WAITLIST_URL = '([^']*)'")
FAILED = []

def check(ok, what):
    print('PASS' if ok else 'FAIL', what, flush=True)
    if not ok: FAILED.append(what)

def finish():
    print(f'{len(FAILED)} failed' if FAILED else 'ALL PASS'); sys.stdout.flush(); os._exit(1 if FAILED else 0)

def live():
    html = urllib.request.urlopen(ORIGIN + PAGE_PATH, timeout=60).read().decode('utf8')
    m = DEST.search(html); url = m.group(1) if m else ''
    check(url.startswith('https://'), f'the live form has a destination ({url or "none"})')
    if url.startswith('https://'):
        q = urllib.request.Request(url, method='OPTIONS', headers={'Origin': ORIGIN, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type'})
        try: r = urllib.request.urlopen(q, timeout=120); status, allow = r.status, r.headers.get('Access-Control-Allow-Origin')
        except urllib.error.HTTPError as e: status, allow = e.code, e.headers.get('Access-Control-Allow-Origin')
        check(status in (200, 204) and allow == ORIGIN, f'the destination takes entries from the live page (preflight {status}, allows {allow})')
    finish()

if '--live' in sys.argv: live()

from playwright.sync_api import sync_playwright
SITE, OUT = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2])
CITADEL = urlsplit(sys.argv[3]) if len(sys.argv) > 3 else None
if CITADEL and CITADEL.hostname not in ('127.0.0.1', 'localhost'): sys.exit('only a LOCAL Citadel: this check writes an entry')
os.makedirs(OUT, exist_ok=True)
CERT, KEY = os.path.join(OUT, 'cert.pem'), os.path.join(OUT, 'key.pem')
subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-keyout', KEY, '-out', CERT, '-subj', '/CN=waitlist-check'],
               check=True, capture_output=True, env={**os.environ, 'MSYS_NO_PATHCONV': '1'})

SEEN, DOWN, HUNG = [], threading.Event(), threading.Event()   # every request that reached Citadel's host: (method, origin, body, status, allowed origin)

class Hosts(http.server.BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def log_message(self, *a): pass
    def send(self, status, headers, body=b''):
        self.send_response(status)
        for k, v in headers: self.send_header(k, v)
        self.send_header('Content-Length', str(len(body))); self.end_headers()
        if self.command != 'HEAD': self.wfile.write(body)
    def page(self):
        path = unquote(urlsplit(self.path).path)
        f = os.path.abspath(os.path.join(SITE, path[len(PAGE_PATH):] or 'index.html')) if path.startswith(PAGE_PATH) else ''
        if not f.startswith(SITE + os.sep) or not os.path.isfile(f): return self.send(404, [])
        with open(f, 'rb') as h: self.send(200, [('Content-Type', mimetypes.guess_type(f)[0] or 'application/octet-stream')], h.read())
    def citadel(self):
        body = self.rfile.read(int(self.headers.get('Content-Length') or 0)); origin = self.headers.get('Origin')
        if HUNG.is_set(): time.sleep(60); self.close_connection = True; return
        if DOWN.is_set():
            SEEN.append((self.command, origin, body, 'down', None)); self.close_connection = True; self.connection.close(); return
        if CITADEL:
            c = http.client.HTTPConnection(CITADEL.hostname, CITADEL.port, timeout=120)
            c.request(self.command, self.path, body, {k: v for k, v in self.headers.items() if k.lower() not in ('host', 'connection', 'accept-encoding')})
            r = c.getresponse(); out = r.read(); status = r.status
            heads = [(k, v) for k, v in r.getheaders() if k.lower() not in ('content-length', 'transfer-encoding', 'connection', 'keep-alive')]
        else:
            time.sleep(1); out = b''; ok = self.path == API_PATH and origin == ORIGIN
            heads = [('Access-Control-Allow-Origin', ORIGIN), ('Access-Control-Allow-Methods', 'POST, OPTIONS'), ('Access-Control-Allow-Headers', 'Content-Type')] if ok else []
            status = (204 if self.command == 'OPTIONS' else 201) if ok else 403
        SEEN.append((self.command, origin, body, status, dict((k.lower(), v) for k, v in heads).get('access-control-allow-origin')))
        self.send(status, heads, out)
    def handle_any(self):
        host = (self.headers.get('Host') or '').split(':')[0]
        if host == PAGE_HOST: self.page()
        elif host == API_HOST: self.citadel()
        else: self.send(404, [])
    do_GET = do_HEAD = do_POST = do_OPTIONS = handle_any

class Server(socketserver.ThreadingTCPServer):
    daemon_threads, request_queue_size = True, 64
    def get_request(self):   # the handshake waits for the request's own thread, so one slow socket never holds up the rest
        s, a = super().get_request(); return TLS.wrap_socket(s, server_side=True, do_handshake_on_connect=False), a
    def handle_error(self, *a): pass
TLS = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); TLS.load_cert_chain(CERT, KEY)
S = Server(('127.0.0.1', 0), Hosts); threading.Thread(target=S.serve_forever, daemon=True).start(); PORT = S.server_address[1]

ENTRY = {'name': 'TEST Waitlist Check', 'email': 'waitlist-check@example.com', 'phone': '', 'suburb': 'Testville'}
posts = lambda: [s for s in SEEN if s[0] == 'POST']

def openD(page):
    page.keyboard.press('Shift'); page.wait_for_timeout(250)   # wakes the phone controls, which fade when left alone
    if page.evaluate("document.getElementById('designer').classList.contains('min')"): page.locator('#collapse').tap(timeout=5000); page.wait_for_timeout(900)

def tap(page, sel, tries=8):
    for i in range(tries):
        page.keyboard.press('Shift'); page.wait_for_timeout(250)
        try: return page.locator(sel).first.tap(timeout=2500)
        except Exception:
            if i == tries - 1: raise

def fill(page):
    for k, v in ENTRY.items(): page.fill(f'#wlForm [name={k}]', v)

def said(page):
    page.wait_for_function("!/^(Sending…)?$/.test(document.getElementById('wlMsg').textContent)", timeout=150000)
    return page.inner_text('#wlMsg')

with sync_playwright() as p:
    # both hosts are this script; every other onrender.com name goes nowhere
    b = p.chromium.launch(channel='chrome', headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
        f'--host-resolver-rules=MAP {PAGE_HOST} 127.0.0.1:{PORT}, MAP {API_HOST} 127.0.0.1:{PORT}, MAP *.onrender.com ~NOTFOUND'])
    page = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, ignore_https_errors=True).new_page()
    errs = []; page.on('pageerror', lambda e: errs.append(str(e)[:200]))
    page.goto(ORIGIN + PAGE_PATH, wait_until='load', timeout=120000); page.wait_for_timeout(5000)
    check(page.evaluate('origin') == ORIGIN, 'the page runs at its real origin, from this folder')
    tap(page, '#enter'); page.wait_for_timeout(15000)
    if page.locator('#sel').is_visible(): tap(page, '#selOk'); page.wait_for_timeout(3000)
    openD(page); tap(page, '#designer .phnav [data-ph="price"]'); page.wait_for_timeout(500)
    for _ in range(5):
        pn = page.locator('#designer .phpg .pn')
        if pn.is_visible() and pn.is_enabled(): tap(page, '#designer .phpg .pn'); page.wait_for_timeout(300)
        else: break
    tap(page, '#wlOpen'); page.wait_for_timeout(600)
    check(page.locator('#wl').is_visible(), 'the form opens'); page.screenshot(path=f'{OUT}/1-open.png')

    tap(page, '#wlForm .wl-go'); page.wait_for_timeout(300)
    check(page.inner_text('#wlMsg') == 'Fill in the marked fields.' and not posts(), 'an empty form is not sent')

    DOWN.set(); fill(page); tap(page, '#wlForm .wl-go'); m = said(page); page.screenshot(path=f'{OUT}/2-citadel-down.png')
    check(m == 'Could not send. Call 0468 515 481.', f'Citadel down: the visitor is told ({m!r})')
    check(page.input_value('#wlForm [name=email]') == ENTRY['email'], 'Citadel down: what they typed is still there')
    DOWN.clear(); HUNG.set(); tap(page, '#wlForm .wl-go')
    try: page.wait_for_function("document.getElementById('wlMsg').textContent.startsWith('Could not send')", timeout=45000); m = ''
    except Exception: m = page.inner_text('#wlMsg')
    check(not m, f'Citadel never answers: the visitor is told within 45 s {m!r}')
    if m: page.wait_for_timeout(25000)
    HUNG.clear(); SEEN.clear()

    # two submits in one go, as an impatient double tap makes
    page.evaluate("()=>{const f=document.getElementById('wlForm');f.requestSubmit();f.requestSubmit()}")
    m = said(page); page.wait_for_timeout(2500); page.screenshot(path=f'{OUT}/3-sent.png')
    check(m == 'You’re on the 2027 list. We’ll be in touch.', f'sent: the visitor is told ({m!r})')
    check(any(s[0] == 'OPTIONS' and s[1] == ORIGIN and s[4] == ORIGIN for s in SEEN), 'the browser asked permission first (preflight) and got it')
    got = posts(); check(len(got) == 1 and got[0][3] == 201, f'one entry arrived from a double tap ({[g[3] for g in got]})')
    e = json.loads(got[0][2]) if got else {}
    check(all(e.get(k) == v for k, v in ENTRY.items()) and e.get('list') == '2027' and len(e.get('design') or {}) > 3, f'it carries the fields, the list and the design ({", ".join(e.get("design") or {})})')
    tap(page, '#wlClose'); page.wait_for_timeout(500)
    check(not page.locator('#wl').is_visible(), 'the form closes'); page.screenshot(path=f'{OUT}/4-closed.png')
    check(not errs, f'no page errors {errs[:3]}')
    b.close()
os.remove(KEY); os.remove(CERT)
finish()

# Works out each car's gap shade and corrected facing directions once, with the page's own two functions (carOcc and panelDirs in index.html), and writes them
# beside the cars as cars/<car>.shade. Run after changing a car, its row in LIB or either function, then run cars/pack.mjs:
#   hwq run --gb 4 -- python -u cars/shade.py [--check] [part of a car's name]      headless, about a minute for all of them
# --check writes nothing: it says whether every file is still what the page works out today, and exits 1 if one is missing or old.
# The file: gzip of a 4 byte length, a JSON list of the car's parts ({n: points, p: four of them in metres, occ, dirs}), then for each part its shade (one byte
# a point) and, where dirs is 'panels', its directions (16 bit, all the low bytes and then all the high bytes, which packs smaller).
import base64, functools, gzip, http.server, os, socketserver, sys, threading
from playwright.sync_api import sync_playwright
SITE = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); CHECK = '--check' in sys.argv; WANT = ''.join(a for a in sys.argv[1:] if a != '--check').lower(); old = 0
BAKE = """async function shadeCar(root,entry){await carOcc(root);const ps=shadeParts(root),out=[],hd=ps.map(({g,n,p})=>{const o=g.attributes.occ,dirs=g.userData.dirs;
  if(o)out.push(o.array);if(dirs==='panels'){const N=g.attributes.normal,q=new Uint8Array(n*6);for(let i=0;i<n;i++)for(let k=0;k<3;k++){const w=Math.round(N.getComponent(i,k)*32767)||0,j=i*3+k;q[j]=w&255;q[j+n*3]=w>>8&255}out.push(q)}
  return {n,p:p.map(x=>+x.toFixed(4)),occ:o?1:0,dirs}});let h=new TextEncoder().encode(JSON.stringify(hd));
  const l=new Uint8Array(4);new DataView(l.buffer).setUint32(0,h.length,true);const url=await new Promise(ok=>{const f=new FileReader();f.onload=()=>ok(f.result);f.readAsDataURL(new Blob([l,h,...out]))});
  window.__baked={file:shadeURL(entry),b64:url.slice(url.indexOf(',')+1),parts:ps.length,panels:hd.filter(x=>x.dirs==='panels').length};return}
async function shadeCarWas(root,entry){"""


class Q(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.mjs': 'text/javascript', '.js': 'text/javascript'}

    def log_message(self, *a): pass

    def do_GET(self):
        if self.path.split('?')[0] != '/index.html': return super().do_GET()
        s = open(os.path.join(SITE, 'index.html'), encoding='utf-8', newline='').read(); a = 'async function shadeCar(root,entry){'; assert s.count(a) == 1
        b = s.replace(a, BAKE).encode(); self.send_response(200); self.send_header('Content-Type', 'text/html'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)


H = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=SITE)); H.daemon_threads = True
threading.Thread(target=H.serve_forever, daemon=True).start()
with sync_playwright() as p:
    br = p.chromium.launch(headless=True, args=['--use-angle=d3d11', '--ignore-gpu-blocklist'])
    try:
        pg = br.new_page(); pg.set_default_timeout(120000); pg.goto(f'http://127.0.0.1:{H.server_address[1]}/index.html'); pg.wait_for_function('!!(window.__loadEntry&&window.__LIB)')
        for i, n in enumerate(pg.evaluate('__LIB().map(e=>e.name)')):
            if WANT not in n.lower(): continue
            b = pg.evaluate('async i=>{window.__baked=null;await __loadEntry(__LIB()[i]);return __baked}', i)
            if CHECK:
                f = os.path.join(SITE, b['file']); new = base64.b64decode(b['b64']); was = gzip.decompress(open(f, 'rb').read()) if os.path.exists(f) else b''
                off = sum(x != y for x, y in zip(new, was)) if len(new) == len(was) else len(new); ok = off <= len(new) * .002; old += not ok   # another computer may round a point the other way
                print('PASS' if ok else 'FAIL', b['file'], f'{off} of {len(new)} bytes differ', flush=True); continue
            z = gzip.compress(base64.b64decode(b['b64']), 9, mtime=0); open(os.path.join(SITE, b['file']), 'wb').write(z)
            print(f"{b['file']}  {len(z) / 1024:.0f} KB, {b['parts']} parts, {b['panels']} with corrected directions", flush=True)
    finally: br.close(); H.shutdown()
sys.exit(1 if old else 0)

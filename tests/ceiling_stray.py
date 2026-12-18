"""Ceiling keep-test (Lloyd 2026-12-18 16:37 "There is a square on th ceiling that lights up occasionally / Shouldn't be there").
In every ceiling type (Dots, Eaves, Downlights, Linear, Hexagon, Custom) nothing but that type's own fittings may show on the ceiling:
a visible flat quad (under 2 cm thick, flush with the ceiling plane, smaller than the room) that is not a fitting fails (exit 1).
A phone-width shot of the ceiling per type, same camera, is saved with the show running.
usage: python tests/ceiling_stray.py <site dir> <out dir> [tag]    (serves the folder itself)
Resource cost: one headless Chromium + one local HTTP server thread, both closed in finally; bounded: 6 styles x about 5 s of waits."""
import sys, os, json, threading, functools, http.server, socketserver, base64
from playwright.sync_api import sync_playwright
ROOT, OUT = os.path.abspath(sys.argv[1]), sys.argv[2]
TAG = sys.argv[3] if len(sys.argv) > 3 else 'run'
os.makedirs(OUT, exist_ok=True)
STYLES = ['dots', 'eaves', 'downlights', 'linear', 'hexagon', 'custom']
FLAT = """()=>{const GHv=window.__GH(),GW=window.__GW(),GD=window.__GD(),S=window.__S;S.updateMatrixWorld(true);const out=[];
S.traverse(o=>{if(!o.isMesh)return;let vis=true,p=o;while(p){if(!p.visible)vis=false;p=p.parent}if(!vis)return;
 const g=o.geometry;if(!g.boundingBox)g.computeBoundingBox();const bb=g.boundingBox,e=o.matrixWorld.elements;
 let mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9];
 for(const x of [bb.min.x,bb.max.x])for(const y of [bb.min.y,bb.max.y])for(const z of [bb.min.z,bb.max.z]){const w=[e[0]*x+e[4]*y+e[8]*z+e[12],e[1]*x+e[5]*y+e[9]*z+e[13],e[2]*x+e[6]*y+e[10]*z+e[14]];for(let i=0;i<3;i++){mn[i]=Math.min(mn[i],w[i]);mx[i]=Math.max(mx[i],w[i])}}
 const sx=mx[0]-mn[0],sy=mx[1]-mn[1],sz=mx[2]-mn[2];
 if(sy<=0.02&&mx[1]>=GHv-0.02&&mx[1]<=GHv+0.001&&sx>.05&&sz>.05&&sx<GW-.5&&sz<GD-.5){let anc=[],q=o;while(q){anc.push(q.name||q.type);q=q.parent}
  out.push({g:g.type,inst:o.isInstancedMesh?o.count:0,cx:+((mn[0]+mx[0])/2).toFixed(2),cz:+((mn[2]+mx[2])/2).toFixed(2),sx:+sx.toFixed(2),sz:+sz.toFixed(2),ymax:+mx[1].toFixed(3),anc:anc.join('<')})}});
return out}"""
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=ROOT)); srv.daemon_threads = True
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{srv.server_address[1]}/index.html'
bad = 0
try:
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True, args=['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'])
        try:
            pg = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
            errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.goto(URL, wait_until='load'); pg.wait_for_function('window.__enter&&window.__IM&&window.__IM()', timeout=120000); pg.wait_for_timeout(3000)
            pg.evaluate('window.__enter()'); pg.wait_for_timeout(4000)
            pg.evaluate("document.getElementById('selOk').click()"); pg.wait_for_timeout(3000)
            pg.wait_for_function('!window.__arr().on', timeout=120000, polling=500); pg.wait_for_timeout(1500)
            for st in STYLES:
                pg.evaluate("s=>{const b=document.querySelector('button[data-k=style][data-v='+s+']');b&&b.click()}", st); pg.wait_for_timeout(2500)
                got = pg.evaluate('window.__rigInfo().style')
                stray = pg.evaluate(FLAT)
                try:
                    pg.evaluate('window.__fly([0,1.2,3.6],[0,3,-1.5])'); pg.wait_for_timeout(2500)
                    cdp = pg.context.new_cdp_session(pg)
                    open(os.path.join(OUT, f'{TAG}-{st}.png'), 'wb').write(base64.b64decode(cdp.send('Page.captureScreenshot', {'format': 'png'})['data'])); cdp.detach()
                except Exception as e: print('SHOT FAILED', st, str(e)[:80], flush=True)
                ok = got == st and not stray
                bad += not ok
                print(('PASS ' if ok else 'FAIL ') + f'ceiling-{st}-only-its-own-fittings', json.dumps(stray) if stray else ('' if got == st else f'style did not switch (got {got})'), flush=True)
            if errs: bad += 1; print('FAIL page error', errs[:3])
        finally: b.close()
finally: srv.shutdown()
print('CEILING-STRAY', 'FAIL' if bad else 'PASS'); sys.exit(1 if bad else 0)

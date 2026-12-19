# How late is "This device" in a real browser? (Lloyd 2026-12-19 "It's not on time at all")
#   python tests/live_page.py <site dir> <out dir> [git ref]      with a ref, the page and director/ come from that commit
# One tab plays a known-beat track. The garage tab captures that tab's sound through the real share-audio path, and its ceiling is
# read every frame. Both clocks are wall time; the sound's time is when it leaves the speakers.
import functools, http.server, json, os, socketserver, subprocess, sys, threading
from playwright.sync_api import sync_playwright
SITE, OUT = os.path.abspath(sys.argv[1]), sys.argv[2]; REF = sys.argv[3] if len(sys.argv) > 3 else None
os.makedirs(OUT, exist_ok=True)
MAKE = """const {track,RATE}=await import('./tests/live-track.mjs');const {writeFileSync}=await import('node:fs');
const {pcm,truth}=track({bpm:124,story:[['groove',8],['drop',8]]});const b=Buffer.alloc(44+pcm.length*2);
b.write('RIFF',0);b.writeUInt32LE(36+pcm.length*2,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(RATE,24);b.writeUInt32LE(RATE*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(pcm.length*2,40);
pcm.forEach((v,i)=>b.writeInt16LE(Math.round(32767*Math.max(-1,Math.min(1,v))),44+i*2));writeFileSync(process.argv[1]+'/live-track.wav',b);writeFileSync(process.argv[1]+'/live-truth.json',JSON.stringify(truth))"""
subprocess.run(['node', '--input-type=module', '-e', MAKE, OUT], cwd=SITE, check=True)
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        p = self.path.split('?')[0].lstrip('/'); body = None
        if p == 'player.html': body, ct = b'<!doctype html><title>LIVETRACK</title><body>track', 'text/html'
        elif p == 'live-track.wav': body, ct = open(f'{OUT}/live-track.wav', 'rb').read(), 'audio/wav'
        elif REF and (p == 'index.html' or p.startswith('director/')):
            r = subprocess.run(['git', 'show', f'{REF}:{p}'], cwd=SITE, capture_output=True)
            if r.returncode == 0: body, ct = r.stdout, 'text/html' if p.endswith('html') else 'text/javascript'
        if body is None: return super().do_GET()
        self.send_response(200); self.send_header('content-type', ct); self.send_header('content-length', str(len(body))); self.end_headers(); self.wfile.write(body)
S = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(H, directory=SITE)); S.daemon_threads = True
threading.Thread(target=S.serve_forever, daemon=True).start(); BASE = f'http://127.0.0.1:{S.server_address[1]}/'
try:
    with sync_playwright() as pw:
        br = pw.chromium.launch(channel='chrome', headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required',
            '--auto-select-tab-capture-source-by-title=LIVETRACK', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'])
        ctx = br.new_context(viewport={'width': 1100, 'height': 700}); play = ctx.new_page(); play.goto(BASE + 'player.html')
        pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200])); pg.on('console', lambda m: errs.append(m.text[:200]) if 'Director Live' in m.text else None)
        pg.goto(BASE + 'index.html?nopeople', wait_until='load', timeout=90000); pg.wait_for_function('!!(window.__enter&&window.__carObj)', timeout=90000); pg.wait_for_timeout(1500)
        pg.evaluate("__enter('garage')"); pg.wait_for_selector('#selOk', state='visible', timeout=90000); pg.wait_for_timeout(1000); pg.evaluate("document.querySelector('#selOk').click()"); pg.wait_for_function('!!__carObj()', timeout=90000); pg.wait_for_timeout(2500)
        pg.evaluate("""()=>{const b=document.querySelector('#musDev');b.click()}"""); pg.wait_for_function("window.__mu.on&&window.__mu.kind==='dev'", timeout=30000)
        play.evaluate("""async()=>{const ac=window.ac=new AudioContext();const b=await ac.decodeAudioData(await (await fetch('live-track.wav')).arrayBuffer());const s=ac.createBufferSource();s.buffer=b;s.connect(ac.destination);window.t0=ac.currentTime+.3;s.start(window.t0)}""")
        pg.evaluate("""()=>{const L=window.__lit=[],o={setRGB(r,g,b){o.v=Math.max(r,g,b)}};const go=()=>{const m=window.__mu;if(m.show){let s=0;for(let y=0;y<17;y++)for(let x=0;x<22;x++){m.show.pix((x+.5)/11-1,(y+.5)/8.5-1,0,0,o);s+=o.v}L.push([performance.timeOrigin+performance.now(),s/374])}requestAnimationFrame(go)};go()}""")
        marks = []
        for _ in range(10):
            play.wait_for_timeout(3000)
            marks.append(play.evaluate("(()=>{const q=ac.getOutputTimestamp();return performance.timeOrigin+q.performanceTime-1000*(q.contextTime-t0)})()"))
        pg.screenshot(path=f'{OUT}/live-page-{REF and "old" or "new"}.png')
        res = dict(start=sorted(marks)[len(marks)//2], light=pg.evaluate('__lit'), status=pg.evaluate("window.__mu.show&&window.__mu.show.status()"), outLat=pg.evaluate('window.__mu.ac.outputLatency'), lead=pg.evaluate('(window.__mu.show.info().lead)||null'), errs=errs)
        br.close()
finally: S.shutdown()
json.dump(res, open(f'{OUT}/live-page-{REF and "old" or "new"}.json', 'w'))
CALC = """const {lateness}=await import('./tests/live-lateness.mjs');const fs=await import('node:fs');const r=JSON.parse(fs.readFileSync(process.argv[1])),T=JSON.parse(fs.readFileSync(process.argv[2]));
const light=r.light.map(([t,v])=>[(t-r.start)/1000+.020,v]);                         // a drawn frame reaches the eye about 20 ms later
const l=lateness(light,T.kick,{from:8,to:30}),f=x=>Number.isFinite(x)?x.toFixed(0):'-';
console.log(JSON.stringify({kicks:l.n,seen:l.hit,medianMs:f(l.median),p10:f(l.p10),p90:f(l.p90),within35:Math.round(100*l.onTime)+'%',frames:light.length,status:r.status,lead:r.lead,outLat:r.outLat,errs:r.errs}))"""
print(subprocess.run(['node', '--input-type=module', '-e', CALC, f'{OUT}/live-page-{REF and "old" or "new"}.json', f'{OUT}/live-truth.json'], cwd=SITE, capture_output=True, text=True, check=True).stdout)

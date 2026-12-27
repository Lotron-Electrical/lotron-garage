# Photo mode must not turn one impossible pixel into a dark square (found 2026-12-27: a 124 px square by the default car's rear wheel).
#   python tests/photo_no_dark_square.py <site dir>      about 10 s, no ray tracing: runs the photo's own two filter programs on a made picture
# The tracer can return a little negative light for one sample. The smoothing weighs neighbours by (a - b) / (a + b): with a negative sum the
# weight explodes and that one pixel is painted over everything the filter reaches, 62 px each way.
#   1 spread   one pixel of negative light changes nothing further than 2 px away by more than a tenth
#   2 light    a picture without such a pixel comes out as bright as it went in
import functools, http.server, os, re, socketserver, sys, threading
from playwright.sync_api import sync_playwright
SITE = sys.argv[1]
MAP = re.search(r'<script type="importmap">.*?</script>', open(os.path.join(SITE, 'index.html'), encoding='utf-8').read(), re.S).group(0)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        p = self.path.split('?')[0]
        if p == '/t.html': b, t = f'<!doctype html>{MAP}'.encode(), 'text/html'
        elif p == '/photo/photo.js': b, t = open(os.path.join(SITE, 'photo', 'photo.js'), 'rb').read() + b'\nexport { FF_FRAG, DN_ATROUS };', 'text/javascript'
        elif p == '/favicon.ico': b, t = b'', 'image/x-icon'
        else: return super().do_GET()
        self.send_response(200); self.send_header('Content-Type', t); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
HTTP = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=SITE)); HTTP.daemon_threads = True
threading.Thread(target=HTTP.serve_forever, daemon=True).start()
RUN = """async neg=>{const T=await import('three'),{FullScreenQuad}=await import('three/addons/postprocessing/Pass.js'),{FF_FRAG,DN_ATROUS}=await import('/photo/photo.js');
  const W=200,H=200,R=new T.WebGLRenderer(),V='varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';R.autoClear=false;
  if(!R.getContext().getExtension('EXT_color_buffer_float'))throw new Error('no float pictures here');
  const tex=f=>{const d=new Float32Array(W*H*4);for(let i=0;i<W*H;i++)d.set(f(i),i*4);const t=new T.DataTexture(d,W,H,T.RGBAFormat,T.FloatType);t.needsUpdate=true;return t};
  const rt=()=>new T.WebGLRenderTarget(W,H,{type:T.HalfFloatType,minFilter:T.NearestFilter,magFilter:T.NearestFilter}),px=new T.Vector2(1/W,1/H),mid=100*W+100;
  const light=i=>.02+.004*Math.sin(i*12.9898),pic=tex(i=>{const l=i===mid&&neg?neg:light(i);return [l,l,l,1]}),guide=tex(()=>[0,0,1,3]),white=tex(()=>[1,1,1,1]);
  const m=(fragmentShader,u)=>new T.ShaderMaterial({uniforms:u,vertexShader:V,fragmentShader,depthTest:false,depthWrite:false});
  const ff=m(FF_FRAG,{map:{value:pic},alb:{value:white},px:{value:px}}),at=m(DN_ATROUS,{col:{value:null},gd:{value:guide},px:{value:px},stepW:{value:1},phiL:{value:1}});
  const a=[rt(),rt()],f=rt(),fq=new FullScreenQuad(ff),aq=new FullScreenQuad(at);R.setRenderTarget(f);fq.render(R);let src=f;
  for(let i=0;i<5;i++){at.uniforms.col.value=src.texture;at.uniforms.stepW.value=1<<i;at.uniforms.phiL.value=1.3*Math.pow(.55,i);R.setRenderTarget(a[i&1]);aq.render(R);src=a[i&1]}
  const o=new Uint16Array(W*H*4);R.readRenderTargetPixels(src,0,0,W,H,o);let odd=0,sum=0;
  for(let i=0;i<W*H;i++){const v=T.DataUtils.fromHalfFloat(o[i*4]),far=Math.max(Math.abs(i%W-100),Math.abs(Math.floor(i/W)-100))>2;if(far&&!(Math.abs(v-.02)<.006))odd++;sum+=isFinite(v)?v:0}
  return {odd,mean:sum/W/H}}"""
fails = []
def check(n, ok, d):
    print(('PASS ' if ok else 'FAIL ') + n + ': ' + d, flush=True)
    if not ok: fails.append(n)
with sync_playwright() as p:
    br = p.chromium.launch(channel='chrome', headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'], timeout=60000)
    pg = br.new_page(); pg.set_default_timeout(60000); pg.on('pageerror', lambda e: print('page error', str(e)[:300], flush=True)); pg.on('console', lambda m: m.type == 'error' and print('console', m.text[:300], flush=True)); pg.goto(f'http://127.0.0.1:{HTTP.server_address[1]}/t.html')
    r = [pg.evaluate(RUN, v) for v in (0, -.05, -.3, -5)]
    for v, x in zip((-.05, -.3, -5), r[1:]): check(f'1 spread {v}', x['odd'] == 0, f"{x['odd']} pixels of 40000 changed away from it")
    check('2 light', r[0]['odd'] == 0 and abs(r[0]['mean'] - .02) < .0005, f"mean {r[0]['mean']:.4f} for 0.0200 in, {r[0]['odd']} pixels off")
    br.close()
print('RESULT', 'FAIL ' + ', '.join(fails) if fails else 'ALL PASS', flush=True); os._exit(1 if fails else 0)

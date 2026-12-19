# Floor flicker keep-test (Lloyd 2026-12-19 "Reflections flickering", then "The floor reflection was still flickering" after the every-frame redraw).
# The earlier test counted mirror redraws; it passed while his eye still saw flicker, because flicker is temporal shimmer of the floor's own
# pixels when the camera moves slightly, not a missed redraw. This measures that shimmer frame by frame.
#   python tests/floor_flicker.py <site dir> <out dir> [tag] [variants]    (LIVE_URL=<page> tests the published page)
# At S25 Ultra size (412x915 touch, device pixel ratio 3, which the page caps at 1.5), a held view with ceiling dots and floor together, a static
# light pattern (so only the camera moves), the camera swaying 2 cm and back over 120 frames, deterministic per frame. Every frame the floor's
# pixels are read right after the draw. Flicker = how far each floor pixel sits from the average of its neighbours in time (second difference),
# as a share of the floor's brightness. A smooth floor under a smooth sway scores near 0; shimmer scores high.
#   1 steady   flicker of the floor region <= FMAX (variant 'base' = the page as it is)
# Variants (applied in the page before measuring): base, nonormal (no floor bump/roughness maps), noflake (no fleck map), mirrorfull (reflection
# drawn at full screen size), mirrormip (reflection with mipmaps), nomirror (reference).
import functools, http.server, os, socketserver, sys, threading
import numpy as np
from playwright.sync_api import sync_playwright
SITE, OUT = sys.argv[1], sys.argv[2]; TAG = sys.argv[3] if len(sys.argv) > 3 else 'run'
VARIANTS = (sys.argv[4] if len(sys.argv) > 4 else 'base').split(',')
FMAX = float(os.environ.get('FMAX', 0.03))
os.makedirs(OUT, exist_ok=True)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
HTTP = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=SITE)); HTTP.daemon_threads = True
threading.Thread(target=HTTP.serve_forever, daemon=True).start()
URL = os.environ.get('LIVE_URL') or f'http://127.0.0.1:{HTTP.server_address[1]}/index.html'
fails = []
def check(n, ok, d):
    print(('PASS ' if ok else 'FAIL ') + n + ': ' + d, flush=True)
    if not ok: fails.append(n)
DYNSHOW = """()=>{let n=0;window.__pixSrc=(arr,ds,t,B)=>{n++;const k=.55+.4*Math.sin(n/40*Math.PI);for(let i=0;i<ds.length;i++){const a=i%2;arr[i*3]=(a?.9:.1)*B*k;arr[i*3+1]=(a?.1:.5)*B*k;arr[i*3+2]=(a?.9:.2)*B*k}return true}}"""
STATIC = """()=>{window.__pixSrc=(arr,ds,t,B)=>{for(let i=0;i<ds.length;i++){const a=i%2;arr[i*3]=(a?.9:.1)*B;arr[i*3+1]=(a?.1:.5)*B;arr[i*3+2]=(a?.9:.2)*B}return true}}"""
HOLD = """()=>{const C=__C,p=C.position.clone(),q=C.quaternion.clone(),rr=__R.render;window.__sw={n:0,on:false,on2:false};
  __R.render=function(s,c,...a){if(c===C){const w=window.__sw,k=w.on?Math.sin(w.n/120*2*Math.PI)*(window.__still?0:.02):0;C.position.set(p.x+k,p.y,p.z);C.quaternion.copy(q);C.updateMatrixWorld(true);if(w.on)w.n++}return rr.call(this,s,c,...a)}}"""
VAR = {
 'base': "()=>{}",
 'normalmapoff': "()=>{__S.traverse(x=>{if(x.material&&x.material.polygonOffset&&x.geometry&&x.geometry.type==='PlaneGeometry'){x.material.normalMap=null;x.material.needsUpdate=true}})}",
 'roughmapoff': "()=>{__S.traverse(x=>{if(x.material&&x.material.polygonOffset&&x.geometry&&x.geometry.type==='PlaneGeometry'){x.material.roughnessMap=null;x.material.needsUpdate=true}})}",
 'nonormal': "()=>{__S.traverse(x=>{if(x.material&&x.material.polygonOffset&&x.geometry&&x.geometry.type==='PlaneGeometry'){x.material.normalMap=null;x.material.roughnessMap=null;x.material.needsUpdate=true}})}",
 'noflake': "()=>{__S.traverse(x=>{if(x.material&&x.material.polygonOffset&&x.geometry&&x.geometry.type==='PlaneGeometry'){x.material.map=null;x.material.color.setHex(0x0e0e10);x.material.needsUpdate=true}})}",
 'mirrorfull': "()=>{__S.traverse(o=>{if(o.isReflector&&Math.abs(o.rotation.x+Math.PI/2)<1e-3){const t=o.getRenderTarget();t.setSize(Math.round(innerWidth*Math.min(devicePixelRatio,1.5)),Math.round(innerHeight*Math.min(devicePixelRatio,1.5)))}})}",
 'mirrormip': "()=>{__S.traverse(o=>{if(o.isReflector&&Math.abs(o.rotation.x+Math.PI/2)<1e-3){const t=o.getRenderTarget();t.texture.generateMipmaps=true;t.texture.minFilter=__THREE.LinearMipmapLinearFilter;t.texture.needsUpdate=true}})}",
 'nohaze': "()=>{__haze(0)}",
 'listflat': "()=>{const o=[];const B=new __THREE.Box3();__S.traverse(x=>{if(x.isMesh&&x.geometry){B.setFromObject(x);const sz=B.getSize(new __THREE.Vector3());if(B.max.y<0.08&&B.min.y>-0.08&&sz.x>1&&sz.z>1)o.push((x.name||x.geometry.type)+' y='+B.max.y.toFixed(4)+' size='+sz.x.toFixed(1)+'x'+sz.z.toFixed(1)+' vis='+x.visible+' mat='+(x.material&&x.material.type)+' tr='+(x.material&&x.material.transparent))}});window.__flat=o}",
 'hideground': "()=>{const B=new __THREE.Box3();__S.traverse(x=>{if(x.isMesh&&x.geometry){B.setFromObject(x);const z=B.getSize(new __THREE.Vector3());if(z.x>50&&z.x<100&&B.max.y<0.08&&B.min.y>-0.08&&x.material&&x.material.type==='MeshBasicMaterial')x.visible=false}})}",
 'hideslab': "()=>{const B=new __THREE.Box3();__S.traverse(x=>{if(x.isMesh&&x.geometry){B.setFromObject(x);const z=B.getSize(new __THREE.Vector3());if(z.x>10&&z.x<20&&B.max.y<0.08&&B.min.y>-0.08&&x.material&&x.material.type==='MeshBasicMaterial')x.visible=false}})}",
 'nomirror': "()=>{__S.traverse(o=>{if(o.isReflector&&Math.abs(o.rotation.x+Math.PI/2)<1e-3)o.visible=false})}",
 'opaque': "()=>{__S.traverse(x=>{if(x.material&&x.material.polygonOffset&&x.geometry&&x.geometry.type==='PlaneGeometry'){x.material.opacity=1;x.material.transparent=false;x.material.needsUpdate=true}})}",
}
# after every frame's draw: read a floor patch and a ceiling patch from the screen buffer (valid until the frame is presented)
READ = """(n)=>new Promise(res=>{const gl=__R.getContext(),W=gl.drawingBufferWidth,H=gl.drawingBufferHeight,fx=Math.round(W*.62),fy=Math.round(H*.05),fw=Math.round(W*.2),fh=Math.round(H*.06);
  const w=window.__sw;w.n=0;w.on=true;let mir=null;__S.traverse(o=>{if(o.isReflector&&Math.abs(o.rotation.x+Math.PI/2)<1e-3&&!mir)mir=o});const mt=mir.getRenderTarget();let dr=0,tot=0;const rr0=__R.render;const seq=[];__R.render=function(...a){tot++;const isM=this.getRenderTarget()===mt;if(isM)dr++;if(seq.length<400)seq.push((isM?'M':(this.getRenderTarget()?'T':'S'))+(mir.visible?'v':'h')+(a[0]===__S?'s':'o'));return rr0.apply(this,a)};window.__seq=seq;const dser=[],tser=[];const mlev=[];const mb=new Uint8Array(mt.width*mt.height*4);const lights=[];__S.traverse(o=>{if(o.isLight)lights.push(o)});const lser=lights.map(()=>[]);const meshes=[];__S.traverse(o=>{if(o.isMesh)meshes.push(o)});const mser=meshes.map(()=>[]);let prev=[],k=0,s2=0,sum=0,cnt=0,cs=0;const ser=[];const cv=document.createElement('canvas');cv.width=206;cv.height=458;const cx=cv.getContext('2d');const pics=[];const len=fw*fh*4;
  const f=()=>{const b=new Uint8Array(len);gl.readPixels(fx,fy,fw,fh,gl.RGBA,gl.UNSIGNED_BYTE,b);prev.push(b);if(prev.length>3)prev.shift();{let q=0;for(let i=0;i<len;i+=4)q+=b[i]+b[i+1]+b[i+2];ser.push(+(q/(len/4*3)).toFixed(2));if(pics.length<30){cx.drawImage(__R.domElement,0,0,206,458);pics.push(cv.toDataURL('image/jpeg',.7))}{const T=mt.texture.type,w2=Math.min(mt.width,128),h2=Math.min(mt.height,128),x0=Math.round(mt.width*.4),y0=Math.round(mt.height*.55);const B=T===1016?new Uint16Array(w2*h2*4):(T===1015?new Float32Array(w2*h2*4):new Uint8Array(w2*h2*4));
 try{__R.readRenderTargetPixels(mt,x0,y0,w2,h2,B)}catch(e){};let q=0;for(let i=0;i<B.length;i+=4){const h=B[i],e=(h>>10)&31,m=h&1023;q+=T===1016?(e===0?m/1024*6.1e-5:Math.pow(2,e-15)*(1+m/1024)):B[i]}mlev.push(Math.round(q*1000/(w2*h2))/1000)}
dser.push(dr);tser.push(tot);dr=0;tot=0;lights.forEach((l,j)=>lser[j].push(+l.intensity.toFixed(4)));meshes.forEach((m,j)=>{let v=m.visible;for(let p=m.parent;p&&v;p=p.parent)v=v&&p.visible;const mt=m.material&&!Array.isArray(m.material)?m.material:null;mser[j].push((v?1:0)+'|'+(mt?+(mt.opacity||0).toFixed(3):'')+'|'+m.position.y.toFixed(3))})}
    if(prev.length===3){const a=prev[0],m=prev[1],c=prev[2];for(let i=0;i<len;i++){if(i%4===3)continue;s2+=Math.abs(m[i]-(a[i]+c[i])/2);sum+=m[i];cnt++}}
    k++;if(k<n)requestAnimationFrame(f);else{w.on=false;__R.render=rr0;res({seq:window.__seq,mlev,pics,mnames:meshes.map(m=>m.name+'/'+(m.geometry&&m.geometry.type)+'/'+(m.material&&m.material.name||'')),mser,lnames:lights.map(l=>l.type+':'+(l.name||'')),lser,dser,tser,W,H,flicker:s2/Math.max(1,sum),mean:sum/Math.max(1,cnt),ser})}};requestAnimationFrame(f)})"""
def flicker(frames):
    a = np.array(frames, dtype=float)   # frames x (fw*fh*3)
    s2 = np.abs(a[1:-1] - (a[:-2] + a[2:]) / 2)
    return float(s2.mean() / max(1.0, a.mean()))
try:
    with sync_playwright() as pw:
        br = pw.chromium.launch(channel='chrome', headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
        res = {}; errs = []
        for v in VARIANTS:   # each variant in its own fresh page: the first seconds after entering are part of what is measured
            ctx = br.new_context(viewport={'width': 412, 'height': 915}, is_mobile=True, has_touch=True, device_scale_factor=3)
            pg = ctx.new_page()
            pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
            pg.goto(URL + ('&' if '?' in URL else '?') + 'nopeople', wait_until='load', timeout=90000); pg.wait_for_function('!!(window.__enter&&window.__carObj)', timeout=90000); pg.wait_for_timeout(2000)
            pg.evaluate("__enter('garage')"); pg.wait_for_selector('#selOk', state='visible', timeout=90000); pg.wait_for_timeout(1500); pg.evaluate("document.querySelector('#selOk').click()")
            pg.wait_for_function('!!__carObj()', timeout=90000); pg.wait_for_timeout(4000)
            pg.evaluate(DYNSHOW if os.environ.get('DYN') else STATIC); pg.evaluate(HOLD); pg.evaluate('window.__still=' + ('true' if (os.environ.get('DYN') or os.environ.get('STILL')) else 'false'))
            pg.wait_for_timeout(int(float(os.environ.get('WAIT', 0)) * 1000))
            if v != 'base': pg.evaluate(VAR[v])
            pg.wait_for_timeout(1500)
            if os.environ.get('WINDOWS'):
                for wi in range(int(os.environ['WINDOWS'])):
                    t0 = pg.evaluate('performance.now()'); dw = pg.evaluate(READ, 120); t1 = pg.evaluate('performance.now()')
                    print(f"WINDOW {wi}: flicker {dw['flicker']:.4f} fps {120000/(t1-t0):.0f} levels {min(dw['ser']):.1f}..{max(dw['ser']):.1f}", flush=True)
            d = pg.evaluate(READ, 120); res[v] = d['flicker']
            print(f"VARIANT {v}: flicker {res[v]:.4f} (floor patch mean level {d['mean']:.1f} of 255)", flush=True)
            for nm, ls in zip(d['lnames'], d['lser']):
                if max(ls) - min(ls) > 1e-3: print('LIGHT VARIES', nm, 'min', min(ls), 'max', max(ls), 'first30', ls[:30], flush=True)
            for nm, ms in zip(d['mnames'], d['mser']):
                if len(set(ms)) > 1: print('MESH VARIES', nm, sorted(set(ms))[:4], flush=True)
            if os.environ.get('PICS'):
                import base64, io
                from PIL import Image
                ims = [Image.open(io.BytesIO(base64.b64decode(u.split(',', 1)[1]))) for u in d['pics']]
                W, H = ims[0].size; sheet = Image.new('RGB', (W * 10, H * 3))
                for i, im in enumerate(ims): sheet.paste(im, ((i % 10) * W, (i // 10) * H))
                sheet.save(f'{OUT}/flicker_frames_{TAG}.png'); print('LEVELS', d['ser'][:30], flush=True); print('MIRRORTEX', d['mlev'][:40], flush=True)
            if v == 'listflat': print('FLAT', pg.evaluate('window.__flat'), flush=True)
            if os.environ.get('SERIES'): print('SERIES', v, d['ser'][:40], flush=True)
            ctx.close()
        if 'base' in res: check('1 steady', res['base'] <= FMAX, f"the floor's frame-by-frame shimmer is {res['base']:.4f} of its brightness under a 2 cm sway (needs <= {FMAX})")
        check('0 errors', not errs, str(errs[:2]))
        br.close()
finally:
    HTTP.shutdown()
print('FAILS: ' + ','.join(fails) if fails else 'ALL PASS'); sys.exit(1 if fails else 0)

# Keep-test for Lloyd 2026-12-20: "There is a white glowing rectangle at the back of the Skyline can you remove that", "the number plate should say
# Lotron", "Same for any other cars same number plate", "Black number plate with white text would be better. Also it needs to look like a real number plate".
#   python -u tests/rear_plate.py <site dir> <out dir> [tag]     about a minute, on a graphics card; a rear picture of every car lands in <out dir>
# Checks, on every car in the picker, in the real page:
#   skyline-no-white-light   no part at the Skyline's tail glows white (the model's own reversing light, Material.005, did)
#   skyline-reverse-light-off  that light is still on the car, as a grey ribbed lens of its own that is not lit and not body paint (Lloyd 2026-12-20 16:42: "we don't need to completely remove it then. Just have it off"); skyline-reverse-light-stays-off: nor while the car's other lamps are on
#   plate-<n>                one LOTRON plate, 372 x 134 mm (Skyline 286 x 103, the width of its recess), centred, upright way round, facing back, the model's own plate gone, neither Skyline bumper light covered, nothing of the car in front of it, no more than 3 cm off the car behind it at its nearest and 5 cm over most of it (cars with a closed panel there)
#   same-plate-everywhere    every car wears the one same mesh and materials; black plate, white letters and rim
#   plate-quiet              letters and rim have no glow of their own and are at most half white (Lloyd 2026-12-20 16:43: "They just stand out a bit too much. Could we make them less bright/loud?")
#   plate-rides-with-a-copy  the car parked in the garage and the cars in the other bays carry it
import base64, functools, http.server, json, os, socketserver, sys, threading
from playwright.sync_api import sync_playwright
SITE, OUT = sys.argv[1], sys.argv[2]; TAG = sys.argv[3] if len(sys.argv) > 3 else 'run'; os.makedirs(OUT, exist_ok=True)
HOOK = b"window.__T={THREE,LIB,loadEntry,R,pvS,bays,libCache};window.__camPos="
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        if self.path.split('?')[0] == '/index.html':
            b = open(os.path.join(SITE, 'index.html'), 'rb').read().replace(b'window.__camPos=', HOOK, 1)
            self.send_response(200); self.send_header('Content-Type', 'text/html'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b); return
        super().do_GET()
Q.extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.mjs': 'text/javascript'}
H = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=SITE)); H.daemon_threads = True; threading.Thread(target=H.serve_forever, daemon=True).start()
fails = []; OPEN_BACK = ('SVJ', 'Senna', 'Formula')   # an opening behind the plate, so it is held along an edge instead: something within 4 cm behind it on the left and on the right
def check(n, ok, d):
    print(('PASS ' if ok else 'FAIL ') + n + ': ' + str(d)[:300], flush=True)
    if not ok: fails.append(n)
CAR = """async i=>{const {THREE,LIB,loadEntry,R,pvS}=__T,V=THREE.Vector3,e=LIB[i],o=(await loadEntry(e)).clone(true),g=new THREE.Group();g.add(o);
 const sz=new THREE.Box3().setFromObject(o).getSize(new V());if(sz.x>sz.z)o.rotation.y+=Math.PI/2;g.updateMatrixWorld(true);   // turned as the page turns a model that is long in x: the tail looks along +z
 const b=new THREE.Box3().setFromObject(o),c=b.getCenter(new V()),pl=[],rest=[],white=[];let lo=1e9;const v=new V(),k=new V(),hub=[];
 o.traverse(m=>{if(m.name==='__wheel'){m.getWorldScale(k);lo=Math.min(lo,m.getWorldPosition(v).y-m.userData.r*k.y);hub.push(v.x)}if(!m.isMesh||m.name==='contactSh')return;if(m.name==='lotronPlate'){pl.push(m);return}rest.push(m);
   const z=new THREE.Box3().setFromObject(m).getCenter(new V()).z;for(const a of [].concat(m.material)){const q=a.emissive;if(q&&z>c.z+1.5&&Math.min(q.r,q.g,q.b)*a.emissiveIntensity>.5&&!a.emissiveMap)white.push(m.name+'/'+a.name)}});
 const lens=[];if(/R34/.test(e.name))o.traverse(m=>{if(m.name!=='Object_37')return;const a=m.material,bx=new THREE.Box3().setFromObject(m).getSize(new V());lens.push({shown:m.visible&&!(a.transparent&&a.opacity<.5),w:bx.x,col:a.color.toArray(),glow:Math.max(a.emissive.r,a.emissive.g,a.emissive.b)*a.emissiveIntensity,ribs:!!a.map&&!!m.geometry.attributes.uv,paint:a===__paint()})});
 const r={name:e.name,n:pl.length,white,lens};
 if(pl.length){const p=pl[0],pb=new THREE.Box3().setFromBufferAttribute(p.geometry.attributes.position).getSize(new V()).multiply(p.getWorldScale(new V())),q=p.getWorldQuaternion(new THREE.Quaternion()),nz=new V(0,0,1).applyQuaternion(q),up=new V(0,1,0).applyQuaternion(q),x=new V(1,0,0).applyQuaternion(q),at=p.getWorldPosition(new V()),rc=new THREE.Raycaster();
  let front=0,gap=9;const gs=[],held=[0,0];/* the car's middle: between its wheels, or on the Skyline between its two bumper lights (its model's wheels sit 16 mm to one side) */const lb=new THREE.Box3();if(/R34/.test(e.name))for(const m of rest)if(/^Object_3[78]$/.test(m.name))lb.expandByObject(m);const mid0=lb.isEmpty()?(Math.min(...hub)+Math.max(...hub))/2:(lb.min.x+lb.max.x)/2;rc.far=3;const both=rest.map(m=>[m,m.material]);const ds=new Map();   // look at both sides of every face
  for(const m of rest)m.material=[].concat(m.material).length>1?m.material.map(()=>new THREE.MeshBasicMaterial({side:2})):new THREE.MeshBasicMaterial({side:2});
  for(let X=-.18;X<.181;X+=.02)for(let Y=-.06;Y<.061;Y+=.02){const s=at.clone().addScaledVector(x,X*pb.x/.372).addScaledVector(up,Y*pb.x/.372);
   rc.set(s.clone().addScaledVector(nz,.004),nz);if(rc.intersectObjects(rest,false).length)front++;rc.set(s,nz.clone().negate());const h=rc.intersectObjects(rest,false)[0];gs.push(h?h.distance:9);if(h&&h.distance<.04)held[p.worldToLocal(h.point.clone()).x<0?0:1]++;if(h)gap=Math.min(gap,h.distance)}
  both.forEach(([m,a])=>m.material=a);
  let own=0,lap=0;const re=(e.plate||[])[3],iv=p.matrixWorld.clone().invert();if(re)for(const m of rest){if(!re.test([].concat(m.material).map(a=>a.name).join()+' '+m.name))continue;const P=m.geometry.attributes.position,I=m.geometry.index,N=I?I.count:P.count;
   for(let t=0;t<N;t+=3){v.set(0,0,0);for(let j=0;j<3;j++)v.add(k.fromBufferAttribute(P,I?I.getX(t+j):t+j));v.multiplyScalar(1/3).applyMatrix4(m.matrixWorld).applyMatrix4(iv);if(Math.abs(v.x)<.3&&v.y>-.1&&v.y<.065&&Math.abs(v.z)<.1)own++}}
  if(/R34/.test(e.name)){const ps=[p];let n=0;for(const m of rest)if(/^Object_3[78]$/.test(m.name)){const P=m.geometry.attributes.position,zf=new THREE.Box3().setFromObject(m).max.z-.03;for(let t=0;t<P.count;t++){if(v.fromBufferAttribute(P,t).applyMatrix4(m.matrixWorld).z<zf)continue;/* the lens itself, not the lamp's sides buried in the bumper */n++;rc.set(v.clone(),new V(0,0,1));if(rc.intersectObjects(ps,false).length)lap++}}lap=n?lap/n:1}
  Object.assign(r,{own,lap,w:pb.x,h:pb.y,held,mid:gs.sort((a,b)=>a-b)[gs.length>>1],off:at.x-mid0,y:at.y-lo,back:nz.z,up:up.y,right:x.x,front,gap,id:p.geometry.uuid+[].concat(p.material).map(a=>a.uuid).join(),cols:[].concat(p.material).map(a=>a.color.r),glow:[].concat(p.material).map(a=>Math.max(a.emissive.r,a.emissive.g,a.emissive.b)*a.emissiveIntensity)})}
 const keep=pvS.children.map(a=>[a,a.visible]);pvS.children.forEach(a=>{let l=0;a.traverse(q=>{if(q.isLight)l=1});if(!l)a.visible=false});const lt=new THREE.HemisphereLight(0xffffff,0xbbbbbb,9),W=720,Hh=480,rt=new THREE.WebGLRenderTarget(W,Hh,{samples:4,colorSpace:THREE.SRGBColorSpace}),cam=new THREE.PerspectiveCamera(18,W/Hh,.05,60);
 pvS.add(g,lt);cam.position.set(c.x+1.2,lo+1,c.z+6.5);cam.lookAt(c.x,lo+.62,c.z+2);const pr=R.getRenderTarget(),px=new Uint8Array(W*Hh*4);R.setRenderTarget(rt);R.clear();R.render(pvS,cam);R.readRenderTargetPixels(rt,0,0,W,Hh,px);R.setRenderTarget(pr);
 const cv=document.createElement('canvas');cv.width=W;cv.height=Hh;const cx=cv.getContext('2d'),im=cx.createImageData(W,Hh);for(let y=0;y<Hh;y++)im.data.set(px.subarray((Hh-1-y)*W*4,(Hh-y)*W*4),y*W*4);for(let q=3;q<im.data.length;q+=4)im.data[q]=255;cx.putImageData(im,0,0);
 pvS.remove(g,lt);keep.forEach(([a,s])=>a.visible=s);rt.dispose();r.png=cv.toDataURL('image/png').split(',')[1];return r}"""
with sync_playwright() as p:
    br = p.chromium.launch(headless=True, args=['--use-angle=d3d11', '--enable-gpu-rasterization', '--ignore-gpu-blocklist']); pg = br.new_page(viewport={'width': 390, 'height': 844}); pg.set_default_timeout(120000); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:200])); pg.goto(f'http://127.0.0.1:{H.server_address[1]}/index.html', wait_until='load'); pg.wait_for_function('!!(window.__T&&window.__enter)')
    cars = []
    for i in range(pg.evaluate('__T.LIB.length')):
        r = pg.evaluate(CAR, i); open(os.path.join(OUT, f'{TAG}-{i:02d}.png'), 'wb').write(base64.b64decode(r.pop('png'))); cars.append(r); name = r['name'].encode('ascii', 'ignore').decode()
        if 'R34' in name: check('skyline-no-white-light', not r['white'], r['white'] or 'nothing at the tail glows white')
        if 'R34' in name:
            l = r['lens'][0] if len(r['lens']) == 1 else None; lo, hi = (min(l['col']), max(l['col'])) if l else (0, 0)
            check('skyline-reverse-light-off', bool(l) and l['shown'] and l['w'] > .1 and not l['paint'] and l['ribs'] and l['glow'] == 0 and .1 < lo and hi < .5 and hi - lo < .03, l or 'the light is not on the car')
        k = .769 if 'R34' in name else 1
        ok = r['n'] == 1 and abs(r['w'] - .372 * k) < .001 and abs(r['h'] - .134 * k) < .001 and abs(r['off']) < .012 and r['back'] > .85 and r['up'] > .85 and r['right'] > .99 and not r['front'] and r['gap'] < .03 and (r['mid'] < .05 or (any(n in name for n in OPEN_BACK) and min(r['held']) >= 5)) and not r['own'] and r['lap'] < .05
        check(f'plate-{i}', ok, f'{name}: ' + ('no plate' if not r['n'] else f"{r['n']} plate {r['w']*1000:.0f} x {r['h']*1000:.0f} mm, centre {r['y']*1000:.0f} mm up, {r['off']*1000:.0f} off centre, {r['gap']*1000:.0f} mm off the car at its nearest, {r['mid']*1000:.0f} mm at the middle of all spots, held at {r['held'][0]} spots left and {r['held'][1]} right, {r['front']} of 133 spots covered, {r['own']} faces of the model's own plate left, {r['lap']*100:.0f}% of the bumper lights behind it"))
    w = [r for r in cars if r['n']]; check('same-plate-everywhere', len(w) == len(cars) and len({r['id'] for r in w}) == 1 and w[0]['cols'][0] < .02 and w[0]['cols'][1] >= .35, f"{len(w)} of {len(cars)} cars, {len({r['id'] for r in w})} design(s), colours {w[0]['cols'] if w else None}")
    check('plate-quiet', bool(w) and all(max(r['glow']) == 0 and r['cols'][1] <= .5 for r in w), {'glow': w[0]['glow'], 'colour': w[0]['cols']} if w else 'no plate')
    pg.evaluate("__enter('garage')"); pg.wait_for_selector('#selOk', state='visible'); pg.evaluate("document.querySelector('#selOk').click()"); pg.wait_for_function('!!__carObj()'); pg.evaluate("()=>{const b=[...document.querySelectorAll('[data-k=size]')].sort((a,b)=>parseFloat(b.dataset.v)-parseFloat(a.dataset.v))[0];b.click();__cars(3)}"); pg.wait_for_function('__T.bays.children.length===2')
    n = pg.evaluate("()=>{const f=o=>{let n=0;o.traverse(m=>{if(m.name==='lotronPlate'&&m.visible)n++});return n};return [f(__carObj()),...__T.bays.children.map(f)]}")
    check('plate-rides-with-a-copy', len(n) == 3 and all(k == 1 for k in n), f'plates on the parked car and the other bays: {n}'); 
    pg.evaluate("()=>__showCar('Nissan Skyline GT-R R34')"); pg.wait_for_function("()=>{let k=0;__carObj().traverse(m=>{if(m.name==='Object_37')k=1});return k}"); pg.evaluate("__lampOn(true)"); pg.wait_for_function('__arr().lamp>.95&&__arr().lamps>0')
    on = pg.evaluate("()=>{const r={};__carObj().traverse(m=>{if(/^Object_(37|30)$/.test(m.name))r[m.name]=Math.max(m.material.emissive.r,m.material.emissive.g,m.material.emissive.b)*m.material.emissiveIntensity});return r}")
    check('skyline-reverse-light-stays-off', on.get('Object_37') == 0 and on.get('Object_30', 0) > .5, f'with the tail lights on, glow: {on}')
    check('no-page-errors', not errs, errs[:2]); br.close()
H.shutdown(); print('RESULT', 'FAIL ' + ', '.join(fails) if fails else 'ALL PASS'); sys.exit(1 if fails else 0)

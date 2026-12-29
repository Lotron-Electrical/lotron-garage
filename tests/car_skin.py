# Car realism keep-test (Lloyd 2026-12-22 17:08 "The car looks plastic, not realistic"; the 2026-12-25 reel's twelve graphics terms).
# Goes red if the car goes back to one flat gloss per part, tyres and trim shine like paint again, or the gaps stop going dark.
#
#   python tests/car_skin.py <site dir>      (serves the folder itself on a free port, stops it itself)
#   Run it under hwq: hwq run --gb 4 -- python -u tests/car_skin.py .
#
# Checks, in the real page at phone size (390x844, touch, headless Chrome, GPU on), on the first car in the picker:
#   1 occ       Every visible car part carries the baked gap shadow, one byte a point.
#   2 gaps      Points under the car are shut off far more than points on top of it (which stay open).
#   3 matt      Tyre rubber and black trim reflect at 1.0, not 1.4; paint and glass keep 1.4.
#   4 shader    Paint, matt and untouched parts each compile to their own shader, and Three.js reports no shader error.
#   5 leaf      The plant leaves use the shader that lets light through.
#  19 baked     The shade comes from the car's own file (cars/*.shade), with nothing worked out on the visit. (Every car's file against the page's own answer: cars/shade.py --check.)
#  18 helper    A car with no file, with another car's file or with one cut short, is shaded on a helper thread, not on the page (that made the other cars much slower to get ready), the same as on the page.
#  20 square    No reflected light on paint, glass or chrome is brighter than 5, and one under it is not dimmed (twice the light, twice the reflection; glass only when the first car has see-through glass, the hypercar has none), or it blooms into a square on the roof edge (Murcielago, 2026-12-29).
#  17 glow      A downlight's reflection stays under the brightness where it blooms into a white square.
#  16 rubber    A tyre is rubber, not black metal, whatever its file says and whether or not it carries a picture (Mustang 61 % metal, Skyline 42 %: no tread showed).
#  15 lights    While the reflection is drawn each ceiling light has about a third of its real brightness (not capped at screen white), and is put back after.
#                Measured over 48 moments on two cars: .32 to .43 in colour, up to .65 in a near white flash, where the lamps reach their limit before the picture does. At the lamps' own limit (45) the share may drop to .2: .30 seen 2026-12-29.
#  14 ceiling   The lamp panel that stands in for the ceiling lights the car but is not mirrored in it: that was the flat pale sheet on every upper surface.
#  13 stray     Shade read past its ends (hair-thin triangles) gives the same picture as no shade, not white pixels.
#  12 tread     Rubber keeps at least half its reflection in a gap, or a tyre turns into a flat black disc.
#  11 chrome    Bright metal (wheel spokes) keeps its whole reflection: the gap shade is not taken off it. Rendered for real on a ball of the page's own spoke metal, as pure white metal, so only the reflection counts: its dull colour may go dark in a gap.
#  10 blotches  On the car's finely modelled body a point's shade is that of the points around it (the 6 cm blocks it is worked out on do not show).
#   9 panels    Facing directions stored 25 degrees off a panel are put back on it, its 90 degree edge stays crisp, no point moves; a part that was right is left alone, and so is a smooth one modelled over small lumps, wherever in the list the lumpy triangles are.
#   8 lowcoat   The clear coat is not made duller towards the floor: road dirt was never one of the twelve terms.
#   7 wheel     A wheel's shade is the same all the way round, so no dark patch turns with it.
#   6 size      The baked shadow changes no measurement: the car's box has the same length, width and height as its source model.
# Resource cost: one headless Chrome for about a minute. Failure modes: no GPU: Chrome draws in software, slower, same result; no network: Three.js cannot load and it exits 1.
import functools, http.server, socketserver, sys, threading, os
from playwright.sync_api import sync_playwright
SITE = sys.argv[1]; bad = 0
def check(name, ok, info=''):
    global bad; bad += not ok; print('PASS' if ok else 'FAIL', name, info, flush=True)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        if self.path.split('?')[0] != '/index.html': return super().do_GET()
        b = open(os.path.join(SITE, 'index.html'), 'rb').read(); b = b.replace(b'window.__camPos=', b'window.__T={R,pltM,skinOf,carOcc,get shadeAway(){return typeof shadeAway=="undefined"?null:shadeAway},get state(){return state},panel,diffU,LX,DOT_R,get IM(){return IM}};window.__camPos=', 1)
        self.send_response(200); self.send_header('Content-Type', 'text/html'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
    def copyfile(self, a, b):
        try: super().copyfile(a, b)
        except ConnectionError: pass          # the page dropped a download it no longer needs
Q.extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.mjs': 'text/javascript'}
H = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=SITE)); H.daemon_threads = True; threading.Thread(target=H.serve_forever, daemon=True).start()
with sync_playwright() as p:
    br = p.chromium.launch(headless=True, args=['--use-angle=d3d11', '--ignore-gpu-blocklist'])
    try:
        pg = br.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, device_scale_factor=2).new_page(); pg.set_default_timeout(120000); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:300])); pg.on('console', lambda m: errs.append(m.text[:300]) if m.type == 'error' and 'THREE' in m.text else None)
        pg.goto(f'http://127.0.0.1:{H.server_address[1]}/index.html'); pg.wait_for_function('!!(window.__T&&window.__enter)'); pg.evaluate("__enter('garage')")
        pg.wait_for_selector('#selOk', state='visible'); pg.wait_for_function('!!__carObj()'); pg.wait_for_timeout(1500); pg.evaluate("document.querySelector('#selOk').click()"); pg.wait_for_timeout(4000)
        r = pg.evaluate("""()=>{const c=__carObj(),src=c.userData.src,v=new __THREE.Vector3(),box=o=>new __THREE.Box3().setFromObject(o).getSize(new __THREE.Vector3()).toArray();
          let parts=0,baked=0,bytes=true;const hi=[],lo=[],env={};const bb=new __THREE.Box3().setFromObject(src||c),h=bb.max.y-bb.min.y;
          (src||c).traverse(o=>{if(!o.isMesh||o.isSkinnedMesh||!o.visible||!o.geometry.attributes.normal||[].concat(o.material).every(m=>m.isMeshBasicMaterial))return;parts++;const a=o.geometry.attributes.occ;
            [].concat(o.material).forEach(m=>{if(m.isMeshStandardMaterial)env[m.name||m.type]=[m.envMapIntensity,m.userData.skin||null,m.customProgramCacheKey().split('|').pop()]});
            if(!a)return;baked++;bytes=bytes&&a.array instanceof Uint8Array&&a.normalized;const q=o.geometry.attributes.position,n=o.geometry.attributes.normal,nm=new __THREE.Matrix3().getNormalMatrix(o.matrixWorld);
            for(let i=0;i<q.count;i+=7){v.fromBufferAttribute(q,i).applyMatrix4(o.matrixWorld);const y=(v.y-bb.min.y)/h,ny=v.fromBufferAttribute(n,i).applyMatrix3(nm).normalize().y;if(y>.85&&ny>.7)hi.push(a.getX(i));if(y<.25&&ny<-.7)lo.push(a.getX(i))}});
          const mid=a=>a.sort((x,y)=>x-y)[a.length>>1];return {parts,baked,bytes,hi:mid(hi),lo:mid(lo),env,ring:(()=>{let worst=0,seen=0;(src||c).traverse(g=>{if(g.name!=='__wheel')return;g.updateWorldMatrix(true,true);const o0=g.getWorldPosition(new __THREE.Vector3()),ax=new __THREE.Vector3().fromArray(g.userData.ax).transformDirection((src||c).matrixWorld);g.traverse(o=>{const a=o.isMesh&&o.geometry.attributes.occ;if(!a)return;const S={},q=o.geometry.attributes.position;for(let i=0;i<q.count;i++){v.fromBufferAttribute(q,i).applyMatrix4(o.matrixWorld).sub(o0);const d=v.dot(ax),k=Math.round(v.addScaledVector(ax,-d).length()/.03)*1000+Math.round(d/.03),e=S[k]||(S[k]=[1,0]);e[0]=Math.min(e[0],a.getX(i));e[1]=Math.max(e[1],a.getX(i))}seen++;for(const e of Object.values(S))worst=Math.max(worst,e[1]-e[0])})});return {worst,seen}})(),leaf:__T.pltM.leaf.customProgramCacheKey(),a:box(src||c),src:!!src}}""")
        check('occ', r['parts'] > 0 and r['baked'] == r['parts'] and r['bytes'], '%d of %d parts' % (r['baked'], r['parts']))
        check('gaps', (r['lo'] or 0) > .45 and (1 if r['hi'] is None else r['hi']) < .15, 'under %s, on top %s' % (r['lo'], r['hi']))
        e = r['env']; tyre = [v for k, v in e.items() if 'tyre' in k.lower() or 'tire' in k.lower() or 'rubber' in k.lower()]; glass = [v for k, v in e.items() if 'glass' in k.lower()]
        check('matt', bool(tyre) and all(v[0] == 1 for v in tyre) and all(v[0] == 1.4 for v in glass), str(tyre))
        check('shader', {v[1] for v in e.values()} >= {'paint', 'as-is'} | ({'rubber'} if tyre else set()) and all(v[2] == 'bp-' + str(v[1]) for v in e.values()) and not errs, str(errs[:2]))
        coat = pg.evaluate("()=>{const R=__T.R,g=R.getContext();return R.info.programs.map(x=>g.getShaderSource(x.fragmentShader)).flatMap(t=>t.split('\\n').filter(l=>/clearcoatRoughness=min/.test(l)&&/skM/.test(l)))}")
        check('lowcoat', bool(coat) and not any('vBpWorld' in l for l in coat), '%d paint shaders' % len(coat))
        d = pg.evaluate("""async()=>{const src=await(await fetch('index.html')).text(),i=src.indexOf('async function panelDirs'),T=__THREE;if(i<0)return null;const f=new Function('THREE','breathe',src.slice(i,src.indexOf('// Ambient occlusion for a car:'))+';return panelDirs')(T,()=>null);
          const run=async(bent,lumpy)=>{const g=lumpy?new T.SphereGeometry(1,40,30):new T.BoxGeometry(1,1,1,6,6,6),m=new T.Mesh(g,new T.MeshStandardMaterial()),N=g.attributes.normal,true0=N.array.slice(),p0=g.attributes.position.array.slice(),v=new T.Vector3(),x=new T.Vector3(1,.3,.2).normalize();m.material.userData.skin='paint';
            if(bent)for(let i=0;i<N.count;i++){v.fromBufferAttribute(N,i).applyAxisAngle(x,(i%2?1:-1)*25*Math.PI/180);N.setXYZ(i,v.x,v.y,v.z)}
            if(lumpy){const p=g.attributes.position;for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i);const k=1+(lumpy>1?v.y<-.5?0:.06:.03)*Math.sin(v.x*40)*Math.sin(v.y*37)*Math.sin(v.z*43);p.setXYZ(i,v.x*k,v.y*k,v.z*k)}p0.set(p.array);if(lumpy>1){const A=[],B=[],q=g.index.array;for(let i=0;i<q.length;i+=3){const t=[q[i],q[i+1],q[i+2]];(t.every(z=>p.getY(z)<-.62)?A:B).push(t)}g.setIndex(A.flatMap((t,i)=>B[2*i+1]?[...t,...B[2*i],...B[2*i+1]]:[]))}}const r=new T.Group();r.add(m);await f(r);const A=g.attributes.normal;let w=1;for(let i=0;i<A.count;i++)w=Math.min(w,A.getX(i)*true0[i*3]+A.getY(i)*true0[i*3+1]+A.getZ(i)*true0[i*3+2]);
            return {deg:Math.acos(Math.min(1,w))*180/Math.PI,same:A===N,still:p0.every((q,i)=>q===g.attributes.position.array[i])}};return [await run(true),await run(false),await run(false,1),await run(false,2)]}""")
        check('panels', bool(d) and d[0]['deg'] < .1 and not d[0]['same'] and d[1]['same'] and d[2]['same'] and d[3]['same'] and all(q['still'] for q in d), str(d))
        j = pg.evaluate("""()=>{const D=[],v=new __THREE.Vector3(),w=new __THREE.Vector3();__carObj().traverse(o=>{const g=o.geometry,a=g&&g.attributes.occ,ix=g&&g.index;if(!a||g.attributes.position.count<15000)return;const p=g.attributes.position,n=ix?ix.count:p.count,at=i=>ix?ix.getX(i):i,S=new Map();
          for(let i=0;i<n;i++){const x=at(i),y=at(i%3===2?i-2:i+1);if(v.fromBufferAttribute(p,x).applyMatrix4(o.matrixWorld).distanceTo(w.fromBufferAttribute(p,y).applyMatrix4(o.matrixWorld))<.05){const e=S.get(x)||[0,0];e[0]+=a.getX(y);e[1]++;S.set(x,e)}}
          for(const [x,e] of S)if(e[1]>=4)D.push(Math.abs(a.getX(x)-e[0]/e[1]))});D.sort((a,b)=>a-b);return D.length?[D.length,+D[D.length*.95|0].toFixed(3)]:null}""")
        check('blotches', bool(j) and j[0] > 500 and j[1] < .03, 'points, and how far the worst twentieth stand off their neighbours: %s' % j)   # 3 in 100 is about the least step of light an eye picks out
        c = pg.evaluate("""()=>{const T=__THREE,{R}=__T,ball=(ok,rub)=>{let m=null;__carObj().traverse(o=>{if(!m&&o.isMesh)for(const k of [].concat(o.material))if(k.envMap&&!k.transparent&&ok(k))m=k});if(!m)return null;
          const shot=v=>{const g=new T.SphereGeometry(.5,32,24),n=g.attributes.position.count;g.setAttribute('occ',v<0?new T.BufferAttribute(new Float32Array(n).fill(v),1):new T.BufferAttribute(new Uint8Array(n).fill(v),1,true));const s=new T.Scene();s.add(new T.Mesh(g,m));const c=new T.PerspectiveCamera(50,1,.1,10);c.position.z=1.6;const t=new T.WebGLRenderTarget(64,64),b=new Uint8Array(64*64*4),was=R.getRenderTarget();R.setRenderTarget(t);R.render(s,c);R.readRenderTargetPixels(t,0,0,64,64,b);R.setRenderTarget(was);let q=0;for(let i=0;i<b.length;i+=4)q+=b[i]+b[i+1]+b[i+2];g.dispose();t.dispose();return q};
          const k=m.metalness,h=m.color.clone();m.metalness=1;const bare=rub&&m.userData.skin==='rubber';m.color.set(bare?0:0xffffff);const si=m.specularIntensity,ei=m.envMapIntensity;if(bare)m.envMapIntensity=30;const ref=v=>{const a=shot(v);if(!bare)return a;m.specularIntensity=0;const b=shot(v);m.specularIntensity=si;return a-b},r={open:ref(0),shut:ref(200),past:ref(-4),metal:k,rough:m.roughness};m.envMapIntensity=ei;m.metalness=k;m.color.copy(h);return r};return [ball(k=>k.userData.skin==='as-is'&&k.metalness>=.5&&k.roughness<.35),ball(k=>/matt|rubber/.test(k.userData.skin)&&/tyre|tire|rubber/i.test(k.name),1)]}""")
        c, u = c; check('stray', bool(u) and u['open'] > 0 and abs(u['past'] - u['open']) < .02 * u['open'], str(u)); check('tread', bool(u) and u['open'] > 0 and u['shut'] > .5 * u['open'], str(u)); check('chrome', bool(c) and c['open'] > 0 and c['shut'] > .98 * c['open'], str(c))
        w = pg.evaluate("""()=>{const T=__THREE,{R,skinOf,panel,LX,DOT_R}=__T,find=k=>{let m=null;__carObj().traverse(o=>{if(!m&&o.isMesh)for(const x of [].concat(o.material))if(x.userData.skin===k&&x.envMap&&!x.transparent)m=x});return m};
          const look=(m,prep,back)=>{prep();const g=new T.SphereGeometry(.5,32,24),n=g.attributes.position.count;g.setAttribute('occ',new T.BufferAttribute(new Uint8Array(n),1,true));const s=new T.Scene(),l=new T.RectAreaLight(0xffffff,3,4,4);l.position.set(0,2,0);l.lookAt(0,0,0);s.add(l,new T.Mesh(g,m));const c=new T.PerspectiveCamera(50,1,.1,10);c.position.set(0,1,1.4);c.lookAt(0,0,0);const t=new T.WebGLRenderTarget(64,64),b=new Uint8Array(64*64*4),was=R.getRenderTarget();R.setRenderTarget(t);R.render(s,c);R.readRenderTargetPixels(t,0,0,64,64,b);R.setRenderTarget(was);let q=0;for(let i=0;i<b.length;i+=4)q+=b[i]+b[i+1]+b[i+2];g.dispose();t.dispose();back();return q};
          const p=find('paint'),e=p.envMapIntensity,k=p.metalness,cc=p.color.clone(),sheet=look(p,()=>{p.envMapIntensity=0;p.metalness=1},()=>{p.envMapIntensity=e;p.metalness=k}),
            dull=look(p,()=>{p.envMapIntensity=0;p.metalness=0;p.color.set(0xffffff)},()=>{p.envMapIntensity=e;p.metalness=k;p.color.copy(cc)});
          const u=find('rubber'),um=u&&u.metalness,uc=u&&u.color.clone(),tyre=u&&[0,1].map(v=>look(u,()=>{u.metalness=v;u.color.set(0);u.envMapIntensity=0},()=>{u.metalness=um;u.color.copy(uc);u.envMapIntensity=1}));
          const a=__T.IM.instanceColor.array;let q=0;for(let i=0;i<__T.IM.count;i++)q+=.2126*a[i*3]+.7152*a[i*3+1]+.0722*a[i*3+2];
          return {sheet,dull,tyre,mapped:skinOf({name:'Tire',map:{},metalnessMap:{},metalness:.42,roughness:1,color:{r:.5,g:.5,b:.5},userData:{}}),led:window.__led?__led():1,after:__T.diffU.value,share:(window.__led?__led():1)*q*Math.PI*DOT_R*DOT_R/(panel.intensity*panel.width*panel.height)}}""")
        check('ceiling', w['dull'] > 0 and w['sheet'] < .02 * w['dull'], 'the lamp panel mirrored in pure metal paint %s, lighting white paint %s' % (w['sheet'], w['dull']))
        check('lights', w['led'] > 5 and (.2 if w['led'] >= 45 else .3) < w['share'] < .75 and w['after'] <= 1, 'times brighter in the reflection %.1f, share of the real light %.2f, back to %s' % (w['led'], w['share'], w['after']))
        dl = pg.evaluate("()=>{const s=__T.state,k=s.style;s.style='downlights';const v=window.__led?__led():1;s.style=k;return v}"); check('glow', 1 < dl <= 5, 'a downlight is %.0f times brighter in the reflection' % dl)
        sq = pg.evaluate("""()=>{const T=__THREE,{R}=__T,find=f=>{let m=null;__carObj().traverse(o=>{if(!m&&o.isMesh)for(const x of [].concat(o.material))if(x.isMeshStandardMaterial&&x.envMap&&f(x))m=x});return m};
          const g=new T.SphereGeometry(.5,32,24),n=g.attributes.position.count;g.setAttribute('occ',new T.BufferAttribute(new Uint8Array(n),1,true));const c=new T.PerspectiveCamera(50,1,.1,10);c.position.set(0,1,1.4);c.lookAt(0,0,0);
          const t=new T.WebGLRenderTarget(64,64,{type:T.FloatType}),b=new Float32Array(64*64*4),was=R.getRenderTarget(),out={};
          for(const [k,m] of [['paint',find(x=>x.userData.skin==='paint'&&!x.transparent)],['glass',find(x=>x.transparent&&x.roughness<.35)],['chrome',find(x=>x.userData.skin==='as-is'&&!x.transparent&&x.metalness>=.5&&x.roughness<.35)]]){if(!m)continue;
            const s=new T.Scene();s.add(new T.Mesh(g,m));const e=m.envMapIntensity,k0=m.metalness,h=m.color.clone();m.metalness=1;m.color.set(0xffffff);
            const top=q=>{m.envMapIntensity=e*q;R.setRenderTarget(t);R.setClearColor(0,0);R.clear();R.render(s,c);R.readRenderTargetPixels(t,0,0,64,64,b);let v=0;for(let i=0;i<b.length;i++)if(i%4<3)v=Math.max(v,b[i]);return +v.toFixed(3)};
            const low=e<=0?0:.02;out[k]={dim:top(low),twice:top(2*low),strong:top(3000)};m.envMapIntensity=e;m.metalness=k0;m.color.copy(h)}
          R.setRenderTarget(was);g.dispose();t.dispose();return out}"""); check('square', 'paint' in sq and 'chrome' in sq and all(1 < v['strong'] <= 6 and (v['dim'] < .02 or abs(v['twice'] / v['dim'] - 2) < .1) for v in sq.values()), 'brightest point on a ball of each: %s' % sq)
        hp = pg.evaluate("""async()=>{const h=window.__shade||{helper:0,page:0},src=__carObj().userData.src||__carObj(),gs=new Map();src.traverse(m=>{if(m.isMesh&&m.geometry.attributes.occ)gs.set(m.geometry,[m.geometry.attributes.occ,m.geometry.attributes.normal,m.geometry.userData.dirs])});
          // the same car standing still, worked out both ways from the same start
          const clear=()=>{for(const [g,k] of gs){g.deleteAttribute('occ');g.setAttribute('normal',k[1]);delete g.userData.dirs}};clear();const d=__T.shadeAway?await __T.shadeAway(src):null,H=new Map();if(d)d.geos.forEach((g,i)=>H.set(g,d.o[i]));
          clear();await __T.carOcc(src);let off=0,n=0,none=0;for(const [g,k] of gs){const a=H.get(g),b=g.attributes.occ;if(!a||!a.occ||!b||a.dirs!==g.userData.dirs)none++;else for(let i=0;i<b.count;i++){n++;if(a.occ[i]!==b.array[i])off++}
            g.setAttribute('occ',k[0]);g.setAttribute('normal',k[1]);g.userData.dirs=k[2]}return {file:h.file,helper:h.helper,page:h.page,why:h.why,parts:gs.size,none,n,off}}""")
        check('baked', (hp.get('file') or 0) > 0 and hp['helper'] == 0 and hp['page'] == 0, str(hp))
        wrong = open(os.path.join(SITE, 'cars', 'hypercar-concept.shade'), 'rb').read() if os.path.exists(os.path.join(SITE, 'cars', 'hypercar-concept.shade')) else b''
        q2 = br.new_page(); q2.set_default_timeout(90000); q2.route('**/cars/formula-single-seater.shade', lambda q: q.fulfill(status=404)); q2.route('**/cars/delorean-dmc-12.shade', lambda q: q.fulfill(status=200, body=wrong))
        import gzip; full = os.path.join(SITE, 'cars', 'koenigsegg-jesko-attack.shade'); cut = gzip.compress(gzip.decompress(open(full, 'rb').read())[:-500]) if wrong else b''; q2.route('**/cars/koenigsegg-jesko-attack.shade', lambda q: q.fulfill(status=200, body=cut))
        LOAD = "async()=>{const r=[];for(const n of ['Formula','DeLorean','Koenigsegg']){const c=await __loadEntry(__LIB().find(e=>e.name.startsWith(n)));let k=0;c.traverse(o=>{if(o.isMesh&&o.geometry.attributes.occ)k++});r.push([k,(window.__shade||{}).why])}return {r,shade:window.__shade||{}}}"
        q2.goto(pg.url); q2.wait_for_function('!!(window.__loadEntry&&window.__LIB)'); fb, ok = q2.evaluate(LOAD), pg.evaluate(LOAD); q2.close()   # with their files spoilt, and as shipped
        check('fallback', fb['shade'].get('helper') == 3 and fb['shade'].get('page') == 0 and ok['shade'].get('helper') == 0 and [x[0] for x in fb['r']] == [x[0] for x in ok['r']] and min(x[0] for x in ok['r']) > 9, f'spoilt {fb}, as shipped {ok}')
        check('helper', hp['page'] == 0 and hp['n'] > 10000 and hp['none'] == 0 and hp['off'] == 0, str(hp))
        check('rubber', bool(w['tyre']) and w['tyre'][0] > 500 and w['tyre'][0] == w['tyre'][1] and w['mapped'] == 'rubber', 'lit as rubber, as metal %s; a tyre with a picture on it is %s' % (w['tyre'], w['mapped']))
        check('leaf', r['leaf'] == 'leaf-through')
        check('wheel', r['ring']['seen'] >= 4 and r['ring']['worst'] < .03, str(r['ring']))   # over 4 wheels; edges of a ring may round either way
        check('size', all(x > 0 for x in r['a']) and 3 < max(r['a']) < 6.5, str([round(x, 3) for x in r['a']]))
    finally: br.close(); H.shutdown()
sys.exit(1 if bad else 0)

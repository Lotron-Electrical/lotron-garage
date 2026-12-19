# Keep-test: the lights on the walls are the ceiling's own fittings, and the garage plant is put together like a plant.
# Lloyd 2026-12-19 21:34 "the lights on the walls should be pixel dots too when they are dots. Right now the wall dots are different";
# 21:34 "the diffusers are supposed to be either opal white or smokey black"; 21:35 "the plant leaves should be attached to the stems
# properly"; "also the plant should have proper soil".
#
#   hwq run --gb 3 -- python -u tests/wall_plant.py <site dir> <out dir> [tag] [plant|rules|shots]   (no part = all; the parts stand alone, run them side by side)
#
# Real page, phone size (390x844, touch, headless Chrome). Everything is read off the built scene with no hook of the feature itself, so
# it runs (and fails) on the page as it was before. Pictures are saved for a human.
import functools, http.server, os, socketserver, sys, threading
from playwright.sync_api import sync_playwright
SITE, OUT = sys.argv[1], sys.argv[2]; TAG = sys.argv[3] if len(sys.argv) > 3 else 'run'; PART = sys.argv[4] if len(sys.argv) > 4 else 'all'; os.makedirs(OUT, exist_ok=True)
HOOK = (b"window.__camTo=(p,t)=>{posT.fromArray(p);C.position.copy(posT);camV.set(0,0,0);vel.set(0,0,0);aimAt(posT,new THREE.Vector3(...t));"
        b"yaw=yawT;pitch=pitchT;finalT=null;GLD=null};window.__S=S;window.__ceilIM=()=>IM;window.__sv=()=>svDesign();window.__ld=d=>svBuild(d);window.__camPos=")

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        if self.path.split('?')[0] in ('/', '/index.html'):
            b = open(os.path.join(SITE, 'index.html'), 'rb').read().replace(b'window.__camPos=', HOOK, 1)
            self.send_response(200); self.send_header('Content-Type', 'text/html'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b); return
        return super().do_GET()
HTTP = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=SITE)); HTTP.daemon_threads = True
threading.Thread(target=HTTP.serve_forever, daemon=True).start()
fails = []

def check(n, ok, d):
    print(('PASS ' if ok else 'FAIL ') + n + ': ' + d, flush=True)
    if not ok: fails.append(n)

# every lit mesh on the walls next to the ceiling's: the same material, the same shape, mounting face on the wall, dome into the room
WALL = """() => {const T=__THREE,I=__ceilIM(),r=__rigInfo(),n=__wall().n;let W=null;__S.traverse(o=>{if(o.isInstancedMesh&&o!==I&&o.instanceColor&&o.count===n&&(!W||o.name==='wallLights'))W=o});
  if(!W)return null;window.__WL=W;const m=new T.Matrix4(),v=new T.Vector3(),c=new T.Vector3(),p=W.geometry.attributes.position,b=W.geometry.attributes.pxBody;let gap=0,into=1,tips=0;
  for(let k=0;k<n;k+=Math.max(1,Math.floor(n/60))){W.getMatrixAt(k,m);let dmin=9,tip=null,far=-1;
    c.setFromMatrixPosition(m);const sx=r.GW/2-Math.abs(c.x),sz=r.GD/2-Math.abs(c.z),side=sx<sz;
    for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i).applyMatrix4(m);const d=side?r.GW/2-Math.abs(v.x):r.GD/2-Math.abs(v.z);if(d<dmin)dmin=d;if(d>far){far=d;tip=b?b.getX(i):null}}
    gap=Math.max(gap,Math.abs(dmin));if(tip!==0)into=0;tips=Math.max(tips,far)}
  let hw=null;__S.traverse(o=>{if(/^wall(Cables|Channel)$/.test(o.name))hw={name:o.name,n:o.count,col:(o.material.userData.photoMat||o.material).color.getHex(),shade:o.geometry.attributes.color?Math.max(...o.geometry.attributes.color.array.slice(0,72)):null}});
  return {n,sameMat:W.material===I.material,verts:p.count,ceilVerts:I.geometry.attributes.position.count,col:W.material.color.getHex(),gap:+gap.toFixed(4),into,tip:+tips.toFixed(4),hw}}"""
# the plant, as triangles: what a look straight down into the pot meets first; how rough it is; whether each leaf joins on to something that joins on to a cane in the soil
PLANT = """() => {const T=__THREE,out=[];__S.updateMatrixWorld(true);__S.traverse(g=>{if(g.name!=='plant')return;const ms=[];g.traverse(o=>{if(o.isMesh)ms.push(o)});
  const leaf=ms.find(m=>m.material.map),rest=ms.filter(m=>m!==leaf),rc=new T.Raycaster(),c=new T.Vector3().setFromMatrixPosition(g.matrixWorld);
  const hits=[];for(let i=0;i<90;i++){const r=.17*Math.sqrt((i+.5)/90),a=i*2.39996;rc.set(new T.Vector3(c.x+Math.cos(a)*r,1,c.z+Math.sin(a)*r),new T.Vector3(0,-1,0));const h=rc.intersectObjects(rest,false)[0];
    if(h){const q=h.object.material.color,col=h.object.geometry.attributes.color;hits.push({y:h.point.y,pot:h.object.geometry.type==='CylinderGeometry'||h.object.name==='pot',tone:col?col.getX(h.face.a):q.r})}}
  const ys=hits.map(h=>h.y),tones=new Set(hits.map(h=>h.tone.toFixed(3)));
  const p=leaf.geometry.attributes.position,ix=leaf.geometry.index,key=new Map(),id=[];for(let i=0;i<p.count;i++){const k=[p.getX(i),p.getY(i),p.getZ(i)].map(v=>Math.round(v*5000)).join();if(!key.has(k))key.set(k,key.size);id.push(key.get(k))}
  const up=[...Array(key.size).keys()],f=x=>{while(up[x]!==x)x=up[x]=up[up[x]];return x};for(let i=0;i<ix.count;i+=3){const a=f(id[ix.getX(i)]);up[f(id[ix.getX(i+1)])]=a;up[f(id[ix.getX(i+2)])]=f(a)}
  const parts=new Map();for(let i=0;i<p.count;i++){const r=f(id[i]);if(!parts.has(r))parts.set(r,[]);parts.get(r).push([p.getX(i),p.getY(i),p.getZ(i)])}
  const L=[...parts.values()].map(v=>({v,y:Math.min(...v.map(q=>q[1])),ok:false}));L.forEach(q=>{q.ok=q.y<=.48});   // rooted: it goes into the soil
  const near=(A,B)=>{let m=9;for(const a of A.v)for(const b of B.v){const d=Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);if(d<m)m=d}return m};
  let worst=0;const todo=L.filter(q=>!q.ok);for(let go=true;go;){go=false;for(const q of todo)if(!q.ok)for(const r of L)if(r.ok&&near(q,r)<=.0115){q.ok=true;go=true;break}}
  for(const q of todo)if(!q.ok)worst=Math.max(worst,Math.min(...L.filter(r=>r!==q).map(r=>near(q,r))));
  const tri=[],uv=leaf.geometry.attributes.uv,P3=i=>new T.Vector3().fromBufferAttribute(p,i);for(let i=0;i<ix.count;i+=3){const q=[0,1,2].map(k=>ix.getX(i+k));if(uv.getX(q[0])<.88)tri.push(q.map(P3))}
  let pierced=0;const H=new T.Vector3(),ray=new T.Ray();for(const part of L.filter(q=>q.y<=.48)){const lv=[...new Set(part.v.map(q=>q[1].toFixed(3)))].map(Number).sort((a,b)=>a-b),cen=[];   // the cane's middle line, height by height
    for(let y=lv[0];y<lv[lv.length-1]-.03;y+=.03){const s=part.v.filter(q=>Math.abs(q[1]-y)<.07);if(!s.length)continue;let wx=0,wz=0,w=0;for(const q of s){const k=1/(.004+Math.abs(q[1]-y));wx+=q[0]*k;wz+=q[2]*k;w+=k}cen.push(new T.Vector3(wx/w,y,wz/w))}
    for(let i=1;i<cen.length;i++){const d=cen[i].clone().sub(cen[i-1]),len=d.length();ray.set(cen[i-1],d.normalize());for(const t of tri)if(ray.intersectTriangle(t[0],t[1],t[2],false,H)&&H.distanceTo(cen[i-1])<len){pierced++;break}}}
  // a stalk must begin as a point hidden inside a cane, never as a cut end lying on it
  let cut=0,st=0;const canes=L.filter(q=>q.y<=.48);{const uvU=i=>uv.getX(i),seen=new Set();for(let i=0;i<ix.count;i++){const q=ix.getX(i);if(Math.abs(uvU(q)-.9)<1e-4&&uv.getY(q)<1e-6)seen.add(q)}
    const ids=[...seen].sort((a,b)=>a-b);for(let i=0;i<ids.length;){const g=[ids[i]];while(ids[i+1]===ids[i]+1){g.push(ids[++i])}i++;st++;
      const c=g.reduce((v,q)=>v.add(P3(q)),new T.Vector3()).multiplyScalar(1/g.length),r=Math.max(...g.map(q=>P3(q).distanceTo(c)));if(r>.0015)cut++}}
  out.push({pierced,cut,st,parts:L.length,rooted:L.filter(q=>q.y<=.48).length,loose:todo.filter(q=>!q.ok).length,worst:+(worst*1000).toFixed(1),onPot:hits.filter(h=>h.pot).length,hits:hits.length,relief:+((Math.max(...ys)-Math.min(...ys))*1000).toFixed(1),tones:tones.size,verts:p.count})});return out}"""

def look(pg, name, eye, target, fov, off=0, wait=1500):
    # off: every pixel of the ceiling and the walls dark, under a soft even work light
    pg.evaluate("""([e,t,f,off])=>{__C.fov=f;__C.updateProjectionMatrix();__camTo(e,t);window.__pixSrc=off?(a=>{a.fill(0);if(window.__WL)__WL.instanceColor.array.fill(0);return true}):null;
      let L=__S.getObjectByName('soft');if(L)__S.remove(L);if(off){L=new __THREE.Group();L.add(new __THREE.HemisphereLight(0xffffff,0xffffff,off));for(let i=0;i<9;i++){const d=new __THREE.DirectionalLight(0xffffff,off*.012);d.position.set(e[0]-t[0]+.9+.09*(i%3-1),e[1]-t[1]+.9,e[2]-t[2]-.7+.09*(Math.floor(i/3)-1));L.add(d)}L.name='soft';__S.add(L)}}""", [eye, target, fov, off])
    pg.wait_for_timeout(wait); pg.evaluate("([e,t])=>__camTo(e,t)", [eye, target]); pg.wait_for_timeout(250); pg.screenshot(path=os.path.join(OUT, f'{TAG}-{name}.png'))

with sync_playwright() as p:
    br = p.chromium.launch(args=['--use-angle=d3d11', '--enable-gpu-rasterization', '--ignore-gpu-blocklist'])
    pg = br.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, device_scale_factor=2).new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text[:300]) if m.type == 'error' and 'shader' in m.text.lower() else None)
    pg.goto(f'http://127.0.0.1:{HTTP.server_address[1]}/index.html?nopeople', wait_until='load', timeout=90000)
    pg.wait_for_function('!!(window.__enter&&window.__carObj&&window.__camTo)', timeout=90000); pg.wait_for_timeout(2000)
    pg.evaluate("__enter('garage')"); pg.wait_for_selector('#selOk', state='visible', timeout=90000); pg.wait_for_timeout(1500)
    pg.evaluate("document.querySelector('#selOk').click()"); pg.wait_for_function('!!__carObj()', timeout=90000); pg.wait_for_timeout(3000)
    click = lambda s: (pg.evaluate("s=>document.querySelector(s).click()", s), pg.wait_for_timeout(400))
    def plant():
        pls = pg.evaluate(PLANT)
        check('plant-leaves-attached', len(pls) == 2 and all(q['rooted'] >= 1 and q['loose'] == 0 for q in pls), f"{[(q['parts'], q['rooted'], q['loose'], q['worst']) for q in pls]} (parts, canes in the soil, parts joined to nothing, worst gap mm)")
        check('plant-canes-clear-of-blades', len(pls) == 2 and all(q['pierced'] == 0 for q in pls), f"places where a cane runs through a leaf blade: {[q['pierced'] for q in pls]}")
        check('plant-stalks-grow-from-canes', all(q['st'] >= 20 and q['cut'] == 0 for q in pls), f"stalks, and how many start as a cut end: {[(q['st'], q['cut']) for q in pls]}")
        check('plant-soil', len(pls) == 2 and all(q['hits'] >= 85 and q['onPot'] == 0 and q['relief'] >= 12 and q['tones'] >= 12 for q in pls), f"{[(q['hits'], q['onPot'], q['relief'], q['tones']) for q in pls]} (looks down into the pot, that met a lid, relief mm, soil tones)")
        x, z = pg.evaluate('__plants()')[0]
        look(pg, 'plant', [x + .95, 1.35, z - 1.25], [x, .95, z], 62, 2.6); look(pg, 'plant-leaves', [x + .42, 1.28, z - .5], [x + .02, 1.12, z], 50, 2.6)
        look(pg, 'plant-soil', [x + .42, .8, z - .12], [x, .47, z], 50, 2.6); look(pg, 'plant-soil2', [x + .04, .84, z - .4], [x, .47, z], 50, 2.6)
    def rules():
        click('[data-k=style][data-v=dots]'); pg.evaluate("()=>{__dec({sign:false});__hid({cove:false,graze:false,kick:false})}"); pg.wait_for_timeout(800)   # follow() leaves its saved custom design, name sign and hidden lights on
        for mode in ('wrap', 'cols', 'field', 'skirt'):
            click(f'#wallRow [data-wall={mode}]'); w = pg.evaluate(WALL)
            check(f'wall-dots-are-pixel-dots-{mode}', bool(w) and w['sameMat'] and w['verts'] == w['ceilVerts'] and w['gap'] < .001 and w['into'] == 1 and abs(w['tip'] - .0451) < .001, str(w))
            check(f'wall-dots-cabled-{mode}', bool(w) and bool(w['hw']) and w['hw']['n'] > .85 * w['n'], str(w and w['hw']))
        click('#featRow [data-feat=slat]'); click('#wallRow [data-wall=field]'); w = pg.evaluate(WALL)
        check('wall-dots-on-the-slats', bool(w) and abs(w['gap'] - .046) < .001, f"on timber slats the mounting face stands {w and w['gap']} m off the wall (the slats' face is at .046)")
        click('#featRow [data-feat=none]'); w = pg.evaluate(WALL); check('wall-dots-back-on-the-wall', bool(w) and w['gap'] < .001, f"feature off: {w and w['gap']} m")
        click('#wallRow [data-wall=wrap]'); cols = {}
        for diff in ('white', 'black'): click(f'#diffRow [data-v={diff}]'); w = pg.evaluate(WALL); cols[diff] = (w or {}).get('col')
        check('wall-follows-diffuser', cols['white'] == 0xf1f0ed and cols['black'] == 0x040405, f"opal {cols['white']}, smoky {cols['black']}")
        look(pg, 'fps', [-GW / 2 + 1.25, 1.75, -.3], [-GW / 2, 2.1, .75], 66)
        n = pg.evaluate("()=>new Promise(r=>{let k=0,t=performance.now();const f=()=>{k++;performance.now()-t<3000?requestAnimationFrame(f):r(k/3)};requestAnimationFrame(f)})")
        print(f'INFO frame rate with the wrap on the walls: {n:.0f} fps', flush=True)
        ph = pg.evaluate("""async()=>{const m=await import('./photo/photo.js');const b=m.buildScene(__S);let r=[];b.scene.traverse(o=>{const t=o.material;if(!o.isMesh||!t.emissiveMap||!t.emissiveMap.isDataTexture)return;const u=o.geometry.attributes.uv,p=t.emissiveMap.image,q=t.map&&t.map.image,S=new Map();
          for(let i=0;i<u.count;i++){const k=Math.floor(u.getY(i)*p.height)*p.width+Math.floor(u.getX(i)*p.width);S.set(k,(S.get(k)||0)+1)}let dark=0,cols=new Set();for(const [k] of S){if(p.data[k*4]+p.data[k*4+1]+p.data[k*4+2]===0)dark++;if(q)cols.add([...q.data.slice(k*4,k*4+3)].join())}r.push({texels:S.size,dark,cols:[...cols]})});return r}""")
        check('photo-base-black', len(ph) >= 2 and all(q['dark'] >= 1 and '20,20,20' in q['cols'] and len(q['cols']) == 2 for q in ph), f"ray-traced photo, per dot mesh: base texel gives no light and is black, dome its own colour: {ph}")
        click('[data-k=style][data-v=linear]'); w = pg.evaluate(WALL)
        check('wall-bars-black-channel', bool(w) and w['sameMat'] and bool(w['hw']) and w['hw']['name'] == 'wallChannel' and w['hw']['col'] == 0x0c0c0e and w['hw']['shade'] is not None and w['hw']['shade'] < .01, str(w))
        click('[data-k=style][data-v=custom]')
        pg.evaluate("__custom([[[-1,-1],[1,-1]],[[-1,.6],[0,.6],[1,.6]]],'bar',[null,{k:'neon'}])"); pg.evaluate("__ptY(1,2,.6)"); pg.wait_for_timeout(1500)
        ne = pg.evaluate("async()=>{const m=await import('./photo/photo.js'),b=m.buildScene(__S);let n=0,g=0;b.scene.traverse(o=>{if(o.isMesh&&o.geometry.attributes.color&&o.material.emissive&&!o.material.emissiveMap&&!o.material.vertexColors&&o.material.emissiveIntensity>.02&&o.material.color.getHex()===__dotScan().neon.sleeve){n++;g=o.material.emissiveIntensity}});return {n,g:+g.toFixed(3)}}")
        check('photo-neon-glows', ne['n'] == 1 and 0.02 < ne['g'] <= 3, f'ray-traced photo: lit neon sleeves {ne}')
        ys = pg.evaluate("()=>{const a=__dotScan().neon.yMin,d=JSON.parse(JSON.stringify(__sv()));__custom([[[-1,-1],[1,-1]]],'bar',[null]);return __ld(d).then(()=>{document.querySelector('[data-k=style][data-v=custom]').click();return new Promise(r=>setTimeout(()=>r([a,__dotScan().neon.yMin]),800))})}")
        check('neon-heights-survive-a-save', abs(ys[0] - ys[1]) < .002 and 0 < ys[0] < 2.6, f'lowest point of a stepped neon run before and after save + load: {ys}')
    def shots():
        # the wall light nearest eye height on the left wall, mid room: what each close-up aims at
        at = lambda: pg.evaluate("""()=>{const m=new __THREE.Matrix4(),v=new __THREE.Vector3();let b=null,bd=9;for(let i=0;i<__WL.count;i++){__WL.getMatrixAt(i,m);v.setFromMatrixPosition(m);const d=Math.hypot(v.y-1.6,v.z-.3)+(v.x>0?9:0);if(d<bd){bd=d;b=v.toArray()}}return b}""")
        click('[data-k=wall][data-v=concrete]'); click('#wallRow [data-wall=wrap]'); pg.evaluate(WALL); d = at()
        for diff in ('white', 'black'):
            click(f'#diffRow [data-v={diff}]'); pg.evaluate(WALL)
            look(pg, f'wall-{diff}-lit', [d[0] + 1.2, 1.75, d[2] - .9], [-GW / 2, 2.0, d[2] + .3], 66)
            near = ([d[0] + .34, d[1] + .03, d[2] - .2], d, 50)
            look(pg, f'wall-{diff}-near-lit', *near); look(pg, f'wall-{diff}-near-off', *near, 2.6)
        click('[data-k=style][data-v=linear]'); pg.evaluate(WALL); d = at()
        for diff in ('white', 'black'):
            click(f'#diffRow [data-v={diff}]'); pg.evaluate(WALL); near = ([d[0] + .36, d[1], d[2] - .25], d, 50)
            look(pg, f'wallbar-{diff}-lit', *near); look(pg, f'wallbar-{diff}-off', *near, 2.6)
    def follow():
        # every other light follows the diffuser too (2026-12-19 follow-up): name sign, hidden strips, 360 neon; no "Special order" note
        pg.evaluate("()=>{__dec({sign:true});__hid({cove:true,graze:true,kick:true})}"); pg.wait_for_timeout(1500); r = {}
        for diff in ('white', 'black'):
            click(f'#diffRow [data-v={diff}]'); pg.wait_for_timeout(900)
            r[diff] = pg.evaluate("""()=>{const o={},g=__hidG(),A=q=>{let s=0;g.traverse(m=>{if(m.isMesh&&m.geometry.attributes.color&&(m.material.blending===__THREE.AdditiveBlending)===q)s+=m.geometry.attributes.color.array.reduce((a,b)=>a+b,0)});return s};
              const d=[];g.traverse(m=>{if(m.name==='hidDiff')d.push(m)});const n=d.map(m=>m.geometry.attributes.normal.getY(0));o.body=d.length?d[0].material.color.getHex():null;o.up=n.filter(y=>y>.9).length;o.down=n.filter(y=>y<-.9).length;
              o.ratio=A(true)/Math.max(1e-6,A(false));const N=__hidNum();o.lm=N.lux.lm;o.bom=N.bom.find(x=>/channel/.test(x));const s=__S.getObjectByName('sign');o.sign=s?s.material.color.r:null;o.back=!!__S.getObjectByName('signBack');
              o.note=[...document.querySelectorAll('#designer p,#designer button')].some(e=>!e.hidden&&/special order/i.test(e.textContent));return o}""")
            look(pg, f'sign-{diff}', [0, 1.9, -GD / 2 + 2.2], [0, 2.45, -GD / 2], 60)
            look(pg, f'cove-{diff}-lit', [-GW / 2 + .34, GH - .1, .5], [-GW / 2 + .05, GH - .31, .2], 60); look(pg, f'cove-{diff}-off', [-GW / 2 + .34, GH - .1, .5], [-GW / 2 + .05, GH - .31, .2], 60, 2.6)
        w, k = r['white'], r['black']; print('INFO', r, flush=True)
        check('sign-follows-diffuser', w['sign'] == 1 and abs((k['sign'] or 9) - .5333) < .01 and k['back'], f"sign sleeve passes {w['sign']} opal, {k['sign']} smoky; black back {k['back']}")
        check('hidden-follow-diffuser', w['body'] == 0xe9e7e1 and k['body'] == 0x040405 and w['up'] == 3 and w['down'] >= 6, f"strip body opal {w['body']}, smoky {k['body']}; {w['up']} face up in the coves, {w['down']} face down")
        check('hidden-light-through-diffuser', abs(k['lm'] / w['lm'] - .5333) < .01 and abs(k['ratio'] / w['ratio'] - .5333) < .04, f"smoky against opal: lumens {k['lm'] / w['lm']:.3f}, wash {k['ratio'] / w['ratio']:.3f}")
        check('hidden-parts-name-the-diffuser', 'opal white' in w['bom'] and 'smoky black' in k['bom'], f"{w['bom']} | {k['bom']}")
        check('no-special-order-note', not w['note'] and not k['note'], 'no "Special order" words in the designer')
        old = pg.evaluate("()=>{const d=JSON.parse(JSON.stringify(__sv()));d.state.diff='360';delete d.state.n360;d.state.style='custom';d.custom={runs:[[[-1,.6],[1,.6]],[[-1,-.6],[1,-.6]]],kind:'bar',meta:[{k:'neon'},0]};return __ld(d).then(()=>{const r=__dotScan();return [r.diff,r.neon.f360]})}")
        check('old-360-designs-load', old == ['white', True], f"a design saved with the old 360 choice opens as {old}")
    if PART in ('all', 'plant'): plant()
    GD, GH = pg.evaluate('__rigInfo()')['GD'], pg.evaluate('__rigInfo()')['GH']
    click('[data-k=anim][data-v=solid]'); GW = pg.evaluate('__rigInfo()')['GW']
    if PART in ('all', 'follow'): GW = pg.evaluate('__rigInfo()')['GW']; follow()
    if PART in ('all', 'rules'): rules()
    if PART in ('all', 'shots'): shots()
    check('page-errors', not errs, str(errs[:3])); br.close()
HTTP.shutdown(); print('RESULT', 'FAIL ' + ', '.join(fails) if fails else 'ALL PASS'); sys.exit(1 if fails else 0)

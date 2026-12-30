# The ray-traced photo shows the floor and the street the live view shows, not black (Lloyd 2026-12-30 "Also how's that Ray traced mode going").
#   python tests/photo_not_black.py <site dir> [out.jpg]      PC GPU, about 2 min (most of it the tracer's first compile)
#   Run it under hwq: hwq run --gb 5 -- python -u tests/photo_not_black.py . out.jpg      out.jpg: live view left, traced photo right
# Until 2026-12-30 the garage's see-through floor finish was traced as a pane of glass over nothing, and the street, which has no
# surface directions, came out of the smoothing black. Together that was over half of a phone photo.
#   1 finishes  every floor finish reaches the tracer as a finish over a mirror, never as glass; the wall mirror is there too,
#               and a car part that is a perfect mirror is not taken for a room mirror
#   2 floor     the traced floor is as bright as the live one (0.4 to 2.5 times) and has the same bright and dark places
#   3 street    the traced street is as bright as the live one (0.4 to 2.5 times)
#   4 errors    no page error
import base64, functools, http.server, io, os, socketserver, sys, threading
from PIL import Image
from playwright.sync_api import sync_playwright
SITE, OUT = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else ''
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
HTTP = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=SITE)); HTTP.daemon_threads = True
threading.Thread(target=HTTP.serve_forever, daemon=True).start()
FINISH = """async()=>{const m=await import(document.baseURI.replace(/[^/]*$/,'')+'photo/photo.js'),bad=[],wait=t=>new Promise(r=>setTimeout(r,t));let n=0;
  const look=()=>{const b=m.buildScene(__S),ms=[];b.scene.traverse(o=>{if(o.isMesh)ms.push(o)});const flat=o=>{o.geometry.computeBoundingBox();const s=o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld),d=s.max.clone().sub(s.min);return {area:Math.max(d.x*d.y,d.x*d.z,d.y*d.z),y:s.max.y}};
    const mir=ms.filter(o=>o.material.metalness===1&&o.material.roughness===0&&isFinite(o.material.attenuationDistance)&&flat(o).area>4),glassFloor=ms.filter(o=>o.material.transmission>0&&flat(o).area>20&&flat(o).y<.1);const r={mir:mir.length,glass:glassFloor.length};b.made.forEach(x=>x.dispose&&x.dispose());return r};
  let live=0;const count=()=>{live=0;__S.traverseVisible(o=>{if(o.isReflector)live++})};
  for(const b of document.querySelectorAll('[data-k=floor]')){b.click();await wait(150);count();const r=look();n++;if(r.glass||r.mir!==live)bad.push(b.dataset.v+' '+JSON.stringify(r)+' live mirrors '+live)}
  {const T=__THREE,k=new T.Mesh(new T.PlaneGeometry(3,3),new T.MeshStandardMaterial({metalness:1,roughness:0}));k.position.y=1;__S.add(k);count();const r=look();if(r.mir!==live)bad.push('a car part set up as a perfect mirror is taken for a room mirror '+JSON.stringify(r));k.removeFromParent()}
  __dec({mirror:1});await wait(400);count();const r=look();if(live<2||r.mir!==live)bad.push('wall mirror '+JSON.stringify(r)+' live mirrors '+live);__dec({mirror:0});
  const e=document.querySelector('[data-k=floor][data-v=epoxy]');if(e)e.click();await wait(300);return {n,bad}}"""
TRACE = """async()=>{const m=await import(document.baseURI.replace(/[^/]*$/,'')+'photo/photo.js'),T=__THREE,R=__R,S=__S,C=__C;__door(1);await new Promise(r=>setTimeout(r,2500));__hold(true);await new Promise(r=>setTimeout(r,300));R.render(S,C);   // the garage door up, so the street is in the picture
  const live=m.canvasMean(R.domElement),a=R.domElement.toDataURL('image/jpeg',.95),W=54,H=105,where=[],rc=new T.Raycaster(),ms=[];S.traverseVisible(o=>{if(o.isMesh&&!o.isInstancedMesh)ms.push(o)});
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){rc.setFromCamera(new T.Vector2((x+.5)/W*2-1,1-(y+.5)/H*2),C);const h=rc.intersectObjects(ms,false).find(h=>!(h.object.material.userData&&h.object.material.userData.noPhoto)&&!(h.object.material.transparent&&h.object.material.opacity<.04));
    let k=0;if(h){let u=h.object;while(u&&u.name!=='street')u=u.parent;if(u)k=2;else if(h.object.isReflector||h.point.y<.01&&h.object.material.transparent)k=1}where.push(k)}
  const P=await m.start({S,C,R,phone:true,onFail:w=>console.error('photo failed',w)});await new Promise(ok=>{const l=()=>{P.tick();P.samples>=16?ok():requestAnimationFrame(l)};l()});
  for(let i=0;i<2;i++){const t=P.probe();if(t>.5)P.setGain(Math.min(4,Math.max(.8,P.gain*live/t)))}const b=P.snapshot('image/jpeg',.95);P.dispose();__hold(false);return {a,b,where,W,H}}"""
fails, errs = [], []
def check(n, ok, d):
    print(('PASS ' if ok else 'FAIL ') + n + ': ' + d, flush=True)
    if not ok: fails.append(n)
with sync_playwright() as pw:
    br = pw.chromium.launch(channel='chrome', headless=True, args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
    pg = br.new_context(viewport={'width': 360, 'height': 700}, device_scale_factor=2, is_mobile=True, has_touch=True).new_page(); pg.set_default_timeout(150000)
    pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    pg.goto(f'http://127.0.0.1:{HTTP.server_address[1]}/index.html', wait_until='load'); pg.wait_for_function('!!(window.__enter&&window.__carObj&&window.__R)'); pg.evaluate("__enter('garage')")
    pg.wait_for_selector('#selOk', state='visible'); pg.wait_for_timeout(800); pg.evaluate("document.querySelector('#selOk').click()"); pg.wait_for_function('!!__carObj()'); pg.wait_for_timeout(9000)   # the car drives in and parks
    r = pg.evaluate(FINISH); check('1 finishes', r['n'] >= 5 and not r['bad'], f"{r['n']} floor finishes and the wall mirror looked at" + ''.join('\n    ' + b for b in r['bad']))
    r = pg.evaluate(TRACE); br.close()
im = [Image.open(io.BytesIO(base64.b64decode(r[k].split(',')[1]))).convert('RGB') for k in 'ab']
if OUT: s = Image.new('RGB', (im[0].width * 2, im[0].height)); s.paste(im[0], (0, 0)); s.paste(im[1], (im[0].width, 0)); s.save(OUT, quality=92)
lum = [[.2126 * p[0] + .7152 * p[1] + .0722 * p[2] for p in zip(*[iter(i.resize((r['W'], r['H']), Image.BOX).tobytes())] * 3)] for i in im]
for name, k in (('2 floor', 1), ('3 street', 2)):
    at = [i for i, w in enumerate(r['where']) if w == k]
    if len(at) < 60: check(name, False, f'only {len(at)} places of it in the picture'); continue
    a, b = [[l[i] for i in at] for l in lum]; ma, mb = sum(a) / len(a), sum(b) / len(b); d = f'{len(at)} places, brightness live {ma:.1f}, traced {mb:.1f}'
    same = True
    if k == 1:
        cv = sum((x - ma) * (y - mb) for x, y in zip(a, b)); va, vb = sum((x - ma) ** 2 for x in a), sum((y - mb) ** 2 for y in b); c = cv / max(1e-9, (va * vb) ** .5); same = c > .35; d += f', likeness of the pattern {c:.2f}'
    check(name, .4 < mb / max(ma, .1) < 2.5 and same, d)
check('4 errors', not errs, f'{len(errs)} page errors' + ''.join('\n    ' + e for e in errs[:4]))
print('RESULT', 'FAIL ' + ', '.join(fails) if fails else 'ALL PASS', flush=True); os._exit(1 if fails else 0)

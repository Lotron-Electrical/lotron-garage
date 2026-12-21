# Keep-test: no two garage decor pieces clip into each other, the walls, the cars, the house door or the garage door, shut or open.
# Lloyd 2026-12-19 21:06 "also it looks like some decor items are clipping into each other. same in the simulation";
# 21:13 "also, I think we need some better garage doors / maybe sliding ones?" (the garage door opens side-sliding by default).
#
#   python -u tests/decor_overlap.py <site dir> <out dir> [tag]
#
# Real page, phone size, headless Chrome. Every garage size preset, every garage door style, the mirror off and on, with the lounge,
# workshop, display cases, wall art, sign and plants all on. Writes <out>/<tag>-garage-decor-layout.json: the Double garage's layout
# (the one the film scene carries). A clip is two boxes that sink more than 3 mm into each other on all three axes.
import functools, http.server, json, os, socketserver, sys, threading
from playwright.sync_api import sync_playwright
SITE, OUT = sys.argv[1], sys.argv[2]; TAG = sys.argv[3] if len(sys.argv) > 3 else 'run'; os.makedirs(OUT, exist_ok=True)

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
HTTP = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=SITE)); HTTP.daemon_threads = True
threading.Thread(target=HTTP.serve_forever, daemon=True).start()
fails = []
def check(n, ok, d):
    print(('PASS ' if ok else 'FAIL ') + n + ': ' + d, flush=True)
    if not ok: fails.append(n)

TOL = .003
def sink(a, b):
    return min(a['max'][i] - b['min'][i] for i in range(3)), min(b['max'][i] - a['min'][i] for i in range(3))
def box_clip(a0, a1, b0, b1):
    return min(min(a1[i] - b0[i], b1[i] - a0[i]) for i in range(3)) > TOL
MID = lambda L: [d for m in L['door'].get('mid', []) for d in (m['panels'] if 'panels' in m else [m])]   # (older pages: one flat list)

def clips(a, b):
    # the two whole boxes first, then part by part (a car is one box: its body)
    if not box_clip(a['min'], a['max'], b['min'], b['max']): return False
    pa, pb = a.get('parts') or [[a['min'], a['max']]], b.get('parts') or [[b['min'], b['max']]]
    return any(box_clip(x[0], x[1], y[0], y[1]) for x in pa for y in pb)

# A car is round and its box is square: where a car's box and a piece's box cross, the car's own surface (every triangle of it) decides.
# (2026-12-20: the boxes alone called a sofa 30 cm from the car, and an open door a metre over it, a clip.)
TOUCH = """([id,bs,tol])=>{const T=__THREE,o=id==='car'?__carObj():__bays().children[+id.slice(7)];if(!o)return true;o.updateMatrixWorld(true);
 const B=bs.map(p=>new T.Box3(new T.Vector3(...p[0]).addScalar(tol),new T.Vector3(...p[1]).addScalar(-tol))).filter(b=>!b.isEmpty()),t=new T.Triangle(),m0=new T.Box3();let hit=false;
 o.traverse(m=>{if(hit||!m.isMesh||!m.visible||m.name==='contactSh')return;m0.setFromObject(m);const near=B.filter(b=>b.intersectsBox(m0));if(!near.length)return;
  const P=m.geometry.attributes.position,I=m.geometry.index,n=I?I.count:P.count,k=i=>I?I.getX(i):i;
  for(let i=0;i+2<n&&!hit;i+=3){t.a.fromBufferAttribute(P,k(i)).applyMatrix4(m.matrixWorld);t.b.fromBufferAttribute(P,k(i+1)).applyMatrix4(m.matrixWorld);t.c.fromBufferAttribute(P,k(i+2)).applyMatrix4(m.matrixWorld);hit=near.some(b=>b.intersectsTriangle(t))}});return hit}"""
def clips_car(p, c):
    if not clips(p, c): return False
    if all(c['min'][i] < p['min'][i] and p['max'][i] < c['max'][i] for i in range(3)): return True   # a small piece swallowed whole touches no surface
    return pg.evaluate(TOUCH, [c['id'], p.get('parts') or [[p['min'], p['max']]], TOL])

def audit(L):
    R, bad = L['room'], []
    P = L['pieces']
    for i in range(len(P)):
        for j in range(i + 1, len(P)):
            if clips(P[i], P[j]): bad.append(f"{P[i]['id']} x {P[j]['id']}")
    for p in P:
        for c in ([] if p['id'] == 'house-door' else L['cars']):
            if clips_car(p, c): bad.append(f"{p['id']} x {c['id']}")
        if L['door']:
            for st in ('shut', 'mid', 'open'):
                for d in (MID(L) if st == 'mid' else L['door'][st]):
                    if clips(p, d): bad.append(f"{p['id']} x garage door {st} ({d['id']})"); break
        out = max(p['max'][0] - R['w'] / 2, -R['w'] / 2 - p['min'][0], p['max'][2] - R['d'] / 2, -R['d'] / 2 - p['min'][2], p['max'][1] - R['h'])
        if out > TOL: bad.append(f"{p['id']} through a wall or the ceiling by {out:.3f} m")
    if L['door']:
        for d in L['door']['shut'] + MID(L) + L['door']['open']:
            out = max(d['max'][0] - R['w'] / 2, -R['w'] / 2 - d['min'][0], d['max'][2] - R['d'] / 2, d['max'][1] - R['h'])   # the back wall has the opening
            if out > TOL: bad.append(f"garage door ({d['id']}) through a wall or the ceiling by {out:.3f} m"); break
        for d in MID(L) + L['door']['open']:
            for c in L['cars']:
                if clips_car(d, c): bad.append(f"garage door open ({d['id']}) x {c['id']}"); break
        # a print or poster must not sit behind the open door's parked panels (Lloyd: the door went over a print)
        for d in L['door']['open'] if L['door'] else []:
            for p in P:
                if not p['id'].startswith(('art-', 'poster')): continue   # (the mirror is the whole wall: a parked door in front of part of it is fine)
                side = p['max'][0] - p['min'][0] < p['max'][2] - p['min'][2]   # hangs on a side wall: look 300 mm out into the room, not along the wall
                gx, gz = (.3, 0) if side else (0, .3)
                g = {'min': [p['min'][0] - gx, p['min'][1], p['min'][2] - gz], 'max': [p['max'][0] + gx, p['max'][1], p['max'][2] + gz]}
                if clips(g, d): bad.append(f"{p['id']} hidden behind the open garage door ({d['id']})"); break
    return bad

with sync_playwright() as p:
    br = p.chromium.launch(args=['--use-angle=d3d11', '--enable-gpu-rasterization', '--ignore-gpu-blocklist'])   # WebGL on the GPU: in software it took about 12 cores
    pg = br.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True).new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(f'http://127.0.0.1:{HTTP.server_address[1]}/index.html?nopeople', wait_until='load', timeout=90000)
    pg.wait_for_function('!!(window.__enter&&window.__carObj)', timeout=90000); pg.wait_for_timeout(1500)
    pg.evaluate("__enter('garage')"); pg.wait_for_selector('#selOk', state='visible', timeout=90000); pg.wait_for_timeout(1000)
    pg.evaluate("document.querySelector('#selOk').click()"); pg.wait_for_function('!!__carObj()', timeout=90000); pg.wait_for_timeout(2500)
    have = pg.evaluate("typeof __decorLayout==='function'")
    check('layout-readable', have, 'window.__decorLayout gives the decor layout as world boxes')
    door0 = pg.evaluate("()=>{const b=document.querySelector('#gdoorRow [data-gdoor].on');return b&&b.dataset.gdoor}")
    check('door-sliding-by-default', door0 == 'slide', f'garage door style the page opens on: {door0}')
    kinds = pg.evaluate("[...document.querySelectorAll('#gdoorRow [data-gdoor]')].map(b=>b.dataset.gdoor)")
    sizes = pg.evaluate("[...document.querySelectorAll('#sizeRow [data-k=size]')].map(b=>[b.textContent,b.dataset.v])")
    allon = dict(lounge=True, shop=True, cab=True, art=True, plant=True, sign=True)
    worst, n, ALL = [], 0, {}
    if have:
        # a size change while the car still rocks on its springs must not freeze the lean (a tyre came up through the wing)
        lean = pg.evaluate("()=>{const b=__carObj().getObjectByName('__body');if(!b)return null;b.userData.p=.03;b.userData.r=.03;__setSize(7.5,8.5,3.1);const u=b.userData;return [u.p,u.r]}")
        check('car-level-after-size-change', lean is None or lean == [0, 0], f'body pitch and roll after the garage changes size: {lean}')
        # the presets, plus sizes off the sliders between them (narrower ones put the lounge and the workshop side by side)
        for name, v in sizes + [('6m-wide', '6,8.5,3'), ('5m-wide', '5,9,2.7'), ('5m-high-wide', '5,9,3'), ('long', '7.5,12,3'), ('wide-short', '11,7.6,2.8')]:
            if name.endswith(('wide', 'long', 'short')): pg.evaluate("v=>__setSize(...v.split(',').map(Number))", v)
            else: pg.evaluate("v=>document.querySelector(`#sizeRow [data-v='${v}']`).click()", v)
            pg.wait_for_timeout(600)
            # every bay's car must be in before anything is measured: they load one by one, and a check without them passes for nothing
            try: pg.wait_for_function('__decorLayout().cars.length>=__cars().k', timeout=60000)
            except Exception: pass
            pg.wait_for_timeout(400)
            for kind in kinds:
                pg.evaluate("k=>document.querySelector(`#gdoorRow [data-gdoor=${k}]`).click()", kind); pg.wait_for_timeout(150)
                for mirror in (False, True):
                    pg.evaluate("o=>__dec(o)", dict(allon, mirror=mirror)); pg.wait_for_timeout(150)
                    L = pg.evaluate('__decorLayout()'); n += 1
                    ALL[f'{name}|{kind}|{"mirror" if mirror else "art"}'] = L
                    bad = audit(L); ids = {q['id'] for q in L['pieces']}
                    want = pg.evaluate('__cars().k')
                    if len(L['cars']) < want: bad.append(f"only {len(L['cars'])} of {want} cars in")
                    # nothing passes by going missing: the pieces that fit this size are all there
                    need = {'house-door', 'sign'} | ({'mirror-frame'} if mirror else set())
                    if name in ('Double', '4 car', '5 car', '6 car', 'long'): need |= {'sofa', 'side-table', 'screen', 'tool-chest', 'tyre-rack', 'helmet-shelf', 'poster0', 'poster1', 'case0'}
                    if name in ('Double', 'long'): need |= {'art-r0', 'art-r1'}
                    if name == '6 car' and kind == 'slide': need.discard('case0')   # 12.4 m of leaves: the right part takes the cases' only clear stretch (the outer car's tail is there)
                    if name == '6m-wide': need |= {'sofa', 'side-table', 'screen', 'tool-chest'}
                    if name.startswith('5m'): need |= {'sofa', 'side-table', 'screen', 'tool-chest', 'helmet-shelf'}   # the side table moves in front of the sofa here, nothing is removed
                    if name == 'Triple': need.add('plant0')   # no room for the lounge here: the plant keeps its corner (Lloyd 2026-12-19 "plants are missing")
                    if not mirror: need.add('art-l0')   # the left wall keeps a print in every size, past the sliding door's parked run (Joe 2026-12-20, fault 26)
                    # the sofa's return along the left wall keeps 5 cm to every car's surface, and is cut short only where a car really comes that close
                    sofa = next((q for q in L['pieces'] if q['id'] == 'sofa'), None)
                    if sofa and sofa.get('parts'):   # a page from before the pieces had parts has no such rule to test
                        ret = sofa['parts'][2]; full = max(2.7, L['room']['d'] / 2 - 2.45)   # where the full-size return starts
                        near = lambda g: [c['id'] for c in L['cars'] if pg.evaluate(TOUCH, [c['id'], [ret], -g])]
                        if near(.045): bad.append(f"sofa under 5 cm from {near(.045)}")
                        if ret[0][2] > full + .01 and not near(.08): bad.append(f"sofa cut short for nothing: starts at {ret[0][2]}, full size is {full:.3f}, no car surface within 8 cm")
                    bad += [f'{q} missing' for q in sorted(need - ids)]
                    if not mirror:
                        # Lloyd 2026-12-20 06:10 "Both are good, if we can have both. Neon sunset grid is better": the grid (print2) keeps
                        # its spot (art-r1) and light trails (print1) hangs beside it wherever the right wall takes two or more prints
                        rk = {a.get('wall'): a['key'] for a in pg.evaluate('__art()') if str(a.get('wall') or '').startswith('art-r')}
                        if len(rk) == 1: check(f'one-print-grid-{name}-{kind}', rk.get('art-r0') == 'print2', f'right wall: {rk}')
                        elif len(rk) >= 2 or name in ('Double', 'long'):
                            check(f'two-prints-{name}-{kind}', rk.get('art-r1') == 'print2' and 'print1' in rk.values(), f'right wall: {rk}')
                    check(f'no-clips-{name}-{kind}-{"mirror" if mirror else "art"}', not bad, f"{len(L['pieces'])} pieces, {len(L['cars'])} cars; " + ('; '.join(bad[:8]) or 'none clip'))
        # the short sofa is only for beside the workshop: a narrow room without one keeps its corner plant, as it always has
        pg.evaluate("()=>__setSize(3.5,8.5,3)"); pg.evaluate("o=>__dec(o)", dict(allon, shop=False, mirror=False)); pg.wait_for_timeout(400)
        ids = [q['id'] for q in pg.evaluate('__decorLayout()')['pieces']]
        check('narrow-room-keeps-its-plant', 'plant0' in ids and 'sofa' not in ids, f'3.5 m wide, no workshop: {ids}')
        # every width where the side table comes and goes beside the workshop: no clips, the rug stops short of the tool chest, sofa or plant holds the corner
        sweep = []
        for w in (4.6, 4.9, 5.0, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7):
            pg.evaluate("w=>__setSize(w,9,3)", w); pg.evaluate("o=>__dec(o)", dict(allon, mirror=False)); pg.wait_for_timeout(400)
            L = pg.evaluate('__decorLayout()'); P = {q['id']: q for q in L['pieces']}; bad = audit(L)
            if 'tool-chest' not in P: bad.append('tool-chest missing')
            if 'sofa' not in P and 'plant0' not in P: bad.append('corner empty: no sofa, no plant')
            if w >= 5.0 and not {'sofa', 'side-table', 'screen'} <= P.keys(): bad.append('sofa, side table or screen missing')
            if 'sofa' in P and 'tool-chest' in P:
                if not L.get('rug'): bad.append('rug not readable')
                elif L['rug'][1][0] > P['tool-chest']['min'][0] - .02: bad.append(f"rug ends at {L['rug'][1][0]}, tool chest starts at {P['tool-chest']['min'][0]}")
            sweep.append(f"{w}: {'; '.join(bad[:4]) or 'ok'}")
            check(f'width-sweep-{w}', not bad, sweep[-1])
        # shallower rooms beside the workshop (review of 1d77eef: under 9 m deep the table in front of the sofa met the car's nose), every door:
        # the table keeps 5 cm to every car surface; it is smaller than 50 cm only where a 50 cm one in front of the seat would come within
        # 5 cm of a car, and left out only where a 35 cm one would. Those two are asked of the car's own surface, not of the page's sums.
        FREE = lambda L, bs, g=.05: not [c['id'] for c in L['cars'] if pg.evaluate(TOUCH, [c['id'], bs, -g])]   # the trial tables keep the page's own 5 cm
        for w, d in ((5.0, 7.7), (5.0, 8.0), (5.2, 8.2), (5.3, 8.5), (5.5, 8.0), (5.5, 8.6), (5.0, 9.0)):
            pg.evaluate("v=>__setSize(...v)", [w, d, 3]); pg.wait_for_timeout(600)
            try: pg.wait_for_function('__decorLayout().cars.length>=__cars().k', timeout=60000)
            except Exception: pass
            for kind in kinds:
                pg.evaluate("k=>document.querySelector(`#gdoorRow [data-gdoor=${k}]`).click()", kind); pg.wait_for_timeout(150)
                pg.evaluate("o=>__dec(o)", dict(allon, mirror=False)); pg.wait_for_timeout(400)
                L = pg.evaluate('__decorLayout()'); P = {q['id']: q for q in L['pieces']}; bad = audit(L); why = ''
                want = pg.evaluate('__cars().k')
                if len(L['cars']) < want: bad.append(f"only {len(L['cars'])} of {want} cars in")
                if 'sofa' not in P: bad.append('lounge missing: no sofa')
                else:
                    zw = P['sofa']['parts'][0][1][2] + .075; x0 = -w / 2
                    full = FREE(L, [[[x0 + 1.0, 0, zw - 1.45], [x0 + 1.5, .51, zw - .95]]]); small = FREE(L, [[[x0 + 1.075, 0, zw - 1.3], [x0 + 1.425, .51, zw - .95]]])
                    if 'side-table' in P:
                        t = P['side-table']; size = t['max'][0] - t['min'][0]
                        if not FREE(L, t.get('parts') or [[t['min'], t['max']]], .045): bad.append('side table under 5 cm from a car')
                        if size < .495 and full: bad.append(f'side table {size:.2f} m though a 50 cm one clears the cars')
                        why = f"table {size:.2f} m, z {t['min'][2]:.2f}..{t['max'][2]:.2f}"
                    else:
                        why = 'no table'
                        if small: bad.append('side table left out though a 35 cm one in front of the sofa clears the cars')
                check(f'depth-sweep-{w}x{d}-{kind}', not bad, '; '.join(bad[:4]) or ('ok, ' + why))
            # a car that loads late and comes up to the table in front of the sofa moves it; one 40 cm off does not
            if (w, d) == (5.0, 8.0):
                t = P.get('side-table')
                mv = t and pg.evaluate("""([x,z])=>{const T=__THREE,mk=f=>{const g=new T.Group();g.add(new T.Mesh(new T.BoxGeometry(.4,1,2)));g.position.set(x,0,f-1);g.updateMatrixWorld(true);return g};
                  return {near:__carMovesDecor(mk(z-.02)),far:__carMovesDecor(mk(z-.4))}}""", [(t['min'][0] + t['max'][0]) / 2, t['min'][2]])
                # the near car must reach the table's rule only: the nose rule fires only past the parked fronts + 1 cm, so its front stays at or behind them
                apart = t and max(c['max'][2] for c in L['cars']) - (t['min'][2] - .02) >= 0
                check('late-car-moves-table', bool(mv) and apart and mv['near'] and not mv['far'], f'a car 2 cm off the table, then one 40 cm off, ask for a new layout: {mv}; front clear of the noses: {apart}')
        # a car that loads late and comes up to the sofa moves it, even when a longer car already stands in another bay; one parked beside it does not
        pg.evaluate("v=>document.querySelector(`#sizeRow [data-v='${v}']`).click()", '15.3,8,3'); pg.wait_for_function('__decorLayout().cars.length>=__cars().k', timeout=60000)
        pg.evaluate("o=>__dec(o)", dict(allon, mirror=False)); pg.wait_for_timeout(300)
        late = pg.evaluate("""()=>{if(!window.__carMovesDecor)return null;const T=__THREE,s=__decorLayout().pieces.find(p=>p.id==='sofa').parts[2],
          mk=(x,front,turn)=>{const g=new T.Group();g.add(new T.Mesh(new T.BoxGeometry(2,1,2)));g.rotation.y=turn;g.position.set(x,0,front-(turn?Math.SQRT2:1));return g};
          const c=mk(0,2,0),n=new T.Mesh(new T.BoxGeometry(2,1,2));n.position.z=1;n.visible=false;c.add(n);const was=__carReach(c,0);n.visible=true;const now=__carReach(c,0);
          return {seen:+(now-was).toFixed(2),front:__carMovesDecor(mk(s[1][0]+.5,s[0][2]-.02,0)),beside:__carMovesDecor(mk(s[1][0]+1.3,s[0][2]-.02,0)),slant:+(__carReach(mk(0,Math.SQRT2,Math.PI/4),-.7)).toFixed(2)}}""")
        check('late-car-moves-sofa', bool(late) and late['front'] and not late['beside'], f'a car 2 cm off the sofa, then one beside it, ask for a new layout: {late}')
        check('car-reach-sees-a-new-part', bool(late) and late['seen'] == 1, f"a part shown later, 1 m further out, moves the reach by: {late and late['seen']}")
        check('car-reach-cuts-wide-panels', bool(late) and late['slant'] == .71, f"a corner-on box 1.41 m ahead reaches .71 m at the cut: {late and late['slant']}")
        pg.evaluate("v=>document.querySelector(`#sizeRow [data-v='${v}']`).click()", '7.5,8.5,3'); pg.wait_for_timeout(600)
        if door0: pg.evaluate("k=>document.querySelector(`#gdoorRow [data-gdoor=${k}]`).click()", door0); pg.wait_for_timeout(150)
        for mirror in (False, True):
            pg.evaluate("o=>__dec(o)", dict(allon, mirror=mirror)); pg.wait_for_timeout(900)
            arts = pg.evaluate('__art()'); keys = [a['key'] for a in arts]
            check(f'no-woman-portrait-{"mirror" if mirror else "art"}', 'portrait' not in keys and 'driver' not in keys and b'people-c' not in open(os.path.join(SITE, 'index.html'), 'rb').read() and b'lent-portrait' not in open(os.path.join(SITE, 'index.html'), 'rb').read(), f'prints on the walls: {keys}')
            check(f'wall-not-bare-{"mirror" if mirror else "art"}', len(keys) == (2 if mirror else 4) and len(set(keys)) == len(keys), f'{len(keys)} prints, all different: {keys}')
        # the plants: with the lounge and the workshop off both corners take one, and neither may go missing or touch the door
        for kind in kinds:
            pg.evaluate("k=>document.querySelector(`#gdoorRow [data-gdoor=${k}]`).click()", kind); pg.wait_for_timeout(150)
            pg.evaluate("o=>__dec(o)", dict(allon, lounge=False, shop=False, mirror=False)); pg.wait_for_timeout(200)
            L = pg.evaluate('__decorLayout()'); ids = {q['id'] for q in L['pieces']}; bad = audit(L) + [f'{q} missing' for q in ('plant0', 'plant1') if q not in ids]
            check(f'plants-clear-{kind}', not bad, '; '.join(bad) or 'both plants in, none clip')
            ALL[f'Double|{kind}|plants'] = L
        if door0: pg.evaluate("k=>document.querySelector(`#gdoorRow [data-gdoor=${k}]`).click()", door0); pg.wait_for_timeout(150)
        pg.evaluate("o=>__dec(o)", dict(allon, mirror=False)); pg.wait_for_timeout(300)
        L = pg.evaluate('__decorLayout()')
        # the plants stand where the lounge and the workshop are off; the film gets their spots with every door too
        L['plants_when_lounge_and_workshop_off'] = {k.split('|')[1]: [q for q in v['pieces'] if q['id'].startswith('plant')] for k, v in ALL.items() if k.endswith('|plants')}
        json.dump(L, open(os.path.join(OUT, f'{TAG}-garage-decor-layout.json'), 'w'), indent=1)
        json.dump(ALL, open(os.path.join(OUT, f'{TAG}-all-layouts.json'), 'w'))   # every layout checked, by size|door|wall, for the film and for review
        print(f'INFO layout written: {os.path.join(OUT, TAG + "-garage-decor-layout.json")} ({len(L["pieces"])} pieces, {n} layouts checked)')
    check('page-errors', not errs, str(errs[:3])); br.close()
HTTP.shutdown(); print('RESULT', 'FAIL ' + ', '.join(fails) if fails else 'ALL PASS'); sys.exit(1 if fails else 0)

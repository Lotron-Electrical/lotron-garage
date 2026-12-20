"""scene_master.py: the one Blender file that holds every garage piece already built (master.blend), and the scene put together from it.
Each piece is kept once, by its shape (size taken out) and its finishes. A scene switches on the pieces it uses, stretches and places them, and asks two node groups for the rest:
  Ceiling grid   dots or bars from room width, depth, light height and spacing; one fitting is repeated, never copied
  Room shell     floor, walls and ceiling from width, depth, height and the door opening
A piece the master has not met is taken from the scene's own file and kept for next time (learn).
Resource cost: one file, opened once a render and written only when something new was learnt.
Failure modes: a piece that ends up more than 2 mm from where the page has it, or a missing one, stops the run and is named: nothing is rendered from it. A half-written master is never left: it is written beside and then swapped in."""
import bpy, json, math, msvcrt, os, sys, time
import numpy as np
from mathutils import Matrix, Vector
HOME = os.environ.get('GARAGE_BLENDER', 'C:/Users/Lloyd Gibbs/Claude Projects/lotron-garage-blender'); MASTER = os.path.join(HOME, 'master.blend')
AX = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))   # the page is y up, Blender z up
def m2b(e): return AX @ Matrix([[e[c * 4 + r] for c in range(4)] for r in range(4)])
TOL = 0.002
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from scene_master_cut import family, glb_only, naming, own

def index():
    """what the master holds: {shape: [(finish names, object)]} and {finish name: what it is}"""
    sh, ma = {}, {m['lg_name']: json.loads(m['lg_sig']) for m in bpy.data.materials if m.get('lg_sig')}
    for o in bpy.data.objects:
        if o.get('lg_shape'): sh.setdefault(o['lg_shape'], []).append((list(json.loads(o['lg_mats'])), o))
    return sh, ma
def learn(DIR, need, name, tag):
    """bring the pieces the master lacks in from the scene's own file"""
    if not need: return []
    cut = os.path.join(DIR, 'new.glb'); glb_only(os.path.join(DIR, 'scene.glb'), cut, [p['o'] for p in need]); was = set(bpy.data.objects); wm = {m['lg_name']: m for m in bpy.data.materials if m.get('lg_name')}
    bpy.ops.import_scene.gltf(filepath=cut); os.remove(cut); got = {o.name.split('.')[0]: o for o in bpy.data.objects if o not in was and o.type == 'MESH'}; made = []
    for p in need:
        o = got.get(p['o'])
        if not o: sys.exit('MASTER: piece %s (%s) did not come in' % (p['o'], p['path']))
        w = o.matrix_world.copy(); o.parent = None; o.matrix_world = w
        for s in o.material_slots:
            if not s.material: continue
            raw = s.material.name.split('.')[0]; nm = name.get(raw)
            if not nm: continue
            if nm in wm and wm[nm] != s.material: s.material = wm[nm]
            else: m = s.material; m.name = nm; m['lg_name'] = nm; m['lg_sig'] = json.dumps(SIGS[nm]); m.use_fake_user = True; wm[nm] = m
        o['lg_shape'] = p['shape']; o['lg_mats'] = json.dumps([name[m] for m in p['mats']]); o['lg_lo'], o['lg_sz'] = p['lo'], p['sz']; o['lg_family'] = family(p) + (' ' + tag if family(p) == 'car' and tag else ''); made.append(o)
    for o in [o for o in bpy.data.objects if o not in was and o not in made]: bpy.data.objects.remove(o)
    for o in made:
        c = bpy.data.collections.get(o['lg_family']) or bpy.data.collections.new(o['lg_family'])
        if c.name not in bpy.context.scene.collection.children: bpy.context.scene.collection.children.link(c)
        for k in list(o.users_collection): k.objects.unlink(o)
        c.objects.link(o); o.name = o['lg_family'] + ' ' + o['lg_shape'].split('-')[0][:6]
    return made
SIGS = {}

def save(path):
    os.makedirs(os.path.dirname(path), exist_ok=True); tmp = '%s-part%d.blend' % (path[:-6], os.getpid()); bpy.ops.wm.save_as_mainfile(filepath=tmp, copy=True, compress=True, check_existing=False); os.replace(tmp, path)

def project(key): return os.path.join(HOME, 'projects', key + '.blend')
def keep(key):
    """save this scene as its own Blender project: only what it uses, pictures packed in, ready to open or render again"""
    for o in [o for o in bpy.data.objects if o.get('lg_shape') and not o.get('lg_o') and not o.name.startswith('One ')]: bpy.data.objects.remove(o)
    for m in bpy.data.materials: m.use_fake_user = False
    bpy.data.orphans_purge(do_recursive=True); bpy.ops.file.pack_all(); save(project(key)); print('MASTER: project kept', project(key), '%.0f MB' % (os.path.getsize(project(key)) / 1e6), flush=True)

# ---- node groups
class G:
    """a small hand for building a geometry node group"""
    def __init__(s, name, ins):
        s.t = bpy.data.node_groups.new(name, 'GeometryNodeTree'); s.t.is_modifier = True; s.t.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
        for nm, kind, v in ins:
            k = s.t.interface.new_socket(nm, in_out='INPUT', socket_type='NodeSocket' + kind)
            if v is not None: k.default_value = v
        s.i = s.n('NodeGroupInput').outputs; s.out = s.n('NodeGroupOutput').inputs[0]
    def n(s, kind, **kw):
        k = s.t.nodes.new(kind)
        for a, b in kw.items(): setattr(k, a, b)
        return k
    def put(s, sock, v): s.t.links.new(v, sock) if hasattr(v, 'is_output') else setattr(sock, 'default_value', v)
    def m(s, op, *v):
        k = s.n('ShaderNodeMath', operation=op)
        for a, b in zip(k.inputs, v): s.put(a, b)
        return k.outputs[0]
    def xyz(s, x, y, z):
        k = s.n('ShaderNodeCombineXYZ')
        for a, b in zip(k.inputs, (x, y, z)): s.put(a, b)
        return k.outputs[0]
class Turn:
    """one Blender at a time may add to the master; Windows lets go of the lock by itself if that Blender dies"""
    def __enter__(s):
        os.makedirs(HOME, exist_ok=True); s.f = open(os.path.join(HOME, 'master.lock'), 'a+')
        for go in range(1200):
            try: s.f.seek(0); msvcrt.locking(s.f.fileno(), msvcrt.LK_NBLCK, 1); return s
            except OSError: time.sleep(1)
        sys.exit('MASTER: another Blender has held the master for 20 minutes')
    def __exit__(s, *a): s.f.seek(0); msvcrt.locking(s.f.fileno(), msvcrt.LK_UNLCK, 1); s.f.close()
def put_in(md, vals):
    """set a node group's inputs by name (5.2 moved them from md['Socket_2'] to md.properties.inputs)"""
    for it in md.node_group.interface.items_tree:
        if it.item_type == 'SOCKET' and it.in_out == 'INPUT' and it.name in vals:
            if it.socket_type == 'NodeSocketFloat': vals = dict(vals, **{it.name: float(vals[it.name])})
            if hasattr(md, 'properties') and hasattr(md.properties, 'inputs'): getattr(md.properties.inputs, it.identifier).value = vals[it.name]
            else: md[it.identifier] = vals[it.name]

GRID_IN = [('Width', 'Float', 7.5), ('Depth', 'Float', 8.5), ('Light height', 'Float', 3.0), ('Spacing', 'Float', 0.25), ('Edge', 'Float', 0.35), ('Fitting', 'Object', None), ('Colours', 'Image', None), ('Colours across', 'Int', 1), ('Colours up', 'Int', 1)]
def lit(g, geo, idx):
    """each fitting's own colour, read from a small picture with one point a fitting"""
    a, u = g.i['Colours across'], g.i['Colours up']; im = g.n('GeometryNodeImageTexture', interpolation='Closest'); g.put(im.inputs['Image'], g.i['Colours'])
    g.put(im.inputs['Vector'], g.xyz(g.m('DIVIDE', g.m('ADD', g.m('MODULO', idx, a), 0.5), a), g.m('DIVIDE', g.m('ADD', g.m('FLOOR', g.m('DIVIDE', idx, a)), 0.5), u), 0.0))
    st = g.n('GeometryNodeStoreNamedAttribute', data_type='FLOAT_COLOR', domain='POINT'); g.put(st.inputs['Geometry'], geo); g.put(st.inputs['Name'], 'lit'); v = next(s for s in st.inputs if s.name == 'Value' and s.enabled); g.put(v, im.outputs['Color']); return st.outputs[0]
def spread(g, pts, scale=None, solid=False, turn=None):
    ob = g.n('GeometryNodeObjectInfo', transform_space='ORIGINAL'); g.put(ob.inputs['Object'], g.i['Fitting']); ob.inputs['As Instance'].default_value = not solid
    k = g.n('GeometryNodeInstanceOnPoints'); g.put(k.inputs['Points'], pts); g.put(k.inputs['Instance'], ob.outputs['Geometry'])
    if scale: g.put(k.inputs['Scale'], scale)
    if turn: g.put(k.inputs['Rotation'], turn)
    if solid: r = g.n('GeometryNodeRealizeInstances'); g.put(r.inputs[0], k.outputs[0]); return r.outputs[0]
    return k.outputs[0]
def points(g, n, pos):
    p = g.n('GeometryNodePoints'); g.put(p.inputs['Count'], n); g.put(p.inputs['Position'], pos); return p.outputs[0]
def grid_group(kind, part):
    """kind: dots | linear. part: lit, body, cable, or patch (a small lamp under each fitting)"""
    name = 'Ceiling grid, %s %s' % (kind, part); t = bpy.data.node_groups.get(name)
    if t: return t
    g = G(name, GRID_IN + [('Shift', 'Vector', None)]); i = g.i; W, D, H, sp, ed = i['Width'], i['Depth'], i['Light height'], i['Spacing'], i['Edge']; idx = g.n('GeometryNodeInputIndex').outputs[0]
    span = lambda full: g.m('SUBTRACT', full, g.m('MULTIPLY', ed, 2.0)); x0, z0 = g.m('SUBTRACT', ed, g.m('DIVIDE', W, 2.0)), g.m('SUBTRACT', ed, g.m('DIVIDE', D, 2.0))
    if kind == 'dots':
        count = lambda full: g.m('ADD', g.m('FLOOR', g.m('ADD', g.m('DIVIDE', span(full), sp), 1e-4)), 1.0); nx, nz = count(W), count(D); row_n = g.m('SUBTRACT', nz, 1.0) if part == 'cable' else nz; n = g.m('MULTIPLY', nx, row_n)
        x = g.m('ADD', x0, g.m('MULTIPLY', g.m('FLOOR', g.m('DIVIDE', g.m('ADD', idx, 0.5), row_n)), sp)); r = g.m('FLOORED_MODULO', idx, row_n); z = g.m('ADD', z0, g.m('MULTIPLY', g.m('ADD', r, 0.5) if part == 'cable' else r, sp))
        y, scale = (g.m('SUBTRACT', H, 0.0041), g.xyz(1.0, 1.0, g.m('SUBTRACT', sp, 0.076))) if part == 'cable' else (H, None)
    else:
        nb = g.m('MAXIMUM', 1.0, g.m('FLOOR', g.m('ADD', g.m('DIVIDE', g.m('SUBTRACT', span(W), 0.6), sp), 1e-4))); bars = g.m('ADD', nb, 1.0); L = span(D); one = 1.0 if part == 'body' else g.m('MAXIMUM', 1.0, g.m('ROUND', g.m('MULTIPLY', L, 60.0)))
        n = g.m('MULTIPLY', bars, one); bx = g.m('SUBTRACT', g.m('MULTIPLY', g.m('FLOOR', g.m('DIVIDE', g.m('ADD', idx, 0.5), one)), sp), g.m('DIVIDE', g.m('MULTIPLY', nb, sp), 2.0)); x = bx; step = g.m('DIVIDE', L, one)
        z = g.m('ADD', z0, g.m('MULTIPLY', g.m('ADD', g.m('FLOORED_MODULO', idx, one), 0.5), step)); y = g.m('SUBTRACT', H, 0.0245 if part == 'body' else 0.05); scale = g.xyz(1.0, step, 1.0)
    pos = g.xyz(x, g.m('MULTIPLY', z, -1.0), y)
    if part == 'patch': k = g.n('ShaderNodeVectorMath', operation='ADD'); g.put(k.inputs[0], pos); g.put(k.inputs[1], i['Shift']); pos = k.outputs[0]; scale = None
    p = points(g, n, pos)
    if part in ('lit', 'patch'): p = lit(g, p, idx)
    g.put(g.out, spread(g, p, scale, part == 'patch', (math.pi / 2, 0, 0) if part == 'cable' else None)); return g.t

SHELL = ('Floor', 'Ceiling', 'Left wall', 'Right wall', 'Far wall', 'Door wall left', 'Door wall right', 'Door wall head')
def shell_group():
    t = bpy.data.node_groups.get('Room shell')
    if t: return t
    g = G('Room shell', [('Width', 'Float', 7.5), ('Depth', 'Float', 8.5), ('Height', 'Float', 3.0), ('Door width', 'Float', 5.1), ('Door height', 'Float', 2.4)] + [q for s in SHELL for q in ((s, 'Bool', False), (s + ' finish', 'Material', None))]); i = g.i
    W, D, H, dw, dh = (i[k] for k in ('Width', 'Depth', 'Height', 'Door width', 'Door height')); half = lambda v: g.m('DIVIDE', v, 2.0); neg = lambda v: g.m('MULTIPLY', v, -1.0); side = half(g.m('SUBTRACT', W, dw)); off = half(g.m('ADD', dw, side)); join = g.n('GeometryNodeJoinGeometry'); P = math.pi
    # size across, size up, where its middle is, how it is turned: the page's own plane and turns, its y and z being Blender's z and -y
    for nm, a, b, at, turn in (('Floor', W, D, (0.0, 0.0, 0.004), (0, 0, 0)), ('Ceiling', W, D, (0.0, 0.0, H), (P, 0, 0)), ('Left wall', D, H, (neg(half(W)), 0.0, half(H)), (P / 2, 0, P / 2)), ('Right wall', D, H, (half(W), 0.0, half(H)), (P / 2, 0, -P / 2)),
                               ('Far wall', W, H, (0.0, neg(half(D)), half(H)), (P / 2, 0, P)), ('Door wall left', side, H, (neg(off), half(D), half(H)), (P / 2, 0, 0)), ('Door wall right', side, H, (off, half(D), half(H)), (P / 2, 0, 0)),
                               ('Door wall head', dw, g.m('SUBTRACT', H, dh), (0.0, half(D), g.m('ADD', dh, half(g.m('SUBTRACT', H, dh)))), (P / 2, 0, 0))):
        q = g.n('GeometryNodeMeshGrid'); g.put(q.inputs['Size X'], a); g.put(q.inputs['Size Y'], b); q.inputs['Vertices X'].default_value = q.inputs['Vertices Y'].default_value = 2
        u = g.n('GeometryNodeStoreNamedAttribute', data_type='FLOAT2', domain='CORNER'); g.put(u.inputs['Geometry'], q.outputs['Mesh']); g.put(u.inputs['Name'], 'UVMap'); g.put(next(s for s in u.inputs if s.name == 'Value' and s.enabled), q.outputs['UV Map'])
        m = g.n('GeometryNodeSetMaterial'); g.put(m.inputs['Geometry'], u.outputs[0]); g.put(m.inputs['Material'], i[nm + ' finish']); t = g.n('GeometryNodeTransform'); g.put(t.inputs['Geometry'], m.outputs[0]); g.put(t.inputs['Translation'], g.xyz(*at)); g.put(t.inputs['Rotation'], turn)
        s = g.n('GeometryNodeSwitch', input_type='GEOMETRY'); g.put(s.inputs['Switch'], i[nm]); g.put(next(k for k in s.inputs if k.name == 'True'), t.outputs[0]); g.t.links.new(s.outputs[0], join.inputs[0])
    g.put(g.out, join.outputs[0]); return g.t
def shell_boxes(W, D, H, dw, dh):
    """where each part of the shell is, in the page's own axes, worked out apart from the nodes so it can check them"""
    s = (W - dw) / 2; w, d = W / 2, D / 2
    return {'Floor': (-w, .004, -d, w, .004, d), 'Ceiling': (-w, H, -d, w, H, d), 'Left wall': (-w, 0, -d, -w, H, d), 'Right wall': (w, 0, -d, w, H, d), 'Far wall': (-w, 0, d, w, H, d), 'Door wall left': (-w, 0, -d, -w + s, H, -d), 'Door wall right': (w - s, 0, -d, w, H, -d), 'Door wall head': (-dw / 2, dh, -d, dw / 2, H, -d)}

def holder(name, coll, group, vals):
    o = bpy.data.objects.new(name, bpy.data.meshes.new(name)); coll.objects.link(o); md = o.modifiers.new(name, 'NODES'); md.node_group = group; put_in(md, vals); return o
def colours(col):
    n = len(col) // 3; a = max(1, math.ceil(math.sqrt(n))); u = max(1, math.ceil(n / a)); im = bpy.data.images.new('Ceiling colours', a, u, float_buffer=True, is_data=True); b = np.zeros((a * u, 4), 'f'); b[:, 3] = 1; b[:n, :3] = np.array(col, 'f').reshape(-1, 3); im.pixels.foreach_set(b.ravel()); im.update(); im.pack(); return im, a, u

def far_off(a, b): return max(abs(x - y) for x, y in zip(a, b))
def to_page(co): return np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1)
def check_light(ob, GRD, shift):
    """the light each fitting throws starts under that very fitting"""
    dg = bpy.context.evaluated_depsgraph_get(); dg.update(); me = ob.evaluated_get(dg).data; co = np.empty(len(me.vertices) * 3, 'f'); me.vertices.foreach_get('co', co); got = to_page(co.reshape(-1, 4, 3).mean(1)); want = np.array(GRD['at']).reshape(-1, 3) + to_page(np.array(shift)[None])
    off = float(np.abs(got - want).max()) if len(got) == len(want) else 9.0; print('MASTER: the light of %d fittings, furthest %.2f mm off' % (len(got), off * 1000), flush=True)
    if off > TOL: sys.exit('MASTER: the ceiling light is not under its fittings: %d of %d, %.1f mm off' % (len(got), len(want), off * 1000))
def assemble(DIR, D, tag=''):
    """open the master, switch on and place this scene's pieces, check every one against the page. Returns the pieces to finish and light."""
    PL, MT = D['pieces']['list'], D['pieces']['mats']; sh, name = {}, {}
    def find(p): want = [name[m] for m in p['mats']]; return next((o for ms, o in sh.get(p['shape'], []) if ms == want), None)
    def lacks(L):
        seen, need = set(), []
        for p in L:
            k = (p['shape'], tuple(name[m] for m in p['mats']))
            if k not in seen and not find(p): need.append(p)
            seen.add(k)
        return need, len(seen)
    last, mine = [p for p in PL if not own(p, MT)], [p for p in PL if own(p, MT)]
    with Turn():
        if os.path.exists(MASTER): bpy.ops.wm.open_mainfile(filepath=MASTER, load_ui=False)
        sh, ma = index(); SIGS.clear(); SIGS.update(ma); name = naming(MT, SIGS); need, kinds = lacks(last); learn(DIR, need, name, tag); sh, _ = index()
        if need: [setattr(o, 'hide_render', True) or setattr(o, 'hide_viewport', True) for L in sh.values() for _, o in L]; grid_group('dots', 'lit'), shell_group(); [setattr(t, 'use_fake_user', True) for t in bpy.data.node_groups if t.type == 'GEOMETRY']; save(MASTER)
    print('MASTER: %d pieces in the scene, %d kinds, %d of them new to the master, %d kinds kept in it, %d pieces this scene alone has' % (len(PL), kinds, len(need), sum(map(len, sh.values())), len(mine)), flush=True)
    learn(DIR, lacks(mine)[0], name, tag); sh, _ = index(); [setattr(o, 'hide_render', True) or setattr(o, 'hide_viewport', True) for L in sh.values() for _, o in L]
    sc = bpy.context.scene; scene = bpy.data.collections.new('This scene'); sc.collection.children.link(scene); out = []; W_, D_, H_ = D.get('room') or (0, 0, 0); shell, fin = {}, {}
    if D.get('room'):   # the room itself from its size, wherever the page's own flat walls are exactly that
        dw, dh = D.get('door') or (0, 0); box = shell_boxes(W_, D_, H_, dw, dh)
        for p in PL:
            hit = next((k for k, b in box.items() if p['n'] == 4 and len(p['mats']) == 1 and k not in shell and p['path'].startswith('room#0/') and 'decor' not in p['path'] and far_off(p['box'], b) < TOL), None)
            if hit: shell[hit] = p['o']; fin[hit] = find(p).material_slots[0].material
        o = holder('Room', scene, shell_group(), dict({'Width': W_, 'Depth': D_, 'Height': H_, 'Door width': dw, 'Door height': dh}, **{k: True for k in shell}, **{k + ' finish': v for k, v in fin.items()})); out.append(o); o['lg_shell'] = json.dumps(sorted(shell))
    gone = set(shell.values()); part = {}; worst, n = 0.0, 0
    for p in PL:
        src = find(p)
        if p['o'].startswith('part_'): part[p['o'][5:]] = src; continue
        if p['o'] in gone: continue
        o = src.copy(); scene.objects.link(o); o.hide_render = o.hide_viewport = False; o.name = (p['dec'] or p['path'].split('/')[-1] or p['o'])[:50]; o['lg_o'] = p['o']; lo0, s0 = list(src['lg_lo']), list(src['lg_sz'])
        k = [a / b if b > 1e-6 else 1.0 for a, b in zip(p['sz'], s0)]; fit = Matrix.Translation(p['lo']) @ Matrix.Diagonal((*k, 1)) @ Matrix.Translation([-v for v in lo0])   # stretch the kept piece to this one's size, in its own axes
        o.parent = None; o.matrix_world = m2b(p['m']) @ fit @ AX.inverted(); out.append(o)
        co = np.empty(len(o.data.vertices) * 3, 'f'); o.data.vertices.foreach_get('co', co); M = np.array(o.matrix_world); w = to_page(co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]); off = far_off([*w.min(0), *w.max(0)], p['box']); worst = max(worst, off); n += 1
        if off > TOL: sys.exit('MASTER: piece %s (%s) is %.1f mm from where the page has it' % (p['o'], p['path'], off * 1000))
    GRD = D.get('grid')
    if GRD:
        im, a, u = colours(GRD['col']); val = {'Width': W_, 'Depth': D_, 'Light height': D['gl'], 'Spacing': GRD['sp'], 'Edge': 0.35, 'Colours': im, 'Colours across': a, 'Colours up': u}; kind = GRD['kind']; pre = 'dot_' if kind == 'dots' else 'bar_'
        for q in ('lit', 'body', 'cable'):
            src = part.get(pre + q)
            if not src or (q == 'cable' and GRD['sp'] <= 0.08): continue
            one = src.copy(); one.name = 'One ' + pre + q; one.parent = None; one.matrix_world = Matrix(); scene.objects.link(one); one.hide_viewport = False; one.hide_render = True; q == 'lit' and [m.__setitem__('grid_lit', 1) for m in one.data.materials]   # the repeated fitting itself is never drawn
            group = grid_group(kind, 'lit' if q == 'body' and kind == 'dots' else q); o = holder('Ceiling ' + pre + q, scene, group, dict(val, Fitting=one)); o['lg_grid'] = q; out.append(o)
    check(D, out, shell, worst, n); return out

def check(D, obs, shell, worst, n):
    """the node-built parts against the page: every wall and every light"""
    dg = bpy.context.evaluated_depsgraph_get(); dg.update(); lost = []
    for o in obs:
        if o.get('lg_shell') is not None and shell:
            me = o.evaluated_get(dg).to_mesh(); co = np.empty(len(me.vertices) * 3, 'f'); me.vertices.foreach_get('co', co); co = to_page(co.reshape(-1, 3)); got = [tuple([*co[list(f.vertices)].min(0), *co[list(f.vertices)].max(0)]) for f in me.polygons]; by = {p['o']: p for p in D['pieces']['list']}
            for k, v in shell.items():
                d = min((far_off(b, by[v]['box']) for b in got), default=9); worst = max(worst, d)
                if d > TOL: lost.append('%s is %.1f mm off' % (k, d * 1000))
            if len(got) != len(shell): lost.append('%d walls built for %d' % (len(got), len(shell)))
        elif o.get('lg_grid') == 'lit':
            at = np.array(D['grid']['at']).reshape(-1, 3); got = np.array([to_page(np.array(i.matrix_world.translation)[None])[0] for i in dg.object_instances if i.is_instance and i.parent and i.parent.original == o])
            if len(got) != len(at): lost.append('%d ceiling lights built, the page has %d' % (len(got), len(at)))
            else: d = float(np.abs(got - at).max()); worst = max(worst, d); d > TOL and lost.append('a ceiling light is %.1f mm off' % (d * 1000)); print('MASTER: %d of %d ceiling lights, furthest %.2f mm off' % (len(got), len(at), d * 1000), flush=True)
    if lost: sys.exit('MASTER: does not match the page: ' + '; '.join(lost))
    print('MASTER: match. %d pieces placed, %d walls from the room size, furthest %.2f mm from the page' % (n, len(shell), worst * 1000), flush=True)

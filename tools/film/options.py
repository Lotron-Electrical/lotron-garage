"""Optional pieces for the garage film, run inside blender_garage.py; both are off unless LOOK asks for them.
  LOOK rock_wall: 'wN'|'wS'|'wE'|'wW'   that wall in stacked natural stone (Lloyd 2026-12-19 21:15 "a cool feature wall could be a rock wall"). Stones sit behind the old wall face, so prints and the TV stay clear of them.
  LOOK rock_style: 'stack' (the natural brick look he called a good option) or 'boulder' (22:04 "a more rocky one, like boulders").
  LOOK aquarium: 'wN'|'wS'|'wE'|'wW'    that wall as a tropical reef tank (Lloyd 22:07 "a tropical fish aquarium as an option? Like, to replace one of the walls"), aquarium.py.
  LOOK bars: [[[x, y], [x, y]], ...]    ceiling bar lights between those points (Lloyd 21:16 "like the lights we did for the ngv render. That was black aluminium, diffuser on top and pixel strip inside").
REUSED for the bar: the NGV job's own CAD meshes and traced cover light, see ngv_bar.py.
Resource cost: about 60,000 faces for a wall.  Failure modes: an unknown wall name stops the render."""
import random, sys
HERE_ = os.path.dirname(os.path.abspath(__file__))
def _mesh(name, vs, fs, mt, smooth=False):
    me = bpy.data.meshes.new(name); me.from_pydata(vs, [], fs); me.materials.append(mt); o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    if smooth: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    return o

def rock_wall(nm):
    old = bpy.data.objects.get(nm)
    if nm not in ('wN', 'wS', 'wE', 'wW') or not old: sys.exit('GARAGE: rock_wall: no wall called %s' % nm)
    from mathutils import noise
    rnd = random.Random(7); wide = RX if nm in ('wN', 'wS') else RY
    put = {'wN': lambda u, z, d: (u, RY / 2 - d, z), 'wS': lambda u, z, d: (-u, -RY / 2 + d, z), 'wE': lambda u, z, d: (RX / 2 - d, -u, z), 'wW': lambda u, z, d: (-RX / 2 + d, u, z)}[nm]
    vs, fs, tone = [], [], []; NU, NZ = 7, 4; z = -0.06
    while z < RZ:
        h = rnd.uniform(0.055, 0.15); u = -wide / 2 - rnd.uniform(0.06, 0.3)
        while u < wide / 2 + 0.06:
            w = rnd.uniform(0.14, 0.52); proud = rnd.uniform(-0.055, 0.0); t = rnd.random(); base = len(vs); sd = rnd.uniform(0, 99)
            for j in range(NZ + 1):
                for i in range(NU + 1):
                    a_, b_ = i / NU, j / NZ; edge = i in (0, NU) or j in (0, NZ); uu, zz = u + 0.004 + a_ * (w - 0.008), z + 0.003 + b_ * (h - 0.006)
                    rough = noise.noise(Vector((uu * 9, zz * 14, sd))) * 0.016 + noise.noise(Vector((uu * 30, zz * 34, sd))) * 0.005
                    vs.append(put(uu, zz, -0.10 if edge else min(0.008, proud + rough)))      # the rim drops back into the joint
            for j in range(NZ):
                for i in range(NU): q = base + j * (NU + 1) + i; fs.append((q, q + 1, q + NU + 2, q + NU + 1)); tone.append(t)
            u += w
        z += h
    m, n, l = mat('rock'); b = n['Principled BSDF']; b.inputs['Roughness'].default_value = 0.82
    at = n.new('ShaderNodeAttribute'); at.attribute_name = 'tone'; nz_ = n.new('ShaderNodeTexNoise'); nz_.inputs['Scale'].default_value = 14; nz_.inputs['Detail'].default_value = 9
    ge = n.new('ShaderNodeNewGeometry'); l.new(ge.outputs['Position'], nz_.inputs['Vector']); mx = n.new('ShaderNodeMath'); mx.operation = 'MULTIPLY_ADD'; mx.inputs[1].default_value = 0.55; l.new(at.outputs['Fac'], mx.inputs[0])
    ha = n.new('ShaderNodeMath'); ha.operation = 'MULTIPLY'; ha.inputs[1].default_value = 0.45; l.new(nz_.outputs['Fac'], ha.inputs[0]); l.new(ha.outputs[0], mx.inputs[2])
    cr_ = n.new('ShaderNodeValToRGB'); el_ = cr_.color_ramp.elements; el_[0].position, el_[0].color = 0.1, (0.045, 0.042, 0.04, 1); el_[1].position, el_[1].color = 0.9, (0.36, 0.31, 0.25, 1); e_ = el_.new(0.5); e_.color = (0.15, 0.14, 0.13, 1)
    l.new(mx.outputs[0], cr_.inputs['Fac']); l.new(cr_.outputs['Color'], b.inputs['Base Color'])
    bp = n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = 0.55; bp.inputs['Distance'].default_value = 0.01; l.new(nz_.outputs['Fac'], bp.inputs['Height']); l.new(bp.outputs['Normal'], b.inputs['Normal'])
    o = _mesh('rock_' + nm, vs, fs, m); at_ = o.data.attributes.new('tone', 'FLOAT', 'FACE'); at_.data.foreach_set('value', tone)
    rc = bpy.data.collections.new('rocklit'); bpy.context.scene.collection.children.link(rc); rc.objects.link(o)      # a warm wash down the face from the ceiling line: side light is what makes the stone read
    for k in range(5):
        ld = bpy.data.lights.new('rock_wash', 'AREA'); ld.shape = 'RECTANGLE'; ld.size, ld.size_y = wide / 5, 0.05; ld.energy = LOOK['rock_wash']; ld.color = (1.0, 0.80, 0.58); lo_ = bpy.data.objects.new('rock_wash', ld); bpy.context.collection.objects.link(lo_)
        c_ = Vector(put((k - 2) * wide / 5, RZ - 0.03, 0.45)); lo_.location = c_; d_ = Vector(put((k - 2) * wide / 5, 0.7, 0.0)) - c_; lo_.rotation_euler = d_.to_track_quat('-Z', 'Y').to_euler()
        lo_.visible_camera = False; lo_.visible_glossy = False; lo_.light_linking.receiver_collection = rc
    old.location = old.location + Vector(put(0, 0, -0.11)) - Vector(put(0, 0, 0)); print('GARAGE: rock wall', nm, len(fs), 'faces', flush=True); return o

def _clear(nm):
    """a whole-wall feature takes the place of what hung on that wall: prints, shelves, the TV the workbench, the lounge and the wheel rack, any decor centred within 1.3 m of it; the house door stays"""
    bpy.context.view_layer.update(); got = []
    for o in [o for o in bpy.data.objects if o.type == 'MESH' and o in globals().get('dec', ())]:
        c_ = sum((o.matrix_world @ Vector(q) for q in o.bound_box), Vector()) / 8; gap = {'wN': RY / 2 - c_.y, 'wS': c_.y + RY / 2, 'wE': RX / 2 - c_.x, 'wW': c_.x + RX / 2}[nm]
        if gap < 1.3 and o.name.startswith('dec_'): o.hide_render = True; got.append(o.name)
    print('GARAGE: taken off', nm, len(got), got[:40], flush=True)
def _wash(nm, rc, put, wide, energy, n_, reach):
    for k in range(n_):
        ld = bpy.data.lights.new('rock_spot', 'SPOT'); ld.energy = energy; ld.spot_size = math.radians(110); ld.spot_blend = 0.9; ld.shadow_soft_size = 0.03; ld.color = (1.0, 0.78, 0.54); lo_ = bpy.data.objects.new('rock_spot', ld); bpy.context.collection.objects.link(lo_)
        u_ = (k + 0.5 - n_ / 2) * wide / n_; c_ = Vector(put(u_, RZ - 0.05, reach)); lo_.location = c_; lo_.rotation_euler = (Vector(put(u_ + 0.12, 1.15, -0.1)) - c_).to_track_quat('-Z', 'Y').to_euler(); lo_.visible_camera = False; lo_.visible_glossy = False; lo_.light_linking.receiver_collection = rc
def boulder_wall(nm):
    """big fused boulders, boulders.py; the deepest crevices go 0.55 m behind the old wall face, the fronts stay at it"""
    old = bpy.data.objects.get(nm)
    if nm not in ('wN', 'wS', 'wE', 'wW') or not old: sys.exit('GARAGE: boulders: no wall called %s' % nm)
    import sys as _s; _s.path.insert(0, HERE_); import numpy as np, boulders
    wide = RX if nm in ('wN', 'wS') else RY; put = {'wN': lambda u, z, d: (u, RY / 2 - d, z), 'wS': lambda u, z, d: (-u, -RY / 2 + d, z), 'wE': lambda u, z, d: (RX / 2 - d, -u, z), 'wW': lambda u, z, d: (-RX / 2 + d, u, z)}[nm]
    u, z, d, tone = boulders.height(wide + 0.8, RZ + 0.5); z = z - 0.2; r_, c_ = u.shape; i = np.arange(r_ * c_).reshape(r_, c_); fs = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4).tolist()
    m, n, l = mat('boulder'); b = n['Principled BSDF']; b.inputs['Roughness'].default_value = 0.88; b.inputs['Specular IOR Level'].default_value = 0.3; at = n.new('ShaderNodeAttribute'); at.attribute_name = 'tone'; ge = n.new('ShaderNodeNewGeometry')
    g1 = n.new('ShaderNodeTexNoise'); g1.inputs['Scale'].default_value = 45; g1.inputs['Detail'].default_value = 10; g1.inputs['Roughness'].default_value = 0.7; l.new(ge.outputs['Position'], g1.inputs['Vector'])
    cr_ = n.new('ShaderNodeValToRGB'); el_ = cr_.color_ramp.elements; el_[0].position, el_[0].color = 0.15, (0.10, 0.10, 0.105, 1); el_[1].position, el_[1].color = 0.92, (0.30, 0.215, 0.14, 1); e_ = el_.new(0.55); e_.color = (0.19, 0.175, 0.155, 1); l.new(at.outputs['Fac'], cr_.inputs['Fac'])
    sp = n.new('ShaderNodeMapRange'); sp.inputs['From Min'].default_value = 0.3; sp.inputs['From Max'].default_value = 0.7; sp.inputs['To Min'].default_value = 0.45; sp.inputs['To Max'].default_value = 1.5; l.new(g1.outputs['Fac'], sp.inputs['Value'])
    mv = n.new('ShaderNodeVectorMath'); mv.operation = 'SCALE'; l.new(cr_.outputs['Color'], mv.inputs[0]); l.new(sp.outputs['Result'], mv.inputs['Scale']); l.new(mv.outputs[0], b.inputs['Base Color'])
    bp = n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = 0.7; bp.inputs['Distance'].default_value = 0.012; l.new(g1.outputs['Fac'], bp.inputs['Height']); l.new(bp.outputs['Normal'], b.inputs['Normal'])
    o = _mesh('boulders_' + nm, [put(*v) for v in zip(u.ravel().tolist(), z.ravel().tolist(), d.ravel().tolist())], fs, m); a_ = o.data.attributes.new('tone', 'FLOAT', 'POINT'); a_.data.foreach_set('value', tone.ravel().astype(np.float32))
    rc = bpy.data.collections.new('boulderlit'); bpy.context.scene.collection.children.link(rc); rc.objects.link(o); _wash(nm, rc, put, wide, LOOK['rock_wash'] * 3.2, 7, 0.75)
    _clear(nm); old.location = old.location + Vector(put(0, 0, -0.7)) - Vector(put(0, 0, 0)); print('GARAGE: boulder wall', nm, len(fs), 'faces', flush=True); return o

def aquarium(nm):
    """a reef tank the size of the wall, 0.9 m deep behind the old wall face, black plinth and hood; returns the per-frame swim function. Water is not a volume: things turn blue with depth behind the glass, which is what reads, and costs nothing."""
    old = bpy.data.objects.get(nm)
    if nm not in ('wN', 'wS', 'wE', 'wW') or not old: sys.exit('GARAGE: aquarium: no wall called %s' % nm)
    import sys as _s; _s.path.insert(0, HERE_); import numpy as np, aquarium as aq
    wide = RX if nm in ('wN', 'wS') else RY; A_ = {'wN': ((1, 0, 0), (0, -1, 0), (0, RY / 2, 0)), 'wS': ((-1, 0, 0), (0, 1, 0), (0, -RY / 2, 0)), 'wE': ((0, -1, 0), (-1, 0, 0), (RX / 2, 0, 0)), 'wW': ((0, 1, 0), (1, 0, 0), (-RX / 2, 0, 0))}[nm]; M_ = np.array([A_[0], (0, 0, 1), A_[1]], float); O_ = np.array(A_[2], float)
    room = lambda P: np.asarray(P, float) @ M_ + O_; rc = bpy.data.collections.new('tanklit'); bpy.context.scene.collection.children.link(rc)
    def wet(name, rough=0.6, caustic=True, spec=0.3):      # surface colour x moving light ripples, then blue with distance into the tank
        m, n, l = mat(name); b = n['Principled BSDF']; b.inputs['Roughness'].default_value = rough; b.inputs['Specular IOR Level'].default_value = spec; at = n.new('ShaderNodeAttribute'); at.attribute_name = 'col'; ge = n.new('ShaderNodeNewGeometry')
        mv = n.new('ShaderNodeVectorMath'); mv.operation = 'SCALE'; l.new(at.outputs['Color'], mv.inputs[0]); mv.inputs['Scale'].default_value = 1.0; l.new(mv.outputs[0], b.inputs['Base Color'])
        if name in ('reef_rock', 'sand'):      # pitted rock, grainy sand
            gz = n.new('ShaderNodeTexNoise'); gz.inputs['Scale'].default_value = 34 if name == 'reef_rock' else 160; gz.inputs['Detail'].default_value = 8; gz.inputs['Roughness'].default_value = 0.65; l.new(ge.outputs['Position'], gz.inputs['Vector']); gb = n.new('ShaderNodeBump'); gb.inputs['Strength'].default_value = 0.9; gb.inputs['Distance'].default_value = 0.02 if name == 'reef_rock' else 0.004; l.new(gz.outputs['Fac'], gb.inputs['Height']); l.new(gb.outputs['Normal'], b.inputs['Normal'])
        if caustic:
            vo = n.new('ShaderNodeTexVoronoi'); vo.voronoi_dimensions = '4D'; vo.feature = 'SMOOTH_F1'; vo.inputs['Scale'].default_value = 6.5; vo.inputs['Smoothness'].default_value = 0.35; fl = n.new('ShaderNodeVectorMath'); fl.operation = 'MULTIPLY'; fl.inputs[1].default_value = (1, 1, 0.25); l.new(ge.outputs['Position'], fl.inputs[0]); l.new(fl.outputs[0], vo.inputs['Vector']); ripples.append(vo.inputs['W'])
            mr = n.new('ShaderNodeMapRange'); mr.interpolation_type = 'SMOOTHSTEP'; mr.inputs['From Min'].default_value = 0.35; mr.inputs['From Max'].default_value = 0.75; mr.inputs['To Min'].default_value = 0.75; mr.inputs['To Max'].default_value = 2.3; l.new(vo.outputs['Distance'], mr.inputs['Value']); l.new(mr.outputs['Result'], mv.inputs['Scale'])
        dt = n.new('ShaderNodeVectorMath'); dt.operation = 'DOT_PRODUCT'; dt.inputs[1].default_value = [-v for v in A_[1]]; l.new(ge.outputs['Position'], dt.inputs[0]); dp = n.new('ShaderNodeMapRange'); base = -float(np.dot(A_[1], O_)); dp.inputs['From Min'].default_value = base; dp.inputs['From Max'].default_value = base + aq.DEPTH; dp.inputs['To Max'].default_value = 0.55; l.new(dt.outputs['Value'], dp.inputs['Value'])
        em = n.new('ShaderNodeEmission'); em.inputs['Color'].default_value = (0.004, 0.07, 0.26, 1); em.inputs['Strength'].default_value = LOOK['aqua_blue']; mx = n.new('ShaderNodeMixShader'); l.new(dp.outputs['Result'], mx.inputs['Fac']); l.new(b.outputs[0], mx.inputs[1]); l.new(em.outputs[0], mx.inputs[2]); l.new(mx.outputs[0], n['Material Output'].inputs['Surface']); return m
    ripples = []
    def put(name, P, F, C, m, smooth=True):
        o = _mesh(name, [Vector(p) for p in room(P)], F, m, smooth); a_ = o.data.attributes.new('col', 'FLOAT_COLOR', 'POINT'); a_.data.foreach_set('color', np.hstack([np.asarray(C, float), np.ones((len(P), 1))]).astype(np.float32).ravel()); rc.objects.link(o); return o
    for name, P, F, C in aq.reef(wide + 0.1): put('tank_' + name, P, F, C, wet(name, 0.9 if name != 'coral' else 0.5))
    sch = aq.School(wide); shoal = put('tank_fish', sch.at(0), sch.faces, sch.colours, wet('fish', 0.35, False, 0.6))
    # back and ends: lit water, light at the top, deep at the foot
    m, n, l = mat('tank_back'); ge = n.new('ShaderNodeNewGeometry'); sx = n.new('ShaderNodeSeparateXYZ'); l.new(ge.outputs['Position'], sx.inputs[0]); mr = n.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = aq.FLOOR; mr.inputs['From Max'].default_value = aq.TOP; l.new(sx.outputs[2], mr.inputs['Value']); cr_ = n.new('ShaderNodeValToRGB'); el_ = cr_.color_ramp.elements
    el_[0].color = (0.001, 0.018, 0.085, 1); el_[1].color = (0.05, 0.42, 0.95, 1); e_ = el_.new(0.6); e_.color = (0.004, 0.10, 0.40, 1); l.new(mr.outputs['Result'], cr_.inputs['Fac']); em = n.new('ShaderNodeEmission'); em.inputs['Strength'].default_value = LOOK['aqua_blue']; l.new(cr_.outputs['Color'], em.inputs['Color']); l.new(em.outputs[0], n['Material Output'].inputs['Surface'])
    w2, D = wide / 2 + 0.05, aq.DEPTH; _mesh('tank_back', [Vector(p) for p in room([(-w2, 0, 0), (-w2, RZ, 0), (-w2, 0, -D), (-w2, RZ, -D), (w2, 0, -D), (w2, RZ, -D), (w2, 0, 0), (w2, RZ, 0)])], [(0, 2, 3, 1), (2, 4, 5, 3), (4, 6, 7, 5)], m)
    # the waterline from below: a rippling mirror with the lamps in it
    m, n, l = mat('tank_top'); b = n['Principled BSDF']; b.inputs['Base Color'].default_value = (0.35, 0.6, 0.8, 1); b.inputs['Metallic'].default_value = 1; b.inputs['Roughness'].default_value = 0.08; nz_ = n.new('ShaderNodeTexNoise'); nz_.noise_dimensions = '4D'; nz_.inputs['Scale'].default_value = 7; ge = n.new('ShaderNodeNewGeometry'); l.new(ge.outputs['Position'], nz_.inputs['Vector']); ripples.append(nz_.inputs['W']); bp = n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = 0.5; bp.inputs['Distance'].default_value = 0.05; l.new(nz_.outputs['Fac'], bp.inputs['Height']); l.new(bp.outputs['Normal'], b.inputs['Normal'])
    b.inputs['Emission Color'].default_value = (0.25, 0.65, 1, 1); b.inputs['Emission Strength'].default_value = 0.35 * LOOK['aqua_blue']; _mesh('tank_top', [Vector(p) for p in room([(-w2, aq.TOP, 0), (w2, aq.TOP, 0), (w2, aq.TOP, -D), (-w2, aq.TOP, -D)])], [(0, 1, 2, 3)], m)
    # plinth, hood, trim and the glass
    m, n, l = mat('tank_case'); b = n['Principled BSDF']; b.inputs['Base Color'].default_value = (0.006, 0.006, 0.007, 1); b.inputs['Roughness'].default_value = 0.35
    def box(z0, z1, d0, d1, u0=-w2, u1=w2): _mesh('tank_case', [Vector(p) for p in room([(u, z, d) for u in (u0, u1) for z in (z0, z1) for d in (d0, d1)])], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], m)
    box(0, aq.FLOOR + 0.05, -0.04, 0.012); box(aq.TOP - 0.03, RZ, -0.04, 0.012); box(aq.FLOOR, aq.TOP, -0.04, 0.006, -w2, -w2 + 0.09); box(aq.FLOOR, aq.TOP, -0.04, 0.006, w2 - 0.09, w2)
    m, n, l = mat('tank_glass'); tr = n.new('ShaderNodeBsdfTransparent'); tr.inputs['Color'].default_value = (0.93, 0.98, 0.97, 1); gl = n.new('ShaderNodeBsdfGlossy'); gl.inputs['Roughness'].default_value = 0.0; fr = n.new('ShaderNodeFresnel'); fr.inputs['IOR'].default_value = 1.45; mx = n.new('ShaderNodeMixShader'); l.new(fr.outputs[0], mx.inputs['Fac']); l.new(tr.outputs[0], mx.inputs[1]); l.new(gl.outputs[0], mx.inputs[2]); l.new(mx.outputs[0], n['Material Output'].inputs['Surface'])
    _mesh('tank_glass', [Vector(p) for p in room([(-w2, aq.FLOOR, -0.02), (w2, aq.FLOOR, -0.02), (w2, aq.TOP, -0.02), (-w2, aq.TOP, -0.02)])], [(0, 1, 2, 3)], m)
    for k in range(5):      # reef lamps under the hood, on the tank only
        ld = bpy.data.lights.new('tank_lamp', 'AREA'); ld.shape = 'RECTANGLE'; ld.size, ld.size_y = wide / 5 * .7, 0.3; ld.energy = LOOK['aqua_lamp']; ld.color = (0.72, 0.88, 1.0); lo_ = bpy.data.objects.new('tank_lamp', ld); bpy.context.collection.objects.link(lo_); p_ = room([((k - 2) * wide / 5, aq.TOP - 0.04, -0.22)])[0]; q_ = room([((k - 2) * wide / 5, 0.6, -0.50)])[0]
        lo_.location = p_; lo_.rotation_euler = (Vector(q_) - Vector(p_)).to_track_quat('-Z', 'Y').to_euler(); lo_.visible_camera = False; lo_.visible_glossy = False; lo_.light_linking.receiver_collection = rc
    ld = bpy.data.lights.new('tank_spill', 'AREA'); ld.shape = 'RECTANGLE'; ld.size, ld.size_y = wide * .9, 2.0; ld.energy = LOOK['aqua_spill']; ld.color = (0.15, 0.5, 1.0); lo_ = bpy.data.objects.new('tank_spill', ld); bpy.context.collection.objects.link(lo_); lo_.location = room([(0, 1.5, 0.05)])[0]; lo_.rotation_euler = Vector(A_[1]).to_track_quat('-Z', 'Y').to_euler(); lo_.visible_camera = False; lo_.visible_glossy = False      # the tank's blue on the car and floor
    _clear(nm); old.location = old.location - Vector(A_[1]) * 1.2; print('GARAGE: aquarium', nm, len(sch.f), 'fish', flush=True)
    def swim(f):
        t = f / FPS; shoal.data.vertices.foreach_set('co', room(sch.at(t)).astype(np.float32).ravel()); shoal.data.update()
        for w in ripples: w.default_value = t * 0.35
    return swim

def ngv_bars(runs):
    """The NGV bar itself: ngv_bar.npz holds the job's CAD meshes and the traced light table of its smoky cover (ngv_bar.py). Whole 1.5 m bars end to end from each run's start, a closed cap at both run ends."""
    import colorsys, json as js, sys; sys.path.insert(0, HERE_)
    import numpy as np, ngv_bar
    Z = np.load(os.path.join(HERE_, 'ngv_bar.npz')); T = js.loads(str(Z['table'])); BAR = float(Z['profile_p'][:, 2].max()); nS = T['n_s']; hue, span = LOOK['bars_hue']; SEAT = 33.3
    al, n, l = mat('bar_black'); b = n['Principled BSDF']; b.inputs['Base Color'].default_value = (0.0037, 0.0037, 0.0044, 1); b.inputs['Metallic'].default_value = 0.55; b.inputs['Roughness'].default_value = 0.42
    for q, (a_, c_) in enumerate(runs):
        a3, c3 = Vector((*a_, RZ - 0.0015)), Vector((*c_, RZ - 0.0015)); t = (c3 - a3).normalized(); side = Vector((t.y, -t.x, 0)); nb = max(1, round((c3 - a3).length * 1000 / BAR)); full = nb * BAR
        if abs((c3 - a3).length * 1000 - full) > 60: sys.exit('GARAGE: bars: run %d is %.2f m, not whole %.2f m bars' % (q, (c3 - a3).length, BAR / 1000))
        leds = np.concatenate([Z['leds'] + k * BAR for k in range(nb)]); cols = [[v ** 2.2 for v in colorsys.hsv_to_rgb((hue + span * z / full) % 1, 0.93, 1)] for z in leds]
        zs = np.arange(-4, full + 4, 2.0) + 1; lum = ngv_bar.light(list(zip(leds, cols)), zs, T); lum /= np.percentile(lum.max(2), 99)
        im = bpy.data.images.new(f'bar_light{q}', nS, len(zs), float_buffer=True); im.colorspace_settings.name = 'Non-Color'; px = np.ones((len(zs), nS, 4), np.float32); px[..., :3] = lum; im.pixels.foreach_set(px.ravel())
        sm, n, l = mat(f'bar_smoke{q}'); b = n['Principled BSDF']; b.inputs['Base Color'].default_value = (0.0037, 0.0037, 0.0044, 1); b.inputs['Roughness'].default_value = 0.38; b.inputs['IOR'].default_value = 1.585; b.inputs['Emission Strength'].default_value = LOOK['bars_glow']
        tx = n.new('ShaderNodeTexImage'); tx.image = im; tx.extension = 'EXTEND'; at = n.new('ShaderNodeAttribute'); at.attribute_name = 'seat'; mx = n.new('ShaderNodeVectorMath'); mx.operation = 'SCALE'; l.new(tx.outputs['Color'], mx.inputs[0]); l.new(at.outputs['Fac'], mx.inputs['Scale']); l.new(mx.outputs[0], b.inputs['Emission Color'])
        sr = n.new('ShaderNodeMapRange'); sr.interpolation_type = 'SMOOTHSTEP'; sr.inputs['From Min'].default_value = SEAT - 0.6; sr.inputs['From Max'].default_value = SEAT + 0.6; l.new(at.outputs['Fac'], sr.inputs['Value']); l.new(sr.outputs['Result'], mx.inputs['Scale'])      # a cap end glows only above the seat
        def put(key, dz, m, lit):
            P = Z[key + '_p'].astype(float); F = Z[key + '_i']; o = _mesh(f'bar_{key}{q}', [a3 + t * ((z + dz) / 1000) + side * (x / 1000) - Vector((0, 0, y / 1000)) for x, y, z in P], F.tolist(), m)
            if lit:
                st = np.full(len(P), T['s_face_centre']) if key.startswith('end') else ngv_bar.station(P, T); uv = o.data.uv_layers.new(name='UVMap'); vi = np.empty(len(o.data.loops), int); o.data.loops.foreach_get('vertex_index', vi)
                uv.data.foreach_set('uv', np.stack([(st[vi] + 0.5) / nS, (P[vi, 2] + dz - zs[0] + 1) / (2 * len(zs))], 1).astype(np.float32).ravel()); e = o.data.attributes.new('seat', 'FLOAT', 'POINT'); e.data.foreach_set('value', (P[:, 1] if key.startswith('end') else P[:, 1] * 0 + 99).astype(np.float32))
        for k in range(nb): put('profile', k * BAR, al, 0); put('cap_body', k * BAR, sm, 1); put('legs', k * BAR, sm, 1)
        put('end_cap_bot', 0, sm, 1); put('end_cap_top', (nb - 1) * BAR, sm, 1)
    print('GARAGE: bars', len(runs), flush=True)
if LOOK['rock_style'] not in ('stack', 'boulder'): sys.exit('GARAGE: rock_style: no style called %s' % LOOK['rock_style'])
if LOOK['rock_wall']: (boulder_wall if LOOK['rock_style'] == 'boulder' else rock_wall)(LOOK['rock_wall'])
if LOOK['bars']: ngv_bars(LOOK['bars'])
if LOOK['aquarium']:
    _swim, _at_dry = aquarium(LOOK['aquarium']), at_frame
    def at_frame(f): _at_dry(f); _swim(f)

"""Optional pieces for the garage film, run inside blender_garage.py; both are off unless LOOK asks for them.
  LOOK rock_wall: 'wN'|'wS'|'wE'|'wW'   that wall in stacked natural stone (Lloyd 2026-12-19 21:15 "a cool feature wall could be a rock wall"). Stones sit behind the old wall face, so prints and the TV stay clear of them.
  LOOK bars: [[[x, y], [x, y]], ...]    ceiling bar lights between those points (Lloyd 21:16 "like the lights we did for the ngv render. That was black aluminium, diffuser on top and pixel strip inside").
REUSED for the bar: ngv-hall-model/game/fixture.js (NGV-PX-20x45): 20 mm wide, 45 mm deep, 2 mm walls, 18 mm face, 60 pixels a metre, black anodised body (0x0c0c0e, metal 0.55, rough 0.5).
Resource cost: about 60,000 faces for a wall.  Failure modes: an unknown wall name stops the render."""
import random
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
        c_ = Vector(put((k - 2) * wide / 5, RZ - 0.03, 0.45)); lo_.location = c_; d_ = Vector(put((k - 2) * wide / 5, 0.7, 0.0)) - c_; lo_.rotation_euler = d_.to_track_quat('-Z', 'X' if nm in ('wE', 'wW') else 'Y').to_euler()
        lo_.visible_camera = False; lo_.visible_glossy = False; lo_.light_linking.receiver_collection = rc
    old.location = old.location + Vector(put(0, 0, -0.11)) - Vector(put(0, 0, 0)); print('GARAGE: rock wall', nm, len(fs), 'faces', flush=True); return o

EXT_W, EXT_D, WALL, FACE_W, PITCH_ = 0.020, 0.045, 0.002, 0.018, 1 / 60
def ngv_bars(runs, open_end=False):
    m, n, l = mat('bar_black'); b = n['Principled BSDF']; b.inputs['Base Color'].default_value = (0.0037, 0.0037, 0.0044, 1); b.inputs['Metallic'].default_value = 0.55; b.inputs['Roughness'].default_value = 0.5
    pc, n2, l2 = mat('bar_strip'); n2['Principled BSDF'].inputs['Base Color'].default_value = (0.6, 0.6, 0.6, 1)
    fm, fn, fl = mat('bar_face'); fb = fn['Principled BSDF']; fb.inputs['Base Color'].default_value = (0.003, 0.003, 0.004, 1); fb.inputs['Roughness'].default_value = 0.25
    ca = fn.new('ShaderNodeAttribute'); ca.attribute_name = 'px'; fl.new(ca.outputs['Color'], fb.inputs['Emission Color']); fb.inputs['Emission Strength'].default_value = 1.6
    import colorsys
    for a_, c_ in runs:
        a3, c3 = Vector((*a_, RZ - 0.002)), Vector((*c_, RZ - 0.002)); t = (c3 - a3).normalized(); s_ = Vector((-t.y, t.x, 0)); L = (c3 - a3).length
        def box(nm, u0, u1, v0, v1, d0, d1, mt):      # along, across, down from the ceiling
            P8 = [a3 + t * u + s_ * v - Vector((0, 0, d)) for u in (u0, u1) for v in (v0, v1) for d in (d0, d1)]
            return _mesh(nm, P8, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], mt)
        h = EXT_W / 2; box('bar_back', 0, L, -h, h, 0, WALL, m); box('bar_l', 0, L, -h, -h + WALL, 0, EXT_D, m); box('bar_r', 0, L, h - WALL, h, 0, EXT_D, m)
        if not open_end: box('bar_cap0', -WALL, 0, -h, h, 0, EXT_D, m); box('bar_cap1', L, L + WALL, -h, h, 0, EXT_D, m)
        box('bar_pcb', 0.001, L, -0.005, 0.005, WALL, WALL + 0.001, pc); N_ = int(L / PITCH_); vs, fs, col = [], [], []
        def px_(k): return [c * (0.55 + 0.45 * math.cos(k * 0.22)) for c in colorsys.hsv_to_rgb((0.55 + 0.35 * k / max(1, N_)) % 1, 0.9, 1)]
        for k in range(N_):      # the diffuser blends each pixel into the next; the pixel itself sits on the strip behind it
            for v0, v1, u0, u1, d, g, nx in ((-FACE_W / 2 + .001, FACE_W / 2 - .001, 0, 1, EXT_D - 0.0005, 1.0, 1), (-0.0025, 0.0025, 0.35, 0.65, WALL + 0.0025, 1.4, 0)):
                q = len(vs); vs += [a3 + t * ((k + u) * PITCH_) + s_ * v - Vector((0, 0, d)) for u, v in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))]; fs.append((q, q + 1, q + 2, q + 3))
                for kk in (k, k + nx, k + nx, k): col.append((*[c * g for c in px_(kk)], 1))
        o = _mesh('bar_face', vs, fs, fm); at_ = o.data.attributes.new('px', 'FLOAT_COLOR', 'CORNER'); at_.data.foreach_set('color', [x for c in col for x in c])
    print('GARAGE: bars', len(runs), flush=True)
if LOOK['rock_wall']: rock_wall(LOOK['rock_wall'])
if LOOK['bars']: ngv_bars(LOOK['bars'], LOOK['bars_open'])

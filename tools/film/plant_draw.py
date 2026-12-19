"""Draws plant.py's two rubber plants in Blender, run inside blender_garage.py when the decor is on. plant_frame(cams) sets the leaves for a frame.
Resource cost: about 9,000 faces for leaves, 25,000 for soil.  Failure modes: none of its own."""
import plant, numpy as np
from mathutils import noise as _ns
def _pm(name, rough, spec=0.5):
    m_, n_, l_ = mat(name); b_ = n_['Principled BSDF']; b_.inputs['Roughness'].default_value = rough; b_.inputs['Specular IOR Level'].default_value = spec; return m_, n_, l_, b_
def _ramp(n_, stops):
    r_ = n_.new('ShaderNodeValToRGB'); e_ = r_.color_ramp.elements
    for i_, (p_, c_) in enumerate(stops): k_ = e_[i_] if i_ < 2 else e_.new(p_); k_.position = p_; k_.color = (*c_, 1)
    return r_
def _obj(nm, vs, fs, mt, at_, smooth=True):
    me = bpy.data.meshes.new(nm); me.from_pydata([tuple(v) for v in vs], [], fs); me.materials.append(mt); me.polygons.foreach_set('use_smooth', [smooth] * len(me.polygons))
    o_ = bpy.data.objects.new(nm, me); o_.location = at_; bpy.context.collection.objects.link(o_); dec.append(o_); return o_
def _lathe(prof, seg):
    vs = [(r_ * math.cos(k * math.tau / seg), r_ * math.sin(k * math.tau / seg), z_) for r_, z_ in prof for k in range(seg)]
    return vs, [(a_ * seg + k, a_ * seg + (k + 1) % seg, (a_ + 1) * seg + (k + 1) % seg, (a_ + 1) * seg + k) for a_ in range(len(prof) - 1) for k in range(seg)]
# leaf: dark gloss green, pale rib and side veins, dull underside; the stalk and the rib are one colour so the join reads
leafm, n_, l_, b_ = _pm('plant_leaf', 0.28); at_ = n_.new('ShaderNodeAttribute'); at_.attribute_name = 'tu'; sx = n_.new('ShaderNodeSeparateXYZ'); l_.new(at_.outputs['Vector'], sx.inputs[0])
def _m(op, a_, c_, d_=None):
    k_ = n_.new('ShaderNodeMath'); k_.operation = op
    for i_, v_ in enumerate((a_, c_, d_)):
        if v_ is None: continue
        if isinstance(v_, (int, float)): k_.inputs[i_].default_value = v_
        else: l_.new(v_, k_.inputs[i_])
    return k_.outputs[0]
au = _m('ABSOLUTE', sx.outputs[1], 0); rib = _m('SUBTRACT', 1.0, _m('MINIMUM', _m('DIVIDE', au, 0.07), 1.0)); vein = _m('POWER', _m('ABSOLUTE', _m('SINE', _m('MULTIPLY', _m('SUBTRACT', sx.outputs[0], _m('MULTIPLY', au, 0.12)), 44.0), 0), 0), 30.0)
line = _m('MAXIMUM', _m('MAXIMUM', rib, _m('MULTIPLY', vein, 0.22)), sx.outputs[2]); rp_ = _ramp(n_, [(0.0, (0.012, 0.038, 0.014)), (1.0, (0.085, 0.13, 0.045))]); l_.new(line, rp_.inputs[0])
gb = n_.new('ShaderNodeNewGeometry'); mx_ = n_.new('ShaderNodeMix'); mx_.data_type = 'RGBA'; l_.new(gb.outputs['Backfacing'], mx_.inputs[0]); l_.new(rp_.outputs[0], mx_.inputs[6]); mx_.inputs[7].default_value = (0.075, 0.10, 0.04, 1); l_.new(mx_.outputs[2], b_.inputs['Base Color'])
woodm, _, _, b_ = _pm('plant_stem', 0.75); b_.inputs['Base Color'].default_value = (0.085, 0.058, 0.035, 1)
potm, n_, l_, b_ = _pm('plant_pot', 0.85); nz_ = n_.new('ShaderNodeTexNoise'); nz_.inputs['Scale'].default_value = 60; nz_.inputs['Detail'].default_value = 6; rp_ = _ramp(n_, [(0.3, (0.10, 0.10, 0.10)), (0.75, (0.19, 0.185, 0.18))]); l_.new(nz_.outputs['Fac'], rp_.inputs[0]); l_.new(rp_.outputs[0], b_.inputs['Base Color'])
soilm, n_, l_, b_ = _pm('plant_soil', 1.0, 0.1); at_ = n_.new('ShaderNodeAttribute'); at_.attribute_name = 'tone'; rp_ = _ramp(n_, [(0.0, (0.012, 0.007, 0.004)), (0.93, (0.085, 0.048, 0.026)), (0.97, (0.42, 0.40, 0.36))]); l_.new(at_.outputs['Fac'], rp_.inputs[0]); l_.new(rp_.outputs[0], b_.inputs['Base Color'])
PLANTS_ = []
for pi_, spec_ in enumerate(plant.PLANTS):
    pl = plant.build(spec_); at3 = Vector(pl['at']); R_, r_, ph_ = pl['pot']; so_ = pl['soil']; rnd_ = np.random.default_rng(50 + pi_)
    _obj('plant_pot', *_lathe([(0.0, 0.002), (r_ * .97, 0.002), (r_, 0.008), (R_ - 0.003, ph_ - 0.006), (R_ - 0.006, ph_), (R_ - 0.014, ph_), (R_ - 0.018, ph_ - 0.005), (R_ - 0.022, so_ - 0.03)], 56), potm, at3)
    for pts_, rad_ in pl['stems']:
        pts_ = np.vstack([pts_, pts_[-1] + (pts_[-1] - pts_[-2]) * 1.1]); rad_ = np.append(rad_, 0.0006)      # ends in a closed growing tip
        vs = [tuple(p_ + np.array([math.cos(k * math.tau / 10), math.sin(k * math.tau / 10), 0]) * q_) for p_, q_ in zip(pts_, rad_)for k in range(10)]
        _obj('plant_stem', vs, [(a_ * 10 + k, a_ * 10 + (k + 1) % 10, (a_ + 1) * 10 + (k + 1) % 10, (a_ + 1) * 10 + k) for a_ in range(len(pts_) - 1) for k in range(10)], woodm, at3)
    # soil: an uneven bed with loose crumbs of every size on it, a few pale perlite bits
    ri = R_ - 0.0195; G_ = 90; vs, fs, tone, ix = [], [], [], {}
    hgt = lambda x_, y_: so_ + 0.006 * _ns.noise(Vector((x_ * 22, y_ * 22, pi_))) + 0.004 * _ns.noise(Vector((x_ * 70, y_ * 70, 3))) + 0.0025 * _ns.noise(Vector((x_ * 190, y_ * 190, 9)))
    for a_ in range(G_ + 1):
        for k in range(G_):
            q_ = ri * a_ / G_; x_, y_ = q_ * math.cos(k * math.tau / G_), q_ * math.sin(k * math.tau / G_); vs.append((x_, y_, hgt(x_, y_)))
    for a_ in range(G_):
        for k in range(G_): fs.append((a_ * G_ + k, a_ * G_ + (k + 1) % G_, (a_ + 1) * G_ + (k + 1) % G_, (a_ + 1) * G_ + k)); xy_ = vs[a_ * G_ + k]; tone.append(0.32 + 0.35 * _ns.noise(Vector((xy_[0] * 130, xy_[1] * 130, 5))) + 0.2 * _ns.noise(Vector((xy_[0] * 30, xy_[1] * 30, 2))))
    ico = [(0, 0, 1), (.894, 0, .447), (.276, .851, .447), (-.724, .526, .447), (-.724, -.526, .447), (.276, -.851, .447), (.724, .526, -.447), (-.276, .851, -.447), (-.894, 0, -.447), (-.276, -.851, -.447), (.724, -.526, -.447), (0, 0, -1)]
    icf = [(0, 1, 2), (0, 2, 3), (0, 3, 4), (0, 4, 5), (0, 5, 1), (1, 6, 2), (2, 7, 3), (3, 8, 4), (4, 9, 5), (5, 10, 1), (6, 7, 2), (7, 8, 3), (8, 9, 4), (9, 10, 5), (10, 6, 1), (11, 7, 6), (11, 8, 7), (11, 9, 8), (11, 10, 9), (11, 6, 10)]
    for c_ in range(2600):
        q_, an = (ri - 0.004) * math.sqrt(rnd_.random()), rnd_.random() * math.tau; x_, y_ = q_ * math.cos(an), q_ * math.sin(an); sz_ = 0.0011 + 0.0048 * rnd_.random() ** 4; pale = rnd_.random() < 0.035; sz_ = 0.0022 if pale else sz_; b0 = len(vs); tn = 1.0 if pale else 0.1 + 0.8 * rnd_.random(); sq = rnd_.uniform(.6, 1.25, 3)
        for v_ in ico: k = rnd_.uniform(.75, 1.2); vs.append((x_ + v_[0] * sz_ * sq[0] * k, y_ + v_[1] * sz_ * sq[1] * k, hgt(x_, y_) + sz_ * .35 + v_[2] * sz_ * sq[2] * k))
        fs += [tuple(b0 + i_ for i_ in f_) for f_ in icf]; tone += [tn] * 20
    o_ = _obj('plant_soil', vs, fs, soilm, at3, False); a2 = o_.data.attributes.new('tone', 'FLOAT', 'FACE'); a2.data.foreach_set('value', tone)
    gf = plant.grid_faces(); nv = len(pl['leaves'][0]['v']); L_ = pl['leaves']
    o_ = _obj('plant_leaves', np.vstack([q['v'] for q in L_]), [tuple(i_ + nv * k for i_ in f_[::-1]) for k in range(len(L_)) for f_ in gf], leafm, at3)
    a2 = o_.data.attributes.new('tu', 'FLOAT_VECTOR', 'POINT'); a2.data.foreach_set('vector', [x_ for q in L_ for t_, u_ in zip(q['t'], q['u']) for x_ in (max(t_, 0.0), u_ if t_ >= 0 else 0.0, 1.0 if t_ < 0 else 0.0)]); PLANTS_.append((pl, o_))
print('GARAGE: plants', len(PLANTS_), 'leaves', sum(len(p_['leaves']) for p_, _ in PLANTS_), flush=True)
def plant_frame(cams):
    for pl, o_ in PLANTS_: o_.data.vertices.foreach_set('co', (np.vstack(plant.leaves_at(pl, cams)) - pl['at']).ravel()); o_.data.update()

"""Eevee draft of the garage film, run inside blender_garage.py when GARAGE_ENGINE=eevee (Lloyd 2026-12-19 19:32 "In Eevee instead of cycles").
Same room, decor, car, show and camera as the Cycles film. Blender 4.1's Eevee cannot light a room from glowing dots, so:
  the car and haze light  one lamp for each of 6 x 7 ceiling cells, coloured every frame from the show (GARAGE_CELLS from show_gain.py)
  dots in the car paint   worked out in the paint itself: the mirror direction is followed to the ceiling and the show is read there
  floor                   the room hung upside down under it; mirror wall: a flat mirror probe
Looks different from Cycles: light does not bounce off the walls, the haze glow is softer and blockier, shadows are lighter, glass and cases do not mirror the dots.
Resource cost: the same one Blender process on the GPU; nothing extra left running.  Failure modes: no GARAGE_CELLS or GARAGE_SHOW: stops, naming it."""
if not (SHOW and os.environ.get('GARAGE_CELLS')): sys.exit('GARAGE: the Eevee draft needs GARAGE_SHOW and GARAGE_CELLS')
CELLS = json.load(open(os.environ['GARAGE_CELLS'])); GX, GY = 6, 7
sc.render.engine = 'BLENDER_EEVEE'; ev = sc.eevee; ev.taa_render_samples = SPP
if bl_compat.NEW: ev.use_raytracing = True; ev.ray_tracing_options.resolution_scale = '2'; ev.ray_tracing_options.trace_max_roughness = 0.5   # 5.x: one ray tracing switch in place of 4.1's separate mirror, shade and shadow dials
else:
    ev.use_ssr = True; ev.use_ssr_halfres = True; ev.ssr_thickness = 0.1; ev.ssr_max_roughness = 0.5; ev.use_gtao = False; ev.use_soft_shadows = False
    ev.shadow_cube_size = '128'; ev.shadow_cascade_size = '512'; ev.use_volumetric_lights = True
ev.use_volumetric_shadows = False; ev.volumetric_tile_size = '8'; ev.volumetric_samples = 32; ev.volumetric_start = 0.1; ev.volumetric_end = 12.0

bw, bd = SHOWBOX['x1'] - SHOWBOX['x0'], SHOWBOX['z1'] - SHOWBOX['z0']; bx = (SHOWBOX['x0'] + SHOWBOX['x1']) / 2
lamps = []
for j in range(GY):
    for i in range(GX):
        ld = bpy.data.lights.new('cell', 'AREA'); ld.shape = 'RECTANGLE'; ld.size, ld.size_y = bw / GX, bd / GY; ld.use_shadow = False; ld.specular_factor = 0.0   # the mirror images come from the probes and the paint
        o = bpy.data.objects.new('cell', ld); bpy.context.collection.objects.link(o)
        o.location = (bx - bw / 2 + (i + 0.5) * bw / GX, bd / 2 - (j + 0.5) * bd / GY, RZ - 0.03); lamps.append(ld)
CELL_W = math.pi * (bw / GX) * (bd / GY) * 4.0 * LOOK['dot_power']
for nm in [o.name for o in bpy.data.objects if o.type == 'LIGHT' and o.name.startswith(('key_', 'decor_key'))]:   # Eevee 4.1 cannot aim a light at the car only: keep them off the haze, and their shine is drawn in the paint below
    kd = bpy.data.objects[nm].data; kd.volume_factor = 0.0; kd.use_nodes = False; kd.energy *= 0.1 if nm.startswith('decor') else 1.0; kd.specular_factor = 0.0; kd.use_shadow = False

def probe(loc, rot, size, dist):
    bpy.ops.object.lightprobe_add(type='PLANE', location=loc, rotation=rot); pr = bpy.context.object; pr.scale = (size[0] / 2, size[1] / 2, 1); pr.data.influence_distance = dist; pr.data.clip_start = 0.01; return pr
if DECOR: probe((-RX / 2 + 0.02, 0, 1.4), (0, math.pi / 2, 0), (2.2, 5.0), 0.06)

# mirror images Eevee cannot make: follow the mirror direction to the ceiling and read the show there. The paint also shows the key lights.
shown = []     # (image node, gain node, folder) refreshed every frame
def add_mirror(mat_, folder, f0, keys):
    nt = mat_.node_tree; n, l = nt.nodes, nt.links; out = next(k for k in n if k.type == 'OUTPUT_MATERIAL'); last = out.inputs['Surface'].links[0].from_socket
    def M1(op, *v):
        k = n.new('ShaderNodeMath'); k.operation = op
        for i, x in enumerate(v):
            if isinstance(x, (int, float)): k.inputs[i].default_value = x
            else: l.new(x, k.inputs[i])
        return k.outputs[0]
    ge = n.new('ShaderNodeNewGeometry'); inc = n.new('ShaderNodeVectorMath'); inc.operation = 'SCALE'; inc.inputs['Scale'].default_value = -1.0; l.new(ge.outputs['Incoming'], inc.inputs[0])
    rf = n.new('ShaderNodeVectorMath'); rf.operation = 'REFLECT'; l.new(inc.outputs[0], rf.inputs[0]); l.new(ge.outputs['Normal'], rf.inputs[1])
    R_, P_ = n.new('ShaderNodeSeparateXYZ'), n.new('ShaderNodeSeparateXYZ'); l.new(rf.outputs[0], R_.inputs[0]); l.new(ge.outputs['Position'], P_.inputs[0])
    side_ = M1('SIGN', P_.outputs[2]); Rz_, Pz_ = M1('MULTIPLY', R_.outputs[2], side_), M1('ABSOLUTE', P_.outputs[2])     # the copy under the floor counts height downwards
    up = M1('GREATER_THAN', Rz_, 0.02); T_ = M1('DIVIDE', M1('SUBTRACT', RZ, Pz_), M1('MAXIMUM', Rz_, 0.02))
    hx, hy = M1('ADD', P_.outputs[0], M1('MULTIPLY', R_.outputs[0], T_)), M1('ADD', P_.outputs[1], M1('MULTIPLY', R_.outputs[1], T_))
    uv = n.new('ShaderNodeCombineXYZ'); l.new(M1('ADD', M1('DIVIDE', M1('SUBTRACT', hx, bx), bw), 0.5), uv.inputs[0]); l.new(M1('ADD', M1('DIVIDE', hy, bd), 0.5), uv.inputs[1])
    tx = n.new('ShaderNodeTexImage'); tx.extension = 'CLIP'; l.new(uv.outputs[0], tx.inputs['Vector']); tx.interpolation = 'Linear' if folder == SHOW else 'Cubic'
    fr = n.new('ShaderNodeFresnel'); fr.inputs['IOR'].default_value = 1.5; shine = M1('ADD', f0, M1('MULTIPLY', fr.outputs[0], 1.0 - f0))
    sp = n.new('ShaderNodeSeparateColor'); l.new(tx.outputs['Color'], sp.inputs[0]); kn = n.new('ShaderNodeVectorMath'); kn.operation = 'SCALE'; l.new(tx.outputs['Color'], kn.inputs[0])
    l.new(M1('DIVIDE', 0.081, M1('ADD', 0.06, M1('MAXIMUM', M1('MAXIMUM', sp.outputs[0], sp.outputs[1]), sp.outputs[2]))), kn.inputs['Scale'])
    e1 = n.new('ShaderNodeEmission'); l.new(kn.outputs[0], e1.inputs['Color']); g1 = n.new('ShaderNodeValue'); l.new(M1('MULTIPLY', M1('MULTIPLY', up, shine), M1('MULTIPLY', g1.outputs[0], 4.0 * LOOK['dot_power'])), e1.inputs['Strength'])
    a1 = n.new('ShaderNodeAddShader'); l.new(last, a1.inputs[0]); l.new(e1.outputs[0], a1.inputs[1]); last = a1.outputs[0]; shown.append((tx, g1, folder))
    if keys:
        def hill(v, c, half):   # the lamps' own soft shape: bright middle, nothing at the edge
            q = M1('MINIMUM', 1.0, M1('ABSOLUTE', M1('DIVIDE', M1('SUBTRACT', v, c), half))); return M1('POWER', M1('COSINE', M1('MULTIPLY', q, math.pi / 2)), 2.0)
        sidet = M1('DIVIDE', 3.25, M1('MAXIMUM', M1('ABSOLUTE', R_.outputs[0]), 0.02)); side = M1('MULTIPLY', hill(M1('ADD', Pz_, M1('MULTIPLY', Rz_, sidet)), 1.5, 0.5), hill(M1('ADD', P_.outputs[1], M1('MULTIPLY', R_.outputs[1], sidet)), -0.295, 2.2))
        endt = M1('DIVIDE', 3.9, M1('MAXIMUM', M1('ABSOLUTE', R_.outputs[1]), 0.02)); end = M1('MULTIPLY', hill(M1('ADD', Pz_, M1('MULTIPLY', Rz_, endt)), 1.5, 0.5), hill(M1('ADD', P_.outputs[0], M1('MULTIPLY', R_.outputs[0], endt)), 0.0, 1.5))
        rad = lambda p, a: p / (math.pi * a)   # a lamp's watts over its area: the brightness of its face
        e2 = n.new('ShaderNodeEmission'); e2.inputs['Color'].default_value = (*[0.3 + 0.7 * c for c in LOOK['paint']], 1); l.new(M1('MULTIPLY', M1('ADD', M1('MULTIPLY', side, rad(LOOK['key_side'], 4.4)), M1('MULTIPLY', end, rad(LOOK['key_side'], 3.0))), shine), e2.inputs['Strength'])
        a2 = n.new('ShaderNodeAddShader'); l.new(last, a2.inputs[0]); l.new(e2.outputs[0], a2.inputs[1]); last = a2.outputs[0]
    l.new(last, out.inputs['Surface'])
if body:
    add_mirror(body, SHOW, 0.38, True)
    for k in body.node_tree.nodes:
        if k.type == 'BSDF_PRINCIPLED': k.inputs['Metallic'].default_value = 0.93     # Eevee's bare metal has nothing round it to mirror and goes black: a little plain paint lets the key lights show the body
if LOOK['glass_ior'] != 1.5:
    for gm in [q for q in area if q.name.split('.')[0] == 'Glass']: add_mirror(gm, SHOW, ((LOOK['glass_ior'] - 1) / (LOOK['glass_ior'] + 1)) ** 2, False)
# the floor: Eevee 4.1 loses the mirror wall when the floor has a probe too, so the room is hung upside down under a slightly see-through floor (Lloyd: "I can't see the reflection of the car in the floor")
from mathutils import Matrix
bpy.context.view_layer.update(); FLIP = Matrix.Diagonal((1, 1, -1, 1)); under = bpy.data.collections.new('under'); bpy.context.scene.collection.children.link(under)
for o in [o for o in bpy.data.objects if o.type == 'MESH' and o.name != 'floor' and not o.name.startswith('haze') and not o.hide_render]:
    c = o.copy(); c.parent = None; c.animation_data_clear(); under.objects.link(c); c.matrix_world = FLIP @ o.matrix_world
em_ = bpy.data.materials['epoxy']; en, el = em_.node_tree.nodes, em_.node_tree.links; eo = next(k for k in en if k.type == 'OUTPUT_MATERIAL'); was = eo.inputs['Surface'].links[0].from_socket
tr = en.new('ShaderNodeBsdfTransparent'); mx_ = en.new('ShaderNodeMixShader'); fz = en.new('ShaderNodeFresnel'); fz.inputs['IOR'].default_value = LOOK['floor_coat_ior']
el.new(fz.outputs[0], fac(mx_.inputs)); el.new(was, mx_.inputs[1]); el.new(tr.outputs[0], mx_.inputs[2]); el.new(mx_.outputs[0], eo.inputs['Surface']); em_.blend_method = 'BLEND'; em_.show_transparent_back = False
if not bl_compat.NEW: em_.shadow_method = 'NONE'
else: bpy.data.objects['floor'].visible_shadow = False
for k in bpy.data.materials['epoxy'].node_tree.nodes:
    if k.type == 'VALTORGB' and not any(q.to_socket.name == 'Emission Color' for q in k.outputs['Color'].links): k.color_ramp.elements[1].color = (*[0.06 if LOOK['speck_white'] <= 0.6 else 0.3] * 3, 1)                 # Eevee lights the flakes from the car's key lights too: darker flakes put that back

_ev_at = at_frame
def at_frame(f):
    _ev_at(f); g = GAIN[min(f, len(GAIN) - 1)] if GAIN else 1.0; fs = min(max(f, 3), 1798)
    for tx, g1, folder in shown:
        old = tx.image; tx.image = bpy.data.images.load(os.path.join(folder, 's%05d.png' % fs), check_existing=True); g1.outputs[0].default_value = g
        if old and old is not tx.image and old.users == 0: bpy.data.images.remove(old)
    c = CELLS[min(max(f, 3), 1798)]
    for k, ld in enumerate(lamps):
        r_, g_, b_ = c[k * 3:k * 3 + 3]; m_ = max(r_, g_, b_)
        ld.color = (r_ / m_, g_ / m_, b_ / m_) if m_ > 1e-6 else (0, 0, 0); ld.energy = CELL_W * m_ * g
if os.environ.get('EV_TRY'): exec(os.environ['EV_TRY'])
print('GARAGE: Eevee draft, %d lamps, %d samples' % (len(lamps), SPP), flush=True)

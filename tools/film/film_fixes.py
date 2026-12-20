"""film_fixes.py: three faults of the 20 Dec Cycles stills, mended for the films. Run just before blender_garage.py's frame loop, in its own names (car, body, bbox, LOOK, sc).
  see_past    reflections in the car ignore the car itself, as in the approved draft: the light dots are back in the front bumper, which its own nose was blocking
  no_rear_white  the glowing white reversing light at the back (the model's Material.005) becomes plain body paint (Lloyd 20 Dec 12:14 "There is a white glowing rectangle at the back of the Skyline can you remove that")
  plate       this text on a number plate in the empty plate spot at the back
  floor_lift  the car's body shows this much of its own paint to the floor, so its reflection is not a black patch
Resource cost: None beyond the one Blender process it runs inside. Failure modes: a car material with no surface shader is left as it was and named."""
def car_rays(fixes):
    lo_, hi_ = bbox(car); sc.cycles.transparent_max_bounces = 64; done = 0
    for mm in {ms.material for o in car for ms in o.material_slots if ms.material}:
        nt = mm.node_tree; n, l = nt.nodes, nt.links; out = next((k for k in n if k.type == 'OUTPUT_MATERIAL' and k.inputs['Surface'].links), None)
        if not out: print('FIXES: no surface on', mm.name, flush=True); continue
        last = out.inputs['Surface'].links[0].from_socket
        def M1(op, *v):
            k = n.new('ShaderNodeMath'); k.operation = op
            for i, x in enumerate(v):
                if isinstance(x, (int, float)): k.inputs[i].default_value = x
                else: l.new(x, k.inputs[i])
            return k.outputs[0]
        lp = n.new('ShaderNodeLightPath'); ge = n.new('ShaderNodeNewGeometry')   # where the ray set off from: here, plus the way back times its length
        bk = n.new('ShaderNodeVectorMath'); bk.operation = 'SCALE'; l.new(ge.outputs['Incoming'], bk.inputs[0]); l.new(lp.outputs['Ray Length'], bk.inputs['Scale'])
        og = n.new('ShaderNodeVectorMath'); og.operation = 'ADD'; l.new(ge.outputs['Position'], og.inputs[0]); l.new(bk.outputs[0], og.inputs[1]); xyz = n.new('ShaderNodeSeparateXYZ'); l.new(og.outputs[0], xyz.inputs[0])
        if fixes.get('floor_lift') and mm is body:
            fl = M1('MULTIPLY', lp.outputs['Is Glossy Ray'], M1('LESS_THAN', M1('ABSOLUTE', xyz.outputs[2]), 0.01)); e_ = n.new('ShaderNodeEmission'); e_.inputs['Color'].default_value = (*LOOK['paint'], 1); l.new(M1('MULTIPLY', fl, fixes['floor_lift']), e_.inputs['Strength'])
            a_ = n.new('ShaderNodeAddShader'); l.new(last, a_.inputs[0]); l.new(e_.outputs[0], a_.inputs[1]); last = a_.outputs[0]
        if fixes.get('see_past'):
            own = lp.outputs['Is Glossy Ray']
            for ax, lo_ax, hi_ax in ((0, lo_.x - 0.01, hi_.x + 0.01), (1, lo_.y - 0.01, hi_.y + 0.01), (2, 0.03, hi_.z + 0.01)):
                own = M1('MULTIPLY', own, M1('MULTIPLY', M1('GREATER_THAN', xyz.outputs[ax], lo_ax), M1('LESS_THAN', xyz.outputs[ax], hi_ax)))
            t_ = n.new('ShaderNodeBsdfTransparent'); mx = n.new('ShaderNodeMixShader'); l.new(own, mx.inputs['Fac']); l.new(last, mx.inputs[1]); l.new(t_.outputs[0], mx.inputs[2]); last = mx.outputs[0]
        l.new(last, out.inputs['Surface']); done += 1
    print('FIXES:', done, 'car materials', fixes, flush=True)
def rear(fixes):
    if fixes.get('no_rear_white'):
        hit = [ms for o in car for ms in o.material_slots if ms.material and ms.material.name.split('.')[:2] == ['Material', '005']]
        if not hit or not body: sys.exit('FIXES: the white rear light was not found')
        for ms in hit: ms.material = body
        print('FIXES: white rear light painted,', len(hit), 'part', flush=True)
    if fixes.get('plate'):
        z0 = 0.395; dg = bpy.context.evaluated_depsgraph_get(); cxp = (bbox(car)[0].x + bbox(car)[1].x) / 2
        ys = [h[1].y for h in (sc.ray_cast(dg, Vector((cxp + dx, 2.6, z0 + dz)), Vector((0, -1, 0)), distance=1.5) for dx in (-0.17, 0, 0.17) for dz in (-0.05, 0, 0.05)) if h[0] and h[4] in car]
        if not ys: sys.exit('FIXES: no bumper behind the plate')
        yp = max(ys) + 0.006
        def flat(nm, col):
            m_, n_, l_ = mat(nm); n_['Principled BSDF'].inputs['Base Color'].default_value = (*col, 1); n_['Principled BSDF'].inputs['Roughness'].default_value = 0.45; return m_
        bpy.ops.mesh.primitive_cube_add(size=1, location=(cxp, yp, z0)); pl = bpy.context.object; pl.scale = (0.372, 0.006, 0.134); pl.data.materials.append(flat('plate', (0.75, 0.75, 0.75)))
        cu = bpy.data.curves.new('platetext', 'FONT'); cu.body = fixes['plate']; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.size = 0.08; cu.extrude = 0.001; cu.offset = 0.001; cu.materials.append(flat('platetext', (0.01, 0.01, 0.015)))
        tx_ = bpy.data.objects.new('platetext', cu); bpy.context.collection.objects.link(tx_); tx_.location = (cxp, yp + 0.0045, z0); tx_.rotation_euler = (math.pi / 2, 0, math.pi)
        for q in ('carlit', 'decorlit'):   # the car's own lamps reach the plate too
            if bpy.data.collections.get(q): [bpy.data.collections[q].objects.link(o) for o in (pl, tx_)]
        print('FIXES: plate', fixes['plate'], 'at y %.3f' % yp, flush=True)
FIXES = json.loads(os.environ.get('GARAGE_FIXES', '{}'))
if FIXES: rear(FIXES); car_rays(FIXES)

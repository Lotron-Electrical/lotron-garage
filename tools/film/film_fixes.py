"""film_fixes.py: three faults of the 20 Dec Cycles stills, mended for the films. Run just before blender_garage.py's frame loop, in its own names (car, body, bbox, LOOK, sc).
  see_past    reflections in the car ignore the car itself, as in the approved draft: the light dots are back in the front bumper, which its own nose was blocking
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
FIXES = json.loads(os.environ.get('GARAGE_FIXES', '{}'))
if FIXES: car_rays(FIXES)

"""film_terms.py: the realism terms of the 25 Dec reel, put on what is already in the Cycles garage film. Run by film_fixes.py just before the frame loop, in blender_garage.py's own names, when a look's fixes carry "terms".
Why the car read as plastic (Lloyd 22 Dec 17:08 "The car looks plastic, not realistic"): the car file's stored shading directions do not follow its own panels, so every reflection bent and the body looked melted; panels() puts that right and is the change you can see. The flat gloss, metal tyres and pure black trim were wrong too, but correcting those alone hardly changed the picture.
  panels   normal mapping's own subject: the direction each point of the body faces, taken from the panels again
  noise    procedural noise: every map below is worked out from noise in metres on the part itself, so no picture is loaded and nothing repeats
  normal   normal mapping: grain on rubber and trim, a very faint ripple in the clear coat, as sprayed paint has
  rough    roughness map: dust on the coat, heavier low down; matt, uneven rubber and trim; chrome, glass and lamps keep their polish; the floor's coat is worn a little unevenly
  sss      subsurface scattering, in the form a leaf needs: it is a sheet with no thickness, so light goes in one face and out of the other (a translucent shader, not Blender's subsurface setting, which needs a solid)
Not here, because the scene has them already: gap shadows, soft shadows, floor reflection and Fresnel edges are ray traced, the haze is a real volume, the glow and colour view belong to the saved look. There is no water in the film, so no caustics.
Resource cost: None beyond the one Blender process. Failure modes: a named material that is not in the model stops the run, naming it; a scene without plants skips the leaves and says so."""
def panels(objs, sharp=32.0):
    """Shading directions taken from the panels themselves. The car file stores its own, up to 26 degrees off the panel it belongs to, so every reflection bent and the body looked melted in every look (25 Dec).
    Joins the doubled points along seams (0.2 mm), makes neighbouring faces agree which side is out, keeps edges over `sharp` degrees crisp, and lets the big flat faces decide the direction at a shared corner. No panel moves by more than the 0.2 mm."""
    import bmesh
    for o in objs:
        me = o.data; me = o.data = me.copy() if me.users > 1 else me; bpy.context.view_layer.objects.active = o
        with bpy.context.temp_override(object=o, active_object=o, mesh=me):
            if me.has_custom_normals: bpy.ops.mesh.customdata_custom_splitnormals_clear()
        b = bmesh.new(); b.from_mesh(me); bmesh.ops.remove_doubles(b, verts=b.verts, dist=0.0002 / max(1e-9, max(o.matrix_world.to_scale()))); bmesh.ops.recalc_face_normals(b, faces=b.faces)
        for f in b.faces: f.smooth = True
        b.to_mesh(me); b.free(); me.set_sharp_from_angle(angle=math.radians(sharp)); w = o.modifiers.new('panels', 'WEIGHTED_NORMAL'); w.mode = 'FACE_AREA'; w.weight = 50; w.keep_sharp = True
    print('TERMS: shading directions from the panels on', len(objs), 'parts', flush=True)

def terms(T):
    done = []
    if T.get('panels'): panels([o for o in car if any(ms.material and (ms.material is body or ms.material.name == 'Body_Color') for ms in o.material_slots)]); done.append('panels')
    def kit(m_):
        n, l = m_.node_tree.nodes, m_.node_tree.links; ge = n.new('ShaderNodeNewGeometry'); tc_ = n.new('ShaderNodeTexCoord')
        def op(kind, a, b=0.0):
            k = n.new('ShaderNodeMath'); k.operation = kind
            for i, v in enumerate((a, b)):
                if isinstance(v, (int, float)): k.inputs[i].default_value = v
                else: l.new(v, k.inputs[i])
            return k.outputs[0]
        def noise(cell, detail=2.0):   # cell: metres from one bump to the next
            k = n.new('ShaderNodeTexNoise'); k.inputs['Scale'].default_value = 1.0 / cell; k.inputs['Detail'].default_value = detail; l.new(ge.outputs['Position'], k.inputs['Vector']); return k.outputs['Fac']
        def ramp(v, a, b, lo_, hi_):
            k = n.new('ShaderNodeMapRange'); k.interpolation_type = 'SMOOTHSTEP'; l.new(v, k.inputs['Value'])
            for nm, x in (('From Min', a), ('From Max', b), ('To Min', lo_), ('To Max', hi_)): k.inputs[nm].default_value = x
            return k.outputs['Result']
        def bump(h, strength, deep):
            k = n.new('ShaderNodeBump'); k.inputs['Strength'].default_value = strength; k.inputs['Distance'].default_value = deep; l.new(h, k.inputs['Height']); return k.outputs['Normal']
        up = n.new('ShaderNodeSeparateXYZ'); l.new(ge.outputs['Position'], up.inputs[0])
        return l, op, noise, ramp, bump, up.outputs[2]
    bsdf = lambda m_: next(k for k in m_.node_tree.nodes if k.type == 'BSDF_PRINCIPLED')
    mats = {ms.material.name: ms.material for o in car for ms in o.material_slots if ms.material}
    def named(*want):
        got = [m_ for k, m_ in mats.items() if k in want]
        if len(got) != len(want): sys.exit('TERMS: the model has no %s' % ', '.join(w for w in want if w not in mats))
        return got
    paint = [body] + named('Body_Color')
    for m_ in paint:
        l, op, noise, ramp, bump, z = kit(m_); b = bsdf(m_).inputs
        if T.get('rough'):
            film = ramp(noise(0.16, 5.0), 0.35, 0.75, 0.0, 1.0); low = ramp(z, 0.15, 0.65, 1.0, 0.0)   # dust: a thin uneven film, most of it under the door line
            l.new(op('ADD', op('ADD', 0.012, op('MULTIPLY', film, 0.03 * T['rough'])), op('MULTIPLY', op('MULTIPLY', op('ADD', film, 0.35), low), 0.09 * T['rough'])), b['Coat Roughness'])
        if T.get('normal'): l.new(bump(noise(0.007, 0.0), 0.10 * T['normal'], 0.0002), b['Coat Normal'])
        done.append(m_.name)
    for m_, (lo_, hi_), tone, cell in [(m_, r, c, q) for ns, r, c, q in ((('Tire', 'Air_Duct_Rubber', 'Rubber'), (0.72, 0.92), None, 0.004), (('Plastic.001', 'Black', 'Carbon_Fiber_04'), (0.45, 0.72), 0.014, 0.0015)) for m_ in named(*ns)]:
        l, op, noise, ramp, bump, z = kit(m_); b = bsdf(m_).inputs
        if T.get('rough'):
            for lk in list(b['Metallic'].links) + list(b['Roughness'].links): l.remove(lk)
            b['Metallic'].default_value = 0.0; l.new(ramp(op('ADD', op('MULTIPLY', noise(0.05, 4.0), 0.7), op('MULTIPLY', noise(cell), 0.3)), 0.3, 0.7, lo_, hi_), b['Roughness'])
            if tone and not b['Base Color'].links: b['Base Color'].default_value = (tone, tone, tone * 1.04, 1)   # black trim sends back about 1.5 % of the light; pure 0 exists only in a computer
        if T.get('normal') and not b['Normal'].links: l.new(bump(noise(cell), 0.35 * T['normal'], 0.0004), b['Normal'])
        done.append(m_.name)
    if T.get('rough'):
        m_ = floor.data.materials[0]; l, op, noise, ramp, bump, z = kit(m_); c = LOOK['floor_coat_rough']; l.new(ramp(noise(0.55, 6.0), 0.35, 0.7, c * 0.7, c * 1.6), bsdf(m_).inputs['Coat Roughness']); done.append(m_.name)
    if T.get('sss') and 'leafm' not in globals(): print('TERMS: no plants in this scene, leaves skipped', flush=True)
    elif T.get('sss'):   # a leaf is a sheet with no thickness, so its scattering is light passing through to the other face, yellower and dimmer at the veins
        m_ = leafm; n, l = m_.node_tree.nodes, m_.node_tree.links; b = bsdf(m_); out = next(k for k in n if k.type == 'OUTPUT_MATERIAL'); tr_ = n.new('ShaderNodeBsdfTranslucent'); mx = n.new('ShaderNodeMixShader'); mx.inputs[0].default_value = 0.4 * T['sss']
        tr_.inputs['Color'].default_value = (0.16, 0.34, 0.035, 1); l.new(b.outputs[0], mx.inputs[1]); l.new(tr_.outputs[0], mx.inputs[2]); l.new(mx.outputs[0], out.inputs['Surface']); done.append(m_.name)
    print('TERMS:', json.dumps(T), 'on', ', '.join(done), flush=True)

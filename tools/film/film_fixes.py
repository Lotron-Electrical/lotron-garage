"""film_fixes.py: switches for the Cycles stills and films, each used only when a look asks for it. Run just before blender_garage.py's frame loop, in its own names (car, body, bbox, LOOK, sc).
  see_past    reflections in the car ignore the car itself, as in the approved draft: the light dots are back in the front bumper, which its own nose was blocking
  keep_colour    0..1: lights brighter than full keep their own colour instead of turning white
  no_rear_white  the glowing white reversing light at the back (the model's Material.005) becomes plain body paint, or with "off" a ribbed lamp lens that is switched off (Lloyd 20 Dec 12:14 "There is a white glowing rectangle at the back of the Skyline can you remove that")
  plate       a black number plate with white raised text on the bumper (Lloyd 20 Dec 13:11 "Black number plate with white text would be better. Also it needs to look like a real number plate"); see plate() for its keys
  dots_seen   0..1: how bright the camera sees the ceiling dots; the light they give is unchanged
  round_dots  true: every ceiling dot is a true circle at any distance
  terms       {"panels", "rough", "normal", "sss"}: shading directions that follow the panels, uneven gloss, grain and see-through leaves from film_terms.py, so the car does not read as plastic
  floor_lift  the car's body shows this much of its own paint to the floor, so its reflection is not a black patch
Resource cost: None beyond the one Blender process it runs inside. Failure modes: a car material with no surface shader is left as it was and named."""
def keep_colour(k):
    """A light brighter than the picture can show keeps its own colour: the pixel is scaled down as a whole instead of each channel being cut at full, which turned coloured dots white
    (Lloyd 19 Dec 14:16 "the lights look maybe too white. Are they being over exposed? Seems like we're missing a bit of colour"). The glow is eased to at most GLOW of full, or it drowns the dots it comes from.
    Picture only: the light the dots throw on the room is untouched. k: 1 = all of the colour, 0 = cut as before."""
    GLOW = 0.5; t = sc.node_tree; N, L = t.nodes, t.links; end = N['Composite'].inputs['Image']; raw = rl.outputs['Image']; both = end.links[0].from_socket
    def m(op, a, b):
        x = N.new('CompositorNodeMath'); x.operation = op
        for i, v in enumerate((a, b)):
            if isinstance(v, (int, float)): x.inputs[i].default_value = v
            else: L.new(v, x.inputs[i])
        return x.outputs[0]
    def split(s): x = N.new('CompositorNodeSeparateColor'); L.new(s, x.inputs[0]); return x.outputs[:3]
    top = lambda c: m('MAXIMUM', m('MAXIMUM', c[0], c[1]), c[2])
    def held(c): f = m('DIVIDE', 1.0, m('MAXIMUM', top(c), 1.0)); return [m('ADD', m('MULTIPLY', m('MULTIPLY', v, f), k), m('MULTIPLY', m('MINIMUM', v, 1.0), 1.0 - k)) for v in c]
    own = [m('MULTIPLY', v, 1.0 - LOOK['glow_mix']) for v in split(raw)]                                  # the rest of the picture so far is glow; LOOK, not gl.mix, which still_quality.py sets to 1 on big stills
    glow = [m('MAXIMUM', m('SUBTRACT', a, b), 0.0) for a, b in zip(split(both), own)]; ease = m('DIVIDE', 1.0, m('ADD', 1.0, m('DIVIDE', top(glow), GLOW)))
    co = N.new('CompositorNodeCombineColor')
    for i, v in enumerate(held([m('ADD', a, m('MULTIPLY', b, ease)) for a, b in zip(held(own), glow)])): L.new(v, co.inputs[i])
    L.new(co.outputs[0], end)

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
def ribbed(obs):
    """A reversing lamp switched off, as on the garage page (lensFace in index.html): 24 upright flutes, dark rim, a thin dark line across the middle, clear coat, no glow."""
    lo, hi = bbox(obs); m_, n_, l_ = mat('rearlens'); q = n_['Principled BSDF'].inputs; q['Roughness'].default_value = 0.28; q['Coat Weight'].default_value = 1; q['Coat Roughness'].default_value = 0.04
    def op(kind, a, b):
        n = n_.new('ShaderNodeMath'); n.operation = kind
        for i, v in enumerate((a, b)):
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: l_.new(v, n.inputs[i])
        return n.outputs[0]
    xyz = n_.new('ShaderNodeSeparateXYZ'); l_.new(n_.new('ShaderNodeNewGeometry').outputs['Position'], xyz.inputs[0])
    u = op('DIVIDE', op('SUBTRACT', hi[0], xyz.outputs[0]), hi[0] - lo[0]); v = op('DIVIDE', op('SUBTRACT', xyz.outputs[2], lo[2]), hi[2] - lo[2])
    rib = n_.new('ShaderNodeValToRGB'); e = rib.color_ramp.elements; l_.new(op('FRACT', op('MULTIPLY', op('SUBTRACT', u, 0.031), 25.6), 0), rib.inputs[0])
    e[0].position, e[0].color = 0, (0.036, 0.036, 0.037, 1); e[1].position, e[1].color = 1, (0.023, 0.023, 0.024, 1)
    for at, g in ((0.35, 0.40), (0.7, 0.174)): k = e.new(at); k.color = (g, g, g * 1.02, 1)
    edge = op('MAXIMUM', op('MULTIPLY', op('GREATER_THAN', op('ABSOLUTE', op('SUBTRACT', u, 0.5), 0), 0.469), 1), op('GREATER_THAN', op('ABSOLUTE', op('SUBTRACT', v, 0.5), 0), 0.43))
    line = op('MULTIPLY', op('LESS_THAN', op('ABSOLUTE', op('SUBTRACT', v, 0.5), 0), 0.0125), 0.6)
    mix = n_.new('ShaderNodeMixRGB'); l_.new(op('MAXIMUM', edge, line), mix.inputs[0]); l_.new(rib.outputs[0], mix.inputs[1]); mix.inputs[2].default_value = (0.02, 0.02, 0.02, 1); l_.new(mix.outputs[0], q['Base Color'])
    bump = n_.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.35; bump.inputs['Distance'].default_value = 0.002; l_.new(rib.outputs[0], bump.inputs['Height']); l_.new(bump.outputs[0], q['Normal'])
    return m_
def rear(fixes):
    if fixes.get('no_rear_white'):
        hit = [ms for o in car for ms in o.material_slots if ms.material and ms.material.name.split('.')[:2] == ['Material', '005']]
        if not hit or not body: sys.exit('FIXES: the white rear light was not found')
        lens = body
        if fixes['no_rear_white'] == 'off':   # Lloyd 20 Dec 16:42 "we don't need to completely remove it then. Just have it off"
            lens = ribbed([o for o in car if any(ms in hit for ms in o.material_slots)])
        for ms in hit: ms.material = lens
        print('FIXES: white rear light', 'off,' if lens is not body else 'painted,', len(hit), 'part', flush=True)
    if fixes.get('plate'): plate(fixes['plate'])
def plate(P):
    """An Australian number plate: black, raised white characters and rim. P: text, w, h, z (centre), char (letter height), font file, all metres."""
    text, w, h, z0, ch = P['text'], P.get('w', 0.372), P.get('h', 0.134), P['z'], P.get('char', 0.08)
    dg = bpy.context.evaluated_depsgraph_get(); cx_ = (bbox(car)[0].x + bbox(car)[1].x) / 2
    def back(x, z):
        ok, loc, _, _, ob, _ = sc.ray_cast(dg, Vector((x, 2.6, z)), Vector((0, -1, 0)), distance=1.5); return loc.y if ok and ob in car else None
    pts = [(x, z, y) for x in [w * (i / 10 - 0.5) for i in range(11)] for z in [z0 + h * (i / 6 - 0.5) for i in range(7)] if (y := back(cx_ + x, z)) is not None]
    mid = [(z, y) for x, z, y in pts if abs(x) < w * 0.35]
    if len(mid) < 20: sys.exit('FIXES: no bumper behind the plate')
    mz, my = sum(z for z, _ in mid) / len(mid), sum(y for _, y in mid) / len(mid); k = sum((z - mz) * (y - my) for z, y in mid) / sum((z - mz) ** 2 for z, _ in mid)   # the panel behind leans; the plate lies flat on it
    off = max(y - (my + k * (z - mz)) for _, z, y in pts)
    root = bpy.data.objects.new('plate', None); bpy.context.collection.objects.link(root)
    root.location = (cx_, my + k * (z0 - mz) + off + 0.003, z0); root.rotation_euler = (math.pi / 2 + math.atan(k), 0, math.pi)   # its own x runs left to right for someone behind the car, y up, z out
    def paint_(nm, col, rough, metal=0):
        m_, n_, _ = mat(nm); q = n_['Principled BSDF'].inputs; q['Base Color'].default_value = (*col, 1); q['Roughness'].default_value = rough; q['Metallic'].default_value = metal; return m_
    black, white, steel = paint_('plateblack', (0.006, 0.006, 0.007), 0.32), paint_('platewhite', (0.82, 0.82, 0.8), 0.4), paint_('platebolt', (0.6, 0.6, 0.6), 0.3, 1)
    white.node_tree.nodes['Principled BSDF'].inputs['Emission Color'].default_value = (1, 1, 0.97, 1); white.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = P.get('lit', 0)   # the plate lamp every car has, so white reads white in the dark
    if P.get('chrome'):   # Lloyd 20 Dec 16:43 "what if we made the letters chrome?"
        white = paint_('platechrome', (1, 1, 1), P['chrome'], 0.9)
    if P.get('white') and not P.get('chrome'): white.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*[P['white']] * 3, 1)
    made = []
    def put(data, m_, z, loc=(0, 0)):
        data.materials.append(m_); o = bpy.data.objects.new('plate', data); bpy.context.collection.objects.link(o); o.parent = root; o.location = (loc[0], loc[1], z); made.append(o); return o
    def ring(cu, w_, h_, r):
        pts = [(sx * (w_ / 2 - r) + r * math.cos(t), sy * (h_ / 2 - r) + r * math.sin(t)) for sx, sy, t0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)) for t in [math.radians(t0 + 90 * i / 8) for i in range(9)]]
        sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1); sp.use_cyclic_u = True
        for q, (x, y) in zip(sp.points, pts): q.co = (x, y, 0, 1)
    def shape(rings, ext, bev):
        cu = bpy.data.curves.new('plate', 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'; cu.extrude = ext; cu.bevel_depth = bev; cu.bevel_resolution = 2
        for r in rings: ring(cu, *r)
        return cu
    put(shape([(w, h, 0.010)], 0.0006, 0.0004), black, 0)
    put(shape([(w - 0.007, h - 0.007, 0.0075), (w - 0.0125, h - 0.0125, 0.005)], 0.0006, 0.0006), white, 0.0012)
    tc = bpy.data.curves.new('platetext', 'FONT'); tc.body = text; tc.font = bpy.data.fonts.load(P.get('font') or os.path.join(os.path.dirname(os.environ.get('GARAGE_CELLS', '')), 'BarlowCondensed-Medium.ttf'))
    tc.align_x = 'CENTER'; tc.size = 1; tc.space_character = P.get('space', 1.12)
    tx_ = put(tc, white, 0.0012); bpy.context.view_layer.update(); tc.size = ch / tx_.dimensions.y; bpy.context.view_layer.update()   # sized by the drawn letters, then raised
    ext_ = [Vector(c) for c in tx_.bound_box]; y0, y1 = min(c.y for c in ext_), max(c.y for c in ext_); x0, x1 = min(c.x for c in ext_), max(c.x for c in ext_)
    tc.extrude = 0.0008; tc.bevel_depth = 0.0007; tc.bevel_resolution = 2
    if P.get('chrome'): tc.bevel_depth = ch * 0.072; tc.offset = -ch * 0.062; tc.bevel_resolution = 8; tc.extrude = 0; tx_.scale = (1, 1, 0.6)   # fully domed strokes, as on the garage page: flat chrome only mirrors the dark room
    tx_.location = (-(x0 + x1) / 2, -(y0 + y1) / 2 - P.get('drop', 0), 0.0012)
    if x1 - x0 > w - 0.03: sys.exit('FIXES: the plate text is %.3f wide, too wide for the plate' % (x1 - x0))
    for x in (P['bolts'], -P['bolts']) if P.get('bolts') else ():
        bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=0.005); o = bpy.context.object; me = o.data; bpy.data.objects.remove(o)
        q = put(me, steel, 0.001, (x, h / 2 - 0.015)); q.scale = (1, 1, 0.45)
    for c in ('carlit', 'decorlit'):   # the car's own lamps reach the plate too
        if bpy.data.collections.get(c): [bpy.data.collections[c].objects.link(o) for o in made]
    print('FIXES: plate', text, 'w', w, 'h', h, 'text %.3f x %.3f' % (x1 - x0, y1 - y0), 'y %.3f' % root.location.y, 'lean %.1f deg, %.0f mm off the panel' % (-math.degrees(math.atan(k)), (off + 0.003) * 1000), flush=True)
def dots_seen(k):
    """The camera sees the ceiling dots at k of their strength, as a real camera set for the car would with a dimmer in front of the lamps, so each dot keeps its colour. The light they throw on the car, the room and the haze is the full, untouched light."""
    t = dots_tree; was = em.inputs['Strength'].links[0].from_socket; lp_ = t.nodes.new('ShaderNodeLightPath')
    def mth(op, x, y):
        q = t.nodes.new('ShaderNodeMath'); q.operation = op
        for i, v in enumerate((x, y)):
            if isinstance(v, (int, float)): q.inputs[i].default_value = v
            else: t.links.new(v, q.inputs[i])
        return q.outputs[0]
    t.links.new(mth('MULTIPLY', was, mth('SUBTRACT', 1.0, mth('MULTIPLY', lp_.outputs['Is Camera Ray'], 1.0 - k))), em.inputs['Strength'])
def round_dots(r=0.03, pitch=0.15):
    """Each ceiling dot is a true circle in the colour painted at its centre. The painted show is about 20 pixels a dot, so a dot near the camera had stepped edges (a fault named on the 21 Dec stills)."""
    t = dots_tree; tex = t.nodes['show']; uv = tex.inputs['Vector'].links[0].from_node; bw_, bd_ = SHOWBOX['x1'] - SHOWBOX['x0'], SHOWBOX['z1'] - SHOWBOX['z0']; nx, nz_ = round(bw_ / pitch), round(bd_ / pitch)
    if (nx + 1) * (nz_ + 1) != SHOWBOX['n']: sys.exit('FIXES: the show is not a full grid of dots %.2f m apart' % pitch)
    def mth(op, x, y=0.0):
        q = t.nodes.new('ShaderNodeMath'); q.operation = op
        for i, v in enumerate((x, y)):
            if isinstance(v, (int, float)): q.inputs[i].default_value = v
            else: t.links.new(v, q.inputs[i])
        return q.outputs[0]
    far = []; mid = t.nodes.new('ShaderNodeCombineXYZ')
    for i, (k, size) in enumerate(((nx, bw_), (nz_, bd_))):
        at = uv.inputs[i].links[0].from_socket; c = mth('MINIMUM', mth('MAXIMUM', mth('DIVIDE', mth('ROUND', mth('MULTIPLY', at, float(k))), float(k)), 0.0), 1.0)
        far.append(mth('POWER', mth('MULTIPLY', mth('ABSOLUTE', mth('SUBTRACT', at, c)), size), 2.0)); t.links.new(mth('MINIMUM', mth('MAXIMUM', c, 0.0005), 0.9995), mid.inputs[i])
    t.links.new(mid.outputs[0], tex.inputs['Vector']); was = em.inputs['Strength'].links[0].from_socket
    t.links.new(mth('MULTIPLY', was, mth('LESS_THAN', mth('ADD', *far), r * r)), em.inputs['Strength']); print('FIXES: round dots', nx + 1, 'x', nz_ + 1, flush=True)
FIXES = json.loads(os.environ.get('GARAGE_FIXES', '{}'))
if FIXES.get('terms'): exec(compile(open(os.path.join(os.path.dirname(os.environ['GARAGE_CELLS']), 'film_terms.py'), encoding='utf-8').read(), 'film_terms.py', 'exec')); terms(FIXES['terms'])   # before the paint and light fixes, which wrap the finished materials
if FIXES: rear(FIXES); car_rays(FIXES)
if FIXES.get('keep_colour'): keep_colour(FIXES['keep_colour'])
if FIXES.get('dots_seen') is not None: dots_seen(FIXES['dots_seen'])
if FIXES.get('round_dots') and SHOW: round_dots()

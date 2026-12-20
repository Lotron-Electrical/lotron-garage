"""Garage film in Blender Cycles: the 13 Dec route (Lloyd 2026-12-19: "13th December the renders looked great", "Just missing haze";
"Keep going until you get it right"). Ray traced: the ceiling dots are real emitters that light the car, mirror in a black epoxy floor and glow in a real haze volume.
usage (through hwq): blender -b -P tools/film/blender_garage.py -- <car.glb> <out dir> <first> <last> [w=1080] [h=1920] [samples=96]
env: GARAGE_AMP=<json list of per-frame loudness 0..1 (music visualizer drive)>, GARAGE_SAVE=<path.blend to keep the scene>,
  GARAGE_FIXES=<film_fixes.py settings json; not set = plate-film.json: the Lotron number plate, reversing light off; {} = none>
Resource cost: one Blender process, GPU render (Cycles OptiX/CUDA, CPU if none); writes one jpg per frame; nothing left running after exit.
Failure modes: no GPU device: falls back to CPU (slow, still correct); bad glb: Blender import raises and exits non-zero; frames out of range: nothing written;
  no bumper where plate-film.json puts the plate, plate letters wider than the plate, or no reversing light (the model's Material.005) to switch off:
  film_fixes.py stops the render with exit 1 and says which."""
import bpy, sys, os, json, math
from mathutils import Vector

a = sys.argv[sys.argv.index('--') + 1:]
GLB, OUT, F0, F1 = a[0], a[1], int(a[2]), int(a[3])
W = int(a[4]) if len(a) > 4 else 1080; H = int(a[5]) if len(a) > 5 else 1920; SPP = int(a[6]) if len(a) > 6 else 96
FPS = 30   # 1080x1920 at 30: the Instagram reels size (Lloyd 2026-12-19 19:20)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import render_log
# every run saves its settings and log; the GARAGE_HULL helper renders nothing
RECORD = None if os.environ.get('GARAGE_HULL') else render_log.begin(OUT, os.path.abspath(__file__), argv=a, cmd=list(sys.argv))
# the dialled-in look; every value here is what the record keeps (render_log)
LOOK = dict(room=(7.5, 8.5, 3.0), pitch=0.15, dot_r=0.028, dot_power=28.0, haze=0.18, haze_aniso=0.3,
            floor_rough=0.35, floor_coat_rough=0.07, floor_coat_ior=1.5, speck=0.002, speck_scale=1400.0, speck_pos=0.76, paint=(0.28, 0.38, 0.60), paint_flop=None, paint_rough=0.05, speck_white=0.6, speck_glow=0.0, coat_ior=1.5, glass_ior=1.5, flake=0.0, under=False, haze_tint=(0.9, 0.9, 0.95), haze_low=1.0,
            cam_r=3.3, cam_h=1.0, cam_lens=13.0, cam_c=0.8, cam_A=0.12, cam_T=40.0, aim_z=0.6, aim_y=0.55, exposure=0.0, ripple=12.0, key=0.0, key_side=0.0, decor_glow=3.0, decor_key=0.0, wall_key=0.0, rim=None, dot_cap=None, floor_spec=0.5, glow_size=8, glow_mix=0.15, ceil_wash=0.0, wash_far=0.0, paint_metal=1.0, key_shine=True, rock_wall=None, rock_wash=400.0, still_lamp=10.0, bars=None, bars_hue=(0.55, 0.35), bars_glow=0.7, rock_style='stack', aquarium=None, aqua_blue=1.5, aqua_lamp=170.0, aqua_spill=40.0, view='AgX', view_look='AgX - High Contrast')
LOOK.update(json.loads(os.environ.get('GARAGE_LOOK', '{}')))
AMP = json.load(open(os.environ['GARAGE_AMP'])) if os.environ.get('GARAGE_AMP') else None
# GARAGE_SHOW=<dir from show_tex.py>: the ceiling plays the garage page's own show for the song, frame for frame (Lloyd 2026-12-19 'the ceiling animation needs to be the
# correct one associated with the music'); without it the ceiling is the stand-in ripple. The room takes the show's dot box plus a margin.
SHOW = os.environ.get('GARAGE_SHOW'); SHOWBOX = json.load(open(os.path.join(SHOW, 'box.json'))) if SHOW else None
if SHOWBOX: LOOK['room'] = (SHOWBOX['x1'] - SHOWBOX['x0'] + 0.3, SHOWBOX['z1'] - SHOWBOX['z0'] + 0.3, LOOK['room'][2])

# GARAGE_DECOR=<glb from decor_export.py>: the page's own room fittings, at the page's room size (Lloyd 2026-12-19 19:24 "the scene was missing all of the decor things")
DECOR = os.environ.get('GARAGE_DECOR')
if DECOR: LOOK['room'] = (7.5, 8.5, 3.0)
# GARAGE_GAIN=<json list, one number a frame, from show_gain.py>: evens the show's brightness over time (round 2 faults: black ends, red wash, blown light at 12 and 24 s)
GAIN = json.load(open(os.environ['GARAGE_GAIN'])) if os.environ.get('GARAGE_GAIN') else None
# GARAGE_CALM=<json list, 0..1 a frame, from show_gain.py>: how far the lit dots are bunched together, see dot_cap (draft fault 20 Dec: ceiling lights blown white at 12 s)
CALM = json.load(open(os.environ['GARAGE_CALM'])) if os.environ.get('GARAGE_CALM') else None
if LOOK['dot_cap'] and DECOR and SHOW and not CALM: sys.exit('GARAGE: dot_cap needs GARAGE_CALM (show_gain.py), or the ceiling blows out white at 12 s')
# GARAGE_ENGINE=eevee: the quick draft (Lloyd 2026-12-19 19:32 "In Eevee instead of cycles"); the finished film stays Cycles
EEVEE = os.environ.get('GARAGE_ENGINE') == 'eevee'

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.samples = SPP; sc.cycles.use_denoising = True
sc.cycles.volume_step_rate = 4.0; sc.cycles.volume_max_steps = 256
sc.cycles.max_bounces = 8; sc.cycles.caustics_reflective = False; sc.cycles.caustics_refractive = False
pref = bpy.context.preferences.addons['cycles'].preferences
for dev in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI'):
    try:
        pref.compute_device_type = dev; pref.get_devices()
        if any(d.type == dev for d in pref.devices):
            for d in pref.devices: d.use = d.type == dev
            sc.cycles.device = 'GPU'; print('GARAGE: device', dev, flush=True); break
    except Exception: pass
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = W, H, 100
sc.render.fps = FPS; sc.frame_start, sc.frame_end = F0, F1
sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 92
sc.view_settings.view_transform = LOOK['view']; sc.view_settings.look = LOOK['view_look']; sc.view_settings.exposure = LOOK['exposure']   # AgX High Contrast turns very bright dots white (Lloyd 14:16 'the lights look maybe too white')
sc.use_nodes = True; ct = sc.node_tree; rl = ct.nodes['Render Layers']; cmp = ct.nodes['Composite']
gl = ct.nodes.new('CompositorNodeGlare'); gl.glare_type = 'FOG_GLOW'; gl.quality = 'HIGH'; gl.threshold = 0.6; gl.size = LOOK['glow_size']; gl.mix = LOOK['glow_mix']   # the glow's width is in pixels (2 to the glow_size): 8 is 59 % of the 432 wide draft but 24 % of the 1080 wide film
ct.links.new(rl.outputs['Image'], gl.inputs['Image']); ct.links.new(gl.outputs['Image'], cmp.inputs['Image'])
sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True
sc.world.node_tree.nodes['Background'].inputs[1].default_value = 0.0

def mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; return m, m.node_tree.nodes, m.node_tree.links

# room: floor, walls, ceiling as separate planes
RX, RY, RZ = LOOK['room']
def plane(name, size, loc, rot):
    bpy.ops.mesh.primitive_plane_add(size=1, location=loc, rotation=rot); o = bpy.context.object; o.name = name; o.scale = (size[0], size[1], 1); return o
floor = plane('floor', (RX, RY), (0, 0, 0), (0, 0, 0))
m, n, l = mat('epoxy'); b = n['Principled BSDF']
b.inputs['Base Color'].default_value = (0.004, 0.004, 0.005, 1); b.inputs['Roughness'].default_value = LOOK['floor_rough']
b.inputs['Coat Weight'].default_value = 1.0; b.inputs['Coat Roughness'].default_value = LOOK['floor_coat_rough']; b.inputs['Coat IOR'].default_value = LOOK['floor_coat_ior']   # higher IOR: the polished epoxy mirrors the car at walking height, not only at a glancing angle
b.inputs['Specular IOR Level'].default_value = LOOK['floor_spec']   # the rough layer under the clear coat smears the ceiling's colour over the black; the coat alone makes the mirror
nz = n.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = LOOK['speck_scale']; nz.inputs['Detail'].default_value = 0
cr = n.new('ShaderNodeValToRGB'); cr.color_ramp.elements[0].position = 1 - LOOK['speck'] - 0.3; cr.color_ramp.elements[1].position = 1 - 0.3 + 0.001 - LOOK['speck'] * 0
cr.color_ramp.elements[0].position = LOOK['speck_pos']; cr.color_ramp.elements[1].position = LOOK['speck_pos'] + 0.002   # flake size/count: Lloyd 13:11 'doesn't look like speckled epoxy floor'
cr.color_ramp.elements[0].color = (0.004, 0.004, 0.005, 1); cr.color_ramp.elements[1].color = (*[LOOK['speck_white']] * 3, 1)
if LOOK['speck_glow']:   # white flakes stay white when the ceiling is dark or one colour (Lloyd 19 Dec 09:10 "white speckles like a white speckle epoxy floor")
    gl_ = n.new('ShaderNodeValToRGB'); gl_.color_ramp.elements[0].position = LOOK['speck_pos']; gl_.color_ramp.elements[1].position = LOOK['speck_pos'] + 0.002; l.new(nz.outputs['Fac'], gl_.inputs['Fac'])
    l.new(gl_.outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = LOOK['speck_glow']
l.new(nz.outputs['Fac'], cr.inputs['Fac']); l.new(cr.outputs['Color'], b.inputs['Base Color']); floor.data.materials.append(m)

m, n, l = mat('wall'); b = n['Principled BSDF']; b.inputs['Base Color'].default_value = (0.09, 0.09, 0.095, 1); b.inputs['Roughness'].default_value = 0.75
wn = n.new('ShaderNodeTexNoise'); wn.inputs['Scale'].default_value = 40; wn.inputs['Detail'].default_value = 8
wr = n.new('ShaderNodeValToRGB'); wr.color_ramp.elements[0].color = (0.18, 0.18, 0.185, 1); wr.color_ramp.elements[1].color = (0.38, 0.38, 0.39, 1)
l.new(wn.outputs['Fac'], wr.inputs['Fac']); l.new(wr.outputs['Color'], b.inputs['Base Color'])
bm = n.new('ShaderNodeBump'); bm.inputs['Strength'].default_value = 0.15; l.new(wn.outputs['Fac'], bm.inputs['Height']); l.new(bm.outputs['Normal'], b.inputs['Normal'])
for nm, sz, loc, rot in (('wN', (RX, RZ), (0, RY / 2, RZ / 2), (math.pi / 2, 0, 0)), ('wS', (RX, RZ), (0, -RY / 2, RZ / 2), (math.pi / 2, 0, 0)),
                         ('wE', (RY, RZ), (RX / 2, 0, RZ / 2), (math.pi / 2, 0, math.pi / 2)), ('wW', (RY, RZ), (-RX / 2, 0, RZ / 2), (math.pi / 2, 0, math.pi / 2))):
    plane(nm, sz, loc, rot).data.materials.append(m)

# ceiling: dots at the chosen pitch as real emitters; colour and level are the music visualizer (a ripple from the centre, driven by the song's loudness)
ceil = plane('ceiling', (RX, RY), (0, 0, RZ - 0.001), (math.pi, 0, 0))
m, n, l = mat('dots'); out = n['Material Output']; n.remove(n['Principled BSDF'])
tc = n.new('ShaderNodeTexCoord'); sep = n.new('ShaderNodeSeparateXYZ'); l.new(tc.outputs['Object'], sep.inputs[0])
P = LOOK['pitch']
def math_node(op, a_, b_=None):
    k = n.new('ShaderNodeMath'); k.operation = op
    for i, v in enumerate((a_, b_)):
        if v is None: continue
        if isinstance(v, (int, float)): k.inputs[i].default_value = v
        else: l.new(v, k.inputs[i])
    return k.outputs[0]
X = math_node('MULTIPLY', sep.outputs['X'], RX); Y = math_node('MULTIPLY', sep.outputs['Y'], RY)   # plane scale: object coords are -0.5..0.5
fx = math_node('SUBTRACT', math_node('FRACT', math_node('DIVIDE', X, P)), 0.5); fy = math_node('SUBTRACT', math_node('FRACT', math_node('DIVIDE', Y, P)), 0.5)
d = math_node('SQRT', math_node('ADD', math_node('MULTIPLY', fx, fx), math_node('MULTIPLY', fy, fy)))
mask = math_node('LESS_THAN', d, LOOK['dot_r'] / P)
tv = n.new('ShaderNodeValue'); tv.name = 'time'; lv = n.new('ShaderNodeValue'); lv.name = 'level'
r = math_node('SQRT', math_node('ADD', math_node('MULTIPLY', X, X), math_node('MULTIPLY', Y, Y)))
wave = math_node('SINE', math_node('SUBTRACT', math_node('MULTIPLY', r, 2.2), math_node('MULTIPLY', tv.outputs[0], LOOK['ripple'])))
w01 = math_node('ADD', math_node('MULTIPLY', wave, 0.5), 0.5)
hue = n.new('ShaderNodeValToRGB'); E = hue.color_ramp.elements
E[0].position, E[0].color = 0.0, (0.05, 1.0, 0.15, 1); E[1].position, E[1].color = 1.0, (0.85, 0.05, 1.0, 1)
e = E.new(0.5); e.color = (0.15, 0.4, 1.0, 1)
huein = math_node('FRACT', math_node('ADD', math_node('MULTIPLY', r, 0.22), math_node('MULTIPLY', tv.outputs[0], 0.05)))
l.new(huein, hue.inputs['Fac'])
lvl = math_node('MULTIPLY', math_node('POWER', w01, 3.0), lv.outputs[0])   # dots go dark between the ripple bands, so the haze glows only under lit dots (Lloyd 11:37 'still missing the haze')
strength = math_node('MULTIPLY', math_node('MULTIPLY', mask, lvl), LOOK['dot_power'])
em = n.new('ShaderNodeEmission'); l.new(hue.outputs['Color'], em.inputs['Color']); l.new(strength, em.inputs['Strength'])
dk = n.new('ShaderNodeBsdfDiffuse'); dk.inputs['Color'].default_value = (0.01, 0.01, 0.01, 1)
ad = n.new('ShaderNodeAddShader'); l.new(em.outputs[0], ad.inputs[0]); l.new(dk.outputs[0], ad.inputs[1]); l.new(ad.outputs[0], out.inputs['Surface'])
if SHOW:   # the real show: page dot colours painted per frame (stored /4, so x4 here), stretched over the dot box
    bw, bd = SHOWBOX['x1'] - SHOWBOX['x0'], SHOWBOX['z1'] - SHOWBOX['z0']
    it = n.new('ShaderNodeTexImage'); it.name = 'show'; it.interpolation = 'Linear'; it.extension = 'CLIP'
    cx = n.new('ShaderNodeCombineXYZ'); l.new(math_node('ADD', math_node('DIVIDE', math_node('SUBTRACT', X, (SHOWBOX['x0'] + SHOWBOX['x1']) / 2 if DECOR else 0.0), bw), 0.5), cx.inputs[0]); l.new(math_node('SUBTRACT', 0.5, math_node('DIVIDE', Y, bd)), cx.inputs[1])   # minus: the ceiling is turned over, so its own Y runs against the room's (rounds 1 and 2 played the show back to front)
    l.new(cx.outputs[0], it.inputs['Vector'])
    if DECOR:   # dots far brighter than the usual lit dot are eased down, hue kept (round 2 fault: blown light at 12 s and 24 s); same curve as show_gain.py
        sp = n.new('ShaderNodeSeparateColor'); l.new(it.outputs['Color'], sp.inputs[0]); mx = math_node('MAXIMUM', math_node('MAXIMUM', sp.outputs[0], sp.outputs[1]), sp.outputs[2])
        kn = n.new('ShaderNodeVectorMath'); kn.operation = 'SCALE'; l.new(it.outputs['Color'], kn.inputs[0]); l.new(math_node('DIVIDE', 0.081, math_node('ADD', 0.06, mx)), kn.inputs['Scale']); l.new(kn.outputs[0], em.inputs['Color'])
    else: l.new(it.outputs['Color'], em.inputs['Color'])
    for lk in list(em.inputs['Strength'].links): l.remove(lk)
    gn = n.new('ShaderNodeValue'); gn.name = 'gain'; gn.outputs[0].default_value = 1.0; l.new(math_node('MULTIPLY', gn.outputs[0], 4.0 * LOOK['dot_power']), em.inputs['Strength'])
if LOOK['dot_cap'] and DECOR and SHOW:   # seen by the camera only: when the lit dots bunch together (12 s) each dot is held near dot_cap, so the bunch shows as dots and not one white blob. The light they throw on the room is untouched, and calm is 0 at ordinary moments
    lp = n.new('ShaderNodeLightPath'); was_ = em.inputs['Strength'].links[0].from_socket; cn = n.new('ShaderNodeValue'); cn.name = 'calm'; cn.outputs[0].default_value = 0.0
    seen_ = math_node('MULTIPLY', math_node('DIVIDE', math_node('MULTIPLY', mx, 0.081), math_node('ADD', 0.06, mx)), was_)
    over = math_node('MULTIPLY', math_node('MULTIPLY', lp.outputs['Is Camera Ray'], cn.outputs[0]), math_node('DIVIDE', seen_, LOOK['dot_cap']))
    l.new(math_node('DIVIDE', was_, math_node('ADD', 1.0, over)), em.inputs['Strength'])
if LOOK['ceil_wash'] and DECOR and SHOW and not EEVEE:   # the approved draft lit its haze from one soft lamp a ceiling cell, so the whole ceiling took the show's colour; seen by the camera only, the light on the room is untouched
    if not os.environ.get('GARAGE_CELLS'): sys.exit('GARAGE: ceil_wash needs GARAGE_CELLS (show_gain.py)')
    WASH_CAP = 0.22; WASH = json.load(open(os.environ['GARAGE_CELLS'])); wim = bpy.data.images.new('wash', 6, 7, float_buffer=True); wim.colorspace_settings.name = 'Non-Color'
    wt = n.new('ShaderNodeTexImage'); wt.image = wim; wt.interpolation = 'Cubic'; wt.extension = 'EXTEND'; l.new(cx.outputs[0], wt.inputs['Vector'])
    we = n.new('ShaderNodeEmission'); l.new(wt.outputs['Color'], we.inputs['Color']); wl = n.new('ShaderNodeLightPath'); l.new(math_node('MULTIPLY', math_node('MULTIPLY', gn.outputs[0], 4.0 * LOOK['dot_power'] * LOOK['ceil_wash']), wl.outputs['Is Camera Ray']), we.inputs['Strength'])
    wa = n.new('ShaderNodeAddShader'); l.new(ad.outputs[0], wa.inputs[0]); l.new(we.outputs[0], wa.inputs[1]); l.new(wa.outputs[0], out.inputs['Surface'])
else: WASH = None
ceil.data.materials.append(m)
dots_tree = m.node_tree

# haze: one volume filling the room (the 13 Dec look was "just missing haze")
# haze_low: how thick it is under 0.9 m against the top, so it glows round the lights and the black floor is not seen through lit blue haze (Lloyd 19 Dec 09:13 "The floor has a blue tinge")
for k_, (z0_, z1_, part_) in enumerate(((0.0, RZ, 1.0),) if LOOK['haze_low'] >= 1 else ((0.0, 0.9, LOOK['haze_low']), (0.9, 1.5, 0.35 + 0.3 * LOOK['haze_low']), (1.5, 2.1, 0.7), (2.1, RZ, 1.0))):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, (z0_ + z1_) / 2)); hz = bpy.context.object; hz.name = 'haze%d' % k_; hz.scale = (RX - 0.02, RY - 0.02, z1_ - z0_ - 0.004)
    m, n, l = mat('haze%d' % k_); n.remove(n['Principled BSDF']); pv = n.new('ShaderNodeVolumePrincipled')
    pv.inputs['Density'].default_value = LOOK['haze'] * part_; pv.inputs['Anisotropy'].default_value = LOOK['haze_aniso']; pv.inputs['Color'].default_value = (*LOOK['haze_tint'], 1)
    l.new(pv.outputs[0], n['Material Output'].inputs['Volume']); hz.data.materials.append(m); hz.visible_shadow = True

# car: import, lay its length along Y, sit it on the floor at the centre, metallic clearcoat paint on the body
pre = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=GLB)
car = [o for o in bpy.data.objects if o not in pre and o.type == 'MESH']
bpy.context.view_layer.update()
for o in list(car):   # the model ships a flat ground shadow card: it lifts the car's box off the floor
    pts = [o.matrix_world @ Vector(c) for c in o.bound_box]
    zs = [q.z for q in pts]; ys = [q.y for q in pts]
    if max(zs) - min(zs) < 0.01 * max(1e-6, max(ys) - min(ys)) or 'shadow' in o.name.lower(): print('GARAGE: drop', o.name, flush=True); car.remove(o); bpy.data.objects.remove(o)
def bbox(objs):
    pts = [o.matrix_world @ v.co for o in objs for v in o.data.vertices]   # vertices, not bound_box: a rotated child's box reaches 0.55 m below the wheels
    return Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts))), Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
root = bpy.data.objects.new('carroot', None); bpy.context.collection.objects.link(root)
for o in bpy.data.objects:
    if o not in pre and o.parent is None and o is not root: o.parent = root
lo, hi = bbox(car); sz = hi - lo
if sz.x > sz.y: root.rotation_euler.z = math.pi / 2
bpy.context.view_layer.update(); lo, hi = bbox(car); sz = hi - lo
s = 4.6 / max(sz.x, sz.y); root.scale = (s, s, s); bpy.context.view_layer.update(); lo, hi = bbox(car)
root.location -= Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z)); bpy.context.view_layer.update()
if DECOR: root.location.y -= 0.295; bpy.context.view_layer.update()   # the page parks the car 0.295 m toward the lounge wall
if os.environ.get('GARAGE_HULL'):   # the car's outline points, for cam_path.py's framing solve and cam_check.py
    import bmesh
    bm_ = bmesh.new()
    for o in car:
        for v in o.data.vertices: bm_.verts.new(o.matrix_world @ v.co)
    hv = bmesh.ops.convex_hull(bm_, input=bm_.verts)
    pts = sorted({tuple(round(c, 2) for c in v.co) for v in hv['geom'] if isinstance(v, bmesh.types.BMVert)})
    json.dump(pts, open(os.environ['GARAGE_HULL'], 'w')); print('GARAGE: hull', len(pts), flush=True); sys.exit(0)
area = {}
for o in car:
    for p in o.data.polygons:
        if p.material_index < len(o.material_slots) and o.material_slots[p.material_index].material:
            mm = o.material_slots[p.material_index].material; area[mm] = area.get(mm, 0) + p.area * s * s
body = max(area, key=area.get) if area else None
if body and body.use_nodes:
    for k in body.node_tree.nodes:
        if k.type == 'BSDF_PRINCIPLED':
            for nm in ('Base Color', 'Normal', 'Roughness', 'Metallic', 'Coat Normal'):   # the model's flake normal map crumples the gloss into foil
                for lk in list(k.inputs[nm].links): body.node_tree.links.remove(lk)
            k.inputs['Base Color'].default_value = (*LOOK['paint'], 1); k.inputs['Metallic'].default_value = LOOK['paint_metal']   # under 1 the body shows its own flat purple, as in the approved draft, not only what it mirrors
            if LOOK['paint_flop']:   # colour-shift paint (Midnight Purple 2): the paint colour face on, the second colour towards the edges
                bn, bl = body.node_tree.nodes, body.node_tree.links; lw = bn.new('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = 0.45; rp = bn.new('ShaderNodeValToRGB')
                rp.color_ramp.elements[0].position = 0.25; rp.color_ramp.elements[0].color = (*LOOK['paint'], 1); rp.color_ramp.elements[1].position = 0.85; rp.color_ramp.elements[1].color = (*LOOK['paint_flop'], 1)
                bl.new(lw.outputs['Facing'], rp.inputs[0]); bl.new(rp.outputs[0], k.inputs['Base Color'])
            k.inputs['Roughness'].default_value = LOOK['paint_rough']; k.inputs['Coat Weight'].default_value = 1.0; k.inputs['Coat Roughness'].default_value = 0.0; k.inputs['Coat IOR'].default_value = LOOK['coat_ior']
            if LOOK['flake']:   # metallic flake under the clear coat: 2.5 mm cells, each tipped a little its own way
                fn_, fl_ = body.node_tree.nodes, body.node_tree.links; fg = fn_.new('ShaderNodeNewGeometry'); fv = fn_.new('ShaderNodeTexVoronoi'); fv.inputs['Scale'].default_value = 400; fl_.new(fg.outputs['Position'], fv.inputs['Vector'])
                fs_ = fn_.new('ShaderNodeVectorMath'); fs_.operation = 'SUBTRACT'; fs_.inputs[1].default_value = (0.5, 0.5, 0.5); fl_.new(fv.outputs['Color'], fs_.inputs[0]); fm = fn_.new('ShaderNodeVectorMath'); fm.operation = 'SCALE'; fm.inputs['Scale'].default_value = LOOK['flake']; fl_.new(fs_.outputs[0], fm.inputs[0])
                fa = fn_.new('ShaderNodeVectorMath'); fa.operation = 'ADD'; fl_.new(fg.outputs['Normal'], fa.inputs[0]); fl_.new(fm.outputs[0], fa.inputs[1]); fz = fn_.new('ShaderNodeVectorMath'); fz.operation = 'NORMALIZE'; fl_.new(fa.outputs[0], fz.inputs[0]); fl_.new(fz.outputs[0], k.inputs['Normal'])
                fl_.new(fg.outputs['Normal'], k.inputs['Coat Normal'])   # the clear coat itself stays smooth
for mm in area:   # the windows mirror the lights, as in his 13 December clip
    if LOOK['glass_ior'] != 1.5 and mm.name.split('.')[0] == 'Glass':
        for k in mm.node_tree.nodes:
            if k.type == 'BSDF_PRINCIPLED': k.inputs['Coat Weight'].default_value = 1.0; k.inputs['Coat Roughness'].default_value = 0.0; k.inputs['Coat IOR'].default_value = LOOK['glass_ior']; k.inputs['Alpha'].default_value = 1.0
if LOOK['rim']:   # the wheels are bright chrome in the model; the approved draft shows them dark, because Eevee's bare metal had nothing to mirror
    for mm in area:
        if mm.name.split('.')[0:2] == ['Material', '004']:
            for k in mm.node_tree.nodes:
                if k.type == 'BSDF_PRINCIPLED': k.inputs['Base Color'].default_value = (*[LOOK['rim']] * 3, 1)
if LOOK['under']:   # the model has no underside, so a mirror floor showed bare exhaust pipes: a black floor pan just under them, inside the sills, the tips left showing
    pp = [o.matrix_world @ o.data.vertices[q].co for o in car for f_ in o.data.polygons if f_.material_index < len(o.material_slots) and o.material_slots[f_.material_index].material and o.material_slots[f_.material_index].material.name.split('.')[0] == 'Exus' for q in f_.vertices]
    cx_, cy_ = (min(v.x for v in pp) + max(v.x for v in pp)) / 2, root.location.y; bl_, bh_ = bbox(car); my_ = (bl_.y + bh_.y) / 2; tip = max(pp, key=lambda v: abs(v.y - my_)).y; sg = 1 if tip > my_ else -1; z_ = max(0.07, min(v.z for v in pp) - 0.012)
    y0, y1 = my_ - sg * 1.95, tip - sg * 0.16; pn = plane('underside', (1.30, abs(y1 - y0)), ((bl_.x + bh_.x) / 2, (y0 + y1) / 2, z_), (0, 0, 0)); um, un, ul = mat('underside'); un['Principled BSDF'].inputs['Base Color'].default_value = (0.004, 0.004, 0.004, 1); un['Principled BSDF'].inputs['Roughness'].default_value = 0.7; pn.data.materials.append(um)
    print('GARAGE: underside z %.3f y %.2f..%.2f pipes z %.2f..%.2f tip %.2f' % (z_, y0, y1, min(v.z for v in pp), max(v.z for v in pp), tip), flush=True)
for o in car:   # the model's stored normals ripple the gloss paint like crumpled foil: recompute them, smooth up to 40 degrees
    if body and body.name in [ms.material.name for ms in o.material_slots if ms.material]:
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        try: bpy.ops.mesh.customdata_custom_splitnormals_clear()
        except Exception as e: print('GARAGE: normals', o.name, e, flush=True)
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(40))
print('GARAGE: car body material', body.name if body else None, 'size', tuple(round(v, 2) for v in (hi - lo)), flush=True)

if DECOR:
    had = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=DECOR); dec = [o for o in bpy.data.objects if o not in had and o.type == 'MESH']
    pads = {i['name'] for i in json.load(open(DECOR.rsplit('.', 1)[0] + '.json')) if i.get('pad')}
    for o in list(dec):   # the page's painted contact shadows: ray tracing makes the real ones
        if o.name in pads: dec.remove(o); bpy.data.objects.remove(o)
    seen = set()
    for o in dec:
        for ms in o.material_slots:
            mm = ms.material
            if not mm or mm.name in seen: continue
            seen.add(mm.name); bs = next((k for k in mm.node_tree.nodes if k.type == 'BSDF_PRINCIPLED'), None)
            if bs and '_glow_' in mm.name:
                lk = bs.inputs['Base Color'].links
                if lk: mm.node_tree.links.new(lk[0].from_socket, bs.inputs['Emission Color'])
                else: bs.inputs['Emission Color'].default_value = bs.inputs['Base Color'].default_value
                bs.inputs['Emission Strength'].default_value = LOOK['decor_glow']
    print('GARAGE: decor pieces', len(dec), flush=True)
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); exec(compile(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'plant_draw.py'), encoding='utf-8').read(), 'plant_draw.py', 'exec'))
    if LOOK['decor_key']:   # a soft wash on the fittings only, so the cases, lounge, workshop and door read behind the car without lighting the haze
        dc = bpy.data.collections.new('decorlit'); bpy.context.scene.collection.children.link(dc)
        for o in dec: dc.objects.link(o)
        for loc in ((2.2, 2.3, 2.7), (2.2, -0.5, 2.7), (-1.8, -2.9, 2.7), (1.3, -2.9, 2.7), (0.0, 2.9, 2.7), (-2.6, 3.1, 2.4), (2.4, 3.1, 2.4)):   # the last two reach the plants
            ld = bpy.data.lights.new('decor_key', 'AREA'); ld.shape = 'DISK'; ld.size = 1.0; ld.energy = LOOK['decor_key'] * (2.0 if loc[2] < 2.5 else 1.0); ld.color = (1.0, 0.95, 0.88); lo_ = bpy.data.objects.new('decor_key', ld); bpy.context.collection.objects.link(lo_)
            lo_.location = loc; lo_.rotation_euler = (Vector((loc[0] * 1.9 if abs(loc[0]) > 2 else loc[0], loc[1] * 1.3, 1.0)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); lo_.visible_camera = False; lo_.visible_glossy = False; lo_.light_linking.receiver_collection = dc   # never seen in the mirror wall or the floor
# GARAGE look wall_key: the same side lamps on the walls and fittings only. The approved Eevee draft cannot aim a lamp, so its car lamps also lit the room (Lloyd 20 Dec 06:05 "Looks great"); aimed at the car only, the ray traced walls went black
if LOOK['wall_key'] and not EEVEE:
    wc = bpy.data.collections.new('walllit'); bpy.context.scene.collection.children.link(wc)
    for o in [bpy.data.objects[k] for k in ('wN', 'wS', 'wE', 'wW')] + (dec if DECOR else []): wc.objects.link(o)
    for loc, size in (((-3.3, -0.295, 1.5), (4.4, 1.0)), ((3.2, -0.295, 1.5), (4.4, 1.0)), ((0, -3.9, 1.5), (3.0, 1.0)), ((0, 3.9, 1.5), (3.0, 1.0))):
        ld = bpy.data.lights.new('wall_key', 'AREA'); ld.shape = 'RECTANGLE'; ld.size, ld.size_y = size; ld.energy = LOOK['wall_key']; ld.color = (1.0, 0.97, 0.94); ld.cycles.cast_shadow = False; lo_ = bpy.data.objects.new('wall_key', ld); bpy.context.collection.objects.link(lo_)
        lo_.location = loc; lo_.rotation_euler = (Vector((0, -0.295, 0.6)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); lo_.visible_camera = False; lo_.visible_glossy = False; lo_.light_linking.receiver_collection = wc
# soft key lights that reach the car only (light linking): the car reads without washing the haze, the floor or the mirror
if LOOK['key'] or LOOK['key_side']:
    lc = bpy.data.collections.new('carlit'); bpy.context.scene.collection.children.link(lc)
    for o in car: lc.objects.link(o)
    for nm, loc, size, pw in (('key_top', (0, -0.295, 2.85), (1.6, 4.6), LOOK['key']), ('key_l', (-3.3, -0.295, 1.5), (4.4, 1.0), LOOK['key_side']), ('key_r', (3.2, -0.295, 1.5), (4.4, 1.0), LOOK['key_side']),
                              ('key_f', (0, -3.9, 1.5), (3.0, 1.0), LOOK['key_side']), ('key_b', (0, 3.9, 1.5), (3.0, 1.0), LOOK['key_side'])):
        if not pw: continue
        ld = bpy.data.lights.new(nm, 'AREA'); ld.shape = 'RECTANGLE'; ld.size, ld.size_y = size; ld.energy = pw; ld.color = (1.0, 0.97, 0.94); lo_ = bpy.data.objects.new(nm, ld)
        bpy.context.collection.objects.link(lo_); lo_.location = loc; lo_.rotation_euler = (Vector((0, -0.295, 0.6)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        lo_.visible_camera = False; lo_.visible_glossy = bool(LOOK['key_shine']); lo_.light_linking.receiver_collection = lc
        ld.use_nodes = True; ln, ll = ld.node_tree.nodes, ld.node_tree.links; lem = next(k for k in ln if k.type == 'EMISSION')   # bright middle fading to nothing at the edges: no hard lamp shape in the paint
        pg_ = ln.new('ShaderNodeNewGeometry'); ps = ln.new('ShaderNodeSeparateXYZ'); ll.new(pg_.outputs['Parametric'], ps.inputs[0]); prev = None
        for ax_ in (0, 1):
            m1 = ln.new('ShaderNodeMath'); m1.operation = 'MULTIPLY'; m1.inputs[1].default_value = math.pi; ll.new(ps.outputs[ax_], m1.inputs[0]); m2 = ln.new('ShaderNodeMath'); m2.operation = 'SINE'; ll.new(m1.outputs[0], m2.inputs[0]); m3 = ln.new('ShaderNodeMath'); m3.operation = 'POWER'; m3.inputs[1].default_value = 2.0; ll.new(m2.outputs[0], m3.inputs[0])
            if prev is None: prev = m3
            else: m4 = ln.new('ShaderNodeMath'); m4.operation = 'MULTIPLY'; ll.new(prev.outputs[0], m4.inputs[0]); ll.new(m3.outputs[0], m4.inputs[1]); ll.new(m4.outputs[0], lem.inputs['Strength'])

# camera: one continuous arc about the rear three-quarter view (same path as the tracer film: a = c + A sin(2 pi t / T))
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); bpy.context.collection.objects.link(cam); sc.camera = cam
cam.data.lens = LOOK['cam_lens']; cam.data.sensor_width = 36
aim = bpy.data.objects.new('aim', None); bpy.context.collection.objects.link(aim); lo, hi = bbox(car); aim.location = ((lo.x + hi.x) / 2, (lo.y + hi.y) / 2 + LOOK['aim_y'], LOOK['aim_z']); print('GARAGE: car centre', tuple(round(v, 2) for v in aim.location), flush=True)
tr = cam.constraints.new('TRACK_TO'); tr.target = aim; tr.track_axis = 'TRACK_NEGATIVE_Z'; tr.up_axis = 'UP_Y'

def at_frame(f):
    t = f / FPS; ang = LOOK['cam_c'] + LOOK['cam_A'] * math.sin(2 * math.pi * t / LOOK['cam_T'])
    cam.location = (LOOK['cam_r'] * math.sin(ang), LOOK['cam_r'] * math.cos(ang), LOOK['cam_h'])
    dots_tree.nodes['time'].outputs[0].default_value = t
    dots_tree.nodes['level'].outputs[0].default_value = (0.35 + 0.65 * AMP[f]) if AMP and f < len(AMP) else 1.0
    if SHOW:
        if LOOK['dot_cap'] and DECOR: dots_tree.nodes['calm'].outputs[0].default_value = CALM[min(f, len(CALM) - 1)]
        if WASH:   # the table's first row is the picture's top row, Blender's first is the bottom
            c_ = WASH[min(max(f, 3), 1798)]; g_ = GAIN[min(f, len(GAIN) - 1)] if GAIN else 1.0; k_ = 4.0 * LOOK['dot_power'] * LOOK['ceil_wash'] * g_
            av_ = [sum(c_[k::3]) / (len(c_) // 3) * LOOK['wash_far'] for k in range(3)]; c_ = [v + av_[i % 3] for i, v in enumerate(c_)]   # haze carries the room's average colour to the far ceiling, as in the approved draft
            c_ = [v / (1 + max(c_[i // 3 * 3:i // 3 * 3 + 3]) * k_ / WASH_CAP) for i, v in enumerate(c_)]   # levels off under WASH_CAP, so a bunched patch (12 s) never turns into a white blob
            wim.pixels[:] = [v for j in range(6, -1, -1) for i in range(6) for v in (*c_[(j * 6 + i) * 3:(j * 6 + i) * 3 + 3], 1.0)]; wim.update()
        if GAIN: dots_tree.nodes['gain'].outputs[0].default_value = GAIN[min(f, len(GAIN) - 1)]
        fs = min(max(f, 3), 1798) if DECOR else f   # the page's show has nothing in frames 0 to 2 and 1799: hold the nearest lit frame
        im = bpy.data.images.load(os.path.join(SHOW, 's%05d.png' % fs), check_existing=True); old = dots_tree.nodes['show'].image
        dots_tree.nodes['show'].image = im
        if old and old is not im and old.users == 0: bpy.data.images.remove(old)

# GARAGE_CAM=<show.json exported in wander or orbit mode with poses + car>: the camera follows the page's own camera frame for frame
CAM = json.load(open(os.environ['GARAGE_CAM'])) if os.environ.get('GARAGE_CAM') else None
if CAM:
    from mathutils import Quaternion, Matrix
    cx0, cz0 = (SHOWBOX['x0'] + SHOWBOX['x1']) / 2, (SHOWBOX['z0'] + SHOWBOX['z1']) / 2
    pcx, pfy, pcz, pdx, pdz = CAM['car']
    root.location.x += pcx - cx0; root.location.y += -(pcz - cz0)   # car where the page has it
    if pdx > pdz: root.rotation_euler.z += math.pi / 2              # page car lies along x: turn ours to match
    bpy.context.view_layer.update()
    for c in list(cam.constraints): cam.constraints.remove(c)
    def p2b(v): return Vector((v[0], -v[2], v[1]))
    def cam_frame(f):
        st = CAM['poses'][min(f, len(CAM['poses']) - 1)]
        pos = st[1:4]; q = Quaternion((st[7], st[4], st[5], st[6]))
        fw = p2b(q @ Vector((0, 0, -1))); up = p2b(q @ Vector((0, 1, 0)))
        cam.location = Vector((pos[0] - cx0, -(pos[2] - cz0), pos[1] - pfy))
        z = -fw.normalized(); x = up.cross(z).normalized(); y = z.cross(x)
        cam.rotation_euler = Matrix((x, y, z)).transposed().to_euler()
        cam.data.sensor_fit = 'VERTICAL'; cam.data.angle_y = math.radians(st[8])
    _at = at_frame
    def at_frame(f): _at(f); cam_frame(f)
# GARAGE_PATH=orbit360|wander: the planned camera paths in cam_path.py (one full turn; car/ceiling/room shots), checked by cam_check.py
PATH_MODE = os.environ.get('GARAGE_PATH')
if PATH_MODE in ('orbit-walk', 'wander-walk') and (not DECOR or CAM): sys.exit('GARAGE: %s needs GARAGE_DECOR and no GARAGE_CAM: the walk is planned round the car where the decor puts it' % PATH_MODE)
if PATH_MODE and not CAM:
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import cam_path
    _at2 = at_frame
    def at_frame(f):
        _at2(f)
        if PATH_MODE.endswith('-walk'): return
        pos, tgt, lens = cam_path.at(PATH_MODE, f / FPS)
        cam.location = pos; aim.location = tgt; cam.data.lens = lens
    print('GARAGE: camera path', PATH_MODE, flush=True)
# GARAGE_PATH=orbit-walk|wander-walk (cam_walk.py): one unbroken take by a person walking with a camera, whole car in the picture
if PATH_MODE in ('orbit-walk', 'wander-walk'):
    import cam_walk; from mathutils import Matrix as _M
    WALK = cam_walk.film(PATH_MODE); at_frame = _at2
    for c in list(cam.constraints): cam.constraints.remove(c)
    cam.data.sensor_fit = 'VERTICAL'; cam.data.sensor_height = 36.0; cam.data.lens = WALK['lens']; cam.data.clip_start = 0.02; cam.rotation_mode = 'QUATERNION'
    def at_frame(f):
        _at2(f); i = min(max(f, 0), cam_walk.N - 1)
        cam.location = WALK['pos'][i]; cam.rotation_quaternion = _M((WALK['r'][i], WALK['u'][i], -WALK['f'][i])).transposed().to_quaternion()
    print('GARAGE: walked camera', PATH_MODE, 'lens %.2f mm' % WALK['lens'], flush=True)
if DECOR and PATH_MODE in ('orbit-walk', 'wander-walk'):   # leaves lean away from the walking camera
    _at4 = at_frame
    def at_frame(f): _at4(f); i = min(max(f, 0), cam_walk.N - 1); plant_frame(WALK['pos'][max(0, i - int(plant.SETTLE * FPS)):i + 1])
if LOOK['rock_wall'] or LOOK['bars'] or LOOK['aquarium']: exec(compile(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'options.py'), encoding='utf-8').read(), 'options.py', 'exec'))
if EEVEE: exec(compile(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'eevee_draft.py'), encoding='utf-8').read(), 'eevee_draft.py', 'exec'))
if os.environ.get('GARAGE_STILL'):   # [pos, look at, lens mm]: a close look at one piece; stills only, the films never set it
    sp_, st_, sl_, *to_ = json.loads(os.environ['GARAGE_STILL']); _at3 = at_frame   # a fourth item, an end position, slides the camera there over the frames asked for
    if F0 != F1 and not to_: sys.exit('GARAGE: GARAGE_STILL is for one frame')
    def slide(f): return Vector(sp_).lerp(Vector(to_[0]), min(1, max(0, (f - F0) / max(1, F1 - F0)))) if to_ else Vector(sp_)
    ld = bpy.data.lights.new('still', 'AREA'); ld.size = 0.25; ld.energy = LOOK['still_lamp']; lo_ = bpy.data.objects.new('still', ld); bpy.context.collection.objects.link(lo_); lo_.location = Vector(sp_) + Vector((0.3, 0.1, -0.15)); lo_.rotation_euler = (Vector(st_) - lo_.location).to_track_quat('-Z', 'Y').to_euler(); lo_.visible_camera = False
    def at_frame(f):
        _at3(f); cam.location = slide(f); cam.data.lens = sl_; cam.rotation_mode = 'QUATERNION'; cam.rotation_quaternion = (Vector(st_) - Vector(sp_)).to_track_quat('-Z', 'Y')
        if DECOR: plant_frame([slide(i) for i in range(f - int(plant.SETTLE * FPS), f + 1)])
def film_fixes_here(env, script):
    """the film_fixes.py settings this script applies itself: GARAGE_FIXES as given, or, when it is not set, the stills' rear of plate-film.json: the Lotron plate
    every film wears (Lloyd 2026-12-20 13:13 "Black number plate with white text would be better. Also it needs to look like a real number plate") and the reversing light beside it off (16:42 "Just have it off").
    None when nothing is to be done here: the hull helper, GARAGE_FIXES={} (a film without), or a copy a runner patched (run_film.py, run_stills.py), which runs film_fixes.py at its own place."""
    if env.get('GARAGE_HULL') or os.path.basename(script) != 'blender_garage.py': return None
    here = os.path.dirname(os.path.abspath(script)); fx = json.loads(env['GARAGE_FIXES']) if env.get('GARAGE_FIXES') else json.load(open(os.path.join(here, 'plate-film.json')))['fixes']
    if fx.get('plate') and not fx['plate'].get('font'): fx['plate'] = dict(fx['plate'], font=os.path.join(here, 'BarlowCondensed-Medium.ttf'))   # the plate's letters, beside this script
    return fx or None
FX_ = film_fixes_here(os.environ, os.path.abspath(__file__))
if FX_:
    os.environ['GARAGE_FIXES'] = '{}'   # film_fixes.py only defines its steps here; the ones asked for run below, so a plate alone changes nothing else (car_rays sets the ray bounces)
    exec(compile(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'film_fixes.py'), encoding='utf-8').read(), 'film_fixes.py', 'exec'))
    rear(FX_)
    if FX_.get('see_past') or FX_.get('floor_lift'): car_rays(FX_)
    if FX_.get('keep_colour'): keep_colour(FX_['keep_colour'])
    os.environ['GARAGE_FIXES'] = json.dumps(FX_)
    if RECORD: RECORD.env['GARAGE_FIXES'] = os.environ['GARAGE_FIXES']   # the settings record keeps the plate it was rendered with
if os.environ.get('GARAGE_SAVE'): at_frame(F0); bpy.ops.wm.save_as_mainfile(filepath=os.environ['GARAGE_SAVE'])
os.makedirs(OUT, exist_ok=True)
for f in range(F0, F1 + 1, int(os.environ.get('GARAGE_EVERY', '1'))):   # GARAGE_EVERY=n: every nth frame (cheap path contact sheets)
    p = os.path.join(OUT, 'f%05d.jpg' % f)
    if os.path.exists(p): continue          # resume after a reset keeps finished frames
    sc.frame_set(f); at_frame(f); sc.render.filepath = p
    bpy.ops.render.render(write_still=True); print('GARAGE: frame', f, flush=True)
print('GARAGE: done', F0, F1, flush=True)
if RECORD: RECORD.finish(0)

"""Garage film in Blender Cycles: the 13 Dec route (Lloyd 2026-12-19: "13th December the renders looked great", "Just missing haze";
"Keep going until you get it right"). Ray traced: the ceiling dots are real emitters that light the car, mirror in a black epoxy floor and glow in a real haze volume.
usage (through hwq): blender -b -P tools/film/blender_garage.py -- <car.glb> <out dir> <first> <last> [w=540] [h=960] [samples=96]
env: GARAGE_AMP=<json list of per-frame loudness 0..1 (music visualizer drive)>, GARAGE_SAVE=<path.blend to keep the scene>
Resource cost: one Blender process, GPU render (Cycles OptiX/CUDA, CPU if none); writes one jpg per frame; nothing left running after exit.
Failure modes: no GPU device: falls back to CPU (slow, still correct); bad glb: Blender import raises and exits non-zero; frames out of range: nothing written."""
import bpy, sys, os, json, math
from mathutils import Vector

a = sys.argv[sys.argv.index('--') + 1:]
GLB, OUT, F0, F1 = a[0], a[1], int(a[2]), int(a[3])
W = int(a[4]) if len(a) > 4 else 540; H = int(a[5]) if len(a) > 5 else 960; SPP = int(a[6]) if len(a) > 6 else 96
FPS = 30
# the dialled-in look; every value here is what the record keeps (render_log)
LOOK = dict(room=(7.5, 8.5, 3.0), pitch=0.15, dot_r=0.028, dot_power=28.0, haze=0.18, haze_aniso=0.3,
            floor_rough=0.35, floor_coat_rough=0.07, speck=0.002, speck_scale=1400.0, speck_pos=0.76, paint=(0.28, 0.38, 0.60), paint_rough=0.05,
            cam_r=3.3, cam_h=1.0, cam_lens=13.0, cam_c=0.8, cam_A=0.12, cam_T=40.0, aim_z=0.6, aim_y=0.55, exposure=0.0, ripple=12.0, view='AgX', view_look='AgX - High Contrast')
LOOK.update(json.loads(os.environ.get('GARAGE_LOOK', '{}')))
AMP = json.load(open(os.environ['GARAGE_AMP'])) if os.environ.get('GARAGE_AMP') else None
# GARAGE_SHOW=<dir from show_tex.py>: the ceiling plays the garage page's own show for the song, frame for frame (Lloyd 2026-12-19 'the ceiling animation needs to be the
# correct one associated with the music'); without it the ceiling is the stand-in ripple. The room takes the show's dot box plus a margin.
SHOW = os.environ.get('GARAGE_SHOW'); SHOWBOX = json.load(open(os.path.join(SHOW, 'box.json'))) if SHOW else None
if SHOWBOX: LOOK['room'] = (SHOWBOX['x1'] - SHOWBOX['x0'] + 0.3, SHOWBOX['z1'] - SHOWBOX['z0'] + 0.3, LOOK['room'][2])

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
sc.view_settings.view_transform = LOOK['view']; sc.view_settings.look = LOOK['view_look'];   # AgX High Contrast turns very bright dots white (Lloyd 14:16 'the lights look maybe too white') sc.view_settings.exposure = LOOK['exposure']
sc.use_nodes = True; ct = sc.node_tree; rl = ct.nodes['Render Layers']; cmp = ct.nodes['Composite']
gl = ct.nodes.new('CompositorNodeGlare'); gl.glare_type = 'FOG_GLOW'; gl.quality = 'HIGH'; gl.threshold = 0.6; gl.size = 8; gl.mix = 0.15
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
b.inputs['Coat Weight'].default_value = 1.0; b.inputs['Coat Roughness'].default_value = LOOK['floor_coat_rough']
nz = n.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = LOOK['speck_scale']; nz.inputs['Detail'].default_value = 0
cr = n.new('ShaderNodeValToRGB'); cr.color_ramp.elements[0].position = 1 - LOOK['speck'] - 0.3; cr.color_ramp.elements[1].position = 1 - 0.3 + 0.001 - LOOK['speck'] * 0
cr.color_ramp.elements[0].position = LOOK['speck_pos']; cr.color_ramp.elements[1].position = LOOK['speck_pos'] + 0.002   # flake size/count: Lloyd 13:11 'doesn't look like speckled epoxy floor'
cr.color_ramp.elements[0].color = (0.004, 0.004, 0.005, 1); cr.color_ramp.elements[1].color = (0.6, 0.6, 0.6, 1)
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
    cx = n.new('ShaderNodeCombineXYZ'); l.new(math_node('ADD', math_node('DIVIDE', X, bw), 0.5), cx.inputs[0]); l.new(math_node('ADD', 0.5, math_node('DIVIDE', Y, bd)), cx.inputs[1])
    l.new(cx.outputs[0], it.inputs['Vector']); l.new(it.outputs['Color'], em.inputs['Color']); em.inputs['Strength'].default_value = 4.0 * LOOK['dot_power']
    for lk in list(em.inputs['Strength'].links): l.remove(lk)
ceil.data.materials.append(m)
dots_tree = m.node_tree

# haze: one volume filling the room (the 13 Dec look was "just missing haze")
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, RZ / 2)); hz = bpy.context.object; hz.name = 'haze'; hz.scale = (RX - 0.02, RY - 0.02, RZ - 0.02)
m, n, l = mat('haze'); n.remove(n['Principled BSDF']); pv = n.new('ShaderNodeVolumePrincipled')
pv.inputs['Density'].default_value = LOOK['haze']; pv.inputs['Anisotropy'].default_value = LOOK['haze_aniso']; pv.inputs['Color'].default_value = (0.9, 0.9, 0.95, 1)
l.new(pv.outputs[0], n['Material Output'].inputs['Volume']); hz.data.materials.append(m)
hz.visible_shadow = True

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
            k.inputs['Base Color'].default_value = (*LOOK['paint'], 1); k.inputs['Metallic'].default_value = 1.0
            k.inputs['Roughness'].default_value = LOOK['paint_rough']; k.inputs['Coat Weight'].default_value = 1.0; k.inputs['Coat Roughness'].default_value = 0.0
for o in car:   # the model's stored normals ripple the gloss paint like crumpled foil: recompute them, smooth up to 40 degrees
    if body and body.name in [ms.material.name for ms in o.material_slots if ms.material]:
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        try: bpy.ops.mesh.customdata_custom_splitnormals_clear()
        except Exception as e: print('GARAGE: normals', o.name, e, flush=True)
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(40))
print('GARAGE: car body material', body.name if body else None, 'size', tuple(round(v, 2) for v in (hi - lo)), flush=True)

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
        im = bpy.data.images.load(os.path.join(SHOW, 's%05d.png' % f), check_existing=True); old = dots_tree.nodes['show'].image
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
if PATH_MODE and not CAM:
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import cam_path
    _at2 = at_frame
    def at_frame(f):
        _at2(f); pos, tgt, lens = cam_path.at(PATH_MODE, f / FPS)
        cam.location = pos; aim.location = tgt; cam.data.lens = lens
    print('GARAGE: camera path', PATH_MODE, flush=True)
if os.environ.get('GARAGE_SAVE'): at_frame(F0); bpy.ops.wm.save_as_mainfile(filepath=os.environ['GARAGE_SAVE'])
os.makedirs(OUT, exist_ok=True)
for f in range(F0, F1 + 1, int(os.environ.get('GARAGE_EVERY', '1'))):   # GARAGE_EVERY=n: every nth frame (cheap path contact sheets)
    p = os.path.join(OUT, 'f%05d.jpg' % f)
    if os.path.exists(p): continue          # resume after a reset keeps finished frames
    sc.frame_set(f); at_frame(f); sc.render.filepath = p
    bpy.ops.render.render(write_still=True); print('GARAGE: frame', f, flush=True)
print('GARAGE: done', F0, F1, flush=True)

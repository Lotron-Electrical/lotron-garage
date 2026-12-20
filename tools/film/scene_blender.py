"""scene_blender.py: one Cycles still of a sent scene, from the files scene_export.py wrote. Every object, colour, finish, light pixel and the camera come from the scene; this file only adds the ray tracing and the film finish (look-scene.json).
usage (through hwq): blender -b --python-exit-code 1 -P scene_blender.py -- <scene dir> <out.png> [width=1080] [samples=256] [view=0]     (view 1 to 4: a corner view scene_export.py wrote with look)
A scene with a key is only built and kept (scene_master.keep); scene_again.py then draws it. A corner view is drawn here.
Resource cost: one Blender process on the graphics card (none found: the run stops, never the processor, unless GARAGE_ALLOW_CPU=1), up to five pictures: up to four small ones to set the exposure, then the still.
Failure modes: a missing or broken scene file stops the run with no picture written; a black picture stops the run."""
import bpy, json, math, os, sys
import numpy as np
from mathutils import Matrix, Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import bl_compat, scene_master, render_log, scene_expose
A = sys.argv[sys.argv.index('--') + 1:]; DIR, OUT = A[0], os.path.abspath(A[1]); W = int(A[2]) if len(A) > 2 else 1080; SPP = int(A[3]) if len(A) > 3 else 256; VIEW = int(A[4]) if len(A) > 4 else 0
RECORD = render_log.begin(os.path.splitext(OUT)[0] + '-record', os.path.abspath(__file__), project='garage-scene', argv=A, cmd=list(sys.argv))   # every still keeps its settings (the folder beside the still: a folder at the picture's own path stops Blender writing it); its own project, so a still never becomes the film's starting settings
D = json.load(open(os.path.join(DIR, 'scene.json'))); LK = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'look-scene.json')))
if VIEW: D['cam'] = D['views'][VIEW - 1]['cam']; D['px'] = [1280, 800]
PAGE = os.path.join(DIR, 'page-%d.png' % VIEW if VIEW else 'page.png')
def p2b(v): return Vector((v[0], -v[2], v[1]))
AX = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))   # the page is y up, Blender z up
def m2b(e): return AX @ Matrix([[e[c * 4 + r] for c in range(4)] for r in range(4)])

bpy.ops.wm.read_factory_settings(use_empty=True); meshes = scene_master.assemble(DIR, D, D.get('car') or ''); sc = bpy.context.scene; sc.render.engine = 'CYCLES'
cy = sc.cycles; cy.samples = SPP; cy.use_denoising = True; cy.denoising_input_passes = 'RGB_ALBEDO'; cy.use_adaptive_sampling = True; cy.adaptive_threshold = 0.01; cy.adaptive_min_samples = 48; cy.max_bounces = 8; cy.transparent_max_bounces = 32
cy.caustics_reflective = cy.caustics_refractive = False; cy.volume_step_rate = 4.0; cy.volume_max_steps = 256; cy.sample_clamp_indirect = 10.0
pref = bpy.context.preferences.addons['cycles'].preferences
for dev in ('OPTIX', 'CUDA'):
    try:
        pref.compute_device_type = dev; pref.get_devices()
        if any(d.type == dev for d in pref.devices):
            for d in pref.devices: d.use = d.type == dev
            cy.device = 'GPU'; print('STILL: device', dev, flush=True); break
    except Exception: pass
if os.environ.get('GARAGE_ALLOW_CPU') != '1' and cy.device != 'GPU': sys.exit('STILL: no graphics card found (OPTIX or CUDA); not drawing on the processor (Lloyd 2026-12-20 "we don\'t have cpu to spare"; GARAGE_ALLOW_CPU=1 allows it)')
H = int(round(W * D['px'][1] / D['px'][0] / 2)) * 2; sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = W, H, 100
sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'None'; sc.render.image_settings.file_format = 'PNG'
sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True; bg = sc.world.node_tree.nodes['Background']; bg.inputs[0].default_value = (*D['bg'][:3], 1); bg.inputs[1].default_value = 1.0

def math_(nt, op, *v):
    k = nt.nodes.new('ShaderNodeMath'); k.operation = op
    for i, x in enumerate(v):
        if isinstance(x, (int, float)): k.inputs[i].default_value = x
        else: nt.links.new(x, k.inputs[i])
    return k.outputs[0]
OVER = []   # strengths held at the page's own colours whatever the exposure: the light-spread guide (seen by the camera only), the LED values, the flat bright parts and the sign
for o in meshes:
    if any(s.material and s.material.name.startswith('overlay_') for s in o.material_slots): o.visible_diffuse = o.visible_glossy = o.visible_transmission = o.visible_volume_scatter = o.visible_shadow = False
    elif any(s.material and s.material.name.startswith('sign_') for s in o.material_slots): o.visible_diffuse = o.visible_volume_scatter = o.visible_shadow = False   # the neon sign: seen and mirrored, lighting nothing, as on the page
for m in bpy.data.materials:
    if not m.use_nodes: continue
    if m.name.startswith('sign_'):
        nt = m.node_tree; b = next(k for k in nt.nodes if k.type == 'BSDF_PRINCIPLED'); col = b.inputs['Emission Color'].links[0].from_socket; tx = next(k for k in nt.nodes if k.type == 'TEX_IMAGE')
        em = nt.nodes.new('ShaderNodeEmission'); tr = nt.nodes.new('ShaderNodeBsdfTransparent'); mx = nt.nodes.new('ShaderNodeMixShader'); nt.links.new(tx.outputs['Alpha'], mx.inputs[0]); nt.links.new(col, em.inputs[0]); nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(em.outputs[0], mx.inputs[2])
        nt.links.new(mx.outputs[0], next(k for k in nt.nodes if k.type == 'OUTPUT_MATERIAL').inputs[0]); m.cycles.emission_sampling = 'NONE'; OVER.append(em.inputs[1]); continue
    if m.name.startswith('overlay_'):
        nt = m.node_tree; tx = next(k for k in nt.nodes if k.type == 'TEX_IMAGE'); al = next(k for k in nt.nodes if k.type == 'BSDF_PRINCIPLED').inputs['Alpha'].default_value
        em = nt.nodes.new('ShaderNodeEmission'); tr = nt.nodes.new('ShaderNodeBsdfTransparent'); mx = nt.nodes.new('ShaderNodeMixShader'); mx.inputs[0].default_value = al; nt.links.new(tx.outputs['Color'], em.inputs[0]); nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(em.outputs[0], mx.inputs[2])
        nt.links.new(mx.outputs[0], next(k for k in nt.nodes if k.type == 'OUTPUT_MATERIAL').inputs[0]); m.cycles.emission_sampling = 'NONE'; OVER.append(em.inputs[1]); continue
    nt = m.node_tree; b = next((k for k in nt.nodes if k.type == 'BSDF_PRINCIPLED'), None)
    if not b: continue
    if m.name.endswith('_lin'):
        todo = [lk.from_node for lk in b.inputs['Base Color'].links]
        while todo:
            k = todo.pop()
            if k.type == 'TEX_IMAGE': k.image.colorspace_settings.name = 'Non-Color'
            else: todo += [lk.from_node for i in k.inputs for lk in i.links]
    if m.get('grid_lit'):   # one fitting repeated: each takes its own colour from the grid, at the page photo's strength
        at = nt.nodes.new('ShaderNodeAttribute'); at.attribute_type = 'INSTANCER'; at.attribute_name = 'lit'; nt.links.new(at.outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1.6
    if m.name.startswith('led_'):   # seen and mirrored as on the page; the light it throws comes from the patches below
        lp = nt.nodes.new('ShaderNodeLightPath'); s = b.inputs['Emission Strength'].default_value
        pg_ = nt.nodes.new('ShaderNodeValue'); OVER.append(pg_.outputs[0])   # held at the page's own brightness whatever the exposure, or the dots burn white and pull the whole room down
        ec = b.inputs['Emission Color']; sp = nt.nodes.new('ShaderNodeSeparateColor')   # a light brighter than the screen can show is turned down whole, so a warm dot stays warm and does not burn to yellow or white
        if ec.links: nt.links.new(ec.links[0].from_socket, sp.inputs[0])
        else: sp.inputs[0].default_value = ec.default_value
        top = math_(nt, 'MAXIMUM', math_(nt, 'MAXIMUM', sp.outputs[0], sp.outputs[1]), sp.outputs[2]); seen = math_(nt, 'MINIMUM', s * LK['led_seen'], math_(nt, 'DIVIDE', LK['led_top'], math_(nt, 'MAXIMUM', top, 1e-4)))
        nt.links.new(math_(nt, 'MULTIPLY', pg_.outputs[0], math_(nt, 'ADD', math_(nt, 'MULTIPLY', lp.outputs['Is Camera Ray'], seen), math_(nt, 'MULTIPLY', lp.outputs['Is Glossy Ray'], s * LK['led_mirror']))), b.inputs['Emission Strength']); m.cycles.emission_sampling = 'NONE'
        # a white diffuser is lit by the room on the page, so an unlit dot still shows the room's colour (a black one does not); Cycles gives a ceiling fitting almost none of that light
        P_ = D['panel']; room = [e * P_['i'] * LK['diffuser'] if P_['on'] else 0.0 for e in P_['color']]; vm = nt.nodes.new('ShaderNodeVectorMath'); vm.operation = 'MULTIPLY'; vm.inputs[1].default_value = room; bc = b.inputs['Base Color']
        if bc.links: nt.links.new(bc.links[0].from_socket, vm.inputs[0])
        else: vm.inputs[0].default_value = bc.default_value[:3]
        em = nt.nodes.new('ShaderNodeEmission'); nt.links.new(vm.outputs[0], em.inputs[0]); nt.links.new(math_(nt, 'MULTIPLY', pg_.outputs[0], math_(nt, 'ADD', lp.outputs['Is Camera Ray'], lp.outputs['Is Glossy Ray'])), em.inputs[1])
        ad = nt.nodes.new('ShaderNodeAddShader'); mo = next(k for k in nt.nodes if k.type == 'OUTPUT_MATERIAL'); nt.links.new(b.outputs[0], ad.inputs[0]); nt.links.new(em.outputs[0], ad.inputs[1]); nt.links.new(ad.outputs[0], mo.inputs[0])
    elif b.inputs['Emission Strength'].default_value == 3 and max(b.inputs['Emission Color'].default_value[:3]) > 0.05:   # a flat bright part (car light strips, lamp faces): drawn plain on the page, made a lamp of strength 3 by the photo builder
        lp = nt.nodes.new('ShaderNodeLightPath'); pg_ = nt.nodes.new('ShaderNodeValue'); OVER.append(pg_.outputs[0]); see = math_(nt, 'MAXIMUM', lp.outputs['Is Camera Ray'], lp.outputs['Is Glossy Ray'])
        cap = min(1.0, LK.get('strip_top', LK['led_top']) / max(1e-4, max(b.inputs['Emission Color'].default_value[:3])))   # turned down whole like the ceiling dots, so a white strip is not drawn burnt white
        nt.links.new(math_(nt, 'ADD', math_(nt, 'MULTIPLY', see, math_(nt, 'MULTIPLY', pg_.outputs[0], cap)),math_(nt, 'MULTIPLY', math_(nt, 'SUBTRACT', 1.0, see), LK['lamp_throw'])), b.inputs['Emission Strength'])   # seen at the page's brightness, throwing a little real light
    elif m.name.startswith('floor_'):
        f = LK['floor'].get(D.get('floor') or 'epoxy', {})   # never touched: the page's own floor, black epoxy
        if 'rough' in f:
            for lk in list(b.inputs['Roughness'].links): nt.links.remove(lk)
            b.inputs['Roughness'].default_value = f['rough']
        b.inputs['Coat Weight'].default_value = f.get('coat', 0); b.inputs['Coat Roughness'].default_value = f.get('coat_rough', 0.1); b.inputs['Coat IOR'].default_value = f.get('coat_ior', 1.5)
        if f.get('speck') and not b.inputs['Base Color'].links:   # the approved black epoxy with fine white flake, where the page has no fleck picture of its own
            nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 900; nz.inputs['Detail'].default_value = 0; cr = nt.nodes.new('ShaderNodeValToRGB'); E = cr.color_ramp.elements
            E[0].position, E[0].color, E[1].position, E[1].color = 0.7, (0.004, 0.004, 0.005, 1), 0.702, (0.95, 0.95, 0.95, 1); tc = nt.nodes.new('ShaderNodeNewGeometry'); nt.links.new(tc.outputs['Position'], nz.inputs['Vector'])
            nt.links.new(nz.outputs[0], cr.inputs[0]); nt.links.new(cr.outputs['Color'], b.inputs['Base Color'])

def lum(c): return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
P = D['panel']; flux = lum(P['color']) * P['i'] * P['w'] * P['h'] if P['on'] else 0.0   # what the page works out the ceiling puts into the room, at the page's own exposure
L = np.array(D['leds'], float).reshape(-1, 10); GRD = D.get('grid'); GL_ = GRD.get('led') if GRD else None; edge = lambda a: np.clip(np.sqrt(a), 0.01, 0.06)
GC = np.array(GRD['col'], float).reshape(-1, 3) if GL_ else np.zeros((0, 3))
if len(L) or GL_:   # one small patch a light pixel: right place, way, colour; the lot scaled to the page's own total
    sz = edge(L[:, 6]); thrown = np.sum(L[:, 7:] * (sz * sz)[:, None], axis=0); want = np.array(P['color']) * P['i'] * P['w'] * P['h'] if P['on'] else np.zeros(3)
    if GL_: thrown = thrown + GC.sum(axis=0) * float(edge(GL_['v'][6])) ** 2
    k = flux / max(1e-9, float(thrown @ np.array([0.2126, 0.7152, 0.0722]))); tint = np.where(thrown > 1e-6, want / np.maximum(thrown, 1e-6), 0) / max(k, 1e-9)   # the colour too: the page throws a purer blue than its pixels are drawn in
    def corners(e, s):
        nrm = p2b(e[3:6]); nrm = nrm.normalized() if nrm.length > 0.1 else Vector((0, 0, -1)); u = nrm.orthogonal().normalized() * float(s) / 2; v = nrm.cross(u); c = p2b(e[:3]) + nrm * 0.03; return [c - u - v, c + u - v, c + u + v, c - u + v]
    def glow_(ob, name):   # light that only goes the way the fitting faces, never seen itself
        m = bpy.data.materials.new('glowpatch'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); em = nt.nodes.new('ShaderNodeEmission'); ca = nt.nodes.new('ShaderNodeVertexColor'); ca.layer_name = name; ge = nt.nodes.new('ShaderNodeNewGeometry'); out = nt.nodes.new('ShaderNodeOutputMaterial')
        nt.links.new(ca.outputs[0], em.inputs[0]); nt.links.new(math_(nt, 'MULTIPLY', math_(nt, 'SUBTRACT', 1.0, ge.outputs['Backfacing']), k), em.inputs[1]); tr = nt.nodes.new('ShaderNodeBsdfTransparent'); ad = nt.nodes.new('ShaderNodeAddShader')
        nt.links.new(em.outputs[0], ad.inputs[0]); nt.links.new(tr.outputs[0], ad.inputs[1]); nt.links.new(ad.outputs[0], out.inputs[0]); m.cycles.emission_sampling = 'FRONT'; ob.visible_camera = ob.visible_glossy = ob.visible_transmission = ob.visible_shadow = False; return m
    if len(L):   # wall lights, drawn runs, anything that is not the plain ceiling grid
        vs = [v for e, s in zip(L, sz) for v in corners(e, s)]; me = bpy.data.meshes.new('glowpatch'); me.from_pydata(vs, [], [(i, i + 1, i + 2, i + 3) for i in range(0, len(vs), 4)]); at = me.color_attributes.new('c', 'FLOAT_COLOR', 'POINT')
        at.data.foreach_set('color', np.repeat(np.hstack([L[:, 7:] * tint, np.ones((len(L), 1))]), 4, axis=0).astype('f').ravel()); ob = bpy.data.objects.new('glowpatch', me); bpy.context.collection.objects.link(ob); me.materials.append(glow_(ob, 'c'))
    if GL_:   # one patch, repeated by the same grid the fittings come from; where it sits is read off a lit fitting of that very grid
        vs = corners(GL_['v'], edge(GL_['v'][6])); c0 = sum(vs, Vector()) / 4; me = bpy.data.meshes.new('One glowpatch'); me.from_pydata([v - c0 for v in vs], [], [(0, 1, 2, 3)]); one = bpy.data.objects.new('One glowpatch', me); bpy.context.collection.objects.link(one); one.hide_render = True
        im, a_, u_ = scene_master.colours((GC * tint).ravel()); ob = scene_master.holder('Ceiling light', bpy.context.scene.collection, scene_master.grid_group(GRD['kind'], 'patch'), {'Width': D['room'][0], 'Depth': D['room'][1], 'Light height': D['gl'], 'Spacing': GRD['sp'], 'Edge': 0.35, 'Fitting': one, 'Colours': im, 'Colours across': a_, 'Colours up': u_, 'Shift': c0 - p2b(GRD['at'][GL_['i'] * 3:GL_['i'] * 3 + 3])})
        me.materials.append(glow_(ob, 'lit')); scene_master.check_light(ob, GRD, c0 - p2b(GRD['at'][GL_['i'] * 3:GL_['i'] * 3 + 3]))
    print('STILL: %d light pixels, strength x%.1f for a room total of %.1f' % (len(L) + len(GC), k, flux), flush=True)
for e in D['lights']:   # lamps, the garage light and the like, at the page's own strength
    if e['type'] == 'RectAreaLight' and (len(L) or GL_): continue   # the stand-in for the ceiling pixels, which are here themselves
    kind = {'PointLight': 'POINT', 'SpotLight': 'SPOT', 'RectAreaLight': 'AREA', 'DirectionalLight': 'SUN'}.get(e['type'])
    if not kind: continue
    ld = bpy.data.lights.new(e['type'], kind); ld.color = e['color']; lo = bpy.data.objects.new(e['type'], ld); bpy.context.collection.objects.link(lo)
    if kind == 'AREA': ld.shape = 'RECTANGLE'; ld.size, ld.size_y = e['w'], e['h']; ld.energy = e['i'] * math.pi * e['w'] * e['h']; lo.matrix_world = m2b(e['m'])
    else:
        lo.location = p2b(e['pos']); ld.energy = (e['i'] if kind == 'SUN' else e['i'] * 4 * math.pi) * LK['lamp']
        if kind != 'SUN': ld.shadow_soft_size = 0.05
        if kind == 'SPOT': ld.spot_size = 2 * e['angle']; ld.spot_blend = e['pen'] or 0
        if e.get('to'): lo.rotation_euler = (p2b(e['to']) - p2b(e['pos'])).to_track_quat('-Z', 'Y').to_euler()
    lo.visible_camera = False; lo.visible_glossy = False

if D.get('haze') and D.get('room'):
    RX, RY, RZ = D['room']; lo_ = LK['haze_low']
    pc = D['panel']['color'] if D.get('panel') else [1, 1, 1]; HT = [e / max(pc) for e in pc] if LK['haze_tint'] == 'light' else LK['haze_tint']   # 'light': the haze takes the room light's own colour, so it reads golden as on his picture, not grey
    for i, (z0, z1, part) in enumerate(((0, 0.3, lo_), (0.3, 0.5, 0.35 + 0.3 * lo_), (0.5, 0.7, 0.7), (0.7, 1, 1.0))):   # thin near the floor, so the black floor is not seen through lit haze
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, (z0 + z1) / 2 * RZ)); o = bpy.context.object; o.scale = (RX - 0.02, RY - 0.02, (z1 - z0) * RZ - 0.004); m = bpy.data.materials.new('haze'); m.use_nodes = True; nt = m.node_tree; nt.nodes.remove(nt.nodes['Principled BSDF']); pv = nt.nodes.new('ShaderNodeVolumePrincipled')
        pv.inputs['Density'].default_value = D['haze'] * LK['haze_x'] * part; pv.inputs['Anisotropy'].default_value = LK['haze_aniso']; pv.inputs['Color'].default_value = (*HT, 1); nt.links.new(pv.outputs[0], nt.nodes['Material Output'].inputs['Volume']); o.data.materials.append(m)

cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); bpy.context.collection.objects.link(cam); sc.camera = cam; p = D['cam']['p']; cam.matrix_world = m2b(D['cam']['m'])   # the page's lens, its off-centre framing included
cam.data.sensor_fit = 'VERTICAL'; cam.data.angle_y = 2 * math.atan(1 / p[5]); cam.data.shift_y = p[9] / 2; cam.data.shift_x = p[8] / 2 * W / H; cam.data.clip_start = 0.02

def pix(path):
    im = bpy.data.images.load(path); w, h = im.size; a = np.empty(w * h * 4, 'f'); im.pixels.foreach_get(a); bpy.data.images.remove(im); return a.reshape(h, w, 4)[:, :, :3].astype('f8')
LUM, shown = scene_expose.LUM, scene_expose.shown
# as bright as the picture he was looking at, lifted by the look's 'lift' (Lloyd 21 Dec "It's still pretty dark"): one small unclipped render, the exposure worked out from it
tmp = OUT[:-4] + '-try.exr'; sc.render.use_persistent_data = True; sc.render.resolution_percentage = 25; cy.samples = 64; cy.use_denoising = False; fs = sc.render.image_settings; fs.file_format = 'OPEN_EXR'
pg = pix(PAGE); ex = 0.0
for go in range(4):   # what lights itself (pixels, name sign, floor guide) is held at the page's brightness, so each pass settles the rest a little closer
    for i in OVER: i.default_value = 2.0 ** -ex
    sc.render.filepath = tmp; bpy.ops.render.render(write_still=True); a = pix(tmp); os.remove(tmp); hh, ww = a.shape[:2]; a = a.reshape(-1, 3)
    page = np.clip(pg[((np.arange(hh) + 0.5) * pg.shape[0] / hh).astype(int)][:, ((np.arange(ww) + 0.5) * pg.shape[1] / ww).astype(int)], 0, 1).reshape(-1, 3)   # red, green and blue each count: by eye-brightness alone a blue room hardly counts
    got = scene_expose.fit(a, page, LK.get('lift', 0.0))
    if got is None: sys.exit('STILL: the picture is black')
    was, (ex, diff) = ex, got; rm = page @ LUM < 0.5
    print('STILL: pass %d exposure %.2f' % (go + 1, ex), flush=True)
    if abs(ex - was) < 0.15: break
sc.view_settings.exposure = ex
for i in OVER: i.default_value = 2.0 ** -ex
print('STILL: exposure %.2f, room brightness %.3f against the page %.3f, whole %.3f against %.3f, typical difference %.3f' % (ex, shown(a[rm], ex).mean(), page[rm].mean(), shown(a, ex).mean(), page.mean(), diff), flush=True)
fs.file_format = 'PNG'; cy.use_denoising = True
sc['exposure'] = ex; sc.render.resolution_percentage = 100; bl_compat.glow(sc, LK['glow_size'], LK['glow_mix'], LK['glow_threshold'])
cy.samples = SPP; sc.render.filepath = OUT
bl_compat.light(sc)
if D.get('key') and not VIEW: scene_master.keep(D['key']); print('STILL: built, scene_again.py draws it', flush=True); sys.exit(0)   # the full picture comes from the kept project in a fresh Blender: building and drawing in one took over 4 GB
bpy.ops.render.render(write_still=True); print('STILL: done', OUT, W, H, 'exposure %.2f' % ex, flush=True)
if RECORD: RECORD.finish(0)

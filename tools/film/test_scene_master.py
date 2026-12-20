"""The master file's node groups against the garage page's own placement rules (STYLES.dots, STYLES.linear, pxlExtras, buildRoom in index.html), at several rooms and spacings.
Run: hwq run --gb 1.5 -- "C:/Users/Lloyd Gibbs/Blender53/blender-5.3.1-windows-x64/blender.exe" -b --factory-startup --python-exit-code 1 -P tools/film/test_scene_master.py"""
import bpy, math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import scene_master as M
bpy.ops.wm.read_factory_settings(use_empty=True); bad = []
def check(n, ok, why=''): print(('PASS ' if ok else 'FAIL ') + n, why, flush=True); ok or bad.append(n)
def page(kind, W, D, sp):
    X0, X1, Z0, Z1 = -W / 2 + .35, W / 2 - .35, -D / 2 + .35, D / 2 - .35; o = []
    if kind == 'dots':
        x = X0
        while x <= X1 + 1e-6:
            z = Z0
            while z <= Z1 + 1e-6: o.append((x, z)); z += sp
            x += sp
        return o
    n = max(1, math.floor((X1 - X0 - .6) / sp + 1e-6)); L = Z1 - Z0; m = max(1, math.floor(L * 60 + .5))
    return [(-(n * sp) / 2 + i * sp, Z0 + L * (k + .5) / m) for i in range(n + 1) for k in range(m)]
box = bpy.data.objects.new('box', bpy.data.meshes.new('box')); box.data.from_pydata([(-.01, -.01, 0), (.01, -.01, 0), (.01, .01, 0), (-.01, .01, 0)], [], [(0, 1, 2, 3)]); C = bpy.context.scene.collection; C.objects.link(box)
def made(o):
    dg = bpy.context.evaluated_depsgraph_get(); dg.update(); return [np.array(i.matrix_world) for i in dg.object_instances if i.is_instance and i.parent and i.parent.original == o]
for kind, W, D, H, sp in (('dots', 7.5, 8.5, 3, .15), ('dots', 7.5, 8.5, 3, .25), ('dots', 9.5, 7.5, 2.6, .4), ('dots', 6, 12, 4.5, .1), ('linear', 7.5, 8.5, 3, .675), ('linear', 9.5, 7.5, 3, .9), ('linear', 4, 6, 2.4, .3)):
    P = page(kind, W, D, sp); col = [v for i in range(len(P)) for v in (i, 0, 1)]; im, a, u = M.colours(col); val = {'Width': W, 'Depth': D, 'Light height': H, 'Spacing': sp, 'Edge': .35, 'Fitting': box, 'Colours': im, 'Colours across': a, 'Colours up': u}
    o = M.holder('t', C, M.grid_group(kind, 'lit'), val); got = made(o); at = np.array([(m[0, 3], -m[1, 3], m[2, 3]) for m in got]) if got else np.zeros((0, 3)); nm = '%s %g x %g at %g mm' % (kind, W, D, sp * 1000)
    same = len(got) == len(P); check(nm + ': same count', same, '%d, page %d' % (len(got), len(P)))
    if same: check(nm + ': same places', np.abs(at[:, :2] - np.array(P)).max() < .001 and abs(at[:, 2] - (H - (.05 if kind == 'linear' else 0))).max() < .001, '%.3f mm' % (np.abs(at[:, :2] - np.array(P)).max() * 1000))
    pt = M.holder('p', C, M.grid_group(kind, 'patch'), dict(val, Shift=(0, 0, -.05))); dg = bpy.context.evaluated_depsgraph_get(); me = pt.evaluated_get(dg).data; c = me.attributes.get('lit'); v = np.empty(len(me.vertices) * 4, 'f'); c and c.data.foreach_get('color', v)
    check(nm + ': each light has its own colour', bool(c) and len(me.vertices) == 4 * len(P) and np.abs(v.reshape(-1, 4)[::4, 0] - np.arange(len(P))).max() < .01)
    if kind == 'dots':
        cb = made(M.holder('c', C, M.grid_group(kind, 'cable'), val)); want = [((x1 + x2) / 2, (z1 + z2) / 2) for (x1, z1), (x2, z2) in zip(P, P[1:]) if math.hypot(x2 - x1, z2 - z1) < sp * 1.6]
        check(nm + ': a cable between neighbours', len(cb) == len(want) and np.abs(np.array([(m[0, 3], -m[1, 3]) for m in cb]) - np.array(want)).max() < .001 and abs(np.linalg.norm(cb[0][:3, 2]) - (sp - .076)) < 1e-4 and abs(abs(cb[0][1, 2]) - (sp - .076)) < 1e-4, '%d' % len(cb))
    else: check(nm + ': one body a bar', len(made(M.holder('b', C, M.grid_group(kind, 'body'), val))) == len({round(x, 4) for x, _ in P}))
for W, D, H, dw, dh in ((7.5, 8.5, 3, 5.1, 2.4), (4, 6, 2.4, 2.72, 2.05)):
    o = M.holder('r', C, M.shell_group(), dict({'Width': W, 'Depth': D, 'Height': H, 'Door width': dw, 'Door height': dh}, **{k: True for k in M.SHELL})); me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).data; co = np.empty(len(me.vertices) * 3, 'f'); me.vertices.foreach_get('co', co); co = M.to_page(co.reshape(-1, 3))
    got = [(*co[list(f.vertices)].min(0), *co[list(f.vertices)].max(0)) for f in me.polygons]; off = max(min(M.far_off(g, b) for g in got) for b in M.shell_boxes(W, D, H, dw, dh).values()) if got else 9; check('room %g x %g x %g: every wall in place' % (W, D, H), len(got) == 8 and off < .001, '%.3f mm' % (off * 1000))
    inward = [np.dot(M.to_page(np.array(f.normal)[None])[0], np.array([0, H / 2, 0]) - M.to_page(np.array(f.center)[None])[0]) > 0 for f in me.polygons]; check('room %g x %g x %g: every wall faces in' % (W, D, H), all(inward), str(inward)); check('room: walls carry their picture layout', 'UVMap' in me.attributes)
print('SCENE MASTER:', 'PASS' if not bad else 'FAIL %s' % bad); sys.exit(1 if bad else 0)

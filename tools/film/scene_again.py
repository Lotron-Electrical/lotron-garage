"""scene_again.py: render a kept garage project as it stands. blender -b <project.blend> -P scene_again.py -- <out.png> [width] [samples]
Resource cost: one Blender on the graphics card. Failure modes: a project with no camera or no exposure in it stops the run."""
import bpy, sys
A = sys.argv[sys.argv.index('--') + 1:]; sc = bpy.context.scene
if not sc.camera or 'exposure' not in sc: sys.exit('AGAIN: not a kept garage project')
pref = bpy.context.preferences.addons['cycles'].preferences
for dev in ('OPTIX', 'CUDA'):
    pref.compute_device_type = dev; pref.get_devices()
    if any(d.type == dev for d in pref.devices):
        for d in pref.devices: d.use = d.type == dev
        sc.cycles.device = 'GPU'; print('STILL: device', dev, flush=True); break
W = int(A[1]) if len(A) > 1 else sc.render.resolution_x; H = round(sc.render.resolution_y * W / sc.render.resolution_x / 2) * 2; sc.render.resolution_x, sc.render.resolution_y = W, H
if len(A) > 2: sc.cycles.samples = int(A[2])
sc.render.filepath = A[0]; bpy.ops.render.render(write_still=True); print('STILL: done from the kept project', A[0], W, H, flush=True)

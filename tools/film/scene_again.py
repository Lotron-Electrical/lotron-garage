"""scene_again.py: render a kept garage project as it stands. blender -b <project.blend> -P scene_again.py -- <out.png> [width] [samples]
Resource cost: one Blender on the graphics card (none found: the run stops, never the processor, unless GARAGE_ALLOW_CPU=1). Failure modes: a project with no camera or no exposure in it stops the run."""
import bpy, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import bl_compat, render_log
A = sys.argv[sys.argv.index('--') + 1:]; sc = bpy.context.scene
RECORD = render_log.begin(os.path.splitext(os.path.abspath(A[0]))[0] + '-record', os.path.abspath(__file__), project='garage-scene', argv=A, cmd=list(sys.argv))   # every still keeps its settings, never as the film's starting settings
if not sc.camera or sc.get('exposure') is None: sys.exit('AGAIN: not a kept garage project')
sc.cycles.device = 'CPU'   # a kept project carries GPU from its build: found again here or the run stops
pref = bpy.context.preferences.addons['cycles'].preferences
for dev in ('OPTIX', 'CUDA'):
    try: pref.compute_device_type = dev; pref.get_devices()
    except Exception: continue
    if any(d.type == dev for d in pref.devices):
        for d in pref.devices: d.use = d.type == dev
        sc.cycles.device = 'GPU'; print('STILL: device', dev, flush=True); break
if os.environ.get('GARAGE_ALLOW_CPU') != '1' and sc.cycles.device != 'GPU': sys.exit('STILL: no graphics card found (OPTIX or CUDA); not drawing on the processor (Lloyd 2026-12-20 "we don\'t have cpu to spare"; GARAGE_ALLOW_CPU=1 allows it)')
W = int(A[1]) if len(A) > 1 else sc.render.resolution_x; H = round(sc.render.resolution_y * W / sc.render.resolution_x / 2) * 2; sc.render.resolution_x, sc.render.resolution_y = W, H
if len(A) > 2: sc.cycles.samples = int(A[2])
bl_compat.light(sc); sc.render.filepath = A[0]; bpy.ops.render.render(write_still=True); print('STILL: done from the kept project', A[0], W, H, flush=True)
if RECORD: RECORD.finish(0)

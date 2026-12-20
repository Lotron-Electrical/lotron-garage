"""scene_learn.py: put a scene together from the master and keep what was new to it; nothing is drawn. blender -b -P scene_learn.py -- <scene dir> [car]
Resource cost: one Blender, no graphics card. Failure modes: the same stops as a render: a piece missing or out of place is named and the run ends 1."""
import bpy, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import scene_master
A = sys.argv[sys.argv.index('--') + 1:]; D = json.load(open(os.path.join(A[0], 'scene.json'))); bpy.ops.wm.read_factory_settings(use_empty=True); scene_master.assemble(A[0], D, D.get('car') or ''); print('LEARN: done', flush=True)

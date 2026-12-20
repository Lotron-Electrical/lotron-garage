"""scene_render.py: a scene sent from the garage page, to a still. One line from start to finish.
usage (through hwq, 5 GB): python -u scene_render.py <garage-scene.jpg> <work dir> <out.png> [width=1080] [samples=256]
A scene rendered before opens its kept Blender project and goes straight to the render. A new one is rebuilt on the page, put together from master.blend, kept as a project, then rendered.
Resource cost: one browser, then one Blender, never together; both ended before exit. Failure modes: the step that failed stops it with its own message and exit code."""
import os, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); import scene_file
BLENDER = os.environ.get('GARAGE_BLENDER_EXE', 'C:/Users/Lloyd Gibbs/Blender53/blender-5.3.1-windows-x64/blender.exe')   # the fallback: C:/Program Files/Blender Foundation/Blender 4.1/blender.exe
HOME = os.environ.get('GARAGE_BLENDER', 'C:/Users/Lloyd Gibbs/Claude Projects/lotron-garage-blender')

def plan(jpg, work, out, width='1080', samples='256', home=HOME):
    """the commands to run, in order"""
    k = scene_file.key(scene_file.read(jpg)); kept = os.path.join(home, 'projects', k + '.blend'); b = [BLENDER, '-b', '--python-exit-code', '1']
    if os.path.exists(kept): return [[BLENDER, '-b', kept, '--python-exit-code', '1', '-P', os.path.join(HERE, 'scene_again.py'), '--', os.path.abspath(out), width, samples]]
    return [[sys.executable, '-u', os.path.join(HERE, 'scene_export.py'), os.path.dirname(os.path.dirname(HERE)), jpg, work], b + ['-P', os.path.join(HERE, 'scene_blender.py'), '--', work, os.path.abspath(out), width, samples]]

if __name__ == '__main__':
    for c in plan(*sys.argv[1:6]):
        print('RENDER:', os.path.basename(c[0]), 'kept project' if 'scene_again.py' in c[-5] else os.path.basename(c[2] if 'python' in c[0].lower() else c[5]), flush=True); rc = subprocess.run(c).returncode
        if rc: sys.exit(rc)

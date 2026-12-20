"""scene_master_cut.py: the parts of scene_master.py that need no Blender: telling finishes apart, naming them, cutting a scene file down.
Resource cost: None. Failure modes: a file that is not a GLB raises."""
import json, struct
# ---- finishes: the same one drawn twice is never the same to the last pixel (the page scatters its flecks afresh), so pictures are compared by their look
def same_mat(a, b):
    if a['t'] != b['t'] or any(abs(x - y) > 0.004 for x, y in zip(a['n'], b['n'])): return False
    for k in ('map', 'nor', 'rou', 'met', 'emi'):
        p, q = a[k], b[k]
        if bool(p) != bool(q): return False
        if p and (p['w'] != q['w'] or p['h'] != q['h'] or p['off'] != q['off'] or any(abs(x - y) > 0.002 for x, y in zip(p['rep'], q['rep'])) or p.get('h') != q.get('h') or max(abs(x - y) for x, y in zip(p['px'], q['px'])) > 20): return False
    return True
def naming(mats, ma):
    """each finish of the scene under the master's name for it; a new one gets the next number"""
    out, n = {}, 1 + max([int(k.split('_')[1]) for k in ma] + [0])
    for nm, s in mats.items():
        role = nm.split('_')[0] + ('_lin' if nm.endswith('_lin') else ''); hit = next((k for k, v in ma.items() if k.split('_')[0] + ('_lin' if k.endswith('_lin') else '') == role and same_mat(v, s)), None)
        if not hit: hit = '%s_%04d%s' % (nm.split('_')[0], n, '_lin' if nm.endswith('_lin') else ''); n += 1; ma[hit] = s
        out[nm] = hit
    return out
def family(p):
    path = p['path']
    if path.startswith('mainCar') or path.startswith('bays'): return 'car'
    if p['o'].startswith('part_'): return 'fittings'
    if p['dec']: return 'decor ' + p['dec'].rstrip('0123456789')
    if '/decor#' in path: return 'decor'
    if '/garageDoor' in path: return 'garage door'
    if '/street' in path: return 'street'
    if '/ceilBuild' in path: return 'ceiling'
    return 'room' if path.startswith('room') else 'other'

def glb_only(src, dst, names):
    """the scene file cut down to the named pieces"""
    f = open(src, 'rb'); f.read(12); n, _ = struct.unpack('<II', f.read(8)); g = json.loads(f.read(n)); rest = f.read(); want = set(names)
    g['scenes'] = [{'nodes': [i for i, k in enumerate(g['nodes']) if k.get('name') in want]}]; g['scene'] = 0
    j = json.dumps(g, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
    with open(dst, 'wb') as o: o.write(struct.pack('<III', 0x46546C67, 2, 20 + len(j) + len(rest)) + struct.pack('<II', len(j), 0x4E4F534A) + j + rest)

def own(p, mats):
    """a piece that belongs to this scene alone (his sign's words, a light map, a moment of a light show, a figure mid-step): used, never put in the master"""
    return bool(p.get('own') or any(mats[m].get('own') for m in p['mats']))

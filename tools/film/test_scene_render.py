"""A scene sent twice is built once: the second time goes straight to its kept Blender project; any changed setting builds a new one."""
import json, os, struct, sys, zlib
import pytest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import scene_file, scene_master_cut, scene_render
def sent(path, **more):
    z = zlib.compress(json.dumps(dict({'v': 1, 'kind': 'lotron-garage-scene', 'size': [7.5, 8.5, 3], 'dotSp': .15, 'at': '1'}, **more)).encode()); seg = b'LGSCENE1' + bytes([0, 1]) + z
    path.write_bytes(b'\xff\xd8\xff\xef' + struct.pack('>H', len(seg) + 2) + seg + b'\xff\xda'); return str(path)
def test_new_scene_is_built_then_kept(tmp_path):
    j = sent(tmp_path / 'a.jpg'); p = scene_render.plan(j, 'w', 'o.png', home=str(tmp_path)); assert len(p) == 3 and 'scene_again.py' in ' '.join(p[2]) and 'scene_export.py' in p[0][2] and 'scene_blender.py' in ' '.join(p[1])
    (tmp_path / 'projects').mkdir(); (tmp_path / 'projects' / (scene_file.key(scene_file.read(j)) + '.blend')).write_text('x')
    again = scene_render.plan(sent(tmp_path / 'b.jpg', at='2'), 'w', 'o.png', home=str(tmp_path)); assert len(again) == 1 and 'scene_again.py' in ' '.join(again[0])
    assert len(scene_render.plan(sent(tmp_path / 'c.jpg', dotSp=.25), 'w', 'o.png', home=str(tmp_path))) == 3
def test_renders_on_the_latest_blender(): assert 'blender-5.3.1' in scene_render.BLENDER
def test_cut_keeps_only_the_named_pieces(tmp_path):
    j = json.dumps({'nodes': [{'name': 'o0', 'mesh': 0}, {'name': 'o1', 'mesh': 1}], 'scenes': [{'nodes': [0, 1]}]}).encode(); j += b' ' * (-len(j) % 4); src = tmp_path / 's.glb'; src.write_bytes(struct.pack('<III', 0x46546C67, 2, 20 + len(j) + 12) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', 4, 0x4E4942) + b'abcd')
    scene_master_cut.glb_only(str(src), str(tmp_path / 'd.glb'), ['o1']); b = (tmp_path / 'd.glb').read_bytes(); n = struct.unpack('<I', b[12:16])[0]; assert json.loads(b[20:20 + n])['scenes'] == [{'nodes': [1]}] and b.endswith(b'abcd') and struct.unpack('<I', b[8:12])[0] == len(b)
M = {'t': 'MeshStandardMaterial', 'n': [.5, .5, .5, .4, 0], 'map': {'w': 512, 'h': 512, 'rep': [1, 1], 'off': [0, 0], 'px': [100] * 108}, 'nor': 0, 'rou': 0, 'met': 0, 'emi': 0}
@pytest.mark.parametrize('change, same', [({}, True), ({'n': [.5, .5, .5, .7, 0]}, False), ({'map': 0}, False), ({'map': dict(M['map'], px=[106] * 108)}, True), ({'map': dict(M['map'], px=[180] * 108)}, False), ({'map': dict(M['map'], h='a1')}, False), ({'map': dict(M['map'], rep=[2, 1])}, False)])
def test_same_finish(change, same): assert scene_master_cut.same_mat(M, dict(M, **change)) is same
def test_finishes_keep_the_master_name():
    ma = {'m_0007': M}; n = scene_master_cut.naming({'m_3': M, 'm_4_lin': M, 'floor_1': M}, ma); assert n['m_3'] == 'm_0007' and n['m_4_lin'].endswith('_lin') and n['floor_1'].startswith('floor_') and len(set(n.values())) == 3 and len(ma) == 3
PAGE = """const LIB=[
  {name:'Car A',x:1},
  {name:'Car B',x:1},
  {name:'Car C',x:1},
const libCache={}; <b data-k="wall" data-v="white"><b data-k="floor" data-v="tiles"><b data-k="floor" data-v="grey"><b data-k="ceil" data-v="grid"><b data-k="style" data-v="dots"><b data-k="style" data-v="custom"><b data-feat="none"><b data-feat="stack"><b data-dec="sign"><b data-gdoor="roll">"""
def test_sweep_meets_every_choice_the_page_offers():
    import scene_sweep; o = scene_sweep.options(PAGE); L = scene_sweep.setups(o, {'state': {}, 'dec': {}}); assert [d['car'] for d in L] == ['Car A', 'Car B', 'Car C'] and o['style'] == ['dots']
    assert {d['state']['floor'] for d in L} == {'tiles', 'grey'} and {d['dec']['feat'] for d in L} == {'none', 'stack'} and all(d['dec']['sign'] is True and d['learn'] for d in L)
def test_changed_render_code_never_reuses_an_old_project(tmp_path, monkeypatch):
    s = scene_file.read(sent(tmp_path / 'a.jpg')); k = scene_file.key(s); import shutil; here = os.path.dirname(scene_file.__file__)
    for f in ('look-scene.json', 'scene_blender.py', 'scene_master.py', 'scene_master_cut.py', 'bl_compat.py'): shutil.copy(os.path.join(here, f), tmp_path)
    monkeypatch.setattr(scene_file, '__file__', str(tmp_path / 'scene_file.py')); k = scene_file.key(s); (tmp_path / 'look-scene.json').write_text('{}'); assert scene_file.key(s) != k   # the copy has no page beside it, so its own key is the one to compare
def test_a_changed_page_never_reuses_an_old_project(tmp_path, monkeypatch):
    s = scene_file.read(sent(tmp_path / 'a.jpg')); import shutil; here = os.path.dirname(scene_file.__file__); t = tmp_path / 'tools' / 'film'; t.mkdir(parents=True)
    for f in ('look-scene.json', 'scene_blender.py', 'scene_master.py', 'scene_master_cut.py', 'bl_compat.py', 'scene_export.py'): shutil.copy(os.path.join(here, f), t)
    (tmp_path / 'cars').mkdir(); (tmp_path / 'index.html').write_text('a'); monkeypatch.setattr(scene_file, '__file__', str(t / 'scene_file.py')); k = scene_file.key(s)
    (tmp_path / 'cars' / 'a.glb').write_text('x'); k2 = scene_file.key(s); (tmp_path / 'index.html').write_text('b'); assert len({k, k2, scene_file.key(s)}) == 3
@pytest.mark.parametrize('piece, alone', [({'mats': ['m_1']}, False), ({'mats': ['sign_2']}, True), ({'mats': ['m_1'], 'own': 1}, True)])
def test_his_words_never_go_in_the_master(piece, alone): assert scene_master_cut.own(piece, {'m_1': M, 'sign_2': dict(M, own=1)}) is alone

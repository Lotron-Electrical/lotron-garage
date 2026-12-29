"""The twelve graphics terms on the film (Lloyd 2026-12-25 reel; 2026-12-22 17:08 "The car looks plastic, not realistic"): the trial look carries them, nothing he approved moved, and the saved look is still the one he likes (2026-12-25, frame 1665: "I think this looks good")."""
import json, os, sys, types, pytest
HERE = os.path.dirname(os.path.abspath(__file__))
def src(n): return open(os.path.join(HERE, n), encoding='utf-8').read()

def test_a_job_that_names_no_look_gets_the_one_he_likes():
    import real_look
    old = json.loads(src('look-real-1222.json')); assert real_look.load() == (old['look'], old['fixes']) and 'terms' not in old['fixes']

def test_the_trial_look_has_the_terms_and_changes_nothing_else():
    import real_look
    new, old = (json.loads(src(f)) for f in ('look-terms-1225.json', 'look-real-1222.json')); look, fixes = new['look'], new['fixes']; real_look.refuse(real_look.merged(look), fixes)
    assert fixes.get('terms') == {'rough': 1, 'normal': 1, 'sss': 1, 'panels': 1}
    assert look == old['look'] and {k: v for k, v in fixes.items() if k != 'terms'} == old['fixes']   # colour, ceiling dots, haze and exposure as they were

def test_the_terms_run_before_the_fixes_that_wrap_the_materials():
    s = src('film_fixes.py'); assert s.index("terms(FIXES['terms'])") < s.index('if FIXES: rear(FIXES)')

class Sock:
    def __init__(s): s.links, s.default_value = [], None
class Socks(dict):
    def __missing__(s, k): s[k] = Sock(); return s[k]
class Node:
    def __init__(s, t): s.type, s.inputs, s.outputs = t, Socks(), Socks()
class Nodes(list):
    def new(s, t): s.append(Node(t)); return s[-1]
class Links:
    def new(s, a, b): b.links[:] = [types.SimpleNamespace(from_socket=a, to=b)]
    def remove(s, x): x.to.links.remove(x)
def mat(n): return types.SimpleNamespace(name=n, node_tree=types.SimpleNamespace(nodes=Nodes([Node('BSDF_PRINCIPLED'), Node('OUTPUT_MATERIAL')]), links=Links()))
NAMES = ['Car_Paint', 'Body_Color', 'Tire', 'Air_Duct_Rubber', 'Rubber', 'Plastic.001', 'Black', 'Carbon_Fiber_04', 'Chrome']
def run(T, names=NAMES, plants=True):
    """the step on a stand-in for Blender, which keeps every value and link it sets"""
    ms = {n: mat(n) for n in names}; ms.update(floor=mat('floor'), leaf=mat('leaf')); car = [types.SimpleNamespace(material_slots=[types.SimpleNamespace(material=ms[n]) for n in names])]
    g = dict(json=json, sys=sys, car=car, body=ms['Car_Paint'], leafm=ms['leaf'], LOOK={'floor_coat_rough': 0.08}, floor=types.SimpleNamespace(data=types.SimpleNamespace(materials=[ms['floor']])))
    if not plants: del g['leafm']
    exec(compile(src('film_terms.py'), 'terms', 'exec'), g); g['terms'](T); return ms
def I(m): return next(k for k in m.node_tree.nodes if k.type == 'BSDF_PRINCIPLED').inputs
def glows(m): return any(n.type == 'ShaderNodeBsdfTranslucent' for n in m.node_tree.nodes)
ALL = {'rough': 1, 'normal': 1, 'sss': 1}

def test_the_coat_is_no_longer_a_perfect_mirror_and_chrome_is_left_alone():
    m = run(ALL)
    for n in ('Car_Paint', 'Body_Color'): assert I(m[n])['Coat Roughness'].links and I(m[n])['Coat Normal'].links and 'Base Color' not in I(m[n]), n
    assert I(m['floor'])['Coat Roughness'].links and not I(m['Chrome'])

def test_rubber_is_not_metal_and_black_trim_is_not_pure_black():
    m = run(ALL)
    for n in ('Tire', 'Rubber', 'Plastic.001', 'Black'): assert I(m[n])['Metallic'].default_value == 0.0 and I(m[n])['Roughness'].links and I(m[n])['Normal'].links, n
    assert 0.01 < I(m['Black'])['Base Color'].default_value[0] < 0.03 and 'Base Color' not in I(m['Tire'])

def test_each_term_can_be_left_out():
    m = run({'sss': 1}); assert not I(m['Car_Paint']).get('Coat Roughness') and glows(m['leaf'])
    assert not glows(run({'rough': 1})['leaf'])

def test_a_part_missing_from_the_model_stops_the_run_by_name():
    with pytest.raises(SystemExit) as e: run({'rough': 1}, [n for n in NAMES if n != 'Tire'])
    assert 'Tire' in str(e.value)

def test_a_scene_without_plants_still_gets_the_other_terms():
    assert I(run(ALL, plants=False)['Car_Paint'])['Coat Roughness'].links

def test_the_model_in_use_has_every_named_part():   # the real car file, when it is on this machine: a renamed part would stop every render
    import struct
    p = os.environ.get('GARAGE_CAR', 'C:/Users/Lloyd Gibbs/Claude Projects/lotron-garage/render-records/garage-film/full-look-1220-kit/r34-plain.glb')
    if not os.path.exists(p): pytest.skip('no car file here')
    b = open(p, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; have = {m.get('name') for m in json.loads(b[20:20 + n])['materials']}
    assert set(NAMES) - {'Car_Paint', 'Chrome'} <= have, set(NAMES) - have

def test_only_the_painted_body_gets_its_shading_directions_redone():
    got = []; ms = {n: mat(n) for n in NAMES}; ms.update(floor=mat('floor'), leaf=mat('leaf')); car = [types.SimpleNamespace(name=n, material_slots=[types.SimpleNamespace(material=ms[n])]) for n in NAMES]
    g = dict(json=json, sys=sys, car=car, body=ms['Car_Paint'], leafm=ms['leaf'], LOOK={'floor_coat_rough': 0.08}, floor=types.SimpleNamespace(data=types.SimpleNamespace(materials=[ms['floor']])))
    exec(compile(src('film_terms.py'), 'terms', 'exec'), g); g['panels'] = lambda objs: got.extend(o.name for o in objs); g['terms']({'panels': 1})
    assert got == ['Car_Paint', 'Body_Color']   # wheels, glass and lamps keep the directions they came with

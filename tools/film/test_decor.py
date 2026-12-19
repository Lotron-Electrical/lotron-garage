"""The new sliding door is shut in the film, and the plants stand clear of it wherever it runs."""
import os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import decor_export as de, plant

# the door's leaves near the plants, shut, part way and open: least x, y up, z, then most, in the page's metres (fix/decor-overlap-door-1219 a923bff, layout/garage-decor-layout.json)
LEAVES = [[2.04, 0, -4.19, 2.55, 2.4, -4.11],
          [-2.04, 0, -4.19, -1.53, 2.4, -4.15],
          [-2.55, 0, -4.19, -2.04, 2.4, -4.15],
          [-3.64, 2.4, -4.2, 2.55, 2.46, 0.08],
          [-3.67, 2.47, -0.33, -3.55, 2.65, 0.03],
          [-3.66, 2.46, -0.27, -3.56, 2.47, -0.03],
          [-2.58, -0.0, -4.25, -2.52, 2.4, -4.21],
          [2.52, -0.0, -4.25, 2.58, 2.4, -4.21],
          [-2.31, 0, -4.19, -1.8, 2.4, -4.15],
          [-2.82, 0, -4.19, -2.31, 2.4, -4.15],
          [-3.33, 0, -4.19, -2.82, 2.4, -4.13],
          [-3.64, 0, -4.18, -3.3, 2.4, -3.75],
          [-2.07, 0, -4.19, -1.56, 2.4, -4.15],
          [-2.58, 0, -4.19, -2.07, 2.4, -4.15],
          [-3.09, 0, -4.19, -2.58, 2.4, -4.15],
          [-3.56, 0, -4.19, -3.07, 2.4, -3.98],
          [-3.63, 0, -4.01, -3.52, 2.4, -3.5],
          [-3.63, 0, -3.5, -3.59, 2.4, -3.0],
          [-3.63, 0, -2.99, -3.59, 2.4, -2.49],
          [-2.34, 0, -4.19, -1.83, 2.4, -4.15],
          [-2.85, 0, -4.19, -2.34, 2.4, -4.15],
          [-3.35, 0, -4.19, -2.85, 2.4, -4.13],
          [-3.64, 0, -4.17, -3.33, 2.4, -3.72],
          [-3.63, 0, -3.74, -3.59, 2.4, -3.24],
          [-3.63, 0, -3.23, -3.59, 2.4, -2.73],
          [-3.63, 0, -2.72, -3.59, 2.4, -2.22],
          [-3.63, 0, -2.21, -3.59, 2.4, -1.71],
          [-3.63, 0, -1.7, -3.59, 2.4, -1.2],
          [-3.12, 0, -4.19, -2.61, 2.4, -4.11],
          [-3.58, 0, -4.2, -3.1, 2.4, -3.95],
          [-3.63, 0, -3.98, -3.54, 2.4, -3.48],
          [-3.63, 0, -3.47, -3.59, 2.4, -2.97],
          [-3.63, 0, -2.96, -3.59, 2.4, -2.46],
          [-3.63, 0, -2.45, -3.59, 2.4, -1.95],
          [-3.63, 0, -1.94, -3.59, 2.4, -1.44],
          [-3.63, 0, -1.43, -3.59, 2.4, -0.93],
          [-3.63, 0, -0.92, -3.59, 2.4, -0.42],
          [-3.63, 0, -0.41, -3.59, 2.4, 0.09]]


JAMBS = [([-2.58, 0, -4.24], [-2.53, 2.4, -4.22]), ([2.53, 0, -4.24], [2.58, 2.4, -4.22])]
def leaves(x0, up=0): return [([x0 + k * .51, up, -4.19], [x0 + k * .51 + .51, up + 1.55, -4.15]) for k in range(10)]


def test_only_a_shut_door_is_taken():
    assert de.shut(JAMBS + leaves(-2.55))
    assert not de.shut(JAMBS)                                       # no leaves at all
    assert not de.shut(JAMBS + leaves(-2.55)[:7])                   # 1.5 m still open
    assert not de.shut(JAMBS + leaves(-2.55)[:4] + leaves(-2.55)[5:])      # one leaf missing
    assert not de.shut(JAMBS + leaves(-2.55, 1.2))                  # lifted


def missing(tmp_path, **env):
    import json
    src = open(os.path.join(os.path.dirname(de.__file__), 'pod_render.py'), encoding='utf-8').read(); ns = {'os': os, 'json': json}
    exec(src[src.index('WALK_FILES ='):src.index('class Spend')], ns); return ns['missing'](str(tmp_path), list(env.items()))


def test_a_bundle_short_of_a_file_is_refused_before_a_card_is_rented(tmp_path):
    got = missing(tmp_path, GARAGE_PATH='orbit-walk', GARAGE_DECOR='BUNDLE/decor2.glb')
    assert {'decor2.glb', 'decor2.json', 'plant_draw.py'} <= set(got) and 'decor.json' not in got
    assert {'decor2.json', 'plant.py', 'plant_draw.py'} <= set(missing(tmp_path, GARAGE_DECOR='BUNDLE/decor2.glb'))
    assert any('GARAGE_DECOR' in n for n in missing(tmp_path, GARAGE_PATH='orbit-walk'))
    assert 'eevee_draft.py' in missing(tmp_path, GARAGE_ENGINE='eevee') and 'options.py' in missing(tmp_path, GARAGE_LOOK='{"aquarium": "wE"}')


def test_film_room_has_the_sliding_door_and_no_faces():
    assert de.DEC['door'] == 'slide' and not de.DEC['people'] and all('people' not in new for _, new in de.ART_SWAP)


def test_plants_stand_clear_of_the_door():
    for p in plant.PLANTS:
        pl = plant.build(p); a = np.linspace(0, 2 * np.pi, 60); r = pl['pot'][0]; pot = np.column_stack([r * np.cos(a), r * np.sin(a), 0 * a + .2])
        v = np.vstack([l['v'] for l in pl['leaves']] + [pot]) + pl['at']; v = np.column_stack([v[:, 0], v[:, 2], -v[:, 1]])
        for b in LEAVES: assert np.linalg.norm(np.maximum(0, np.maximum(np.array(b[:3]) - v, v - np.array(b[3:]))), axis=1).min() > .05


def test_round_three_look_keeps_what_lloyd_asked_for():
    import json, re
    here = os.path.dirname(de.__file__); look = json.load(open(os.path.join(here, 'look-round3.json'))); src = open(os.path.join(here, 'blender_garage.py'), encoding='utf-8').read()
    keys = set(re.findall(r'(\w+)=', src[src.index('LOOK = dict('):src.index('LOOK.update(')]))
    assert set(look) <= keys                                                # a setting the film does not know would be ignored in silence
    assert look['speck_white'] > .9 and look['haze'] == .3                  # white speckle, haze at 0.30
    assert look['glass_ior'] > 2 and look['under']     # windows that mirror the lights, no bare pipes (the paint's coat was turned down on purpose, cb38a18 to 6e57980, to match the approved draft's flat deep purple)
    assert max(look['haze_tint']) == min(look['haze_tint']) and look['haze_low'] < .5      # neutral haze, thin over the floor
    assert not any(look.get(k) for k in ('rock_wall', 'bars', 'aquarium'))

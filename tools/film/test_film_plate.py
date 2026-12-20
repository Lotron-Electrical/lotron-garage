"""The garage films wear the Lotron number plate (and the reversing light beside it is off, as on the stills) (Lloyd 2026-12-20 13:13 "Black number plate with white text would be better.
Also it needs to look like a real number plate"; its place, 14:39 "Perfect"; the quieter white "A", 18:34): the plate of the Cycles stills
(film_fixes.py plate(), the numbers in plate-film.json), on by default in blender_garage.py, so no film can come out without it."""
import json, os, re

HERE = os.path.dirname(os.path.abspath(__file__))
src = lambda n: open(os.path.join(HERE, n), encoding='utf-8').read()
# the plate he approved on the stills, 20 Dec (look-film-1220.json fixes.plate on the stills branch): metres, white 0.5 = "A"
APPROVED = {'text': 'LOTRON', 'w': 0.286, 'h': 0.103, 'z': 0.49, 'char': 0.0584, 'bolts': 0.085, 'drop': 0.003, 'lit': 0, 'white': 0.5}


def fixes_here(env, script=os.path.join(HERE, 'blender_garage.py')):
    s = src('blender_garage.py'); a = s.index('def film_fixes_here('); ns = {'os': os, 'json': json}
    exec(s[a:s.index('\nFX_ = ', a)], ns); return ns['film_fixes_here'](env, script)


def test_a_film_with_nothing_set_wears_the_approved_plate():
    fx = fixes_here({})
    assert set(fx) == {'plate', 'no_rear_white'}                  # the plate, and the reversing light beside it off (16:42 "Just have it off"): nothing else
    assert fx['no_rear_white'] == 'off'                           # a switched-off lamp, as on the stills, not painted over
    p = dict(fx['plate']); font = p.pop('font')
    assert p == APPROVED and os.path.isfile(font) and font.endswith('BarlowCondensed-Medium.ttf')


def test_the_plate_is_the_stills_plate():
    fx = json.load(open(os.path.join(HERE, 'plate-film.json')))['fixes']
    assert fx['plate'] == APPROVED and fx['no_rear_white'] == 'off'
    look = os.path.join(HERE, 'look-film-1220.json')              # the stills' own look file, once its branch is in
    if os.path.exists(look): s_ = json.load(open(look))['fixes']; assert s_['plate'] == APPROVED and s_['no_rear_white'] == 'off'
    ff = src('film_fixes.py')
    assert 'def plate(P):' in ff and "paint_('plateblack', (0.006, 0.006, 0.007)" in ff   # black plate
    assert "P.get('white')" in ff and "P.get('lit', 0)" in ff     # white letters and rim, no glow of their own


def test_the_film_plate_is_the_pages_skyline_plate():
    """the garage page fits one plate to every car; on the Skyline it is scaled to 286 x 103 mm to sit between the bumper lights"""
    page = open(os.path.join(HERE, '..', '..', 'index.html'), encoding='utf-8').read()
    k = float(re.search(r"name:'Nissan Skyline GT-R R34',plate:\[[^\]]*?,([.\d]+)\]", page).group(1))
    w, h = (float(x) for x in re.search(r'PLATE_W=([.\d]+),PLATE_H=([.\d]+)', page).groups())
    assert abs(w * k - APPROVED['w']) < 0.0015 and abs(h * k - APPROVED['h']) < 0.0015
    assert 'plateM[1].color.setRGB(.5,.5,.5)' in page and APPROVED['white'] == 0.5


def test_a_film_asked_for_without_a_plate_gets_none():
    assert fixes_here({'GARAGE_FIXES': '{}'}) is None
    assert fixes_here({'GARAGE_HULL': '1'}) is None


def test_given_fixes_are_kept_and_get_the_plate_font():
    fx = fixes_here({'GARAGE_FIXES': json.dumps({'plate': dict(APPROVED), 'see_past': True})})
    assert fx['see_past'] is True and fx['plate']['font'].endswith('BarlowCondensed-Medium.ttf')


def test_a_runner_patched_copy_runs_the_fixes_itself_not_twice():
    """run_film.py / run_stills.py write a patched copy (bg_film.py) that runs film_fixes.py before its own frame loop"""
    assert fixes_here({}, os.path.join(HERE, 'bg_film.py')) is None


def test_the_plate_is_drawn_before_the_scene_is_saved_and_the_frames():
    s = src('blender_garage.py'); at = s.index('\nFX_ = film_fixes_here(')
    assert at < s.index("if os.environ.get('GARAGE_SAVE')") < s.index('bpy.ops.render.render(')
    assert s.index("'film_fixes.py'", at) < s.index('rear(FX_)', at) < s.index("if os.environ.get('GARAGE_SAVE')")   # film_fixes.py is read, then its steps run, before the scene is saved


def test_a_rented_card_gets_the_plate_files(tmp_path):
    s = src('pod_render.py'); ns = {'os': os, 'json': json}
    exec(s[s.index('WALK_FILES ='):s.index('class Spend')], ns)
    need = {'film_fixes.py', 'plate-film.json', 'BarlowCondensed-Medium.ttf'}
    assert need <= set(ns['missing'](str(tmp_path), []))
    assert not need & set(ns['missing'](str(tmp_path), [('GARAGE_FIXES', '{}')]))
    assert not need & set(ns['missing'](str(tmp_path), [('GARAGE_FIXES', ' { } ')]))
    assert need <= set(ns['missing'](str(tmp_path), [('GARAGE_FIXES', '{not json')]))   # unreadable: the card is asked for the files (the safe way)
    assert need <= set(ns['missing'](str(tmp_path), [('GARAGE_FIXES', '')])) and need <= set(ns['missing'](str(tmp_path), [('GARAGE_FIXES', '{"see_past": true}')]))
    for n in need: assert os.path.isfile(os.path.join(HERE, n))

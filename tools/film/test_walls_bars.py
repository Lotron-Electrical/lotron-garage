"""The bar is the NGV model, the boulders stay behind the wall line, the fish stay in their tank."""
import json, os, sys
import numpy as np
H = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, H)
import aquarium as aq, boulders, ngv_bar
Z = np.load(os.path.join(H, 'ngv_bar.npz')); T = json.loads(str(Z['table']))

def test_bar_is_the_ngv_model():
    both = np.vstack([Z[k + '_p'] for k in ngv_bar.PARTS]); size = both.max(0) - both.min(0)
    assert abs(size[0] - 20) < .01 and abs(size[1] - 49) < .01 and abs(Z['profile_p'][:, 2].max() - 1499.7) < .05 and len(Z['leds']) == 90
    assert Z['end_cap_bot_p'][:, 2].min() < -1.9 and Z['end_cap_top_p'][:, 2].max() > 1501.6      # closed at both ends
    for k in ngv_bar.PARTS: assert Z[k + '_i'].max() < len(Z[k + '_p'])

def test_bar_light_is_on_the_cover_not_the_aluminium():
    l = ngv_bar.light([(z, (1, 1, 1)) for z in Z['leds']], np.arange(700., 734.), T)[..., 0]; xy = np.array(T['s_xy_mm']); face, side, foot = l[:, np.abs(xy[:, 0]) < 4].mean(), l[:, (xy[:, 1] > 40) & (xy[:, 1] < 45)].mean(), l[:, xy[:, 1] < 35].mean()
    assert .3 < side / face < .6 and foot / face < .02
    c = l[:, T['s_face_centre']]; assert (c.max() - c.min()) / (c.max() + c.min()) < .01      # smoky cover blends the pixels, as traced for the job

def test_one_pixel_lights_only_its_own_stretch():
    l = ngv_bar.light([(700., (1, 0, 0))], np.arange(500., 900.), T)[:, T['s_face_centre']]; assert abs(int(l[:, 0].argmax()) - 200) <= 2 and l[:, 1:].max() == 0 and l[0, 0] == 0

def test_boulders_stay_at_the_wall_line():
    u, z, d, tone = boulders.height(4.0, 3.0, step=.03); assert d.max() <= .031 and d.min() >= -.551 and np.percentile(d, 95) - np.percentile(d, 5) > .18 and 0 <= tone.min() and tone.max() <= 1

def test_fish_stay_in_the_tank_and_face_forward():
    s = aq.School(7.5)
    for t in np.arange(0, 60, 1.7):
        p = s.at(t); assert abs(p[:, 0]).max() < 3.75 and p[:, 1].max() < aq.TOP and p[:, 1].min() > aq.FLOOR + .3 and p[:, 2].max() < 0 and p[:, 2].min() > -aq.DEPTH
    n = 0
    for f in s.f: k = len(f['P']); p = s.at(3.0)[n:n + k]; go = s.where(f, 3.1) - s.where(f, 3.0); assert (p[0] - p[21 * 16]) @ go > 0; n += k      # nose leads the tail
    assert len(s.colours) == len(p := s.at(0)) and max(max(q) for q in s.faces) < len(p)

def test_fish_move_every_frame():
    s = aq.School(7.5); step = np.linalg.norm(s.at(2 + 1 / 30) - s.at(2), axis=1); assert step.min() > 0 and step.max() < .06

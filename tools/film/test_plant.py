"""Lloyd's plant: leaves joined to their stems, out of the lens's way, then settled back"""
import os
import sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import plant

PL = [plant.build(p) for p in plant.PLANTS]
FAR = [np.array([0, 0, 1.5])]


def through(i, n=45):      # a lens pushed straight through the leaves, beside the woody stems and above the pot
    H = plant.PLANTS[i][4]; return [PL[i]['at'] + np.array([0.16, y, 0.68 * H]) for y in np.linspace(-.9, .9, n)]


def test_every_leaf_starts_inside_its_stem():
    for pl in PL:
        for lf in pl['leaves']:
            pts, rad = pl['stems'][lf['stem']]; a, b = pts[:-1], pts[1:]; t = np.clip(np.einsum('ij,ij->i', lf['root'] - a, b - a) / np.einsum('ij,ij->i', b - a, b - a), 0, 1)
            assert np.linalg.norm(a + (b - a) * t[:, None] - lf['root'], axis=1).min() < 1e-6
            assert np.linalg.norm(lf['v'][:plant.NU] - lf['root'], axis=1).max() < rad.min()


def test_leaf_is_one_sheet_stalk_to_tip():      # no gap anywhere along a leaf, still or bent
    for i, pl in enumerate(PL):
        for cams in (FAR, through(i)[:24]):
            for lf, v in zip(pl['leaves'], plant.leaves_at(pl, cams)):
                rib = v.reshape(-1, plant.NU, 3)[:, plant.NU // 2]; assert np.linalg.norm(np.diff(rib, axis=0), axis=1).max() < 0.7 * lf['len']


def test_joint_never_moves():
    for i, pl in enumerate(PL):
        for k in range(5, 45, 5):
            for lf, v in zip(pl['leaves'], plant.leaves_at(pl, through(i)[:k])): assert np.abs(v[:plant.NU] - pl['at'] - lf['v'][:plant.NU]).max() < 1e-9


def test_nothing_inside_the_lens():
    for i, pl in enumerate(PL):
        cams = through(i); still = np.vstack([l['v'] for l in pl['leaves']]) + pl['at']
        assert min(np.linalg.norm(still - c, axis=1).min() for c in cams) < 0.06      # without the brush this path does go through leaves
        for k in range(1, 46):
            assert min(np.linalg.norm(v[lf['s'] > 0.02] - cams[k - 1], axis=1).min() for lf, v in zip(pl['leaves'], plant.leaves_at(pl, cams[:k]))) > plant.LENS - 1e-6


def test_leaves_settle_back():
    for i, pl in enumerate(PL):
        gone = through(i) + FAR * int(plant.SETTLE * plant.FPS); rest = np.vstack(plant.leaves_at(pl, FAR))
        assert np.abs(np.vstack(plant.leaves_at(pl, through(i)[:24])) - rest).max() > 0.05      # it did move
        assert np.abs(np.vstack(plant.leaves_at(pl, gone)) - rest).max() < 0.004


def test_stays_in_its_corner():
    for p, pl in zip(plant.PLANTS, PL):
        v = np.vstack([l['v'] for l in pl['leaves']])
        assert np.abs(v[:, 0]).max() <= p[2] and np.abs(v[:, 1]).max() <= p[3] and v[:, 2].max() <= p[4] and v[:, 2].min() > 0


def test_any_card_draws_the_same_leaves():      # a frame range started cold matches one with a long history
    import cam_walk
    n = int(plant.SETTLE * plant.FPS)
    for mode in ('orbit-walk', 'wander-walk'):
        P = cam_walk.film(mode)['pos']
        for pl in PL:
            for f in range(450, 1800, 150):
                assert np.abs(np.vstack(plant.leaves_at(pl, P[f - n:f + 1])) - np.vstack(plant.leaves_at(pl, P[f - 400:f + 1]))).max() < 0.006


def test_leaves_do_not_grow_through_each_other():
    for p, pl in zip(plant.PLANTS, PL):
        L = pl['leaves']
        for i, lf in enumerate(L): assert plant.gap(lf['v'], lf['s'], [q['v'] for q in L[:i]], [pts for k, (pts, _) in enumerate(pl['stems']) if k != lf['stem']], p[4]) > 0.006 * p[4]

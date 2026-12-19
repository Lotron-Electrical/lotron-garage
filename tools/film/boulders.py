"""A wall of big fused boulders as a relief map: height(wide, high) -> (u, z, depth, tone). Depth 0 is the old wall face, negative is further back.
Matched by eye to Lloyd's five pictures of 2026-12-19 22:05 (wavestonesculpture.ca, articture, pinterest, stonedeco, dreamstime): angular masses 0.6 to 1.6 m across, flat broken faces, black crevices between them, fine cracks, grey going to warm brown.
Each boulder is a cut solid (the lowest of its cut planes); the wall is the furthest-out boulder at every point, so neighbours bite into each other with a real crevice.
Resource cost: about 1 s and 300,000 points.  Failure modes: none of its own."""
import numpy as np
def fbm(u, z, rnd, octaves=5, f=1.0, rough=0.5):
    """smooth noise, about -1..1"""
    out = np.zeros_like(u); amp = 1.0; tot = 0
    for _ in range(octaves):
        g = rnd.uniform(-1, 1, (64, 64)); x, y = u * f + rnd.uniform(0, 64), z * f + rnd.uniform(0, 64); i, j = np.floor(x).astype(int), np.floor(y).astype(int); a, b = x - i, y - j; a, b = a * a * (3 - 2 * a), b * b * (3 - 2 * b)
        G = lambda p, q: g[p % 64, q % 64]; out += amp * ((G(i, j) * (1 - a) + G(i + 1, j) * a) * (1 - b) + (G(i, j + 1) * (1 - a) + G(i + 1, j + 1) * a) * b); tot += amp; amp *= rough; f *= 2.07
    return out / tot * 1.6
def cells(u, z, pts):
    """nearest and second nearest point, for cracks"""
    d1 = np.full(u.shape, 9e9); d2 = d1.copy(); who = np.zeros(u.shape, int)
    for k, (a, b) in enumerate(pts): d = np.hypot(u - a, z - b); n = d < d1; d2 = np.where(n, d1, np.minimum(d2, d)); who = np.where(n, k, who); d1 = np.where(n, d, d1)
    return d1, d2, who
def height(wide, high, seed=11, step=0.011, deep=0.55):
    rnd = np.random.default_rng(seed); u, z = np.meshgrid(np.arange(-wide / 2, wide / 2 + step, step), np.arange(0, high + step, step))
    uu = u + 0.10 * fbm(u, z, rnd, 4, 1.6); zz = z + 0.10 * fbm(u, z, rnd, 4, 1.6)
    H = np.full(u.shape, -deep); T = np.zeros(u.shape); sites = []
    while len(sites) < 400 and len(sites) < wide * high * 0.95:      # spread out, no two on top of each other
        c = max(((rnd.uniform(-wide / 2 - .2, wide / 2 + .2), rnd.uniform(-0.1, high + 0.1)) for _ in range(12)), key=lambda p: min([np.hypot(p[0] - q[0], (p[1] - q[1]) * 1.2) for q in sites] or [9])); sites.append(c)
    for cu, cz in sites:
        size = rnd.uniform(0.55, 1.15); lean = rnd.normal(0.5, 0.35); tall = rnd.uniform(0.75, 1.5); du, dz = uu - cu, zz - cz; a, b = du * np.cos(lean) + dz * np.sin(lean), (-du * np.sin(lean) + dz * np.cos(lean)) / tall
        h = rnd.uniform(-0.30, 0.02) + a * rnd.uniform(-.28, .28) + b * rnd.uniform(-.28, .28)      # the broad front face
        for k in range(rnd.integers(6, 9)):      # cut faces round it: steep near the edge, some shallow ones across the front
            t = rnd.uniform(0, 2 * np.pi); steep = rnd.choice([0.45, 1.0, 2.6], p=[.3, .35, .35]); off = size * (0.22 if steep < .5 else 0.42 if steep < 1 else 0.60) * rnd.uniform(.8, 1.25); h = np.minimum(h, -0.03 - steep * (a * np.cos(t) + b * np.sin(t) - off))
        h = np.minimum(h, 0.0 - 1.5 * (np.hypot(a, b) - size * 0.8)); n = h > H; T = np.where(n, rnd.random(), T); H = np.maximum(H, h)
    # broken facets on every face, then cracks, then grain
    w1, w2 = u + 0.05 * fbm(u, z, rnd, 4, 4), z + 0.05 * fbm(u, z, rnd, 4, 4); F = np.full(u.shape, -9.0)
    for _ in range(int(wide * high * 6)):
        a, b = w1 - rnd.uniform(-wide / 2, wide / 2), w2 - rnd.uniform(0, high); F = np.maximum(F, rnd.uniform(-.02, .02) + a * rnd.uniform(-.25, .25) + b * rnd.uniform(-.25, .25) - 0.42 * np.maximum(np.hypot(a, b) - 0.07, 0))
    H = H + F
    q = [(rnd.uniform(-wide / 2, wide / 2), rnd.uniform(0, high)) for _ in range(int(wide * high * 0.5))]; e1, e2, _ = cells(u + 0.16 * fbm(u, z, rnd, 5, 2.2), z + 0.16 * fbm(u, z, rnd, 5, 2.2), q); keep = np.clip(fbm(u, z, rnd, 2, .9) * 2, 0, 1); H = H - 0.05 * np.clip(1 - (e2 - e1) / 0.016, 0, 1) * keep
    H = H + 0.030 * fbm(u, z, rnd, 4, 3.5) + 0.008 * np.abs(fbm(u, z, rnd, 4, 22)) - 0.05; H = np.where(H > -0.05, -0.05 + 0.08 * np.tanh((H + 0.05) / 0.08), H); return u, z, np.clip(H, -deep, 0.03), np.clip(0.55 * T + 0.45 * (0.5 + 0.5 * fbm(u, z, rnd, 4, 1.1)), 0, 1)

"""Everything that lives in the wall aquarium, as numpy meshes in tank space: u across the wall, z up, d into the room (the glass is d = 0, the back is d = -DEPTH).
Look taken from photos of real built-in reef tanks (houzz, trendir, squarespace portfolio pages, 2026-12-19): pale sand, rock mounds with an arch, branching, plate and brain corals, blue tangs, yellow tangs, clownfish, butterflyfish and a school of anthias.
reef(wide) -> [(name, points, faces, colours)], School(wide).at(t) -> points of every fish at t seconds; faces and colours never change.
Resource cost: about 2 s to build and 130,000 faces; 5 ms a frame.  Failure modes: none of its own."""
import numpy as np
FLOOR, TOP, DEPTH = 0.34, 2.72, 0.90      # sand bed foot, waterline, front to back
def _tube(pts, rad, seg=7):
    """a round tube along pts, closed to a blunt tip"""
    pts = np.asarray(pts, float); t = np.gradient(pts, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9; a = np.cross(t, [0.3, 0.2, 0.93]); a /= np.linalg.norm(a, axis=1, keepdims=True) + 1e-9; b = np.cross(t, a); an = np.arange(seg) * 2 * np.pi / seg
    P = (pts[:, None] + np.asarray(rad)[:, None, None] * (np.cos(an)[None, :, None] * a[:, None] + np.sin(an)[None, :, None] * b[:, None])).reshape(-1, 3); n = len(pts)
    F = [(i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k) for i in range(n - 1) for k in range(seg)] + [tuple((n - 1) * seg + k for k in range(seg))]; return P, F
def _join(parts):
    P, F, C, n = [], [], [], 0
    for p, f, c in parts: P.append(p); F += [tuple(i + n for i in q) for q in f]; C.append(np.broadcast_to(c, (len(p), 3)) if np.ndim(c) == 1 else c); n += len(p)
    return np.vstack(P), F, np.vstack(C)
def _blob(c, r, rnd, rough=0.28, nu=26, nv=16):
    """a lumpy ball"""
    u, v = np.meshgrid(np.arange(nu) * 2 * np.pi / nu, np.linspace(0.04, np.pi - 0.04, nv)); D = np.stack([np.cos(u) * np.sin(v), np.sin(u) * np.sin(v), np.cos(v)], -1).reshape(-1, 3); h = np.zeros(len(D))
    for k in range(40): w = rnd.normal(0, 1, 3) * rnd.choice([1.6, 3.5, 7.0, 13.0]); h += np.abs(np.sin(D @ w + rnd.uniform(0, 7))) / (1 + np.linalg.norm(w) ** .8) * 0.9 - .10
    P = np.asarray(c) + D * np.asarray(r) * (1 + rough * h)[:, None]; F = [(j * nu + i, j * nu + (i + 1) % nu, (j + 1) * nu + (i + 1) % nu, (j + 1) * nu + i) for j in range(nv - 1) for i in range(nu)]; return P, F, h
def _branching(at, high, rnd, col, flat=False, lean=(0, 0, 0)):
    """staghorn, or a sea fan when flat"""
    parts = []; tip = np.clip(np.asarray(col) * 1.5 + 0.18, 0, 1)
    def grow(p, dr, ln, r, lev):
        n = 5; w = rnd.normal(0, 0.10, 3); ds = [dr + w * k / n for k in range(n)]; pts = p + np.vstack([[0, 0, 0], np.cumsum([d / np.linalg.norm(d) * ln / n for d in ds], 0)]); rad = np.linspace(r, r * 0.74, n + 1); rad[-1] *= 0.75 if lev == 0 else 1
        P, F = _tube(pts, rad, 6); parts.append((P, F, np.asarray(col) + (tip - col) * (0.9 if lev == 0 else 0.25) * np.repeat(np.linspace(0, 1, n + 1), 6)[:, None]))
        if lev:
            for _ in range(3 if flat or rnd.random() < .6 else 2):
                q = ds[-1] / np.linalg.norm(ds[-1]) + rnd.normal(0, 0.55, 3) * ([1, 1, 0.12] if flat else [1, .8, 1]) + [0, 0.35, 0]; grow(pts[rnd.integers(3, 6)], q / np.linalg.norm(q), ln * rnd.uniform(.62, .85), r * 0.7, lev - 1)
    for _ in range(1 if flat else 5): d0 = np.array([rnd.normal(0, .5), 1.0, rnd.normal(0, .35) * (0.2 if flat else 1)]) + lean; grow(np.asarray(at, float), d0 / np.linalg.norm(d0), high * 0.36, high * (0.022 if flat else 0.040), 4 if flat else 2)
    return _join(parts)
def _plate(at, r, rnd, col):
    th = np.arange(36) * 2 * np.pi / 36; rim = 1 + 0.10 * np.sin(3 * th + rnd.uniform(0, 6)) + 0.05 * np.sin(8 * th); rows = [(0.10, -0.40), (0.14, -0.18), (0.55, -0.05), (1.0, 0.05), (1.0, 0.09), (0.55, 0.02), (0.02, -0.03)]
    P = np.vstack([np.stack([at[0] + r * a * rim * np.cos(th), at[1] + r * h + 0.02 * r * np.sin(9 * th) * a, at[2] + 0.8 * r * a * rim * np.sin(th)], -1) for a, h in rows]); C = np.vstack([np.tile(np.clip(np.asarray(col) * (1.5 if a == 1 else .9), 0, 1), (36, 1)) for a, h in rows])
    return P, [(j * 36 + i, j * 36 + (i + 1) % 36, (j + 1) * 36 + (i + 1) % 36, (j + 1) * 36 + i) for j in range(6) for i in range(36)], C
CORAL = dict(purple=(.36, .10, .62), pink=(.85, .20, .42), teal=(.05, .55, .50), orange=(.92, .33, .06), lime=(.36, .66, .10), blue=(.10, .24, .82), cream=(.78, .66, .46), red=(.72, .06, .07))
def reef(wide, seed=4):
    """sand, rock and coral; points are (u, z, d)"""
    rnd = np.random.default_rng(seed); out = []; nu, nd = int(wide / 0.035), 26; U, D = np.meshgrid(np.linspace(-wide / 2, wide / 2, nu), np.linspace(0, -DEPTH, nd))
    sand = lambda u, d: FLOOR + 0.10 + 0.10 * (-d / DEPTH) + 0.022 * np.sin(u * 2.3 + 1) + 0.008 * np.sin(u * 17 + d * 9) * np.cos(d * 13)
    P = np.stack([U, sand(U, D), D], -1).reshape(-1, 3); out.append(('sand', P, [(j * nu + i, j * nu + i + 1, (j + 1) * nu + i + 1, (j + 1) * nu + i) for j in range(nd - 1) for i in range(nu - 1)], np.clip(np.array([.15, .132, .105]) + rnd.normal(0, .02, (len(P), 1)), 0, 1)))
    rocks, corals, spots = [], [], []
    mounds = [(-0.40 * wide, 0.95, 1.05), (-0.12 * wide, 0.75, 0.62), (0.17 * wide, 1.15, 1.35), (0.43 * wide, 0.80, 0.85)]      # middle, half width, height: uneven, with open sand and swim room between
    for mu, hw, hh in mounds:
        for _ in range(int(34 * hw * hh + 16)):
            a = rnd.normal(0, 0.42) * hw; top = hh * max(0.12, 1 - (a / hw) ** 2) ; z = FLOOR + 0.10 + rnd.uniform(0.02, 0.92) * top; d = -rnd.uniform(0.34, 0.72); r = rnd.uniform(0.10, 0.22); p, f, h = _blob((mu + a, z, d), (r * rnd.uniform(1.0, 1.7), r * rnd.uniform(.6, .95), r), rnd, 0.5, 44, 30)
            rocks.append((p, f, np.clip(np.array([.085, .060, .060]) * (0.6 + 1.1 * h[:, None]) + np.array([.10, .012, .085]) * np.clip(h[:, None] - .25, 0, 1), 0.02, 1))); spots.append((mu + a, z + r * 0.72, d + r * 0.35, r))
    spots = spots + [(u + rnd.normal(0, .10), z - rnd.uniform(.0, .10), d + rnd.uniform(.02, .10), r) for u, z, d, r in spots] + [(rnd.uniform(-.48, .48) * wide, FLOOR + .17, -rnd.uniform(.15, .6), .1) for _ in range(16)]
    for k, (u, z, d, r) in enumerate(spots):      # corals stand on the rocks, mostly on the upper front ones
        col = np.array(list(CORAL.values())[rnd.integers(len(CORAL))]) * rnd.uniform(.8, 1.1); w = rnd.random(); at = (u, z - 0.03, min(d, -0.16))
        if w < .46: corals.append(_branching(at, rnd.uniform(.16, .34), rnd, col))
        elif w < .60: corals.append(_branching((at[0], at[1], at[2] - 0.05), rnd.uniform(.30, .46), rnd, col, flat=True))
        elif w < .76: corals.append(_plate((at[0], at[1] + 0.07, at[2]), rnd.uniform(.09, .17), rnd, col))
        else: p, f, h = _blob((at[0], at[1] + .02, at[2]), np.array([1, .75, 1]) * rnd.uniform(.06, .11), rnd, .22); corals.append((p, f, np.clip(col * (0.75 + 0.9 * h[:, None]), 0.01, 1)))
    out.append(('reef_rock', *_join(rocks))); out.append(('coral', *_join(corals))); return out
KINDS = dict(      # length m, body height and thickness as shares of length
    bluetang=(.21, .46, .13), yellowtang=(.17, .58, .12), clown=(.10, .42, .17), butterfly=(.15, .66, .11), anthias=(.085, .33, .13))
def _paint(kind, s, h, part):
    """colour at s (0 nose, 1 tail root) and h (-1 belly, 1 back)"""
    if kind == 'yellowtang': return (.98, .80, .03)
    if kind == 'bluetang': return (.98, .80, .05) if part == 'tail' else (.01, .01, .03) if part in ('dorsal', 'anal') or (.25 < s < .95 and .30 < h < .75) or (.55 < s < .9 and -.1 < h < .35) else (.02, .13, .88)
    if kind == 'clown': return (1, .97, .92) if part == 'body' and any(a < s < b for a, b in ((.22, .33), (.52, .64), (.88, .96))) else (.02, .01, .01) if part == 'body' and any(a < s < b for a, b in ((.19, .22), (.33, .36), (.49, .52), (.64, .67))) else (.98, .30, .02)
    if kind == 'butterfly': return (.02, .02, .02) if part == 'body' and .13 < s < .20 else (.98, .78, .06) if part != 'body' or h > .1 - s * .5 and s > .45 else (.95, .94, .86)
    return (.98, .34, .42) if h < .2 else (.98, .46, .14)
def fish(kind):
    """one fish, 1 long: x forward (nose at 0, tail at -1.2), y sideways, z up"""
    L, H, W = KINDS[kind]; ns, nr = 22, 16; s = np.linspace(0, 1, ns); lift = np.sin(np.pi * np.clip(s, 0, 1) ** 0.72) ** 0.75; hh = H / 2 * np.maximum(lift, 0.02) + 0.045 * np.clip((s - .80) / .2, 0, 1) * (1 - 0); ww = W / 2 * np.maximum(np.sin(np.pi * s ** 0.62) ** 0.8, 0.02) + .006; P, C, F = [], [], []
    for i in range(ns):
        for k in range(nr): a = 2 * np.pi * k / nr; P.append((-s[i], ww[i] * np.cos(a), hh[i] * np.sin(a))); C.append(_paint(kind, s[i], np.sin(a), 'body'))
    F += [(i * nr + k, i * nr + (k + 1) % nr, (i + 1) * nr + (k + 1) % nr, (i + 1) * nr + k) for i in range(ns - 1) for k in range(nr)] + [tuple(range(nr)), tuple((ns - 1) * nr + k for k in range(nr))]
    def sheet(a, b, part, n=12):
        q = len(P)
        for j in range(n + 1): t = j / n; P.append(a(t)); P.append(b(t)); C.extend([_paint(kind, .5, 0, part)] * 2)
        F.extend((q + 2 * j, q + 2 * j + 2, q + 2 * j + 3, q + 2 * j + 1) for j in range(n))
    edge = lambda t, sg: np.interp(t, s, hh) * sg; fork = .16 if kind in ('anthias', 'bluetang', 'yellowtang') else .05; tall = 0.20 if kind != 'anthias' else .17
    sheet(lambda t: (-.98, 0, (t - .5) * .09), lambda t: (-1.20 + fork * .6 * (1 - abs(2 * t - 1)) ** 1.2, 0, (2 * t - 1) * tall), 'tail')
    sheet(lambda t: (-(.24 + .68 * t), 0, edge(.24 + .68 * t, .93)), lambda t: (-(.27 + .72 * t), 0, edge(.24 + .68 * t, 1) + .13 * H * np.sin(np.pi * min(1, t * .88 + .12)) ** .6), 'dorsal')
    sheet(lambda t: (-(.50 + .42 * t), 0, edge(.50 + .42 * t, -.93)), lambda t: (-(.54 + .46 * t), 0, edge(.50 + .42 * t, -1) - .12 * H * np.sin(np.pi * min(1, t * .85 + .15)) ** .6), 'anal')
    for sd in (1, -1): sheet(lambda t: (-.30, sd * (W / 2 * .95), -.02 - .05 * t), lambda t: (-.47, sd * (W / 2 + .07), -.10 * t + .03), 'fin', 5)
    for sd in (1, -1):      # eye: a white ring with a black pupil
        for r, c, o in ((.030, (.9, .88, .8), .0), (.019, (.003, .003, .003), .004)):
            q = len(P); e = .115; y = np.interp(e, s, ww) * .93 + o
            for k in range(12): P.append((-e + r * np.cos(k * np.pi / 6), sd * y, .035 + r * np.sin(k * np.pi / 6))); C.append(c)
            F.append(tuple(q + k for k in range(12)))
    return np.array(P) * L, F, np.array(C, float)
class School:
    """every fish in the tank as one mesh; each swims its own closed loop, the anthias as a shoal"""
    def __init__(self, wide, seed=9):
        rnd = np.random.default_rng(seed); self.f = []; parts = []
        for kind, n in (('bluetang', 5), ('yellowtang', 6), ('clown', 5), ('butterfly', 4), ('anthias', 34)):
            P, F, C = fish(kind); L = KINDS[kind][0]; shoal = rnd.uniform(0, 6.28)
            for i in range(n):
                size = rnd.uniform(.85, 1.15); reach = wide * (rnd.uniform(.16, .30) if kind not in ('clown', 'anthias') else .05 if kind == 'clown' else .30); cu = rnd.uniform(-.30, .30) * wide if kind != 'clown' else .17 * wide + rnd.normal(0, .2)
                if kind == 'anthias': cu = rnd.normal(0, .42); reach = wide * .27
                cu = float(np.clip(cu, -(wide / 2 - .25 - reach), wide / 2 - .25 - reach))      # turns before the end panes
                zc = dict(clown=1.95, anthias=2.02).get(kind, 1.70) + rnd.normal(0, .13 if kind != 'clown' else .06); self.f.append(dict(P=P * size, L=L * size, cu=cu, reach=reach, zc=min(zc, 2.35), dz=rnd.uniform(.06, .20) if kind != 'anthias' else .16, dc=-rnd.uniform(.20, .52), dd=rnd.uniform(.05, .12), speed=rnd.uniform(.12, .24) if kind != 'anthias' else .22, ph=rnd.uniform(0, 6.28) if kind != 'anthias' else shoal + rnd.normal(0, .07), q=rnd.uniform(0, 6.28) if kind != 'anthias' else shoal, beat=rnd.uniform(1.6, 2.2) * (.17 / L) ** .4, b0=rnd.uniform(0, 6.28))); parts.append((P, F, C))
        self.faces, self.colours = (lambda j: (j[1], j[2]))(_join(parts))
    def where(self, f, t):
        w = f['speed'] / f['reach']; a = w * t + f['ph']; return np.array([f['cu'] + f['reach'] * np.sin(a), f['zc'] + f['dz'] * np.sin(2 * a + f['q']), f['dc'] + f['dd'] * np.cos(a)])
    def at(self, t):
        out = []
        for f in self.f:
            p, n = self.where(f, t), self.where(f, t + .05) - self.where(f, t - .05); fw = n / np.linalg.norm(n); fw[1] *= .5; fw /= np.linalg.norm(fw); sd = np.cross(fw, [0, 1, 0]); sd /= np.linalg.norm(sd); up = np.cross(sd, fw); P = f['P']; s = -P[:, 0] / f['L']
            y = P[:, 1] + f['L'] * (.012 + .085 * np.clip(s, 0, 1.3) ** 2) * np.sin(2 * np.pi * (s * .9 - f['beat'] * t) + f['b0']); out.append(p + P[:, :1] * fw + y[:, None] * sd + P[:, 2:] * up)
        return np.vstack(out)

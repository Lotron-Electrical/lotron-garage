"""Bakes the page's feature walls from the garage film's own models, so film and page show the same stone and the same reef.
   python tools/walls/bake.py <folder with the film's boulders.py and aquarium.py> walls
Writes walls/{stack,boulder}-{col,nrm}.webp and -hgt.png, walls/reef.bin + reef.json. The film modules are read, never changed.
Lloyd 2026-12-19: 21:15 "a cool feature wall could be a rock wall"; 22:04 "that's like a natural brick rock wall. I also want a more rocky one, like boulders"; 22:07 "a tropical fish aquarium".
Resource cost: about 2 GB and 90 seconds, three parts at once, run by hand only.  Failure modes: a missing film module stops it before anything is written."""
import json, os, sys, types
import numpy as np
from PIL import Image
FILM, OUT = sys.argv[1], sys.argv[2]; sys.path.insert(0, FILM)
import boulders
WIDE, HIGH, STEP = 10.24, 4.16, 0.005      # metres covered by one picture, metres a pixel
srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.clip(c, 1e-9, None) ** (1 / 2.4) - .055)
def ramp(t, stops):
    p = [s[0] for s in stops]; return np.stack([np.interp(t, p, [s[1][k] for s in stops]) for k in range(3)], -1)
def blur(a, r):
    for ax in (0, 1):
        for _ in range(2):
            p = np.pad(a, [(r + 1, r) if k == ax else (0, 0) for k in (0, 1)], mode='edge'); c = np.cumsum(p, ax); n = 2 * r + 1
            a = (np.take(c, range(n, c.shape[ax]), ax) - np.take(c, range(0, c.shape[ax] - n), ax)) / n
    return a
def stack(rnd):
    """the film's stacked stone (options.py rock_wall) as a relief: rows of flat stones, each a little further out or back, dark joints"""
    nx, nz = round(WIDE / STEP), round(HIGH / STEP); H = np.full((nz, nx), -0.10); T = np.zeros((nz, nx)); u, z = np.meshgrid((np.arange(nx) + .5) * STEP, (np.arange(nz) + .5) * STEP)
    wob = boulders.fbm(u, z, rnd, 3, 2.2) * .010; fine = boulders.fbm(u, z, rnd, 5, 9) * .016 + boulders.fbm(u, z, rnd, 4, 34) * .005; zb = -.04
    while zb < HIGH:
        h = rnd.uniform(.055, .15); ub = -rnd.uniform(.06, .3)
        while ub < WIDE:
            w = rnd.uniform(.14, .52); i0, i1, j0, j1 = max(0, int(ub / STEP) - 3), int((ub + w) / STEP) + 4, max(0, int(zb / STEP) - 4), int((zb + h) / STEP) + 5; s = np.s_[j0:j1, i0:i1]
            if i1 > i0 and j1 > j0 and T[s].size:
                a, b = u[s] - ub + wob[s], z[s] - zb + wob[s]; e = np.minimum(np.minimum(a, w - a), np.minimum(b, h - b)) - .005; tilt = rnd.uniform(-.06, .06) * (a - w / 2) + rnd.uniform(-.14, .14) * (b - h / 2)
                q = np.minimum(.008, rnd.uniform(-.055, 0) + tilt + fine[s]) - .022 * np.exp(-np.clip(e, 0, None) / .006); q = np.where(e > 0, q, -.10); n = q > H[s]; H[s] = np.where(n, q, H[s]); T[s] = np.where(n, rnd.random(), T[s])
            ub += w
        zb += h
    return H, T
def bake(name, H, tone, stops, grain):
    """height (metres, up = row 0 at the floor), tone 0..1 -> colour, normal, shade (light from a lamp row overhead, with its own shadows), coarse height"""
    rnd = np.random.default_rng(3); nz, nx = H.shape; u, z = np.meshgrid(np.arange(nx) * STEP, np.arange(nz) * STEP)
    g = boulders.fbm(u, z, rnd, 4, 45, .7); col = ramp(tone, stops) * np.interp(g, [-.5, .5], [.76, 1.24])[..., None]; H = H + g * grain
    open_ = np.clip(1 + (H - blur(H, 10)) / .05, .25, 1) * np.clip(1 + (H - blur(H, 45)) / .30, .35, 1)      # crevices see less of the room
    col = col * open_[..., None]
    gz, gx = np.gradient(H, STEP); n = np.stack([-gx, -gz, np.ones_like(H)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    L = np.array([.16, .86, .48]); L /= np.linalg.norm(L); lit = np.clip(n @ L, 0, 1); sh = np.ones_like(H)
    for k in (2, 4, 7, 11, 16, 23, 32, 44, 60, 80, 105):      # up the wall toward the lamps: anything standing above the ray shades it
        d = k * STEP; du = round(k * L[0] / L[1]); up = np.roll(np.pad(H, ((0, k), (0, 0)), constant_values=-9)[k:], -du, 1); over = up - (H + d * L[2] / L[1]); sh = np.minimum(sh, 1 - np.clip(over / (.006 + .05 * d), 0, 1))
    flip = lambda a: a[::-1]; im = lambda a: Image.fromarray(np.clip(a * 255 + .5, 0, 255).astype(np.uint8)); size = (2048, 832)
    col = col * (.16 + 2.1 * lit * (.10 + .90 * sh) * open_)[..., None]      # the garage lights every wall from its ceiling, so the light's fall over the stone is part of the picture; its colour and strength stay live
    im(flip(srgb(np.clip(col, 0, 1)))).resize(size, Image.LANCZOS).save(f'{OUT}/{name}-col.webp', quality=70, method=6)
    im(flip(n * .5 + .5)).resize((1024, 416), Image.LANCZOS).save(f'{OUT}/{name}-nrm.webp', quality=74, method=6)
    im(flip((np.clip(blur(H, 3), -.6, .04) + .6) / .64)).resize((256, 104), Image.BOX).save(f'{OUT}/{name}-hgt.png')      # grey 0 = 0.6 m behind the wall face, 255 = 40 mm proud
    print(name, 'depth', H.min().round(3), H.max().round(3), [(f, os.path.getsize(f'{OUT}/{f}')) for f in os.listdir(OUT) if f.startswith(name)], flush=True)
def weld(P, F, C, N, cell):
    """points sharing a cell become one"""
    k = np.round(P / cell).astype(int); _, first, inv = np.unique(k, axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); n = np.bincount(inv)[:, None]
    avg = lambda a: np.stack([np.bincount(inv, a[:, i]) for i in range(3)], 1) / n
    F = inv[F]; F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]; F = np.unique(F, axis=0); return avg(P), F, avg(C), avg(N)
def tris(F):
    return np.array([(q[0], q[i], q[i + 1]) for q in F for i in range(1, len(q) - 1)], int)
def reef():
    low = open(os.path.join(FILM, 'aquarium.py'), encoding='utf-8').read()
    for was, now in (('ns, nr = 22, 16', 'ns, nr = 18, 8'), ('rnd, 0.5, 44, 30)', 'rnd, 0.5, 26, 17)'), ('nu=26, nv=16', 'nu=16, nv=10'), ('n = 5; w =', 'n = 3; w ='), ('rnd.integers(3, 6)', 'rnd.integers(2, 4)'), ('_tube(pts, rad, 6)', '_tube(pts, rad, 4)'), ('np.linspace(0, 1, n + 1), 6)', 'np.linspace(0, 1, n + 1), 4)'), ('enumerate(spots)', 'enumerate(spots[::2])'), ('4 if flat else 2)', '3 if flat else 2)')):      # fewer facets a fish, rock and branch than the film
        assert low.count(was) == 1, 'the film reef changed: ' + was; low = low.replace(was, now)
    aq = types.ModuleType('aq'); exec(compile(low, 'aquarium.py', 'exec'), aq.__dict__); wide = 7.4; buf = b''; meta = dict(wide=wide, floor=aq.FLOOR, top=aq.TOP, depth=aq.DEPTH, parts=[], kinds={}, fish=[])
    def put(name, P, F, C, lo, hi):
        nonlocal buf; q = np.round((P - lo) / (hi - lo) * 65535).astype('<u2'); c = np.round(np.sqrt(np.clip(C, 0, 1)) * 255).astype('u1'); d = dict(name=name, n=len(P), f=len(F), lo=np.round(lo, 4).tolist(), hi=np.round(hi, 4).tolist(), at=len(buf)); buf += q.tobytes() + F.astype('<u4' if len(P) > 65535 else '<u2').tobytes() + b'\0' * (0 if len(P) > 65535 else -len(F) * 6 % 4) + c.tobytes(); buf += b'\0' * (-len(buf) % 4); return d
    for name, P, F, C in aq.reef(wide):
        P = np.asarray(P, float); F = tris(F); C = np.array(C, float); fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); N = np.zeros_like(P)
        for i in range(3): np.add.at(N, F[:, i], fn)
        N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12; P, F, C, N = weld(P, F, C, N, {'sand': .07, 'reef_rock': .027, 'coral': .011}[name]); N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12; F = F[N[F, 2].max(1) > -.15]; used, F = np.unique(F, return_inverse=True); F = F.reshape(-1, 3); P, C, N = P[used], C[used], N[used]      # the back of the reef is never seen
        if name == 'sand': N *= np.sign(N[:, 1:2])
        light = .30 + 1.9 * np.clip(.15 + .85 * N[:, 1], 0, 1) * np.interp(P[:, 1], [.4, 2.0], [.75, 1.25]) + .55 * np.clip(N[:, 2], 0, 1); C = C * light[:, None] * [.80, .95, 1.10]; k = np.clip(-P[:, 2:] / aq.DEPTH, 0, 1) * .5; C = C * (1 - k) + np.array([.004, .07, .26]) * k      # lamps overhead, blue with depth
        meta['parts'].append(put(name, P, F, C, P.min(0), P.max(0))); print(name, len(P), len(F), flush=True)
    for kind in aq.KINDS:
        P, F, C = aq.fish(kind); P = np.asarray(P, float); s = np.clip(P[:, 2] / (abs(P[:, 2]).max() + 1e-9), -1, 1); meta['kinds'][kind] = put(kind, P, tris(F), np.asarray(C, float) * (.72 + .42 * s)[:, None], P.min(0), P.max(0))
    S = aq.School(wide); order = [k for k, n in (('bluetang', 5), ('yellowtang', 6), ('clown', 5), ('butterfly', 4), ('anthias', 34)) for _ in range(n)]; assert len(order) == len(S.f)
    for k, f in zip(order, S.f): meta['fish'].append([k, round(f['L'] / aq.KINDS[k][0], 3)] + [round(float(f[q]), 4) for q in ('cu', 'reach', 'zc', 'dz', 'dc', 'dd', 'speed', 'ph', 'q', 'beat', 'b0')])
    open(f'{OUT}/reef.bin', 'wb').write(buf); json.dump(meta, open(f'{OUT}/reef.json', 'w'), separators=(',', ':')); print('reef', len(buf), 'bytes', len(meta['fish']), 'fish')
def part(k):
    if k == 'stack': H, T = stack(np.random.default_rng(7)); bake('stack', H, T, [(.1, (.045, .042, .04)), (.5, (.15, .14, .13)), (.9, (.36, .31, .25))], .004)
    elif k == 'boulder': _, _, H, T = boulders.height(WIDE - STEP, HIGH - STEP, step=STEP); bake('boulder', H, T, [(.15, (.10, .10, .105)), (.55, (.19, .175, .155)), (.92, (.30, .215, .14))], .005)
    else: reef()
if __name__ == '__main__':
    import multiprocessing as mp
    os.makedirs(OUT, exist_ok=True)
    with mp.Pool(3) as pool: pool.map(part, sys.argv[3:] or ['stack', 'boulder', 'reef'], 1)

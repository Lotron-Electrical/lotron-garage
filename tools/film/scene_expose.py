"""scene_expose.py: the exposure a scene still is drawn at, worked out from one small unclipped render against the page picture he sent.
No Blender in here (numpy only), so it is tested on its own (test_scene_expose.py); scene_blender.py calls fit() once per exposure pass.
Resource cost: None (arithmetic on two small arrays, no file, thread or process). Failure modes: a black render returns None (the caller stops the run)."""
import numpy as np

LUM = np.array([0.2126, 0.7152, 0.0722])


def shown(a, ex):
    """linear light at exposure ex, as the screen shows it (clipped, sRGB)"""
    a = np.clip(a * 2.0 ** ex, 0, 1); return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)


def fit(a, page, lift=0.0):
    """a: the render, linear, n x 3; page: his picture, shown values 0..1, n x 3, point for point. lift: stops above the page's own room
    (look-scene.json 'lift'; Lloyd 21 Dec 2026 "It's still pretty dark"). Returns (exposure, typical difference), or None for a black render."""
    if float(a.max()) < 1e-4: return None
    rm = page @ LUM < 0.5   # matched on the room, never on the lights: those are held at the page's own brightness, so counting them pulled the room darker than his picture
    if rm.mean() < 0.2: rm[:] = True   # a picture that is mostly light: match the lot
    exs = np.linspace(-5, 5, 101); off = [float(np.mean(np.abs(shown(a[rm], e) - page[rm]))) for e in exs]; ex = float(exs[int(np.argmin(off))]) + lift
    burnt = float((page.min(axis=1) > 0.97).mean()) + 0.03
    while ex > -5 and float((shown(a, ex).min(axis=1) > 0.97).mean()) > burnt: ex -= 0.1   # never more burnt white than the page has, plus 3% for the lights themselves
    return ex, min(off)

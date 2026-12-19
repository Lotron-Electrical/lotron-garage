"""The NGV pixel bar's own CAD meshes and traced light table, lifted out of the job's newest viewer into ngv_bar.npz for Blender.
   python ngv_bar.py <NGV-PX-20x45-viewer.html>
REUSED: ngv-quote/extrusion/model/NGV-PX-20x45-viewer.html, scene "v45" = THE BAR (20 x 49 mm, 1500 mm, smoky black cover, closed run ends). Nothing is redrawn here: model mm, x across, y from the mounting face to the lit face, z along."""
import base64, json, os, re, sys
import numpy as np
PARTS = ('profile', 'cap_body', 'legs', 'end_cap_top', 'end_cap_bot')
def station(P, table):
    """which traced station of the cover each vertex sits on (the viewer's faceUV)"""
    xy = np.asarray(table['s_xy_mm'], float); return ((P[:, None, :2] - xy[None]) ** 2).sum(2).argmin(1)
def light(leds, z, table):
    """light leaving the cover at every (z, station) for the given linear LED colours: the viewer's own sum over the traced table"""
    L = np.frombuffer(base64.b64decode(table['b64']), np.float16).reshape(table['n_s'], table['n_dz']).astype(np.float32); D = table['dz_max_mm']; out = np.zeros((len(z), len(L), 3), np.float32)
    for zc, c in leds:
        k = (z - zc + D) / (2 * D) * L.shape[1] - 0.5; ok = np.abs(z - zc) <= D; i = np.clip(np.floor(k).astype(int), 0, L.shape[1] - 2); f = np.clip(k - i, 0, 1)
        out += (ok[:, None] * (L[:, i] * (1 - f) + L[:, i + 1] * f).T)[..., None] * np.asarray(c, np.float32)
    return out
def extract(html):
    s = open(html, encoding='utf-8').read(); dec = json.JSONDecoder(); d = dec.raw_decode(s[s.index('const SCENES = ') + 15:])[0]['v45']['assembly']; out = {}
    for m in d:
        if m['key'] in PARTS: out[m['key'] + '_p'] = np.frombuffer(base64.b64decode(m['p']), '<f4').reshape(-1, 3); out[m['key'] + '_i'] = np.frombuffer(base64.b64decode(m['i']), '<u4').reshape(-1, 3)
    led = next(m for m in d if m['key'] == 'led_packages'); zc = np.frombuffer(base64.b64decode(led['p']), '<f4').reshape(-1, 3)[:, 2]; out['leds'] = np.asarray(led['instances'], float).reshape(len(led['instances']), -1)[:, -1] + (zc.min() + zc.max()) / 2
    k = s.index('"cap_transfer":'); out['table'] = json.dumps(dec.raw_decode(s[k + 15:])[0]); return out
if __name__ == '__main__':
    o = extract(sys.argv[1]); f = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'ngv_bar.npz'); np.savez_compressed(f, **o); t = json.loads(str(o['table'])); print({k: getattr(v, 'shape', 0) for k, v in o.items()}, os.path.getsize(f), [k for k in t if k != 'b64'], t.get('half_power_half_width_mm'), t.get('dot_contrast_pct'), o['leds'][[0, 1, -1]])

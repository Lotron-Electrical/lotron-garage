"""scene_file.py: read the scene a visitor sent from the garage page (its Send scene button). The set-up travels inside the picture itself: JPEG APP15 blocks, deflated JSON.
usage: python scene_file.py <garage-scene-*.jpg> [out.json]     prints what was set
Resource cost: None. Failure modes: a picture with no scene in it, a missing block or a cut file raises ValueError with the reason (a screenshot or a chat app's re-saved copy carries none)."""
import hashlib, json, os, struct, sys, zlib
ID = b'LGSCENE1'
MAX_JSON = 64 * 1024 * 1024   # a real scene is a few MB; more is not a scene

def read(path):
    b = open(path, 'rb').read(); i, got, total = 2, {}, None
    if b[:2] != b'\xff\xd8': raise ValueError('not a JPEG')
    while i + 4 <= len(b) and b[i] == 0xff and b[i + 1] != 0xda:
        n = struct.unpack('>H', b[i + 2:i + 4])[0]; seg = b[i + 4:i + 2 + n]
        if b[i + 1] == 0xef and seg[:8] == ID:
            if len(seg) < 11: raise ValueError('scene cut short')
            total = seg[9]; got[seg[8]] = seg[10:]
        i += 2 + n
    if not total: raise ValueError('no scene in this picture (a screenshot or a re-saved copy loses it)')
    if sorted(got) != list(range(total)): raise ValueError('scene cut short: %d of %d blocks' % (len(got), total))
    d = zlib.decompressobj()
    try: raw = d.decompress(b''.join(got[k] for k in range(total)), MAX_JSON)
    except zlib.error as e: raise ValueError('scene damaged: %s' % e)
    if not d.eof: raise ValueError('scene is too big or cut short')
    s = json.loads(raw)
    if s.get('kind') != 'lotron-garage-scene' or s.get('v') != 1: raise ValueError('unknown scene version')
    return s

def summary(s):
    k = {a: s[a] for a in ('space', 'size', 'state', 'car', 'carCol', 'dec', 'wall', 'hid', 'haze', 'lux', 'mode', 'music', 'px', 'at')}; k['fov'] = s['cam']['fov']; k['objects'] = len(s['moment']); return k

def key(s, code=True):
    """one short name for a scene: the same settings give the same name, any changed setting or finish a new one"""
    here = os.path.dirname(os.path.abspath(__file__)); h = hashlib.sha1(json.dumps({k: v for k, v in s.items() if k not in ('at', 'live')}, sort_keys=True).encode())
    for f in () if not code else ('look-scene.json', 'scene_blender.py', 'scene_master.py', 'scene_master_cut.py', 'bl_compat.py'): h.update(open(os.path.join(here, f), 'rb').read().replace(b'\r', b''))
    site = os.path.dirname(os.path.dirname(here))   # the page itself too: a piece redrawn on the page is a new picture
    for f in () if not code else ('index.html', 'photo/photo.js', 'tools/film/scene_export.py'):
        if os.path.exists(os.path.join(site, f)): h.update(open(os.path.join(site, f), 'rb').read().replace(b'\r', b''))
    for d in () if not code else ('cars', 'art', 'people', 'walls', 'kart', 'thumbs'):
        for r, _, fs in sorted(os.walk(os.path.join(site, d))): h.update(''.join('%s %d;' % (n, os.path.getsize(os.path.join(r, n))) for n in sorted(fs)).encode())
    return h.hexdigest()[:12]

if __name__ == '__main__':
    s = read(sys.argv[1])
    if len(sys.argv) > 2: json.dump(s, open(sys.argv[2], 'w'))
    print(json.dumps(summary(s)))

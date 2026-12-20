# The scene inside the picture survives the trip and anything damaged is refused by name. python tests/scene_file_test.py
import json, os, struct, sys, tempfile, zlib, io
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'tools', 'film'))
import scene_file
from PIL import Image
SC = dict(v=1, kind='lotron-garage-scene', moment={'a%d' % i: os.urandom(40).hex() for i in range(4000)})   # about 170 KB packed: three blocks
def jpg():
    b = io.BytesIO(); Image.new('RGB', (64, 96), (30, 90, 160)).save(b, 'JPEG'); return b.getvalue()
def pack(sc, drop=None, cut=0):
    z = zlib.compress(json.dumps(sc).encode()); z = z[:len(z) - cut]; n = -(-len(z) // 65000); j = jpg(); out = j[:2]
    for i in range(n):
        c = z[i * 65000:(i + 1) * 65000]
        if i != drop: out += b'\xff\xef' + struct.pack('>H', len(c) + 12) + b'LGSCENE1' + bytes([i, n]) + c
    return out + j[2:]
def put(b): f = os.path.join(tempfile.gettempdir(), 'scene-file-test.jpg'); open(f, 'wb').write(b); return f
def refuses(b, why):
    try: scene_file.read(put(b))
    except ValueError as e: assert why in str(e), (why, str(e)); return
    raise AssertionError('took a broken file: ' + why)
f = put(pack(SC)); assert scene_file.read(f) == SC; assert Image.open(f).size == (64, 96); print('PASS the scene comes back whole and the picture still opens')
refuses(jpg(), 'no scene'); refuses(b'PNG', 'not a JPEG'); refuses(pack(SC, drop=1), 'cut short'); refuses(pack(SC, cut=500), 'cut short'); refuses(pack(dict(SC, v=2)), 'unknown scene'); b = bytearray(pack(SC)); k = b.index(b'LGSCENE1') + 10; b[k:k + 8] = b'\xff' * 8; refuses(bytes(b), 'scene damaged'); print('PASS six broken files refused by name')

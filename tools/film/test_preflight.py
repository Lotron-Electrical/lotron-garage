"""Own tests for preflight.py, seam_check.py and pitch_check.py. python tools/film/test_preflight.py"""
import os, sys, json, tempfile, shutil
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import preflight, seam_check, pitch_check

d = tempfile.mkdtemp(); fails = []
def t(name, cond):
    print(('ok  ' if cond else 'FAIL'), name)
    if not cond: fails.append(name)
try:
    for f in preflight.FILES:
        os.makedirs(os.path.dirname(os.path.join(d, f)), exist_ok=True); open(os.path.join(d, f), 'w').write('x')
    rec = os.path.join(d, 'rec.json')
    t('test clip size always starts', preflight.check('', d, 90)[0])
    t('1800 frames with no record is refused', not preflight.check('', d, 1800)[0])
    t('1800 frames with a missing record file is refused', not preflight.check(rec, d, 1800)[0])
    preflight.write_record(rec, d, 90, {'noise': True, 'seam': False})
    t('a record that did not pass is refused', not preflight.check(rec, d, 1800)[0])
    preflight.write_record(rec, d, 90, {'noise': True, 'seam': True})
    t('a passed record for this code starts the render', preflight.check(rec, d, 1800)[0])
    open(os.path.join(d, 'index.html'), 'w').write('changed')
    t('code changed after the test clip voids it', not preflight.check(rec, d, 1800)[0])
    preflight.write_record(rec, d, 30, {'noise': True})
    t('a 30 frame record is too short', not preflight.check(rec, d, 1800)[0])
    smooth = [[0, .01 * i, 1, 2, 0, 0, 0, 1, 66] for i in range(100)]
    t('a smooth path has no jump', not seam_check.jumps(smooth))
    jump = [list(p) for p in smooth]
    for i in range(50, 100): jump[i][1] += .3
    t('a 30 cm pose jump is found at its frame', [j[0] for j in seam_check.jumps(jump)][:1] == [50])
    t('two runs 13 cm apart do not match', seam_check.compare(smooth, jump) != [])
    ok_log = [{'n': 100, 'pitchAll': .15, 'lit': 50, 'litFrac': .5, 'pitchLit': .21, 'dotSp': .15}] * 5
    t('a steady 150 mm grid passes', pitch_check.run(ok_log)[0])
    bad_log = ok_log[:3] + [{'n': 100, 'pitchAll': .30, 'lit': 50, 'litFrac': .5, 'pitchLit': .3, 'dotSp': .15}]
    t('a grid that turns 300 mm fails', not pitch_check.run(bad_log)[0])
    coarse = [{'n': 100, 'pitchAll': .15, 'lit': 25, 'litFrac': .25, 'pitchLit': .30, 'dotSp': .15}]
    t('a show pattern lighting every second dot is listed, and fails only with --strict', pitch_check.run(coarse)[0] and not pitch_check.run(coarse, True)[0] and pitch_check.run(coarse)[2] == [0])
    # noise squares: a dark blue 125 px square on one frame of three, the shape of the 19 Dec fault (barely changes in grey)
    import numpy as np
    from PIL import Image
    import noise_check
    nd = os.path.join(d, 'nz'); os.makedirs(nd)
    base = np.full((960, 540, 3), (60, 20, 50), np.uint8)
    for k in range(3): Image.fromarray(base).save(os.path.join(nd, 'f%05d.jpg' % (10 + k)), quality=95)
    t('three clean frames pass the noise check', noise_check.check(nd)[0])
    sq = base.copy(); sq[860:960, 55:180] = (10, 40, 90)
    Image.fromarray(sq).save(os.path.join(nd, 'f00011.jpg'), quality=95)
    t('a flat blue 125 px square on the middle frame fails it', not noise_check.check(nd)[0])
    jit = np.clip(base.astype(int) + np.random.RandomState(1).randint(-3, 4, base.shape), 0, 255).astype(np.uint8)
    Image.fromarray(jit).save(os.path.join(nd, 'f00011.jpg'), quality=95)
    t('plain grain does not', noise_check.check(nd)[0])
finally:
    shutil.rmtree(d)
def test_every_check_above_passed(): assert not fails
if __name__ == '__main__': print('TEST:', 'PASS %d' % 16 if not fails else 'FAIL ' + str(fails)); sys.exit(1 if fails else 0)

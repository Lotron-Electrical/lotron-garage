"""The 3 second PC test clip (Lloyd 2026-12-19: "We should run smaller tests on our PC before spending $ Maybe 3 seconds").
Renders FRAMES frames (default 90 = 3 s) of the real film setup on this PC, upright 1080 x 1920 for Instagram reels, from frame FIRST, then judges them:
  guard   no repeated neighbour frame (a frozen tracer)          noise  no noise square (noise_check.py)
  seam    the camera path has no jump (seam_check.py)            pitch  the ceiling keeps its chosen grid pitch (pitch_check.py)
  bright  the mean picture level is at least MIN_MEAN of 255 (the 18 Dec films sat at 5)
  whole / carlit / floor  the whole car is in the frame, its body reads, the floor shows reflections (look_check.py; Joe rejected the 04:36 clip on all three)
and writes <out>/testclip.json (preflight.write_record) and <out>/testclip.mp4. The record is what lets a full render start (preflight.py).
usage (through hwq): python tools/film/test_clip.py <site dir> <out dir> [first=720] [frames=90] [mode=orbit] [w=1080] [h=1920] [samples=24]
Resource cost: one render_film.py child (one headless Chromium, one HTTP thread) for the clip's frames, then ffmpeg once; both end before this exits.
Failure modes: the render exits non-zero or leaves fewer frames than asked: record written as not passed, reason printed, exit 1."""
import sys, os, json, subprocess, glob
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import guard, noise_check, seam_check, pitch_check, preflight, look_check
import numpy as np
from PIL import Image

MIN_MEAN = 12.0


def main():
    site, out = sys.argv[1], sys.argv[2]
    first = int(sys.argv[3]) if len(sys.argv) > 3 else 720; frames = int(sys.argv[4]) if len(sys.argv) > 4 else 90
    mode = sys.argv[5] if len(sys.argv) > 5 else 'orbit'; w = sys.argv[6] if len(sys.argv) > 6 else '1080'; h = sys.argv[7] if len(sys.argv) > 7 else '1920'
    spp = sys.argv[8] if len(sys.argv) > 8 else '24'      # the PC's 8 GB display card lost its context (gpu lost) at 96 samples on frame 720, three runs of three; 24 samples ran. A test clip looks for faults (squares, flashes, jumps, dark), not for final grain
    env = dict(os.environ, FILM_PC_LITE=os.environ.get('FILM_PC_LITE', '1'), FILM_MODE=mode, FILM_FROM=str(first), FILM_TO=str(first + frames))
    song = os.environ.get('FILM_SONG')
    judge_only = bool(os.environ.get('TESTCLIP_JUDGE_ONLY'))   # judge a clip already drawn by this code (a render that needed resumes after display-card resets)
    cmd = [sys.executable, '-u', os.path.join(site, 'tools', 'film', 'render_film.py'), site, out, '1800', spp, w, h, '30']
    r = subprocess.CompletedProcess(cmd, 0)
    if not judge_only:
        # a clip is judged only on frames this run drew: render_film skips frames already on disk, so a rerun after a fix would re-judge old pictures
        os.makedirs(out, exist_ok=True)
        for old_f in glob.glob(os.path.join(out, 'f[0-9]*.jpg')) + [os.path.join(out, n) for n in ('poses.json', 'dotcheck.json', 'carbox.json', 'testclip.json', 'testclip.mp4')]:
            if os.path.exists(old_f): os.remove(old_f)
        tries = int(os.environ.get('TESTCLIP_TRIES', '5'))
        for attempt in range(tries):   # the PC's display card is shared with the desktop and the driver resets it ('gpu lost', 'target crashed'); frames already on disk are kept
            r = subprocess.run(cmd, env=env)
            if r.returncode == 0: break
            print('TESTCLIP: render exited %d, resuming (attempt %d of %d)' % (r.returncode, attempt + 1, tries), flush=True)
    fs = sorted(glob.glob(os.path.join(out, 'f[0-9][0-9][0-9][0-9][0-9].jpg')))
    fs = [f for f in fs if first <= int(os.path.basename(f)[1:6]) < first + frames]
    checks = {'render': r.returncode == 0 and len(fs) == frames}
    if checks['render']:
        checks['guard'] = guard.frozen(fs) is None
        checks['noise'] = noise_check.check_files(fs)[0] if hasattr(noise_check, 'check_files') else noise_check.check(out)[0]
        poses = json.load(open(os.path.join(out, 'poses.json')))[first:first + frames]
        checks['seam'] = not seam_check.jumps(poses)
        dl = json.load(open(os.path.join(out, 'dotcheck.json')))[first:first + frames]
        checks['pitch'] = pitch_check.run(dl)[0]
        cb = json.load(open(os.path.join(out, 'carbox.json')))[first:first + frames]
        lk = look_check.run(fs, cb); print('LOOK:', lk[1]); checks.update(lk[2] or {'whole': False, 'carlit': False, 'floor': False})
        means = [float(np.asarray(Image.open(f).convert('L'), np.float32).mean()) for f in fs]
        checks['bright'] = min(means) >= MIN_MEAN or float(np.mean(means)) >= MIN_MEAN
        print(f'TESTCLIP: mean level {np.mean(means):.1f} (min {min(means):.1f})')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-framerate', '30', '-start_number', str(first), '-i', os.path.join(out, 'f%05d.jpg'), '-frames:v', str(frames)] + (['-ss', '0'] if False else []) +
                       ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-movflags', '+faststart', os.path.join(out, 'testclip.mp4')])
    rec = preflight.write_record(os.path.join(out, 'testclip.json'), site, frames if checks['render'] else 0, checks)
    print('TESTCLIP:', json.dumps(rec['checks']), 'PASS' if rec['passed'] else 'FAIL'); sys.exit(0 if rec['passed'] else 1)


if __name__ == '__main__':
    main()

"""The one size these films are made at, and the encode that refuses anything else (round 1 and 2 went out at 540x960 because the size was typed into each command and nothing looked at the finished film).
usage: python reel.py <frames dir> <song> <out.mp4>    encode f00000.jpg .. f01799.jpg, then check the finished film
       python reel.py --check <film.mp4>               check only
Resource cost: one ffmpeg, about a minute.  Failure modes: a missing or small frame stops it before encoding; a film that fails the check is renamed *.refused.mp4 and the exit code is 1."""
import json, os, subprocess, sys
W, H, FPS, FRAMES = 1080, 1920, 30, 1800

def probe(path):
    r = subprocess.run(['ffprobe', '-v', 'error', '-count_packets', '-show_streams', '-show_format', '-of', 'json', path], capture_output=True, text=True)
    return json.loads(r.stdout or '{}') if r.returncode == 0 else {}

def faults(info):
    v = [s for s in info.get('streams', []) if s.get('codec_type') == 'video']; a = [s for s in info.get('streams', []) if s.get('codec_type') == 'audio']
    if not v: return ['no picture in the file']
    v = v[0]; out = []
    if (v.get('width'), v.get('height')) != (W, H): out.append('size %sx%s, not %dx%d' % (v.get('width'), v.get('height'), W, H))
    if v.get('codec_name') != 'h264': out.append('codec %s, not h264' % v.get('codec_name'))
    if v.get('avg_frame_rate') != '%d/1' % FPS: out.append('frame rate %s, not %d' % (v.get('avg_frame_rate'), FPS))
    if int(v.get('nb_read_packets', 0)) != FRAMES: out.append('%s frames, not %d' % (v.get('nb_read_packets'), FRAMES))
    if not a: out.append('no song')
    elif float(a[0].get('duration') or 0) < FRAMES / FPS - 0.5: out.append('song lasts %s s, film %d s' % (a[0].get('duration'), FRAMES // FPS))
    return out

def encode(d, song, out):
    from PIL import Image
    for f in range(FRAMES):
        p = os.path.join(d, 'f%05d.jpg' % f)
        if not os.path.exists(p): sys.exit('REEL REFUSED: frame %d missing' % f)
        with Image.open(p) as im:      # reads the header only
            if im.size != (W, H): sys.exit('REEL REFUSED: frame %d is %dx%d, not %dx%d' % (f, *im.size, W, H))
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-framerate', str(FPS), '-start_number', '0', '-i', os.path.join(d, 'f%05d.jpg'), '-i', song, '-map', '0:v', '-map', '1:a',
                    '-t', str(FRAMES / FPS), '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', str(FPS), '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out], check=True)

def main(a):
    if a[0] != '--check': encode(*a[:3])
    film = a[1] if a[0] == '--check' else a[2]; bad = faults(probe(film))
    for b in bad: print('REEL REFUSED:', b)
    if bad and a[0] != '--check': os.replace(film, os.path.splitext(film)[0] + '.refused.mp4')
    if not bad: print('REEL OK: %dx%d, %d fps, h264, %d frames, with song' % (W, H, FPS, FRAMES))
    return 1 if bad else 0

if __name__ == '__main__': sys.exit(main(sys.argv[1:]))

"""One film, one look: go_film.sh asks film_jobs.py for the missing frames, and a folder holding the look Lloyd turned down must not be topped up in the new one."""
import json, os, subprocess, sys, pytest
HERE = os.path.dirname(os.path.abspath(__file__))
def ask(d): return subprocess.run([sys.executable, os.path.join(HERE, 'film_jobs.py'), 'orbit', str(d), '0', '5', '9'], capture_output=True, text=True, cwd=HERE)

def test_old_frames_are_never_topped_up_in_a_new_look(tmp_path):
    d = tmp_path / 'frames'; d.mkdir(); (d / 'f00000.jpg').write_bytes(b'\xff\xd8' + b'x' * 2000 + b'\xff\xd9'); r = ask(d)
    assert r.returncode and 'no look named' in r.stderr and not r.stdout.strip()

def test_the_same_look_carries_on_and_another_is_refused(tmp_path):
    d = tmp_path / 'frames'; assert json.loads(ask(d).stdout)[0][2] == [0, 1, 2, 3, 4, 5]
    (d / 'f00000.jpg').write_bytes(b'\xff\xd8' + b'x' * 2000 + b'\xff\xd9'); assert json.loads(ask(d).stdout)[0][2] == [1, 2, 3, 4, 5]
    (tmp_path / 'frames-look.json').write_text('[]'); r = ask(d); assert r.returncode and 'another look' in r.stderr

def test_moving_the_old_frames_away_clears_the_refusal(tmp_path):   # go_film.sh makes the folder again, empty
    d = tmp_path / 'frames'; ask(d); s = tmp_path / 'frames-look.json'; now = s.read_text(); s.write_text('[]')
    assert json.loads(ask(d).stdout)[0][2] == [0, 1, 2, 3, 4, 5] and s.read_text() == now

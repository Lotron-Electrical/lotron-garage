"""A still is handed on whole or not at all (Lloyd 2026-12-25: two stills reached him cut off after 150 rows)."""
import os, threading, time, pytest
from PIL import Image
import whole_still

@pytest.fixture
def png(tmp_path):
    p = tmp_path / 'full.png'; Image.effect_noise((200, 300), 90).save(p); return p.read_bytes()

def test_a_still_cut_off_part_way_is_never_handed_on(tmp_path, png):
    s, d = tmp_path / 's.png', tmp_path / 'd.png'; s.write_bytes(png[:len(png) // 3])
    with pytest.raises(SystemExit) as e: whole_still.hand_on(str(s), str(d), wait=0.2, nap=0.05)
    assert 'NOT WHOLE' in str(e.value) and os.listdir(tmp_path).count('d.png') == 0 and not (tmp_path / 'd.png.part').exists()

def test_it_waits_for_a_still_that_is_still_being_written(tmp_path, png):
    s, d = tmp_path / 's.png', tmp_path / 'd.png'; s.write_bytes(png[:len(png) // 3])
    def rest(): time.sleep(0.4); s.write_bytes(png)
    t = threading.Thread(target=rest); t.start(); assert whole_still.hand_on(str(s), str(d), wait=20, nap=0.05) == (200, 300); t.join(); assert d.read_bytes() == png

def test_a_still_that_never_comes_is_said_so(tmp_path):
    with pytest.raises(SystemExit) as e: whole_still.hand_on(str(tmp_path / 'no.png'), str(tmp_path / 'd.png'), wait=0.1, nap=0.05)
    assert 'never appeared' in str(e.value)

def test_a_copy_that_cannot_be_written_is_said_so(tmp_path, png):
    s = tmp_path / 's.png'; s.write_bytes(png)
    with pytest.raises(SystemExit) as e: whole_still.hand_on(str(s), str(tmp_path / 'no folder' / 'd.png'), wait=0.2, nap=0.05)
    assert 'NOT WHOLE' in str(e.value)

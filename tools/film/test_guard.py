"""Tests for guard.py (the frozen-render guard, Lloyd 2026-12-18 "How was this mistake allowed?"). usage: python tools/film/test_guard.py
Resource cost: writes eight tiny files into a temp folder, removes it; one process."""
import os, sys, tempfile, shutil
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import guard
d = tempfile.mkdtemp()
try:
    ps = []
    for i in range(8):
        p = os.path.join(d, f'f{i:05d}.jpg'); open(p, 'wb').write(b'frame-%d' % (i if i < 3 else 3)); ps.append(p)   # frames 3..7 identical: a frozen tracer
    assert guard.frozen(ps) == 3, guard.frozen(ps)
    assert guard.frozen(ps[:4]) is None
    assert guard.too_fast(200, 5000) and not guard.too_fast(4000, 5000) and not guard.too_fast(10, 0)
    print('TEST: PASS 3 of 3 (frozen run found at frame 3, distinct frames pass, frame-time bound)')
finally:
    shutil.rmtree(d)

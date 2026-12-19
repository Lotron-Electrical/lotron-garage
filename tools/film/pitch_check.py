"""Ceiling grid pitch (Lloyd 2026-12-19: "It should stay the lowest density setting we have the whole way through").
dotcheck.json = per frame {n, pitchAll, lit, litFrac, pitchLit, dotSp} from the page's __dotCheck(). FAIL when any frame's hardware pitch (median nearest
dot) differs from the chosen spacing by more than TOL, or the dot count changes. The lit set's own pitch is reported: frames where the show lights
so few dots that the lit grid reads at LIT_COARSE x the spacing or more are listed (a show pattern, not a hardware change) and fail with --strict.
usage: python pitch_check.py dotcheck.json [--strict]      exit 0 PASS, 1 FAIL
Resource cost: one JSON read.   Failure modes: empty log or null entries: FAIL."""
import sys, json

TOL, LIT_COARSE = .005, 1.6


def run(log, strict=False):
    rows = [r for r in log if r]
    if not rows: return False, 'no dot readings', []
    n0, sp = rows[0]['n'], rows[0]['dotSp']
    bad = [i for i, r in enumerate(log) if not r or r['n'] != n0 or abs(r['pitchAll'] - sp) > TOL or r['dotSp'] != sp]
    coarse = [i for i, r in enumerate(log) if r and r['lit'] > 2 and r['pitchLit'] >= LIT_COARSE * sp]
    ok = not bad and not (strict and coarse)
    return ok, f'{len(log)} frames, dotSp {sp}, hardware pitch off in {len(bad)} frames {bad[:5]}, lit grid reads coarser (>= {LIT_COARSE}x) in {len(coarse)} frames {coarse[:12]}', coarse


if __name__ == '__main__':
    ok, msg, _ = run(json.load(open(sys.argv[1])), '--strict' in sys.argv); print('PITCH:', msg); print('PITCH:', 'PASS' if ok else 'FAIL'); sys.exit(0 if ok else 1)

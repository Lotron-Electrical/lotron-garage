"""call_limit.py <seconds> <program> [args]: run a program and end it, with everything it started, if it is not back in time (20 Dec: one Colab check-in hung for 23 minutes and held the film up).
Resource cost: None beyond the program. Failure modes: out of time gives exit code 124."""
import os, subprocess, sys

def call(seconds, cmd):
    p = subprocess.Popen(cmd, stdin=subprocess.DEVNULL, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0), start_new_session=os.name != 'nt')
    try: return p.wait(seconds)
    except subprocess.TimeoutExpired:
        if os.name == 'nt': subprocess.run(['taskkill', '/F', '/T', '/PID', str(p.pid)], capture_output=True)
        else: os.killpg(p.pid, 9)
        p.wait(); print('Error: no answer in %d s, ended: %s' % (seconds, ' '.join(cmd)[:80]), flush=True); return 124

if __name__ == '__main__': sys.exit(call(int(sys.argv[1]), sys.argv[2:]))

"""Every render saves its own settings and log (Lloyd 2026-12-19 09:17: "Once we dial in the current settings Make sure they are saved,
because we will be doing more renders in the future"; "Do you have those settings saved?"). The 13 Dec Blender look he liked left no
settings file behind, so it cannot be rebuilt exactly; this makes that impossible from now on.

Every run gets one folder in the record store:  <store>/<project>/<YYYYMMDD-HHMMSS>-<label>/
  record.json    when (start, end, runtime), host, the command (argv, cwd), the script and its git commit (dirty or not), every
                 setting actually used (GARAGE_* / FILM_* / RENDER_* / BLENDER_* environment, the script's own UPPERCASE settings such as LOOK,
                 CLICKS, HUE, the positional arguments by name), input files (path, size, sha256), output files (frames counted,
                 every other file with size and sha256), the exit code and outcome
  script.py      a copy of the script exactly as it ran (uncommitted edits included), so the settings can be rebuilt even off git
  inputs/        copies of the small files the GARAGE_* settings name (car, decor, loudness ..., under 20 MB each)
  code/          the film tools beside the script and the data they load (ngv_bar.npz, car-hull.json ...), as they ran
  render.log ... the run's own log and its small side files (design.json, testclip.json, ...), copied
and one line in <store>/<project>/INDEX.jsonl. <store>/<project>/CURRENT.json is the dialled-in settings a future render starts from:
the run pinned with `pin`, else the latest one on this machine that finished with exit 0 (never a rented card's, never a trial: camera-only, PC lite, a still, every nth frame, the Eevee draft). A copy of record.json also goes into the run's own output folder
(render-record.json), so a pod's frames carry their settings home; `ingest` files such a folder into the store.

Hook (cannot be skipped): the render script calls begin(out, __file__) at its start. That writes a 'started' record at once (a run killed
outright still leaves one), and finishes the record on any exit: a normal end, sys.exit, an exception, or os._exit (wrapped).
blender_garage.py and render_film.py both call it. On a rented card pod_render.py and pod_export.py bring the record home and file it here
(keep_card_record). Any other command (ffmpeg, another Blender script):  python tools/film/render_log.py run --out <dir> [--label L] -- <command ...>

usage:
  render_log.py run --out DIR [--project P] [--label L] [--script S] -- CMD ...
  render_log.py ingest DIR [--project P] [--label L] [--script S] [--script-rev REV] [--log F] [--started T] [--ended T] [--exit N] [--note N]
  render_log.py current [--project P] [--env]          print the dialled-in settings (or as export lines)
  render_log.py pin RECORD_DIR [--project P]            make that run the dialled-in settings
  render_log.py list [--project P]

Store: $RENDER_RECORDS, else render-records/ in this repo's MAIN checkout (found through git's common dir, so a worktree that is later
deleted still saves into the main checkout), else render-records/ beside this repo.

Resource cost: per run, one record folder (copies of logs and side files under 5 MB each, the input files under 20 MB each, about 0.6 MB of code and its data files) and up to six git
calls of 10 s or less (store, top, status, branch, commit at the start; again at the end only if the first found no commit). Output files are listed, not copied; files over 64 MB are not hashed; frames
(f00000.jpg ...) are counted, not hashed. No thread, no process left running, no file held open after a write.
Failure modes: store not writable: the record goes to the output folder only and a warning is printed; git missing or slow: commit
recorded as null; script not parseable: settings from the environment and arguments only; a failure inside the recorder never changes
the render's own exit code or raises into it; SIGKILL or power loss: the 'started' record stays (status 'started', no end).
"""
import ast, atexit, datetime, hashlib, json, os, re, shutil, socket, subprocess, sys, time

ENV_PREFIXES = ('GARAGE_', 'FILM_', 'RENDER_', 'BLENDER_', 'CYCLES_')
FRAME_RE = re.compile(r'^f?\d{4,6}\.(jpg|jpeg|png|exr|tif|tiff)$')      # render_film f00000.jpg, Blender 0001.png
HASH_MAX = 64 * 1024 * 1024
COPY_MAX = 5 * 1024 * 1024
INPUT_MAX = 20 * 1024 * 1024


def is_trial(env):
    """A trial run is saved but never the settings to start from. Each setting is read the way its script reads it: render_film.py
    treats any FILM_CAMONLY text as camera-only and only FILM_PC_LITE=1 as PC lite; blender_garage.py renders a still for any GARAGE_STILL
    and every frame for GARAGE_EVERY=1, its own default; GARAGE_ENGINE=eevee is the Eevee draft."""
    return bool(env.get('FILM_CAMONLY')) or env.get('FILM_PC_LITE') == '1' or bool(env.get('GARAGE_STILL')) \
        or (env.get('GARAGE_EVERY') or '1').strip() != '1' or env.get('GARAGE_ENGINE') == 'eevee'


COPY_EXT = ('.log', '.json', '.txt', '.md')
CODE_EXT = ('.py', '.json', '.npz', '.sh')      # the film tools and the data they load by default
SOURCE_MAX = 2 * 1024 * 1024
OWN_FILES = ('record.json', 'script.py', 'pod-record.json')     # a side file never overwrites the store's own files
ENV_KEY = re.compile(r'^[A-Z_][A-Z0-9_]*$')
# positional arguments by script, with the script's own defaults (render_film.py main())
ARG_NAMES = {'blender_garage.py': (('car', None), ('out', None), ('first', None), ('last', None), ('width', 1080), ('height', 1920), ('samples', 96)),
             'render_film.py': (('site', None), ('out', None), ('frames', 1800), ('samples', 96), ('width', 1920), ('height', 1080), ('fps', 30))}
WRAPPED = 'VC_RENDER_LOG_WRAPPED'     # set by `run` for its child: the output folder it already records
MAX_STR = 300          # a longer UPPERCASE string constant is code (the JS the film injects), not a setting


def _now():
    return datetime.datetime.now().astimezone().isoformat(timespec='seconds')


def _git(repo, *args, raw=False):
    try:
        r = subprocess.run(['git', '-C', repo] + list(args), capture_output=True, text=True, timeout=10)
        return (r.stdout if raw else r.stdout.strip()) if r.returncode == 0 else None
    except Exception:
        return None


def sha256(path):
    try:
        if os.path.getsize(path) > HASH_MAX: return None
        h = hashlib.sha256()
        with open(path, 'rb') as f:
            for b in iter(lambda: f.read(1 << 20), b''): h.update(b)
        return h.hexdigest()
    except OSError:
        return None


def store_root():
    if os.environ.get('RENDER_RECORDS'): return os.environ['RENDER_RECORDS']
    here = os.path.dirname(os.path.abspath(__file__))
    common = _git(here, 'rev-parse', '--path-format=absolute', '--git-common-dir')
    if common and os.path.basename(common.rstrip('/\\')) == '.git':
        return os.path.normpath(os.path.join(os.path.dirname(common.rstrip('/\\')), 'render-records'))
    return os.path.join(os.path.dirname(os.path.dirname(here)), 'render-records')


def _literal(node):
    """A plain value, or dict(name=value, ...) of plain values (blender_garage.py's LOOK)."""
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == 'dict' and not node.args and all(k.arg for k in node.keywords):
        return {k.arg: _literal(k.value) for k in node.keywords}
    return ast.literal_eval(node)


def script_settings(source):
    """The script's module-level UPPERCASE settings (LOOK, CLICKS, HUE ...) that are plain values. Code strings longer than MAX_STR are left out."""
    out = {}
    try:
        tree = ast.parse(source)
    except (SyntaxError, ValueError):
        return out
    for node in tree.body:
        if not isinstance(node, ast.Assign): continue
        names = [t.id for t in node.targets if isinstance(t, ast.Name)]
        tup = [t for t in node.targets if isinstance(t, ast.Tuple)]
        try:
            if names and all(n.isupper() for n in names):
                v = _literal(node.value)
                if isinstance(v, str) and len(v) > MAX_STR: continue
                for n in names: out[n] = v
            elif tup and isinstance(node.value, ast.Tuple):
                for t, val in zip(tup[0].elts, node.value.elts):
                    if isinstance(t, ast.Name) and t.id.isupper(): out[t.id] = ast.literal_eval(val)
        except (ValueError, TypeError, SyntaxError, RecursionError):
            continue
    return json.loads(json.dumps(out, default=repr))       # tuples to lists, anything odd to its repr: always JSON


def named_args(script, argv):
    spec = ARG_NAMES.get(os.path.basename(script or ''))
    if not spec: return None
    if '--' in argv: argv = argv[argv.index('--') + 1:]      # blender ... -P script -- the script's own arguments
    d = {}
    for i, (name, default) in enumerate(spec):
        d[name] = argv[i] if i < len(argv) else default
        if i >= len(argv) and default is not None: d[name + '_default'] = True
    return d


def env_settings(env=None):
    env = os.environ if env is None else env
    out = {}
    for k in sorted(env):
        if k.startswith(ENV_PREFIXES) and k != 'RENDER_RECORDS':
            v = env[k]
            if k == 'FILM_LOOK':
                try: v = json.loads(v)
                except ValueError: pass
            out[k] = v
    return out


def file_entry(p):
    try:
        return {'path': os.path.abspath(p), 'bytes': os.path.getsize(p), 'sha256': sha256(p)}
    except OSError:
        return {'path': os.path.abspath(p), 'missing': True}


def env_files(env):
    """[(setting, path)] for every GARAGE_* setting that names an input file or folder. GARAGE_SAVE and GARAGE_HULL name outputs."""
    return [(k, v) for k, v in sorted(env.items()) if k.startswith('GARAGE_') and k not in ('GARAGE_SAVE', 'GARAGE_HULL') and v and os.path.exists(v)]


def copy_inputs(record_dir, files):
    """Keep the input files themselves (car, decor, music loudness, brightness, camera path ...): a path alone cannot rebuild a render."""
    files = list(files) + [(k, os.path.splitext(p)[0] + '.json') for k, p in files if k == 'GARAGE_DECOR']      # blender_garage.py reads it beside the glb
    for k, p in files:
        if os.path.isdir(p): p = os.path.join(p, 'box.json')
        if not os.path.isfile(p): continue
        if os.path.getsize(p) > INPUT_MAX:
            print('render_log: input %s not copied, %d MB is over %d MB (its sha256 is in record.json up to 64 MB)' % (p, os.path.getsize(p) >> 20, INPUT_MAX >> 20), file=sys.stderr, flush=True); continue
        d = os.path.join(record_dir, 'inputs'); os.makedirs(d, exist_ok=True)
        shutil.copy2(p, os.path.join(d, k + '-' + os.path.basename(p)))


def copy_code(record_dir, folder):
    """Keep every film tool beside the script: the camera, plant and option settings live in the files it imports, and a rented card has no git."""
    if not record_dir or not folder or not os.path.isfile(os.path.join(folder, 'render_log.py')): return      # only a film tools folder, never a stranger's
    d = os.path.join(record_dir, 'code'); os.makedirs(d, exist_ok=True)
    for f in os.listdir(folder):
        p = os.path.join(folder, f)
        if not (f.endswith(CODE_EXT) and not f.startswith('test_') and os.path.isfile(p)): continue
        if os.path.getsize(p) > SOURCE_MAX:      # said, never silent: the record then lacks a file the render may have loaded
            print('render_log: %s not kept in code/, %d MB is over %d MB' % (f, os.path.getsize(p) >> 20, SOURCE_MAX >> 20), file=sys.stderr, flush=True); continue
        shutil.copy2(p, os.path.join(d, f))


def inputs_of(script, argv, env, cmd=()):
    ins = []
    if script and os.path.isfile(script): ins.append(file_entry(script))
    args = named_args(script, argv) or {}
    site = args.get('site')
    if site and os.path.isdir(site):
        try:
            sys.path.insert(0, os.path.dirname(os.path.abspath(script)))
            import preflight      # the film's own code fingerprint: page + tracer + harness
            ins.append({'path': os.path.abspath(site), 'kind': 'site', 'fingerprint': preflight.fingerprint(site)})
        except Exception:
            ins.append({'path': os.path.abspath(site), 'kind': 'site'})
        finally:
            if sys.path and sys.path[0] == os.path.dirname(os.path.abspath(script)): sys.path.pop(0)
        for f in ('index.html', 'photo/photo.js'):
            if os.path.isfile(os.path.join(site, f)): ins.append(file_entry(os.path.join(site, f)))
    for k in ('FILM_SONG', 'FILM_TESTCLIP_RECORD', 'FILM_PAGE'):
        v = env.get(k)
        if v:
            p = v if os.path.isabs(v) or not site else os.path.join(site, v)
            if os.path.isfile(p): ins.append(dict(file_entry(p), env=k))
    for k, p in env_files(env):
        if os.path.isdir(p): ins.append({'path': os.path.abspath(p), 'kind': 'folder', 'env': k, 'files': len(os.listdir(p)), 'box': file_entry(os.path.join(p, 'box.json'))})
        else: ins.append(dict(file_entry(p), env=k))
    seen = {i['path'] for i in ins}
    for a in list(argv) + [c for c in (cmd or []) if c not in argv]:      # the whole command: `blender -b scene.blend -P render.py` puts the scene before the script
        if isinstance(a, str) and os.path.abspath(a) in seen: continue
        if isinstance(a, str) and a.lower().endswith(('.blend', '.glb', '.gltf', '.fbx', '.hdr', '.exr', '.mp3', '.wav', '.json')) and os.path.isfile(a):
            ins.append(file_entry(a))
    return ins


def outputs_of(out):
    res = {'dir': os.path.abspath(out) if out else None, 'frames': 0, 'frames_bytes': 0, 'first_frame': None, 'last_frame': None, 'files': []}
    if not out or not os.path.isdir(out): res['missing'] = True; return res
    frames = []
    for root, _, files in os.walk(out):
        for f in files:
            p = os.path.join(root, f)
            if f == 'render-record.json': continue
            if FRAME_RE.match(f) and root == out:
                frames.append(f)
                try: res['frames_bytes'] += os.path.getsize(p)
                except OSError: pass
            else:
                res['files'].append(dict(file_entry(p), path=os.path.relpath(p, out).replace('\\', '/')))
    frames.sort()
    res['frames'] = len(frames)
    if frames: res['first_frame'], res['last_frame'] = frames[0], frames[-1]
    res['files'].sort(key=lambda e: e['path'])
    return res


def git_state(script):
    if not script: return {'repo': None, 'commit': None}      # a command with no script of ours (Blender): the cwd's repo is not its code
    d = os.path.dirname(os.path.abspath(script))
    top = _git(d, 'rev-parse', '--show-toplevel')
    if not top: return {'repo': None, 'commit': None}
    st = _git(top, 'status', '--porcelain', '--untracked-files=no', raw=True)     # raw: strip() would eat the first line's leading space
    return {'repo': top, 'branch': _git(top, 'rev-parse', '--abbrev-ref', 'HEAD'), 'commit': _git(top, 'rev-parse', 'HEAD'),
            'dirty': bool(st), 'dirty_files': [l[3:] for l in (st or '').splitlines() if l.strip()][:50]}


def _slug(s):
    return re.sub(r'[^A-Za-z0-9._-]+', '-', s or '').strip('-')[:60] or 'render'


class Run:
    def __init__(self, out, script=None, project='garage-film', argv=None, label=None, cmd=None, env=None, started=None, source=None):
        self.out, self.script, self.project = out, (os.path.abspath(script) if script else None), project
        self.argv = list(sys.argv[1:] if argv is None else argv)
        self.cmd = cmd or ([sys.executable, self.script] + self.argv if self.script else list(sys.argv))
        self.env = dict(os.environ if env is None else env)
        self.started = started or _now(); self.t0 = time.time(); self.done = False
        self.label = _slug(label or os.path.basename(os.path.abspath(out or 'render')))
        self.source = source
        if self.source is None and self.script and self.script.lower().endswith('.py') and os.path.isfile(self.script):
            try:
                if os.path.getsize(self.script) <= SOURCE_MAX: self.source = open(self.script, encoding='utf-8', errors='replace').read()
            except OSError: self.source = None
        stamp = re.sub(r'[^0-9]', '', self.started[:19])
        self.dir = None; self.warnings = []; self.fixed_settings = None; self.write_out = True; self.out_record = None
        self.may_be_current = not is_trial(self.env)
        root = store_root()
        for n in range(100):
            d = os.path.join(root, _slug(project), stamp[:8] + '-' + stamp[8:14] + '-' + self.label + ('' if n == 0 else '-%d' % n))
            try:
                os.makedirs(d); self.dir = d; break         # made, not just checked: two runs in one second never share a folder
            except FileExistsError:
                if os.path.isdir(d): continue
                e = 'a file stands where the folder %s should be' % d
                print('render_log: record store not writable (%s); record kept in the output folder only' % e, file=sys.stderr, flush=True)
                self.warnings.append('store not writable: %s' % e); break
            except OSError as e:
                print('render_log: record store not writable (%s); record kept in the output folder only' % e, file=sys.stderr, flush=True)
                self.warnings.append('store not writable: %s' % e); break
        self.git = git_state(self.script)
        self.fixed = {}           # fields of an ingested record kept as the run had them (host, cwd, inputs, command ...)

    def record(self, code=None, ended=None, runtime=None, note=None, status=None):
        script_args = self.argv
        rec = {'record': 1, 'project': self.project, 'label': self.label, 'status': status or ('started' if code is None else ('ok' if code == 0 else 'failed')),
               'started': self.started, 'ended': ended, 'runtime_s': runtime, 'exit': code, 'host': socket.gethostname(),
               'cwd': os.getcwd(), 'command': self.cmd, 'script': self.script, 'git': self.git,
               'settings': self.fixed_settings or {'args': named_args(self.script, script_args), 'argv': script_args, 'env': env_settings(self.env),
                                                    'script': script_settings(self.source) if self.source else {}},
               'inputs': inputs_of(self.script, script_args, self.env, self.cmd), 'outputs': outputs_of(self.out), 'record_dir': self.dir}
        for k, v in self.fixed.items(): rec[k] = v
        if note: rec['note'] = note
        if self.warnings: rec['warnings'] = self.warnings
        return rec

    def write(self, rec):
        """record.json into the store folder and render-record.json into the output folder. Never raises."""
        body = json.dumps(rec, indent=1, default=repr)
        if self.out and self.write_out:
            try:
                os.makedirs(self.out, exist_ok=True)
                own = dict(rec, script_source=self.source) if self.source is not None else rec      # a pod's folder carries its script home
                open(os.path.join(self.out, 'render-record.json'), 'w', encoding='utf-8').write(json.dumps(own, indent=1, default=repr))
            except OSError as e:
                self.warnings.append('output folder copy not written: %s' % e)
        if not self.dir: return False
        try:
            os.makedirs(self.dir, exist_ok=True)
            open(os.path.join(self.dir, 'record.json'), 'w', encoding='utf-8').write(body)
            if self.source is not None and not os.path.exists(os.path.join(self.dir, 'script.py')):
                open(os.path.join(self.dir, 'script.py'), 'w', encoding='utf-8').write(self.source)
            return True
        except OSError as e:
            print('render_log: record store not writable (%s); record kept in the output folder only' % e, file=sys.stderr, flush=True)
            self.warnings.append('store not writable: %s' % e); self.dir = None
            return False

    def begin(self):
        self.write(self.record())
        if self.dir:
            try: copy_inputs(self.dir, env_files(self.env) + [('CAR', c) for c in self.argv if isinstance(c, str) and c.lower().endswith('.glb')])
            except OSError as e: self.warnings.append('input not copied: %s' % e)
            try:
                if self.script: copy_code(self.dir, os.path.dirname(self.script))
            except OSError as e: self.warnings.append('code not copied: %s' % e)
        return self

    def finish(self, code, ended=None, runtime=None, note=None, extra_logs=(), status=None):
        if self.done: return None
        self.done = True
        try:
            ended = ended or _now()
            if runtime is None: runtime = round(time.time() - self.t0, 1)
            self.git = git_state(self.script) if self.git.get('commit') is None else self.git
            rec = self.record(code, ended, runtime, note, status)
            if self.write(rec) and self.dir:
                for p in list(extra_logs) + [os.path.join(self.out, e['path']) for e in rec['outputs'].get('files', [])
                                              if e['path'].lower().endswith(COPY_EXT) and '/' not in e['path']]:
                    try:
                        if os.path.basename(p) in OWN_FILES: continue
                        if os.path.isfile(p) and os.path.getsize(p) <= COPY_MAX:
                            shutil.copy2(p, os.path.join(self.dir, os.path.basename(p)))
                    except OSError as e:
                        rec.setdefault('warnings', []).append('not copied %s: %s' % (p, e))
                pd = os.path.dirname(self.dir)
                line = {k: rec[k] for k in ('started', 'ended', 'runtime_s', 'exit', 'status', 'label', 'record_dir')}
                line['commit'] = (rec['git'] or {}).get('commit'); line['dirty'] = (rec['git'] or {}).get('dirty')
                open(os.path.join(pd, 'INDEX.jsonl'), 'a', encoding='utf-8').write(json.dumps(line) + '\n')
                if code == 0 and self.out_record and os.path.isfile(self.out_record):
                    shutil.copy2(self.out_record, os.path.join(self.dir, 'pod-record.json'))     # the run's own record, as it came home
                if code == 0 and self.may_be_current and (rec['settings'].get('env') or rec['settings'].get('script') or rec['settings'].get('argv')):
                    set_current(pd, self.dir, rec, why='latest run that finished with exit 0', auto=True)
                if rec.get('warnings'): self.write(rec)
            return rec
        except Exception as e:          # the recorder never breaks the render
            print('render_log: record not finished: %r' % e, file=sys.stderr, flush=True)
            return None


def set_current(project_dir, record_dir, rec, why, auto=False):
    """CURRENT.json = the dialled-in settings. An automatic update (a run that ended with exit 0) never replaces a pinned one: it goes to
    LATEST.json only, so a trial run cannot overwrite the look Lloyd approved."""
    cur = {'dialled_in': record_dir, 'why': why, 'set': _now(), 'started': rec.get('started'), 'commit': (rec.get('git') or {}).get('commit'),
           'dirty': (rec.get('git') or {}).get('dirty'), 'script_copy': os.path.join(record_dir, 'script.py'), 'command': rec.get('command'),
           'settings': rec.get('settings')}
    if not os.path.isfile(cur['script_copy']): cur['script_copy'] = None
    names = []
    cp, lp = os.path.join(project_dir, 'CURRENT.json'), os.path.join(project_dir, 'LATEST.json')
    if auto:
        if _newer(rec.get('started'), lp): names.append('LATEST.json')        # an older run filed late (ingest) never replaces a newer one
        pinned = False
        if os.path.isfile(cp):
            try: pinned = json.load(open(cp, encoding='utf-8')).get('why', '').startswith('pinned')
            except (OSError, ValueError): pinned = False
        if not pinned and _newer(rec.get('started'), cp): names.append('CURRENT.json')
    else:
        names.append('CURRENT.json')
    for n in names:
        tmp = os.path.join(project_dir, n + '.tmp')
        open(tmp, 'w', encoding='utf-8').write(json.dumps(cur, indent=1, default=repr))
        os.replace(tmp, os.path.join(project_dir, n))
    return cur


def _when(t):
    try:
        d = datetime.datetime.fromisoformat(t)
        return d if d.tzinfo else d.astimezone()
    except (TypeError, ValueError):
        return None


def _newer(started, path):
    """True when a run that started at `started` is at least as new as the one in `path` (or path has none)."""
    if not os.path.isfile(path): return True
    try: old = json.load(open(path, encoding='utf-8')).get('started')
    except (OSError, ValueError): return True
    a, b = _when(started), _when(old)
    return True if (a is None or b is None) else a >= b


_ACTIVE = []


def keep_card_record(folder, log=None, label=None, inputs=(), code=None, project='garage-film'):
    """File the record a rented card wrote (render-record.json, brought home in <folder>) into this machine's store, with copies of the
    inputs it was sent. It never becomes CURRENT.json: its paths are the card's and its frames one piece; `pin` a run to start from it. Returns the record folder, or None with a warning. Never raises: the frames matter more."""
    try:
        if not os.path.isfile(os.path.join(folder, 'render-record.json')):
            print('render_log: no record came home in %s' % folder, file=sys.stderr, flush=True); return None
        import argparse
        a = argparse.Namespace(dir=folder, project=project, label=label, script=None, script_rev=None, repo=None, log=log, started=None, ended=None,
                               exit=None, note='rendered on a rented card', argv=None, command=None, env=None, record_dir=None, card=True)
        cmd_ingest(a)
        for keep, what in ((copy_inputs, inputs), (copy_code, code)):      # the record is filed already: a copy that fails never un-files it
            try:
                if a.record_dir: keep(a.record_dir, what)
            except Exception as e: print('render_log: card %s not copied: %r' % (keep.__name__[5:], e), file=sys.stderr, flush=True)
        return a.record_dir
    except Exception as e:
        print('render_log: card record not filed: %r' % e, file=sys.stderr, flush=True)
        return None


def begin(out, script=None, project='garage-film', label=None, argv=None, cmd=None):
    """The hook for a render script: call once at its start. Finishes the record on every exit, os._exit included. Never raises.
    Under `render_log.py run` for the same output folder the wrapper keeps the one record."""
    if os.environ.get(WRAPPED) == os.path.abspath(out): return None
    try:
        r = Run(out, script or (sys.argv[0] if sys.argv else None), project=project, label=label, argv=argv, cmd=cmd).begin()
    except Exception as e:
        print('render_log: record not started: %r' % e, file=sys.stderr, flush=True)
        return None
    _ACTIVE.append(r)
    real_exit = os._exit
    pid = os.getpid()

    def _exit(code=0):
        if os.getpid() == pid: r.finish(code)         # a forked child's exit is not the render's end
        real_exit(code)
    os._exit = _exit
    old_hook = sys.excepthook

    def _hook(t, v, tb):
        r.finish(1, note='exception: %s: %s' % (t.__name__, v))
        old_hook(t, v, tb)
    sys.excepthook = _hook

    def _atexit():
        if os.getpid() != pid: return
        code = getattr(sys, '_render_log_exit', None)
        r.finish(0 if code is None else code)
    atexit.register(_atexit)
    real_sys_exit = sys.exit

    def _sys_exit(code=0):
        sys._render_log_exit = code if isinstance(code, int) else (0 if code is None else 1)
        real_sys_exit(code)
    sys.exit = _sys_exit
    return r


def _project_dir(project):
    return os.path.join(store_root(), _slug(project))


def cmd_run(a):
    import subprocess as sp
    cmd = a.cmd[1:] if a.cmd and a.cmd[0] == '--' else a.cmd
    if not cmd: print('run: no command after --', file=sys.stderr); return 2
    script = a.script or next((c for c in cmd if c.lower().endswith('.py')), None)      # a .blend is an input (listed with its hash), never the script
    argv = cmd[cmd.index(script) + 1:] if script in cmd else cmd[1:]
    r = Run(a.out, script, project=a.project, argv=argv, label=a.label, cmd=cmd).begin()
    os.makedirs(a.out, exist_ok=True)
    logp = os.path.join(a.out, 'run.log')
    t0 = time.time()
    with open(logp, 'a', encoding='utf-8', errors='replace') as lf:
        lf.write('%s run: %s\n' % (_now(), ' '.join(cmd))); lf.flush()
        try:
            p = sp.Popen(cmd, stdout=sp.PIPE, stderr=sp.STDOUT, text=True, errors='replace', env=dict(os.environ, **{WRAPPED: os.path.abspath(a.out)}))
        except OSError as e:
            lf.write('could not start: %s\n' % e)
            r.finish(127, note='could not start: %s' % e); print('run: could not start: %s' % e, file=sys.stderr); return 127
        try:
            for line in p.stdout:
                lf.write(line); lf.flush()
                try: sys.stdout.write(line); sys.stdout.flush()
                except (UnicodeEncodeError, OSError): pass       # a console that cannot show a character never stops the render
            code = p.wait()
        except BaseException as e:
            p.terminate()
            try: code = p.wait(timeout=30)
            except sp.TimeoutExpired: p.kill(); code = p.wait()
            r.finish(code if code else 130, note='interrupted: %r' % e)
            if isinstance(e, KeyboardInterrupt): return 130
            raise
    rec = r.finish(code, runtime=round(time.time() - t0, 1))
    print('render_log: record %s' % (rec or {}).get('record_dir'), file=sys.stderr)
    return code


def cmd_ingest(a):
    """File a finished output folder (a pod's shard, an old run) into the store. Settings come from the folder's own render-record.json
    when it has one, else from the script given (--script, or --script-rev REV for the code that ran)."""
    out = a.dir
    own = os.path.join(out, 'render-record.json')
    if os.path.isfile(own) and not a.script and not a.script_rev:
        rec = json.load(open(own, encoding='utf-8'))
        r = Run(out, rec.get('script'), project=a.project, argv=rec.get('settings', {}).get('argv', []), label=a.label or rec.get('label'),
                cmd=rec.get('command'), env=rec.get('settings', {}).get('env', {}), started=rec.get('started'))
        r.source, r.fixed_settings = rec.get('script_source'), rec.get('settings')       # the settings and script it ran with, not the script as it is now
        r.git = rec.get('git') or r.git
        r.fixed = {k: rec[k] for k in ('host', 'cwd', 'command', 'script', 'inputs') if k in rec}     # the machine that rendered, not this one
        r.out_record = own
        if a.started is None and rec.get('started'): r.started = rec['started']
        if rec.get('status') == 'started' and a.exit is None:
            return _finish_ingest(r, a, None, None, None, status='started')     # a run that never finished stays unfinished
        code = rec.get('exit') if a.exit is None else a.exit
        return _finish_ingest(r, a, code, a.ended or rec.get('ended'), rec.get('runtime_s'))
    source, script = None, a.script
    if a.script_rev:
        rev, _, path = a.script_rev.partition(':')
        repo = a.repo or os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        source = _git(repo, 'show', a.script_rev)
        if source is None: print('ingest: git show %s failed in %s' % (a.script_rev, repo), file=sys.stderr); return 2
        script = os.path.join(repo, path)
    env = {}
    for kv in a.env or []:
        k, _, v = kv.partition('='); env[k] = v
    argv = a.argv.split() if a.argv else []
    r = Run(out, script, project=a.project, argv=argv, label=a.label, cmd=a.command.split() if a.command else None, env=env,
            started=a.started, source=source)
    if a.script_rev:
        rev = a.script_rev.split(':')[0]
        full = _git(r.git.get('repo') or a.repo or '.', 'rev-parse', rev)
        r.git = dict(r.git, commit=full or rev, dirty=False, dirty_files=[], from_rev=a.script_rev)
    return _finish_ingest(r, a, a.exit, a.ended, None)


def _finish_ingest(r, a, code, ended, runtime, status=None):
    if getattr(a, 'card', False): r.may_be_current = False      # a card's paths and frame range are not a film's settings
    r.write_out = False          # an ingested folder is read, never written (it may be another job's proof folder)
    if runtime is None and r.started and ended:
        x, y = _when(ended), _when(r.started)
        runtime = (x - y).total_seconds() if x and y else None
    r.done = False
    ended = ended or 'unknown'                  # an old run's end is never stamped with the time it was filed
    if runtime is None: runtime = 'unknown'
    logs = [a.log] if a.log else []
    rec = r.finish(code, ended=ended, runtime=runtime, note=a.note, extra_logs=logs, status=status)
    if not rec: return 1
    print(rec['record_dir']); a.record_dir = rec['record_dir']
    return 0


def cmd_current(a):
    p = os.path.join(_project_dir(a.project), 'CURRENT.json')
    if not os.path.isfile(p): print('no dialled-in settings saved yet for %s (%s)' % (a.project, p), file=sys.stderr); return 1
    cur = json.load(open(p, encoding='utf-8'))
    if a.env:
        print('# dialled-in settings from %s (commit %s%s)' % (cur['dialled_in'], cur.get('commit'), ', dirty: use script.py' if cur.get('dirty') else ''))
        for k, v in (cur.get('settings') or {}).get('env', {}).items():
            if not (ENV_KEY.match(k) and k.startswith(ENV_PREFIXES)): print('# skipped unsafe name %r' % k); continue
            v = json.dumps(v, separators=(',', ':')) if not isinstance(v, str) else v
            print("export %s='%s'" % (k, v.replace("'", "'\\''")))
        args = (cur.get('settings') or {}).get('argv') or []
        print('# arguments: %s' % ' '.join(map(str, args)))
        names = sorted(((cur.get('settings') or {}).get('script') or {}))
        if names: print('# script settings (%s): %s' % (', '.join(names), cur.get('script_copy')))
    else:
        print(json.dumps(cur, indent=1))
    return 0


def cmd_pin(a):
    rd = os.path.abspath(a.record)
    rec = json.load(open(os.path.join(rd, 'record.json'), encoding='utf-8'))
    cur = set_current(os.path.dirname(rd), rd, rec, why='pinned: %s' % (a.why or 'by hand'))
    print(json.dumps({k: cur[k] for k in ('dialled_in', 'why', 'commit')}))
    return 0


def cmd_list(a):
    p = os.path.join(_project_dir(a.project), 'INDEX.jsonl')
    if not os.path.isfile(p): print('no runs recorded for %s' % a.project); return 0
    for l in open(p, encoding='utf-8'): print(l.rstrip())
    return 0


def main(argv=None):
    import argparse
    ap = argparse.ArgumentParser(description='render records: settings + log of every render')
    sub = ap.add_subparsers(dest='cmd_name', required=True)
    r = sub.add_parser('run'); r.add_argument('--out', required=True); r.add_argument('--project', default='garage-film')
    r.add_argument('--label'); r.add_argument('--script'); r.add_argument('cmd', nargs=argparse.REMAINDER)
    i = sub.add_parser('ingest'); i.add_argument('dir'); i.add_argument('--project', default='garage-film'); i.add_argument('--label')
    i.add_argument('--script'); i.add_argument('--script-rev'); i.add_argument('--repo'); i.add_argument('--log'); i.add_argument('--started')
    i.add_argument('--ended'); i.add_argument('--exit', type=int); i.add_argument('--note'); i.add_argument('--argv'); i.add_argument('--command')
    i.add_argument('--env', action='append', help='NAME=value, one per setting the run used')
    c = sub.add_parser('current'); c.add_argument('--project', default='garage-film'); c.add_argument('--env', action='store_true')
    p = sub.add_parser('pin'); p.add_argument('record'); p.add_argument('--why'); p.add_argument('--project', default='garage-film')
    l = sub.add_parser('list'); l.add_argument('--project', default='garage-film')
    a = ap.parse_args(argv)
    return {'run': cmd_run, 'ingest': cmd_ingest, 'current': cmd_current, 'pin': cmd_pin, 'list': cmd_list}[a.cmd_name](a)


if __name__ == '__main__':
    sys.exit(main())

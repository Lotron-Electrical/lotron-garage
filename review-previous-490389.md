Review done: I read `review.diff` and the tree around it. Nothing was executed, so every finding below is from reading the code. The diff adds only `tools/film/render_log.py`, its test file and a `.gitignore` line, so there is no master behaviour to regress; the blockers are wrong results in the new code.

## BLOCKING

**1. BLOCKING — `ingest` of an old or pod folder overwrites the dialled-in `CURRENT.json`** (`tools/film/render_log.py:273`, reached from `:385` and `:403` via `_finish_ingest` `:406-416`)
- Master: no `CURRENT.json` exists.
- Branch: any ingest with exit 0 calls `set_current(..., why='latest run that finished with exit 0', auto=True)`, whatever the run's `started` time.
- The module contract (`:12-13`) says CURRENT is "the latest run that finished with exit 0, or the run pinned". Ingesting a 07:49 clip after a 09:30 render replaces the 09:30 settings with the older run's.
- In the exact shape `test_ingest_never_writes_into_the_folder_it_reads` uses (no script, no env), the settings written are `{'args': None, 'argv': [], 'env': {}, 'script': {}}`, so CURRENT becomes empty.
- Only a prior `pin` prevents it. No test asserts CURRENT after an ingest.

**2. BLOCKING — an ingested pod record describes the ingesting machine, not the run** (`render_log.py:219-223`, `:380-383`, `:285`)
- Master: n/a.
- Branch: the own-record path keeps `settings` and `git`, but `record()` recomputes the rest locally:
  - `host` is `socket.gethostname()` and `cwd` is `os.getcwd()` of the home PC.
  - `inputs` is rebuilt with `inputs_of()` on the home PC. The pod's script hash, site fingerprint and song hash are dropped. If the same path exists at home, the current local file is hashed and reported as the run's input.
- The pod's `render-record.json` is skipped by `outputs_of` (`:169`), so the original is never copied into the store.
- `r.source = None` means no `script.py` is stored, yet `CURRENT.json`'s `script_copy` (`:285`) points at `<record_dir>/script.py`, which does not exist.
- This contradicts `:14` ("a pod's frames carry their settings home") and the comment at `:382`.

**3. BLOCKING — the `run` wrapper treats a `.blend` scene as the script** (`render_log.py:346`, `:205-207`, `:241-242`)
- Master: n/a.
- Branch: for `run -- blender -b scene.blend -P render.py`, `script` is the first argument ending `.py` or `.blend`, which is `scene.blend`.
- `Run.__init__` then reads the whole binary scene into memory as UTF-8 with `errors='replace'`, with no size cap.
- `write()` saves that lossy text as `script.py` in the store.
- The real `render.py` is never captured, and `argv` becomes everything after the `.blend`.
- This contradicts "script.py: a copy of the script exactly as it ran" (`:10`) and "a few small files" (`:31`), for the Blender case the wrapper is documented for (`:18`).

**4. BLOCKING — `dirty_files` loses the first character of the first filename** (`render_log.py:189` with `:56`)
- Master: n/a.
- Branch: `_git()` returns `stdout.strip()`, which strips the leading space of the first porcelain line. ` M tools/film/x.py` becomes `M tools/film/x.py`, and `l[3:]` gives `ools/film/x.py`.
- It triggers whenever the first status line is an unstaged modification, the most common dirty state.
- Low severity, deterministic, one-line fix (use `rstrip`, or don't strip for `status`).

## NON-BLOCKING (known gaps)

**Contract drift**

- **NON-BLOCKING — the "cannot be skipped" hook is not installed anywhere.** The docstring (`:16`) says the render script calls `begin(out, __file__)`. There is no `render_film.py` or `preflight.py` in this tree, and the diff touches no render script. `test_render_film_calls_the_hook` (`test_render_log.py:156-162`) therefore always skips. `ARG_NAMES` (`:45`) and the `import preflight` path (`:142-148`) cannot be checked against real code.
- **NON-BLOCKING — `pin --project` is documented but not accepted.** Usage at `:24` lists it; the parser at `:461` has no `--project`, so argparse exits 2.
- **NON-BLOCKING — the store fallback is not "beside this repo".** `:78` resolves to `<this checkout>/render-records`, inside the worktree. If git is missing or older than 2.31 (no `--path-format`), records are lost when the worktree is deleted, which is the case `:27-28` promises to avoid.
- **NON-BLOCKING — the git call count is understated.** `:31-32` says up to four calls; the start makes five (`store_root` plus four in `git_state`), so the worst case is about 50 s of timeouts before the render starts.

**Wrong or fabricated values on edge inputs**

- **NON-BLOCKING — failed exits can be recorded as `ok` and become CURRENT** (`:325-334`). Only calls through the patched `sys.exit` attribute are seen. `raise SystemExit(3)`, the builtin `exit(3)` and `from sys import exit` taken before `begin()` all bypass it; atexit then records exit 0. Whether the real script does this is unverifiable here.
- **NON-BLOCKING — SIGTERM (pod preemption) leaves status `started`.** The docstring's "any exit" (`:17`) covers it only for SIGKILL (`:35`).
- **NON-BLOCKING — ingest invents times** (`:257-258`, `:408-411`). Without `--ended`, or for a killed pod's record, `ended` is the ingest time and `runtime_s` is about 0. Without `--started`, `started` is now.
- **NON-BLOCKING — ingest crashes on a timestamp without a UTC offset.** `--ended 2026-12-19T07:59:00` with a missing or offset-aware `--started` raises `TypeError` at `:409`; only `ValueError` is caught.
- **NON-BLOCKING — `begin(None)` writes no record.** `outputs_of` calls `os.path.abspath(None)` at `:163` before its own `if not out` guard.
- **NON-BLOCKING — input hashes are taken again at finish** (`:223`). A script edited during a long render gets a hash that no longer matches the stored `script.py`.
- **NON-BLOCKING — `FILM_LOOK` does not round-trip for scalars.** A JSON string or number is parsed at `:121-123` and exported differently at `:426`.

**Unbounded work, races, overwrites**

- **NON-BLOCKING — only `fNNNNN.(jpg|png|exr)` frames in the top folder are counted, not hashed** (`:170`). Blender's default `0001.png` naming, or frames in subfolders, means every frame is listed in `record.json` and fully hashed, at both begin and finish.
- **NON-BLOCKING — the global `os._exit` patch is inherited by forked children** (`:312-317`). On Linux a `multiprocessing` child exits through `os._exit`, so it would finish the record, append to INDEX and set CURRENT while the render is still running.
- **NON-BLOCKING — two runs with the same label in the same second share a record folder** (`:211-213`). The folder is picked by `exists()` but created later.
- **NON-BLOCKING — a side file can overwrite the record** (`:266`). Files are copied by basename, so a top-level `record.json` in the output folder, or `--log record.json`, replaces the store's own.
- **NON-BLOCKING — the `run` wrapper can crash mid-render** (`:359-367`). Any exception other than `KeyboardInterrupt` in the output loop leaves the record at `started` and the child running. A likely trigger on Windows with redirected stdout is `UnicodeEncodeError` on a replaced character. `Run(...).begin()` at `:348` is also unguarded, unlike the hook path.

**Security**

- **NON-BLOCKING — `current --env` output is not safe to `eval` after ingesting an untrusted folder** (`:425-427`). Values are quoted, but keys from an ingested `render-record.json` or `--env NAME=value` are printed unvalidated into `export %s=...`. The prefix filter only applies to the live-environment path.
- **NON-BLOCKING — credentials could be persisted.** Every `FILM_*`, `RENDER_*`, `BLENDER_*` and `CYCLES_*` variable and the full command line go into `record.json`, `CURRENT.json` and the `render-record.json` that travels with the output folder (`:115-125`). No such variable is shown to exist.
- No SQL or shell-string execution: all subprocess calls use argument lists. No sends, payments or deletions.

## Tests

The hook tests are real: they run a subprocess through `os._exit`, an exception and `sys.exit`, and cover the pinned, store-unwritable, wrapper and ingest-no-write cases. I see no test that cannot pass.

Untested paths:
- the real hook in a render script (always skipped)
- `named_args` / `ARG_NAMES`
- `inputs_of` (site, preflight, song)
- CURRENT after an ingest
- `host` and `inputs` after an ingest
- a `.blend` or `.py` in a `run` command
- `dirty_files`
- `--script-rev`
- `list`
- `pin --project`
- timestamps without an offset
- output frames not named `fNNNNN`

BLOCKING COUNT(quoted): 4

VERDICT(quoted): FINDINGS

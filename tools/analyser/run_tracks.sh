#!/usr/bin/env bash
# analyse the listed tracks one after another, each through hwq (one heavy job at a time): id|file|title ...
# usage: tools/analyser/run_tracks.sh <stems dir> <report dir> id|path|title [...]
set -u -o pipefail; ST="$1"; RP="$2"; shift 2; cd "$(dirname "$0")/../.."
for spec in "$@"; do IFS="|" read -r id f title <<<"$spec"; [ -f "$f" ] || f="$ST/../$f"
  name="$(basename "${f%.*}")"
  # 1. stems (demucs, on the GPU), 2. notes of the pitched stems (Basic Pitch), 3. the analysis and cue sheet
  [ -f "$ST/htdemucs/$name/vocals.wav" ] || hwq run --gb 8 --label "demucs $id" -- python -m demucs -n htdemucs -o "$ST" "$f" 2>&1 | grep -v '^\[hwq\]   ' | tail -2
  [ -f "$ST/htdemucs/$name/other.notes.json" ] && [ -f "$ST/htdemucs/$name/bass.notes.json" ] && [ -f "$ST/htdemucs/$name/vocals.notes.json" ] || hwq run --gb 4 --label "basic-pitch $id" -- "${BASIC_PITCH_PY:-C:/caches/venv-basicpitch/Scripts/python.exe}" -u tools/analyser/transcribe.py "$ST" "$name" other bass vocals 2>&1 | grep -v '^\[hwq\]   \|Tensorflow\|Predicting'
  # a failed separation or transcription stops this track: no analysis on half the stems or on stale notes
  for k in drums bass other vocals; do [ -f "$ST/htdemucs/$name/$k.wav" ] || { echo "FAILED $id: no $k stem"; continue 2; }; done
  for k in other vocals; do [ -f "$ST/htdemucs/$name/$k.notes.json" ] || { echo "FAILED $id: no $k notes"; continue 2; }; done
  hwq run --gb 4 --label "analyser $id" -- python -u tools/analyser/analyse.py "$f" --id "$id" --title "$title" --stems "$ST" --out mus/cues --report "$RP" 2>&1 | grep -v '^\[hwq\]   ' || { echo "FAILED $id: analyser"; continue; }
  # 4. the lines and the notes on the music: section lines moved to the bar where the music changes (drop_align.py), every onset
  # on the 16th grid and ghost notes removed with the stems (note_fit.py); then the scenes are composed on them
  hwq run --gb 3 --label "fit $id" -- bash -c "python -u tools/analyser/drop_align.py '$f' '$id' && python -u tools/analyser/note_fit.py '$id' '$ST/htdemucs/$name' --song '$f'" 2>&1 | grep -v '^\[hwq\]   ' || { echo "FAILED $id: fit"; continue; }
  # 4b. the patterns: each pitched part's repeated phrases written as one shape every time they return (tools/analyser/motifs.py;
  # the vocal read off its stem's own pitch). The pad waits on Lloyd's answer to the Dream Dog pad clip (2026-12-15)
  hwq run --gb 3 --label "motifs $id" -- python -u tools/analyser/motifs.py "$id" "$ST/htdemucs/$name" --parts vocal,bass,synth-A,synth-B,synth-C 2>&1 | grep -v '^\[hwq\]   ' || { echo "FAILED $id: motifs"; continue; }
  # 5. the designer's scenes: one lead, one support, the rest dark (mus/compose.js), written into the cue sheet
  node tools/analyser/compose.mjs "$id" || echo "FAILED $id: compose"
done

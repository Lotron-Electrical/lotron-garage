#!/usr/bin/env bash
# go_film.sh <orbit|wander> [first last [piece [minutes]]]: render a film on one prepaid Colab L4 card, 1080 x 1920, 64 samples, in pieces of about 25 minutes.
# Each piece comes home before the next starts; frames already home are skipped, so the same line carries on after a drop.
# No new piece starts after <minutes> (default 195). The card is always stopped at the end. Stops after 3 pieces in a row bring nothing.
cd "$(dirname "$0")" || exit 1; F=$1; A=${2:-0}; Z=${3:-1799}; N=${4:-60}; M=${5:-195}; T0=$(date +%s)
case "$F" in orbit|wander) ;; *) echo "usage: go_film.sh <orbit|wander> [first last [piece [minutes]]]"; exit 2;; esac
export PYTHONIOENCODING=utf-8 PYTHONUTF8=1 NO_COLOR=1 TERM=dumb; C="${COLAB:-$HOME/.venvs/colab-cli/Scripts/colab.exe}"; D=frames-$F; mkdir -p "$D"
card() { "$C" sessions </dev/null | grep -q '^\[garage\]'; }
trap 'card && "$C" stop -s garage </dev/null; rm -f b.tgz piece.tgz; "$C" usage </dev/null' EXIT
bad=0
while :; do
  J=$(python film_jobs.py "$F" "$D" "$A" "$Z" "$N") || exit 1
  [ -z "$J" ] && { echo "DONE: $F $A to $Z home, $(ls "$D" | wc -l) frames in $D"; exit 0; }
  [ $(( $(date +%s) - T0 )) -gt $((M * 60)) ] && { echo "TIME: $(ls "$D" | wc -l) frames in $D, run the same line again"; exit 0; }
  if ! card; then tar czf b.tgz --exclude='./frames-*' --exclude='./*.tgz' --exclude=./song.mp3 --exclude='./*.mp4' . || true
    "$C" new -s garage --gpu L4 </dev/null && "$C" upload -s garage b.tgz /content/b.tgz </dev/null && "$C" exec -s garage --timeout 0 -f setup_vm.py </dev/null; fi
  before=$(ls "$D" | wc -l); rm -f piece.tgz; P=$(echo "$J" | python -c "import json,sys; print(json.load(sys.stdin)[0][0])")
  "$C" exec -s garage --timeout 0 --env "JOBS=$J" -f run_film.py </dev/null
  echo "import subprocess; subprocess.run('cd /content/out && tar czf /content/out.tgz $P', shell=True)" > tar_vm.py; "$C" exec -s garage -f tar_vm.py </dev/null >/dev/null
  "$C" download -s garage /content/out.tgz piece.tgz </dev/null && tar xzf piece.tgz --strip-components=1 -C "$D"
  after=$(ls "$D" | wc -l); echo "$(date +%T) $F: $after frames home"
  if [ "$after" -gt "$before" ]; then bad=0; else bad=$((bad+1)); card && "$C" stop -s garage </dev/null; fi
  [ "$bad" -ge 3 ] && { echo "STOPPED: 3 pieces in a row brought nothing"; exit 1; }
done

#!/usr/bin/env bash
# go_film.sh <orbit|wander> [first last [minutes]]: render a film on one prepaid Colab L4 card, 1080 x 1920, 64 samples.
# The card renders on its own; every 2 minutes this looks in and brings new frames home, so a lost connection loses nothing and a lost card loses about 2 minutes.
# Frames already home are skipped: the same line carries on, in the same look only (film_jobs.py refuses a folder of another look). Ends after <minutes> (default 225) or when all are home, and always stops the card.
# GPU=G4 asks for a faster card (default L4); refused or stalled, it goes back to L4. 25 minutes with no new frame starts a fresh card; three of those in a row stop it.
cd "$(dirname "$0")" || exit 1; F=$1; A=${2:-0}; Z=${3:-1799}; M=${4:-225}; T0=$(date +%s)
case "$F" in orbit|wander) ;; *) echo "usage: go_film.sh <orbit|wander> [first last [minutes]]"; exit 2;; esac
export PYTHONIOENCODING=utf-8 PYTHONUTF8=1 NO_COLOR=1 TERM=dumb; C="${COLAB:-$HOME/.venvs/colab-cli/Scripts/colab.exe}"; C=$(cygpath -m "$C" 2>/dev/null || echo "$C"); [ -x "$C" ] || { echo "STOPPED: no Colab program at $C"; exit 1; }; D=frames-$F; mkdir -p "$D"; WAIT=${WAIT:-120}; STALL=${STALL:-1500}
cl() { python call_limit.py "$1" "$C" "${@:2}" </dev/null; }   # no call to Colab may hang the film
home_list() { python -c "import film_jobs,sys; print(film_jobs.home(sys.argv[1]))" "$D"; }   # the finished frames at home, by number
count() { grep -oE '[0-9]+' <<<"$1" | wc -l; }
card() { cl 60 sessions | grep -q '^\[garage\]'; }
kit() { for n in r34-plain.glb decor2.glb decor2.json tex amp.json gain.json cells.json calm.json; do [ -e "$n" ] || { echo "STOPPED: $n is not in this folder, no card taken. The car, room, show pictures and song tables are kept outside the repo: render-records/garage-film, full-look-1220-kit and cycles-films-1220"; return 1; }; done; }   # asked only before a new card: a card at work needs none of it
set_up() { for t in 1 2 3; do cl 600 upload -s garage b.tgz /content/b.tgz && cl 600 exec -s garage --timeout 0 -f setup_vm.py && return 0; done; return 1; }   # a dropped upload left a card with no film on it (22 Dec)
stop_card() { card && cl 60 stop -s garage; }
trap 'stop_card; rm -f b.tgz new.tgz; cl 60 usage' EXIT
bad=0; nokit=0; seen=$(date +%s)
while :; do
  J=$(python film_jobs.py "$F" "$D" "$A" "$Z" 1800) || exit 1
  [ -z "$J" ] && { echo "DONE: $F $A to $Z home, $(ls "$D" | wc -l) frames in $D"; exit 0; }
  [ $(( $(date +%s) - T0 )) -gt $((M * 60)) ] && { echo "TIME: $(ls "$D" | wc -l) frames in $D, run the same line again"; exit 0; }
  if card; then nokit=0; elif ! kit; then nokit=$((nokit+1))
  else nokit=0; tar czf b.tgz --exclude='./frames-*' --exclude='./*.tgz' --exclude=./song.mp3 --exclude='./*.mp4' . || true
    if ! cl 300 new -s garage --gpu "${GPU:-L4}"; then echo "NO CARD: ${GPU:-L4} refused, L4 next"; GPU=L4; else set_up || { echo "SETUP FAILED: fresh card"; stop_card; bad=$((bad+1)); [ "$bad" -ge 3 ] && { echo "STOPPED: three cards in a row would not set up"; exit 1; }; sleep "$WAIT"; continue; }; fi; seen=$(date +%s); fi
  H=$(home_list) || exit 1; before=$(count "$H"); rm -f new.tgz
  cl 150 exec -s garage --timeout 90 --env "JOBS=$J" --env "HAVE=$H" -f film_vm.py 2>&1 | grep -E '^FILM|Error' | cut -c1-200
  cl 300 download -s garage /content/new.tgz new.tgz >/dev/null 2>&1 && tar xf new.tgz -C "$D"
  N=$(home_list) || exit 1; after=$(count "$N"); echo "$(date +%T) $F: $after frames home"
  if [ "$after" -gt "$before" ]; then bad=0; nokit=0; seen=$(date +%s)
  elif [ $(( $(date +%s) - seen )) -gt "$STALL" ]; then bad=$((bad+1)); stop_card; GPU=L4; fi
  [ "$bad" -ge 3 ] && { echo "STOPPED: three cards in a row brought nothing"; exit 1; }
  [ "$nokit" -ge 3 ] && exit 1   # no kit, and three times no card seen and no frame fetched: a card at work can look gone once
  sleep "$WAIT"
done

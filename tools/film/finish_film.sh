#!/usr/bin/env bash
# finish_film.sh <orbit|wander> <proof dir>: once all 1,800 frames are home, make the film with the song, a phone copy of about 63 MB, and the sheets to look it over.
# Refuses (exit 1) while a frame is missing. Both films are read back by reel.py --check. Run it through hwq: two encodes, one after the other, about 20 minutes on a busy PC.
cd "$(dirname "$0")" || exit 1; F=$1; O=$2; [ -n "$F" ] && [ -d "$O" ] || { echo "usage: finish_film.sh <orbit|wander> <proof dir>"; exit 2; }
n=$(ls "frames-$F" | grep -c '^f[0-9]*\.jpg$'); [ "$n" -eq 1800 ] || { echo "FINISH REFUSED: $n of 1800 frames home"; exit 1; }
python -u film_sheets.py "frames-$F" "$O/$F" || exit 1
python -u reel.py "frames-$F" song.mp3 "$F.mp4" || exit 1
ffmpeg -y -v error -i "$F.mp4" -c:v libx264 -preset medium -b:v 8200k -maxrate 12000k -bufsize 16000k -pix_fmt yuv420p -c:a copy -movflags +faststart "$O/$F.mp4" && python reel.py --check "$O/$F.mp4" && ls -l "$F.mp4" "$O/$F.mp4"

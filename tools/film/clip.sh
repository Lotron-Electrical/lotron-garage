#!/usr/bin/env bash
# clip.sh <orbit|wander> <first> <last> <out.mp4>: a short piece of the film with its own part of the song
cd "$(dirname "$0")" || exit 1; N=$(( $3 - $2 + 1 )); S=$(python -c "print($2/30)"); L=$(python -c "print($N/30)")
for i in $(seq "$2" "$3"); do [ -s "frames-$1/f$(printf %05d "$i").jpg" ] || { echo "CLIP REFUSED: frame $i missing"; exit 1; }; done
ffmpeg -y -v error -framerate 30 -start_number "$2" -i "frames-$1/f%05d.jpg" -ss "$S" -i song.mp3 -map 0:v -map 1:a -frames:v "$N" -t "$L" -c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p -c:a aac -b:a 192k -movflags +faststart "$4"

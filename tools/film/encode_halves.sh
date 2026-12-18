#!/usr/bin/env bash
# encode.sh <framesA dir> <framesB dir> <out.mp4> : first half 0..743, second half 720..1439, 1 s dissolve over the shared second.
set -euo pipefail
A=$(cygpath -m "$1"); B=$(cygpath -m "$2"); O=$(cygpath -m "$3")
ffmpeg -y -v error -framerate 24 -start_number 0 -i "$A/f%05d.jpg" -framerate 24 -start_number 720 -i "$B/f%05d.jpg" \
  -filter_complex "[0:v]tpad=start_mode=clone:start=2:stop_mode=clone:stop=2,tmedian=radius=2,settb=1/24,setpts=N/24/TB,format=yuv420p[a];[1:v]tpad=start_mode=clone:start=2:stop_mode=clone:stop=2,tmedian=radius=2,settb=1/24,setpts=N/24/TB,format=yuv420p[b];[a][b]xfade=transition=fade:duration=1:offset=30,format=yuv420p[v]" \
  -map "[v]" -c:v libx264 -preset slow -crf 22 -pix_fmt yuv420p -movflags +faststart -r 24 "$O"
ffprobe -v error -show_entries format=duration,size -of default=nw=1 "$O"

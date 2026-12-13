#!/bin/bash
# render the given songs one at a time, then a contact sheet each: bash tmp/all.sh <tag> id...
cd "C:/Users/Lloyd Gibbs/Claude Projects/lotron-garage-wt-variety-1214"
tag=$1; shift
for id in "$@"; do node tmp/render.mjs $id tmp/clips/$id-$tag.mp4 2>&1 | tail -1
  ffmpeg -v error -y -i tmp/clips/$id-$tag.mp4 -vf "fps=1/3,scale=120:-1,drawtext=fontfile='C\:/Windows/Fonts/arial.ttf':text='%{pts\:hms}':x=2:y=2:fontsize=11:fontcolor=yellow,tile=10x7" tmp/sheets/$id-$tag-%02d.jpg
  node tmp/loud.mjs $id 3 tmp/clips/$id-$tag.mp4 > tmp/sheets/$id-$tag-loud.txt; done
echo ALLDONE

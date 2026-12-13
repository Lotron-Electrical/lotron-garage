#!/bin/bash
# render a span and print mean light per 3 s (same measure as loud.mjs): bash tmp/seglum.sh id t0 dur
cd "C:/Users/Lloyd Gibbs/Claude Projects/lotron-garage-wt-variety-1214"
node tmp/render.mjs $1 tmp/seg-$1.mp4 $2 $3 > /dev/null 2>&1
ffmpeg -v error -i tmp/seg-$1.mp4 -vf fps=2,scale=30:35 -f rawvideo -pix_fmt gray - | node -e "
const b=require('fs').readFileSync(0),fr=1050,o=[];for(let i=0;i*fr<b.length;i+=6){let s=0,c=0;for(let j=i;j<i+6&&j*fr<b.length;j++)for(let k=0;k<fr;k++){s+=b[j*fr+k];c++}o.push((+process.argv[1]+i/2).toFixed(0)+'/'+(s/c).toFixed(0))}console.log(o.join(' '))" $2

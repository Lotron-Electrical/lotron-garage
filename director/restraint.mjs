// The white limit, held on the finished picture (Lloyd 2026-12-17: "So that means it didn't meet my brief that I asked for").
// It used to live inside one drawing module and went with it when the show was rewritten on 18 Dec. Drum crests, struck notes
// and held chords each whiten their own strokes, so only the total can be held. Past the share of white the hand-made Dream
// Dog show carries, just the brightest part of the lit figure stays white; the rest gets its own colour back at the same
// strength. Scenes under the loud line (energy .55, as in ensemble.mjs) ease out of it and quiet ones are never touched.
// A pure function of the frame: a seek draws the same picture.
const {min,max,sqrt,floor}=Math;
const clip=x=>min(1,max(0,x)),ease=x=>clip(x)**2*(3-2*clip(x));
const shown=v=>v>0?sqrt(v/(v+.44)):0;            // the panel's display curve (preview.mjs)
const light=(r,g,b)=>.2126*shown(r)+.7152*shown(g)+.0722*shown(b);
const W=22,H=17,LIT=.18,FROM=.14,FULL=.28,KEEP=.22;
export function restrain(player,energyAt=()=>1){
 const probe=[0,0,0],lum=new Float64Array(W*H);
 let hold=0,cut=1;
 function frame(t){
  player.frame(t);
  hold=0;
  const loud=ease((energyAt(t)-.4)/.15);
  if(!loud)return;
  let n=0,pale=0;
  for(let j=0;j<H;j++)for(let i=0;i<W;i++){
   probe[0]=probe[1]=probe[2]=0;
   player.add((i+.5)/(W/2)-1,(j+.5)/(H/2)-1,probe);
   const [r,g,b]=probe,y=light(r,g,b);
   if(!(y>LIT))continue;
   lum[n++]=y;
   const hi=shown(max(r,g,b)),lo=shown(min(r,g,b));
   pale+=ease((.38-(hi-lo)/hi)/.14)*ease((y-.36)/.14);
  }
  if(n<4)return;
  hold=loud*ease((pale/n-FROM)/(FULL-FROM));
  if(hold)cut=lum.subarray(0,n).sort()[floor((1-KEEP)*(n-1))];
 }
 function add(x,y,o){
  player.add(x,y,o);
  if(!hold)return o;
  const hi=max(o[0],o[1],o[2]);
  if(!(hi>0))return o;
  const core=ease((light(o[0],o[1],o[2])-cut)/(.16*cut));
  const white=max(0,min(o[0],o[1],o[2]))*.88*hold*(1-core),k=hi/(hi-white);
  for(let j=0;j<3;j++)o[j]=(o[j]-white)*k;
  return o;
 }
 return {frame,add};
}

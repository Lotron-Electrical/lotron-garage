// Steady room (flicker 1219, Lloyd 2026-12-18 "High frequency flashing is bad. Unless it's a strobe effect intentionally" and
// "we have lost so much detail in the visual representation of the music").
// Every layer of the show lights a hit in its own way, and a hit on a held figure lifts the whole ceiling 15 to 60 % in a frame or two,
// five times a second. Rather than chase that into each layer, the room level is held here: the mean light of the whole ceiling
// (read from a coarse 11 x 9 grid of the finished picture, through the display curve of preview.mjs) follows a slow glide of
// itself, and the picture is scaled to it. A hit still draws its own ring, bar or spark in its own place, it can no longer
// pump the whole room. A swell over a second or a scene change (a slow move) passes through untouched.
// The director has no strobe scene, so nothing deliberate is flattened; a strobe added later must bypass this.
// Stateful on purpose and cheap: 99 probes a frame, no allocation. A seek (time going backwards, or a gap over 1 s) snaps.
const {exp,sqrt,min,max}=Math;
const GX=22,GY=17,TAU=.35,FLOOR=.02,LOW=.6,HIGH=1.2;
const seen=v=>{v=max(0,v);return sqrt(v/(v+.44))};
export function steady(add){
 const probe=[0,0,0];
 let level=null,last=-Infinity,gain=1;
 function room(){
  let sum=0;
  for(let j=0;j<GY;j++)for(let i=0;i<GX;i++){
   add((i+.5)/(GX/2)-1,(j+.5)/(GY/2)-1,probe);
   sum+=.2126*seen(probe[0])+.7152*seen(probe[1])+.0722*seen(probe[2]);   // the luminance the eye reads, as the flicker test measures it
  }
  return sum/(GX*GY);
 }
 function frame(t){
  const now=room(),dt=t-last;
  if(level===null||dt<0||dt>1)level=now;
  else if(dt>0)level+=(now-level)*(1-exp(-dt/TAU));
  last=t;
  gain=min(HIGH,max(LOW,(level+FLOOR)/(now+FLOOR)));
 }
 // the picture's scale: the display curve is about a square root of the light, so the light is scaled by the gain squared
 return {frame,scale:()=>gain*gain,gain:()=>gain};
}

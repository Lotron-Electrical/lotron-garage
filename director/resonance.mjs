import {blossom} from './drone.mjs?v=45';
import {solo,chorus} from './voices-stage.mjs?v=46';
const {min,max,abs}=Math;
const clip=x=>min(1,max(0,x)),ease=x=>clip(x)**2*(3-2*clip(x));
const blend=(a,b,u)=>a+(b-a)*u;
const begin=r=>r.start;
const RISE=.09,BAND=.2,LIFT=.5,EDGE=.2;   // drum answer on a held figure: rise time (s), band width, lift of the figure, silver edge
function last(a,t,get){return a.findLastIndex(v=>get(v)<=t)}
export function sustained(stage,s,song){
 const h=s.composition.harmony;
 const regions=h?.regions??[];
 const tied=s.composition.development?.continuous&&s.direction.drums?.length;
 if(!regions.length&&!tied)return stage;
 const {harmonicId:id}=s.composition,per=s.per;
 // A long chord can own the outline without hiding interlocking
 // drums beneath it. Keep timing and position for the two rhythms
 // independent. This only lights existing strokes of the harmony.
 let owned;
 function articulate(paint,block,t){
  const strikes=block.lanes.flatMap(({positions,notes},lane)=>{
   const n=notes.findLast(n=>n.at<=t);
   if(!n)return [];
   const dt=t-n.at,span=per*(lane?.52:.63);
   if(dt>=span)return [];
   const latest=(lane?s.backbeat:s.feet)?.findLast(e=>e[0]<=t);
   if(latest?.[0]===n.at)owned[lane?'snare':'kick']=true;
   const location=(n.location+.5)/positions.length;
   const theta=id.turn+Math.PI*(location-.5);
   // Rises over 90 ms, never in one frame: a drum hit that lights the held figure outright pumps the whole ceiling at the
   // tempo (flicker 1219, Lloyd 2026-12-18 "High frequency flashing is bad").
   const glow=n.v*ease(dt/RISE)*(1-ease(dt/span));
   return [{glow,co:Math.cos(theta),si:Math.sin(theta),lane,progress:ease(dt/span)}];
  });
  if(!strikes.length)return paint;
  return (x,y,o)=>{
   paint(x,y,o);
   const r=Math.hypot(x,y),envelope=clip(5*max(...o));
   if(!envelope)return;
   for(const {lane,glow,co,si,progress} of strikes){
    const edge=lane?y*co-x*si:x*co+y*si;
    const distance=lane?abs(edge)-(.67-.46*progress):r-(.16+.47*progress);
    const weight=glow*envelope*(.16+.84*(1-ease(abs(distance)/BAND)));
    // A short silver edge for the high line, coloured inner light
    // for the low line. Neither pushes or restarts the held notes.
    for(let j=0;j<3;j++)o[j]+=weight*(lane?EDGE+.12*Number(j===2):.08+LIFT*o[j]);
   }
  };
 }
 const a=new Float64Array(3),b=new Float64Array(3);
 let now,prior,weight,dry;
 function build(r,t){
  const drone=h.drones.find(v=>v.high===r.high&&v.start<=t&&t<v.end);
  const ring=drone&&blossom(drone,t,per,id);
  if(r.high)return chorus(r,s,t,id,ring,owned);
  return solo(r,t,per,id,ring);
 }
 let render;
 function frame(t){
  const i=last(regions,t,begin),r=regions[i];
  // Perform after combining the new phrase and its retiring harmony.
  // An articulation crossing the downbeat belongs to its own release.
  const low=r&&!r.high&&t<r.end;
  const block=(low||tied)&&s.direction.drums?.findLast(b=>b.start<=t&&t<b.end+.63*per);
  owned={kick:false,snare:false};
  render=block?articulate(add,block,t):add;
  now=prior=null;dry=false;weight=1;
  const release=min(.45,per*.72);
  if(!r||t>=r.end+release){dry=true;stage.frame(t);return}
  if(t>=r.end){
   prior=build(r,r.end-1/48);
   const cadence=s.direction.cues.some(q=>q.kind==='resolve'&&abs(q.start-r.end)<per/8);
   weight=blend(cadence?.37:.12,1,ease((t-r.end)/release));
   stage.frame(t);return;
  }
  now=build(r,t);
  // An unbroken pad continues straight across a foreground exchange.
  // Never crossfade a rotating figure against a stationary copy of itself.
  if(r.reply&&h.drones.some(d=>!d.high&&r.start>=d.start+per*1.6&&r.start+release<=d.end-per*1.35))return;
  // A percussive arrival needs its own visible attack. A soft vocal
  // entrance keeps the long dissolve. Hold the *previous* sample until
  // it retires, so the new chord cannot take over the outgoing layer.
  const transfer=r.played?min(.27,.42*per):release;
  if(t-r.start<transfer){
   const attack=r.played?.55:r.high?.42:.12;
   weight=blend(attack,1,ease((t-r.start)/transfer));
   if(r.linked)prior=build(h.regions[i-1],r.start-1/48);
   else stage.frame(max(0,r.start-1/48));
  }
 }
 function add(x,y,out){
  if(dry)return stage.add(x,y,out);
  if(now)now(x,y,a);else stage.add(x,y,a);
  if(weight===1){for(let k=0;k<3;k++)out[k]=a[k];return out}
  if(prior)prior(x,y,b);else stage.add(x,y,b);
  for(let k=0;k<3;k++)out[k]=a[k]*weight**2+b[k]*(1-weight)**2;
  return out;
 }
 return {frame,add(x,y,out){render(x,y,out);return out}};
}

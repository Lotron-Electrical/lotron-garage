import {blossom} from './drone.mjs';
import {solo,chorus} from './voices-stage.mjs';
const {min,max,abs}=Math;
const clip=x=>min(1,max(0,x)),ease=x=>clip(x)**2*(3-2*clip(x));
const blend=(a,b,u)=>a+(b-a)*u;
const begin=r=>r.start;
function last(a,t,get){return a.findLastIndex(v=>get(v)<=t)}
export function sustained(stage,s,song){
 const h=s.composition.harmony;
 if(!h?.regions.length)return stage;
 const {harmonicId:id}=s.composition,per=s.per;
 const a=new Float64Array(3),b=new Float64Array(3);
 let now,prior,weight,dry;
 function build(r,t){
  const drone=h.drones.find(v=>v.high===r.high&&v.start<=t&&t<v.end);
  const ring=drone&&blossom(drone,t,per,id);
  return r.high?chorus(r,s,t,id,ring):solo(r,t,per,id,ring);
 }
 function frame(t){
  const i=last(h.regions,t,begin),r=h.regions[i];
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
 return {frame,add};
}

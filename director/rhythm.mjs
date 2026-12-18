// Quantisation is a description of attacks that exist in the recording.
// at is immutable. slot is a spatial address, never a playback time.
const {round,abs,min,max,floor}=Math;
const mod=(x,d)=>(x%d+d)%d;
function nearest(beat,model) {
 const base=floor(beat);
 let pick=base,err=beat-base;
 for(const step of model.steps){
  const delta=beat-(base+step);
  if(abs(delta)<abs(err)){pick=base+step;err=delta}
 }
 return [pick,err];
}
const metres=[
 {name:'straight',steps:[.25,.5,.75,1]},
 {name:'triplets',steps:[1/3,2/3,1]},
 {name:'swing',steps:[.5*.6,.5,.5+.5*.6,1]},
 {name:'shuffle',steps:[1/3,.5,5/6,1]}
];
function fit(events,origin,per){
 // Weighted robust fit. For small samples, weak repetition or uncertain
 // timing keep the straight grid only as a coarse coordinate system.
 let best={name:'unresolved',steps:metres[0].steps,phase:0,weight:0};
 if(events.length<8)return best;
 const total=events.reduce((s,e)=>s+e.weight,0);
 for(const model of metres)for(let q=-5;q<=5;q++){
  const phase=q/64;
  let inliers=0,weight=0;
  const repeated=new Map();
  for(const e of events){
   const [pos,residual]=nearest((e.at-origin)/per-phase,model);
   const w=max(0,1-(residual/.085)**2)**2;
   weight+=w*e.weight;
   if(w>.32){
    inliers++;
    const index=e.voice+'-'+mod(round(pos*60),240);
    if(!repeated.has(index))repeated.set(index,new Set());
    repeated.get(index).add(floor(pos/4));
   }
  }
  const support=[...repeated.values()].reduce((v,b)=>v+max(0,b.size-1),0);
  if(support<3||inliers<events.length*.43)continue;
  const score=weight/total+.24*support/events.length-.54*abs(phase)-(model.name==='straight'?0:.036);
  if(score>best.weight&&score>.42)best={...model,phase,weight:score};
 }
 return best;
}
export function rhythmMap(song){
 const {per,bars}=song;
 const events=[song.kicks,song.snares,song.hats,song.notes].flatMap((row,i)=>
  row.filter(e=>e[1]>.24).map(([at,v])=>({voice:i,at,weight:(.4+.6*v)*(i===3?.65:1)}))
 ).sort((a,b)=>a.at-b.at);
 const blocks=[],origin=bars[0]??0;
 for(let i=0;i<bars.length;i+=4){
  const start=bars[i],end=bars[i+4]??song.dur;
  const sample=events.filter(e=>e.at>=start&&e.at<end);
  const model=fit(sample,start,per);
  const quantise=e=>{
   const [position,err]=nearest((e.at-start)/per-model.phase,model);
   const slot=mod(round(15*position*4),240);
   return {at:e.at,voice:e.voice,bar:floor(position/4),slot,offset:err*per};
  };
  const notes=sample.map(quantise);
  const valid=notes.filter(e=>abs(e.offset)<.085*per);
  const rows=new Map();
  if(model.weight)for(const n of valid){
   const tag=n.voice+'/'+n.slot;
   if(!rows.has(tag))rows.set(tag,new Set());
   rows.get(tag).add(n.bar);
  }
  const repeats=[...rows].filter(([,b])=>b.size>=2).map(([key,b])=>{
   const [voice,slot]=key.split('/').map(Number);
   return {voice,slot,bars:b.size};
  });
  blocks.push({start,end,...model,notes,repeats});
 }
 return {origin,per,blocks};
}
export function address(map,at){
 const b=map.blocks.findLast(q=>at>=q.start);
 if(!b?.weight)return {slot:mod(round(4*(at-map.origin)/map.per),16),repeat:false};
 const [position,err]=nearest((at-b.start)/map.per-b.phase,b);
 const key=mod(round(position*60),240);
 const repeat=abs(err)<.085&&b.repeats.some(n=>n.slot===key);
 return {slot:mod(round(key/15),16),repeat};
}

// Separate a recurring pitched subdivision from a sustained voice
// and a regular bass pulse. The grid describes spacing, never timing.
const {abs,max,min,round,floor,sqrt,log2,hypot}=Math;
const clip=x=>max(0,min(1,x));
const sum=a=>a.reduce((z,x)=>z+x,0);
const avg=a=>sum(a)/max(1,a.length);
const quant=(a,p)=>a.length?[...a].sort((x,y)=>x-y)[floor(p*(a.length-1))]:0;
const bin=x=>round(69+12*log2(floor(x/256)/880));
function lowest(a,t){
 let l=0,r=a.length;
 while(l<r){const k=(l+r)>>1;if(a[k].at<t)l=k+1;else r=k}
 return l;
}
function between(events,a,b){return events.slice(lowest(events,a),lowest(events,b))}
function agreement(a,b){
 let both=0,power=0,other=0;
 for(let i=0;i<a.length;i++){
  both+=a[i]*b[i];power+=a[i]**2;other+=b[i]**2;
 }
 return both/max(1e-8,sqrt(power*other));
}
// At each recorded edge compare two frames of pitched evidence against
// the sound already present. A ringing overtone cannot retrigger itself.
function articulations(song){
 const {rate,peaks}=song.voiceFeatures,{E}=song.spectrum;
 const out=[],db=new Float32Array(128),pre=db.slice(),strength=db.slice();
 for(const [at,v] of song.impulses){
  const f=round(at*song.F),k=round(at*rate);
  const rise=[],level=E.map((band,i)=>{
   const energy=sqrt(max(band[f-1]||0,band[f]||0,band[f+1]||0));
   const before=sqrt(((band[f-3]||0)+(band[f-2]||0))*.5);
   rise[i]=max(0,energy-before);return energy;
  });
  const total=hypot(...level),gain=hypot(...rise);
  if(!gain||!total)continue;
  pre.fill(-90);db.fill(-90);strength.fill(0);
  for(const offset of [-3,-2,1,2,3]){
   for(const x of peaks[k+offset]??[]){
    const p=bin(x);
    if(p<36||p>106)continue;
    const a=(x%256)*.5-64;
    if(offset<0)pre[p]=max(pre[p],a);
    else{
     db[p]=max(db[p],a);
     strength[p]+=10**(a/20);
    }
   }
  }
  let pitch=null,top=null,loud=0,clear=0;
  for(let p=43;p<103;p++){
   const entry=db[p]-pre[p];
   if(entry<3||db[p]<-28)continue;
   const size=strength[p]*clip(entry/12);
   if(p<79&&size>loud){pitch=p;loud=size}
   if(p>=59&&size>clear){top=p;clear=size}
  }
  const upper=hypot(rise[3],rise[4],rise[5]),mid=hypot(rise[1],rise[2]);
  const sub=rise[0],shine=hypot(rise[4],rise[5]);
  const n={at,v,pitch,top,mid,upper,sub,shine,
   weight:clip(gain/total),clarity:clip(clear/(4*total)),presence:total};
  out.push(n);
 }
 return out;
}
function bandRows(song,start,end){
 const a=max(0,round(song.F*start)-1),b=max(a+1,round(song.F*end)-1);
 return song.spectrum.E.map(e=>{
  let z=0;
  for(let i=a;i<b;i++)z+=e[i]||0;
  return sqrt(z/(b-a));
 });
}
function makeBars(song,events,feet){
 const {per,bars}=song,tolerance=per/8;
 const rows=[];
 for(let i=0;i<bars.length;i++){
  const from=bars[i],to=bars[i+1]??min(from+4*per,song.dur);
  if(to<=from)continue;
  const notes=between(events,from-tolerance,to-tolerance);
  const slots=Array(16).fill(0),lo=slots.slice(),hi=slots.slice();
  const e=bandRows(song,from,to),power=hypot(...e);
  const confidence=[];
  for(const n of notes){
   const u=(n.at-from)*4/per,j=round(u);
   if(j<0||j>=16)continue;
   n.slot=j;
   const metrical=1-clip(abs(u-j)*2);
   const hit=metrical*n.v;
   if(n.pitch!=null){
    lo[j]=max(lo[j],hit*n.mid);
    confidence.push(metrical);
   }
   hi[j]=max(hi[j],hit*n.upper);
   slots[j]=max(slots[j],hit);
  }
  const strokes=notes.filter(n=>n.pitch!=null&&n.v>=.36);
  const low=notes.filter(n=>n.sub>power*.27&&n.sub>n.mid*.55&&n.v>=.40);
  const bass=between(feet,from-tolerance,to-tolerance)
   .filter(n=>abs((n.at-from)/per-round((n.at-from)/per))<.125);
  const kicks=new Set(bass.map(n=>round((n.at-from)/per))).size;
  const order=avg(confidence);
  const full=slots.filter(x=>x>.28).length;
  const tone=hypot(e[1],e[2],e[3]);
  const first=notes.find(n=>n.v>=.28&&abs(n.at-from)<tolerance);
  const high=notes.filter(n=>n.upper>power*.13&&n.top!=null);
  rows.push({from,to,start:first?.at??from,notes,slots,lo,hi,order,full,kicks,low,high,bass,
   e,power,tone,strokes,locked:order>.63&&full>=6,sub:e[0]/max(1e-6,power)});
 }
 return rows;
}
// Find runs with evidence both for their own sound and for a shared
// rhythm. Do not let a single missing stroke change the composition.
function runs(rows,eligible,similar,minimum){
 const groups=[];
 for(let i=0;i<rows.length;i++){
  if(!eligible(rows[i]))continue;
  const prior=groups.at(-1);
  if(prior&&i-prior.at(-1)<=2&&similar(rows[i],rows[prior.at(-1)]))prior.push(i);
  else groups.push([i]);
 }
 return groups.filter(a=>a.length>=minimum).map(a=>[a[0],a.at(-1)+1]);
}
export function phrases(song,story){
 if(!song.impulses?.length||!song.voiceFeatures?.peaks?.length||
  !song.spectrum?.E?.length||!song.bars?.length||!song.per)return null;
 const events=articulations(song);
 const feet=(story?.feet??[]).filter(n=>n[1]>=.60).map(([at,v])=>({at,v}));
 const rows=makeBars(song,events,feet);
 const floorLevel=quant(rows.map(r=>r.power),.80)*.025;
 const riff=runs(rows,b=>b.locked&&b.tone>floorLevel&&b.sub<.10&&
   b.strokes.length>=6&&b.lo.filter(x=>x>b.power*.1).length>=4,
   (a,b)=>agreement(a.slots,b.slots)>.72,3);
 const pulse=runs(rows,b=>b.kicks>=3&&b.sub>.18&&b.power>floorLevel,
   (a,b)=>agreement(a.slots,b.slots)>.50,3);
 return {events,rows,riff,pulse};
}

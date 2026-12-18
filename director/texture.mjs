// Some phrases carry a pulse in the noise spectrum, with no pitched
// foreground or bass drum. Test its own clock independently of the band.
// Fit a period to actual bright attacks, never generate a missing member.
const {abs,round,min,max,sqrt}=Math;
function quant(a,p){const b=Array.from(a).sort((x,y)=>x-y);return b[Math.floor((b.length-1)*p)]||0}
function clock(events,hop){
 let best;
 for(const [i,a] of events.entries())for(const b of events.slice(i+1)){
  const gap=b.at-a.at;
  if(gap>1.8)break;
  for(let n=1;n<=4;n++){
   const interval=gap/n;
   if(interval<.11||interval>.85)continue;
   const slots=new Map();
   for(const e of events){
    const k=round((e.at-a.at)/interval);
    const error=abs(e.at-a.at-k*interval);
    const v=e.strength*max(0,1-(error/max(hop*1.45,.115*interval))**2);
    if(v>0&&(!slots.has(k)||slots.get(k).v<v))slots.set(k,{e,v});
   }
   let run=0,longest=0,total=0;
   for(const [j,hit] of slots){
    run=slots.has(j-1)?run+1:1;longest=max(run,longest);total+=hit.v;
   }
   if(longest<5)continue;
   const quality=total+.6*longest;
   if(!best||quality>best.quality)best={quality,interval,notes:Array.from(slots.values(),x=>x.e)};
  }
 }
 return best;
}
export function pulseTextures(score,song,layers){
 const {F,spectrum:{E,FL,tonal}}=song;
 const textures=[];
 for(const q of score.scenes){
  const {start,end}=q;
  if(end-start<2*score.per)continue;
  if(layers.some(a=>(a.kind==='chime'||a.notes[0].contour)&&a.start<end&&a.end>start))continue;
  if(score.direction.blocks.some(a=>a.start<end&&a.end>start))continue;
  const i=max(0,round(start*F)),j=min(tonal.length,round(end*F)-1);
  if(j-i<10||quant(tonal.slice(i,j),.75)>.18)continue;
  const range=Array.from({length:j-i},(_,r)=>i+r);
  const shares=range.map(f=>(E[0][f]+E[1][f])/(1e-8+E.reduce((n,b)=>n+b[f],0)));
  if(quant(shares,.75)>.09)continue;
  const top=FL.at(-1);
  const crest=quant(top.slice(i,j),.96);
  if(!crest)continue;
  const candidates=[];
  for(let f=i+3;f<j-1;f++){
   if(top[f]<.35*crest||top[f]<max(...top.slice(f-3,f+4)))continue;
   const at=(f+1)/F;
   const prior=candidates.at(-1);
   if(prior&&at-prior.at<.10)continue;
   candidates.push({at,strength:min(1,top[f]/crest),f});
  }
  const pulse=clock(candidates,1/F);
  if(!pulse)continue;
  const peak=quant(range.map(f=>E[5][f]),.95);
  // Pulses outside the clock are allowed if they clear both a fresh
  // transient and a strong upper-band energy test. A rest stays empty.
  const notes=candidates.filter(e=>pulse.notes.includes(e)||
   e.strength>.55&&max(...E[5].slice(e.f,e.f+4))>.16*peak);
  if(notes.length<5)continue;
  const raw=range.map(f=>E[2][f]+E[3][f]),ref=quant(raw,.92);
  const envelope=[],colour=[],r=max(2,round(F*.14));
  for(const [k,p] of raw.entries()){
   let power=0,w=0;
   for(let m=max(0,k-r);m<=min(raw.length-1,k+r);m++){
    const v=r+1-abs(k-m);power+=raw[m]*v;w+=v;
   }
   // Integrate the brightness of the upper band causally over a
   // pulse. When a filter closes, only the quiet inner band remains.
   const light=sqrt(E[5][range[k]]/max(.001,peak));
   const previous=colour.at(-1)??0;
   const speed=1-Math.exp(-1/(F*pulse.interval*(light>previous?.55:1.6)));
   colour.push(previous+speed*(min(1,2*light)-previous));
   envelope.push(min(1,sqrt(power/(max(.001,ref)*w))));
  }
  for(const n of notes){
   const energy=max(...E[5].slice(n.f,n.f+4));
   n.v=n.strength*(.24+.76*min(1,sqrt(energy/max(peak,.001))));
   // A sharper time estimate is usable only where its edge coincides.
   const close=song.impulses?.find(e=>abs(e[0]-n.at)<1/F);
   if(close)n.at=close[0];
  }
  const activity=notes.map(n=>n.v);
  const shape=Array.from({length:4},(_,m)=>quant(E[m+2].slice(i,j),.8));
  const sum=shape.reduce((a,b)=>a+b,0);
  const arrival=range.find(f=>raw[f-i]>.002*ref)??i;
  const edge=song.impulses?.find(v=>abs(v[0]-(arrival+1)/F)<1/F);
  const soundStart=arrival===i?start:edge?.[0]??(arrival+1)/F;
  textures.push({soundStart,colour,kind:'texture',start,end,from:i,rate:F,interval:pulse.interval,notes,envelope,
    balance:shape.map(v=>sqrt(v/max(sum,1e-8))),contrast:quant(activity,.8)-quant(activity,.2),
    title:'A repeating sound',reason:'The same edges light up with the upper pulse.'});
 }
 return textures;
}

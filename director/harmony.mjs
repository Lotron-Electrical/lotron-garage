import {detectBeds,ornaments} from './drone.mjs?v=45';
import {bedDesign,voiceDesign} from './bed-geometry.mjs?v=45';
import {choosePickups} from './choose-pickups.mjs';
import {traceVoices} from './lines.mjs';
// Work in concert pitch. The labels are a diagnostic, never an instruction
// to play the missing notes of a chord. Visual control uses measured energy.
const {abs,exp,log2,max,min,round,floor,sqrt,tanh}=Math;
const clip=x=>min(1,max(0,x)),mean=a=>a.reduce((n,v)=>n+v,0)/max(1,a.length);
const quant=(a,u)=>[...a].sort((x,y)=>x-y)[floor((a.length-1)*u)]||0;
const pc=n=>((n%12)+12)%12,notes='C Db D Eb E F Gb G Ab A Bb B'.split(' ');
const nearest=(a,t)=>a.reduce((v,n)=>!v||abs(n[0]-t)<abs(v[0]-t)?n:v,null);
const catalogue=[
 ['',[0,4,7]],['m',[0,3,7]],['sus2',[0,2,7]],['sus4',[0,5,7]],
 ['7',[0,4,7,10]],['maj7',[0,4,7,11]],['m7',[0,3,7,10]],['dim',[0,3,6]]];
const triads=Array.from({length:12},(_,root)=>catalogue.map(([name,iv])=>({
 name:notes[root]+name,root,tones:iv.map(x=>pc(x+root))}))).flat();
function measure(peaks){
 const sal=new Float32Array(92),mags=new Float32Array(128);
 for(const v of peaks){
  const hz=(v>>8)/2;
  if(hz<80)continue;
  const p=69+12*log2(hz/440),m=round(p);
  const amp=10**(((v&255)/2-64)/20);
  mags[m]=max(mags[m]||0,amp*(1-.48*abs(p-m)));
 }
 // A direct partial and its overtones reinforce one another. Reduce the
 // apparent contribution of a harmonic when the lower tone is present.
 let sum=0,top=0;
 for(let m=40;m<90;m++){
  const v=mags[m],oct=mags[m+12],third=mags[m+19];
  const low=max(mags[m-12],mags[m-19]);
  const support=min(v,oct)+.56*min(v,third)+.3*min(oct,third);
  sal[m]=(v+.61*support)/(1+.86*low/(v+1));
  sum+=sal[m];top=max(top,sal[m]);
 }
 return {sal,sum,top,direct:mags};
}
function readChords(song,frames){
 const f=song.F,beats=song.beats;
 const active=[];
 for(let i=0;i<beats.length-1;i++){
  const start=beats[i],end=beats[i+1];
  const a=round(start*f),b=min(frames.length,round(end*f));
  const hi=Array(12).fill(0),lo=Array(12).fill(0);
  for(let k=a;k<b;k++){
   const fr=frames[k];if(!fr?.top)continue;
   for(let p=40;p<90;p++){
    const v=fr.sal[p]/fr.top;
    if(v<.1)continue;
    (p<57?lo:hi)[p%12]+=v;
   }
  }
  const bass=max(...lo),top=max(...hi);
  if(!top)continue;
  const energy=hi.map((h,j)=>h/top+.65*lo[j]/max(bass,top*.4));
  const visible=energy.map((v,p)=>[p,v]).sort((a,b)=>b[1]-a[1]).filter(([,v])=>v>=max(...energy)*.28);
  const choices=triads.map(t=>{
   const levels=t.tones.map(p=>energy[p]);
   const merit=mean(levels)*.65+.18*min(...levels)+.17*lo[t.root]/max(bass,top*.4);
   return {...t,merit};
  }).filter(c=>c.tones.every(n=>visible.some(([p])=>p===n))).sort((a,b)=>b.merit-a.merit);
  const best=choices[0],delta=best?best.merit-(choices[1]?.merit??0):0;
  const pitches=visible.slice(0,5).map(z=>z[0]),last=active.at(-1)?.pitches||[];
  const common=pitches.filter(p=>last.includes(p));
  const tension=mean(pitches.flatMap((p,j)=>pitches.slice(j+1).map(q=>{
   const d=abs(p-q);return [1,2,6,10,11].includes(d)?1:0;
  })));
  active.push({start,end,pitches,common,tension,bass:bass?lo.indexOf(bass):null,
   label:best&&delta>.05?best.name:null,alternatives:choices.slice(0,2).map(c=>c.name),margin:delta});
 }
 return active;
}
// A repeating pickup has to exist in the audio. Learn its lead time from
// all occurrences and require spectral support for each individual return.
function pickups(song,frames){
 const rows=song.motif?.occ,edges=song.impulses;
 if(!rows||rows.length<3||!edges?.length)return [];
 const f=song.F,beat=song.per;
 const options=rows.map(([at,p])=>edges.filter(([t])=>at-t>.11*beat&&at-t<beat)
  .map(([t,v])=>({t,v,gap:at-t,p})));
 const tolerance=max(1.5/f,beat/12);
 function align(gap){
  const group=options.map(list=>list.filter(e=>abs(e.gap-gap)<tolerance)
    .sort((a,b)=>abs(a.gap-gap)-abs(b.gap-gap))[0]).filter(Boolean);
  return {gap,group,weight:group.reduce((a,n)=>a+sqrt(n.v)*(1-.4*abs(n.gap-gap)/tolerance),0)};
 }
 const trial=options.flat().map(n=>align(n.gap)).sort((a,b)=>b.weight-a.weight)[0];
 if(!trial||trial.group.length<max(3,.6*rows.length))return [];
 const group=align(quant(trial.group.map(x=>x.gap),.5)).group;
 const span=min(beat*3,quant(rows.slice(1).map(([t],i)=>t-rows[i][0]),.25));
 // For each relative pitch, learn the shared strength over the pickup,
 // bend and held sound. A local harmonic must survive at each point.
 const times=Array.from({length:12},(_,i)=>span*(i+.5)/12);
 const samples=(t,p)=>{
  const k=round(t*f);
  return mean(frames.slice(max(0,k-2),k+3).map(x=>max(x.sal[p]||0,.8*(x.sal[p+12]||0))/max(.001,x.top)));
 };
 const pitches=times.map(dt=>{
  const bins=Array.from({length:17},(_,j)=>j-8);
  const levels=bins.map(d=>quant(group.map(n=>samples(n.t+dt,n.p+d)),.5));
  return bins[levels.indexOf(max(...levels))];
 });
 const fit=n=>mean(times.map((dt,i)=>samples(n.t+dt,n.p+pitches[i])));
 const scored=group.map(n=>({...n,fit:fit(n)}));
 const ref=quant(scored.map(n=>n.fit),.5);
 if(ref<.25||new Set(pitches).size<2)return [];
 const found=scored.filter(n=>n.fit>=ref*.5);
 // Search outside the motif detector's statements too. Every proposed
 // entrance comes from a measured edge and an independent contour match.
 const gate=quant(scored.map(n=>n.fit),.25);
 const gap=quant(rows.slice(1).map(([t],i)=>t-rows[i][0]),.5);
 for(const [t,v] of edges){
  if(found.some(n=>abs(t-n.t)<span))continue;
  for(const p of new Set(group.map(n=>n.p))){
   const repeat=found.some(n=>abs(t-n.t-gap)<2*tolerance);
   if(samples(t+times[0],p+pitches[0])<gate*.5)continue;
   const score=fit({t,p});
   if(score<(repeat?.5*ref:gate))continue;
   found.push({t,v,p,fit:score,extra:true});break;
  }
 }
 return found.sort((a,b)=>a.t-b.t).map(n=>{
  const contour=[];
  for(let j=0;j<times.length;j++){
   const p=n.p+pitches[j],dt=times[j];
   const level=samples(n.t+dt,p);
   if(level<.12)continue;
   let at=n.t;
   const old=contour.at(-1);
   if(old&&pc(old.pitch)===pc(p))continue;
   if(old){
    // Register the steepest rise towards the next stable pitch.
    // These are points on a line, not separate attacks.
    let best=-Infinity;
    for(let k=round((n.t+times[j-1]-span/24)*f);k<=(n.t+dt+span/24)*f;k++){
     const t=k/f;
     if(t<=old.at+1/f)continue;
     const v=samples(t+.04,p)-samples(t-.04,p)+.5*(samples(t-.04,old.pitch)-samples(t+.04,old.pitch));
     if(v>best){best=v;at=t}
    }
    if(best<=0)continue;
   }
   contour.push({at,pitch:p,level});
  }
  return {...n,span,contour};
 }).filter(n=>n.contour.length>=2);
}
function voice(frames,f){
 const out=[];
 // Optimise a connected path through observed partials. A jump to a new
 // pitch must beat the harmonic support of the one already audible.
 const base=52,N=31,back=new Uint8Array(frames.length*N);
 let cost=new Float64Array(N),buf=new Float64Array(N);
 for(let i=0;i<frames.length;i++){
  const row=frames[i],hi=max(.001,row.top);
  for(let j=0;j<N;j++){
   let best=-Infinity,addr=0;
   for(let k=0;k<N;k++){
    const v=cost[k]-min(2.1,.27*abs(j-k));
    if(v>best){best=v;addr=k}
   }
   buf[j]=best+row.sal[base+j]/hi;
   back[i*N+j]=addr;
  }
  [buf,cost]=[cost,buf];
 }
 let p=cost.indexOf(max(...cost));
 for(let i=frames.length-1;i>=0;i--){
  const n=p+base,x=frames[i];
  out[i]=[n,x.sal[n]/max(.001,x.top)];
  p=back[i*N+p];
 }
 return out;
}
export function harmony(story,song,lowActivity=story?.feet){
 if(!song.voiceFeatures?.peaks?.length)return null;
 const {rate:f,peaks}=song.voiceFeatures;
 const frames=peaks.map(measure);
 const chords=readChords(song,frames);
 const line=voice(frames,f);
 const returns=choosePickups(song,frames,pickups);
 const analysis={chords,line,returns,f,tonic:notes[song.mood.key],minor:song.mood.minor};
 if(story){
  // A pitched pickup can precede the main phrase. Do not let it
  // displace an independent answer after the last long gap. Reconcile
  // by actual overlapping notes, not by ordinal position in a template.
  const rows=story.direction.blocks.flatMap(b=>b.run).filter(r=>r.pause);
  for(const call of returns){
   const tolerance=max(2/f,song.per/8);
   const last=call.contour.at(-1);
   const line=rows.find(r=>r.end>last.at+song.per&&r.end<=call.t+call.span+tolerance&&
    r.notes.slice(0,-1).filter(n=>call.contour.some(p=>abs(p.at-n.at)<tolerance&&
      pc(p.pitch)===pc(r.pitch+n.pitch))).length>=2);
   if(!line)continue;
   call.suspension=last.at;
   const evidence=(song.impulses||[]).filter(([at])=>abs(at-line.end)<tolerance)
    .sort((a,b)=>abs(a[0]-line.end)-abs(b[0]-line.end))[0];
   if(!evidence)continue;
   // This corroborates an attack only. It does not prove the pitch
   // predicted by the motif, so it cannot extend the melodic contour.
   const [at,power]=evidence;
   call.resolution={at,confidence:min(line.notes.at(-1).confidence,power),power};
  }
  shapePhrases(analysis,story,song,lowActivity);
  traceVoices(analysis,frames,story,song);
  const {harmonicId:id,layers}=story.composition;
  const families=new Map();
  // A stroke played by the interlock cannot also pull the chord.
  // Resolve this once by event time, so ownership survives a seek
  // and never changes halfway through an inflection.
  const played=[new Set(),new Set()];
  if(story.composition.development?.continuous)for(const b of story.direction.drums??[]){
   b.lanes.forEach(({notes},j)=>{for(const n of notes)played[j]?.add(n.at)});
  }
  for(const r of analysis.regions){
   const family=r.reprise??r.start;
   if(!families.has(family))families.set(family,voiceDesign(r,id));
   r.design=families.get(family);
   if(r.high&&!r.played)r.inflections=[story.feet,story.backbeat].map((lane,j)=>
    (lane??[]).filter(([t,power])=>t>=r.start&&t<r.end&&power>.74&&!played[j].has(t)));
   // Losing a repeated drum pattern can leave the singers at full
   // strength. Close the harmony only as the measured level recedes.
   // Ramp over the bar that lost energy and reopen as it returns.
   if(r.release){
    const bars=story.units;
    let crest=max(0,...bars.slice(max(0,r.index-2),r.index).map(u=>u.stats[2]));
    r.releaseCurve=[];
    for(let i=r.index;i<bars.length&&bars[i].start<r.end;i++){
     const bar=bars[i],drive=bar.stats[2];
     crest=max(crest,drive);
     r.releaseCurve.push({at:max(r.start,bar.start),end:min(r.end,bar.end),
      loss:clip((crest-drive)/max(.001,crest))});
    }
   }
   // A long region can span many musical phrases. The singers keep
   // their bearings but change register and spacing at a real entry.
   r.phrasing=[];
   for(const q of story.scenes){
    const start=max(q.start,r.start),end=min(q.end,r.end);
    if(end<=start)continue;
    const statements=r.calls.filter(a=>a.t>=start&&a.t<end);
    // A sustained singer can continue long after a repeating call
    // ends. Use this phrase's real line to open and turn the outline.
    // It is not a new call and never launches a call or its reply.
    if(r.high&&!r.played&&!statements.length){
     const notes=r.melody.filter(n=>n.start>=start&&n.start<end&&n.end-n.start>=.39*story.per);
     if(notes.length>=2)statements.push({t:notes[0].start,contour:notes,
      fit:mean(notes.map(n=>n.confidence))});
    }
    const contour=statements.flatMap(a=>a.contour);
    if(!contour.length)continue;
    const values=contour.map(n=>n.pitch);
    const turns=statements.map(a=>a.contour.slice(1).reduce((z,n,i)=>z+
      abs(n.pitch-a.contour[i].pitch),0));
    const articulation=clip(mean(turns)/max(1,max(...values)-min(...values))/4);
    const register=tanh((mean(values)-r.centre)/max(1,r.spread));
    const relation=pc(q.root-song.mood.key)*Math.PI/6;
    const interval=Math.atan2(Math.sin(relation),Math.cos(relation));
    const direction=mean(statements.map(a=>tanh((a.contour.at(-1).pitch-a.contour[0].pitch)/max(1,r.spread))));
    const pull=clip(.43*articulation+.32*q.energy+.25*Number(q.payoff));
    r.phrasing.push({start:statements[0].t,confidence:clip(mean(statements.map(a=>a.fit))),
     // The same sound retains its bearing, however often it recurs.
     angle:interval*.25+register*.62+id.hand*direction*.35,
     open:clip(.5+.34*sinInterval(q.root-song.mood.key)+.22*register-.17*articulation),
     duration:r.high&&!r.played?end-statements[0].t:0,
     pull,spacing:clip(.6*statements.length*story.per/max(story.per,end-start)+.4*articulation)});
   }
  }
  analysis.drones=detectBeds(frames,f,story.per,analysis.regions);
  for(const d of analysis.drones){
   const lead=d.notes.slice().sort((a,b)=>b.level*(b.end-b.start)-a.level*(a.end-a.start))[0];
   d.root=lead.pitch;
   // Only overlapping long tones can turn a single line into a
   // connected shape. Short foreground attacks have separate addresses.
   const total=d.notes.reduce((z,v)=>z+v.end-v.start,0);
   d.voicing=clip((total/(d.end-d.start)-1)/1.75);
   d.bias=d.notes.reduce((z,v)=>z+(v.end-v.start)*sinInterval(v.pitch-d.root),0)/total;
   d.design=bedDesign(d,id);
   d.order=d.design.order;
   d.figures=d.high?[]:ornaments(d,layers);
   // A slow spectral frame may resolve the new pitch a frame after its
   // transient. Allow only a real leading edge to set an earlier time.
   const head=analysis.regions.find(r=>r.start<=d.start&&d.start-r.start<=1/f&&r.edges[0]?.[0]===r.start);
   if(head)d.start=head.start;
   d.entrances=analysis.regions.filter(r=>r.start>=d.start&&r.start<d.end&&r.edges[0]?.[0]===r.start)
    .map(r=>r.start);
  }
 }
 return analysis;
}

const sinInterval=d=>Math.sin(Math.PI*d/6);
// Locate a return of a progression by the shared pitch distribution across
// bars. Neither a plausible chord name nor a familiar pulse is sufficient.
function shapePhrases(h,s,song,lowActivity){
 const {units,per}=s,edges=song.impulses||[],bar=4*per;
 if(units.length<5){h.events=[];h.regions=[];return}
 const threshold=quant(units.map(u=>u.stats[4]),.25);
 const level=quant(units.map(u=>u.stats[2]),.5);
 const drum=units.map(u=>lowActivity.filter(([t,v])=>t>=u.start&&t<u.end&&v>.74).length);
 const steady=units.map((u,i)=>u.stats[4]>=threshold&&u.stats[2]>.25&&
  (u.stats[3]>.28||drum[i]===0));
 const held=steady.map((v,i)=>v||!!(steady[i-1]&&steady[i+1]));
 h.regions=[];h.events=[];
 if(!s.composition.development.continuous||!edges.length)return;
 const strong=quant(edges.map(v=>v[1]),.65);
 const attacks=units.map(u=>{
  const edge=nearest(edges,u.start);
  return edge&&abs(edge[0]-u.start)<=per/8&&edge[1]>=strong?edge[0]:null;
 });
 const avg=(i,k)=>mean(units.slice(i,i+2).map(u=>u.stats[k]));
 const changes=units.slice(1).map((u,i)=>abs(units[i].stats[2]-u.stats[2]));
 const leap=quant(changes,.75);
 const similarity=(i,j)=>{
  const x=units[i].ch,y=units[j].ch;
  const avgX=mean(x),avgY=mean(y);
  const dot=x.map((v,k)=>(v-avgX)*(y[k]-avgY));
  return mean(dot)/max(.0001,sqrt(mean(x.map(v=>(v-avgX)**2))*mean(y.map(v=>(v-avgY)**2))));
 };
 // Discover repeated runs of harmony. Require both continuity and contrast
 // with the adjacent bar, so a constant drone never supplies a new attack.
 for(let i=1;i<units.length-1;){
  if(!held[i]){i++;continue}
  let j=i;while(held[j])j++;
  if(j-i<2){i=j;continue}
  const starts=[i];
  for(let k=i+1;k<j-1;k++){
   const a=units[k-1].stats,b=units[k].stats;
   if(!attacks[k]||k-starts.at(-1)<2)continue;
   const lift=b[2]-a[2]>leap&&avg(k,2)>a[2]+leap*.5;
   const shed=drum[k-1]>=2&&drum[k]+drum[k+1]<=1&&b[1]<a[1]&&b[2]<a[2];
   const returns=h.returns.some(n=>n.t>=units[k].start&&n.t<units[j-1].end);
   const inCall=h.returns.some(n=>n.t<units[k].start&&units[k].start<n.t+n.span);
   const repeat=returns&&!inCall&&k+2<units.length&&h.regions.some(r=>r.high&&r.index+2<k&&
    mean([0,1,2].map(q=>similarity(r.index+q,k+q)))>.72&&
    similarity(r.index,k)>similarity(r.index,k-1)+.08);
   if((lift||shed||repeat)&&!inCall)starts.push(k);
  }
  for(const [n,k] of starts.entries()){
   const l=starts[n+1]??j,part=units.slice(k,l);
   const start=attacks[k]??part[0].start;
   let end=attacks[l]??part.at(-1).end;
   // A bass arrival can cut across a decaying harmonic bar.
   const drop=s.direction.cues.find(q=>q.kind==='resolve'&&q.start>start+bar&&q.start<end&&q.start>=end-bar-per/4);
   if(drop){
    const hit=nearest(edges,drop.start);
    if(hit&&abs(hit[0]-drop.start)<per/8&&hit[1]>=strong)end=hit[0];
   }
   if(s.composition.development.recall)end=min(end,s.composition.development.recall.start);
   if(end<=start)continue;
   const calls=h.returns.filter(a=>a.t>=start&&a.t<end);
   const high=calls.length>=2;
   const heldPart=mean(part.map(u=>u.stats[3]));
   const energy=mean(part.map(u=>u.stats[2]));
   const kicks=drum.slice(k,l);
   const played=kicks.filter(x=>x>=2).length>=kicks.length/2;
   if(!high&&(played||energy>level&&heldPart<.35))continue;
   const amp=song.energy.slice(round(start*song.F),round(end*song.F));
   const pitch=h.line.slice(round(start*h.f),round(end*h.f)).filter(v=>v[1]>.4).map(v=>v[0]);
   if(!pitch.length)continue;
   const region={index:k,start,end,high,played,energy,heldPart,calls,
    centre:quant(pitch,.5),spread:max(4,quant(pitch,.9)-quant(pitch,.1)),
    centreLevel:quant(amp,.5),dynamic:max(.1,quant(amp,.9)-quant(amp,.1))};
   const prev=h.regions.at(-1);
   region.linked=!!prev&&abs(prev.end-start)<.001;
   if(region.linked)prev.continues=true;
   const early=edges.filter(([t,v])=>t>=start&&t<end&&v>=strong);
   region.edges=early;
   const freqs=part.map(u=>u.ch);
   const first=h.regions.find(r=>r.high===high&&r.index+2<k&&
    mean([0,1,2].map(q=>similarity(r.index+q,k+q)))>.6);
   region.reprise=first?.start??null;
   region.round=first?1+h.regions.filter(q=>q.reprise===first.start).length:0;
   region.reply=region.linked&&!high&&!prev.high;
   region.origin=region.reply?prev.origin:start;
   region.crest=part.reduce((z,u)=>max(z,u.stats[2]),0);
   region.rhythm=mean(kicks);
   region.colour=mean(part.map(u=>u.stats[1]));
   if(region.reply)region.round=prev.round+1;
   region.axis=first?.axis??(freqs[0].reduce((a,v,i)=>a+v*Math.sin(i*Math.PI/6),0)/max(1,mean(freqs[0])*12));
   h.regions.push(region);
  }
  i=j;
 }
 h.events=h.regions.flatMap(r=>[r.start,...r.calls.map(n=>n.t)]).sort((a,b)=>a-b);
 // A common note keeps its place while new intervals separate the voices.
 // Compare full bar distributions with earlier timed statements.
 h.progressions=[];
 for(const r of h.regions){
  const group=units.slice(r.index).filter(q=>q.start<r.end-per);
  const bars=group.map((u,j)=>{
   const tones=h.chords.filter(c=>c.start>=u.start-per/4&&c.start<u.end-per/4);
   const order=Array.from({length:12},(_,n)=>n).map(p=>[p,tones.filter(c=>c.pitches.includes(p)).length])
    .sort((a,b)=>b[1]-a[1]).filter(t=>t[1]*2>=max(1,tones.length)).map(t=>t[0]);
   const first=h.regions.find(q=>q.start===r.reprise);
   return {at:attacks[r.index+j]??u.start,tones:order,
     agreement:first&&units[first.index+j]?similarity(first.index+j,r.index+j):null};
  });
  h.progressions.push({start:r.start,bars});
 }
}

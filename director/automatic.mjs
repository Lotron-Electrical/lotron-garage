import {scoreSpace} from './score-space.mjs?v=45';
import {playedDrums} from './strokes.mjs?v=46';
import {placePoints,points} from './points.mjs?v=46';
import {playPair} from './interlock.mjs?v=45';
import {percussionPhrases} from './percussion.mjs?v=45';
import {playLeads} from './foreground.mjs?v=45';
import {writeDirection} from './direction.mjs?v=46';
import {withRests} from './timing.mjs?v=46';
import {composeLight} from './composition.mjs?v=45';
import {perform,palette} from './gestures.mjs?v=51';
import {harmony} from './harmony.mjs?v=46';
import {sustained} from './resonance.mjs?v=46';
import {counterpointPlan} from './countermelody.mjs?v=47';
import {layered} from './weave.mjs?v=49';
import {restrain} from './restraint.mjs?v=51';
// Compile once from the recording. All animation is a function of transport time.
const {sin,cos,PI,abs,min,max,round,floor,hypot}=Math, tau=2*PI;
const sat=x=>min(1,max(0,x)), ease=x=>sat(x)**2*(3-2*sat(x));
const mean=a=>a.reduce((v,x)=>v+x,0)/max(1,a.length);
const windowed=(a,l,r)=>a.filter(([t])=>t>=l&&t<r);
function accents(song,per,kicks){
 const {F,spectrum,motif,bass}=song||{},calls=[],falls=[];
 if(!spectrum)return {calls,falls};
 const {cent,FL}=spectrum, centre=1/F;
 // Associate each expected note with a nearby measured attack. No grid snapping.
 for(const [t,,confidence,,variant] of motif?.occ||[]){
  const rhythm=motif.rh?.[variant]||motif.ioi;
  let last=-1;
  for(const [i,d] of rhythm.entries()){
   let best=0,time=t+d;
   for(let f=max(0,round((t+d-.075)*F));f<min(cent.length,(t+d+.06)*F);f++){
    const z=f/F+centre,score=(FL[2][f]+FL[3][f]+.35*FL[4][f])*(1-.65*sat(abs(z-t-d)/.08));
    if(score>best&&z>last+.075){best=score;time=z}
   }
   if(time>last+.075&&best>0){calls.push([time,i,motif.steps[i]||0,confidence]);last=time}
  }
 }
 // A sustained spectral descent with a low-end cut and a strong recovery.
 const n=round(.34*F);
 for(let f=n;f<cent.length-n;f++){
  if(cent[f]<cent[f-1]||cent[f]<cent[f+1]||cent[f]<2200||cent[f+n]>.36*cent[f]||
     bass[f-4]<.75||bass[f+n]>.44)continue;
  let down=0;
  for(let i=f;i<f+n;i++)if(cent[i+1]<cent[i])down++;
  if(down<n*.8)continue;
  const end=(f+n)/F+centre;
  const hit=kicks.find(([t])=>t>end+.06&&t<end+per*1.6&&bass[round((t+.06)*F)]>.77);
  if(hit){falls.push([(f+1)/F+centre,end+1/F,hit[0]]);f=round(hit[0]*F)}
 }
 return {calls,falls:structuralFalls(falls,per,song.silences||[])};
}

// A filter that closes at the end of every bar belongs to the groove.
// It can withdraw the bass, but cannot erase the other voices. Three
// successive, equally spaced returns establish a cycle. A measured
// silence or an exceptional isolated drop still clears the entire rig.
export function structuralFalls(falls,per,silences){
 const groove=new Set();
 for(let i=2;i<falls.length;i++){
  const a=falls[i-2],b=falls[i-1],c=falls[i];
  const beats=round((c[2]-b[2])/per);
  if(beats<1||beats>8)continue;
  const repeats=(x,y)=>abs(y[2]-x[2]-beats*per)<per/8&&
    abs((y[2]-y[0])-(x[2]-x[0]))<per/4;
  if(repeats(a,b)&&repeats(b,c)){groove.add(a);groove.add(b);groove.add(c)}
 }
 return falls.filter(v=>!groove.has(v)||silences.some(([a,b])=>a<v[2]&&b>v[1]));
}

const percentile=(a,q)=>{const b=Array.from(a).sort((a,b)=>a-b);return b[floor(q*(b.length-1))]||0};
const range=n=>Array.from({length:n},(_,i)=>i);

const difference=(a,b)=>mean(a.map((x,i)=>abs(x-b[i])));
const unit=a=>{const peak=max(.001,...a);return a.map(x=>x/peak)};
function smooth(a,n){
 const sum=new Float64Array(a.length+1);
 for(let i=0;i<a.length;i++)sum[i+1]=sum[i]+a[i];
 return Float32Array.from(a,(_,i)=>{
  const l=max(0,i-n),r=min(a.length,i+n+1);
  return (sum[r]-sum[l])/(r-l);
 });
}
function envelope(a,n){return smooth(smooth(a,n),n)}
function trace(song){
 const {F,spectrum:{E,FL,tonal}}=song;
 const n=E[0].length;
 const power=Float32Array.from(E[0],(_,j)=>E.reduce((a,x)=>a+x[j],0));
 const high=percentile(power,.95)||1;
 const db=power.map(v=>10*Math.log10(1e-10+v/high));
 // The same noise floor is used for a continuous gate and complete silence.
 // A single noise spike between long quiet spans cannot relight the whole rig.
 const presence=envelope(db.map(v=>ease((v+40)/23)),max(1,round(F*.09)));
 const drive=envelope(db.map(v=>sat((v+19)/19)),max(1,round(F*.18)));
 const low=envelope(song.bass,max(1,round(F*.19)));
 const air=envelope(song.bright,max(1,round(F*.28)));
 const pitch=envelope(tonal,max(1,round(F*.28)));
 const norm=FL.map(x=>{const ref=percentile(x,.91)||1;return Float32Array.from(x,v=>min(2,v/ref))});
 // A secondary onset detector for layers with sustained high energy. It
 // compares each event to its own neighbourhood, preserving soft answers.
 const transients=[];
 for(const [lane,weights] of [[0,[1,.6,0,0,0,0]],[1,[0,0,.7,1,0,0]],[2,[0,0,0,.2,1,.55]]]){
  const x=Float32Array.from(power,(_,i)=>weights.reduce((a,w,j)=>a+w*norm[j][i],0));
  const base=smooth(x,round(.37*F)),hits=[];
  for(let j=2;j<n-2;j++){
   if(x[j]<=max(x[j-1],x[j-2])||x[j]<max(x[j+1],x[j+2])||db[j]<-35)continue;
   const v=sat((x[j]-base[j])/(.4+base[j]));
   if(v<=.22)continue;
   const e=[(j+1)/F,v,lane],last=hits.at(-1);
   if(last&&e[0]-last[0]<.10){if(last[1]<v)hits[hits.length-1]=e}
   else hits.push(e);
  }
  transients.push(hits);
 }
 return {presence,drive,low,air,pitch,transients,db};
}
function bundle(events){
 const out=[];
 for(const e of events.sort((a,b)=>a[0]-b[0])){
  const last=out.at(-1);
  if(!last||e[0]-last[0]>.068)out.push(e);
  else if(e[1]>last[1])out[out.length-1]=e;
 }
 return out;
}
function arrange(song,curves){
 const {per,dur,F,bars,barRoot,sections,mood,motif}=song;
 const {transients:[foot,mid,top],low,air,pitch,drive}=curves;
 const {calls,falls}=accents(song,per,song.kicks);
 const drums=bundle([...foot,...top,...song.kicks.map(([t,w])=>[t,w,0]),...song.snares.map(([t,w])=>[t,w,2])]);
 const beats=song.beats;
 const notes=song.notes;
 const drumWeight=sat(mood.beat);
 const times=[0,...bars.filter(t=>t>per&&t<dur-per),dur];
 const avg=(x,a,b)=>mean(x.slice(max(0,round(a*F)),round(b*F)+1));
 const units=times.slice(0,-1).map((start,i)=>{
  const end=times[i+1],len=max(per,end-start);
  const strokes=windowed(drums,start,end),voices=windowed(notes,start,end);
  const cell=Array(16).fill(0),tune=Array(16).fill(0);
  const slot=t=>min(15,max(0,round(4*(t-start)/per)));
  for(const [t,v,l] of strokes)cell[slot(t)]=max(cell[slot(t)],v*(l===0?1:.64));
  for(const [t,v,p] of voices)tune[slot(t)]=(p+1)/12;
  const bi=max(0,bars.findLastIndex(t=>t<=start+.05));
  const harmonic=Array.from(song.spectrum.barCh[bi]||Array(12).fill(0));
  const stats=[avg(low,start,end),avg(air,start,end),avg(drive,start,end),avg(song.pad,start,end),
    sat(avg(pitch,start,end)*4),sat(strokes.length/len/7),sat(voices.length/len/5),sat(windowed(top,start,end).length/len/5)];
  return {start,end,stats,cell,tune,ch:unit(harmonic),root:barRoot[bi]||0,
    hook:song.hookOf[bi],motif:windowed(calls,start,end).length};
 });
 const pool=(a,b,k)=>{const list=units.slice(max(0,a),b);return units[0][k].map((_,i)=>mean(list.map(u=>u[k][i])))};
 // Locate changes in instrumentation and melody on both sides of each bar.
 const novelty=units.map((_,i)=>i?difference(pool(i-2,i,'stats'),pool(i,i+2,'stats'))+
   .36*difference(pool(i-2,i,'cell'),pool(i,i+2,'cell'))+.42*difference(pool(i-2,i,'ch'),pool(i,i+2,'ch')):0);
 const pivot=percentile(novelty,.7);
 const anchors=[0,...sections.slice(1).map(x=>x.t0),...song.builds.flat(),...song.gaps.flat()];
 const flags=new Set(anchors.map(t=>units.reduce((best,u,i)=>abs(t-u.start)<abs(t-units[best].start)?i:best,0)));
 const cuts=[0];
 for(let i=1;i<units.length;i++){
  const prev=cuts.at(-1),length=i-prev;
  if(length<2||units.length-i<2)continue;
  const strong=novelty[i]>=pivot&&novelty[i]>=max(novelty[i-1],novelty[i+1]);
  if(flags.has(i)||length>=4&&strong||length>=8)cuts.push(i);
 }
 const scenes=cuts.map((a,i)=>{
  const b=cuts[i+1]??units.length,seq=units.slice(a,b),start=units[a].start,end=seq.at(-1).end;
  const p=pool(a,b,'stats'),cell=pool(a,b,'cell'),harmony=pool(a,b,'ch'),tune=pool(a,b,'tune');
  const section=sections.findLast(s=>s.t0<=start+.2)||sections[0];
  const roots=seq.map(s=>s.root),hooks=seq.map(s=>s.hook).filter(h=>h>=0);
  const [bass,air,level,pad,tone,rhythm,lead,treble]=p;
  const sync=mean(cell.filter((_,j)=>j%4))-.5*mean(cell.filter((_,j)=>!(j%4)));
  const tension=mean(seq.map(u=>u.motif))*.25;
  const weight=.35*level+.23*bass+.17*rhythm+.15*air+.1*treble;
  return {start,end,p,cell,harmony,tune,roots,hooks,sync,tension,weight,role:section?.role||'phrase',novelty:novelty[a]};
 });
 return {per,dur,F,scenes,drums,calls,falls,notes,mid,top,beats,drumWeight,
  steps:motif?.steps||[],builds:song.builds,silences:song.silences,units,mood};
}

// Decide which layer leads a phrase. A comparable phrase heard earlier
// has first refusal on the same drawing, including a transposed answer.
function compose(story,song){
 const {scenes,mood,steps,drumWeight,per,units}=story;
 // Score a recurring beat even where there is no isolated, pitched lead.
 const cell=range(16).map(i=>mean(units.map(u=>u.cell[i])));
 const signature=unit(cell);
 const rhythmic=mean(cell),spokes=max(2,cell.filter((v,i)=>v>rhythmic&&v>=cell[(i+15)%16]&&v>=cell[(i+1)%16]).length);
 const rise=steps.reduce((v,p,i)=>v+(i?p-steps[i-1]:0),0);
 const noteRate=story.notes.length/story.dur;
 const articulation=sat(noteRate*per/2),legato=sat(1-noteRate*per/3);
 const centre=mean(song.spectrum.tonal);
 const span=min(1,(max(0,...steps)-min(0,...steps))/12);
 const lilt=mean(signature.filter((_,i)=>i%2))-mean(signature.filter((_,i)=>!(i%2)));
 const beat=drumWeight;
 const edge=beat*(1-centre);

 const depth=mean(song.spectrum.E[0])/(mean(song.spectrum.E[0])+mean(song.spectrum.E[1])+1e-6);
 const shade=360*((mood.key*7)%12)/12+75*mood.minor+180*mood.bright+80*depth-122*legato+48*span;
 const weights=scenes.map(s=>s.weight),high=percentile(weights,.8),low=percentile(weights,.13);
 const timescale=sat(.5+.5*lilt);
 const finale=scenes.filter(s=>s.weight>=high&&s.role!=='outro').sort((a,b)=>
   (b.weight+.18*b.start/story.dur)-(a.weight+.18*a.start/story.dur))[0];
 const hand=rise?Math.sign(rise):mood.minor?-1:1;
 const lean=hand*(.15+.7*span)*(.35+.65*beat);
 const geometry={signature,spokes,span,lean,legato,depth,centre,articulation,lilt,shade,hand};
 story.geometry=geometry;
 for(const [i,s] of scenes.entries()){
  const [bass,air,level,pad,tone,rhythm,lead,treble]=s.p,prev=scenes[i-1];
  const history=scenes.slice(0,max(0,i-1));
  const energy=sat((s.weight-low)/(high-low+.01));
  const width=mean(s.roots.map((x,j)=>abs(((x-s.roots[max(0,j-1)]+18)%12)-6)))/6;
  const off=s.sync,delta=s.weight-(prev?.weight||0);
  const build=story.builds.some(([a,b])=>s.start>=a-.2&&s.start<b-.2);
  const shared=q=>q.hooks.some(h=>s.hooks.includes(h));
  const likeness=q=>.38*difference(q.p,s.p)+.25*difference(q.harmony,s.harmony)+
   .22*difference(q.cell,s.cell)+.15*difference(q.tune,s.tune)-(shared(q)?.06:0);
  const prior=history.sort((a,b)=>likeness(a)-likeness(b))[0];
  // Phrase memory comes from recurring harmony, rhythm and intervals.
  if(prior&&likeness(prior)<.12&&(shared(prior)||
   difference(s.cell,prior.cell)<.12&&difference(s.harmony,prior.harmony)<.15))
   s.reprise=prior.start;
  s.build=build;
  s.speed=(.21+rhythm*.67+treble*.26)*(.48+.56*beat)*(.83+.36*timescale);
  s.intent=s.role==='outro'?'release':s===finale?'payoff':s.build?'anticipation':
   s.reprise!==undefined?'return':delta>.12?'arrival':delta<-.12?'withdrawal':lead>rhythm?'melody':'pulse';
 }
 return story;
}
// Make the bar pattern a moving entity. Every part of the trajectory is
// compiled here, never reconstructed by remembering the last frame drawn.
function choreograph(story,song){
 const {units,scenes,per,drums,F}=story;
 const {E}=song.spectrum;
 const barOf=t=>max(0,song.bars.findLastIndex(v=>v<=t+per/8));
 const ratio=(a,b)=>Math.log10((a+.000001)/(b+.000001));
 // The slope into a change of bass carries more information than its level.
 // Short attacks stay separate from the slower, bar-scale pressure curve.
 const pressure=E[0];
 const heights=units.map(u=>mean(pressure.slice(round(u.start*F),round(u.end*F))));
 const med=percentile(heights,.75);
 // Use changes in the relative balance, including the midrange.
 // A change of mastering gain leaves this measurement unchanged.
 const balance=units.map(u=>{
  const bins=E.map(band=>mean(band.slice(round(u.start*F),round(u.end*F))));
  return ratio(bins[0]+bins[1],bins[2]+bins[3]+bins[4]+bins[5]);
 });
 const normal=percentile(balance,.5);
 const variation=max(.12,percentile(balance.map(x=>abs(x-normal)),.5));
 const hush=[];
 const impact=[],breaths=[];
 for(let i=1;i<units.length;i++){
  const here=units[i],a=here.start;
  const local=percentile(balance.slice(max(0,i-4),i),.5);
  const dominance=max(0,(balance[i]-max(local,normal))/(variation*3));
  const depth=sat(heights[i]/(med+.000001));
  if(dominance>0&&depth>0){
   // Ease into and out of bass-led passages. Join adjacent focus bars.
   const amount=ease(dominance)*depth;
   if(amount>.02){
    const last=hush.at(-1);
    if(last&&abs(last[1]-a)<.001){last[1]=here.end;last[2]=max(amount,last[2])}
    else hush.push([a,here.end,amount]);
   }
  }
  const before=mean(heights.slice(max(0,i-2),i));
  const after=min(heights[i],mean(heights.slice(i,i+2)));
  const rise=ratio(after+.05*med,before+.05*med);
  if(rise>.5&&after>.5*med&&heights[i]>before&&before<med*.45&&a>(impact.at(-1)?.[0]??-100)+8*per){
   const candidates=windowed(drums,a-per*.48,a+per*.6).filter(x=>x[2]===0);
   const at=candidates.sort((x,y)=>abs(a-x[0])-abs(a-y[0]))[0]?.[0]??a;
   impact.push([at,min(1,rise),min(story.dur-at,per*8)]);
  }
  if(i<units.length-1&&heights[i]<.3*before&&heights[i]<.3*heights[i+1]&&before>med){
   breaths.push([a,here.end]);
  }
 }
 const clock=new Float32Array(E[0].length);
 const speed=new Float32Array(clock.length);
 let n=0;
 for(let j=0;j<clock.length;j++){
  const t=j/F;
  while(scenes[n+1]?.start<=t)n++;
  const pace=song.pace[barOf(t)]||1;
  speed[j]=scenes[n].speed*(.52+.48*pace);
 }
 const glide=envelope(speed,max(1,round(per*F)));
 for(let j=1;j<clock.length;j++)clock[j]=clock[j-1]+glide[j]/(per*F);
 // A recurrent rhythm has a fixed spatial address. A variation on a
 // previously empty subdivision answers from the other edge.
 const performers=drums.map(([z,w,lane])=>{
  const bi=barOf(z),pattern=lane===0?song.kickM:song.snareM;
  const index=pattern.id[bi]??-1;
  const mask=pattern.roots[index]||0;
  const slot=((round((z-(song.bars[bi]||0))*4/per)%16)+16)%16;
  const answer=index>=0&&!(mask&(1<<slot));
  const theta=tau*slot/16+(index<0?0:index*.34);
  return [z,w,lane,slot,theta,answer];
 });
 // Each group of bars has a beginning, an answer and a way out. A return
 // shares its parent's contour but opens out along a second axis.
 for(const [i,q] of scenes.entries()){
  const seq=units.filter(u=>u.start>=q.start&&u.start<q.end);
  const n=seq.length;
  const change=seq.map((u,j)=>j?difference(u.stats,seq[j-1].stats)+difference(u.ch,seq[j-1].ch):0);
  const candidates=range(n).filter(j=>j>=n/3&&j<=n*.75);
  const middle=candidates.sort((a,b)=>change[b]-change[a])[0]??floor(n/2);
  q.turn=seq[middle]?.start??(q.start+q.end)/2;
  q.handOff=scenes[i+1]?.intent||'release';
  q.contour=seq.map((u,j)=>({start:u.start,root:u.root,bass:u.stats[0],top:u.stats[7],hook:u.hook}));
  q.movement=seq.length>3&&q.intent!=='payoff'?
   (q.reprise!==undefined?'open':q.p[6]>q.p[5]?'trace':q.p[0]>q.p[3]?'split':'fold'):'hold';
 }
 // A new bass entrance already has a full-length expansion. Do not
 // simultaneously contract it merely because its band became louder.
 story.hush=hush.filter(([a,b])=>!impact.some(([at,v,len])=>at<b&&at+len>a-per));story.impacts=impact;
 story.breaths=breaths;
 story.performers=performers;
 return clock;
}


// A contour belongs to a phrase, not a genre. The broad form supplies the
// quiet/loud narrative. Bar-level changes supply the individual stage cues.
// The inner line follows a measured closing gesture. Compare half-bar
// windows on both sides of a change, from the ring to the next phrase.
// A bare level fade or silence has no recovery and cannot qualify.
export function contraction(song,start,end){
 const {F,per,bass,spectrum:{cent}}=song;
 const width=max(1,round(2*per*F)), step=max(1,round(per*F/2));
 const read=(v,i)=>mean(v.slice(i,i+width));
 let best=null;
 for(let i=round(start*F)+width;i<=min(cent.length-2*width,round((end+8*per)*F));i+=step){
  const before=read(cent,i-width),after=read(cent,i);
  const bed=read(bass,i-width),dip=read(bass,i),back=read(bass,i+width);
  const shade=1-after/max(1,before);
  const relief=min(bed,back)-dip;
  const strength=max(shade,relief);
  if(bed>.2&&back>.2&&(!best||strength>best.strength))
   best={at:i/F,strength,shade,relief,before,after,bed,dip,back};
 }
 return best&&best.strength>.33?best:null;
}

function exposed(solo){
 return solo.pitch.at(-1)>solo.pitch.at(-2);
}

// A section analyser averages several bars. A held entrance after a rhythmic
// phrase can therefore fall on either side of its nominal boundary. Test the
// actual neighbouring barlines. The new tone must persist through a second
// bar and the displaced percussion must really recede.
function locateEntrances(cuts,story,song){
 const {units,per}=story;
 if(units.length<5||!song.impulses?.length)return;
 const sustain=u=>(u.stats[3]+u.stats[4])/2;
 const drift=units.slice(1).map((u,i)=>abs(sustain(u)-sustain(units[i])));
 const floor=percentile(drift,.75);
 const loud=percentile(song.impulses.map(n=>n[1]),.75);
 function inspect(i){
  const [a,b,c,d]=[units[i-2],units[i-1],units[i],units[i+1]];
  if(!a||!d)return;
  const old=max(sustain(a),sustain(b)),fresh=min(sustain(c),sustain(d));
  if(fresh-old<=floor||c.stats[3]<=b.stats[3]||c.stats[4]<=b.stats[4])return;
  const drums=u=>u.stats[5]+u.stats[7];
  if(drums(c)>=mean([drums(a),drums(b)]))return;
  const bar=c.start;
  const edge=song.impulses.filter(([t,v])=>abs(t-bar)<per/8&&v>=loud)
   .sort(([a],[b])=>abs(a-bar)-abs(b-bar))[0];
  if(!edge)return;
  return {bar,at:edge[0],strength:edge[1],contrast:fresh-old};
 }
 for(let j=1;j<cuts.length;j++){
  const prev=cuts[j-1],cue=cuts[j];
  if(cue.relation===prev.relation||cue.swell||cue.payoff||cue.burst||cue.solo||cue.fall||cue.close)continue;
  const n=cue.barIndex,last=cuts[j+1]?.barIndex??units.length;
  const choice=[n,n-1,n+1].filter(i=>i-prev.barIndex>=2&&last-i>=2)
   .map(i=>[i,inspect(i)]).filter(([,r])=>r).sort((a,b)=>b[1].contrast-a[1].contrast)[0];
  if(!choice)continue;
  const [i,pivot]=choice;
  cue.entrance={...pivot,original:cue.start};
  cue.barIndex=i;
  cue.start=cue.downbeat=cue.clockIn=pivot.at;
 }
}
function phrases(story,song,curves){
 const {per,F}=story;
 const length=16*per,parts=[];
 // A proposed gesture is only a candidate. Quantise its authority to
 // the bar grid, prefer changes of section, and let weak pickups pass.
 const bars=[0,...song.bars.filter(t=>t>per&&t<song.dur-per)];
 const nearest=t=>bars.reduce((a,b)=>abs(t-a)<=abs(t-b)?a:b);
 const index=t=>bars.indexOf(nearest(t));
 const source=story.scenes;
 const boundaries=[0];
 for(let i=1;i<source.length;i++){
  const q=source[i],p=source[i-1],n=index(q.start);
  const section=q.section!==p.section||q.payoff!==p.payoff;
  const change=q.relation!==p.relation||q.reprise!==p.reprise;
  if((section||change||q.burst||q.returning&&!p.returning)&&n-boundaries.at(-1)>=2)
   boundaries.push(n);
 }
 // The answering run is a phrase in its own right. Use its actual
 // length so that a two-bar solo pickup keeps both of its voices.
 for(const fan of story.fans){
  const start=index(fan.start),end=index(fan.end);
  if(end-start>=2&&boundaries.every(n=>abs(n-start)>=2))boundaries.push(start);
 }
 boundaries.sort((a,b)=>a-b);
 // Fill long sustained passages with complete four-bar questions and
 // answers. Do not split an odd-length phrase into fractional beats.
 const cuts=[];
 for(let i=0;i<boundaries.length;i++){
  const last=boundaries[i+1]??bars.length;
  for(let n=boundaries[i];n<last;n+=4){
   if(n>boundaries[i]&&last-n<2)break;
   const start=bars[n],q=source.findLast(s=>index(s.start)<=n)||source[0];
   cuts.push({...q,start,downbeat:start,barIndex:n});
  }
 }
 locateEntrances(cuts,story,song);
 for(let i=0;i<cuts.length;){
  let j=i+1;const p=cuts[i];
  while(j<cuts.length&&cuts[j].relation===p.relation&&cuts[j].reprise===p.reprise)j++;
  const to=cuts[j]?.start??song.dur;
  for(let k=i;k<j;k++){
   const q=cuts[k];
   q.end=cuts[k+1]?.start??song.dur;
   q.from=p.start;q.to=to;q.n=k-i;q.next=cuts[j]?.relation;
   q.clockIn=p.entrance?p.start:nearest(p.clockIn);
   q.exchange=p.relation==='bass'&&q.next==='answer';
   // Keep the valley and answer inside a single family. Resolve
   // a long solo into its next phrase with a half-bar pickup.
   q.pickup=cuts[i-1]?.relation==='solo'?2*per:0;
   q.warmup=nearest(p.start+p.warmup)-p.start;
   if(q.relation==='legato'&&q.reprise)q.pressure=null;
   if(q.relation==='bass'&&cuts[j]?.payoff){
    q.strain=true;q.pressure=to;
   }
   if(q.pressure&&q.pressure>q.end+per)q.pressure=null;
   if(q.relation==='solo'&&!q.solo)q.solo=p.solo;
  }
  i=j;
 }
 for(const fan of story.fans){
  const left=cuts.findLast(q=>q.start<=nearest(fan.start))||cuts[0];
  const right=cuts.find(q=>q.start>=nearest(fan.end));
  fan.start=left.start;fan.end=right?.start??left.end;
 }

 const average=(a,start,end)=>mean(a.slice(round(start*F),max(round(start*F)+1,round(end*F))));
 const {cent}=song.spectrum;
 const middle=percentile(cent,.5),spread=max(1,percentile(cent,.85)-percentile(cent,.15));
 const sections=song.sections;

 const weights=cuts.map(q=>q.weight);
 const rank=x=>weights.filter(w=>w<=x).length/weights.length;
 let lastWhite=-Infinity,parity=0,previousWhite=false;
 for(const q of cuts){
  const {start,end}=q;
   const duration=end-start;
   const s=sections.findLast(v=>v.t0<=start+.5*duration);
   const energy=.52*rank(q.weight)+.48*average(curves.drive,s?.t0??start,s?.t1??end);
   const low=average(curves.low,start,end),tilt=(average(cent,start,end)-middle)/spread;
   const events=[...windowed(story.feet,start,end),...windowed(story.backbeat,start,end)].sort((a,b)=>a[0]-b[0]);
   const density=events.length*per/max(per,duration);
   const cool=tilt+.72*(.55-low)+.34*(1-density)+(.5-energy);
   const previous=parts.at(-1);
   const variation=previous?.relation===q.relation?(previous.variation+1)%3:0;
   const part={...q,start,end,variation,energy,low,tilt,density,cool};
   // Current bass, attacks and sustained energy outweigh bright harmonics.
   const body=.46*low+.29*energy+.25*min(1,density);
   const warm=body>.5+.1*Math.tanh(tilt);
   part.body=body;
   part.warm=warm;
   part.closed=['pulse','paired'].includes(q.relation)&&
    energy<.45&&density<.5&&q.intent!=='anticipation'&&!q.fall;
   if(q.relation==='answer'&&q.next==='run'){
    part.A='ember';part.B=q.n?'ice':'gold';
   }else if(q.relation==='answer'&&q.coil&&q.turnBass){
    part.A='silver';part.B='gold';
   }else if(q.relation==='bass'&&q.exchange&&warm){
    part.A='ember';part.B='gold';
   }else if(q.relation==='bass'&&(q.strain||q.counterline||q.n>0)&&energy>.45){
    part.A='steel';part.B='gold';
   }else if(!q.payoff&&!['solo','decay','tutti'].includes(q.relation)){
    // Keep a motif's colours for its answer. At a new phrase choose
    // by tonal centre and attack rate, resting recently used pairs.
    const pool=warm?
     [['ember','gold'],['rose','gold'],['orange','pink'],['ember','pink'],['gold','coral'],['rose','orange']]:
     [['iris','ice'],['ice','mint'],['violet','mint'],['ice','pink'],['teal','iris'],['cobalt','teal']];
    const seed=Math.abs(round((q.root||0)+density*2+tilt));
    if(variation===1&&previous.warm===warm&&previous.intent===q.intent&&previous.root===q.root){
     part.A=previous.A;part.B=previous.B;
    }else{
     const choices=pool.map((_,i)=>pool[(seed+i)%pool.length]);
     const recent=parts.slice(-6);
     const unused=pair=>!recent.some(v=>pair.includes(v.A)&&pair.includes(v.B));
     const first=part.closed&&(previous?.closed!==true||previous.relation!==q.relation)&&!warm?pool[0]:
      choices.find(pair=>unused(pair)&&pair[0]!==previous?.A)||choices.find(unused)||choices[0];
     [part.A,part.B]=first;
    }
   }
   // A long vocal line carries the same contour through its return.
   if(part.relation==='legato'&&(part.role==='intro'||part.reprise||part.close)){
    part.A=part.reprise||part.pressure||!variation?'ice':'iris';
    part.B=part.pressure&&!part.reprise?'rose':part.A==='ice'?'iris':'ice';
   }
   if(part.relation==='paired'&&(part.phrase||part.pressure)){part.A='mint';part.B='iris'}
   if(part.relation==='run'&&part.next==='solo'){
    part.secondary=part.end>=part.to-length;
    if(part.secondary){part.A='gold';part.B='rose'}
   }
   if(part.relation==='bass'&&!part.exchange&&part.strain){
    part.A='iris';part.B=part.n?'gold':'ice';
   }
   // Group simultaneous attacks. Rank independent crests within each
   // phrase, limiting consecutive white strokes even across boundaries.
   const groups=[];
   for(const e of events){
    if(groups.length&&e[0]-groups.at(-1).t<.08)groups.at(-1).hits.push(e);
    else groups.push({t:e[0],hits:[e]});
   }
   const strong=groups.filter(g=>g.hits.some(h=>h[1]>.69));
   const allowance=round(strong.length*(.31+.19*energy));
   part.allowance=allowance;part.white=0;
   for(const [i,g] of strong.entries()){
    g.index=i;g.priority=max(...g.hits.map(h=>h[1]))+.06*(i%2===parity)+.04*(i===0);
   }
   const chosen=new Set();
   for(const g of strong.sort((a,b)=>b.priority-a.priority)){
    if((g.index===0&&previousWhite)||chosen.size>=allowance||g.t-lastWhite<.19||chosen.has(g.index-1)||chosen.has(g.index+1))continue;
    chosen.add(g.index);
    for(const h of g.hits)h[2]=1;
    part.white++;
   }
   for(const g of strong)if(chosen.has(g.index))lastWhite=max(lastWhite,g.t);
   if(strong.length)previousWhite=chosen.has(strong.length-1);
   parity=(parity+strong.length)%2;
   part.size=.49+.34*energy+.15*sat((q.to-q.from)/length);
   parts.push(part);
 }
 story.scenes=parts;
}

function stage(story,song,curves){
 const {per,dur,F,units,impacts,geometry:g,calls,silences,falls}=story;
 const {sections,notes}=song, bar=4*per;
 const at=t=>units.findLast(u=>u.start<=t+.001)||units[0];
 const section=t=>sections.findLast(u=>u.t0<=t+.04)||sections[0]||{role:'phrase',t0:0,t1:dur};
 const source=story.scenes;
 const floorBass=percentile(units.map(u=>u.stats[0]),.7);
 const arrivals=impacts.map(([t])=>t);
 const recover=silences.filter(([a,b])=>a>per&&b<dur-bar&&b-a>.25*per).map(x=>x[1]);
 // Reward the return of a sustained full band after a real rest, ahead
 // of isolated big hits. Restrict the preference for late events.
 const strength=t=>mean(units.filter(u=>u.end>t&&u.start<t+4*bar).map(u=>
   .4*u.stats[2]+.3*u.stats[0]+.15*u.stats[5]+.15*u.stats[1]));
 const score=t=>strength(t)+.14*sat(t/dur)+.17*Number(recover.some(x=>abs(x-t)<per))+
    .15*Number(arrivals.some(x=>abs(x-t)<per));
 const candidates=[...arrivals,...recover,...source.map(q=>q.start)].filter(t=>t>bar&&t<dur-2*bar);
 // In a live window there is always a loudest bar. Promote it only
 // when a quieter passage actually gave way to a sustained lift.
 function lifted(t){
  if(t<2*bar||dur-t>4*bar)return false;
  const level=(a,b)=>percentile(curves.db.slice(round(a*F),round(b*F)),.5);
  const prior=level(t-2*bar,t),after=level(t,t+2*bar);
  return after>prior+4&&level(dur-bar,dur)>prior+3;
 }
 const apex=candidates.filter(t=>!song.openEnded||lifted(t)).sort((a,b)=>score(b)-score(a))[0];
 const peak=apex!=null&&strength(apex)>.35?apex:Infinity;
 const endOfMusic=min(dur,(curves.presence.findLastIndex(v=>v>.32)+1)/F);
 const ending=sections.find(s=>s.role==='outro'&&s.t0>dur*.72);
 // Let the last real phrase decay until sustained silence. The energy
 // gate alone drops very quiet room tails too early. Ignore isolated
 // noise between consecutive silent spans.
 const rest=silences.find(([a,b])=>a>=endOfMusic&&b>=dur-per);
 const decayEnd=endOfMusic<=0?0:min(dur,rest?.[0]??dur,endOfMusic+2*bar);
 const tail=max(0,decayEnd-min(4*bar,dur*.05));
 const decay=ending?min(decayEnd-per,max(tail,(endOfMusic+ending.t0)/2)):tail;
 const cuts=[0],events=[];
 function mark(t,rank=1){
  if(t>per&&t<endOfMusic-per)events.push({t,rank});
 }
 const leads=[];
 for(const c of calls){
  if(!c[1])leads.push([]);
  leads.at(-1)?.push(c);
 }
 const solos=[],pairs=[],fans=[];
 // A repeated call that lands in space takes over the entire rig.
 // A noisy run stays on the existing contour, without retriggering it.
 for(const [i,group] of leads.entries()){
  const t=group[0][0],last=group.at(-1)[0];
  const next=leads[i+1]?.[0][0]??dur;
  const quiet=sections.find(s=>s.t0>last+per&&s.t0<last+6*bar&&
    (s.role==='breakdown'||s.role==='outro'||s.subZ<-.4));
  if(group.length<3||next-last<2*bar||t<bar)continue;
  if(quiet||next-last>6*bar&&i>0&&t-leads[i-1][0][0]<4*bar){
   const end=min(quiet?.t0??last+3*bar,next-per,last+4*bar,tail);
   if(t<peak+8*bar&&end>peak&&t>peak-2*bar)continue;
   if(end-last<bar||t-(solos.at(-1)?.end??-100)<bar)continue;
   const start=max(0,t-1.5*bar);
   solos.push({start,end,times:group.map(x=>x[0]),pitch:group.map(x=>x[2])});
   mark(start,8);mark(end,8);
   const entry=start-3*bar;
   const phrases=windowed(notes,entry,start);
   if(phrases.length>=4&&exposed(solos.at(-1))&&!fans.length){
    const rows=phrases.map(([z,v,p],j)=>[z,Math.floor(3*j/phrases.length),p,v]);
    fans.push({start:phrases[0][0]-.12,end:start,rows});
   }
  }
 }
 // Short paired runs sit between the pickup and the next bass downbeat.
 for(const [a,b] of song.gaps){
  if(b-a>3*bar||b-a<per||b>tail||solos.some(q=>q.start<b&&q.end>a))continue;
  const left=max(0,b-3*bar);
  if(windowed(notes,left,b).length>=2||windowed(calls,left-bar,b).length){
   pairs.push([left,b]);mark(left,6);mark(b,6);
  }
 }
 for(const q of source)mark(q.start,2);
 for(const s of sections)mark(s.t0,4);
 for(const t of recover)mark(t,5);
 for(const t of arrivals){mark(t,6);mark(t+4*bar,3)}
 for(const t of [peak,peak+4*bar,peak+8*bar,peak-4*bar])mark(t,7);
 for(const [a,b] of song.builds){mark(a,4);mark(b,4)}
 for(const p of pairs)mark(p[0]-bar,4);
 for(const [t] of falls)mark(at(t).start-bar,5);
 // Preserve the approach to the last statement. It needs a complete
 // phrase of its own before the solo, even in a repeated chorus.
 for(const solo of solos)mark(solo.start-5*bar,5);
 if(!song.openEnded)mark(decay,9);
 for(const {t} of events.sort((a,b)=>b.rank-a.rank)){
  if(cuts.every(z=>abs(z-t)>=bar*1.4))cuts.push(t);
 }
 cuts.sort((a,b)=>a-b);
 const firstBass=arrivals[0]??song.drops[0]??dur;
 const accents=[],scenes=[],hints=[];
 const motifs=leads.map(group=>group.map(x=>x.slice(0,3)));
 const texture=mean(units.map(u=>u.stats[5]));
 const bright=mean(units.map(u=>u.stats[1]));
 const seed=round(g.shade/30);
 const pick=(a,i)=>a[((i%a.length)+a.length)%a.length];
 const names=['ice','iris','rose','ember','gold','violet','mint'];
 const complementary={ice:'iris',iris:'ice',rose:'gold',gold:'ember',ember:'ice',violet:'gold',mint:'ice'};
 for(const [i,start] of cuts.entries()){
  const end=cuts[i+1]??dur,mid=start+min(bar,(end-start)*.5);
  const prev=scenes.at(-1),s=section(mid),role=s.role;
  const q=source.findLast(q=>q.start<=mid)||source[0];
  const u=at(mid),[bass,air,level,pad,tone,rhythm,lead,treble]=u.stats;
  const solo=solos.find(x=>mid>=x.start&&mid<x.end);
  const swell=impacts.find(([a])=>abs(a-start)<bar*.8);
  const burst=start>0&&recover.some(z=>abs(z-start)<per);
  const payoff=start>=peak-per&&start<peak+8*bar-per;
  const opening=role==='intro'&&mid<firstBass&&q.p[0]<floorBass*.68&&q.p[2]<.68;
  const reprise=role==='breakdown'&&bass<.72*floorBass;
  const close=role==='outro'&&(q.p[2]<.38||q.p[0]<floorBass*.55)&&mid>dur*.72;
  const pressure=arrivals.find(z=>z>=end-per&&z<=end+per);
  const fall=falls.some(([a])=>a>=start&&a<end);
  const pair=pairs.some(([a,b])=>mid>=a&&mid<b);
  const phrase=leads.some(v=>v[0][0]>=start&&v[0][0]<end);
  const upcoming=solos.find(z=>z.start>start&&z.start-start<=12*bar);
  const diamond=upcoming&&upcoming.start-start<=5.5*bar;
  const priorFall=falls.find(([t])=>t<start&&t>start-12*bar);
  const bridge=falls.find(([t])=>t>start&&t<start+8*bar);
  const carry=role==='groove'&&start>=peak&&prev?.relation==='tutti'&&(!!upcoming||start-peak<16*bar);
  const folded=role==='drop'&&s.t1-s.t0>5*bar&&s.t1<=peak+per&&end>firstBass;
  // Segment by changes to audible relationships. These values group
  // measured events for articulation, with no visual asset lookup.
  const fading=!song.openEnded&&(start>=decay-per||i===cuts.length-1&&dur>bar*8&&mid>dur*.9&&level<.36);
  const answer=bridge&&prev?.relation==='answer'||swell&&prev?.relation==='bass'&&role==='groove';
  const sustaining=swell||folded||burst||pressure&&bass>.7||prev?.relation==='bass'&&
    (role==='groove'&&prev.swell||role==='drop'&&prev.section===s.t0);
  const relation=fading?'decay':solo&&!payoff&&exposed(solo)&&start>=solo.start-per?'solo':
   pair&&!payoff?'paired':!payoff&&(fall||diamond||priorFall&&upcoming)?'run':
   answer&&!payoff?'answer':opening||reprise||close?'legato':
   sustaining&&!payoff&&!carry?'bass':
   (payoff||carry)&&(rhythm>=texture||!!prev?.payoff||!!swell||!!carry)?'tutti':
   phrase||lead>rhythm?'run':pad>treble?'legato':air>bright?'paired':'pulse';
  const night=relation==='legato'&&(opening||reprise||close);
  const count=scenes.filter(x=>x.relation===relation).length;
  const dir=(count%2?-1:1)*g.hand;
  const warm=swell&&start<=firstBass+per;
  let A=night?(start<(s.t0+s.t1)*.5?'ice':'iris'):payoff?'violet':solo?'gold':warm?'ember':
    pick(names,seed+round(2*air+3*lead)+u.root+count);
  let B=pressure?'rose':warm?'gold':complementary[A];
  // Palette follows the current lead. A sustained phrase may keep its
  // colours across a bar change. An answer exchanges lead and edge.
  if(night&&pressure)A='ice';
  if(relation==='bass'&&prev?.swell&&prev.relation==='bass'&&!folded){A=prev.A;B=prev.B}
  if(relation==='answer'&&(bridge||prev?.swell&&role==='groove')){A=count%2?'ember':'gold';B=count%2?'ice':'ember'}
  if(relation==='run'&&(fall||priorFall)){A=diamond?'gold':count%2?'ice':'ember';B=diamond?'rose':A==='ice'?'ember':'ice'}
  if(relation==='paired'&&pair){A='mint';B='iris'}
  if(relation==='bass'&&folded){A=pressure?'rose':'iris';B=burst?'gold':'ice'}
  if(relation==='tutti'&&!payoff){A=swell||count%2?'mint':'ice';B=swell?'gold':A==='ice'?'mint':'ice'}
  if(relation==='decay'){A=prev?.A||'ice';B=prev?.B||'iris'}
  if(relation==='run'&&diamond){A='gold';B='rose'}
  if(relation==='legato'&&reprise) {A='ice';B='iris'}
  if(relation==='decay'&&prev?.close){A='ice';B='iris'}
  if(A===B)B='ice';
  if(prev&&prev.A===A&&prev.B===B&&!payoff&&!night&&relation!=='decay'&&relation!=='bass'&&!diamond) [A,B]=[B,A];
  const hook=units.find(v=>v.start>=start&&v.start<end&&v.hook>=0)?.hook;
  const returning=hook!=null&&scenes.some(c=>c.hook===hook&&c.section!==s.t0);
  const intent=payoff?'payoff':solo?'solo':swell?'arrival':pressure?'anticipation':reprise?'return':close||relation==='decay'?'release':q.intent;
  scenes.push({start,end,relation,A,B,dir,role,intent,section:s.t0,hook,returning,coil:false,solo,swell,pressure,fall,burst,payoff,phrase,
    reprise,close,secondary:!!diamond||!fall&&level>.72&&rhythm>=texture&&!carry,
    strain:!!pressure||!!(folded&&end>=peak-4*bar),width:.65+.35*level,
    motion:q.movement,turn:q.turn,root:u.root,lead,air,weight:q.weight});
  if(swell&&relation!=='bass'&&relation!=='run'||burst||payoff&&!prev?.payoff||diamond&&!prev?.secondary)accents.push([start,payoff?1.3:burst?.85:.58]);
 }
 for(let i=0;i<scenes.length;){
  const p=scenes[i];let j=i+1;
  while(j<scenes.length&&scenes[j].relation===p.relation)j++;
  const a=p.start,b=scenes[j-1].end;
  if(p.relation==='answer'){
   const turn=contraction(song,a,b);
   for(const v of scenes.slice(i,j)){
    v.coil=!!turn;v.turnBass=turn?.relief>0;
    // Bass withdrawing then returning warms the whole phrase. A
    // purely spectral descent winds inside the current palette.
    if(turn&&turn.relief>0){v.A='ember';v.B='gold'}
   }
  }
  for(const [n,q] of scenes.slice(i,j).entries()){
   q.from=a;q.to=b;
   q.petals=2*max(2,min(4,round((g.spokes+2*g.articulation-1)/2)));
   q.axis=(g.articulation*.67+g.lilt*.4)*g.hand;
   q.pitchShift=(q.root-song.mood.key+18)%12-6;
   q.exchange=q.relation==='bass'&&scenes[j]?.relation==='answer';
   q.warmup=p.swell?.[2]||2*bar;
   // A newly sustained bass bed is a single gesture. Spectral peaks
   // inside it are not all new drums. Yield immediately to a true
   // break, then restore the independent lanes for the response.
   if(p.relation==='bass'&&p.swell&&!p.burst){
    const rest=scenes.slice(i,j).find(x=>x.burst);
    const sustained=units.filter(u=>u.start>=a&&u.start<b&&u.start<a+8*bar);
    const held=sustained.find(u=>u.stats[0]<floorBass*.7||u.stats[1]>bright*1.3);
    const release=p.exchange?a+4*bar:held?.start??a+4*bar;
    q.reserveUntil=min(b,rest?.start??b,max(a+q.warmup,release));
    q.counterline=!p.exchange&&j-i>1;
   }
   // Preserve the outline after a rest. A second outline belongs to
   // the answering phrase, not the first attack of the returning bass.
   if(q.relation==='run'&&q.swell)q.secondary=false;
   if(q.relation==='run'&&n>0&&q.next==='solo')q.secondary=true;
   if(q.relation==='tutti'&&!q.payoff&&q.swell)q.secondary=true;
   q.clockIn=p.start;
   if(q.relation==='answer'&&scenes[i-1]?.exchange)q.clockIn=scenes[i-1].from;
   if(q.solo)q.invert=!!scenes[j]?.reprise;
   q.address=units.find(u=>u.start>=q.start&&u.start<q.end&&u.hook>=0)?.hook;
   q.melody=leads.filter(v=>v[0][0]>=q.start&&v[0][0]<q.end).length;
   q.n=n;q.next=scenes[j]?.relation;
   const type=({legato:q.close?'memory':q.reprise?'echo':'thread',bass:q.pressure?'gather':'ring',solo:'wings',tutti:'tutti',answer:'ring'})[p.relation];
   if(type){
    const left=q.solo?.times.at(-1)??q.start;
    hints.push([left+per*.5,min(q.end,left+bar*4),type,.32]);
   }
  }
  i=j;
 }
 Object.assign(story,{scenes,accents,solos,pairs,fans,motifs,hints,peak,endOfMusic:decayEnd,tail:decay,tempo:song.bpm,grid:song.bars});
 return story;
}

// Measure the attack of a drum separately from the long contour of its note.
// The bass channel needs a new low-frequency edge. The snare needs both
// body and crack, even when the tempo estimator has declined to label it.
function percussion(song){
 const {F,spectrum:{E}}=song;
 const bands=E.map(b=>{
  const ref=Math.sqrt(percentile(b,.96))||1;
  return Float32Array.from(b,v=>Math.sqrt(v)/ref);
 });
 const lag=max(1,round(.06*F));
 function edge(x,i){return max(0,x[i]-.5*(x[i-lag]+x[i-lag-1]))}
 const [sub,bass,mid,high,crack]=bands,low=[],top=[];
 for(let i=lag+1;i<sub.length;i++){
  const body=edge(bass,i),tip=edge(crack,i)+.42*edge(high,i);
  // The low-band rise begins near the left edge of the transform.
  // A sharper high transient is nearer its centre.
  low.push([i/F,edge(sub,i)+.28*body]);
  top.push([(i+.68)/F,Math.sqrt((body+.22*edge(mid,i))*tip)]);
 }
 function lane(data,labelled,interval){
  const peaks=data.filter(([,v],i)=>v>0&&v>data[i-1]?.[1]&&v>=data[i+1]?.[1]);
  const ref=max(.18,percentile(peaks.map(x=>x[1]),.92)||0);
  const candidates=peaks.map(([t,v])=>[t,sat(v/ref)])
    .concat(labelled.map(([t,v])=>[t,.85*v*v])).filter(x=>x[1]>.52);
  // A flam and the resonant tail share a single crest. Keep the actual
  // time of the strongest attack, without quantising to a tempo grid.
  const selected=[];
  for(const h of candidates.sort((a,b)=>b[1]-a[1]))
   if(selected.every(e=>abs(e[0]-h[0])>interval))selected.push(h);
  // The band detector integrates a window. When a millisecond attack
  // agrees, use it as the clock instead of the slower energy maximum.
  for(const [t,v] of labelled){
   let close=null;
   for(const h of selected)if(abs(h[0]-t)<interval&&(!close||abs(h[0]-t)<abs(close[0]-t)))close=h;
   if(!close&&v>.25)selected.push([t,.52+.23*v]);
   else if(close&&abs(close[0]-t)<.05&&v>.45)close[0]=t;
  }
  return selected.sort((a,b)=>a[0]-b[0]);
 }
 return [lane(low,song.kicks,.125),lane(top,song.snares,.112)];
}

// Band power identifies the instrument but its maximum may arrive several
// analysis hops after the stroke. Use a measured leading edge when the two
// agree. A slowly developing bass note needs more look-back than a crack.
// Reconcile only the performance. The original dynamics still describe the
// section for harmony, palette and phrase selection.
export function alignAttacks(events,impulses,hop,period,low){
 if(!impulses)return events;
 const before=min(period*.22,hop*(low?3.6:2)),after=min(period*.1,hop*1.35);
 const lane=[];
 let i=0;
 for(const [at,level,white] of events){
  while(i<impulses.length&&impulses[i][0]<at-before)i++;
  let match=null,rank=-Infinity;
  for(let j=i;j<impulses.length&&impulses[j][0]<=at+after;j++){
   const [time,strength]=impulses[j],offset=at-time;
   const merit=strength-.48*abs(offset)/(offset<0?after:before);
   if(merit>rank){match=impulses[j];rank=merit}
  }
  // Without a sharp edge, retain a real low-band swell at its own time
  // but don't turn a fractional rise in the spectrum into a white flash.
  const time=match?match[0]:at,attack=match?match[1]:0;
  const weight=match?level:level*.67;
  const hot=white&&attack>.38?1:0;
  const last=lane.at(-1);
  if(last&&last[0]===time){
   last[1]=max(last[1],weight);last[2]=max(last[2],hot);
  }else lane.push([time,weight,hot,attack]);
 }
 return lane.sort((a,b)=>a[0]-b[0]);
}

function compile(song,curves){
 const story=compose(arrange(song,curves),song);
 story.clock=choreograph(story,song);
 [story.feet,story.backbeat]=percussion(song);
 stage(story,song,curves);
 phrases(story,song,curves);
 story.replies=story.units.filter(u=>u.hook>=0).map(u=>[u.start,u.hook,windowed(story.notes,u.start,u.end)]).filter(x=>x[2].length);
 return story;
}
// A recording and an open stream use the same planner. The latter only
// takes the current arrangement, never the window's past note schedule.
export function prepare(song) {
 const curves=trace(song),story=compile(song,curves);
 const lowActivity=alignAttacks(story.feet,song.impulses,1/song.F,story.per,true);
 const drums=playedDrums(song,lowActivity,
  alignAttacks(story.backbeat,song.impulses,1/song.F,story.per,false));
 story.feet=drums.kicks;story.backbeat=drums.snares;story.cymbals=drums.hats;
 story.direction=writeDirection(story,song,curves,drums);
 // A subdivision hint belongs to its sounding stroke. A broad flux
 // peak at a different time cannot trigger another reply.
 const hits=[...drums.kicks,...drums.snares,...drums.hats].sort((a,b)=>a[0]-b[0]);
 story.performers=hits.flatMap(([at,v])=>{
  const hint=story.performers.find(p=>abs(p[0]-at)<=1.5/song.F);
  return hint?[[at,min(v,hint[1]),...hint.slice(2)]]:[];
 });
 story.composition=composeLight(story,song);
 // Sustained bass still gives a phrase weight even if it is not a
 // separate drum attack. Keep this evidence out of the strike lanes.
 story.composition.harmony=harmony(story,song,lowActivity);
 scoreSpace(story);
 story.composition.points=placePoints(story,song);
 if(!song.openEnded)story.composition.weave=counterpointPlan(song,story);
 return {story,curves};
}
// Keep the existing caller signature. No sheet data enters the planner.
export function directed(_sheet,song,prepared) {
 const {story,curves}=prepared??prepare(song);
 const stage=withRests(perform(story,song,curves),story,song);
 const pitched=sustained(playLeads(stage,story),story,song);
 const player=playPair(percussionPhrases(pitched,story,song),story);
 const high=points(story.composition.points??[]);
 const layers=layered(story,song,palette);
 // Apply the recording's rest mask AFTER all independent performers.
 // Even a recognised hook cannot draw through measured digital silence.
 let lit=false;
 function frame(t){
  const i=max(0,round(t*song.F)-1);
  lit=t>=0&&t<story.endOfMusic&&!story.silences.some(([a,b])=>t>=a&&t<b)
   &&song.spectrum.E.some(b=>b[i]>0)&&curves.presence[i]>0;
  if(lit){
   layers?.frame(t);
   if(!layers?.full)player.frame(t);
   high.frame(t);
  }
 }
 function add(x,y,o){
  if(lit){
   if(!layers?.full)player.add(x,y,o);
   if(layers)layers.add(x,y,o);
   return high.add(x,y,o);
  }
  o[0]=o[1]=o[2]=0;return o;
 }
 return {...restrain({frame,add},t=>(story.scenes.findLast(q=>q.start<=t)??story.scenes[0]).energy),story};
}
export const automatic=directed;
export const plan=(_,song)=>directed(null,song).story;

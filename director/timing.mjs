import {sustainControl,exposure} from './movement.mjs';
 // A weak partial during the sustain of a chord is not an instruction
// to move. Only independent musical attacks can open a new motion window.
const {min,max,abs,round}=Math;
function before(a,t){let lo=0,hi=a.length;while(lo<hi){const i=(lo+hi)>>1;if(a[i][0]<=t)lo=i+1;else hi=i}return lo-1}
export function rests(score,song) {
 const {per,dur,mid,top}=score;
 const edge=(t,list)=>{
  let best=0;
  for(let j=before(list,t+.052);j>=0&&list[j][0]>=t-.059;j--)best=max(best,list[j][1]);
  return best;
 };
 const times=[0,dur],protectedPeriods=[...score.silences,...score.falls.map(([a,b,c])=>[a-per,c+per])];
 const add=t=>{if(t>=0&&t<=dur)times.push(t)};
 for(const q of score.scenes)if(q.entrance){
  add(q.start);
  protectedPeriods.push([q.start-min(.2,.4*per),q.start+min(.12,.4*per)]);
 }
 // Keep actual articulated notes, replies and drum strokes. Weak
 // second-pass percussion hypotheses can colour an existing motion
 // but do not set a still phrase in motion on their own.
 for(const [t] of score.notes)add(t);
 for(const [t] of score.calls)add(t);
 for(const [t,v] of [...score.feet,...score.backbeat])if(v>=.74)add(t);
 for(const [t,v] of [...mid,...top])if(v>.78)add(t);
 for(const [t,v] of song.hats)if(v>.58&&edge(t,top)>.58)add(t);
 for(const q of score.composition.layers){
  for(const n of q.notes){
   // A coherent melodic phrase has its own entrances, including
   // quieter pitches beneath a stronger part. Do not wake for an
   // isolated change in harmonic dominance without a fresh edge.
   if(n.role!=='held'||max(edge(n.at,mid),edge(n.at,top))>.51||
      q.notes.length>1 && n.confidence>.78 && edge(n.at,mid)>.22)add(n.at);
   for(const t of n.articulations||[])if(n.contour||edge(t,mid)>.51||edge(t,top)>.51)add(t);
  }
 }
 // A scored drum has to coincide with a measured strike. A place in
 // a repeating rhythm alone is never evidence of a new attack.
 for(const b of score.direction.drums)for(const lane of b.lanes)for(const n of lane.notes){
  if(n.v>.57||edge(n.at,mid)>.55||edge(n.at,top)>.55)add(n.at);
 }
 for(const f of score.direction.fills)for(const n of f.notes)add(n.at);
 for(const [t,,span] of score.impacts)protectedPeriods.push([t,t+span]);
 for(const [a,b] of score.silences){
  protectedPeriods.push([a-.16,b+.1]);add(a);add(b);
 }
 // Keep the pitch trajectory continuous when a measured glide spans
 // several pulses, and keep a true release dark.
 for(const a of score.composition.layers)if(a.notes[0]?.contour)protectedPeriods.push([a.start,a.end]);
 times.sort((a,b)=>a-b);
 const result=[];
 for(let j=1;j<times.length;j++){
  const start=times[j-1],end=times[j];
  if(end-start<max(.41,per*.78)||start===0||end>=score.endOfMusic)continue;
  const stop=start+min(.23,.4*per);
  if(protectedPeriods.some(([a,b])=>a<end-.00001&&b>stop+.00001))continue;
  result.push([stop,end,start]);
 }
 return result;
}


// The two voices keep distinct clocks. A continuous pitched line may
// carry through a gap, a detached figure must settle. A real attack
// always runs at transport time. Never scrub forward through a rest.
export function withRests(player,score,song){
 const textures=score.composition.textures;
 const recall=score.composition.development.recall;
 const schedule=rests(score,song).filter(([a,b])=>!textures.some(q=>a<q.end&&b>q.start)&&!(recall&&b>recall.start));
 if(score.composition.development.continuous){
  const live=[...score.direction.blocks,...score.direction.cues.filter(q=>q.kind==='resolve')];
  for(let i=schedule.length-1;i>=0;i--){
   const [lo,hi]=schedule[i];
   if(live.some(a=>lo<a.end&&hi+.2>a.start))schedule.splice(i,1);
  }
 }
 const fraction=1-score.composition.id.joined**3;
 score.composition.rests=schedule;
 score.composition.restWeight=fraction;
 if(!fraction)return player;
 // Luminance and pose run on separate envelopes. Even in a still
 // scene a strong measured transient can light the existing contour.
 // Normalise each lane against nearby attacks, then merge coincident hits.
 const accents=[];
 // A 4 ms analysis of the recording times the leading edge. A late
 // harmonic peak from a different detector cannot advance the clock.
 if(song.impulses){
  // Spend less contrast on a packed subdivision than on a
  // solitary attack, and keep weak background edges unobtrusive.
  for(const [i,[time,strength]] of song.impulses.entries()){
   if(strength<.26||textures.some(a=>a.start<=time&&time<a.end))continue;
   const spread=song.impulses;
   const dwell=((spread[i+2]?.[0]??time+.6)-(spread[i-2]?.[0]??time-.6))/4;
   const space=min(1,max(.42,dwell/(score.per*.55)));
   const weight=strength**1.45;
   accents.push([time,min(1,weight*1.5)*space]);
  }
 }else{
  // Legacy analysis without PCM retains only corroborated local attacks.
  const raw=[...score.mid,...score.top].filter(n=>n[1]>=.6).sort((a,b)=>a[0]-b[0]);
  for(const [time,strength] of raw){
   if(accents.length && time-accents.at(-1)[0]<.08){
    if(strength>accents.at(-1)[1])accents[accents.length-1]=[time,strength];
   }else accents.push([time,strength]);
  }
 }
 score.composition.accents=accents;
 // On a return from a rest, allow the new pitched stroke through
 // immediately. Continue to ease the held surroundings independently.
 const entries=[
  ...score.direction.blocks.flatMap(b=>b.run.flatMap(r=>r.notes.map(n=>n.at))),
  ...score.composition.layers.filter(a=>a.kind!=='held'&&a.kind!=='texture').flatMap(a=>a.notes.map(n=>n.at))
 ];
 const articulated=new Set(schedule.filter(w=>entries.some(t=>abs(w[1]-t)<.001)));
 let keep=0,locked=false,bufferAt=-Infinity,accent=0,reveal=0;
 const follow=sustainControl(song);
 const plate=new Float32Array(44*34*3),rgb=[0,0,0];
 function sample(at,time){
  // Preserve the part that owns the phrase. Continue to perform its
  // sustain with the recording rather than parking a rendered image.
  player.frame(at,follow(at,time));
  let j=0;
  for(let y=0;y<34;y++)for(let x=0;x<44;x++){
   player.add((x+.5)/22-1,(y+.5)/17-1,rgb);
   for(const v of rgb)plate[j++]=v;
  }
  bufferAt=at;
 }
 function frame(t){
  keep=0;locked=false;accent=0;reveal=0;
  for(let j=before(accents,t);j>=0&&t-accents[j][0]<.155;j--){
   const [at,v]=accents[j];
   accent=max(accent,v*(1-(t-at)/.155)**2);
  }
  const w=schedule[before(schedule,t)];
  if(w){
   const [at,end]=w;
   const span=min(.195,score.per*.4);
   if(t<end+span){
    // Release from zero velocity. A brightness impact can happen
    // on this frame, even if its geometry has barely moved.
    const u=max(0,(t-end)/span);
    keep=fraction*(1-u*u*(3-2*u));
    if(t>=end&&articulated.has(w))reveal=.32*(1-u)**2;
    sample(at,min(t,end));
    locked=keep===1;
   }
  }
  if(!locked)player.frame(t);
 }
 function add(x,y,o){
  if(!locked)player.add(x,y,o);
  if(keep){
   const ix=max(0,min(43,round(21.5+x*22))),iy=max(0,min(33,round(16.5+y*17)));
   const pos=(iy*44+ix)*3;
   const old=max(plate[pos],plate[pos+1],plate[pos+2]);
   const weight=reveal&&old<.003?keep*(1-reveal):keep;
   // Blend in displayed light to avoid a one-frame halo on unlit LEDs.
   for(let j=0;j<3;j++){
    const v=plate[pos+j];
    if(locked){o[j]=v;continue}
    const a=o[j];
    const f=Math.sqrt(a/(a+.44))*(1-weight)+Math.sqrt(v/(v+.44))*weight;
    o[j]=.44*f*f/max(1e-6,1-f*f);
   }
  }
  if(accent){
   // One common gain over a held pose preserves every colour ratio.
   const lift=1+2.25*fraction*accent/(1+.46*keep+(1-keep)*max(o[0],o[1],o[2]));
   for(let j=0;j<3;j++)o[j]*=lift;
  }
  return o;
 }
 return exposure({frame,add},score);
}

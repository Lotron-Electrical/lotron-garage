// Let an exposed, ringing pitch take the stage. Never emit particles
// on a timer. Each tip has one attack, one pitch and a finite release.
const {max,min,abs,floor,round,log2,cos,sin,PI,hypot}=Math;
const clip=x=>max(0,min(1,x)),ease=x=>clip(x)**2*(3-2*clip(x));
const ink=u=>abs(u)>=1?0:(1-u*u)**3;
const hue=(h,k)=>.012+.988*clip(abs(((h+[0,4,2][k])%6+6)%6-3)-1)**1.8;
const hz=x=>floor(x/256)/2,db=x=>x%256/2-64;
const pitch=f=>round(69+12*log2(f/440));
const near=(a,b)=>abs(a-b)<max(6,b*.014);
function level(peaks,i,f){
 let v=-90;
 for(const x of peaks[i]??[])if(near(hz(x),f))v=max(v,db(x));
 return v;
}
// Track a narrow spectral peak across the attack and several frames of
// its decay. Reject noise, existing partials and overtones of a lower note.
export function ringingNotes(song,s){
 const {peaks,rate}=song.voiceFeatures??{};
 if(!peaks?.length||!song.impulses)return [];
 const {per,composition:c}=s;
 const occupied=[...c.textures,...c.pairs,...c.leads];
 const drums=[...s.feet,...s.backbeat].filter(a=>a[1]>.74);
 const notes=[];
 for(const [at,attack] of song.impulses){
  if(occupied.some(q=>at>=q.start&&at<q.end)||drums.some(e=>abs(e[0]-at)<2/rate))continue;
  const k=round(at*rate),row=peaks[k+2];
  if(!row?.length)continue;
  const partial=row.find(x=>hz(x)>=740&&hz(x)<3250);
  if(partial==null)continue;
  const f=hz(partial),v=db(partial);
  if(v<db(row[0])-6||v< -22)continue;
  const prior=max(level(peaks,k-2,f),level(peaks,k-3,f),level(peaks,k-4,f));
  if(v-prior<10||level(peaks,k+1,f)<v-8||level(peaks,k+3,f)<v-7)continue;
  if(row.some(x=>{
   const multiple=round(f/hz(x));
   return multiple>=2&&multiple<=6&&near(hz(x)*multiple,f)&&db(x)>=v-9;
  }))continue;
  // A competing cluster of nearby partials is a texture, not a bell.
  if(row.filter(x=>hz(x)>f*.6&&db(x)>v-5).length>2)continue;
  let j=k+4;
  while(j<peaks.length&&j-k<=2*rate*per&&level(peaks,j,f)>v-17)j++;
  const span=(j-k)/rate;
  if(span<.1)continue;
  const confidence=clip((v-prior)/20)*clip(span/.16);
  notes.push({at,pitch:pitch(f),frequency:f,v:.38+.42*clip(attack)+.20*confidence,confidence,span});
 }
 return notes;
}
export function tracePoint(notes,n,id,per){
 const last=notes.at(-1),gap=n.at-(last?.at??-Infinity);
 const related=gap<=per*1.55,interval=related?n.pitch-last.pitch:0;
 const run=interval&&abs(interval)<=9?Math.sign(interval)*(Math.sign(last.run)===Math.sign(interval)?abs(last.run)+1:1):0;
 const repeated=related&&!interval;
 const length=min(.68,per*1.42,n.span+.14);
 // Held tones have room for a single stroke. Closing a repeated tone
 // into a loop is a measured return, never a scheduled second attack.
 const simple=n.solitary&&n.span>=per;
 const shape=simple?(repeated?'circle':'line'):run<0?'rain':'spark';
 const theta=id.phase+id.hand*(n.pitch-81)*PI/(6+round(id.aspect*4));
 const hue0=id.phase*3/PI+(n.pitch-81)*.29;
 const x=.79*sin(theta),y=-.57*Math.tanh((n.pitch-84)/9)+.19*cos(theta);
 const drift=shape==='rain'?min(.54,.16+.046*abs(interval))*clip(length/max(.18,gap)):0;
 const span=simple?n.span+.12:length;
 return {...n,x,y,theta,hue0,run,shape,drift,span,
  sweep:abs(run)>=3?min(6,1.5*abs(run)):0};
}
export function placePoints(s,song){
 const notes=ringingNotes(song,s),placed=[];
 const {composition:c,per}=s;
 for(const [i,n] of notes.entries()){
  const stop=n.at+n.span;
  const solitary=stop<=(notes[i+1]?.at??Infinity)&&
   ![...s.feet,...s.backbeat].some(e=>e[0]>=n.at-per/2&&e[0]<stop)&&
   !c.harmony?.regions.some(r=>r.start<stop&&r.end>n.at);
  placed.push(tracePoint(placed,{...n,solitary},c.id,per));
 }
 // If the ringing notes account for the entire audible phrase, their
 // tails own the gaps too. Never reveal a generic backing shape as a
 // point dies. A real bass, other onset or chord keeps its own stage.
 const {E}=song.spectrum??{};
 if(E&&placed.length){
  const pitches=new Map(placed.map(n=>[n.at,n]));
  const {rate,peaks}=song.voiceFeatures;
  for(const [i,[at]] of song.impulses.entries()){
   const n=pitches.get(at);
   if(!n)continue;
   const until=min(song.dur,song.impulses[i+1]?.[0]??Infinity);
   const first=round(at*rate)+1,next=pitches.get(until);
   const fundamental=n.frequency;
   const crest=level(peaks,first+1,fundamental);
   let end=first,ringEnd=first;
   // Test the unnormalised spectrum throughout the release. A
   // newly arriving instrument can reclaim the room at any time.
   for(;end<min(peaks.length,round(until*rate));end++){
    const b=round(end*song.F/rate)-1;
    const total=E.reduce((z,v)=>z+(v[b]||0),0);
    if(total<=1e-12)continue;
    const high=(E[3][b]||0)+(E[4][b]||0);
    if(high<total*.94)break;
    const row=peaks[end];
    if(row.length&&db(row[0])> -25&&pitch(hz(row[0]))!==n.pitch){
     // A centred FFT hears the following note up to half a window
     // early. Keep the gap clean until its independently timed attack.
     if(next&&until*rate-end<=2&&pitch(hz(row[0]))===next.pitch)end=round(until*rate);
     break;
    }
    if(level(peaks,end,fundamental)>=crest-30)ringEnd=end;
   }
   if(end-first<rate*min(.16,n.span*.6))continue;
   n.exposedUntil=end>=min(peaks.length,round(until*rate))?until:end/rate;
   n.fromRest=!i||s.silences?.some(([,b])=>abs(b-at)<2/song.F);
   if(n.shape==='line'||n.shape==='circle'){
    // Carry only an actually ringing tail through the join. Begin
    // fading at the measured fall, even during a longer release.
    n.releaseAt=n.span-.22;
    n.span=max(n.span,min(n.exposedUntil,ringEnd/rate)-at+.12);
   }
  }
 }
 return placed;
}
export function points(notes){
 let live=[],weight=0;
 function frame(t){
  live=[];weight=0;
  let i=notes.findLastIndex(n=>n.at<=t);
  const last=notes[i],previous=notes[i-1];
  if(last?.exposedUntil>t){
   const linked=previous?.exposedUntil===last.at;
   weight=last.fromRest||linked?1:ease((t-last.at)/.12);
  }else{
   const stop=last?.exposedUntil??previous?.exposedUntil;
   if(stop&&t>=stop)weight=1-ease((t-stop)/.14);
  }
  for(;i>=0;i--){
   const n=notes[i],dt=t-n.at;
   if(dt>2.5&&n.span<dt)break;
   if(dt>=n.span)continue;
   const held=n.shape==='line'||n.shape==='circle',u=dt/n.span;
   const fade=n.releaseAt==null?.22:n.span-n.releaseAt;
   const gain=held?ease(dt/min(.22,n.span*.34))*ease((n.span-dt)/fade):
    ease((dt+.015)/.068)*(1-ease(u));
   if(held)weight=max(weight,gain);
   const travel=n.drift*ease(u);
   live.push({n,held,travel,gain:gain*n.v,co:cos(n.theta),si:sin(n.theta),u});
  }
 }
 function add(x,y,o){
  if(!live.length&&!weight)return o;
  if(weight)for(let j=0;j<3;j++)o[j]*=(1-weight)**2;
  for(const {n,held,travel,gain,co,si,u} of live){
   let a,h=n.hue0,white=0;
   if(held){
    const along=x*co+y*si,across=y*co-x*si;
    const circle=n.shape==='circle';
    const width=.56+.19*n.v;
    a=circle?ink((hypot(x*1.29,y)-width)/.094):
     ink(across/.094)*ease((width-abs(along))/.15);
    if(!a)continue;
    h+=n.sweep*(circle?Math.atan2(y,x)/(2*PI):.5*along/width);
   }else{
    const dx=x-n.x,dy=y-n.y-travel;
    if(abs(dx)>.18||abs(dy)>.34)continue;
    const core=ink(hypot(dx*1.29,dy)/.094);
    const tail=travel?ink(dx/.051)*ink((dy+.5*travel)/(.06+.5*travel)):0;
    const cross=ink(dx/.043)*ink(dy/.205)+ink(dy/.055)*ink(dx/.16);
    a=core+.26*cross+.44*tail;white=.76*core*(1-u);
    if(!a)continue;
    h+=n.sweep*clip((-dy+.05)/.31);
   }
   for(let j=0;j<3;j++)o[j]+=gain*a*(white+(1-white)*hue(h,j));
  }
  return o;
 }
 return {frame,add};
}

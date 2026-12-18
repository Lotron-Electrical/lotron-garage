import {resonances} from './resonances.mjs?v=44';
import {toneEdges} from './edges.mjs?v=45';
// Optional spectral evidence for parallel voices. The piano roll used for
// motif recognition deliberately retains a single lead. To hear a short
// pitched answer against a continuing note we need simultaneous partials.
// Cache spectral data only. Part allocation is a separate, repeatable pass.
const {abs,round,min,max,log2,log10,PI,cos,sin,floor}=Math;
const clamp=x=>min(1,max(0,x));
const midi=f=>69+12*log2(f/440);
const quant=(list,q)=>list.length?list.slice().sort((a,b)=>a-b)[floor(q*(list.length-1))]:0;
const mean=a=>a.reduce((s,x)=>s+x,0)/max(1,a.length);
const stamp=t=>round(t*1000)/1000;
export function spectrum(size){
 const W=new Float32Array(size),real=new Float32Array(size),imag=new Float32Array(size);
 const rev=new Uint16Array(size),C=new Float32Array(size/2),S=new Float32Array(size/2);
 for(let i=0;i<size;i++){
  rev[i]=(rev[i>>1]>>1)|((i&1)*(size>>1));
  W[i]=.5-.5*cos(2*PI*i/size);
  if(i<size/2){C[i]=cos(-2*PI*i/size);S[i]=sin(-2*PI*i/size)}
 }
 return function measure(x,from,power){
  for(let i=0;i<size;i++){real[rev[i]]=(x[from+i]||0)*W[i];imag[i]=0}
  for(let step=1;step<size;step*=2){
   const stride=size/(2*step);
   for(let a=0;a<size;a+=2*step)for(let j=0;j<step;j++){
    const l=a+j,h=l+step,k=j*stride;
    const p=C[k]*real[h]-S[k]*imag[h],q=S[k]*real[h]+C[k]*imag[h];
    real[h]=real[l]-p;imag[h]=imag[l]-q;real[l]+=p;imag[l]+=q;
   }
  }
  for(let i=0;i<size/2;i++)power[i]=real[i]**2+imag[i]**2;
 };
}
export async function partials(buffer){
 const step=max(1,round(buffer.sampleRate/11025)),rate=buffer.sampleRate/step;
 const n=floor(buffer.length/step),N=1024,H=N/4,mono=new Float32Array(n);
 const l=buffer.getChannelData(0),r=buffer.numberOfChannels>1?buffer.getChannelData(1):l;
 for(let i=0,j=0;i<n;i++){
  let value=0;
  for(let k=0;k<step;k++,j++)value+=l[j]+r[j];
  mono[i]=value/(2*step);
 }
 const fft=spectrum(N),power=new Float32Array(N/2),hz=rate/N;
 const peaks=[],lo=max(2,round(100/hz)),hi=min(N/2-1,round(5000/hz));
 const weights=Float32Array.from(power,(_,k)=>Math.sqrt(k));
 const indices=new Uint16Array(18);
 for(let p=0;p<n;p+=H){
  if(p&&p%(H*600)===0)await new Promise(done=>setTimeout(done,0));
  fft(mono,p-(N>>1),power);
  let count=0;
  for(let j=lo;j<hi;j++){
   if(power[j]<=1e-10||power[j]<=power[j-1]||power[j]<power[j+1])continue;
   const strength=power[j]*weights[j];
   let k=count;
   while(k&&power[indices[k-1]]*weights[indices[k-1]]<strength){
    if(k<indices.length)indices[k]=indices[k-1];k--;
   }
   if(k<indices.length){indices[k]=j;count=min(indices.length,count+1)}
  }
  const row=[];
  for(let k=0;k<count;k++){
   const j=indices[k],a=10*log10(power[j-1]+1e-20),b=10*log10(power[j]),c=10*log10(power[j+1]+1e-20);
   const d=.5*(a-c)/(a-2*b+c);
   // One integer per partial. Half-hertz frequency and half-decibel level.
   row.push(round(2*(j+d)*hz)*256+max(0,min(255,round(2*(b-.25*(a-c)*d+64)))));
  }
  peaks.push(row);
 }
 return {mono,rate,voiceFeatures:{rate:rate/H,peaks}};
}
export async function enrich(buffer,song){
 const {mono,rate,voiceFeatures}=await partials(buffer);
 song.voiceFeatures=voiceFeatures;
 song.impulses=impactTimes(mono,rate);
 song.resonances=buffer.numberOfChannels>1?resonances(buffer,song.per):[];
 song.toneEdges=toneEdges(buffer,song);
 return song;
}
// Vectors are measured in half-open semitone bins, with the octave retained.
// Keep several exposed pitches in a frame, not just its most energetic bin.
function listen({peaks,rate:F}){
 const N=peaks.length,lo=40,hi=99,count=hi-lo+1;
 const db=new Float32Array(count*N).fill(-80),level=new Float32Array(N).fill(-80);
 for(let f=0;f<N;f++)for(const value of peaks[f]){
  const p=round(midi(floor(value/256)/2));
  if(p<lo||p>hi)continue;
  const d=value%256/2-64;
  const i=f*count+p-lo;
  if(d>db[i])db[i]=d;
  if(p>=48&&d>level[f])level[f]=d;
 }
 const high=quant(Array.from(level),.92);
 const get=(p,i)=>p<lo||p>hi||i<0||i>=N?-80:db[i*count+p-lo];
 function peak(p,a,b){
  let v=-80;
  for(let f=max(0,a);f<=min(b,N-1);f++)v=max(v,get(p,f));
  return v;
 }
 return {F,N,lo,hi,count,level,high,get,peak};
}
// Follow a stable harmonic series through changing note attacks, with
// hysteresis on the winning pitch. A temporary breath may split a ridge
// for several frames without moving the visual line to a different pitch.
function sustains(measure,attacks,per){
 const {F,N,level,high,get,peak}=measure;
 const lines=[],out=[],pad=round(.10*F),span=pad*2+1;
 const weight=(p,f)=>clamp((get(p,f)-max(-64,level[f]-17,high-36))/15);
 for(let p=48;p<=88;p++){
  const S=new Float32Array(N+1);
  for(let f=0;f<N;f++){
   const w=weight(p,f);
   const rich=w?weight(p+12,f)*.58+weight(p+19,f)*.36+weight(p+24,f)*.26:0;
   S[f+1]=S[f]+w*(1+rich);
  }
  lines.push({p,S});
 }
 const spans=[];
 let current=null;
 for(let f=0;f<N;f++){
  let best=null,large=0;
  for(const {p,S} of lines){
   const value=(S[min(N,f+1+pad)]-S[max(0,f-pad)])/span;
   const rank=value*(p===current?.pitch?1.35:1);
   if(rank>large){large=rank;best=p}
  }
  if(large<.39)best=null;
  if(best!==current?.pitch){
   if(best!==null){
    current={at:f/F,end:f/F,pitch:best,weight:0};
    spans.push(current);
   }else current=null;
  }
  if(current){current.end=(f+1)/F;current.weight+=large/F}
 }
 const length=max(.27,min(.62,.75*per));
 for(const q of spans){
  let p=q.pitch;
  const begin=round(F*q.at),stop=round(F*q.end);
  const d=q.end-q.at;
  if(d<length*.65||q.weight/d<.72)continue;
  // Resolve loud upper partials against a persistent fundamental.
  if(p>=72){
   let shared=0;
   for(let f=begin;f<stop;f++)if(get(p-12,f)>max(high-32,get(p,f)-15))shared++;
   if(shared>=.38*(stop-begin))p-=12;
  }
  const first=peak(p,begin,begin+pad*2);
  let from=begin;
  while(from<begin+pad&&get(p,from)<first-12)from++;
  const near=attacks.filter(a=>a.at>=q.at-.08&&a.at<=q.at+.10);
  const chosen=near.sort((a,b)=>abs(a.at-from/F)-abs(b.at-from/F))[0];
  const at=chosen?.at??from/F;
  const prev=out.at(-1);
  if(prev&&prev.pitch===p&&q.at-prev.end<.5*per){
   prev.end=q.end;prev.weight+=q.weight;continue;
  }
  const v=clamp((peak(p,begin,stop)-high+22)/22);
  out.push({at,end:q.end,pitch:p,v,weight:q.weight});
 }
 return out.filter(n=>n.end-n.at>=length).map((n,i,list)=>{
  const {at,pitch,v,weight}=n;
  const end=min(n.end,list[i+1]?.at??Infinity);
  const confidence=clamp(.26+.32*weight/(end-at)+.24*min(1,(end-at)/(3*per)));
  const articulations=[];
  for(const a of attacks){
   if(a.at<at+.08||a.at>=end-.04)continue;
   const f=round(a.at*F);
   if(peak(pitch,f,f+pad)>max(peak(pitch,f-pad,f-1)+2,high-24)||
      peak(pitch+12,f,f+pad)>max(peak(pitch+12,f-pad,f-1)+3,high-24))
    articulations.push(stamp(a.at));
  }
  return {at:stamp(at),end:stamp(end),pitch,v:stamp(v),role:'held',confidence:stamp(confidence),articulations};
 });
}
function attackTimes(song,score,per){
 const onsets=[...score.mid||[],...score.top||[],...song.notes||[]]
  .map(([at,v])=>({at,v})).sort((a,b)=>a.at-b.at);
 const out=[];
 for(const e of onsets){
  const prior=out.at(-1);
  if(prior&&e.at-prior.at<min(.068,per*.17))prior.v=max(prior.v,e.v);
  else out.push(e);
 }
 return out;
}
function notesAt(a,per,measure){
 const {F,N,level,high,peak,get}=measure;
 const t=round(a.at*F);
 if(t>=N)return [];
 const pre=max(2,round(.09*F)),width=max(2,round(min(.11,.2*per)*F));
 const from=max(0,t-1),to=min(N-1,t+width);
 let top=-80;
 for(let k=from;k<=to;k++)top=max(top,level[k]);
 if(top<max(-60,high-28))return [];
 const list=[];
 for(let p=49;p<=93;p++){
  const volume=peak(p,from,to);
  const local=clamp((volume-max(top-14,high-27))/14);
  if(local<.08)continue;
  let length=0;
  for(let i=from;i<=to;i++)if(get(p,i)>volume-10)length++;
  if(length<2)continue;
  const before=peak(p,t-pre-1,t-2);
  const after=peak(p,to+2,to+pre);
  const rise=clamp((volume-before-1)/14);
  if(rise<=0)continue;
  const life=clamp(length/(.09*F));
  const fade=clamp((volume-after)/15);
  const v=clamp((volume-high+23)/22);
  const resonance=peak(p-12,from,to)>volume-16;
  const upper=max(peak(p+12,from,to),peak(p+19,from,to))>volume-15;
  // A newly excited harmonic may belong to the accompaniment. At
  // each candidate attack, compare the measured pitch against the
  // loudest competing pitch in the same frames. Octave doublings
  // count as the same voice. Require two frames of evidence so a
  // single noisy peak does not acquire the whole ceiling.
  let lead=-Infinity,preceding=-Infinity;
  for(let f=from;f<=to;f++){
   const db=get(p,f);
   if(db<=volume-10){preceding=-Infinity;continue}
   let rival=-80;
   for(let k=measure.lo;k<=measure.hi;k++)if((k-p)%12!==0)rival=max(rival,get(k,f));
   const margin=db-rival;
   lead=max(lead,(margin+preceding)*.5);
   preceding=margin;
  }
  const quality=.38*local+.32*rise+.12*life+.12*fade+.06*a.v;
  list.push({pitch:p,v,quality,rise,fade,local,life,resonance,upper,lead,at:a.at});
 }
 return list.sort((x,y)=>y.quality-x.quality);
}
// A pitched strike and its upper partial often rise together. Track the
// register of a whole phrase to resolve the octave rather than switching
// octave on each note. Look for runs at a steady subdivision, either way.
function struck(rows,per){
 const candidates=rows.map(notes=>{
  const found=[];
  for(const n of notes.slice(0,3)){
   if(n.pitch<65||n.quality<.64||n.local<.53||n.rise<.33||n.quality<notes[0].quality-.13)continue;
   found.push(n);
   if(n.resonance&&n.pitch>=77)
    found.push({...n,pitch:n.pitch-12,quality:n.quality-.055});
  }
  return found;
 });
 const runs=[];
 for(let i=0;i<candidates.length;i++){
  for(const first of candidates[i])for(const dir of [-1,1]){
   let paths=[{notes:[first],value:first.quality}];
   for(let j=i+1;j<candidates.length&&j<i+12&&paths.length;j++){
    const next=[];
    for(const {notes,value} of paths){
     const prev=notes.at(-1);
     for(const n of candidates[j]){
      const dt=n.at-prev.at;
      if(dt>min(.4,per*.7)||dt<.075)continue;
      const interval=dir*(n.pitch-prev.pitch);
      if(interval<=0||interval>8)continue;
      const pace=(n.at-first.at)/notes.length;
      if(abs(dt-pace)>.034+.14*pace)continue;
      const cost=.04*abs(interval-3)+.02*abs(interval-(notes.length<2?interval:dir*(prev.pitch-notes.at(-2).pitch)));
      const row={notes:[...notes,n],value:value+n.quality-cost};
      next.push(row);
      if(row.notes.length>=5&&abs(n.pitch-first.pitch)>=7&&row.value/row.notes.length>.735)
       runs.push(row);
     }
    }
    paths=next.sort((a,b)=>b.value-a.value).slice(0,5);
   }
  }
 }
 const chosen=[];
 for(const {notes} of runs.sort((a,b)=>b.value-a.value)){
  const first=notes[0].at,last=notes.at(-1).at;
  if(chosen.some(s=>s[0].at<last+per*.28&&s.at(-1).at>first-per*.28))continue;
  chosen.push(notes);
 }
 return chosen.sort((a,b)=>a[0].at-b[0].at);
}
// Short voiced pulses in a register independent of the held line.
// "Syllable" describes the articulation, not a claim of vocal separation.
function syllabic(rows,held,chimes,per){
 const groups=[];
 for(const list of rows){
  const best=list.filter(n=>{
   if(n.pitch>69||n.quality<.69||n.local<.55||n.rise<.30||n.life<.5||!n.upper) return false;
   if(held.some(h=>n.at>=h.at-.055&&n.at<h.end&&(h.pitch-n.pitch)%12===0))return false;
   return !chimes.some(q=>q[0].at<=n.at&&n.at<=q.at(-1).at);
  }).map(n=>({...n,weight:n.quality+.05*n.upper+.04*n.fade-.006*abs(n.pitch-58)}))
    .sort((a,b)=>b.weight-a.weight)[0];
  if(!best)continue;
  const prev=groups.at(-1),gap=best.at-(prev?.at(-1).at??-Infinity);
  if(!prev||gap>1.15*per||best.at-prev[0].at>4*per)groups.push([best]);
  else if(gap>=max(.09,.21*per))prev.push(best);
 }
 return groups.filter(list=>{
  if(list.length<3||new Set(list.map(n=>n.pitch)).size<2)return false;
  if(mean(list.map(n=>n.quality))<.78||mean(list.map(n=>n.rise))<.5)return false;
  // A series only on the beat is more likely a repeated bass drum.
  const intervals=list.slice(1).map((q,i)=>(q.at-list[i].at)/per);
  return intervals.some(x=>x<.8)&&list.some(q=>q.upper||q.life>.95);
 });
}
function events(groups,role,per,dur){
 const out=[];
 groups.forEach((group,i)=>{
  const id=role+'-'+i;
  for(const [j,n] of group.entries()){
   const dt=group[j+1]?.at-n.at;
   const span=role==='chime'?min(.38,.82*per):min(.36,.72*per);
   const length=Number.isFinite(dt)?min(dt*(role==='chime'?1.32:.94),span):span;
   const end=min(dur,n.at+length);
   if(end>n.at+.015)out.push({at:stamp(n.at),end:stamp(end),pitch:n.pitch,
    v:stamp(.66*n.v+.34*n.local),role,confidence:stamp(n.quality),group:id});
  }
 });
 return out;
}
// A rapidly retriggered glissando can drop only a fraction of one
// semitone per strike. Use the measured frequencies before MIDI rounding.
// Link local high partials by attack spacing and frequency continuity.
// A stationary hat, sustained chord or single whistle cannot qualify.
function descents(features,measure,song,per){
 const {peaks,rate}=features;
 const limit=measure.high-29;
 function level(f,hz){
  let v=-80;
  if(!peaks[f])return v;
  for(const k of peaks[f]){
   const h=floor(k/256)*.5;
   if(abs(h-hz)<hz*.017)v=max(v,k%256*.5-64);
  }
  return v;
 }
 const hits=[];
 for(let f=2;f<peaks.length-2;f++){
  for(const k of peaks[f]){
   const hz=floor(k/256)*.5,v=k%256*.5-64;
   if(hz<1050||v<limit)continue;
   const l=level(f-1,hz),r=level(f+1,hz);
   if(l>v||r>=v||max(l,r)<v-10)continue;
   const drop=min(v-level(f-2,hz),v-level(f+2,hz));
   if(drop<4)continue;
   // Distinguish a pitched train from a sequence of unrelated noise peaks.
   const mate=max(level(f,hz*2/3),level(f,hz/3),level(f,hz/2),level(f,hz*1.5));
   const tonal=mate>max(limit-9,v-23);
   hits.push({at:f/rate,pitch:midi(hz),power:clamp((v-limit)/22),rise:clamp(drop/14),tonal});
  }
 }
 const candidates=[];
 for(const div of [2,3,4,6,8]){
  const period=per/div;
  if(period<.08||period>.235)continue;
  const paths=[];
  for(const [i,b] of hits.entries()){
   let weight=0,path=null;
   for(let j=i-1;j>=0;j--){
    const a=hits[j],gap=b.at-a.at;
    if(gap>2.35*period)break;
    const steps=round(gap/period),clock=abs(gap-period*steps)/period;
    if(!steps||clock>.275)continue;
    const d=a.pitch-b.pitch;
    const p=paths[j];
    // A glissando may accelerate into its cadence. Demand corroborating
    // upper partials and an already established train for wider leaps.
    const cadence=p.n>=8&&a.tonal&&b.tonal;
    if(d<-.21||d>(cadence?1.6:.51)*steps)continue;
    const joint=p.value-.38*(steps-1)-.5*clock-(cadence?.22:.6)*abs(d-.13);
    if(joint>weight){weight=joint;path=p}
   }
   const value=weight+.31+.22*b.power+.25*b.rise+.22*b.tonal;
   const item={value,hit:b,previous:path,n:1+(path?.n||0)};
   paths.push(item);
   if(item.n<9)continue;
   const notes=[];
   for(let p=item;p&&notes.length<48;p=p.previous)notes.unshift(p.hit);
   const fall=notes[0].pitch-b.pitch;
   if(fall<.86)continue;
   const slope=notes.slice(1).map((n,t)=>notes[t].pitch-n.pitch);
   const advancing=slope.filter(d=>d>.025).length/slope.length;
   const central=quant(slope,.5);
   if(advancing<.58||central<.035||max(...slope)>fall*.58||slope.slice(0,7).some(d=>d>1.03))continue;
   const rate=(b.at-notes[0].at)/(period*(notes.length-1));
   if(rate>1.32)continue;
   // Test phase stability over the entire sequence as well as local gaps.
   const cycle=2*PI/period;
   const coherence=Math.hypot(mean(notes.map(n=>cos(n.at*cycle))),mean(notes.map(n=>sin(n.at*cycle))));
   if(coherence<.73||mean(notes.map(n=>Number(n.tonal)))<.7)continue;
   const confidence=clamp(.35+.24*advancing+.22*min(1,fall/2)+.19*min(1,notes.length/14));
   candidates.push({notes,period,confidence,value:value+.4*fall});
  }
 }
 const found=[];
 for(const candidate of candidates.sort((a,b)=>b.value-a.value)){
  const {notes,period,confidence}=candidate;
  const start=notes[0].at,end=min(song.dur,notes.at(-1).at+period*.72);
  if(found.some(r=>start<r.end&&r.at<end))continue;
  const contour=notes.map(n=>[stamp(n.at),stamp(n.pitch)]);
  const v=clamp(.42+.58*mean(notes.map(n=>n.power)));
  found.push({role:'descent',at:stamp(start),end:stamp(end),pitch:round(notes[0].pitch),
   v:stamp(v),confidence:stamp(confidence),contour,articulations:contour.map(n=>n[0])});
 }
 // Some descents have a lower-register pickup. Require both a measured
 // stepping pair and two independent spectral peaks at the same pitches.
 // Keep the two gestures distinct to avoid drawing a false octave jump.
 const result=[];
 for(const [i,train] of found.sort((a,b)=>a.at-b.at).entries()){
  const group='descent-'+i;
  train.group=group;
  const previous=result.at(-1)?.end??0;
  const notes=(song.notes||[]).filter(([t])=>t>=max(previous,train.at-1.5*per)&&t<train.at-.06);
  if(notes.length>=2){
   const [a,b]=notes.slice(-2),gap=b[0]-a[0],drop=(a[2]-b[2]+12)%12;
   if(gap>.065&&gap<per*.75&&drop>=1&&drop<=6&&train.at-b[0]<=per){
    const f=round(a[0]*rate),g=round(b[0]*rate);
    let best=null;
    for(let p=48+a[2];p<=89;p+=12){
     const first=measure.peak(p,f-1,f+2),answer=measure.peak(p-drop,g,g+3);
     const weight=min(first,answer);
     if(weight>measure.high-15&&(!best||best.weight<weight))best={pitch:p,weight};
    }
    if(best){
     const p=best.pitch;
     let stop=g+1;
     while(stop/rate<min(train.at-.02,b[0]+.5*per)&&measure.peak(p-drop,stop,stop+1)>best.weight-12)stop++;
     const at=stamp(a[0]),end=stamp(min(train.at,stop/rate));
     const contour=[[at,p],[stamp(b[0]),p-drop]];
     result.push({role:'descent',group,at,end,pitch:p,v:stamp(clamp((best.weight-measure.high+22)/22)),
      confidence:stamp(.86*train.confidence),contour,articulations:[at,stamp(b[0])]});
    }
   }
  }
  result.push(train);
 }
 return result;
}

export function voices(song,score={}){
 const per=song.per||score.per||.5;
 // Legacy analyses retain only pitch classes. Use their sustained
 // notes at low confidence, without fabricating an octave or a second part.
 if(!song.voiceFeatures)return (score.direction?.sustains||[]).map(q=>({
  at:q.start,end:q.end,pitch:q.pc,v:.4,confidence:.35,role:'held',articulations:[]
 }));
 const attacks=attackTimes(song,score,per);
 const measure=listen(song.voiceFeatures);
 const held=sustains(measure,attacks,per);
 const rows=attacks.map(a=>notesAt(a,per,measure));
 // Pitched runs in the accompaniment stay distinct from syllables.
 // Give foreground space only to exposed lines. At least two thirds
 // of the attacks must exceed the strongest competing pitch by 3 dB
 // (about double the power, averaging the dB margins over two frames).
 const runs=struck(rows,per),replies=syllabic(rows,held,runs,per);
 const chimes=runs.filter(notes=>notes.filter(n=>n.lead>=3).length*3>=notes.length*2);
 const falls=descents(song.voiceFeatures,measure,song,per);
 const out=[...falls,...held,...events(chimes,'chime',per,song.dur),...events(replies,'syllable',per,song.dur)];
 for(const n of out)n.end=min(n.end,song.dur);
 return out.filter(n=>n.at>=0&&n.end>n.at).sort((a,b)=>a.at-b.at);
}
// A second timebase follows the leading edge of individual sounds.
// Adjacent spectral snapshots are 4 ms apart. Ignore falling energy and
// keep the exact peak time through the subsequent rhythmic analysis.
export function impactBands(mono,rate){
 const N=256,H=round(rate*.004),frames= Math.ceil(mono.length/H);
 const transform=spectrum(N),power=new Float32Array(N/2);
 const hist=Array.from({length:3},()=>new Float32Array(N/2));
 const bands=Array.from({length:3},()=>new Float32Array(frames));
 for(let i=0;i<frames;i++){
  transform(mono,i*H-N/2,power);
  const prev=hist[i%3];
  for(let j=1;j<power.length;j++){
   const freq=j*rate/N;
   const a=Math.sqrt(power[j]),d=max(0,a-prev[j]);
   if(i>3)bands[freq<160?0:freq<1800?1:2][i]+=d*d;
   prev[j]=a;
  }
 }
 return bands;
}
export function impactTimes(mono,rate){
 return locateImpacts(impactBands(mono,rate),rate);
}
export function locateImpacts(bands,rate){
 const H=round(rate*.004),frames=bands[0].length;
 for(const b of bands){
  const sample=[];for(let i=0;i<b.length;i+=5)sample.push(b[i]);
  const reference=max(1e-6,quant(sample,.99));
  for(let i=0;i<b.length;i++)b[i]=Math.sqrt(b[i]/reference);
 }
 const sum=Float32Array.from(bands[0],(v,i)=>Math.hypot(v,bands[1][i],bands[2][i]));
 const candidates=[],window=round(.24*rate/H);
 const prefix=new Float64Array(sum.length+1);
 for(let i=0;i<sum.length;i++)prefix[i+1]=prefix[i]+sum[i];
 for(let i=4;i<sum.length-3;i++){
  const v=sum[i],l=max(0,i-window),r=min(sum.length,i+window);
  const bg=(prefix[r]-prefix[l])/(r-l);
  if(v<.19||v<bg*1.42||v<=sum[i-1]||v<sum[i+1])continue;
  const z=clamp((v-bg)/(bg+.50)),contrast=clamp((v-bg)/(bg+.12));
  candidates.push({i,v,level:clamp(.7*z+.3*contrast)});
 }
 const mask=new Uint8Array(frames),hits=[];
 for(const {i,v,level} of candidates.sort((a,b)=>b.v-a.v)){
  if(mask[i])continue;
  const reach=round(.082*rate/H);
  mask.fill(1,max(0,i-reach),min(frames,i+reach+1));
  hits.push([stamp((i-1.5)*H/rate),stamp(level)]);
 }
 return hits.sort((a,b)=>a[0]-b[0]);
}
export function analyseImpacts(buffer){
 const step=max(1,round(buffer.sampleRate/11025)),rate=buffer.sampleRate/step;
 const n=floor(buffer.length/step),mono=new Float32Array(n);
 const l=buffer.getChannelData(0),r=buffer.numberOfChannels>1?buffer.getChannelData(1):l;
 for(let i=0,j=0;i<n;i++){
  let value=0;
  for(let k=0;k<step;k++,j++)value+=l[j]+r[j];
  mono[i]=value/(2*step);
 }
 return impactTimes(mono,rate);
}

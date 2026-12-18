// Recover one upper line independently of the bass and the main melody.
// A missing frame is always a legal choice. Only measured peaks can win.
const {abs,max,min,log2,round,floor}=Math;
const clip=x=>min(1,max(0,x));
const midi=f=>69+12*log2(f/440);
const frequency=k=>(k>>>8)*.5;
const level=k=>(k&255)*.5-64;
function nearby(row,f){
 let best=-Infinity;
 for(const k of row){
  if(abs(frequency(k)-f)<max(4,f*.018))best=max(best,level(k));
 }
 return best;
}

// A resonant fifth or seventh partial can be the loudest peak in
// a chord. Several matching lower partials locate the source even
// when its fundamental is weak. Never manufacture a lower note.
function upperPartial(row,f,power){
 for(let k=3;k<=7;k++){
  let matches=0;
  for(let j=1;j<k;j++)if(nearby(row,f*j/k)>=power-15)matches++;
  if(matches>=max(2,Math.ceil(.70*(k-1))))return true;
 }
 return false;
}

function candidates(row,reference){
 const tones=[];
 let top=-Infinity;
 for(const k of row)top=max(top,level(k));
 for(const k of row){
  const f=frequency(k),direct=level(k);
  if(f<500||f>2500||direct<top-19||direct<reference-36)continue;
  // A bright reed can carry more energy in its octave than in its
  // fundamental. Require the lower peak itself, never infer it.
  const octave=nearby(row,2*f),third=nearby(row,3*f);
  const paired=octave>=top-18&&third>=top-21;
  const power=max(direct,paired?octave-1:-Infinity);
  if(power<top-13)continue;
  // With an audible lower source, look for an independent upper
  // series. A strong second harmonic is not by itself a new voice.
  const half=nearby(row,f/2),lower=max(half,nearby(row,f/3),nearby(row,f/4));
  if(f>=1000&&(half>=direct-12||half>=direct-19&&nearby(row,1.5*f)>=direct-21))continue;
  if(!paired&&f>=1000&&upperPartial(row,f,direct))continue;
  if(lower>=power-2&&!paired&&max(octave,third)<power-15)continue;
  const independence=clip((power-lower+5)/12);
  const relative=clip((power-top+12)/12);
  const strength=clip((power-reference+28)/24);
  const support=paired?1:clip((max(octave,third)-power+21)/13);
  const score=.49*relative+.24*strength+.15*independence+.12*support;
  tones.push({pitch:midi(f),power,score});
 }
 return tones;
}

// The path pays once for starting a new line and more for switching
// register. Silence and unsupported partials beat an invented bridge.
function follow(frames,rate){
 let old=[{cost:0}];
 const radius=max(.33,24/rate);
 for(const row of frames){
  row.push({score:0});
  for(const n of row){
   n.cost=-Infinity;
   for(const p of old){
    const gap=!n.pitch||!p.pitch;
    const d=gap?0:abs(n.pitch-p.pitch);
    const penalty=!n.pitch?0:!p.pitch?.78:
     d<=radius?.04*d:.64+.066*min(12,d);
    const cost=p.cost-penalty;
    if(cost>n.cost){n.cost=cost;n.prev=p}
   }
   if(n.pitch)n.cost+=n.score-.54;
  }
  old=row;
 }
 let n=old.reduce((a,b)=>a.cost>=b.cost?a:b);
 const path=new Array(frames.length);
 for(let i=frames.length-1;i>=0;i--,n=n.prev)path[i]=n.pitch?n:null;
 return path;
}

export function upperLine(song){
 const {rate,peaks}=song.voiceFeatures??{};
 if(!peaks?.length||!(rate>0))return [];
 const loud=[];
 for(const row of peaks){
  let peak=-Infinity;
  for(const k of row)peak=max(peak,level(k));
  if(Number.isFinite(peak))loud.push(peak);
 }
 if(!loud.length)return [];
 loud.sort((a,b)=>a-b);
 const ref=loud[floor(.93*(loud.length-1))];
 const path=follow(peaks.map(row=>candidates(row,ref)),rate);
 const notes=[],edges=song.impulses??[];
 let cursor=0;
 // A neighbouring pitch must outlast a small wobble around a
 // semitone boundary. Accept brief steps only on a connected glide.
 const minimum=max(3,round(.09*rate));
 for(let i=0;i<path.length;){
  if(!path[i]){i++;continue}
  const first=i,pitch=round(path[i].pitch);
  let confidence=0,power=-Infinity;
  while(i<path.length&&path[i]&&abs(path[i].pitch-pitch)<.70){
   power=max(power,path[i].power);
   confidence+=path[i].score;
   i++;
  }
  const count=i-first;
  const a=path[first-1]?.pitch,b=path[i]?.pitch;
  const direction=path[i-1].pitch-path[first].pitch;
  const inside=abs(pitch-a)<1.7&&abs(b-pitch)<1.7&&(pitch-a)*(b-pitch)>0;
  const tip=abs(direction)>.15&&((!a&&abs(b-pitch)<1.7&&(b-pitch)*direction>0)||
   (!b&&abs(pitch-a)<1.7&&(pitch-a)*direction>0));
  const bend=inside||tip;
  if(count<(bend?2:minimum))continue;
  confidence/=count;
  if(confidence<.59||power<ref-23)continue;
  let at=first/rate;
  const end=min(song.dur??Infinity,i/rate);
  // Use the transient clock only when this same frequency rises
  // at its edge. An unrelated drum cannot pull a glide onto its beat.
  const hz=440*2**((pitch-69)/12);
  const recent=notes.at(-1);
  const gap=recent?at-recent.end:Infinity;
  // A fleeting distant peak during a phrase is not evidence for a
  // register change. Allow a new register after a rest.
  if(gap<.19&&abs(recent.pitch-pitch)>8)continue;
  if(gap<.12&&recent.pitch===pitch){
   let joined=true;
   for(let j=round(recent.end*rate);j<first;j++){
    if(max(nearby(peaks[j],hz),nearby(peaks[j],2*hz))<max(ref-30,power-19)){
     joined=false;break;
    }
   }
   if(joined){
    recent.end=end;
    recent.v=max(recent.v,clip(10**((power-ref)/40)));
    continue;
   }
  }
  // In a decaying chord, several residual peaks can take turns being
  // the strongest without any new notes. Below half the reference
  // amplitude require a fresh rise in the same band, unless sliding.
  if(!bend&&power<ref-6){
   let prior=-Infinity,attack=-Infinity;
   for(let j=max(0,first-round(.15*rate));j<first-1;j++)prior=max(prior,nearby(peaks[j],hz));
   for(let j=first;j<min(first+minimum,i);j++)attack=max(attack,nearby(peaks[j],hz));
   if(attack<prior+6)continue;
  }
  while(cursor<edges.length&&edges[cursor][0]<at-2/rate)cursor++;
  if(!bend){
   let error=Infinity;
   for(let j=cursor;j<edges.length&&edges[j][0]<=first/rate+1/rate;j++){
    const t=edges[j][0],f=round(t*rate);
    const before=nearby(peaks[f-2]??[],hz);
    const after=max(nearby(peaks[f+1]??[],hz),nearby(peaks[f+2]??[],hz));
    if(after>=before+6&&after>=power-15&&abs(first/rate-t)<error){
     at=t;error=abs(first/rate-t);
    }
   }
  }
  if(at>=end||recent&&at<=recent.at)continue;
  if(recent&&recent.end>at)recent.end=at;
  notes.push({at,end,pitch,v:clip(10**((power-ref)/40)),confidence:clip(confidence)});
 }
 // A short bright partial needs a nearby continuation to count as
 // melody. Leave solitary staccato attacks to the transient detector.
 return notes.filter((n,j)=>{
  if(n.end-n.at>=.24||n.confidence>=.88)return true;
  const before=notes[j-1],after=notes[j+1];
  return before&&n.at-before.end<.36&&abs(n.pitch-before.pitch)<=7||
   after&&after.at-n.end<.36&&abs(after.pitch-n.pitch)<=7;
 });
}

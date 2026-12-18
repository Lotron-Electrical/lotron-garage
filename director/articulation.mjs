// Preserve the octave of the sounding line even when its second
// harmonic is louder. A percussion edge alone cannot create a note.
const {round,floor,log2,min,max,abs}=Math;
const clip=x=>max(0,min(1,x));
const mean=a=>a.reduce((s,x)=>s+x,0)/max(1,a.length);
export function strikes(song){
 const {peaks,rate}=song.voiceFeatures;
 const result=[];
 let cursor=0;const tune=song.notes||[];
 for(const [at,v] of song.impulses||[]){
  // An upper partial may bloom later than the pitch itself. Keep
  // the earliest corroborated pitched edge within one spectral frame.
  while(cursor<tune.length&&tune[cursor][0]<at-1/song.voiceFeatures.rate)cursor++;
  const attack=tune[cursor];
  const db=new Float32Array(128).fill(-90),before=new Float32Array(128).fill(-90);
  const first=round(at*rate);
  for(let i=max(first-3,0);i<=first+3&&i<peaks.length;i++){
   if(i===first)continue;
   const frame=i<first?before:db;
   for(const value of peaks[i]){
    const p=round(69+12*log2(floor(value/256)/880));
    frame[p]=max(frame[p],value%256/2-64);
   }
  }
  let high=-90;
  for(let p=48;p<110;p++)high=max(db[p],high);
  const voices=[];
  for(let p=48;p<=88;p++){
   if(db[p]<high-15)continue;
   const harmonics=[p,p+12,p+19,p+24];
   const levels=harmonics.map(k=>clip(1+(db[k]-high)/18));
   const score=mean(levels)+.1*levels[0];
   if(score<.48)continue;
   const rise=mean(harmonics.map(k=>clip((db[k]-before[k])/15)*Number(db[k]>=high-16)));
   const time=attack&&attack[2]===p%12?min(attack[0],at):at;
   voices.push({at:time,impulse:at,pitch:p,v,score,rise,brightness:mean(levels.slice(1))});
  }
  if(voices.length)result.push(voices);
 }
 return result;
}

// Find a local subdivision with actual repetitions on a stable pitch.
// Nothing is interpolated into an empty slot, even in a perfect ostinato.
export function articulations(song,per){
 const out=[],rows=strikes(song);
 let group=[],id=0;
 function close(){
  // Follow one voice through a chord. Choose among real sounding
  // pitches at every onset. Discourage octave jumps to a louder partial.
  const path=[];
  for(const row of group){
   const prev=path.at(-1);
   path.push(row.map(n=>{
    let back,cost=Infinity;
    for(const p of prev||[]){
     const d=abs(p.n.pitch-n.pitch);
     const step=p.cost+min(.8,d*.075)+(d===0?0:.05);
     if(step<cost){back=p;cost=step}
    }
    return {n,back,cost:(prev?cost:0)+1-n.score-.09*n.rise};
   }));
  }
  const line=[];
  let ptr=path.at(-1)?.sort((a,b)=>a.cost-b.cost)[0];
  while(ptr){line.push(ptr.n);ptr=ptr.back}
  line.reverse();
  group=[];
  if(line.length<5||line.at(-1).at-line[0].at<per*1.5)return;
  // Require two separate groups of reiterated notes. A drum under
  // one sustained chord is insufficient evidence of an articulated tune.
  const repeated=new Set();
  for(let j=2;j<line.length;j++){
   const p=line[j].pitch;
   if(p===line[j-1].pitch&&p===line[j-2].pitch)repeated.add(p);
  }
  if(repeated.size<2)return;
  // Drop unmatched pickups or a newly entering voice at the far
  // end of the phrase. Isolated grace notes inside remain intact.
  while(line.length&&!repeated.has(line.at(-1).pitch))line.pop();
  while(line.length&&!repeated.has(line[0].pitch))line.shift();
  if(line.length<5||line.some((n,j)=>j&&abs(n.pitch-line[j-1].pitch)>5))return;
  const gaps=line.slice(1).map((n,i)=>n.at-line[i].at);
  const repeats=line.slice(1).filter((n,i)=>n.pitch===line[i].pitch).length;
  const unit=gaps.slice().sort((a,b)=>a-b)[floor(gaps.length*.3)];
  const rhythmic=gaps.filter(x=>abs(x/unit-round(x/unit))<.26).length;
  if(unit>per*.55||rhythmic<gaps.length*.7||repeats<gaps.length*.5||
     mean(line.map(n=>n.score))<.7||mean(line.map(n=>n.rise))<.18)return;
  const name='articulation-'+id++;
  for(const [j,n] of line.entries()){
   if(j&&n.at-line[j-1].at<unit*.8&&n.rise<.12)continue;
   const duration=min(unit*1.16,gaps[j]||unit);
   out.push({...n,unit,end:n.at+duration,group:name,role:'stabs',confidence:clip(n.score)});
  }
 }
 for(const row of rows){
  const valid=row.filter(n=>n.v>=.22&&n.rise>0&&n.score>.5);
  if(!valid.length)continue;
  const n=valid[0];
  const last=group.at(-1)?.[0];
  if(last){
   const gap=n.at-last.at;
   const same=valid.some(q=>group.at(-1).some(p=>p.pitch===q.pitch));
   const closePitch=valid.some(q=>group.at(-1).some(p=>abs(q.pitch-p.pitch)<=5));
   // A short rest in a repeated note preserves its identity only
   // when both sides carry the same pitch and the gap is silent.
   const {peaks,rate}=song.voiceFeatures;
   let rest=false;
   if(gap>min(.42,per*.7)&&gap<=per&&same){
    const lo=round((last.at+.09)*rate),hi=round((n.at-.07)*rate);
    let quiet=0;
    for(let f=lo;f<hi;f++){
     if(peaks[f]?.length===0)quiet++;
    }
    rest=quiet>=Math.ceil(.06*rate);
   }
   if(!closePitch||gap>min(.42,per*.7)&&!rest)close();
  }
  group.push(valid);
 }
 close();
 return out;
}

// A run of high spectral peaks can be a moving overtone of an existing
// chord. Only suppress it if the measured notes account for almost the
// entire line, through multiple changes of fundamental and partial.
export function sharedHarmonics(trace,attacks,rate){
 if(!trace||trace.length<4||!attacks.length)return false;
 const pitches=new Set(),partials=new Set();
 let related=0;
 for(const [t,p] of trace){
  const note=attacks.findLast(n=>n.at<=t+1/rate);
  if(!note||t>note.end+1/rate)continue;
  const ratio=2**((p-note.pitch)/12),harmonic=round(ratio);
  if(harmonic<2||abs(12*log2(ratio/harmonic))>.45)continue;
  related++;pitches.add(note.pitch);partials.add(harmonic);
 }
 return pitches.size>=2&&partials.size>=2&&related>=trace.length*.85;
}

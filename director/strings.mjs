// High bowed lines and doubled string parts. Decode the same measured partials
// as the voice analysis, without assuming the number of players or a key.
const {round,abs,log2,min,max,sqrt}=Math;
const stamp=v=>round(1000*v)/1000;
const sat=x=>min(1,max(0,x));
// Voice features store the measured half-hertz bin plus its level in half dB.
const frequency=x=>(x>>8)*.5,level=x=>(x&255)*.5-64;
function carriers(peaks){
 const out=[];
 for(let i=0;i<min(12,peaks.length);i++){
  const x=peaks[i],hz=frequency(x),db=level(x);
  if(hz<370||hz>1350)continue;
  const midi=69+12*log2(hz/440),pitch=round(midi);
  if(out.some(v=>v.pitch===pitch))continue;
  // Keep harmonic stacks with energy above the body of the note. A lone
  // upper partial is not evidence for a separate melodic line.
  const near=h=>{
   for(let j=0;j<peaks.length;j++){
    const f=frequency(peaks[j]);
    if(abs(f-hz*h)<hz*h*.018)return j;
   }
   return -1;
  };
  const a=near(2),b=near(3),c=near(4),d=near(5);
  if((a<0&&b<0)||(b<0&&c<0&&d<0))continue;
  let top=Infinity,count=0;
  for(const j of [a,b,c,d])if(j>=0){
   count++;
   if(frequency(peaks[j])>1800&&level(peaks[j])>=db-18)top=min(top,j);
  }
  if(!Number.isFinite(top))continue;
  // Penalise an apparent melody already explained by a lower harmonic stack.
  const lower=(near(.5)>=0&&near(1.5)>=0);
  const v=(1-i/20)*(1-top/28)*(count>=2?1:.5)*(lower ? .44 : 1);
  // Slightly displaced players produce pairs of peaks around upper partials.
  // Require a separation above the FFT resolution and below a semitone.
  let split=0;
  for(const j of [a,b,c,d])if(j>=0){
   const main=frequency(peaks[j]);
   if(peaks.some(p=>abs(frequency(p)-main)>10.5&&abs(frequency(p)/main-1)<.022))split++;
  }
  out.push({pitch,v,db,midi,count,split:split/count});
 }
 return out;
}
function candidates(song){
 const {rate:F,peaks}=song.voiceFeatures,N=peaks.length;
 const tracks=new Map();
 const bass=peaks.map(row=>row.some((p,i)=>i<10&&frequency(p)<200));
 for(let f=0;f<N;f++)for(const hit of carriers(peaks[f])){
  if(!tracks.has(hit.pitch))tracks.set(hit.pitch,Array(N));
  tracks.get(hit.pitch)[f]=hit;
 }
 const list=[];
 // Bridge brief masking by percussion while following a single pitch.
 const gap=max(1,round(.115*F));
 for(const [pitch,hits] of tracks){
  for(let f=0;f<N;f++){
   if(!hits[f])continue;
   let end=f,weight=0,db=0,n=0,rich=0,split=0,offset=0,sq=0,power=0,bed=0;
   for(let j=f;j<N&&j<=end+gap;j++){
    const h=hits[j];
    if(!h)continue;
    end=j;
    split+=h.split;
    offset+=h.midi-pitch;
    sq+=(h.midi-pitch)**2;
    power+=h.db*h.db;
    bed+=bass[j]?1:0;
    weight+=h.v;
    n++;db+=h.db;
    if(h.count>=2)rich++;
   }
   const len=end+1-f,dur=len/F,density=weight/len,avg=db/n;
   if(dur>.13&&density>.19&&rich>=3&&avg>-12){
    list.push({
     at:stamp(f/F),end:stamp((end+1)/F),pitch,dur,density,
     rich:rich/len,split:split/n,bed:bed/n,
     dbSd:sqrt(max(0,power/n-avg*avg)),bend:sqrt(max(0,sq/n-(offset/n)**2)),
     decay:hits[f].db-hits[end].db
    });
   }
   f=end;
  }
 }
 return list.sort((a,b)=>a.at-b.at);
}

// Trace a single voice. Dense parallel harmonies can support it but must
// not create a cascade of simultaneous or rapidly alternating attacks.
export function stringLines(song){
 if(!song?.voiceFeatures?.peaks?.length||!song.voiceFeatures.rate)return [];
 const beat=max(.32,min(.8,song.per||.5));
 const length=song.dur||song.voiceFeatures.peaks.length/song.voiceFeatures.rate;
 // An ensemble sustain carries slight pitch motion, broad upper partials
 // and a backing line that survives its attack. The backing can disappear
 // for the final release when the same stack decays on its own.
 const runs=candidates(song).filter(n=>n.at<length);
 const seeds=[];
 for(const n of runs){
  n.end=min(length,n.end);
  n.tail=n.end>=length-1.5*beat&&n.dur>1.4*beat&&n.dbSd>8&&n.decay>12&&n.density>.37&&n.split>.26;
  n.core=n.tail||(n.dur>=max(.46,.94*beat)&&n.split>.19&&n.bend>.085&&
    n.rich>.5&&n.density>.275&&n.dbSd>3.5&&n.dbSd<11&&n.bed>.45);
  if(n.core)seeds.push(n);
 }
 if(!seeds.length)return [];
 // A shorter attack joins the phrase only near an established sustain.
 const possible=runs.filter(n=>n.core||(n.rich>.44&&n.density>.245&&n.bed>.34&&n.dur>.155&&n.split>.11));
 const lines=[];
 let recent=0;
 const chosen=[];
 for(const n of possible){
  while(seeds[recent]&&seeds[recent].end<n.at-4*beat)recent++;
  let supported=n.core;
  for(let j=recent;j<seeds.length&&!supported&&seeds[j].at<n.end+4*beat;j++){
   const seed=seeds[j];
   supported=abs(n.pitch-seed.pitch)<=8&&n.at<seed.end+4*beat;
  }
  if(!supported)continue;
  const value=(n.core?3:1)*sqrt(n.dur)*n.density*(.6+n.split)*(.55+n.rich);
  const prev=chosen[chosen.length-1];
  if(prev&&prev.end>n.at+.07){
   if(value<=prev.value||prev.core&&!n.tail)continue;
   if(n.at-prev.at>=.19)prev.end=n.at;
   else chosen.pop();
  }
  chosen.push({...n,value});
 }
 for(const n of chosen){
  let line=lines[lines.length-1];
  if(!line||n.at-line.end>1.8*beat){
   line={start:n.at,end:n.end,notes:[],core:0,tail:false,doubled:0};lines.push(line);
  }
  const prev=line.notes[line.notes.length-1];
  if(prev&&prev.end>n.at)prev.end=n.at;
  const v=stamp(.32+.68*sat(.69*n.density+.31*n.rich+.17*n.split));
  if(prev&&prev.pitch===n.pitch&&n.at-prev.end<.18){
   prev.end=n.end;prev.v=max(prev.v,v);
  }else line.notes.push({at:n.at,pitch:n.pitch,v,end:n.end});
  line.doubled+=n.split>=.25?1:0;
  line.end=n.end;
  line.core+=n.core?1:0;
  line.tail=line.tail||n.tail;
 }
 return lines.filter(l=>{
  if(l.tail)return true;
  if(!l.core||l.end-l.start<3.2*beat||l.notes.length<3)return false;
  if(l.core<2&&l.doubled<2&&l.notes.length<4)return false;
  return new Set(l.notes.map(q=>q.pitch)).size>=2;
 }).map(({start,end,notes})=>({start,end,notes}));
}

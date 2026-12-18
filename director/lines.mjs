// Shorter pitches live independently of a rotating bed. Work from observed
// partials, even at a phrase return. A neighbour can vote for a pitch that
// is actually there, but can neither supply one nor extend its duration.
const {floor,ceil,round,min,max,abs,sqrt,log2}=Math;
const clip=u=>min(1,max(0,u));
const quant=(v,q)=>v.sort((a,b)=>a-b)[floor(q*(v.length-1))]??0;
const level=(f,p)=>f?.top>0&&f.direct[p]>0?f.sal[p]/f.top:0;
function ridge(frames,first,end,lo,hi,peers){
 const width=hi-lo+1,back=new Uint8Array((end-first)*width);
 let cost=new Float64Array(width),buf=cost.slice();
 for(let i=first;i<end;i++){
  const x=frames[i];
  for(let a=0;a<width;a++){
   let best=-Infinity,from=0;
   for(let j=0;j<width;j++){
    const path=cost[j]-min(3,.45*abs(a-j));
    if(path>best){best=path;from=j}
   }
   const p=lo+a,local=level(x,p);
   let same=0;
   if(local>.1)for(const offset of peers){
    const k=i+offset;
    same+=max(level(frames[k-1],p),level(frames[k],p),level(frames[k+1],p));
   }
   buf[a]=best+local*(1+same/max(1,peers.length));
   back[(i-first)*width+a]=from;
  }
  [cost,buf]=[buf,cost];
 }
 let addr=cost.indexOf(max(...cost));
 const out=[];
 for(let i=end-1;i>=first;i--){
  const p=lo+addr;
  out[i-first]=p;addr=back[(i-first)*width+addr];
 }
 return out;
}
function phrases(r,frames,path,first,f,per,low,edges,ref){
 const notes=[],bridge=max(1,round(f*min(.065,per/8)));
 const minimum=max(3,round(f*min(low?.16:.075,per*(low?.34:.15))));
 let active;
 function finish(){
  if(!active||active.count<minimum||active.count<.63*(active.stop-active.begin+1))return;
  let {begin,stop,pitch,count,weight,top}=active;
  const a=max(r.start,begin/f),b=min(r.end,(stop+1)/f);
  if(b<=a)return;
  // A pitch transition on its own is a slide, not a strike. Check for
  // an attack in the mix AND rising energy in this particular partial.
  const attacks=[];
  for(const [at] of edges){
   if(at<a-1/f||at>=b)continue;
   const k=round(at*f),v=j=>frames[j]?.sal[pitch]||0;
   if(max(v(k+1),v(k+2))<max(.28*top,1.45*max(v(k-2),v(k-3))))continue;
   if(!attacks.length||at-attacks.at(-1)>per*.25)attacks.push(max(r.start,at));
  }
  const start=attacks.length&&abs(attacks[0]-a)<1.5/f?attacks[0]:a;
  if(start>=b)return;
  // Preserve an audible dip before a restrike without making vibrato
  // flicker. Require a deep trough in the SAME partial before that edge.
  const dips=[];
  for(const at of attacks){
   const k=round(at*f);
   let i=k-1;
   while(i>begin&&frames[i].direct[pitch]<.33*frames[k+1]?.direct[pitch])i--;
   if(k-i>=4&&i>begin)dips.push([i/f,at]);
  }
  notes.push({start,end:b,pitch,attacks,dips,confidence:weight/count,
   strength:clip(sqrt(top/ref))*sqrt(weight/count)});
 }
 for(let j=0;j<path.length;j++){
  const i=first+j,p=path[j],row=frames[i],value=level(row,p);
  if(value<.13||row.sal[p]<ref*.034)continue;
  if(!active||active.pitch!==p||i-active.stop>bridge+1){
   finish();active={pitch:p,begin:i,count:0,top:0,weight:0};
  }
  active.stop=i;active.count++;active.weight+=value;active.top=max(active.top,row.sal[p]);
 }
 finish();
 for(let j=1;j<notes.length;j++)notes[j-1].end=min(notes[j-1].end,notes[j].start);
 return notes;
}
// Track smooth sub-register slides in continuous Hz, independently
// of the semitone bins. No extrapolation below the analyser's bandwidth.
export function slides(peaks,a,b,f,per){
 const result=[];
 let run=[];
 function finish(){
  const n=run.length;
  if(n<max(6,round(f*min(.32,.6*per))))return;
  const from=run[0].pitch,to=run[n-1].pitch;
  let length=0;
  for(let i=1;i<n;i++)length+=abs(run[i].pitch-run[i-1].pitch);
  if(abs(to-from)<5||abs(to-from)<.78*length)return;
  const mid=run[n>>1].pitch;
  if(min(abs(from-mid),abs(to-mid))<.9)return;
  result.push({start:run[0].at,end:run.at(-1).at,from,to,points:run});
 }
 for(let i=a;i<b;i++){
  const row=peaks[i];
  const best=max(...row.map(v=>v&255));
  const v=row.filter(v=>v>>8>=160&&v>>8<460&&(v&255)>=best-20)
   .sort((x,y)=>(y&255)-(x&255))[0];
  if(!v)continue;
  const pitch=69+12*log2((v>>8)/880),at=i/f;
  if(run.length&&(at-run.at(-1).at>2.1/f||abs(pitch-run.at(-1).pitch)>2.2)){
   finish();run=[];
  }
  run.push({at,pitch});
 }
 finish();
 return result;
}
// An octave already sounding under another melody is not a fresh note
// when it becomes the strongest partial. Require measured overlap over
// most of its span AND lower-series evidence through any short hole.
export function assignOctaves(r,frames,f,per){
 r.overtones=[];
 r.melody=r.melody.filter(n=>{
  const p=n.pitch-12;
  const paired=r.foundation.filter(v=>v.pitch===p&&v.start<n.end&&v.end>n.start);
  const seconds=paired.reduce((s,v)=>s+min(v.end,n.end)-max(v.start,n.start),0);
  if(seconds<(n.end-n.start)*.6)return true;
  const first=round(n.start*f),last=min(frames.length,round(n.end*f));
  const root=paired[0],tail=paired.at(-1);
  if(root.start-n.start>per*.45||n.end-tail.end>per*.45)return true;
  const support=j=>level(frames[j],n.pitch);
  // An independent new attack against an established bass can still sing.
  const earlier=max(support(first-1),support(first-2),support(first-3));
  const present=earlier>.08||root.start<=n.start+1/f&&n.start<=root.start+1/f;
  if(!present)return true;
  let counted=0,miss=0;
  for(let j=first;j<last;j++){
   if(support(j)<.1)continue;
   counted++;
   if(level(frames[j],p)<.09&&level(frames[j],p+19)<.09)miss++;
  }
  if(!counted||miss>.25*counted)return true;
  r.overtones.push({...n,root:p});
  return false;
 });
}
export function traceVoices(h,frames,s,song){
 const {f,regions}=h,{per}=s;
 if(!regions.length)return;
 const ref=max(.001,quant(frames.map(x=>x.top),.87));
 for(const r of regions){
  const family=regions.filter(v=>v.high===r.high&&(v.reprise??v.start)===(r.reprise??r.start));
  const peers=family.filter(v=>v!==r&&r.high).map(v=>round((v.start-r.start)*f));
  const a=max(0,round(r.start*f)),b=min(frames.length,ceil(r.end*f));
  const edges=song.impulses.filter(([t])=>t>=r.start&&t<r.end);
  // Separate the low foundation from the melody. In a returning upper
  // phrase, use its measured response register to reject bass harmonics.
  const register=r.calls.flatMap(c=>c.contour.map(v=>v.pitch));
  const upper=r.high?max(52,quant(register,.1)-1):52;
  const line=(lo,hi,low)=>phrases(r,frames,ridge(frames,a,b,lo,hi,peers),a,f,per,low,edges,ref);
  r.melody=line(min(upper,80),82,false);
  r.foundation=line(40,51,true);
  assignOctaves(r,frames,f,per);
  r.slides=slides(song.voiceFeatures.peaks,a,b,f,per);
  r.group=family.length;
  const strongest=max(...family.map(v=>v.heldPart*v.energy));
  const weight=r.energy*r.heldPart;
  r.lift=strongest>0?clip(weight/strongest):0;
  r.release=r.high&&family.some(q=>q.start<r.start&&q.played)&&!r.played;
  r.full=r.high&&family.length>1&&r.played&&weight>=quant(family.map(v=>v.energy*v.heldPart),.5);
  r.doubling=r.full&&family.some(q=>q.start<r.start&&q.played);
  // Support for a chord is measured separately from lead pitch.
  // It can outlast the lead or continue through a breath.
  const tones=[];
  for(let p=40;p<=88;p++){
   let start=-1,last=-1,count=0;
   function close(){
    if(start>=0&&count>=max(4,f*min(.23,.45*per))&&count>=.68*(last-start+1))
     tones.push({start:max(r.start,start/f),end:min(r.end,(last+1)/f),pitch:p});
    start=-1;count=0;
   }
   for(let i=a;i<b;i++){
    if(level(frames[i],p)<.18||frames[i].sal[p]<.054*ref)continue;
    if(i-last>1+round(.065*f))close();
    if(start<0)start=i;
    last=i;count++;
   }
   close();
  }
  r.tones=tones.sort((a,b)=>a.start-b.start);
 }
}

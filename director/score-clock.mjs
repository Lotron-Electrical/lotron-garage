import {spectrum} from './voices.mjs?v=44';

// Recover the time within one score made in this tab. No song names,
// service API, prepared show collection or persistent storage. Compare
// both the chord and the mix across a sequence, independent of gain.
const {max,min,round,log2,sqrt,abs}=Math;
const bands=[20,90,250,800,2500,6000,11000],D=18;
function unit(row,from,to){
 let total=0;
 for(let i=from;i<to;i++)total+=row[i]**2;
 const r=1/sqrt(max(1e-16,total));
 for(let i=from;i<to;i++)row[i]*=r;
}
function normalise(row,o=0){
 for(let i=o;i<o+6;i++)row[i]=sqrt(sqrt(row[i]));
 unit(row,o,o+6);unit(row,o+6,o+D);
}
// Same window, centre and semitone bins as the file analyser.
function windows(rate){
 const pcm=new Float32Array(4096),fft=spectrum(1024);
 const slow=new Float32Array(1024),power=new Float32Array(512);
 const edges=bands.map(hz=>min(512,max(1,round(hz*1024/rate))));
 const pc=Int8Array.from(power,(_,i)=>{
  const hz=i*rate/4096;
  return hz>=220&&hz<=1500?(round(12*log2(hz/440))+21)%12:-1;
 });
 let blocks=0;
 return samples=>{
  pcm.copyWithin(0,samples.length);
  pcm.set(samples,pcm.length-samples.length);
  if(++blocks<16||blocks%2)return;
  fft(pcm,1536,power);
  const v=new Float32Array(D);
  for(let b=0;b<6;b++)for(let i=edges[b];i<edges[b+1];i++)v[b]+=power[i];
  for(let j=0,i=0;i<1024;i++,j+=4)slow[i]=(pcm[j]+pcm[j+1]+pcm[j+2]+pcm[j+3])*.25;
  fft(slow,0,power);
  for(let i=1;i<512;i++)if(pc[i]>=0)v[pc[i]+6]+=sqrt(power[i]);
  normalise(v);return v;
 };
}
export function scoreClock(song,rate){
 const {F,dur,spectrum:{E,chroma}}=song;
 if(abs(rate/512-F)>.001||!chroma||!E?.length)return null;
 const length=E[0].length,ref=new Float32Array(length*D);
 for(let i=0,o=0;i<length;i++,o+=D){
  for(let b=0;b<6;b++)ref[o+b]=E[b][i];
  for(let j=0;j<12;j++)ref[o+6+j]=chroma[12*i+j];
  normalise(ref,o);
 }
 let read=windows(rate),rows=[],last=-Infinity,sound=-Infinity,offset=null,probe=null;
 let ticks=0,errors=0,interrupted=false;
 function reset(){
  read=windows(rate);rows=[];probe=offset=null;ticks=errors=0;interrupted=false;
 }
 // Mean squared distance of two paired unit vectors. Reject poor
 // candidates early, keeping a second independent time for ambiguity.
 function distance(k,n,stride=1,bound=Infinity,ceiling=Infinity){
  if(k<n-1||k>=length)return Infinity;
  let sum=0;
  const size=Math.ceil(n/stride);
  for(let i=0;i<n;i+=stride){
   const v=rows[rows.length-1-i],o=(k-i)*D;
   let cost=0;
   for(let j=0;j<D;j++)cost+=(ref[o+j]-v[j])**2;
   sum+=min(ceiling,cost);
   if(sum>size*bound)return Infinity;
  }
  return sum/size;
 }
 function refine(k,n){
  const a=distance(k-1,n),b=distance(k,n),c=distance(k+1,n);
  return a>b&&c>b&&Number.isFinite(a+c)?k+.5*(a-c)/(a+c-2*b):k;
 }
 function search(n){
  const stride=max(1,Math.floor(n/12));
  const near=[];
  let best=.18,winner=-1;
  // Search the existing score only. On a repeated bar there may be
  // several good times. Wait for a unique continuation in that case.
  for(let i=n-1;i<length;i++){
   const rough=distance(i,n,stride,min(.28,best*4+.025));
   if(!Number.isFinite(rough))continue;
   const value=distance(i,n,1,min(.18,best*2+.01));
   if(!Number.isFinite(value))continue;
   near.push([i,value]);
   if(value<best){best=value;winner=i}
  }
  if(winner<0)return;
  const rival=near.some(([i,v])=>abs(i-winner)>6&&v<=best*1.45+.006);
  if(rival||best>.115)return;
  // A stationary chord or noise floor cannot establish a clock.
  let variation=0;
  for(const row of rows)for(let j=0;j<D;j++)variation+=(row[j]-rows[0][j])**2;
  if(variation<rows.length*max(.07,best*3))return;
  return refine(winner,n);
 }
 function feed({samples,end}){
  if(end-last>2*samples.length/rate)reset();
  last=end;
  let sum=0;
  for(const x of samples)sum+=x*x;
  if(sum/samples.length>1e-9)sound=end;
  if(end-sound>.16){
   if(rows.length||offset!=null)reset();
   return;
  }
  const row=read(samples);
  if(!row)return;
  rows.push(row);if(rows.length>128)rows.shift();
  const centre=end-2048/rate;
  ticks++;
  if(offset!=null){
   if(ticks%2)return;
   const expected=round((centre+offset)*F)-1;
   const n=min(6,rows.length);
   // Successive checks share four frames. A single damaged block
   // must not count as two independent position changes. Bound the
   // influence of each frame only after a unique time is established.
   const tolerance=.135;
   let best=Infinity,k=expected;
   for(let i=expected-2;i<=expected+2;i++){
    const cost=distance(i,n,1,Infinity,2*tolerance);
    if(cost<best){best=cost;k=i}
   }
   if(best>tolerance){if(++errors>=2){reset();interrupted=true}return}
   errors=0;
   const residual=(refine(k,min(32,rows.length))+1)/F-centre-offset;
   if(abs(residual)<.035)offset+=max(-.0015,min(.0015,.18*residual));
   return;
  }
  // If a plausible match just broke, require a longer continuation
  // before rejoining. A short loop can share a song's entire pickup.
  if(rows.length<(interrupted?96:40)||ticks%10)return;
  const match=search(rows.length);
  if(match==null){probe=null;return}
  const candidate=(match+1)/F-centre;
  if(probe!=null&&abs(probe-candidate)<.028)offset=(probe+candidate)/2;
  probe=candidate;
 }
 function position(t){
  // The audio clock can get ahead of queued worklet messages. Bridge
  // that delay only while the last block had sound and the match held.
  // Stop at the capture discontinuity limit. Never extend a known rest.
  const timeout=last===sound&&errors===0?.30:.16;
  if(offset==null||t-sound>timeout||t+offset<0||t+offset>=dur)return null;
  return t+offset;
 }
 return {feed,position,reset};
}

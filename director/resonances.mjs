// Recover brief pitched percussion from a stereo recording. A narrow burst
// can survive in the difference channel when a centred drum masks it.
const {min,max,abs,round,floor,log2,sqrt,PI}=Math;
const midi=hz=>69+12*log2(hz/440);
const median=a=>a.sort((a,b)=>a-b)[a.length>>1]||0;
function spectrogram(buffer){
 const L=buffer.getChannelData(0),R=buffer.getChannelData(1),rate=buffer.sampleRate;
 const dec=max(1,round(rate/11025)),sr=rate/dec,N=256,K=N/2,H=round(sr*.002);
 const flip=new Uint16Array(N),c=new Float64Array(K),s=new Float64Array(K);
 const A=new Float64Array(N),B=new Float64Array(N),window=new Float64Array(K);
 for(let i=0;i<N;i++){
  flip[i]=(flip[i>>1]>>1)|((i&1)*K);
  if(i<K){
   c[i]=Math.cos(2*PI*i/N);s[i]=-Math.sin(2*PI*i/N);
   window[i]=(1-Math.cos(2*PI*i/K))/(K*dec);
  }
 }
 const count=max(0,floor((L.length/dec-K)/H)),mid=new Float32Array(count*K),side=new Float32Array(count*K);
 for(let f=0;f<count;f++){
  let j=f*H*dec;
  for(let i=0;i<K;i++){
   let l=0,r=0;
   for(let a=0;a<dec;a++,j++){l+=L[j];r+=R[j]}
   const rev=flip[i];
   A[rev]=(l-r)*window[i];B[rev]=(l+r)*window[i];
   A[rev+1]=B[rev+1]=0;
  }
  // Pack the difference and sum into a single complex transform.
  for(let stride=1;stride<N;stride*=2){
   const jump=K/stride;
   for(let i=0;i<N;i+=2*stride)for(let a=i,k=0;a<i+stride;a++,k+=jump){
    const b=a+stride,ac=A[b]*c[k]-B[b]*s[k],bc=B[b]*c[k]+A[b]*s[k];
    A[b]=A[a]-ac;B[b]=B[a]-bc;A[a]+=ac;B[a]+=bc;
   }
  }
  for(let k=1;k<K;k++){
   const a=A[k]+A[N-k],b=B[k]-B[N-k],u=A[k]-A[N-k],v=B[k]+B[N-k];
   side[f*K+k]=sqrt(a*a+b*b)*.5;mid[f*K+k]=sqrt(u*u+v*v)*.5;
  }
 }
 return {mid,side,count,K,dt:H/sr,step:sr/N,offset:K/2/sr};
}
function bursts(spec){
 const {side,mid,K,count,dt,step,offset}=spec,out=[];
 const end=round(.026/dt),start=round(.010/dt);
 for(let f=end;f<count-end;f++){
  const o=f*K;
  for(let k=7;k<K-5;k++){
   const i=o+k,a=side[i];
   if(a<.0005||a<side[i-1]||a<=side[i+1]||a<side[i-K]||a<=side[i+K])continue;
   let pre=0,tail=0,centre=0,ambient=0;
   for(let j=start;j<=end;j++){pre+=side[i-j*K];tail+=side[i+j*K]}
   pre/=end-start+1;tail/=end-start+1;
   if(a<max(2*pre,1.5*tail))continue;
   for(let j=-2;j<=2;j++){
    centre=max(centre,mid[i+j*K]);
    ambient+=side[i+j*K-5]+side[i+j*K+5];
   }
   ambient/=10;
   if(centre<a*.15||a<ambient*1.25)continue;
   const hz=step*(k+.5*(side[i-1]-side[i+1])/(side[i-1]+side[i+1]-2*a));
   const w=a*(1-(pre+tail)/(2*a))*min(1,a/(3*ambient+.0001))*min(1,centre/a);
   let j=1;
   while(j<=start&&side[i-j*K]>a*.45)j++;
   out.push({at:(f-j-1)*dt+offset,hz,w,a,centre,f,k});
  }
 }
 return out;
}
export function resonances(buffer,per){
 if(!buffer||buffer.numberOfChannels<2||!(per>0))return [];
 return selectResonances(stereoBursts(buffer),per);
}
export function stereoBursts(buffer){
 const spec=spectrogram(buffer);
 return {events:bursts(spec),K:spec.K,step:spec.step};
}
export function selectResonances({events,...spec},per){
 if(!events.length)return [];
 const selected=new Map(),sorted=events.sort((a,b)=>a.at-b.at);
 // Learn a pair of resonant bands in overlapping groups of beats.
 // Use their strongest separate attacks, so a busy neighbouring chord
 // cannot displace a short, clearly exposed answer by note count.
 const window=per*16;
 for(let i=0;i<events.length;){
  const begin=sorted[i].at,rows=[];
  for(let j=i;j<sorted.length&&sorted[j].at<begin+window;j++)rows.push(sorted[j]);
  const loud=rows.sort((a,b)=>b.w-a.w).slice(0,round(window/per));
  const level=median(loud.map(n=>n.w)),body=median(loud.map(n=>n.centre));
  const clear=rows.filter(n=>n.w>level*.2&&n.centre>body*.4&&n.centre>n.a*.7);
  let top=0,root=0;
  for(let k=7;k<spec.K/2-2;k++){
   const lower=clear.filter(n=>abs(n.k-k)<=1);
   const upper=clear.filter(n=>abs(n.k-2*k)<=2);
   if(min(lower.length,upper.length)<4)continue;
   // A drum and its upper partial recur at the same place in the beat.
   // Each voice in a call and response must play its own subdivisions.
   const spread=list=>{
    let x=0,y=0,z=0;
    for(const n of list){
     const a=2*PI*n.at/per;
     x+=n.w*Math.cos(a);y+=n.w*Math.sin(a);z+=n.w;
    }
    return 1-Math.hypot(x,y)/z;
   };
   if(min(spread(lower),spread(upper))<.09)continue;
   const power=list=>list.reduce((a,n)=>a+n.w*n.w,0);
   const score=sqrt(power(lower)*power(upper));
   if(score>top){top=score;root=k}
  }
  if(root){
   const tones=clear.filter(n=>abs(n.k-root)<=1||abs(n.k-2*root)<=2);
   const absPitch=median(tones.map(n=>n.k<root*1.5?n.hz:n.hz/2));
   const keys=tones.filter(n=>{
    const p=n.k<root*1.5?absPitch:absPitch*2;
    return abs(n.hz-p)<max(spec.step,p*.025);
   }).sort((a,b)=>a.at-b.at);
   // Test returns of the played accents. A missing partner is never
   // synthesised. A recurring rhythmic pattern needs both registers.
   const matches=[];
   for(let lag=1;lag<=window/per/2;lag++){
    const pairs=[];
    for(const n of keys){
     const m=keys.find(m=>abs(m.at-n.at-lag*per)<min(.045,.08*per)&&abs(m.hz-n.hz)<max(spec.step,n.hz*.025));
     if(m)pairs.push([n,m]);
    }
    const low=pairs.filter(([n])=>n.hz<absPitch*1.5).length;
    const high=pairs.length-low;
    if(min(low,high)<2)continue;
    matches.push({lag,pairs,score:sqrt(low*high)});
   }
   const best=matches.sort((a,b)=>b.score-a.score)[0];
   if(best&&best.pairs.length>=keys.length*.28){
    const anchors=best.pairs.flat();
    const first=min(...anchors.map(n=>n.at)),last=max(...anchors.map(n=>n.at));
    // Returns establish the line, including isolated notes and fills
    // sounded between the first and last corroborated attacks.
    for(const n of keys){
     if(n.at<first||n.at>last)continue;
     const pitch=round(midi(absPitch))+(n.hz>absPitch*1.5?12:0);
     if(!selected.has(n)||selected.get(n).quality<best.score)
      selected.set(n,{pitch,quality:best.score,level});
    }
   }
  }
  while(i<events.length&&events[i].at<begin+window*.25)i++;
 }
 const out=[];
 for(const n of [...selected.keys()].sort((a,b)=>selected.get(b).quality*b.w-selected.get(a).quality*a.w)){
  if(out.some(p=>abs(p.at-n.at)<.06))continue;
  out.push({at:n.at,hz:n.hz,pitch:selected.get(n).pitch,v:min(1,sqrt(n.w/selected.get(n).level))});
 }
 return out.sort((a,b)=>a.at-b.at);
}

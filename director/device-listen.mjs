import {spectrum} from './voices.mjs?v=43';

const {min,max,sqrt,log2,round,exp}=Math;
const clip=x=>min(1,max(0,x));
const pitchAt=hz=>round(69+12*log2(hz/440));

// A second, short timescale alongside the normal whole-phrase analysis.
// Frame times come from the capture clock, independent of WebGL frame rate.
// Keep the FFTs small here. The expensive polyphonic pass runs in a worker.
export function listener(rate){
 const fast=spectrum(512),fine=spectrum(2048),pcm=new Float32Array(2048);
 const energy=new Float32Array(256),power=new Float32Array(1024);
 const limits=[110,250,800,2500,6000,11000].map(hz=>Math.ceil(hz*512/rate));
 const history=Array.from({length:5},()=>new Float32Array(6));
 const peaks=new Float32Array(6),floor=new Float32Array(3),top=new Float32Array(3);
 const last=[-Infinity,-Infinity,-Infinity],gap=[.125,.112,.085];
 const dt=256/rate;
 let index=0,reference=0,low=0,drive=0,tone=0,pitch=null,candidate=null;
 let lastNote=-Infinity,confirmed=0,prior=0;
 function read(samples,t){
  pcm.copyWithin(0,256);pcm.set(samples,pcm.length-256);
  let sum=0;
  for(const x of samples)sum+=x*x;
  const rms=sqrt(sum/samples.length);
  reference=max(rms,.0001,reference*exp(-dt/5));
  const audible=rms>max(.00003,reference*.003);
  fast(pcm,pcm.length-512,energy);
  const now=history[index%history.length];
  const before=history[(index+1)%history.length];
  let k=1;
  const rise=[],edge=[];
  for(let j=0;j<6;j++){
   let v=0;
   while(k<min(limits[j],energy.length))v+=energy[k++];
   now[j]=sqrt(v)/128;
   peaks[j]=max(now[j],peaks[j]*exp(-dt/3),reference*.09);
   const delta=max(0,now[j]-before[j]);
   edge.push(delta);rise.push(delta/peaks[j]);
  }
  // Same low edge and coincident body/crack evidence as percussion().
  // A single unpitched click cannot trigger both a bass and a snare wave.
  const [sub,bass,mid,high,crack,air]=rise;
  const accent=[sub+.28*bass,sqrt((bass+.22*mid)*(crack+.42*high)),air+.23*crack];
  // Normalisation alone boosts leakage from a single note into every
  // empty band. Require actual energy in each instrument's register.
  const totalEdge=Math.hypot(...edge),enough=totalEdge>.14*rms;
  const evidence=[edge[0]>.28*totalEdge&&edge[0]>.35*edge[1],
   edge[4]>.06*totalEdge&&edge[1]+.5*edge[2]>.12*totalEdge,
   edge[5]>.11*totalEdge&&t-last[1]>.085];
  const hits=[];
  for(let j=0;j<3;j++){
   const value=accent[j],base=floor[j];
   top[j]=max(.34,value,top[j]*exp(-dt/3));
   floor[j]+=(value-base)*(1-exp(-dt/.24));
   const strength=clip((value-base)/top[j]);
   if(!audible||!enough||!evidence[j]||t-last[j]<gap[j]||value<base*2+.115||strength<.48)continue;
   if(j===2&&hits.length)continue;
   last[j]=t;hits.push([j,strength]);
  }

  // Require a persistent partial, or a second articulation of the same
  // partial. A tempo subdivision is never a reason to manufacture a note.
  let note=null;
  if((++index&1)===0){
   fine(pcm,0,power);
   let best=0,bin=0,total=0;
   for(let i=round(155*2048/rate);i<min(power.length-1,round(3200*2048/rate));i++){
    total+=power[i];
    if(power[i]<power[i-1]||power[i]<=power[i+1])continue;
    const weight=power[i]+.32*(power[2*i]||0)+.16*(power[3*i]||0);
    if(weight>best){best=weight;bin=i}
   }
   const level=sqrt(best)/512;
   const clarity=best/max(1e-12,total);
   const tonal=audible&&level>.045*reference&&clarity>.095&&power[bin]>.15*best;
   const a=power[bin-1],b=power[bin],c=power[bin+1];
   const shift=bin?.5*(a-c)/(a-2*b+c||1):0;
   const p=tonal?pitchAt((bin+shift)*rate/2048):null;
   if(p!==candidate){candidate=p;confirmed=0}
   confirmed++;
   tone+=((tonal?clip(clarity*2):0)-tone)*(1-exp(-2*dt/.19));
   if(confirmed>=2&&p!=null&&t-lastNote>.105&&
      (pitch!==p||level>prior*1.9+.08*reference)){
    note=[p,clip(level/reference)];lastNote=t;pitch=p;
   }
   if(p==null&&confirmed>=3)pitch=null;
   prior=level;
  }
  const bassLevel=(now[0]+.45*now[1])/(peaks[0]+.45*peaks[1]);
  low+=(clip(bassLevel)-low)*(1-exp(-dt/.22));
  drive+=(clip(1+Math.log10(max(1e-6,rms/reference)))-drive)*(1-exp(-dt/.16));
  return {t,audible,low,drive,tone,hits,note,pitch,power,binHz:rate/2048};
 }
 return {read};
}

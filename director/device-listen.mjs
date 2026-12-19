import {spectrum} from './voices.mjs?v=44';
import {colourOfAttack} from './strokes.mjs?v=46';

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
 // Keep the rise window close to 20 ms at both capture and resampled rates.
 const dt=256/rate;
 const history=Array.from({length:1+max(1,round(.021/dt))},()=>new Float32Array(6));
 const amplitudes=new Float32Array(energy.length);
 const attacks=new Float64Array(energy.length).fill(-Infinity);
 const peaks=new Float32Array(6),floor=new Float32Array(3),top=new Float32Array(3);
 let lastStroke=-Infinity;
 let index=0,reference=0,low=0,drive=0,tone=0,pitch=null,candidate=null;
 let lastNote=-Infinity,confirmed=0,prior=0,pad=0,stable=false,sustain=null;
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
  const previous=history[(index+history.length-1)%history.length];
  let k=1,fresh=0;
  const rise=[],edge=[];
  for(let j=0;j<6;j++){
   let v=0;
   while(k<min(limits[j],energy.length)){
    // The short transform dates the attack. Only a subsequently confirmed
    // pitch can claim it, and only a rise at that frequency counts.
    const magnitude=sqrt(energy[k])/128;
    if(audible&&magnitude>rms*.16&&magnitude>amplitudes[k]*2&&t-attacks[k]>2*dt)attacks[k]=t;
    amplitudes[k]=magnitude;
    v+=energy[k++];
   }
   now[j]=sqrt(v)/128;
   fresh+=max(0,now[j]-previous[j])**2;
   peaks[j]=max(now[j],peaks[j]*exp(-dt/3),reference*.09);
   const delta=max(0,now[j]-before[j]);
   edge.push(delta);rise.push(delta/peaks[j]);
  }
  // Detect viable lanes, then give the strongest timbre a single stroke.
  // A drum's initial snap and its slower low body share that same onset.
  const [sub,bass,mid,high,crack,air]=rise;
  // How hard something started in this hop, all registers together. The
  // beat tracker reads it, so a quiet hat still carries the tempo.
  const flux=audible?sub+.6*bass+.35*mid+.5*high+.6*crack+.35*air:0;
  const accent=[sub+.28*bass,sqrt((bass+.22*mid)*(crack+.42*high)),air+.23*crack];
  const gains=colourOfAttack(rise);
  // Normalisation alone boosts leakage from a single note into every
  // empty band. Require actual energy in each instrument's register.
  const totalEdge=Math.hypot(...edge),enough=totalEdge>.14*rms;
  // The short live FFT spreads a tonal attack across neighbouring
  // bins. At the mid-band crossover those bins straddle both bands.
  const narrow=edge[2]**2+edge[3]**2>.96*totalEdge**2;
  const evidence=[edge[0]>.28*totalEdge&&edge[0]>.35*edge[1],
   !narrow&&edge[4]>max(.06*totalEdge,.25*edge[0])&&edge[1]+.5*edge[2]>.12*totalEdge,
   !narrow&&edge[5]>.11*totalEdge];
  let owner=-1,level=0;
  for(let j=0;j<3;j++){
   const value=accent[j],base=floor[j];
   top[j]=max(.34,value,top[j]*exp(-dt/3));
   floor[j]+=(value-base)*(1-exp(-dt/.24));
   const strength=clip((value-base)/top[j]);
   if(!audible||!enough||!evidence[j]||value<base*2+.115||strength<.48)continue;
   if(owner<0||gains[j]>gains[owner]){owner=j;level=strength}
  }
  const hits=[];
  // Never defer a hit or let a losing lane fire on the next FFT hop.
  // A close roll needs a fresh short rise, not just lingering band energy.
  const age=t-lastStroke;
  if(owner>=0&&age>=max(.024,2*dt)&&(age>=.082||sqrt(fresh)>.35*rms)){
   hits.push([owner,level]);lastStroke=t;
  }

  // Require a persistent partial, or a second articulation of the same
  // partial. A tempo subdivision is never a reason to manufacture a note.
  let note=null,attack=null,brightness=0;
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
    const k=(bin+shift)/4;
    const at=max(attacks[Math.floor(k)],attacks[Math.ceil(k)]);
    if(at>lastNote&&t-at<=pcm.length/rate)attack=at;
    const harmonic=j=>max(power[j-1]||0,power[j]||0,power[j+1]||0);
    brightness=clip(sqrt((harmonic(2*bin)+harmonic(3*bin))/best));
    note=[p,clip(level/reference)];lastNote=t;pitch=p;
    sustain=attack==null?null:{at:attack,pitch:p,v:note[1]};
   }
   if(p==null&&confirmed>=3)pitch=null;
   stable=p!=null&&p===pitch&&confirmed>=4;
   prior=level;
  }
  if(!audible||sustain&&pitch!==sustain.pitch)sustain=null;
  // Slow mid-band energy belongs to the backing. A clear change of
  // lead pitch on its own must not raise or lower that light.
  const midLevel=clip((now[2]+now[3])/(peaks[2]+peaks[3]));
  pad+=(midLevel-pad)*(1-exp(-dt/(midLevel>pad?.6:1.2)));
  const bassLevel=(now[0]+.45*now[1])/(peaks[0]+.45*peaks[1]);
  low+=(clip(bassLevel)-low)*(1-exp(-dt/.22));
  drive+=(clip(1+Math.log10(max(1e-6,rms/reference)))-drive)*(1-exp(-dt/.16));
  return {t,audible,flux,edge,low,drive,tone,pad,hits,note,pitch,stable:audible&&stable,
   sustain:stable?sustain:null,attack,brightness,power,binHz:rate/2048};
 }
 return {read};
}

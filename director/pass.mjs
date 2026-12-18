// Accumulate musical evidence, never a replayable copy of the input.
// The overlapping blocks share the file analyser's FFT, voice, attack
// and stereo clocks. Re-estimate global thresholds once the pass ends.
import {recordingFeatures} from '../mus/show.js?v=44';
import {partials,impactBands,locateImpacts} from './voices.mjs?v=44';
import {stereoBursts,selectResonances} from './resonances.mjs?v=44';
import {prepare} from './automatic.mjs?v=44';

const overlap=512*11; // common multiple of 512, 88 and 44 sample hops
export const blockSize=overlap*16;
const join=(a,b)=>{
 const c=new Float32Array(a.length+b.length);
 c.set(a);c.set(b,a.length);return c;
};

export function passAnalysis(rate){
 if(rate!==22050)throw Error('Unexpected analysis sample rate');
 const frames=recordingFeatures(rate);
 const peaks=[],bands=[[],[],[]],bursts=[];
 let at=0,left=0,mid=new Float32Array(0),side=new Float32Array(0);
 async function consume(length){
  const edge=Math.min(mid.length,left+length+overlap);
  const x=mid.subarray(0,edge);
  frames.append(x.subarray(left,left+length));
  const buffer={sampleRate:rate,length:edge,numberOfChannels:1,getChannelData:()=>x};
  const part=await partials(buffer);
  const take=(row,hop)=>row.slice(left/hop,Math.ceil((left+length)/hop));
  peaks.push(...take(part.voiceFeatures.peaks,512));
  const power=impactBands(part.mono,part.rate);
  for(let j=0;j<3;j++)bands[j].push(...take(power[j],88));
  if(side.subarray(0,edge).some(v=>v!==0)){
   const l=x.map((v,i)=>v+side[i]),r=x.map((v,i)=>v-side[i]);
   const view=stereoBursts({...buffer,numberOfChannels:2,getChannelData:j=>j?r:l});
   for(const b of view.events){
    const i=b.f*44;
    if(i>=left&&i<left+length)bursts.push({...b,at:b.at+(at-left)/rate});
   }
  }
  at+=length;
  const drop=Math.max(0,left+length-overlap);
  mid=mid.slice(drop);side=side.slice(drop);left+=length-drop;
 }
 async function append(samples,difference){
  mid=join(mid,samples);
  side=join(side,difference??new Float32Array(samples.length));
  while(mid.length>=left+blockSize+overlap)await consume(blockSize);
 }
 async function finish(edges=[]){
  if(mid.length>left)await consume(mid.length-left);
  const song=frames.finish();
  song.voiceFeatures={rate:rate/512,peaks};
  song.impulses=locateImpacts(bands.map(b=>Float32Array.from(b)),rate/2);
  song.resonances=selectResonances({events:bursts,K:128,step:rate/512},song.per);
  // Retain fine timing evidence measured while the original waveform
  // was present, only at the same pitch and independently detected edge.
  song.toneEdges=[];
  for(const [anchor] of song.impulses){
   for(const edge of edges){
    if(Math.abs(edge.anchor-anchor)>.008)continue;
    if(song.toneEdges.some(e=>e.anchor===anchor&&e.pitch===edge.pitch))continue;
    song.toneEdges.push({...edge,anchor});
   }
  }
  mid=side=null;
  return song;
 }
 return {append,finish};
}

if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope){
 let pass,chain=Promise.resolve();
 async function process({samples,side,rate,close,edges,discard}){
  if(discard){pass=null;return}
  pass??=passAnalysis(rate);
  if(samples?.length)await pass.append(samples,side);
  if(!close)return;
  const song=await pass.finish(edges);
  pass=null;
  self.postMessage({song,prepared:prepare(song)});
 }
 self.onmessage=({data})=>{
  chain=chain.then(()=>process(data)).catch(e=>{
   pass=null;self.postMessage({error:String(e)});
  });
 };
}

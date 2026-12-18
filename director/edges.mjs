import {counterpoint} from './interlock.mjs?v=45';
// A matched ringing mode identifies *what* to follow. Locate the attack
// from energy in that mode in the centre of the recording. A different
// instrument or a drum at the same beat cannot move the marker.
const {PI,round,max,min,cos,sin,hypot}=Math;
function attack(buffer,n){
 const rate=buffer.sampleRate;
 const left=buffer.getChannelData(0),right=buffer.numberOfChannels>1?buffer.getChannelData(1):left;
 const f0=440*2**((n.pitch-69)/12);
 const modes=n.partial||[f0,2*f0,3*f0,4*f0];
 const N=round(rate*.014),hop=round(rate*.001);
 const centre=round(n.at*rate),t0=centre-60*hop;
 const bins=116,y=new Float64Array(bins);
 const win=new Float64Array(N);
 for(let k=0;k<N;k++)win[k]=(1-cos(2*PI*k/N))/N;
 for(const hz of modes){
  if(hz>rate*.45)continue;
  const re=new Float64Array(N),im=new Float64Array(N);
  for(let j=0;j<N;j++){
   const angle=2*PI*hz*j/rate;
   re[j]=cos(angle)*win[j];im[j]=sin(angle)*win[j];
  }
  const power=new Float64Array(bins);
  for(let i=0;i<bins;i++){
   const offset=t0+i*hop-(N>>1);
   let a=0,b=0;
   for(let j=0;j<N;j++){
    const value=((left[offset+j]||0)+(right[offset+j]||0))*.5;
    a+=re[j]*value;b+=im[j]*value;
   }
   power[i]=hypot(a,b);
  }
  const floor=power.slice(0,30).sort()[18];
  for(let i=0;i<bins;i++)y[i]+=max(0,power[i]-floor)**2;
 }
 const amp=y.map(Math.sqrt);
 let best=0,edge=60;
 for(let i=38;i<87;i++){
  const gain=amp[i+5]-amp[i-5];
  const score=gain*(1-((i-60)/40)**2);
  if(score>best){best=score;edge=i}
 }
 const base=amp.slice(edge-15,edge-4).sort()[5];
 const peak=max(...amp.slice(edge,edge+12));
 if(best<.12*peak||peak<=base*1.55||!peak)return n.at;
 // Local maximum positive slope follows the audible front edge. Do
 // not backdate a strike to the start of the analysis window.
 return (t0+edge*hop)/rate;
}
export function toneEdges(buffer,song){
 const edges=[];
 // Keep the original impulse as the lookup key until both channels
 // have been measured. Playback combines their edges exactly once.
 for(const line of counterpoint(song,[],true)){
  for(const n of line.notes)if(n.source!=='resonance'){
   edges.push({anchor:n.at,pitch:n.pitch,at:attack(buffer,n)});
  }
 }
 return edges;
}

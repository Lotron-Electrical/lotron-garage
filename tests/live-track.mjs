// Known-beat tracks for the live listener, mixed from the loop mixer's real samples.
// Every hit is placed here, so the truth (beats, strikes, sections) is exact.
import {readFileSync} from 'node:fs';

export const RATE=22050;
function wav(name){
 const b=readFileSync(new URL('../loops/'+name+'.wav',import.meta.url));
 let p=12,ch=1,hz=44100,bits=16,data=null;
 while(p<b.length-8){
  const id=b.toString('ascii',p,p+4),n=b.readUInt32LE(p+4);
  if(id==='fmt '){ch=b.readUInt16LE(p+10);hz=b.readUInt32LE(p+12);bits=b.readUInt16LE(p+22)}
  if(id==='data'){data=b.subarray(p+8,p+8+n);break}
  p+=8+n+(n&1);
 }
 const w=bits/8,n=Math.floor(data.length/w/ch),x=new Float32Array(n);
 for(let i=0;i<n;i++){let s=0;for(let c=0;c<ch;c++)s+=data.readIntLE((i*ch+c)*w,w)/2**(bits-1);x[i]=s/ch}
 const out=new Float32Array(Math.floor(n*RATE/hz));
 const k=hz/RATE;
 for(let i=0;i<out.length;i++){let s=0,m=0;for(let j=Math.floor(i*k);j<Math.min(n,(i+1)*k);j++){s+=x[j];m++}out[i]=m?s/m:0}
 return out;
}
const KIT=Object.fromEntries(['kick','snare','hat','ohat','bass','crash'].map(n=>[n,wav(n)]));
const seeded=s=>()=>((s=Math.imul(s^s>>>15,s|1),s^=s+Math.imul(s^s>>>7,s|61),(s^s>>>14)>>>0)/2**32);

// drums: sixteenth positions in a bar. name: the section's role.
export const HOUSE={kick:[0,4,8,12],snare:[4,12],hat:[2,6,10,14],bass:[2,6,10,14],tune:[0,3,6,8,11,14]};
export const HIPHOP={kick:[0,7,10],snare:[4,12],hat:[0,2,4,6,8,10,12,14],bass:[0,7,10],tune:[0,4,6,12]};
export const DNB={kick:[0,10],snare:[4,12],hat:[0,2,6,8,14],bass:[0,10],tune:[0,6,8,14]};
export const STORY=[['intro',8],['groove',8],['build',8],['drop',16],['break',8],['build',8],['drop',16]];
const TUNE=[69,72,76,74,72,67];

export function track({bpm=124,pattern=HOUSE,story=STORY,jitter=.004,noise=0,lead=.4,gain=.5}={}){
 const step=15/bpm,bars=story.reduce((n,s)=>n+s[1],0),length=lead+bars*16*step+1;
 const pcm=new Float32Array(Math.ceil(length*RATE)),rnd=seeded(7);
 const truth={bpm,per:60/bpm,first:lead,beats:[],kick:[],snare:[],hat:[],sections:[],length};
 function hit(name,at,v){
  const x=KIT[name],i0=Math.round(at*RATE);
  for(let i=0;i<x.length&&i0+i<pcm.length;i++)pcm[i0+i]+=x[i]*v;
 }
 function pluck(at,midi,v){
  const f=2*Math.PI*440*2**((midi-69)/12),i0=Math.round(at*RATE);
  for(let i=0;i<RATE*.5&&i0+i<pcm.length;i++){const u=i/RATE;
   pcm[i0+i]+=v*Math.min(1,u/.004)*Math.exp(-7*u)*(Math.sin(f*u)+.3*Math.sin(2*f*u))}
 }
 let bar=0;
 for(const [name,n] of story){
  truth.sections.push({name,at:lead+bar*16*step});
  for(let b=0;b<n;b++,bar++)for(let s=0;s<16;s++){
   const t=lead+(bar*16+s)*step,wob=()=>t+(rnd()-.5)*2*jitter;
   if(s%4===0)truth.beats.push(t);
   const full=name==='groove'||name==='drop',play=(k,v)=>{const at=wob();hit(k,at,v);truth[k]?.push(at)};
   if(full&&pattern.kick.includes(s))play('kick',.95);
   if(full&&pattern.snare.includes(s))play('snare',.7);
   if(name!=='break'&&pattern.hat.includes(s))play('hat',name==='intro'?.28:.34);
   if(full&&pattern.bass.includes(s))hit('bass',t,name==='drop'?.42:.3);
   if(pattern.tune.includes(s)&&name!=='groove')pluck(t,TUNE[pattern.tune.indexOf(s)%TUNE.length]+(b%4===3?2:0),name==='drop'?.16:.24);
   // a build: the snare roll doubles every quarter of the section and gets louder
   if(name==='build'){const q=Math.min(3,Math.floor(4*b/n)),every=[8,4,2,1][q];if(s%every===0)play('snare',.2+.45*(b+s/16)/n)}
   if(name==='drop'&&b===0&&s===0)hit('crash',t,.5);
  }
 }
 for(let i=0;i<pcm.length;i++)pcm[i]=Math.tanh(pcm[i]*gain+(noise?(rnd()-.5)*2*noise:0));
 return {pcm,truth};
}

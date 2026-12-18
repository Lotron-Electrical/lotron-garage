import assert from 'node:assert/strict';
import test from 'node:test';
import {scoreClock} from '../director/score-clock.mjs';
import {analyseRecording} from '../director/recording.mjs';
import {passAnalysis,blockSize} from '../director/pass.mjs';
import {capturePass} from '../director/pass-capture.mjs';
import {direct} from '../director/director.mjs';
import {prepare} from '../director/automatic.mjs';
import {inputDirector} from '../director/device.mjs';

const rate=22050;
function signal(i){
 const t=i/rate,j=Math.floor(t*5),u=t*5-j;
 const phase=2*Math.PI*u/5;
 const note=220*2**(((j*7+Math.floor(j/7)**2)%19)/12);
 return .26*Math.sin(note*phase)*Math.exp(-u*1.9)+
  .35*Math.sin((50+7*(j%6))*phase)*Math.exp(-u*3)+.09*Math.sin((j%4+2)*note*phase);
}
const pcm=Float32Array.from({length:rate*22},(_,i)=>signal(i));
const buffer={sampleRate:rate,length:pcm.length,numberOfChannels:1,getChannelData:()=>pcm};
const song=await analyseRecording(buffer);
test('a full pass assembled from overlapping blocks reproduces the upload analysis and renderer',async()=>{
 const pass=passAnalysis(rate);
 for(let i=0;i<pcm.length;i+=blockSize)await pass.append(pcm.slice(i,i+blockSize));
 const learned=await pass.finish();
 assert.deepEqual(learned,song);
 const copy=structuredClone({song:learned,prepared:prepare(learned)});
 const a=direct(null,0,song),b=direct(null,0,copy.song,copy.prepared);
 for(let t=.81;t<21;t+=2.7){
  a.frame(t);b.frame(t);
  for(let x=-.9;x<1;x+=.24)for(let y=-.9;y<1;y+=.24)
   assert.deepEqual(a.add(x,y,[]),b.add(x,y,[]));
 }
});
test('the clock follows changed volume, a seek, a pause and a non-aligned playback start',()=>{
 const clock=scoreClock(song,rate);
 let end=0;
 for(const at of [7.339,1.431,13.016]){
  for(let i=0;i<rate*4;i+=256){
   const a=Math.round(at*rate)+i;
   end+=256/rate;
   clock.feed({samples:pcm.slice(a,a+256).map(x=>.23*x),end});
  }
  const actual=clock.position(end);
  assert.ok(actual!==null&&Math.abs(actual-at-Math.ceil(rate*4/256)*256/rate)<.02);
 }
 for(let i=0;i<20;i++){end+=256/rate;clock.feed({samples:new Float32Array(256),end})}
 assert.equal(clock.position(end),null);
});
test('a short missing audio packet does not eject a correctly timed score',()=>{
 for(const delay of [0,128,256,384]){
  const clock=scoreClock(song,rate);
  for(let i=0;i<rate*7;i+=256){
   const end=(i+256)/rate;
   const samples=pcm.slice(i+delay,i+delay+256);
   if(i>=256*367&&i<256*369)samples.fill(0);
   clock.feed({samples,end});
   if(end>2)assert.ok(Math.abs(clock.position(end)-end-delay/rate)<.02);
  }
 }
});
test('late worklet delivery keeps the synced ceiling on the audio clock without masking a real gap',()=>{
 let shown=null;
 const live=inputDirector(rate,()=>{}, {song,source:'file',show:{frame(t){shown=t}}});
 let i=0;
 const feed=count=>{
  for(let k=0;k<count;k++){
   const samples=pcm.subarray(i,i+256);
   i+=256;
   live.process({samples,end:i/rate});
  }
 };
 feed(300);
 const check=t=>{
  shown=null;
  live.frame(t);
  assert.ok(live.info().locked&&shown!=null&&Math.abs(shown-t)<.02,
   `expected score at ${t}, got ${shown}`);
 };
 check(i/rate);
 // The rendering clock still moves while worklet messages queue.
 for(let frame=1;frame<=12;frame++)check(i/rate+frame/48);
 feed(22);
 check(i/rate);
 live.frame(i/rate+.32);
 assert.equal(live.info().locked,false,'stale input continued the score indefinitely');
});
test('delivered silence and different audio still release the previous score',()=>{
 for(const silent of [true,false]){
  const clock=scoreClock(song,rate);
  for(let i=0;i<320;i++){
   const start=i*256,end=(start+256)/rate;
   const samples=i<300?pcm.subarray(start,start+256):silent?
    new Float32Array(256):pcm.subarray(start+7*rate,start+7*rate+256);
   clock.feed({samples,end});
   if(i===299)assert.ok(clock.position(end)!=null);
   if(i===300&&silent)assert.equal(clock.position(end+.16),null);
  }
  assert.equal(clock.position(320*256/rate),null);
 }
});
test('no lock for a different recording or ambiguous repeated bars',async()=>{
 const loop=Float32Array.from(pcm,(_,i)=>signal(i%(rate*2)));
 for(const ref of [song,await analyseRecording({...buffer,getChannelData:()=>loop})]){
  const clock=scoreClock(ref,rate);
  for(let i=0;i<rate*6;i+=256){
   const end=(i+256)/rate;
   clock.feed({end,samples:loop.slice(i,i+256)});
   if(i>rate*3||ref!==song)assert.equal(clock.position(end),null);
  }
 }
});
test('a shared first listen becomes a locally generated score after a pause',async()=>{
 const jobs=[],collect=capturePass(rate,job=>jobs.push(job));
 const live=inputDirector(rate,()=>{},null,collect);
 let end=0;
 function play(n,source){
  for(let i=0;i<n;i+=256){
   const samples=Float32Array.from({length:256},(_,j)=>source(i+j));
   end+=256/rate;live.process({samples,end});
  }
  live.frame(end);
 }
 play(pcm.length,i=>pcm[i]||0);play(rate*2,()=>0);
 assert.ok(jobs.at(-1).close);
 const pass=passAnalysis(rate);
 for(const job of jobs)await pass.append(job.samples,job.side);
 const full=await pass.finish(jobs.at(-1).edges);
 live.completed({song:full,prepared:prepare(full)});
 assert.equal(live.info().locked,false);
 assert.match(live.status(),/Ready for replay/);
 play(rate*4,i=>.17*pcm[rate*6+i]);
 assert.ok(live.info().locked);
 assert.match(live.status(),/Synced to last pass/);
 assert.ok(Math.abs(live.info().position-10)<.03);
});
test('a return of the entire opening cannot truncate an uninterrupted performance',()=>{
 const jobs=[],collect=capturePass(rate,job=>jobs.push(job));
 const total=Math.ceil(rate*31/256)*256;
 for(let i=0;i<total;i+=256){
  const end=(i+256)/rate;
  const samples=Float32Array.from({length:256},(_,k)=>pcm[(i+k)%pcm.length]);
  collect.feed({samples,end},true,false);
 }
 assert.ok(!jobs.some(job=>job.close));
 for(let i=0;i<2*rate;i+=256)
  collect.feed({samples:new Float32Array(256),end:(total+i+256)/rate},false,false);
 assert.equal(jobs.filter(job=>job.close).length,1);
 assert.ok(jobs.at(-1).close);
 assert.equal(jobs.reduce((n,j)=>n+j.samples.length,0),total);
});

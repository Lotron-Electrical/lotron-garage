// Lloyd 2026-12-19: the live "this device" show is "not on time at all. It needs to be significantly more intelligent at listening
// to the music"; "it should be able to identify the patterns in the music and predict them".
// Known-beat tracks go in as sound, 40 ms late like a real capture. Lateness is read off the rendered ceiling.
// Limit: the middle kick within 20 ms of its light, and 70 % of kicks within 35 ms. The old listener was 107 ms late, 0 to 3 %.
import test from 'node:test';
import assert from 'node:assert/strict';
import {track,HOUSE,HIPHOP,DNB} from './live-track.mjs';
import {play,lateness} from './live-lateness.mjs';
const LIMIT=20,SHARE=.7;
for(const [name,bpm,pattern] of [['house',124,HOUSE],['hip hop',92,HIPHOP],['drum and bass',174,DNB]])
 test(`${name}: the light lands on the kick, not after it`,async()=>{
  const tr=track({bpm,pattern,story:[['groove',8],['drop',8]]}),r=await play(tr);
  const l=lateness(r.light,tr.truth.kick,{from:9});
  assert.ok(Math.abs(l.median)<=LIMIT,`${l.median.toFixed(0)} ms from the kick, limit ${LIMIT}`);
  assert.ok(l.onTime>=SHARE,`${(100*l.onTime).toFixed(0)} % of kicks on time, needs ${100*SHARE} %`);
 });
test('the sections are found where they are, and the drop is called before it sounds',async()=>{
 const {follow}=await import('./live-lateness.mjs'),{predictor}=await import('../director/beat.mjs');
 const {listener}=await import('../director/device-listen.mjs'),{leadOf}=await import('../director/device.mjs');
 const tr=track({bpm:124}),q=follow(tr,{listener,predictor,leadOf});
 for(const s of tr.truth.sections.slice(1,7)){
  const len=s.name==='build'?.4*8:1,at=s.at+(len+.6)*tr.truth.per*4;          // a build shows itself only as it climbs
  assert.equal(q.states.findLast(([t])=>t<=at)[1].section,s.name,`${s.name} at ${s.at.toFixed(1)} s`);
 }
 const drops=tr.truth.sections.filter(s=>s.name==='drop');
 for(const d of drops)assert.ok(q.lanes[0].some(e=>e.called&&Math.abs(e.at-d.at)<.035),`the drop at ${d.at.toFixed(1)} s was not called`);
 assert.ok(Math.abs(q.states.at(-1)[1].bpm/124-1)<.005);
});
test('silence, a held note and noise call nothing',async()=>{
 const {predictor}=await import('../director/beat.mjs'),{listener}=await import('../director/device-listen.mjs');
 for(const make of [()=>0,i=>.3*Math.sin(i*.12),()=>.1*(Math.random()-.5)]){
  const e=listener(22050),b=predictor(256/22050,{lead:.08});let n=0;
  for(let i=0;i<22050*15;i+=256){const t=(i+256)/22050;b.feed(e.read(Float32Array.from({length:256},(_,j)=>make(i+j)),t));n+=b.ahead(t).length}
  assert.ok(n<=2,`${n} strikes called out of nothing`);
 }
});
test('the beat tracker is cheap: under 5 % of real time with the listener',async()=>{
 const {follow}=await import('./live-lateness.mjs'),{predictor}=await import('../director/beat.mjs');
 const {listener}=await import('../director/device-listen.mjs'),{leadOf}=await import('../director/device.mjs');
 const tr=track({story:[['drop',16]]}),t0=performance.now();follow(tr,{listener,predictor,leadOf});
 assert.ok((performance.now()-t0)/1000/tr.truth.length<.05);
});

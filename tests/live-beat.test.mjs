// Lloyd 2026-12-19: the live "this device" show is "not on time at all. It needs to be significantly more intelligent at listening
// to the music"; "it should be able to identify the patterns in the music and predict them".
// Known-beat tracks go in as sound, 40 ms late like a real capture. Lateness is read off the rendered ceiling.
// Limit: the middle kick within 20 ms of its light, and 70 % of kicks within 35 ms. The old listener was 107 ms late, 0 to 3 %.
import test from 'node:test';
import assert from 'node:assert/strict';
import {track,HOUSE,HIPHOP,DNB} from './live-track.mjs';
import {play,lateness} from './live-lateness.mjs';
const LIMIT=20,SHARE=.7;let seed=7;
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
test('a called strike after dead silence is still lit',async()=>{
 // dry kicks with digital silence between them: the hop before each call is silent (review of f62ed8c)
 const rate=22050,per=.5,kicks=Array.from({length:36},(_,i)=>1+i*per),pcm=new Float32Array(rate*19);
 for(const k of kicks)for(let i=0;i<rate*.12;i++){const t=i/rate;
  pcm[Math.round(k*rate)+i]=.8*Math.sin(2*Math.PI*(50*t+3.2*(1-Math.exp(-t*30))))*Math.exp(-t*26)+(i<60?.4*Math.sin(i*1.9)*(1-i/60):0)}
 const r=await play({pcm,truth:{kick:kicks,length:19,per}}),l=lateness(r.light,kicks,{from:9});
 assert.ok(l.hit>=.9*l.n,`${l.hit} of ${l.n} kicks lit`);
});
test('when the music stops dead the lights stop with it',async()=>{
 const tr=track({bpm:124,story:[['groove',8]]}),stop=Math.round((tr.truth.kick.findLast(k=>k<12)+.2)*22050),pcm=tr.pcm.slice();
 pcm.fill(0,stop);
 const r=await play({...tr,pcm},{until:16}),after=r.light.filter(([t])=>t>stop/22050+.75),most=Math.max(...after.map(x=>x[1]));
 assert.ok(after.length>60&&most<.002,`light ${most.toFixed(3)} with nothing playing`);
});
test('a change of tempo is not mistaken for a breakdown',async()=>{
 const {predictor}=await import('../director/beat.mjs'),dt=256/22050,b=predictor(dt,{lead:.08}),seen=[];
 const edge={0:[1,.6,.1,.1,.3,.2],1:[.05,.5,.3,.4,1,.8]};let next=.5,n=0;
 for(let t=0;t<44;t+=dt){const hits=[];
  if(t>=next){hits.push([n%2,1]);n++;next+=t<20?.5:.4}
  b.feed({t,audible:true,flux:hits.length?1:0,edge:hits.length?edge[hits[0][0]]:[0,0,0,0,0,0],hits,low:.5,drive:.5});b.ahead(t);
  const s=b.state(t);if(s.locked&&t>8)seen.push(s.section);if(s.locked)assert.ok(Math.abs(s.since)<200,`section ran ${s.since} beats at ${t.toFixed(1)} s`)}
 assert.ok(!seen.includes('break'),'the drums never stopped');
 assert.ok(Math.abs(b.state(44).bpm/150-1)<.02||Math.abs(b.state(44).bpm/75-1)<.02,`${b.state(44).bpm} BPM after the change to 150`);
});
test('silence, a held note and noise call nothing',async()=>{
 const {predictor}=await import('../director/beat.mjs'),{listener}=await import('../director/device-listen.mjs');
 for(const make of [()=>0,i=>.3*Math.sin(i*.12),()=>.1*((seed=seed*16807%2147483647)/2147483647-.5)]){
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

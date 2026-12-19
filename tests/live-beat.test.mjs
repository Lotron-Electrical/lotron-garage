// Lloyd 2026-12-19: the live "this device" show is "not on time at all. It needs to be significantly more intelligent at listening
// to the music"; "it should be able to identify the patterns in the music and predict them".
// Known-beat tracks go in as sound, 40 ms late like a real capture. Lateness is read off the rendered ceiling.
// Limit: the middle kick within 20 ms of its light, and 70 % of kicks within 35 ms. The old listener was 107 ms late, 0 to 3 %.
import test from 'node:test';
import assert from 'node:assert/strict';
import {RATE,track,HOUSE,HIPHOP,DNB} from './live-track.mjs';
import {play,lateness,flashes} from './live-lateness.mjs';
const LIMIT=20,SHARE=.7;let seed=7;
for(const [name,bpm,pattern] of [['house',124,HOUSE],['hip hop',92,HIPHOP],['drum and bass',174,DNB]])
 test(`${name}: the light lands on the kick, not after it`,async()=>{
  const tr=track({bpm,pattern,story:[['groove',8],['drop',8]]}),r=await play(tr);
  const l=lateness(r.light,tr.truth.kick,{from:9}),f=flashes(r.light);
  console.log(`${name}: middle kick ${l.median.toFixed(0)} ms from the sound, ${(100*l.onTime).toFixed(0)} % within 35 ms, at most ${f} flashes in a second`);
  assert.ok(f<=3,`${f} flashes in one second, limit 3`);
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
test('phrases and section lengths are learned and called',async()=>{
 const {follow}=await import('./live-lateness.mjs'),{predictor}=await import('../director/beat.mjs');
 const {listener}=await import('../director/device-listen.mjs'),{leadOf}=await import('../director/device.mjs');
 // an eight note phrase that takes two bars, over a kick: its notes are called by pitch, before they sound
 const per=.5,b=predictor(.0116,{lead:.08}),tune=[[0,69],[3,72],[6,76],[10,74],[16,72],[20,67],[23,71],[28,64]];let i=0,k=0,right=0,all=0;
 for(let t=0;t<40;t+=.0116){
  const step=.125,n=1+Math.floor(i/8)*32*step+tune[i%8][0]*step,kick=1+k*per,hits=[],note=t>=n?tune[i%8][1]:0;
  if(t>=kick){hits.push([0,1]);k++}
  if(note)i++;
  const lit=b.feed({t,audible:true,flux:hits.length?1:0,edge:hits.length?[1,.6,.1,.1,.3,.2]:[0,0,0,0,0,0],hits,note:note?[note,.8]:null,attack:note?t-.0116:null,low:.5,drive:.5});
  if(note&&t>16){all++;if(lit.note)right++}
  b.ahead(t);
 }
 assert.ok(right>=.85*all,`${right} of ${all} notes of the phrase were called`);
 // after one eight bar groove and break, the next groove is expected to run eight bars too
 const tr=track({story:[['intro',6],['groove',8],['break',8],['groove',8],['break',4]]}),q=follow(tr,{listener,predictor,leadOf}),g=tr.truth.sections[3].at,bar=4*tr.truth.per;
 const s=q.states.findLast(([t])=>t<g+4*bar)[1];
 assert.ok(!q.states.some(([,x])=>x.section==='build'),'a quiet passage is not a build');
 assert.equal(s.section,'groove');assert.ok(Math.abs(s.toNext-16)<2,`half way through it expects ${s.toNext.toFixed(1)} more beats, not 16`);
});
test('the flash limit leaves the snare a beat after its kick alone in fast music',async()=>{
 const tr=track({bpm:174,pattern:DNB,noise:.01,story:[['intro',4],['groove',8],['drop',12]]}),r=await play(tr,{capture:.062});
 const l=lateness(r.light,tr.truth.snare.filter((_,i)=>i%2===0),{from:12})   // the other one is .17 s behind a kick: no room for both
 const f=flashes(r.light);
 console.log(`fast snare: ${(100*l.onTime).toFixed(0)} % within 35 ms, at most ${f} flashes in a second`);
 assert.ok(f<=3,`${f} flashes in one second`);assert.ok(l.onTime>=.62,`only ${(100*l.onTime).toFixed(0)} % of snares lit on time`)   // 60 with the old spacing rule; the limit on the finished picture keeps it from going much higher
;
});
test('a build that runs past its line goes dark once at most',async()=>{
 const tr=track({bpm:124,story:[['groove',8],['build',24],['drop',4]]}),r=await play(tr),bar=4*tr.truth.per,b0=tr.truth.sections[1].at;
 let dips=0;for(const n of [8,16]){const at=b0+n*bar,w=r.light.filter(([t])=>t>at-.2&&t<at-.1).map(x=>x[1]),u=r.light.filter(([t])=>t>at-bar&&t<at-.4).map(x=>x[1]).sort((a,b)=>a-b);
  if(Math.min(...w)<.3*u[u.length>>1])dips++}
 assert.ok(dips<=1,`${dips} blackouts with no drop`);
 const d=lateness(r.light,[tr.truth.sections[2].at]);
 assert.ok(d.hit===1&&Math.abs(d.median)<=35,`the real drop was lit ${d.median} ms from its kick`);
});
test('the microphone lets go of the beat in silence, finds it again, and survives a fault',async()=>{
 const {micBeat}=await import('../director/device.mjs'),keep=globalThis.AudioWorkletNode,warn=console.warn;let port,off=0;
 globalThis.AudioWorkletNode=class{constructor(){this.port=port={close(){}}}connect(){return this}disconnect(){off++}};
 try{
  const ac={sampleRate:44100,currentTime:0,audioWorklet:{addModule:async()=>{}},destination:{}},ear=await micBeat(ac,{connect(n){return n},disconnect(){}});
  const tr=track({story:[['groove',10]]}),last=18;let end=0;
  const feed=(from,to)=>{for(let i=from*RATE|0;i+256<to*RATE;i+=256){end+=256/RATE;port.onmessage({data:{samples:tr.pcm.slice(i,i+256),end}})}};
  const hush=s=>{for(let i=0;i<s*RATE;i+=256){end+=256/RATE;port.onmessage({data:{samples:new Float32Array(256),end}})}};
  // The page's clock reads `end` when a block arrives, .03 after the ear heard it; the screen adds .025. So a beat shows at end+.055 of the sound.
  const late=[];let was=0;
  for(let i=0;i+256<last*RATE;i+=256){end+=256/RATE;port.onmessage({data:{samples:tr.pcm.slice(i,i+256),end}});
   const s=ear.state(end),n=Math.floor(s.beat);if(s.locked&&n!==was&&end>9){const shown=end+.025+.03,near=tr.truth.beats.reduce((m,x)=>Math.abs(x-shown)<Math.abs(m-shown)?x:m);late.push(1000*(shown-near))}was=n}
  late.sort((x,y)=>x-y);const mid=late[late.length>>1];
  console.log(`microphone: middle beat ${mid.toFixed(0)} ms from the sound, ${late.filter(x=>Math.abs(x)<=35).length} of ${late.length} within 35 ms`);
  assert.ok(late.length>=14&&Math.abs(mid)<=20,`middle beat ${mid} ms off`);
  const a=ear.state(end);assert.ok(a.locked&&Math.abs(a.bpm/124-1)<.02,`found ${a.bpm}`);
  hush(3);assert.ok(!ear.state(end).locked,'still holding the beat three seconds after the sound stopped');
  feed(0,last);assert.ok(ear.state(end).locked,'did not find the beat again');
  console.warn=()=>{};port.onmessage({data:{samples:null,end}});
  assert.ok(!ear.state(end).locked&&off>0&&port.onmessage===null,'a fault did not hand back to the page\'s own clock');
 }finally{globalThis.AudioWorkletNode=keep;console.warn=warn}
});
test('a snare roll leaves the drop its flash',async()=>{
 for(const bpm of [118,124,132,140]){
  const tr=track({bpm,story:[['groove',8],['build',8],['drop',8]]}),r=await play(tr),at=tr.truth.sections[2].at,per=tr.truth.per;
  const beats=r.seen.filter(([t])=>t>at-.02&&t<at+.2),pulse=Math.max(...beats.map(x=>x[1].pulse??0)),f=flashes(r.light);
  console.log(`drop at ${bpm}: flash ${pulse.toFixed(2)} of 1, at most ${f} flashes in a second`);
  assert.ok(pulse>.5,`the drop at ${bpm} got no flash`);assert.ok(f<=3,`${f} flashes in one second at ${bpm}`);
 }
});
test('a drum on every beat at 178 stays under four flashes a second',async()=>{
 const tr=track({bpm:178,story:[['groove',12],['drop',8]]}),r=await play(tr),f=flashes(r.light),l=lateness(r.light,tr.truth.kick,{from:9});
 console.log(`178 beats a minute: ${(100*l.onTime).toFixed(0)} % of kicks within 35 ms, at most ${f} flashes in a second`);
 assert.ok(f<=3,`${f} flashes in one second`);assert.ok(l.onTime>=.7,`only ${(100*l.onTime).toFixed(0)} % on time`);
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

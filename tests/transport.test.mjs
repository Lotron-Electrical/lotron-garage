import test from 'node:test';
import assert from 'node:assert/strict';
import {recordingTransport} from '../director/transport.mjs';

function fixture(){
 const buffer={duration:30},destination={},sources=[];
 const ac={
  state:'running',currentTime:10,baseLatency:.012,outputLatency:.068,
  getOutputTimestamp(){
   return {contextTime:this.currentTime-.1,performanceTime:performance.now()-20};
  },
  createBufferSource(){
   const node={
    connect(d){assert.equal(d,destination)},
    start(at,offset){this.at=at;this.offset=offset;assert.equal(this.buffer,buffer)},
    stop(){this.stopped=true},
    disconnect(){this.disconnected=true}
   };
   sources.push(node);
   return node;
  }
 };
 let ends=0;
 const player=recordingTransport(ac,destination,buffer,()=>ends++);
 return {player,ac,sources,ends:()=>ends};
}
test.beforeEach(t=>t.mock.method(performance,'now',()=>1000));
const near=(a,b)=>assert.ok(Math.abs(a-b)<.001,`${a} differs from ${b}`);

test('the output clock accounts for sample age, never outruns rendering or reverses',async()=>{
 const {ac,player:p,sources}=fixture();
 ac.baseLatency=.3; // Hardware timestamps already include device latency.
 assert.equal(p.paused,true);
 await p.play();await p.play();
 assert.equal(sources.length,1);
 assert.equal(sources[0].at,10);
 assert.equal(p.currentTime,0);
 ac.currentTime=12;
 near(p.presentationTime(),1.92);
 const seen=p.currentTime;
 ac.getOutputTimestamp=()=>({contextTime:10,performanceTime:performance.now()});
 ac.currentTime+=.01;
 assert.equal(p.currentTime,seen);
 ac.getOutputTimestamp=()=>({contextTime:ac.currentTime,performanceTime:performance.now()-100});
 ac.currentTime=13;
 assert.equal(p.currentTime,3);
 ac.state='interrupted';ac.currentTime+=1;
 assert.equal(p.currentTime,3);
 p.destroy();
});

test('missing or uninitialised timestamp uses graph plus output latency once',async()=>{
 const {ac,player:p}=fixture();
 ac.getOutputTimestamp=undefined;
 await p.play();
 ac.currentTime+=1;
 near(p.currentTime,.92);
 ac.getOutputTimestamp=()=>({contextTime:0,performanceTime:0});
 ac.currentTime+=1;
 near(p.currentTime,1.92);
 p.destroy();
});

test('pause, seek, resume and replacement cannot finish an obsolete run',async()=>{
 const {player:p,ac,sources,ends}=fixture();
 await p.play();
 const stale=sources[0].onended;
 ac.currentTime=15;
 p.pause();
 const at=p.currentTime;
 near(at,4.92);
 ac.currentTime+=4;
 assert.equal(p.currentTime,at);
 await p.play();
 assert.equal(sources[1].offset,at);
 p.currentTime=1;
 assert.equal(p.presentationTime(),1);
 stale();
 assert.equal(ends(),0);
 assert.equal(p.paused,false);
 const late=sources.at(-1).onended;
 p.destroy();p.destroy();late();
 assert.equal(ends(),0);
 assert.ok(sources.every(n=>n.stopped&&n.disconnected&&!n.onended));
});

test('a pending audio unlock cannot restart after pause or disposal',async()=>{
 for(const method of ['pause','destroy']){
  const {player:p,ac,sources}=fixture();
  let unlock;
  ac.state='suspended';ac.resume=()=>new Promise(resolve=>{unlock=resolve});
  const wait=p.play();
  p[method]();ac.state='running';unlock();
  await wait;
  assert.equal(sources.length,0);
  assert.equal(p.paused,true);
 }
});

test('buffered output finishes once and pending callbacks cancel on seek or stop',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 for(const action of ['finish','seek','destroy']){
  const {player:p,ac,sources,ends}=fixture();
  ac.getOutputTimestamp=undefined;
  await p.play();
  ac.currentTime+=p.duration;
  sources[0].onended();
  assert.ok(sources[0].disconnected);
  t.mock.timers.tick(60);
  assert.equal(ends(),0);
  if(action==='seek')p.currentTime=2;
  if(action==='destroy')p.destroy();
  ac.currentTime+=.1;
  t.mock.timers.tick(40);
  assert.equal(ends(),action==='finish'?1:0);
  if(action==='finish'){
   assert.equal(p.currentTime,p.duration);
   assert.equal(p.paused,true);
  }
  p.destroy();
 }
});

test('suspended output defers the tail and disposal removes the resume listener',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 for(const destroy of [true,false]){
  const {ac,player:p,sources,ends}=fixture();
  const callbacks=new Set();
  ac.addEventListener=(name,fn)=>callbacks.add(fn);
  ac.removeEventListener=(name,fn)=>callbacks.delete(fn);
  await p.play();
  ac.currentTime+=p.duration;
  sources[0].onended();
  ac.state='interrupted';
  t.mock.timers.tick(100);
  assert.equal(ends(),0);
  assert.equal(callbacks.size,1);
  if(destroy)p.destroy();
  ac.state='running';
  for(const callback of callbacks)callback();
  ac.currentTime+=.2;
  t.mock.timers.tick(200);
  assert.equal(ends(),destroy?0:1);
  assert.equal(callbacks.size,0);
  p.destroy();
 }
});

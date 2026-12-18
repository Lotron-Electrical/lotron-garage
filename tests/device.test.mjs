import test from 'node:test';
import assert from 'node:assert/strict';
import {inputDirector} from '../director/device.mjs';
import {arrangeWindow,phraseIdentity} from '../director/device-plan.mjs';
import {liveStage} from '../director/device-stage.mjs';
import {listener} from '../director/device-listen.mjs';

const rate=22050,hop=256;
function melody(t,phrase=[330,392,494,587]){
 const u=t%.25;
 return .25*Math.sin(2*Math.PI*phrase[Math.floor(t*4)%phrase.length]*u)*Math.exp(-12*u)
   +.6*Math.sin(2*Math.PI*65*t)*Math.exp(-15*(t%.5));
}
function fixture(){
 let sample=0;
 const jobs=[],show=inputDirector(rate,j=>jobs.push(j));
 function play(duration,signal=melody){
  const stop=sample+rate*duration;
  for(;sample<stop;sample+=hop){
   const samples=Float32Array.from({length:hop},(_,j)=>signal((sample+j)/rate));
   show.process({end:(sample+hop)/rate,samples});
  }
  show.frame(sample/rate);
 }
 function grid(){
  const out=[],colour={setRGB(r,g,b){out.push(Math.max(r,g,b))}};
  for(let j=0;j<34;j++)for(let i=0;i<44;i++)show.pix((i+.5)/22-1,(j+.5)/17-1,0,0,colour);
  assert.ok(out.every(x=>Number.isFinite(x)&&x>=0));
  return out;
 }
 return {jobs,show,play,grid};
}
async function answer(job){
 return {epoch:job.epoch,plan:structuredClone(await arrangeWindow(job.samples,job.rate,job.end))};
}
test('capture follows a measured phrase through the song renderer and goes dark on silence',async()=>{
 const a=fixture();
 a.play(1.4);
 assert.equal(a.jobs.length,1);
 assert.equal(Math.max(...a.grid()),0);
 const result=await answer(a.jobs.shift());
 a.show.accept(result);
 a.play(.6);
 const first=a.grid();
 assert.ok(first.filter(x=>x>.04).length>10);
 assert.equal(a.show.info().key,result.plan.id.key);
 assert.equal(a.show.info().figure,result.plan.cue.figure);
 a.play(.28);
 assert.notDeepEqual(first,a.grid());
 a.play(.35,()=>0);
 assert.equal(Math.max(...a.grid()),0);
 a.play(2,()=>0);
 assert.equal(a.show.info().changes,0);
 assert.equal(a.show.info().themes,0);
 assert.equal(a.show.info().identity,undefined);
 assert.match(a.show.status(),/Waiting/);
});
test('a slow worker cannot queue jobs, replay an old track or keep unbounded audio',async()=>{
 const a=fixture();
 a.play(1.4);
 const old=a.jobs.shift();
 a.play(2.5,()=>0);
 a.play(1.6);
 assert.equal(a.jobs.length,0);
 a.show.accept(await answer(old));
 a.play(23);
 assert.equal(a.jobs.length,1);
 assert.equal(a.show.info().changes,0);
 assert.equal(Math.max(...a.grid()),0);
 a.show.accept(await answer(a.jobs.shift()));
 a.play(.5);
 assert.equal(a.jobs[0].samples.length,20*rate);
 assert.ok(Math.max(...a.grid())>0);
});
test('a new theme is reproducible from sound alone and changes with the melody',async()=>{
 async function theme(phrase){
  const a=fixture();
  a.play(1.4,t=>melody(t,phrase));
  const result=await answer(a.jobs[0]);
  a.show.accept(result);
  a.play(.5,t=>melody(t,phrase));
  return {key:a.show.info().key,grid:a.grid()};
 }
 const a=await theme();
 assert.deepEqual(await theme(),a);
 const b=await theme([622,392,370,247]);
 assert.notEqual(a.key,b.key);
 assert.notDeepEqual(a.grid,b.grid);
});
test('the end of a steady capture window is neither a climax nor an outro',async()=>{
 const pcm=Float32Array.from({length:rate*16},(_,i)=>melody(i/rate));
 const plan=await arrangeWindow(pcm,rate,16);
 assert.equal(plan.cue.payoff,false);
 assert.equal('support' in plan.layout.design,false);
 assert.deepEqual(plan.layout.design.transport.tension,[]);
 assert.notEqual(plan.cue.figure,'tail');
 assert.notEqual(plan.cue.role,'outro');
});

test('a phrase address follows recorded pitches and relative timing across rolling windows',()=>{
 const line=[[0,.9,11],[.25,.7,2],[.75,.8,4],[1.5,.9,1]];
 const get=(seq,end=2.2)=>phraseIdentity(seq,[0,2],.5,0,end,10);
 const key=get(line);
 assert.ok(key.motif);
 assert.deepEqual(key.contour,[0,3,5,2]);
 assert.equal(key.heardFrom,10);
 assert.equal(key.heardThrough,11.5);
 assert.deepEqual(get([...line,[2.05,.7,3],[2.36,.8,8]],2.6),key);
 const reply=get(line.map(([t,v,p])=>[t+.006,v,(p+4)%12]));
 assert.equal(reply.motif,key.motif);
 assert.deepEqual(reply.contour,key.contour);
 assert.notEqual(get(line.map(([t,v,p],i)=>[t+(i===2?.25:0),v,p])).motif,key.motif);
 assert.notEqual(get(line.map(([t,v,p],i)=>[t,v,i===1?4:p])).motif,key.motif);
 assert.equal(get(line.slice(0,3)).motif,null);
 assert.equal(get(line.map(([t,v])=>[t,v,7])).motif,null);
});

function feed(stage,t,pitch=null,attack=pitch==null?null:t){
 stage.feed({t,hits:[],audible:true,drive:.7,low:.35,tone:.3,pad:0,stable:false,
  note:pitch==null?null:[pitch,.8],pitch,attack,brightness:.6});
 stage.frame(t);
}
async function planning(){
 const pcm=Float32Array.from({length:rate*4},(_,i)=>melody(i/rate));
 const plan=await arrangeWindow(pcm,rate,4);
 assert.ok(plan.layout.design.motif.nodes.length);
 return {...plan,drone:null,per:.5,metered:false,notes:8,registers:[]};
}
function ceiling(stage){
 const rgb=[0,0,0],levels=[];
 for(let y=0;y<34;y++)for(let x=0;x<44;x++){
  stage.add((x+.5)/22-1,(y+.5)/17-1,rgb);
  levels.push(Math.max(...rgb));
 }
 return levels;
}
test('an unfinished live phrase cannot replay its history or move its plucked notes on the next pass',async()=>{
 const tones=[57,64,66,69];
 const pcm=Float32Array.from({length:rate*12},(_,i)=>{
  const t=i/rate,k=Math.floor(t*8),u=t-k/8;
  const f=2*Math.PI*440*2**((tones[k%4]-69)/12);
  return Math.exp(-28*u)*(.6*Math.sin(f*u)+.1*Math.sin(2.02*f*u));
 });
 const plan=await arrangeWindow(pcm,rate,22);
 assert.deepEqual(new Set(plan.plucks.register),new Set(tones));
 assert.equal(plan.plucks.slots.length,16);
 assert.ok(plan.plucks.downbeat>=10&&plan.plucks.downbeat+4*plan.per<=22);
 const stage=liveStage();
 stage.offer(plan);
 feed(stage,22,64,null);
 assert.equal(stage.info().plucks,0);
 const start=22.1;
 feed(stage,start,64);
 feed(stage,start+.1);
 feed(stage,start+.2);
 const first=ceiling(stage);
 assert.ok(Math.max(...first)>.04);
 assert.equal(stage.info().plucks,1);
 // An updated analysis cannot reorient an active instrument. A stable
 // pitch with no new attack cannot issue the missing subdivisions.
 const shifted=structuredClone(plan);
 shifted.id.hand=-plan.id.hand;shifted.plucks.downbeat+=plan.per;
 stage.offer(shifted);
 for(let i=3;i<=19;i++)feed(stage,start+i*.1,tones[i%4],null);
 assert.equal(Math.max(...ceiling(stage)),0);
 assert.deepEqual(stage.info().instruments,[]);
 const again=start+4*plan.per;
 feed(stage,again,64);
 feed(stage,again+.1);
 feed(stage,again+.2);
 const repeat=ceiling(stage);
 assert.equal(stage.info().plucks,2);
 assert.equal(stage.info().changes,1);
 assert.ok(repeat.every((v,i)=>Math.abs(first[i]-v)<1e-8));
 stage.offer({...plan,plucks:null});
 feed(stage,again+.3,80);
 feed(stage,again+.4);feed(stage,again+.5);
 assert.equal(stage.info().plucks,0);
 assert.ok(Math.max(...ceiling(stage))>.04);
});
test('a rest dims the last painted live frame without moving the outline or lighting an unpainted scene',async()=>{
 const plan=await planning();
 const stage=liveStage();
 stage.offer(plan);
 feed(stage,4,64);
 stage.feed({t:4.01,audible:false});stage.frame(4.03);
 assert.equal(Math.max(...ceiling(stage)),0);
 feed(stage,4.1);feed(stage,4.2);feed(stage,4.3,67);feed(stage,4.4);
 const lit=ceiling(stage);
 stage.feed({t:4.42,audible:false});stage.frame(4.51);
 const dim=ceiling(stage),scale=Math.max(...dim)/Math.max(...lit);
 assert.ok(scale>0&&scale<1);
 assert.ok(dim.every((v,i)=>Math.abs(lit[i]*scale-v)<1e-8));
 stage.frame(4.61);
 assert.equal(Math.max(...ceiling(stage)),0);
});
test('overlap is not a return. A real transposed return recalls its first drawing on a measured entrance',async()=>{
 const stage=liveStage(),original=await planning();
 const phrase=(from,theme,figure,key,shift=0)=>{
  const p=structuredClone(original);
  Object.assign(p,{end:from+4,phrase:from,motif:theme,anchor:64+shift,heardFrom:from,heardThrough:from+1.5});
  Object.assign(p.layout.design,{statement:0,transpose:0});
  p.layout.design.motif.nodes[0].pitch+=shift;
  p.cue.figure=figure;p.id.key=key;
  return p;
 };
 stage.offer(phrase(0,'A','first',123));
 feed(stage,4,64);
 assert.equal(stage.info().identity,123);
 stage.offer(phrase(0,'A','overlap',457));
 feed(stage,12,65);
 assert.equal(stage.info().changes,1);
 stage.offer(phrase(8,'B','different',999));
 feed(stage,12.1);
 assert.equal(stage.info().changes,1);
 feed(stage,12.25,67);
 assert.equal(stage.info().key,123);
 assert.equal(stage.info().figure,'different');
 stage.offer(phrase(16,'A','new window',170,3));
 feed(stage,20.5,67);
 assert.equal(stage.info().changes,3);
 assert.equal(stage.info().themes,2);
 assert.equal(stage.info().figure,'first');
 assert.equal(stage.info().statement,1);
 assert.equal(stage.info().transpose,3);
 stage.offer(phrase(24,'A','another window',202,-2));
 feed(stage,29,62);
 assert.equal(stage.info().statement,2);
 assert.equal(stage.info().transpose,-2);
 assert.equal(stage.info().key,123);
});

test('rolling analysis preserves the same pitch anchor until real silence resets the take',async()=>{
 const stage=liveStage(),start=await planning();
 const pcm=Float32Array.from({length:rate*12},(_,i)=>melody(i/rate));
 const later=await arrangeWindow(pcm,rate,12);
 assert.ok(start.motif);
 assert.ok(new Set(start.id.tune).size>1,'the melody collapsed to a single chord root');
 assert.deepEqual(start.harmonicId.tune,start.id.tune);
 assert.deepEqual(later.id.tune,start.id.tune);
 assert.equal(start.motif,later.motif);
 assert.notEqual(start.id.key,later.id.key);
 stage.offer(start);
 feed(stage,4,71);
 stage.offer(later);
 feed(stage,12.1,71);
 assert.equal(stage.info().changes,2);
 assert.equal(stage.info().key,start.id.key);
 assert.equal(stage.info().figure,start.cue.figure);
 assert.equal(stage.info().transpose,0);
 const a=fixture();
 a.play(4.1);
 const job=a.jobs.shift();
 a.show.accept({epoch:job.epoch,plan:start});
 a.play(.4);
 assert.equal(a.show.info().themes,1);
 a.play(.32,()=>0);
 assert.equal(a.show.info().identity,start.id.key);
 assert.equal(Math.max(...a.grid()),0);
 a.play(1.9,()=>0);
 assert.equal(a.show.info().identity,undefined);
 assert.equal(a.show.info().themes,0);
});

test('the actual monochrome return retains a learned contour, and a drum opening can still learn one',async()=>{
 const opening=await planning();
 const pcm=Float32Array.from({length:rate*12},(_,i)=>melody(i/rate));
 const later=await arrangeWindow(pcm,rate,12);
 const alternate={tune:[0,1,0,5,2,3,1,4]};
 const rhythm={rhythm:Array.from({length:16},(_,i)=>i%2)};
 const drums={...opening,notes:0,beats:8,motif:null};
 function shape(start,first,second){
  const stage=liveStage();
  stage.offer({...start,id:{...start.id,...first}});
  feed(stage,4,71);
  stage.offer({...later,id:{...later.id,...second}});
  feed(stage,12.1,71);
  feed(stage,12.24);feed(stage,12.38);feed(stage,12.52);feed(stage,12.66,74);
  feed(stage,12.8);
  assert.equal(stage.info().changes,2);
  const mask=[],rgb=[0,0,0];
  for(let j=0;j<34;j++)for(let i=0;i<44;i++){
   stage.add((i+.5)/22-1,(j+.5)/17-1,rgb);
   mask.push(Math.max(...rgb)>.04);
  }
  assert.ok(mask.some(Boolean));
  return mask;
 }
 const base=shape(opening);
 // The same live notes under the same geometry, with one source altered.
 assert.notDeepEqual(shape(opening,alternate),base);
 assert.notDeepEqual(shape(opening,rhythm),base);
 assert.deepEqual(shape(opening,{}, {...alternate,...rhythm,echo:0,echoPitch:1}),base);
 // No pitch information is locked by silence, a single root, or a unison.
 for(const tune of [[],[0],[7,7,7,7]]){
  const before=shape(drums,{tune}),after=shape(drums,{tune},alternate);
  assert.notDeepEqual(before,after);
 }
});

test('an entering voice does not cut another instrument short or borrow its notes',async()=>{
 const stage=liveStage(),p=await planning();
 const register=(kind,pitch,tail)=>({kind,pitches:[pitch],low:pitch,spread:1,
  priority:1,return:0,tail});
 p.registers=[register('chime',76,.35),register('syllable',64,.48)];
 stage.offer(p);
 feed(stage,4,76);feed(stage,4.15,64);
 assert.deepEqual(stage.info().instruments,['chime','syllable']);
 feed(stage,4.3);feed(stage,4.4);
 assert.deepEqual(stage.info().instruments,['syllable']);
 feed(stage,4.55);feed(stage,4.67);
 assert.deepEqual(stage.info().instruments,[]);
 stage.offer({...p,registers:[...p.registers,register('syllable',76,.4)]});
 feed(stage,4.7,76);
 assert.deepEqual(stage.info().instruments,[],'ambiguous pitch triggered a featured voice');
});
test('the measurement clock does not invent repeats under a held pitch',()=>{
 const input=listener(rate);
 const notes=[],hits=[];
 for(let i=0;i<rate*3;i+=hop){
  const x=Float32Array.from({length:hop},(_,j)=>.29*Math.sin((i+j)*440*2*Math.PI/rate));
  const e=input.read(x,(i+hop)/rate);
  if(e.note)notes.push(e.note[0]);
  if(e.t>.2)hits.push(...e.hits);
 }
 assert.deepEqual(notes,[69]);
 assert.deepEqual(hits,[]);
});
test('a pitched note, a kick and a snare stay on separate lanes',()=>{
 for(const [lane,voice] of [
  [null,t=>Math.sin(2*Math.PI*440*t)],
  [0,t=>Math.sin(2*Math.PI*72*t)],
  [1,t=>.36*Math.sin(2*Math.PI*180*t)+Math.sin(2*Math.PI*3100*t)],
  [2,t=>Math.sin(2*Math.PI*7200*t)]]){
  const dev=listener(rate),hits=[];
  for(let i=0;i<rate*3;i+=hop){
   const samples=Float32Array.from({length:hop},(_,j)=>{
    const t=(i+j)/rate-.25,u=t%.5;
    return t<0?0:Math.exp(-22*u)*voice(u);
   });
   const e=dev.read(samples,(i+hop)/rate);
   for(const [index] of e.hits){
    assert.equal(index,lane);
    hits.push(e.t);
   }
  }
  assert.equal(hits.length,lane==null?0:6);
  hits.forEach((t,j)=>assert.ok(t>=.25+j*.5&&t-.25-j*.5<=.022));
 }
});

// Exercise PCM, including the FFT and onset detector. Each entry describes
// the partials of one transient in the six analysis bands.
function strokes(hz,events){
 const pitches=[72,180,480,1780,3100,7200];
 const input=listener(hz),heard=[];
 for(let i=0;i<(events.at(-1)[0]+.45)*hz;i+=hop){
  const samples=Float32Array.from({length:hop},(_,j)=>{
   const t=(i+j)/hz-.2;
   let y=0;
   for(const [at,amps] of events){
    const u=t-at;
    if(u<0||u>.15)continue;
    const tone=amps.reduce((sum,v,k)=>sum+v*Math.sin(2*Math.PI*pitches[k]*u),0);
    y+=Math.exp(-42*u)*tone;
   }
   return y*.2;
  });
  const e=input.read(samples,(i+hop)/hz);
  for(const [lane] of e.hits)heard.push({at:e.t-.2,lane});
 }
 return heard;
}
test('a pitched mallet near the live mid-band crossover cannot claim a snare',()=>{
 const hz=44100,input=listener(hz),heard=[],tones=[];
 for(let i=0;i<hz*1.5;i+=hop){
  const samples=Float32Array.from({length:hop},(_,j)=>{
   const t=(i+j)/hz-.2;
   if(t<0)return 0;
   const u=t%.4,f=2*Math.PI*[880,987.77,1108.73,1318.51][Math.floor(t/.4)];
   return .5*Math.exp(-6*u)*Math.min(1,u/.003)**2*
    (Math.sin(f*u)+.11*Math.sin(2.73*f*u)*Math.exp(-8*u));
  });
  const e=input.read(samples,(i+hop)/hz);
  heard.push(...e.hits);
  if(e.note&&e.attack!=null)tones.push(e.note[0]);
 }
 assert.deepEqual(heard,[]);
 assert.deepEqual(tones,[81,83,85,88]);
});
test('a live broadband attack has one owner, including a delayed low body',()=>{
 const kick=[1,.55,0,.03,.15],broad=[1,.38,.7,.66,.74,.18];
 const hat=[0,0,0,0,.07,1],snap=[0,.34,.8,.8,.8,.1];
 const events=[[0,kick],[.16,broad],[.32,hat],[.48,snap],[.493,[1,.35]]];
 for(const hz of [22050,44100,48000]){
  const heard=strokes(hz,events);
  assert.deepEqual(heard.map(e=>e.lane),[0,1,2,1],String(hz));
  heard.forEach(({at},i)=>{
   const lag=at-events[i][0];
   assert.ok(lag>=0&&lag<=2*hop/hz,`${hz} Hz, onset ${i} delayed by ${lag}s`);
  });
 }
});
test('a separate live strike can follow immediately on another lane or the same drum',()=>{
 const kick=[1,.35],snare=[0,.34,.8,.8,.8,.1],hat=[0,0,0,0,.07,1];
 for(const hz of [22050,44100,48000]){
  const alternating=[kick,snare,hat,kick,snare,hat].map((amps,i)=>[i*.06,amps]);
  assert.deepEqual(strokes(hz,alternating).map(s=>s.lane),[0,1,2,0,1,2]);
  const roll=[0,.065,.13,.195].map(at=>[at,kick]);
  assert.deepEqual(strokes(hz,roll).map(s=>s.lane),[0,0,0,0]);
 }
});

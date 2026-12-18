import test from 'node:test';
import assert from 'node:assert/strict';
import {inputDirector} from '../director/device.mjs';
import {arrangeWindow} from '../director/device-plan.mjs';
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
 assert.notEqual(plan.cue.figure,'tail');
 assert.notEqual(plan.cue.role,'outro');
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

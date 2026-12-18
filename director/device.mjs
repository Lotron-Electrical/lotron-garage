import {listener} from './device-listen.mjs?v=43';
import {liveStage} from './device-stage.mjs?v=43';

// One in-flight job, one bounded history, no song files or network service.
// Leave the renderer on the capture clock even on a slow analysis pass.
export function inputDirector(rate,request){
 const ring=new Float32Array(Math.round(rate*20));
 let features,stage,at,count,next,heard,epoch=0,busy=false,last=0,passes=0;
 function reset(){
  features=listener(rate);stage=liveStage();ring.fill(0);
  epoch++;at=count=passes=0;heard=-Infinity;next=rate*1.2;
 }
 reset();
 function process({end,samples}){
  if(end-last>.3&&count)reset();
  last=end;
  const input=features.read(samples,end);
  if(input.audible)heard=end;
  if(!Number.isFinite(heard))return;
  if(end-heard>1.8){reset();return}
  const n=Math.min(ring.length-at,samples.length);
  ring.set(samples.subarray(0,n),at);
  if(n<samples.length)ring.set(samples.subarray(n),0);
  at=(at+samples.length)%ring.length;
  count+=samples.length;
  stage.feed(input);
  if(count<next||busy||!input.audible)return;
  busy=true;
  const copy=new Float32Array(Math.min(count,ring.length));
  if(count<=ring.length)copy.set(ring.subarray(0,count));
  else{copy.set(ring.subarray(at));copy.set(ring.subarray(0,at),ring.length-at)}
  next=count<rate*3?rate*4:count+rate*4;
  request({epoch,end,rate,samples:copy});
 }
 function accept(message){
  busy=false;
  if(message.epoch!==epoch)return;
  if(message.error)throw Error(message.error);
  stage.offer(message.plan);passes++;
 }
 function status(){
  const s=stage.info();
  if(last-heard>.3)return 'Director Live · Waiting for sound';
  if(!s.layout)return 'Director Live · Hearing the first phrase';
  return 'Director Live · '+s.layout;
 }
 function frame(t){
  if(count&&t-last>1.8)reset();
  stage.frame(t);
 }
 return {cue:true,process,accept,status,reset,frame,
  pix:(u,v,x,z,out)=>stage.pix(u,v,x,z,out),info:()=>({...stage.info(),passes})};
}

export async function deviceDirector(ac,source,onFailure){
 await ac.audioWorklet.addModule(new URL('./device-tap.mjs?v=43',import.meta.url));
 if(ac.state==='closed')return;
 const tap=new AudioWorkletNode(ac,'lotron-input',{numberOfInputs:1,numberOfOutputs:0,
  channelCount:1,channelCountMode:'explicit',channelInterpretation:'speakers'});
 const rate=ac.sampleRate/(ac.sampleRate>32000?2:1);
 const worker=new Worker(new URL('./device-plan.mjs?v=43',import.meta.url),{type:'module'});
 let stopped=false;
 const live=inputDirector(rate,job=>worker.postMessage(job,[job.samples.buffer]));
 function destroy(){
  if(stopped)return;
  stopped=true;
  worker.terminate();tap.port.close();tap.disconnect();
  try{source.disconnect(tap)}catch{}
  live.reset();
 }
 function fail(error){
  if(stopped)return;
  destroy();onFailure(error);
 }
 function receive(fn){
  return ({data})=>{if(!stopped)try{fn(data)}catch(error){fail(error)}};
 }
 worker.onmessage=receive(live.accept);
 worker.onerror=worker.onmessageerror=tap.onprocessorerror=fail;
 tap.port.onmessage=receive(live.process);
 try{source.connect(tap)}catch(error){destroy();throw error}
 // Expose the normal ceiling interface only. A live input has no seek bar.
 function frame(t){
  try{live.frame(t)}catch(error){fail(error)}
 }
 function pix(u,v,x,z,out){
  try{live.pix(u,v,x,z,out)}
  catch(error){out.setRGB(0,0,0);fail(error)}
 }
 return {cue:true,frame,pix,status:live.status,info:live.info,destroy};
}

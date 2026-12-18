import {listener} from './device-listen.mjs?v=44';
import {liveStage} from './device-stage.mjs?v=44';
import {scoreClock} from './score-clock.mjs?v=44.1';
import {capturePass} from './pass-capture.mjs?v=44';
import {direct} from './director.mjs?v=44';

// One in-flight job, one bounded history, no song files or network service.
// Leave the renderer on the capture clock even on a slow analysis pass.
export function inputDirector(rate,request,reference=null,collect=null){
 let sync=null,position=null,player=null,source=null;
 function follow(ref){
  sync=ref&&scoreClock(ref.song,rate);
  player=ref?.show;source=ref?.source;position=null;
 }
 follow(reference);
 const ring=new Float32Array(Math.round(rate*20));
 let features,stage,at,count,next,heard,epoch=0,busy=false,last=0,passes=0;
 function reset(){
  sync?.reset();position=null;
  features=listener(rate);stage=liveStage();ring.fill(0);
  epoch++;at=count=passes=0;heard=-Infinity;next=rate*1.2;
 }
 reset();
 function process(block){
  const {end,samples}=block;
  if(end-last>.3&&count){collect?.discard();reset()}
  last=end;
  sync?.feed(block);
  const input=features.read(samples,end);
  collect?.feed(block,input.audible,sync?.position(end)!=null);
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
  collect?.measure(message.plan);
  stage.offer(message.plan);passes++;
 }
 function completed({song,prepared,error}){
  if(error)throw Error(error);
  if(position!=null)return;
  follow({song,show:direct(null,0,song,prepared),source:'pass'});
  // The music might have restarted during compilation. Establish the
  // current cursor from recent input without replaying its light cues.
  const n=Math.min(count,Math.floor(3*rate/256)*256);
  for(let i=n;i>0;i-=256){
   const start=(at-i+ring.length)%ring.length;
   let samples=ring.subarray(start,start+256);
   if(samples.length<256){
    const whole=new Float32Array(256);
    whole.set(samples);whole.set(ring.subarray(0,256-samples.length),samples.length);samples=whole;
   }
   sync.feed({samples,end:last-(i-256)/rate});
  }
 }
 function status(){
  const s=stage.info();
  if(last-heard>.3)return source==='pass'?'Director · Ready for replay':'Director Live · Waiting for sound';
  if(position!=null)return source==='file'?'Director · Synced to Song':'Director · Synced to last pass';
  if(!s.layout)return 'Director Live · Hearing the first phrase';
  return 'Director Live · '+s.layout;
 }
 function frame(t){
  if(count&&t-last>1.8){collect?.discard();reset()}
  position=sync?.position(t)??null;
  if(position!=null)player.frame(position);
  else stage.frame(t);
 }
 return {cue:true,process,accept,status,reset,frame,completed,
  pix:(u,v,x,z,out)=>(position!=null?player:stage).pix(u,v,x,z,out),
  info:()=>({...stage.info(),passes,position,locked:position!=null,source})};
}

export async function deviceDirector(ac,source,onFailure,reference){
 await ac.audioWorklet.addModule(new URL('./device-tap.mjs?v=44',import.meta.url));
 if(ac.state==='closed')return;
 const tap=new AudioWorkletNode(ac,'lotron-input',{numberOfInputs:1,numberOfOutputs:0,
  channelCount:2,channelCountMode:'explicit',channelInterpretation:'speakers'});
 const rate=ac.sampleRate/(ac.sampleRate>32000?2:1);
 const worker=new Worker(new URL('./device-plan.mjs?v=44',import.meta.url),{type:'module'});
 let stopped=false,passWorker=null;
 const collect=capturePass(rate,job=>{
  if(!passWorker){
   passWorker=new Worker(new URL('./pass.mjs?v=44',import.meta.url),{type:'module'});
   passWorker.onmessage=receive(live.completed);
   passWorker.onerror=passWorker.onmessageerror=fail;
  }
  passWorker.postMessage(job,job.samples?[job.samples.buffer,job.side.buffer]:[]);
 });
 const live=inputDirector(rate,job=>worker.postMessage(job,[job.samples.buffer]),reference,collect);
 function destroy(){
  if(stopped)return;
  stopped=true;
  worker.terminate();passWorker?.terminate();tap.port.close();tap.disconnect();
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

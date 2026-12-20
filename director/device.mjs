import {listener} from './device-listen.mjs?v=48';
import {predictor} from './beat.mjs?v=48';
import {liveStage} from './device-stage.mjs?v=49';
import {scoreClock} from './score-clock.mjs?v=47';
import {capturePass} from './pass-capture.mjs?v=44';
import {direct} from './director.mjs?v=49';

// One in-flight job, one bounded history, no song files or network service.
// Leave the renderer on the capture clock even on a slow analysis pass.
// `timing` holds what the page can know about delay, in seconds: how long sound takes to arrive here (capture), how long a
// frame takes to reach the eye (screen), and how long the speakers hold the sound back (speaker).
export const RISE=.008,HEAR=.011;     // a stroke is half way up 8 ms after it starts; the detector dates a hit 11 ms late
export const CAPTURE=.062;            // from the computer's sound to this page: measured with tests/live_page.py
export function leadOf({capture=0,screen=0,speaker=0}={}){return Math.max(0,Math.min(.22,capture+screen+RISE+HEAR-speaker))}
export function inputDirector(rate,request,reference=null,collect=null,timing={}){
 const beat=predictor(256/rate,{lead:leadOf(timing)});
 let recent=null,alias=null,section=0,phrase=0,owed=-9,scene=0,glow={low:0,high:0,top:.01,up:false,held:null,at:0,ups:[-9,-9,-9]},pulses=[-9,-9,-9],level=1,levelAt=0,struck=-9,force=0,lift=1,crest=.08;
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
  beat.reset();recent=alias=null;section=phrase=0;owed=-9;scene=0;level=1;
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
  hear(input);
  if(count<next||busy||!input.audible)return;
  busy=true;
  const copy=new Float32Array(Math.min(count,ring.length));
  if(count<=ring.length)copy.set(ring.subarray(0,count));
  else{copy.set(ring.subarray(at));copy.set(ring.subarray(0,at),ring.length-at)}
  next=count<rate*3?rate*4:count+rate*4;
  request({epoch,end,rate,samples:copy});
 }
 // Light the strikes that are about to sound, then only those heard strikes that nobody saw coming.
 function call(t){
  if(!recent||t-recent.t>.12)return;
  for(const e of beat.ahead(t)){
   const at=Math.min(t,Math.max(e.at,recent.t)),note=e.l===3;
   if(e.l<2)pulse(at,e.v,e.drop);
   if(note)alias={heard:null,pitch:e.p,at};
   // the hop before it may be dead silence; the strike itself will not be
   stage.feed({...recent,audible:true,t:at,early:beat.lead,hits:note?[]:[[e.l,e.v]],note:note?[e.p,e.v]:null,
    attack:note?at:null,sustain:null,turn:turning(at)});
  }
 }
 // A new section or eight bar phrase is due. True on each strike until the stage changes scene, for two bars at most.
 function turning(t){
  const s=beat.state(t),now0=stage.info().changes;if(!s.locked)return false;
  if(now0!==scene){scene=now0;owed=-9}                                    // the stage took it
  const now=Math.floor(s.since/32+.02);
  if(s.count!==section||now!==phrase){section=s.count;phrase=now;owed=t}
  return t-owed<8*s.per;                                                   // until it is taken, or two bars have gone
 }
 // The room's own pulse. Never more than three in any second, however fast the drums are (photosensitivity).
 function pulse(t,v,drop){
  if(t<struck-1)pulses.fill(struck=-9);                                    // the sound's clock started again
  const s=beat.state(t);
  if(!drop&&(t-struck<.2||s.build>.5&&s.toNext>0&&s.toNext*s.per<1.1)||t-pulses[0]<1.03)return;   // a roll leaves the flashes for the drop
  pulses.push(struck=t);pulses.shift();force=v;
 }
 function hear(input){
  const lit=beat.feed(input);
  recent=input;
  let {hits,note,attack,sustain}=input;
  if(hits.length&&lit.includes(true))hits=hits.filter((_,i)=>!lit[i]);
  if(note&&lit.note){if(alias?.pitch===note[0])alias.heard=sustain?.at??attack;note=null}
  // a called note keeps ringing for as long as the real one does
  if(sustain&&alias?.heard===sustain.at)sustain={...sustain,at:alias.at};
  if(hits!==input.hits||note!==input.note||sustain!==input.sustain)input={...input,hits,note,sustain};
  const drum=hits.find(([l])=>l<2);
  if(drum){pulse(input.t,drum[1]);input={...input,turn:turning(input.t)}}
  stage.feed(input);
  call(input.t);
 }
 // Sections set the size of the light: quiet parts sit back, a build climbs, the room holds its breath for half a beat
 // before the drop, and the drop has full power.
 function shape(t){
  const s=beat.state(t),dt=Math.max(0,Math.min(.1,t-levelAt));levelAt=t;
  let want=1;
  if(s.locked){
   want={intro:.78,groove:.92,break:.7,build:.62+.3*s.build,drop:1}[s.section];
   // the beat itself is always known, so the room leans on it even where the drums never repeat
   if(s.per>=.335)want*=.9+.1*Math.exp(-5*(((s.beat%1)+1)%1));
   if(s.build>.5&&s.toNext>0&&s.toNext<.5)want=.04;
  }
  const quick=want>level?.05:want<.1?.06:.5;
  level+=(want-level)*(1-Math.exp(-dt/quick));
  // Every drum lifts whatever figure is on the ceiling, so a kick shows even when the drawing belongs to the melody.
  const age=t-struck;
  // A figure that barely lights the room is turned up while the drums play, slowly enough never to be seen moving.
  const mean=stage.mean();
  if(mean>0)crest=Math.max(mean/lift,crest*Math.exp(-dt/1.5));
  const need=s.locked&&['groove','drop'].includes(s.section)?Math.max(1,Math.min(6,.085/Math.max(.004,crest))):1;
  lift+=(need-lift)*(1-Math.exp(-dt/(need<lift?.08:.7)));    // down at once, so a bright scene never enters turned up
  return lift*(s.locked&&age>=0?level*(.7+.3*force*Math.exp(-age/.12)):level);
 }
 function accept(message){
  busy=false;
  if(message.epoch!==epoch)return;
  if(message.error)throw Error(message.error);
  collect?.measure(message.plan);
  const plan=message.plan,s=beat.state(last);
  if(plan&&s.locked){
   if(plan.metered)beat.hint(plan.downbeat+HEAR);
   // The tracker has followed the whole performance. Its beat outranks one window's.
   const ratio=[.5,1,2].find(m=>Math.abs(plan.per/(s.per*m)-1)<.03);
   if(ratio){plan.per=s.per*ratio;plan.downbeat=s.downbeat;plan.lead=beat.lead}   // the drawing moves with the lights, `lead` ahead of the sound
  }
  stage.offer(plan);passes++;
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
  if(position!=null)player.frame(position+Math.max(0,beat.lead-RISE-HEAR));
  else{call(t);stage.frame(t,shape(t));calm(t)}
 }
 // Never more than three flashes of the whole ceiling in any second, whatever is being drawn (photosensitivity). A flash is a
 // rise of a ninth of the bright level: well under what the eye counts, so no real one is missed. A fourth is held under that until it has died away, a new drum has room, or a second has gone.
 // The last second of a build keeps its flashes for the drop.
 function calm(t){
  const m=stage.peek(),g=glow,s=beat.state(t),full=t-g.ups[0]<1.03||s.build>.5&&s.toNext>0&&s.toNext*s.per<1.1;
  if(t<g.at-1)g.ups.fill(-9);
  g.top=Math.max(m,g.top*Math.exp(-Math.max(0,t-g.at)/6));g.at=t;
  const cap=g.low+.10*g.top;
  if(g.held!=null){
   if(m<=cap||!full&&(struck>g.held||t-g.held>1))g.held=null;
   else{stage.dim(cap/m);return}
  }
  if(g.up){g.high=Math.max(g.high,m);if(m<g.high-.11*g.top){g.up=false;g.low=m}return}
  g.low=Math.min(g.low,m);
  if(m<=g.low+.11*g.top)return;
  if(full){g.held=t;stage.dim(cap/m);return}
  g.up=true;g.high=m;g.ups.push(t);g.ups.shift();
 }
 return {cue:true,process,accept,status,reset,frame,completed,beat:t=>beat.state(t),pulse:t=>t<struck?0:force*Math.exp(-(t-struck)/.12),
  set timing(v){beat.lead=leadOf(v)},get lead(){return beat.lead},
  pix:(u,v,x,z,out)=>(position!=null?player:stage).pix(u,v,x,z,out),
  info:()=>({...stage.info(),passes,lead:beat.lead,position,locked:position!=null,source})};
}

async function tapOf(ac){
 await ac.audioWorklet.addModule(new URL('./device-tap.mjs?v=44',import.meta.url));
 if(ac.state==='closed')return;
 return new AudioWorkletNode(ac,'lotron-input',{numberOfInputs:1,numberOfOutputs:0,
  channelCount:2,channelCountMode:'explicit',channelInterpretation:'speakers'});
}
// The microphone keeps its own looks and borrows the beat: tempo, place in the bar and section, with no planner and no drawing.
// About 1.5 % of a desktop core; work arrives in fixed 12 ms blocks whatever the frame rate.
export async function micBeat(ac,source){
 const tap=await tapOf(ac);if(!tap)return;
 const rate=ac.sampleRate/(ac.sampleRate>32000?2:1),ears=listener(rate);
 const beat=predictor(256/rate,{lead:leadOf({capture:.03,screen:.025})-RISE});
 let sound=-Infinity;
 function destroy(){beat.reset();tap.port.onmessage=null;tap.port.close();tap.disconnect();try{source.disconnect(tap)}catch{}}
 tap.port.onmessage=({data:{samples,end}})=>{
  try{
   const input=ears.read(samples,end);
   if(input.audible)sound=end;else if(end-sound>1.8&&beat.state(end).locked)beat.reset();
   beat.feed(input);
  }catch(error){console.warn('Mic beat',error);destroy()}                   // the page's own mic clock carries on
 };
 source.connect(tap);
 return {state:t=>beat.state(t),destroy};
}
export async function deviceDirector(ac,source,onFailure,reference){
 const tap=await tapOf(ac);if(!tap)return;
 const rate=ac.sampleRate/(ac.sampleRate>32000?2:1);
 const worker=new Worker(new URL('./device-plan.mjs?v=49',import.meta.url),{type:'module'});
 let stopped=false,passWorker=null;
 const collect=capturePass(rate,job=>{
  if(!passWorker){
   passWorker=new Worker(new URL('./pass.mjs?v=49',import.meta.url),{type:'module'});
   passWorker.onmessage=receive(live.completed);
   passWorker.onerror=passWorker.onmessageerror=fail;
  }
  passWorker.postMessage(job,job.samples?[job.samples.buffer,job.side.buffer]:[]);
 });
 const live=inputDirector(rate,job=>worker.postMessage(job,[job.samples.buffer]),reference,collect,{capture:CAPTURE,screen:.025});
 // The page can read two of its delays: how long a frame takes here, and how long the speakers hold sound back.
 let shown=0,pace=1/60,checked=0;
 function measure(t){
  const now=performance.now()/1000,d=now-shown;shown=now;
  if(d>.004&&d<.2)pace+=(d-pace)*.05;
  if(t-checked>1){checked=t;live.timing={capture:CAPTURE,screen:Math.min(.07,.008+pace),speaker:Math.min(.3,ac.outputLatency||0)}}
 }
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
  try{measure(t);live.frame(t)}catch(error){fail(error)}
 }
 function pix(u,v,x,z,out){
  try{live.pix(u,v,x,z,out)}
  catch(error){out.setRGB(0,0,0);fail(error)}
 }
 return {cue:true,frame,pix,status:live.status,info:live.info,destroy};
}

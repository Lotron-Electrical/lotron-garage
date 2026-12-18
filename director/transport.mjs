// Play the very same PCM that was analysed. A source is one-shot, so each
// seek or resume has its own context start time and recording offset.
function outputTime(ac,rendered){
 const stamp=ac.getOutputTimestamp?.();
 if(stamp?.performanceTime>0&&Number.isFinite(stamp.contextTime)){
  const elapsed=(performance.now()-stamp.performanceTime)/1000;
  return Math.min(rendered,stamp.contextTime+elapsed);
 }
 // Some devices report a zero timestamp until the first sample arrives.
 return rendered-(ac.baseLatency||0)-(ac.outputLatency||0);
}

export function recordingTransport(ac,destination,buffer,onEnded){
 const duration=buffer.duration;
 let position=0,active=null,paused=true,destroyed=false,revision=0;

 function presentationTime(){
  if(!active||ac.state!=='running')return position;
  const rendered=ac.currentTime;
  if(rendered===active.rendered)return position;
  active.rendered=rendered;
  const t=active.offset+(outputTime(ac,rendered)-active.start);
  position=Math.max(position,Math.min(duration,t));
  return position;
 }

 function detach(){
  const old=active;
  active=null;
  if(!old)return;
  clearTimeout(old.tail);
  if(old.resume)ac.removeEventListener('statechange',old.resume);
  if(old.node){
   old.node.onended=null;
   old.node.stop();
   old.node.disconnect();
  }
 }

 function start(){
  const node=ac.createBufferSource();
  node.buffer=buffer;
  node.connect(destination);
  const run={node,offset:position,start:ac.currentTime};
  active=run;
  node.onended=()=>{
   if(active!==run)return;
   node.onended=null;
   node.disconnect();
   run.node=null;
   // The graph has rendered the final sample. Give the output device
   // time to present it before the caller closes the context.
   const finish=()=>{
    if(active!==run)return;
    // The OS can suspend audio after the last render quantum but before
    // it reaches the speakers. Wait for the device, without polling.
    if(ac.state!=='running'&&ac.state!=='closed'&&ac.addEventListener){
     run.resume=()=>{
      if(active!==run||ac.state!=='running'&&ac.state!=='closed')return;
      ac.removeEventListener('statechange',run.resume);
      run.resume=null;
      waitForOutput();
     };
     ac.addEventListener('statechange',run.resume);
     return;
    }
    active=null;paused=true;position=duration;
    onEnded?.();
   };
   function waitForOutput(){
    const remaining=duration-presentationTime();
    if(ac.state==='running'&&remaining>0)run.tail=setTimeout(finish,Math.ceil(remaining*1000));
    else finish();
   }
   waitForOutput();
  };
  try{node.start(run.start,run.offset)}
  catch(error){active=null;paused=true;node.onended=null;node.disconnect();throw error}
 }

 return {
  duration,
  get playbackRate(){return 1},
  get paused(){return paused},
  get seeking(){return false},
  get currentTime(){return presentationTime()},
  set currentTime(seconds){
   if(destroyed||!Number.isFinite(seconds))return;
   detach();
   position=Math.max(0,Math.min(duration,seconds));
   if(!paused)start();
  },
  presentationTime,
  async play(){
   if(destroyed)return;
   const ticket=revision;
   if(ac.state!=='running')await ac.resume();
   if(ticket!==revision||destroyed||!paused)return;
   if(position>=duration)position=0;
   start();
   paused=false;
  },
  pause(){
   revision++;
   if(paused)return;
   presentationTime();
   paused=true;
   detach();
  },
  destroy(){
   destroyed=true;
   paused=true;
   detach();
   buffer=null;
  }
 };
}

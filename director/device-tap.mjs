// An input-only graph. Never send captured sound back to the speakers.
// Match the recording analyser's first decimation (44.1 -> 22.05 kHz).
class Capture extends AudioWorkletProcessor{
 constructor(){
  super();
  this.size=sampleRate>32000?2:1;
  this.buffer=new Float32Array(256);
  this.n=0;
 }
 process([input]){
  const x=input[0];
  if(!x)return true;
  for(let i=0;i<x.length;i+=this.size){
   this.buffer[this.n++]=this.size===2?(x[i]+x[i+1])*.5:x[i];
   if(this.n===this.buffer.length){
    const end=(currentFrame+i+this.size)/sampleRate;
    this.port.postMessage({end,samples:this.buffer},[this.buffer.buffer]);
    this.buffer=new Float32Array(256);this.n=0;
   }
  }
  return true;
 }
}
registerProcessor('lotron-input',Capture);

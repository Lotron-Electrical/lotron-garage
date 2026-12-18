// An input-only graph. Never send captured sound back to the speakers.
// Match the recording analyser's first decimation (44.1 -> 22.05 kHz).
class Capture extends AudioWorkletProcessor{
 constructor(){
  super();
  this.size=sampleRate>32000?2:1;
  this.buffer=new Float32Array(256);
  this.side=new Float32Array(256);
  this.n=0;
 }
 process([input]){
  const x=input[0],y=input[1]??x;
  if(!x)return true;
  for(let i=0;i<x.length;i+=this.size){
   const left=this.size===2?(x[i]+x[i+1])*.5:x[i];
   const right=this.size===2?(y[i]+y[i+1])*.5:y[i];
   this.buffer[this.n]=(left+right)*.5;
   this.side[this.n++]=(left-right)*.5;
   if(this.n===this.buffer.length){
    const end=(currentFrame+i+this.size)/sampleRate;
    this.port.postMessage({end,samples:this.buffer,side:this.side},[this.buffer.buffer,this.side.buffer]);
    this.buffer=new Float32Array(256);this.side=new Float32Array(256);this.n=0;
   }
  }
  return true;
 }
}
registerProcessor('lotron-input',Capture);

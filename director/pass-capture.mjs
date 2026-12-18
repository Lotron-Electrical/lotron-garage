// A repeated opening can be a verse returning in the middle of the song.
// Only a sustained audio gap closes a pass. Keep the tail until that gap
// is confirmed and send everything earlier for incremental measurement.
export function capturePass(rate,send){
 const chunk=512*11*16;
 const mid=new Float32Array(chunk*3),side=new Float32Array(mid.length);
 let used=0,sent=0,begin=0,heard=0,skip=false,edges=[];
 function clear(){
  used=sent=0;begin=heard=0;skip=false;edges=[];
  mid.fill(0);side.fill(0);
 }
 function flush(n,close){
  const message={samples:mid.slice(0,n),side:side.slice(0,n),rate,close};
  if(close)message.edges=edges;
  send(message);
  sent+=n;used-=n;
  mid.copyWithin(0,n);side.copyWithin(0,n);
 }
 function discard(){
  if(sent)send({discard:true});
  clear();
 }
 function close(t){
  const n=Math.round((t-begin)*rate)-sent;
  if(skip||t-begin<8||n<0||n>used)return discard();
  flush(n,true);clear();
 }
 function measure(plan){
  if(skip||!used)return;
  const origin=plan.end-plan.duration-begin;
  for(const e of plan.edges){
   const anchor=e.anchor+origin;
   if(anchor>=0&&!edges.some(p=>Math.abs(p.anchor-anchor)<.008&&p.pitch===e.pitch))
    edges.push({...e,anchor,at:e.at+origin});
  }
 }
 function feed(block,audible,locked){
  const {end,samples}=block;
  if(locked){
   if(!skip)discard();
   skip=true;heard=end;return;
  }
  if(skip){
   if(end-heard>1.8)clear();
   return;
  }
  if(audible)heard=end;
  if(!used&&!audible)return;
  if(!used)begin=end-samples.length/rate;
  if(end-heard>1.8){close(heard);return}
  if(end-begin>600){discard();skip=true;heard=end;return}
  if(used+samples.length>mid.length)flush(chunk,false);
  mid.set(samples,used);
  if(block.side)side.set(block.side,used);
  used+=samples.length;
 }
 return {feed,measure,discard};
}

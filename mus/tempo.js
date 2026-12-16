// Search for recurring bar lengths, then resolve half/double time with the
// strength of each subdivision. A strong fifth harmonic can fool a beat comb.
export function meter({F,spectrum:{FL}}){
 const n=FL[0].length;
 const lanes=FL.map(v=>{
  const m=v.reduce((a,b)=>a+b,0)/n;
  const x=Float32Array.from(v,y=>Math.sqrt(Math.min(10,y/(m+1e-8))));
  const avg=x.reduce((a,b)=>a+b,0)/n;
  return x.map(y=>y-avg);
 });
 const ac=[0];
 for(let j=1;j<=Math.ceil(8*F)+2;j++){
  let sum=0;
  for(const x of lanes){
   let a=0,b=0;
   for(let i=j;i<n;i++){a+=x[i]*x[i-j];b+=x[i]**2}
   sum+=a/(b+.001);
  }
  ac.push(sum/lanes.length);
 }
 function val(q){
  let i=Math.round(q),a=ac[i-1],b=ac[i],c=ac[i+1],d=q-i;
  return b+.5*d*(c-a+d*(a+c-2*b));
 }
 const score=x=>(val(x*4)*2+val(x*8)+val(x*2)+val(x)+val(x*.5)*.5+val(x*1.5)*.5)*Math.exp(-.24*Math.log2(x/F*2)**2)/6;
 let best=-1,period=0;
 for(let bpm=65;bpm<=185;bpm+=.025){
  const p=60*F/bpm,v=score(p);
  if(v>best){period=p;best=v}
 }
 return [60*F/period,best,score];
}

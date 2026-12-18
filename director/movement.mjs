// A sustained sound still has a shape. Follow the slow change in
// level, spectral balance and pitch concentration, measured relative
// to the instant the note settled. A constant tone gives zero movement.
const {max,min,abs,round,sqrt,floor,tanh,log}=Math;
function average(a,r){
 const out=new Float32Array(a.length),sum=new Float64Array(a.length+1);
 for(let i=0;i<a.length;i++)sum[i+1]=sum[i]+a[i];
 for(let i=0;i<a.length;i++){
  const left=max(0,i-r),right=min(a.length,i+r+1);
  out[i]=(sum[right]-sum[left])/(right-left);
 }
 return out;
}
export function sustainControl(song){
 const {F,spectrum:{E,tonal}}=song;
 const n=tonal.length;
 const power=new Float32Array(n),balance=new Float32Array(n);
 for(let i=0;i<n;i++){
  let sum=0,centroid=0;
  for(let j=0;j<E.length;j++){
   const p=sqrt(E[j][i]);sum+=p;centroid+=p*j;
  }
  power[i]=log(1e-5+sum);
  balance[i]=centroid/(sum+1e-5);
 }
 const span=max(2,round(F*min(.16,.27*song.per)));
 const level=average(average(power,span),span);
 const tilt=average(average(balance,span),span);
 const pitch=average(average(tonal,span),span);
 function get(v,t){
  const x=max(0,min(n-1,t*F-1)),i=floor(x);
  return v[i]+(v[min(n-1,i+1)]-v[i])*(x-i);
 }
 return (start,t)=>{
  const d=(v)=>get(v,t)-get(v,start);
  const swell=tanh(1.08*d(level)),open=tanh(1.72*d(tilt)),focus=tanh(8*d(pitch));
  return {swell,open,focus};
 };
}

// A short exposure of the LED output lets a lit edge travel from lamp to
// lamp. No future frames enter a sample. A separate leading edge carries
// measured attacks on the first available frame. History is indexed by
// audio time, so a seek and ordinary playback evaluate exactly the same.
export function exposure(player,s){
 const c=s.composition;
 const weight=c.restWeight;
 if(weight<1e-6)return player;
 const W=44,H=34,N=W*H*3,rate=48;
 const planes=Array.from({length:9},()=>({i:-999,value:new Float32Array(N)}));
 const rgb=[0,0,0],field=new Float32Array(N);
 let raw=true,lastTime=-Infinity;
 function sample(i,t,instant){
  const p=planes[instant?8:((i%8)+8)%8];
  if(!instant&&p.i===i)return p;
  p.i=i;
  if(t<0){p.value.fill(0);p.energy=0;return p}
  player.frame(t);
  let j=0,energy=0;
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
   player.add((x+.5)/22-1,(y+.5)/17-1,rgb);
   let light=0;
   for(let k=0;k<3;k++){
    const v=rgb[k];const u=sqrt(v/(v+.44));
    p.value[j++]=u;light+=u;
   }
   energy+=light;
  }
  p.energy=energy;
  return p;
 }
 function frame(t){
  if(t<=lastTime)for(const p of planes)p.i=-999;
  lastTime=t;
  // A single spectral texture already has one continuous envelope.
  // Don't delay a pitched run, or carry a previous light across silence.
  raw=c.textures.some(a=>a.start<=t&&t<a.end+.18)||
     s.silences.some(([a,b])=>a<=t&&t<b) || t>=s.endOfMusic;
  if(raw){player.frame(t);return}
  const base=floor(t*rate+.0000001),fraction=t*rate-base;
  const now=sample(base,t,fraction>1e-6);
  if(now.energy<.003){field.fill(0);return}
  const pulse=c.layers.findLast(a=>t>=a.start&&t<=a.end&&a.kind!=='held'&&a.kind!=='texture');
  const quick=pulse?.kind==='stabs'||pulse?.kind==='chime'||pulse?.notes[0]?.contour;
  const limit=quick?3.6:6.35;
  const rows=[],coeff=[];
  let total=0,energy=0;
  for(let k=0;k<7;k++){
   const dt=k+fraction;
   if(dt>=limit)break;
   if(dt<.000001)continue;
   const q=dt/limit;
   const v=q*(1-q)**2;
   const p=sample(base-k,(base-k)/rate,false);
   rows.push(p.value);
   coeff.push(v);total+=v;energy+=v*p.energy;
  }
  // Suppress rapid reversals of position. A newly lit point still
  // appears immediately, while the old geometry takes time to leave.
  const hard=c.development.continuous&&s.scenes.some(q=>q.cutIn&&t>=q.start&&t-q.start<s.per*.45);
  const direct=hard?1:1-weight*(quick?.68:.79);
  const normal=(1-direct)/total;
  const baseline=energy/total;
  const ratio=now.energy/max(3,baseline);
  // Keep the leading edge of a real transient on the current frame.
  // Change luminance, leaving the trajectory of every lamp untouched.
  const edge=c.accents?.findLast(e=>e[0]<=t);
  const attack=edge&&t-edge[0]<.09?edge[1]*(1-(t-edge[0])/.09)**2:0;
  const accent=1+weight*.24*attack+min(.34,max(0,ratio-1)*.43);
  for(let j=0;j<N;j++){
   let trail=0;
   for(let h=0;h<rows.length;h++)trail+=coeff[h]*rows[h][j];
   const v=now.value[j];
   const light=min(.998,v*direct+trail*normal*accent);
   field[j]=.44*light*light/(1-light*light);
  }
 }
 function add(x,y,out){
  if(raw)return player.add(x,y,out);
  const ix=max(0,min(43,round(21.5+x*22))),iy=max(0,min(33,round(16.5+y*17)));
  const j=(iy*W+ix)*3;
  out[0]=field[j];out[1]=field[j+1];out[2]=field[j+2];return out;
 }
 return {frame,add};
}

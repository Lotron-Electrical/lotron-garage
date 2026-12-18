// A pitched bed has to outlive attacks and keep its frequency through
// several beats. Use individual partials, not the most prominent note,
// so an independent melody cannot steer or restart the background.
import {bedDesign,drawing} from './bed-geometry.mjs?v=45';
const {abs,round,max,min,exp,sin,cos,PI}=Math;
const clip=u=>min(1,max(0,u)),ease=u=>clip(u)**2*(3-2*clip(u));
const bell=u=>abs(u)>=1?0:(1-u*u)**2;
export function detectBeds(frames,f,per,regions){
 const runs=[],beds=[],span=max(1.55,per*3.5);
 const window=round(f*span),bridge=round(f*min(.22,.4*per));
 for(const r of regions){
  if(r.played)continue;
  const old=runs.at(-1);
  if(old&&abs(old.end-r.start)<.001&&old.high===r.high)old.end=r.end;
  else runs.push({start:r.start,end:r.end,high:r.high});
 }
 for(const r of runs){
  const a=round(r.start*f),b=min(frames.length,round(r.end*f)),ridges=[];
  if(b-a<window)continue;
  for(let p=40;p<=76;p++){
   let start=-1,end=-1,count=0,level=0;
   function flush(){
    if(start>=0&&end-start+1>=window&&count>=.72*(end-start+1))
     ridges.push({start:max(r.start,start/f),end:min(r.end,(end+1)/f),pitch:p,
       support:count/(end-start+1),level:level/count});
    start=-1;count=0;level=0;
   }
   for(let i=a;i<b;i++){
    const x=frames[i],v=x.sal[p]/max(x.top,.001);
    if(i>end+bridge+1&&start>=0)flush();
    if(v<.135||x.sal[p]<.12||(x.direct&&!x.direct[p]))continue;
    if(start<0)start=i;
    end=i;count++;level+=v;
   }
   flush();
  }
  ridges.sort((u,v)=>u.start-v.start||v.level-u.level);
  let d=null;
  for(const note of ridges){
   if(!d||note.start>d.end+bridge/f){
    d={start:note.start,end:note.end,high:r.high,notes:[]};beds.push(d);
   }
   d.end=max(d.end,note.end);d.notes.push(note);
  }
 }
 return beds;
}
// Audible articulations can light the edge of the petals. A competing
// overtone must never move the centre or reverse the rotation.
export function ornaments(d,layers){
 const line=layers.filter(l=>l.kind==='syllable'||l.kind==='held')
  .flatMap(l=>l.notes.flatMap(n=>[...new Set([n.at,...n.articulations||[]])]
   .filter(t=>t>=d.start&&t<d.end&&t<n.end).map(t=>({at:t,end:min(d.end,n.end),
    pitch:n.pitch,accent:l.kind==='syllable',v:n.v}))))
  .sort((a,b)=>a.at-b.at||Number(b.accent)-Number(a.accent));
 // A sung rhythm has its own inner facets. A sustained melodic line
 // uses the outer tips. Each has its own pitch map and lifetime.
 const out=[];
 for(const accent of [false,true]){
  const part=line.filter(n=>n.accent===accent),kept=[];
  for(const n of part){
   const old=kept.at(-1);
   if(old&&n.at-old.at<.085)continue;
   if(old)old.end=min(old.end,n.at);
   // Repeated notes, including replies, return to their own address.
   n.index=round((n.pitch-part[0].pitch)*d.order/12);
   kept.push(n);
  }
  out.push(...kept);
 }
 return out.sort((a,b)=>a.at-b.at);
}
// Integrate angular speed from the start of the sustained bed. A new
// phrase over the same chord answers in the opposite direction. The
// derivative crosses zero at the measured edge. Position never resets,
// even on a seek or when two entries are close together.
export function turningTime(d,t,per){
 let phase=t-d.start,sign=1;
 const points=d.entrances;
 for(let j=0;j<points.length;j++){
  const edge=points[j];
  if(edge<=d.start||edge>=d.end)continue;
  const radius=min(.45*per,(edge-(points[j-1]??d.start))*.45,
    ((points[j+1]??d.end)-edge)*.45);
  const dt=t-edge;
  if(dt<=-radius)break;
  const u=dt>=radius?1:(dt+radius)/(2*radius);
  const integral=dt>=radius?dt:2*radius*u**3*(1-.5*u);
  phase-=2*sign*integral;
  sign=-sign;
 }
 return phase;
}
export function blossom(d,t,per,id){
 if(!d.notes.length)return {cover:0,paint(){}};
 const age=t-d.start;
 const cover=(d.entrances.includes(d.start)?1:ease(age/(per*1.6)))*ease((d.end-t)/(per*1.35));
 const plan=d.design??bedDesign(d,id);
 const {order,paths,ink,spin,squash,tilt,aperture,overlap}=plan;
 const step=2*PI/order,turn=id.phase+2*PI*turningTime(d,t,per)*spin/per;
 let sum=0,level=0,lower=0,upper=0;
 const fronts=[];
 for(const v of d.notes){
  const w=ease((t-v.start)/(per*2))*ease((v.end-t)/(per*2))*v.support;
  const angle=PI*(v.pitch-d.root)/6;
  sum+=w;level+=v.level*w;lower+=w*cos(angle);upper+=w*sin(angle);
  // A chord entry changes the outline as the wave passes through it.
  // Simultaneous partials reinforce one front instead of stacking flashes.
  if(t>=v.start&&t<v.start+5*per){
   fronts.push({r:1.66*(t-v.start)/(5*per)-.21,w:v.support});
  }
 }
 const spread=1-exp(-.42*sum);
 lower/=max(1,sum);upper/=max(1,sum);
 const bloom=.72+.2*ease(age/(per*6))+.12*spread;
 const strength=(d.high?.15:1)*(.57+.43*clip(level));
 const arrival=d.entrances.findLast(a=>a<=t);
 const heart=arrival==null||d.high?0:1-ease((t-arrival)/per);
 const edges=new Float32Array(order),inside=new Float32Array(order);
 if(!d.high)for(const v of d.figures){
  if(t<v.at||t>=v.end+.38*per)continue;
  const hit=1-ease((t-v.at)/(.53*per));
  const light=(.46+.54*v.v)*(1-ease((t-v.end)/(.38*per)));
  const j=((v.index%order)+order)%order;
  const lane=v.accent?inside:edges;
  lane[j]=max(lane[j],light*(.55+.63*hit));
 }
 const image=drawing();
 const point=(a,r)=>[cos(a)*r/squash,sin(a)*r];
 const hub=(aperture+.04*spread)*bloom;
 for(let j=0;j<order;j++){
  const p=paths[j],a=turn+step*(j+p.offset);
  const neck=p.anchor*bloom,rim=p.length*bloom*(1+.13*p.stretch*upper);
  const join=paths[(j+p.join+order)%order].anchor*bloom;
  const bend=(p.bend+.33*upper+.16*tilt*spread)*(order>=5?.55:1);
  const gap=min(.22,p.gap*(.87+.21*lower));
  const polar=(u,branch)=>{
   const z=p.rootward?sin(PI*u):u;
   const radial=z**(.7+.82*p.curve);
   // All endpoints that share a junction have the same bearing.
   // A crossing spans a neighbouring sector. A split encloses dark air.
   const into=p.rootward?ease((u-.5)*2)*p.join:0;
   const bow=bend*radial+(p.rootward?sin(2*PI*u)*gap:gap*sin(PI*u));
   const sweep=into+abs(into)*p.bridge;
   const ray=a+step*(sweep+bow+p.bias*radial*(1-radial)+branch*radial*(.48-.4*radial));
   const pin=neck+(join-neck)*abs(into);
   const r=pin+(rim-pin)*radial*(branch?.8:1);
   return point(ray,r);
  }
  const colour=p.degree===0?ink[0]:p.degree<6?ink[2]:ink[3];
  let prior=polar(0,0),branch=prior;
  const samples=p.rootward?18:10;
  for(let i=1;i<=samples;i++){
   const u=i/samples,z=p.rootward?sin(PI*u):u;
   const next=polar(u,0);
   let wave=0;
   for(const front of fronts)wave=max(wave,front.w*bell((z-front.r)/.29));
   const tip=edges[j]*ease((z-.63)/.37);
   const light=(.51+.31*z+.19*p.size)*(.78+.42*wave);
   const width=p.width*(.76+.35*z+.14*wave);
   image.span(prior,next,width,u>.5&&p.rootward?ink[1]:colour,
    strength*light+.62*tip,tip*(.64+.35*z));
   if(p.fork){
    const fork=polar(u,p.join<0?1:-1);
    image.span(branch,fork,.055,ink[3],strength*(.21+.32*wave));
    branch=fork;
   }
   prior=next;
  }
  // The voice lights a discrete inner facet. Its level never moves
  // the outer chord, even when it changes register or rhythm.
  const v=inside[j],corner=hub*(1+upper*.22*cos(a-turn));
  const start=point(a-step*(.13+.32*overlap),corner);
  const end=point(a+step*(.13+.32*overlap),corner);
  image.span(start,end,.073+.019*spread,ink[1],strength*(.82+.26*spread)+.72*v,.83*v);
  if(!d.high){
   const tip=point(a+step*(.08*lower+.11*upper),hub*(.36+.18*overlap));
   image.span([0,0],tip,.074+.016*heart,ink[2],strength*(1+.21*heart),heart*.91);
  }
 }
 return {cover,paint:image.paint};
}

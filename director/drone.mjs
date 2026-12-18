// A pitched bed has to outlive attacks and keep its frequency through
// several beats. Use individual partials, not the most prominent note,
// so an independent melody cannot steer or restart the background.
const {abs,round,max,min,exp,sin,cos,PI,hypot,atan2,sqrt}=Math;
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
 const age=t-d.start;
 const cover=(d.entrances.includes(d.start)?1:ease(age/(per*1.6)))*ease((d.end-t)/(per*1.35));
 const high=d.high;
 const n=d.order,angle=2*PI/n;
 let sum=0,body=0,upper=0,weight=0;
 for(const v of d.notes){
  const w=ease((t-v.start)/(per*2))*ease((v.end-t)/(per*2))*v.support;
  sum+=w;
  body+=w*cos(PI*(v.pitch-d.root)/6);
  upper+=w*sin(PI*(v.pitch-d.root)/6);
  weight+=w*v.level;
 }
 const space=body/max(1,sum),lift=upper/max(1,sum);
 const spread=1-exp(-.42*sum);
 const develop=ease(age/(per*12));
 const turn=id.phase+id.hand*2*PI*turningTime(d,t,per)/(per*(36+12*id.echo));
 const size=.67+.04*ease(age/(per*2))+.15*develop+.076*spread;
 const source=.55+.45*min(1,weight);
 const depth=.21+.05*id.hinge+.08*space;
 const inner=.33+.12*spread+.07*lift;
 const twist=(.18*id.turn+.19*lift+.09*space)*angle;
 const active=high?[]:d.figures.filter(v=>t>=v.at&&t<v.end+.38*per).map(v=>{
  const hit=1-ease((t-v.at)/(.53*per));
  const light=(.46+.54*v.v)*(1-ease((t-v.end)/(.38*per)));
  return {a:turn+(v.index+(v.accent?.5:0))*angle,level:light*(.55+.63*hit),hit,accent:v.accent};
 });
 const arrival=d.entrances.findLast(q=>q<=t);
 const heart=arrival==null||high?0:1-ease((t-arrival)/per);
 // A new held pitch sends colour through the spokes. One chord is
 // one front even when several of its partials enter close together.
 // There is no looping radial clock. Sustaining a chord simply turns it.
 const fronts=[];
 for(const v of d.notes){
  if(t<v.start||t-v.start>5*per)continue;
  const u=(t-v.start)/(5*per);
  fronts.push({r:1.72*u-.20,level:v.support});
 }
 if(!high){
  const bloom=.72+.28*ease(age/(per*6));
  const voices=d.voicing??.5,incline=d.bias??0;
  const length=bloom*(.81+.078*spread+.031*lift);
  const width=(.54+.16*space)*(.76+.22*voices);
  const pivot=.29+.041*lift+.04*spread;
  const curvature=twist*.44+(.26+.30*incline)*(1-voices)*id.hand;
  const power=.85+.15*source;
  // Broad colour with a sharp ridge reads as a tapered ray on the LED
  // grid. Leave dark space between rays rather than filling the panel.
  return {cover,paint(x,y,rgb){
   const X=x*(1.28-.16*voices),r=hypot(X,y),theta=atan2(y,X),q=theta-turn;
   const z=r/length;
   if(z>1.12)return;
   const spoke=cos(n*(q+curvature*(z-.65)));
   const alternate=.5+.5*cos(q*n*.5);
   const tooth=.5+.5*spoke;
   let wave=0;
   for(const v of fronts)wave=max(wave,v.level*bell((z-v.r)/.29));
   const ring=(pivot+(.043+.032*wave)*spoke+.028*wave)*bloom;
   const start=ease((r-ring+.085)/.23);
   const stop=(1-ease((z-.53-.34*tooth+.32*(1-voices)*alternate)/.22))*(1-ease((r-.87)/.09));
   const main=bell((1-spoke)/max(.09,width*(3.2-3.22*z+.5*wave)))*start*stop;
   const scarlet=bell((1+spoke)/max(.10,1.35-1.34*z))*start*(1-ease((z-.52-.11*space+.14*tooth)/.26))*voices;
   const cut=bell((z-.62-.08*spoke)/.25)*bell((spoke-.15)/.44);
   const iris=bell((r-ring-.157*bloom)/.11)*(.25+.44*wave);
   const veil=wave*wave*bell((spoke-.14)/.88)*start*stop;
   const shaft=bell((1-spoke)/.115)*start*stop;
   const core=(.084+.113*tooth+.032*space+.029*wave)*bloom;
   const corona=bell((r-ring)/.106);
   const eye=1-ease((r-core+.04)/.095);
   const pink=eye*(.75+.5*tooth);
   const rim=bell((r-ring+.017)/.065);
   const tips=bell((z-.80)/.20)*shaft*main;
   const flare=bell((r-.095)/.065)*(.38+.62*tooth);
   // Measured changes of harmony carry a cooler colour from the
   // centre outwards, without changing the width or position of rays.
   const lime=main*(1-.80*wave)*voices;
   const heat=scarlet*(.82+.16*wave);
   const blue=corona*(.68+.22*tooth);
   const white=heart*flare;
   let outer=0,innerLamp=0;
   for(const a of active){
    const arc=1-cos(theta-a.a);
    if(arc>.18)continue;
    const tip=bell(arc/(.064+.027*a.hit))*a.level;
    if(a.accent)innerLamp=max(innerLamp,tip*(1.1*corona+.67*rim));
    else outer=max(outer,tip*(.96*main+.57*tips));
   }
   rgb[0]+=power*(pink+.006*blue+.39*lime+.04*shaft+heat+.27*tips+.10*iris+.06*cut)+white+1.36*innerLamp+1.55*outer;
   rgb[1]+=power*(.004*pink+.14*blue+.25*rim+main*(.80+.17*wave)+.009*heat+.17*shaft+.18*veil)+.72*white+.47*innerLamp+.25*outer;
   rgb[2]+=power*(.26*pink+1.25*blue+.38*rim+.008*lime+(.83*wave*voices+1-voices)*main+.011*heat+.37*iris+.16*cut+.45*veil)+.34*white+.14*innerLamp+.78*outer;
  }};
 }
 // When the returning upper voice takes over, the held chord keeps
 // only a quiet indigo tracery. Leave the moving pearl unobstructed.
 const ink=.095;
 // Both rosettes share the same centre. A change of harmony moves the
 // crossings; a long unchanging note opens slowly while it turns.
 return {cover,paint(x,y,rgb){
  const X=x*22/17,r=hypot(X,y);
  if(r>1.06||r<.06)return;
  const theta=atan2(y,X),q=theta-turn;
  const petal=(1+cos(n*(q+twist*(r/size-1))))*.5;
  const petal2=(1-cos(n*(q-twist*(.92-r/size))))*.5;
  const rr=r/size;
  const outline=1-depth*(1-petal)*2;
  const lace=inner+(.22+.06*space)*petal2;
  const edge=bell((rr-outline)/(.082+.059*(1-abs(2*petal-1))));
  const braid=bell((rr-lace)/.085);
  const seed=bell((rr-(.182+.055*petal))/.066);
  const fillet=bell((rr-(outline-.135))/.053)*petal*petal;
  const blue=ink*source*(.55+.45*petal)*edge;
  const purple=ink*source*(.73*braid+.42*seed+.38*fillet);
  rgb[0]+=.20*blue+.57*purple;
  rgb[1]+=(.53+.23*space)*blue+.07*purple;
  rgb[2]+=blue+purple;
 }};
}

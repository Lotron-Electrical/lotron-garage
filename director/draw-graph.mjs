// A graph consists of junctions, open spans and (only where the music
// returns to a pitch) enclosed faces. No timeline is generated here.
// The host supplies a single anti-aliased tapered segment primitive.
const {min,max,abs,sin,cos,hypot,atan2,PI}=Math;
const tau=2*PI,clamp=x=>min(1,max(0,x));
const smooth=x=>clamp(x)**2*(3-2*clamp(x));
const blend=(a,b,u)=>a+(b-a)*u;
export function drawScore(mark,p,q,t,per,level){
 if(level<.004)return;
 const g=p.layout,d=g.design,m=d.motif;
 const onset=p.events.findLast(e=>e[0]<=t);
 const low=p.strikes.findLast(e=>e[0]<=t&&e[4]===0);
 const high=p.strikes.findLast(e=>e[0]<=t&&e[4]===1);
 const hold=p.sustains.find(e=>e.start<=t&&t<e.end);
 const note=onset?t-onset[0]:Infinity;
 const support=min(note,low?t-low[0]:Infinity,high?t-high[0]:Infinity);
 const duration=max(per,q.end-q.start),v=clamp((t-q.start)/duration);
 if(!m.nodes.length)return;
 const voice=hold?1:1-smooth((note/per-1.6)/1.7);
 const sounding=hold||d.support?.some(([a,b])=>a<=t&&t<b);
 const audible=sounding?1:1-smooth((support/per-1.7)/2);
 if(!audible)return;
 // Low attacks light the joints. Backbeats travel down the edges.
 // Neither can alter the angle or reset the phrase.
 const kick=low?low[1]*(1-smooth((t-low[0])/min(.31,per*.76))):0;
 const snare=high?high[1]*(1-smooth((t-high[0])/min(.27,per*.62))):0;
 const head=high?smooth((t-high[0])/(per*.52)):0;
 const apex=q.payoff,launch=q.swell?smooth((t-q.swell[0])/max(per,q.swell[2])):v;
 const intensity=level*(.68+.49*q.energy)*audible*(.86+.14*voice);
 const A=d.lead,B=d.answer,reach=d.reach*(apex?1.12:1);
 const breath=q.pressure?1-.25*smooth((t-q.start)/duration):q.close?1-.52*smooth(v):
  q.swell?.62+.38*launch:.88+.12*smooth(v);
 const turn=(d.statement%2?-1:1)*d.transport.turn;
 const steps=d.transport.tension;
 let tension=steps[0]?.[1]??0;
 for(let i=1;i<steps.length&&steps[i][0]<=v;i++)
  tension=blend(tension,steps[i][1],smooth((v-steps[i][0])*duration/(per*1.25)));
 const axis=m.axis+.21*g.shift*d.statement+turn*smooth(v)*(.43+d.overlap);
 const travel=.38+d.transport.spread;
 const grow=apex?.75+.25*smooth(launch*2):1;
 const extent=reach*breath*grow;
 const factor=min(1,.98/max(.1,extent));
 const folds=m.reflect?2:1;
 const strength=intensity*(m.order>3?.78:1);
 for(let sector=0;sector<m.order;sector++)for(let f=0;f<folds;f++){
  const side=f?-1:1;
  const angle=axis+sector*tau/m.order;
  const U=cos(angle),V=sin(angle);
  const nodes=m.nodes.map((n,i)=>{
   // A rest stretches a span. The pitch gradient decides which end
   // moves first. Phase returns never use a fresh random number.
   const progress=smooth((v-n.lag*m.stagger)/(1-m.stagger));
   const local=travel*(progress-.5);
   const dy=(n.tension-.5)*(tension-.5)*.48+.14*(n.u-.5)*d.resolution;
   const release=n.fork?.19*smooth(progress*1.5):0;
   const x=(n.x*(1+local*m.twist)+dy*n.y)*extent*side*factor;
   const y=(n.y*(1-.27*local)+local*(n.u-.5)*d.range+release)*extent*factor*(m.reverse?side:1);
   const near=onset?abs(((n.pitch+(d.transpose||0)-onset[2])%12+18)%12-6):12;
   const energy=near===0?voice*(1-smooth(note/per))*.85:0;
   return {x:x*U-y*V,y:y*U+x*V,alpha:angle+(m.reverse?1:side)*(n.tilt+local*(n.u-.5)),
    width:n.span*(.53+.39*extent)*(.92+.22*local),energy};
  });
  for(const e of m.links){
   const a=nodes[e.a],b=nodes[e.b],dx=b.x-a.x,dy=b.y-a.y;
   const span=hypot(dx,dy),ink=e.edge?B:A;
   if(span<.034)continue;
   const alpha=atan2(dy,dx),bend=e.bend*side*extent*(.51+.66*tension);
   const size=e.width*(.76+.21*d.depth)*(apex?1.04:.82);
   const width=min(size,.048+.18*span),glow=strength*e.weight;
   const phase=e.split?.32:.5;
   const stroke=(u,w,colour,power,heat)=>{
    const h=4*u*(1-u),slope=(4-8*u)*bend/span;
    mark(a.x+u*dx-h*dy*bend/span,a.y+u*dy+h*dx*bend/span,alpha+Math.atan(slope),
      span*w+.016,width,colour,power,heat,(b.energy-a.energy)*.3,
      m.aperture*Number(!e.split&&width>.09&&span>.34),0,m.bevel,bend*(2*w)**2);
   };
   if(e.split){stroke(.19,.19,ink,glow,0);stroke(.81,.19,B,glow,0)}
   else stroke(phase,.5,ink,glow,.3*(a.energy+b.energy));
   if(snare>.01)stroke(e.edge?1-head:head,.13,B,strength*snare*1.07,snare*.61);
  }
  if(apex||m.order===1&&d.overlap>.61)for(const [ia,ib,ic] of m.faces){
   const a=nodes[ia],b=nodes[ib],c=nodes[ic],dx=c.x-a.x,dy=c.y-a.y;
   const span=hypot(dx,dy);if(span<.12)continue;
   const w=abs(dx*(b.y-a.y)-dy*(b.x-a.x))/span;
   const cell=clamp(w*5);
   mark((a.x+c.x+b.x)/3,(a.y+c.y+b.y)/3,atan2(dy,dx),span*.56,
     min(.27,.52*w+.036),B,cell*strength*.73,0,.35*m.twist,.55+.37*m.aperture,0,m.bevel);
  }
  for(let j=0;j<nodes.length;j++){
   const v=nodes[j],n=m.nodes[j],rim=j===0||j===nodes.length-1;
   if(!rim&&!n.fork&&!apex&&m.links.length>=nodes.length-1)continue;
   const bass=kick*(rim?.54:.83),salience=.37+.49*n.v+.27*Number(rim);
   // A single detached joint has no connecting edge. Give its
   // outer tip to the backbeat while the bass keeps the centre.
   if(!m.links.length&&snare>0){
    const offset=v.width*(head-.5);
    mark(v.x+offset*cos(v.alpha),v.y+offset*sin(v.alpha),v.alpha+PI/2,
     .12,.065,B,strength*snare,snare*.59);
   }
   const power=strength*(salience+.59*bass+v.energy);
   const w=min(.19,(.058+.067*d.depth+.047*n.lag)/Math.sqrt(m.order*.46+.54));
   const length=max(w*.82,v.width);
   mark(v.x,v.y,v.alpha,length,w,n.fork||j%2?B:A,power,bass+.66*v.energy,
    .63*(2*n.u-1),n.fork?.56:0,.12*m.twist,m.bevel,.041*m.twist);
   if(apex&&rim){
    const x=v.x*1.16,y=v.y*1.16;
    mark(x,y,v.alpha+PI/2,w*1.37,.046,B,strength*(.37+.65*snare),snare*.56,0,0,0,m.bevel);
   }
  }
 }
}

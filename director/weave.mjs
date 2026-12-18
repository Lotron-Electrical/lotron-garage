import {drawing,inks} from './bed-geometry.mjs?v=45';

const {abs,min,max,round,exp,PI,sin,cos,pow}=Math;
const clip=v=>min(1,max(0,v));
const mix=(a,b,u)=>a+(b-a)*u;
const ease=v=>clip(v)**2*(3-2*clip(v));
const wrap=x=>((x%16)+16)%16;

// Normalised light, in linear RGB before the ceiling's tone mapping.
// A mask can't light an empty lamp. A colour texture has neutral 50%
// grey. Screen merges independent highlights without adding their whites.
export const multiply=(base,mask,weight=1)=>base*mix(1,clip(mask),clip(weight));
export const overlay=(base,tone,weight=1)=>mix(base,base<.5?
 2*base*clip(tone):1-2*(1-base)*(1-clip(tone)),clip(weight));
export const screen=(base,lead)=>1-(1-clip(base))*(1-clip(lead));

// Positions are cut from one played bar. Repeated strikes occupy the
// same place. Its silence, interval contour and accent spacing persist
// when the harmony underneath changes.
export function loom({id,per,downbeat,pitches,slots}){
 const lo=pitches.length?min(...pitches):0,hi=pitches.length?max(...pitches):0,span=max(1,hi-lo);
 const hand=id.hand??1,tilt=id.turn??0,phase=id.phase??0;
 const hue=(lo%12)*.5+phase*.36+tilt;
 const ink=inks(hue,2.25+.55*(id.aspect??.5));
 const bend=(id.curve??0)*.34,swap=(id.pitchAxis??0)>0;
 const points=slots.map((slot,i)=>{
  const a=(slot+.5)/16,u=.58*a+.42*(i+.5)/slots.length;
  const h=(pitches[i]-lo)/span;
  const last=slots[(i+slots.length-1)%slots.length];
  const weight=clip(wrap(slot-last)/3);
  const x=.034+.928*u,y=.055+.39*sin(PI*u)+bend*(u-.5);
  const length=.31+.44*h+.24*weight;
  const lean=x*(.26+.27*tilt)+bend*sin(PI*u);
  return {slot,x,y,length,lean,h,u,pitch:pitches[i]};
 });
 const loc=(x,y)=>swap?[y*hand,x]:[x*hand,y];
 function stroke(img,n,t,gain,returning=0,colors=ink){
  const age=(t-n.at)/per;
  if(age<0||age>2.6||!points.length)return;
  const j=n.slot??wrap(round((n.at-downbeat)*4/per));
  let p=points[0],distance=Infinity;
  for(const k of points){
   const ds=abs(k.slot-j),d=min(ds,16-ds)+.18*abs(k.pitch-n.pitch)/span;
   if(d<distance){distance=d;p=k}
  }
  const reg=clip((n.pitch-lo)/span);
  const life=exp(-age*(1.08+.44*reg));
  const level=gain*(.52+.48*n.v)*life;
  if(level<.005)return;
  const lift=p.length*(1+.24*reg),strike=ease(age/.41);
  const cut=.5+.5*cos(PI*(p.u+returning));
  const tint=colour(colors[0],colors[1],cut*.94);
  for(const side of [-1,1]){
   const x=p.x*side,y=p.y-.28*returning;
   const a=loc(x,y+.34*lift),b=loc(x-p.lean*side,y-.66*lift);
   const point=f=>[mix(a[0],b[0],f),mix(a[1],b[1],f)];
   // One-way travel with a coloured tail and a tiny moving hot core.
   const tip=point(.22+.78*strike);
   img.span(a,tip,.087,tint,level*1.15);
   img.span(tip,tip,.108,colors[1],level,.38*level);
   if(returning)img.span(loc(x,-y-.34*lift),loc(x-p.lean*side,-y+.66*lift),
    .074,colors[0],.65*level*returning);
  }
 }
 return {points,loc,ink,hue,stroke};
}

export function liveWeave(options){
 const bar=loom(options),notes=[];
 let img;
 return {
  strike(n){
   while(notes.length&&n.at-notes[0].at>2.6*options.per)notes.shift();
   if(n.pitch!=null&&n.v>0)notes.push(n);
  },
  clear(){notes.length=0;img=null},
  frame(t){
   while(notes.length&&t-notes[0].at>2.6*options.per)notes.shift();
   img=drawing();
   for(const n of notes)bar.stroke(img,n,t,1);
  },
  add(x,y,out){
   out[0]=out[1]=out[2]=0;
   if(img)img.paint(x,y,out);
   return out;
  }
 };
}

// A travelling front is a consequence of ONE strike. Every sample can
// be reproduced from a seek. No running angle, oscillator or phase reset.
function active(notes,t,span,visit){
 for(let i=notes.length-1;i>=0;i--){
  const n=notes[i];
  if(t<n.at)continue;
  if(t-(n.end??n.at)>span)break;
  visit(n,t-n.at,i);
 }
}
function track(img,curve,from,to,count,ink,gain,width,hot=0){
 if(gain<.003||to<=from)return;
 let prev=curve(from);
 for(let j=1;j<=count;j++){
  const next=curve(mix(from,to,j/count));
  img.span(prev,next,width,ink,gain,hot);
  prev=next;
 }
}
const colour=(a,b,x)=>a.map((v,k)=>mix(v,b[k],clip(x)));
const signPower=(x,p)=>Math.sign(x)*pow(abs(x),p);
function illumination(plan,id,part,colors){
 const {per,downbeat,ranges:[low,high]}=plan;
 const bar=loom({...part.bar,id,per,downbeat});
 const {loc,hue,ink}=bar;
 const {kind,notes,replies,upper,attacks,lift}=part;
 const keys=(part.keys??[]).map(n=>({...n,octave:Math.floor(n.pitch/12)}));
 const exposed=kind==='exposed',back=kind==='return',dance=kind==='exchange';
 const sky=inks(hue+2.8+id.turn,1.62+id.depth);
 const skew=id.curve*.29;
 const split=clip(.35+id.turn*.48);
 const relief=bar.points.map(p=>p.h-.5);
 function contour(u){
  if(relief.length<2)return 0;
  const x=clip(u)*(relief.length-1),j=Math.floor(x);
  return mix(relief[j],relief[min(j+1,relief.length-1)],ease(x-j));
 }
 // The picked line opens out to make room for changes in the register.
 // Keep each new pitch in its own place. Only its release can fade it.
 function line(img,t,presence){
  active(upper,t,per*.85,(n,age)=>{
   const height=clip((n.pitch-low)/max(1,high-low));
   const run=clip(age/max(.14,min(n.end-n.at,per*1.45)));
   const release=1-ease((t-n.end)/(per*.78));
   const strength=(.54+.46*n.v)*release*min(1,.09+3*presence);
   const colorsAt=colors(n.at);
   const shade=colour(colorsAt[2],colorsAt[1],height*.26);
   const held=clip((n.end-n.at)/per-.38);
   const sustain=clip((n.end-n.at)/per-1.35);
   const size=.48+.38*height;
   const ramp=.12+.88*ease(run);
   const opener=part.changes?.findLast(m=>m.at<=n.at);
   const opening=opener?.open??0;
   const centre=exposed?0:back?0:dance?0:-.36;
   const elevation=exposed?.54:back?.37:dance?.21+.56*opening:.36;
   const sign=id.hand;
   // Two strands can meet or separate. A short note writes a single
   // stroke. Only sustained pitches earn the counter-curve.
   for(const side of [-1,1]){
    const path=(u,inner=0)=>{
     const a=(.34+id.aspect*.28)*sin(PI*u);
     const x=side*size*u;
     const wave=elevation*(u*.85-(inner?-.67:1)*a);
     const y=centre+sign*side*wave-(height-.5)*(dance?.08:.22);
     return loc(x,y);
    };
    const edge=path(ramp);
    track(img,path,0,ramp,14,shade,strength,.103,.11*strength);
    img.span(edge,edge,.128,colorsAt[1],strength*.85,.45*strength*(1-run*.72));
    if(held>0){
     const bloom=held*strength*ease(age/(per*.53));
     track(img,u=>path(u,1),0,ramp,12,colorsAt[3],bloom,.088,.045*bloom);
     if(sustain&&age>.6*per){
      // Chord opens into a mirrored pair on the longer held notes.
      const reflected=u=>{
       const x=size*u*side,y=centre-sign*side*elevation*(u*.85+.48*sin(PI*u));
       return loc(x,y);
      };
      track(img,reflected,0,1,18,colorsAt[1],bloom*sustain*ease(age/per-.6),.085);
     }
    }
   }
  });
 }
 // The sustained light has no animation clock of its own. A local
 // consonant opens the centre and writes towards the edge. A measured
 // low attack can leave a single, much longer release in that space.
 function breath(base,voice,t,presence){
  let glow=0;
  active(lift,t,per*14,(n,age)=>{
   glow=max(glow,exp(-age/(4.2*per))*n.v);
   const rad=.18+.79*(1-exp(-age/(1.25*per)));
   const curve=u=>loc(rad*cos(u),(.67+.36*id.aspect)*rad*sin(u));
   track(base,curve,0,2*PI,48,ink[2],glow,.112,.14*glow);
  });
  let hold=0;
  active(replies,t,per*10,(n,age)=>{
   const contour=ease(age/(per*.78))*exp(-max(0,age-per)/(2.5*per));
   hold=max(hold,contour);
  });
  for(const side of [-1,1]){
   const path=(u,f=0)=>{
    const a=PI*(u-.5),r=.82+f+.08*sin(a+id.phase);
    return loc(side*r*cos(a),side*(r*.91*sin(a)+skew*cos(a)));
   };
   const light=(.16+.37*presence)*hold;
   track(base,path,.05,.95,24,ink[0],light,.123);
   track(base,u=>path(u,-.18),.22,.78,17,ink[2],light*.74,.076);
   active(replies,t,per*2.1,(n,age)=>{
    const u=clip(age/(per*2.1));
    const energy=(.53+.57*n.v)*(1-u*u);
    const f=clip(((n.pitch??low)-low+12)/19);
    const tip=.04+.9*(1-(1-u)**2),tail=max(0,tip-.17-.16*n.v);
    const shape=x=>path(x,-.18*f);
    track(voice,shape,tail,tip,12,sky[1],energy*.91,.103);
    const p=shape(tip);
    voice.span(p,p,.129,sky[3],energy,.32*energy);
   });
  }
 }
 // Each recorded kick launches one expanding contour. Its shape is
 // fixed at birth. The low end opens the aperture. The high offbeat
 // illuminates crossing paths, leaving an unlit channel between them.
 // A repeated kick is a new shell born where the last one is, not a
 // collapse back to the centre: the shell starts at two thirds of its
 // final size. The kick itself lands on its frame as white-hot points
 // on the shell's own rim; the body swells in behind them over an
 // eighth. Any shell with two newer ones fades out while the newer of
 // those swells in, so once the newest has swelled only two are drawn
 // and a fast roll never drops a shell in a single frame.
 function exchange(base,lead,t){
  const ages=[];
  const swell=.5*per;
  active(attacks,t,per*2.6,(n,age,i)=>{
   const rank=ages.push(age)-1;
   const handoff=rank<2?1:1-ease(ages[rank-2]/swell);
   if(handoff<=0)return;
   const life=age/per;
   const mode=part.changes[n.section]??part.changes[0];
   if(!mode)return;
   const {weight,split:air,open,returning,contour:shape,sync}=mode;
   const reach=weight*(1-.25*open);
   const travel=clip(life/(2.4-.38*reach));
   const energy=ease(age/swell)*handoff*(1-ease((travel-.52)/.48))*(.65+.48*n.v);
   // Three quarters of the old reach keeps the ceiling under the lit
   // share V47 had while the shell no longer starts from the centre.
   const size=.75*(.86+.34*reach)*(.66+.34*travel);
   const curve=clip((id.curve+1)*.5);
   const exponent=1.24+.74*air-.83*reach-.36*curve;
   const scale=.66+.28*reach+.16*open+skew;
   const palette=colors(n.at);
   const gap=(.043+.12*air+.12*(1-n.heat))*(1-.94*weight);
   const angle=id.turn*.52+sin(id.phase)*.47+(1-sync)*id.hand*PI*.31;
   // An answering phrase retains the outer contour and opens the
   // centre. Reflections grow from the local intervals in that phrase.
   const fork=returning?weight*(1-.56*open):0;
   const waist=.29*open;
   function project(x,y){
    return loc(x*cos(angle)-y*sin(angle),y*cos(angle)+x*sin(angle));
   }
   for(const sx of [-1,1])for(const sy of [-1,1]){
    function quarter(u){
     const a=u*PI*.5;
     const x=signPower(cos(a),exponent),y=signPower(sin(a),exponent);
     const change=shape.length?shape[min(shape.length-1,round(u*(shape.length-1)))]:0;
     const r=size*(1+(.05*change+.045*contour(u))*sin(PI*u));
     const side=weight*.13*id.turn;
     const across=r*(x+skew*x*y)*(1-.57*fork)-waist*r*x*y+.47*fork;
     const up=r*y*scale*(1-.24*fork)+side*r*x;
     return project(sx*across,sy*up);
    }
    const start=gap*(1+sy*split);
    const end=1-gap*(1-sy*split);
    const amount=energy*(.67+.4*n.energy);
    const voice=colour(palette[0],palette[1],sy>0?.87:.08);
    track(base,quarter,start,end,15,voice,amount,.104+.016*reach,.067*amount);
    // The strike: the rim's two ends flash on the kick and cool to colour.
    const flash=handoff*exp(-age/(.3*per))*(.65+.48*n.v)*(.67+.4*n.energy);
    if(flash>.01)for(const u of [start,end]){
     const p=quarter(u);
     base.span(p,p,.118,palette[1],flash,.55*flash);
    }
    if(weight>.2&&open<.5){
     const p=quarter(mix(start,end,travel)),q=p.map(x=>x*(.78+.07*open));
     base.span(p,q,.087,palette[2],weight*amount,.19*amount);
    }
   }
  });
  // A struck key rings in its own fixed place: each octave owns one
  // pair of glints on the vertical axis, so a repeated note lands on
  // the same spot every time and nothing travels.
  const octaves=keys.map(n=>n.octave).sort((a,b)=>a-b),keyCentre=octaves[octaves.length>>1]??0;
  active(keys,t,per*1.6,(n,age)=>{
   const ring=exp(-age/(.42*per));
   const level=(.5+.6*n.v)*ring;
   if(level<.01)return;
   const palette=colors(n.at);
   const r=clip(.62+.17*(n.octave-keyCentre));
   for(const s of [-1,1]){
    const p=loc(0,s*r);
    lead.span(p,p,.1,palette[3],level,.6*level*exp(-age/(.12*per)));
   }
  });
  active(replies,t,per*1.8,(n,age)=>{
   const u=clip(age/(per*1.8));
   const size=.12+.83*(1-(1-u)**2);
   const level=(.58+.58*n.v)*(1-u*u);
   const high=clip(((n.pitch??low)-low+9)/12);
   const mode=part.changes.findLast(m=>m.at<=n.at)??part.changes[0];
   if(!mode)return;
   const {weight,open,returning,sync}=mode;
   const palette=colors(n.at);
   for(const s of [-1,1]){
    // The cross-stroke is tied to an actual interleaved top edge.
    // Let repeated replies light a second edge in the full register.
    const angle=(returning?.39:-.18)*PI*weight-id.turn*.38;
    const tilt=sin(angle),flat=cos(angle);
    const path=x=>loc(s*(x*flat+.1*tilt),s*tilt*x+.12*high+skew+open*.22);
    const tip=path(size);
    track(lead,path,max(0,size-.33-.16*sync),size,3,palette[2],level,.092,.09*level);
    lead.span(tip,tip,.117,palette[2],level,.35*level);
    if(weight*sync>.65&&open<.5&&!returning){
     const root=loc(s*(.83-.31*u),-.88);
     const end=loc(s*(.83-.31*u),-.88+.42*size);
     lead.span(root,end,.073,palette[1],.74*level*weight);
    }
   }
  });
 }
 return (base,voice,t,presence)=>{
  if(exposed)breath(base,voice,t,presence);
  if(dance)exchange(base,voice,t);
  active(notes,t,per*2.6,n=>bar.stroke(base,n,t,back?.95:1,back?1:0,colors(n.at)));
  if(!dance&&!exposed)active(replies,t,per*1.35,(n,age)=>{
   const u=age/(per*1.35);
   for(const s of [-1,1]){
    const step=.16+.7*u;
    voice.span(loc(s*step,-.06),loc(s*(step+.11),-.06),.079,sky[1],n.v*(1-u));
   }
  });
  line(voice,t,presence);
 };
}

export function layered(story,song,palette){
 const {weave:plan,id}=story.composition;
 if(!plan?.pieces.length)return null;
 const {per,ref,pieces}=plan;
 const colors=t=>{
  const index=max(0,story.scenes.findLastIndex(s=>s.start<=t));
  const s=story.scenes[index],d=story.composition.parts[index].layout.design;
  return [palette?.[s.A]??d.answer,palette?.[s.B]??d.lead,d.lead,d.answer];
 };
 const draw=pieces.map(p=>illumination(plan,id,p,colors));
 const a=[0,0,0],b=[0,0,0];
 let base,voice,weight=0,presence=0,contrast=0;
 function frame(t){
  const i=pieces.findLastIndex(p=>p.start<=t);
  weight=0;
  if(i<0)return;
  const p=pieces[i];
  if(t>=p.end)return;
  const last=pieces[i-1],next=pieces[i+1],fade=per*.68;
  const adjacent=last&&last.end===p.start;
  const level=adjacent||p.start<per?1:ease((t-p.start)/fade);
  weight=level*(next?.start===p.end||p.end>=story.endOfMusic?1:ease((p.end-t)/fade));
  if(weight<=0)return;
  const f=round(t*song.F),history=round(per*song.F*.68);
  let power=0;
  for(const band of song.spectrum.E)for(let j=f-history;j<=f;j++)power+=band[j]||0;
  presence=clip(Math.sqrt(power/(history+1))/ref);
  base=drawing();voice=drawing();
  if(adjacent&&t-last.end<per*2.6)draw[i-1](base,voice,t,presence);
  draw[i](base,voice,t,presence);
  contrast=(.15+.4*presence)*id.depth;
 }
 function add(x,y,out){
  if(!weight)return out;
  a.fill(0);b.fill(0);
  base.paint(x,y,a);voice.paint(x,y,b);
  const mask=1-.8*clip(max(...b));
  for(let k=0;k<3;k++){
   const under=multiply(clip(a[k]),mask,.84);
   const relief=overlay(under,a[k],contrast);
   const light=screen(relief,b[k]);
   out[k]=weight>=1?light:mix(out[k],light,weight);
  }
  return out;
 }
 return {get full(){return weight>=1},frame,add};
}

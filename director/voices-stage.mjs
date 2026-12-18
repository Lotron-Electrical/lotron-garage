// Independent envelopes in score time. Pitch changes move the lead only.
// A real chord lights the surround. It has no free-running clock.
import {drawing,profileAt,voiceDesign} from './bed-geometry.mjs?v=45';
const {abs,min,max,sin,cos,PI,hypot,sqrt,tanh}=Math;
const clip=x=>min(1,max(0,x)),ease=x=>clip(x)**2*(3-2*clip(x));
const mix=(x,y,t)=>x+(y-x)*t;
const bell=x=>abs(x)>=1?0:(1-x*x)**2;
function follows(line,t,per,legato=false,connected=false){
 const k=line.findLastIndex(n=>n.start<=t);
 const n=line[k];
 if(!n)return null;
 const age=t-n.start,length=n.end-n.start,tail=per*.34;
 if(t>=n.end+tail)return null;
 const prior=line[k-1],connect=prior&&n.start-prior.end<tail;
 const prev=connect?prior.strength*(1-ease((n.start-prior.end)/tail)):0;
 const attack=n.attacks.findLast(q=>q<=t);
 const touch=legato||attack==null?0:(1-ease((t-attack)/(.36*per)))*
  (connected?ease((t-attack)/(.14*per)):1);
 // A briefly attenuated sustained pitch is not a fresh attack. Keep
 // the measured dip, easing back up from its minimum on the next note.
 const recover=legato?.32*per:connected?.22*per:0;
 const dip=n.dips.findLast(([a,b])=>t>=a&&t<b+recover);
 const depth=dip?ease((t-dip[0])/(dip[1]-dip[0]))*
  (recover?1-ease((t-dip[1])/recover):1):0;
 const amplitude=1-(legato?.48:.94)*depth;
 const value=amplitude*mix(prev,n.strength,ease(age/min(legato?.36*per:.075,length*.6)))*(1-ease((t-n.end)/tail));
 const from=connect?prior.pitch:n.pitch;
 const glide=ease(age/min((legato?.66:.30)*per,length));
 const pitch=mix(from,n.pitch,glide);
 return {pitch,from,to:n.pitch,glide,value,touch,phase:ease(age/length),start:n.start,index:k};
}
// A sparse pulse changes the phrasing of an already sounding strand.
// Track successive changes in strength and spacing, never add light.
// The last pose holds through a gap. Close strikes overlap smoothly.
function inflection(lane,begin,t,per){
 let value=0,previous=0,at=-Infinity;
 for(const [start,power] of lane??[]){
  if(start>t)break;
  if(start<begin||power<=.74)continue;
  const cadence=clip(per/(start-at));
  const next=clip(power)*(.55+.45*cadence);
  value+=(next-previous)*ease((t-start)/per);
  previous=next;
  at=start;
 }
 return value;
}
// A short-lived section of a held pitch may survive the long bed.
// A separate low fundamental holds the centre. Any upper octave of it
// belongs to the same light, never an extra melodic entrance.
export function solo(r,t,per,id,bed){
 const m=follows(r.melody,t,per),bass=follows(r.foundation,t,per);
 const overtone=follows(r.overtones,t,per);
 const amount=bed?.cover??0;
 const low=max(bass?.value??0,.65*(overtone?.value??0));
 const lead=m?.value??0;
 const hit=m?m.touch:0;
 const back=r.tones.filter(n=>n.pitch>51&&t>=n.start&&t<n.end+.4*per);
 let support=0;
 for(const n of back){
  const v=ease((t-n.start)/(.36*per))*(1-ease((t-n.end)/(.4*per)));
  support+=v;
 }
 const ink=clip(support*.46);
 const elev=m?tanh((m.pitch-63)/7):0;
 const radius=.433+.048*id.hinge;
 const bore=low?.145+.023*cos(PI*(bass?.pitch??overtone.pitch-12)/6):0;
 const tip=lead*(.66+.81*hit);
 const yy=-elev*radius*.94;
 const xx=sqrt(max(0,radius*radius-yy*yy));
 const size=.117+.062*id.spacing;
 const power=low*(.93+.12*(bass?.touch??0));
 const design=r.design??voiceDesign(r,id);
 const colours=design.ink;
 const co=cos(design.axis),si=sin(design.axis);
 const closing=1+.23*design.bias;
 const slope=design.bend*.28;
 return (x,y,o)=>{
  o[0]=o[1]=o[2]=0;
  if(amount){
   bed.paint(x,y,o);
   for(let j=0;j<3;j++)o[j]*=amount;
   if(amount>=1)return;
  }
  const X=abs(x*co+y*si)*(1.12+.12*id.separation);
  const Y=(y*co-x*si)*closing+slope*X;
  const z=hypot(X,Y);
  const u=1-amount;
  // A remaining harmonic outlines a section of the departing chord.
  // With no measured pitch this contribution is exactly zero.
  const core=low?power*bell(z/(bore*1.35)):0;
  const rim=ink*bell((z-radius)/.093);
  const arc=bell((z-radius)/.126)*bell((Y-yy)/.39)*tip;
  const jewel=bell(hypot((X-xx)*.9,Y-yy)/size)*tip;
  const spur=bell((X-xx)/.29)*bell((Y-yy)/.067)*tip;
  for(let k=0;k<3;k++)o[k]+=u*(1.36*core*colours[2][k]+rim*colours[1][k]+
   (.65*arc+.68*jewel+.74*spur)*colours[0][k]+.24*jewel+.36*spur);
 };
}
// One wide statement of a recurring melodic exchange. Opening chord,
// first pitched line, descending responses and percussion each own
// separate geometry. A return re-orchestrates the same melodic motion.
export function chorus(r,s,t,id,bed,owned){
 const per=s.per,age=t-r.start;
 const voiced=r.melody.filter(n=>n.end-n.start>=.39*per||n.start===r.start);
 const legato=!r.played;
 const m=follows(voiced,t,per,legato,true);
 const sweepNote=r.slides.find(v=>t>=v.start&&t<v.end+per*.44);
 let slide=0,plunge=0;
 if(sweepNote){
  const n=sweepNote,idx=n.points.findLastIndex(v=>v.at<=t);
  const a=n.points[idx],b=n.points[idx+1];
  const value=b?mix(a.pitch,b.pitch,clip((t-a.at)/(b.at-a.at))):a.pitch;
  plunge=clip((value-min(n.from,n.to))/abs(n.from-n.to));
  slide=ease((t-n.start)/(.16*per))*(1-ease((t-n.end)/(.44*per)));
 }
 // The phrase remembers how many calls it has heard. The soloist only
 // yields for the lifetime of the current call and its short release.
 const i=r.calls.findLastIndex(n=>n.t<=t),last=r.calls[i];
 const elapsed=last?t-last.t:0;
 const call=last&&elapsed<last.span+.45*per?last:null;
 const active=r.tones.filter(v=>v.start<=t&&t<v.end+per*.46);
 let weight=0,bend=0,high=0;
 for(const v of active){
  const w=(1-ease((t-v.end)/(.46*per)))*ease((t-v.start+(legato?0:.05))/(.54*per));
  weight+=w;bend+=w*sin((v.pitch-s.mood.key)*PI/6);
  if(v.pitch>r.centre+4)high+=w;
 }
 const harmony=clip(weight/1.5),interval=bend/max(1,weight);
 const breadth=ease(age/(per*(r.full?1.18:2.45)));
 const long=ease(age/max(per,r.calls[0].t-r.start));
 const bars=r.releaseCurve;
 const bar=bars?.findLastIndex(v=>v.at<=t)??-1;
 const dip=bars?.[bar];
 const loss=dip?mix(bars[bar-1]?.loss??0,dip.loss,
  ease((t-dip.at)/max(.001,dip.end-dip.at))):0;
 const quiet=1-.58*loss;
 const strength=harmony*quiet*(.71+.29*r.lift);
 const press=r.full,more=r.doubling;
 const design=r.design??voiceDesign(r,id);
 const entry=1-ease(age/(per*1.5));
 const strike=(lane,d)=>{
  const n=lane?.findLast(([a,v])=>a>=r.start-1/48&&a<=t&&v>.74);
  return n?n[1]*(1-ease((t-n[0])/(per*d))):0;
 };
 // The interlock owns its own accents. In a sustained passage bass
 // shapes the waist and snare steers the tip, without a new flash.
 const kick=legato||owned?.kick?0:strike(s.feet,.65);
 const sharp=legato||owned?.snare?0:strike(s.backbeat,.52);
 const lowCurve=legato?inflection(r.inflections?.[0]??s.feet,r.start,t,per):0;
 const highCurve=legato?inflection(r.inflections?.[1]??s.backbeat,r.start,t,per):0;
 // Only a jointly observed pitch and transient can launch a response.
 let pitch=m?.pitch,light=m?.value??0,phase=m?.phase??0,glint=m?.touch??0;
 let answer=0,pass=0,hand=0,callLight=0,focus=0;
 const nextCall=r.calls[i+1]?.t??Infinity;
 if(call){
  const row=call.contour;
  const width=max(1,max(...row.map(p=>p.pitch))-min(...row.map(p=>p.pitch)));
  const end=min(call.span,r.end-call.t);
  let v=row[0].pitch;
  for(let j=1;j<row.length;j++){
   const n=row[j];
   if(n.at>t)break;
   const span=legato?.5*per:min(per*.32,n.at-row[j-1].at);
   v=mix(v,n.pitch,ease((t-n.at)/span));
  }
  pass=clip((row[0].pitch-v)/width);
  answer=1-ease((elapsed-end)/(.45*per));
  // A short repeated call still has to pass the light from one
  // side to the other. Let the tip move within the actual interval.
  const cross=min(per*(legato?.52:.32),end*.5);
  answer*=ease(elapsed/cross)*ease((nextCall-t)/cross);
  hand=id.hand*(i%2?-1:1);
  callLight=max(harmony,light)*(.74+.26*clip(call.fit));
  light=mix(light,callLight,answer);
  // Use each note's sounding level for the hand-off. A pitch first
  // detected at zero volume must not jump the remaining point of light.
  focus=answer*callLight/max(.000001,light);
  pitch=v;
  if(!legato)glint=mix(glint,1-ease(elapsed/(per*.56)),focus);
 }
 const register=p=>tanh((p-r.centre)/max(3,r.spread*.53));
 // Interpolate in display space. A wide interval otherwise races
 // across the middle of a compressed register in just a few frames.
 const noteHeight=m?mix(register(m.from),register(m.to),m.glide):0;
 const height=pitch==null?0:mix(noteHeight,register(pitch),focus);
 // The voice owns a pair of comets which follow its register and sustain.
 // A measured answering call takes one to the centre, then the other.
 const reach=quiet*(.36+.64*breadth)*(.91+.045*long);
 const tilt=.12*id.turn+.08*interval;
 const progress=last?(i+ease(elapsed/min(per*1.44,nextCall-last.t)))/r.calls.length:0;
 // Keep the first statement intact. Once a voice answers on a return,
 // trace its actual intervals. Let each answer cross more of the stage,
 // then draw the final response back towards the centre.
 const development=last&&(more||r.release)?ease((t-r.calls[0].t)/per):0;
 const travel=development*answer;
 const voicedPath=[];
 if(call&&development){
  const notes=call.contour,first=notes[0].pitch;
  const range=max(1,...notes.map(n=>abs(n.pitch-first)));
  const side=id.hand*(i%2?1:-1);
  const slope=id.turn*.24+r.axis*.18;
  const width=(.46+.29*id.separation+.14*progress)*quiet;
  for(const n of notes){
   if(n.at>t)break;
   const down=(first-n.pitch)/range;
   const u=clip((n.at-call.t)/max(.01,notes.at(-1).at-call.t));
   const extent=r.release?1-u*.94:1-u*(1.16+.76*progress);
   const x=side*extent*width;
   const y=quiet*(-.39+.73*down+slope*x-.18*sin(PI*u));
   const at=n.at,prev=voicedPath.at(-1);
   const enter=prev?ease((t-at)/(legato?.5*per:min(per*.32,at-prev.at))):1;
   const life=1-ease((t-at)/(per*(r.release?1.55:2.2)));
   const level=life*clip(n.level)*travel;
   voicedPath.push({x:prev?mix(prev.x,x,enter):x,y:prev?mix(prev.y,y,enter):y,
    at,enter,level:prev?mix(prev.level,level,enter):level});
  }
 }
 const sweepBack=development*(r.release?-.55:.86)*progress;
 const sweep=long*(1-progress);
 const crown=more?1:0;
 // A wide leap opens more negative space. Rapid syllables bend the
 // outer strand sooner, without changing the timing of its attack.
 const lift=.39+.23*design.width+.14*breadth+.15*sweep+.08*progress+.046*interval;
 const spread=(.26+.22*design.width+.23*id.hinge+.16*progress+.08*crown)*quiet;
 const curve=.18+.14*id.curve+.086*interval;
 const pulse=clip(high*.68);
 // Briefly losing a pitch to a neighbouring partial must not restart
 // its outward journey. Link travel only, never the light envelope.
 if(m){
  let a=m.index,b=a,leg=0;
  const tied=i=>i>0&&voiced[i-1].pitch===voiced[i].pitch&&voiced[i].start-voiced[i-1].end<per*.65;
  while(tied(a))a--;
  while(b+1<voiced.length&&tied(b+1))b++;
  for(let j=1;j<=a;j++)if(!tied(j))leg++;
  phase=ease((t-voiced[a].start)/(voiced[b].end-voiced[a].start));
  if(leg%2)phase=1-phase;
 }
 const tipX=mix(.25+.52*phase,.75-.58*pass,focus);
 const tipY=mix(-.54*noteHeight,-.50+.89*pass,focus);
 const stone=.114+.049*glint;
 // A travelling response is already drawn on its pitch path. Its
 // release must never wake a second copy when the singer is silent.
 const centre=mix(m?.value??0,callLight*(1-development),answer)*(.65+.45*glint);
 const ink=press?.87:.83;
 const mirror=(press?.83:.28)*(.64+.36*pulse);
 const glow=(.67+.26*id.echo)*strength;
 const {sides,shape,terminal,sectors,bias}=design;
 const pigments=press?design.forte:design.ink;
 // One span per change in direction already provides the counterpoint.
 // Share its width and colour between the voices, never multiply them.
 const rowCount=sides>1?1:min(design.voiceCount+Number(more),2);
 // Each confirmed response opens the next pair of rays. With no
 // response there is no fold. Each side pivots around the same centre.
 const unfold=press?(.78*sweep-.39*progress):(.38*sweep-.18*progress);
 const angle=.76*tanh((unfold+(more?.47:0)-.28*entry)/.76);
 const sa=sin(angle),ca=cos(angle);
 const fit=min(1,.83/(abs(sa)*reach+ca*lift*quiet),
   .92/(ca*reach+abs(sa)*quiet*(.76-.21*sweep)));
 // A strong measured leading edge owns the first frame. The slower
 // pitch estimator must confirm the new chord within its analysis window.
 const arrival=r.edges[0]?.[0]===r.start&&r.tones.some(n=>n.start-r.start<.14*per);
 const flash=arrival?r.edges[0][1]*(1-ease(age/(per*.72))):0;
 const flare=entry*max(strength,light,flash);
 const line=glow*ink*(1-development*(r.release?.83*loss:.30)*progress);
 const image=drawing();
 const body=.145-.175*breadth+.05*id.lean;
 const amplitude=1/Math.sqrt(1+.30*(sides-1));
 // A harmony may return intact with a different answer. Each new
 // phrase grows from the previous pose over its first measured line.
 let orbit=0,opening=0,drive=.5,rhythm=.5;
 const phrasing=r.phrasing??[];
 if(sides>1)for(const [j,phrase] of phrasing.entries()){
  if(phrase.start>t)break;
  // Antipodal spans have the same outline half a turn apart. Measure
  // the shortest arc from the previous pose, including on a seek.
  const diff=2*(phrase.angle-orbit);
  const arc=.5*Math.atan2(sin(diff),cos(diff));
  const confidence=clip(phrase.confidence??1);
  const span=max(per*(2.9-1.3*phrase.spacing),.86*(phrase.duration??0));
  // Inherit the actual pose at the next entrance. Chasing a moving
  // destination can flip the shortest arc halfway through a line.
  const until=min(t,phrasing[j+1]?.start??Infinity);
  const amount=ease((until-phrase.start)/span)*confidence;
  orbit+=amount*arc;
  opening=mix(opening,phrase.open,amount);
  drive=mix(drive,phrase.pull,amount);
  rhythm=mix(rhythm,phrase.spacing,amount);
 }
 const twist=design.axis+design.bend*progress+interval*.14+orbit;
 const handed=terminal>0;
 const arms=2*sides;
 // A sustained third note leaves space. The separately measured
 // answering onset closes it, retracing the two nearest paths.
 const release=last?.resolution;
 const elapsedReply=release?t-release.at:-1;
 const response=elapsedReply>=0?release.power*(1-ease(elapsedReply/(.73*per))):0;
 const rest=call?.suspension!=null?ease((t-call.suspension)/(.59*per))*
   (1-ease(elapsedReply/(.35*per)))*(1-ease((elapsed-call.span)/(.45*per))):0;
 const samples=18;
 const contour=Array.from({length:samples+1},(_,j)=>{
  const u=j/samples;
  // At ceiling resolution neighbouring inflections share a bend.
  // This is spatial smoothing only. Note attacks still land at score time.
  const h=sides===1?profileAt(shape,u):
   .5*profileAt(shape,u)+.25*(profileAt(shape,clip(u-.12))+profileAt(shape,clip(u+.12)));
  return h-u*terminal;
 });
 // The number of changes of direction in a sung call determines how
 // many spans it needs. Descending lines open out from a common centre.
 // Ascending lines continue through it. Each sustained register carries
 // one strand. Further copies only enter on a measured orchestral return.
 for(let h=0;strength&&h<arms;h++){
  const side=h%2?-1:1;
  const axis=twist+Math.floor(h/2)*PI/sides;
  const c=cos(axis),s=sin(axis);
  const voice=side*hand>0?1:1-.81*answer;
  const project=(u,v)=>{
   const X=(ca*u*reach+sa*v*quiet)*fit*side;
   const Y=(-sa*u*reach+ca*v*quiet)*fit*(handed?side:1);
   return [c*X-s*Y,s*X+c*Y];
  };
  for(let j=0;j<rowCount;j++){
   const part=sectors[(h>>1)+j]??sectors[j%sectors.length];
   if(!part)continue;
   const row=j/max(1,rowCount-1);
   const start=.07+.115*row+part.slope*.064+.19*rest;
   const end=1-(.15+.14*progress)*row-.22*sweepBack*(1-row);
   const up=lift*(1-row)-row*(.15+.18*sweep+.23*crown)+sweepBack*(.35-.77*row);
   const bow=curve*(1-row)+row*(.23+.11*id.depth)-sweepBack*.38;
   let prev,other,lower;
   for(let k=0;k<=samples;k++){
    const q=k/samples,u=start+q*(end-start),arch=4*q*(1-q);
    // The straight line between the outer notes gives the backbone.
    // The measured departures from it place the intermediate bends.
    const curveNote=contour[k];
    const bend=curveNote*(.27+.43*part.weight)+arch*part.slope*.45+
     arch*(design.velocity-.5)*(.5-q)*.64;
    const centre=body+tilt*u+.23*part.slope*q;
    const inflect=.19*lowCurve*arch*(1-q)-.10*highCurve*q*q;
    const edge=centre-up*q-bow*arch+bend+inflect;
    const separation=spread*arch*(1-.47*row)*(1+.48*part.tilt);
    let p=project(u,edge);
    if(sides>1){
     // Fold the melody along its own reversal points. Register
     // gives each span a length. A line returning to the tonic
     // encloses space instead of sending another ray to the rim.
     const index=h>>1,facet=design.facets[index%design.facets.length];
     const fold=facet.fold,loop=design.closure*(1-.85*opening);
     const outward=q+(sin(PI*q)-q)*loop;
     const bearing=(facet.direction||id.hand)*(part.opening+.17*fold);
     const cross=.68*loop*(2*q-1);
     const base=.15+.13*rest+.14*facet.gap+.17*loop;
     const size=(.56+.25*fold+.14*facet.unit)*(.81+.45*drive);
     const radial=reach*(base+(size-base)*outward+.09*arch*curveNote);
     const delta=(.53*curveNote+.21*part.slope)*(.64+.36*arch);
     const answerTurn=(.18+.51*fold)*progress*facet.direction;
     const angle=axis+PI/sides*(cross+delta+bearing*arch+inflect+
      (legato?.065:.16)*voice*light*height+.22*sweep+answerTurn);
     // A sustained answer separates into two planes at a wide
     // turn. Adjacent notes stay connected through the waist.
     const plane=(index-(sides-1)*.5);
     const offset=plane*(.24*(1-loop)*clip(abs(design.bend)*3)+.32*opening*rhythm);
     p=[side*radial*cos(angle)-sin(twist)*offset,side*radial*sin(angle)+cos(twist)*offset];
    }
    const b=project(u,edge+separation);
    const response=centre+(.71-.21*sweep-.16*progress)*q+.15*arch-.43*bend;
    const echo=project(u,response);
    if(k){
     const accent=bell((q-tipX)/.29)*voice*light*arch;
     const peak=sharp*ease((q-.52)/.42);
     const heat=.035+.13*q+.77*accent+peak+.38*flare;
     const a=line*amplitude*(.72+.28*part.weight);
     const width=(.075+.045*arch+.013*press)*(.74+.26*quiet)*(.62+.38*amplitude);
     const weight=a*(.68+.34*arch);
     const layer=sides>1?Number(q>.53+.23*part.slope):j%2;
     image.span(prev,p,width,pigments[layer],weight*1.25,heat*a);
     if(sides===1&&j===0)
      image.span(other,b,width*.86,pigments[(j+1)%2],weight*(.78+.55*part.opening));
     if(j===0&&sides===1&&rowCount===1)
      image.span(lower,echo,width,pigments[3],a*mirror*1.4,a*mirror*(.37+peak));
    }
    prev=p;other=b;lower=echo;
   }
  }
 }
 const co=cos(twist),si=sin(twist);
 const detail=design.answer;
 return (x,y,o)=>{
  o[0]=o[1]=o[2]=0;
  if(bed){bed.paint(x,y,o);for(let k=0;k<3;k++)o[k]*=bed.cover*.48*(1-ease(strength/.7))}
  image.paint(x,y,o);
  const U=x*co+y*si,V=y*co-x*si,X=abs(U);
  const z=hypot(1.22*U,V);
  const part=hand*U>0?1:1-.81*answer;
  const facet=bell((X*(1.19+.19*bias)+abs(V)-(.18+.07*sweep))/.094);
  const heart=bell(z/.182);
  const sun=kick*(.88*heart+.78*facet);
  const burst=flare*bell((z-.18-.92*(1-entry))/.137)*bell((abs(V)-.78*X)/.27)
   +flash*bell((abs(V)-(.81+.28*bias)*X)/.103)*bell(z/.74);
  const initial=glow*(.62+.32*press)*facet;
  const leadX=tipX*reach,leadY=(tipY+design.bend*tipX)*quiet;
  const comet=centre*part*bell((abs(X-leadX)+.84*abs(V-leadY))/(1.65*stone));
  const bassArc=slide*bell((V-.84+.67*plunge+.53*X)/.087)*bell(X/.76);
  const tail=centre*part*bell((X-leadX-(V-leadY)*.54)/.094)*bell((V-leadY+.07)/.30);
  let stroke=0,point=0;
  for(let j=0;j<voicedPath.length;j++){
   const b=voicedPath[j],a=voicedPath[j-1];
   if(j===voicedPath.length-1)point=b.level*bell((abs(U-b.x)+.83*abs(V-b.y))/.19);
   if(!a)continue;
   const dx=b.x-a.x,dy=b.y-a.y;
   const f=clip(((U-a.x)*dx+(V-a.y)*dy)/max(.00001,dx*dx+dy*dy));
   const d=hypot(U-a.x-f*dx,V-a.y-f*dy);
   stroke=max(stroke,mix(a.level,b.level,f)*bell(d/.094)*(legato?b.enter:1));
  }
  const closure=response*bell((abs(U)+abs(V)*(.85+.25*design.width))/.245);
  const shining=1.31*comet+sun+burst+point*1.6+closure;
  for(let k=0;k<3;k++){
   o[k]+=shining*(k===2&&press?.67:.98)+initial*pigments[0][k]+tail*detail[2][k]+
    bassArc*detail[3][k]+stroke*1.28*detail[hand>0?0:1][k];
  }
 };
}

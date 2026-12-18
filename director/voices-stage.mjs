// Independent envelopes in score time. Pitch changes move the lead only.
// A real chord lights the surround. It has no free-running clock.
const {abs,min,max,sin,cos,PI,hypot,sqrt,tanh}=Math;
const clip=x=>min(1,max(0,x)),ease=x=>clip(x)**2*(3-2*clip(x));
const mix=(x,y,t)=>x+(y-x)*t;
const bell=x=>abs(x)>=1?0:(1-x*x)**2;
function follows(line,t,per){
 const k=line.findLastIndex(n=>n.start<=t);
 const n=line[k];
 if(!n)return null;
 const age=t-n.start,length=n.end-n.start,tail=per*.34;
 if(t>=n.end+tail)return null;
 const prior=line[k-1],connect=prior&&n.start-prior.end<tail;
 const prev=connect?prior.strength*(1-ease((n.start-prior.end)/tail)):0;
 const attack=n.attacks.findLast(q=>q<=t);
 const touch=attack==null?0:1-ease((t-attack)/(.36*per));
 const dip=n.dips.find(([a,b])=>t>=a&&t<b);
 const amplitude=dip?1-.94*ease((t-dip[0])/(dip[1]-dip[0])):1;
 const value=amplitude*mix(prev,n.strength,ease(age/min(.075,length*.6)))*(1-ease((t-n.end)/tail));
 const pitch=connect?mix(prior.pitch,n.pitch,ease(age/min(.30*per,length))):n.pitch;
 return {pitch,value,touch,phase:ease(age/length),start:n.start,index:k};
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
 const red=low*(.93+.12*(bass?.touch??0));
 return (x,y,o)=>{
  o[0]=o[1]=o[2]=0;
  if(amount){
   bed.paint(x,y,o);
   for(let j=0;j<3;j++)o[j]*=amount;
   if(amount>=1)return;
  }
  const X=abs(x)*(1.12+.12*id.separation),z=hypot(X,y);
  const u=1-amount;
  // The same centre and iris as the departing chord. No replacement
  // silhouette. With no measured pitch this contribution is exactly zero.
  const core=low?red*bell(z/(bore*1.35)):0;
  const rim=ink*bell((z-radius)/.093);
  const arc=bell((z-radius)/.126)*bell((y-yy)/.39)*tip;
  const jewel=bell(hypot((X-xx)*.9,y-yy)/size)*tip;
  const spur=bell((X-xx)/.29)*bell((y-yy)/.067)*tip;
  o[0]+=u*(1.36*core+.07*rim+.65*arc+.92*jewel+1.1*spur);
  o[1]+=u*(.035*core+.28*rim+.21*arc+.67*jewel+.85*spur);
  o[2]+=u*(.27*core+.97*rim+.14*arc+.28*jewel+.42*spur);
 };
}
// One wide statement of a recurring melodic exchange. Opening chord,
// first pitched line, descending responses and percussion each own
// separate geometry. A return re-orchestrates the same melodic motion.
export function chorus(r,s,t,id,bed){
 const per=s.per,age=t-r.start,span=r.end-r.start;
 const voiced=r.melody.filter(n=>n.end-n.start>=.39*per||n.start===r.start);
 const m=follows(voiced,t,per);
 const sweepNote=r.slides.find(v=>t>=v.start&&t<v.end+per*.44);
 let slide=0,plunge=0;
 if(sweepNote){
  const n=sweepNote,idx=n.points.findLastIndex(v=>v.at<=t);
  const a=n.points[idx],b=n.points[idx+1];
  const value=b?mix(a.pitch,b.pitch,clip((t-a.at)/(b.at-a.at))):a.pitch;
  plunge=clip((value-min(n.from,n.to))/abs(n.from-n.to));
  slide=ease((t-n.start)/(.16*per))*(1-ease((t-n.end)/(.44*per)));
 }
 const i=r.calls.findLastIndex(n=>n.t<=t),call=r.calls[i];
 const elapsed=call?t-call.t:0;
 const active=r.tones.filter(v=>v.start<=t&&t<v.end+per*.46);
 let weight=0,bend=0,high=0;
 for(const v of active){
  const w=(1-ease((t-v.end)/(.46*per)))*ease((t-v.start+.05)/(.54*per));
  weight+=w;bend+=w*sin((v.pitch-s.mood.key)*PI/6);
  if(v.pitch>r.centre+4)high+=w;
 }
 const harmony=clip(weight/1.5),interval=bend/max(1,weight);
 const breadth=ease(age/(per*(r.full?1.18:2.45)));
 const long=ease(age/max(per,r.calls[0].t-r.start));
 const quiet=r.release?1-.58*ease(age/span):1;
 const strength=harmony*quiet*(.71+.29*r.lift);
 const press=r.full,more=r.doubling;
 const entry=1-ease(age/(per*1.5));
 const strike=(lane,d)=>{
  const n=lane.findLast(([a,v])=>a>=r.start-1/48&&a<=t&&v>.74);
  return n?n[1]*(1-ease((t-n[0])/(per*d))):0;
 };
 const kick=r.played?strike(s.feet,.65):0,sharp=r.played?strike(s.backbeat,.52):0;
 // Only a jointly observed pitch and transient can launch a response.
 let pitch=m?.pitch,light=m?.value??0,phase=m?.phase??0,glint=m?.touch??0;
 let answer=0,pass=0,hand=0;
 if(call){
  const row=call.contour;
  const width=max(1,max(...row.map(p=>p.pitch))-min(...row.map(p=>p.pitch)));
  const end=min(call.span,r.end-call.t);
  const envelope=1-ease((elapsed-end)/(.45*per));
  let v=row[0].pitch;
  for(let j=1;j<row.length;j++){
   const n=row[j];
   if(n.at>t)break;
   v=mix(v,n.pitch,ease((t-n.at)/min(per*.32,n.at-row[j-1].at)));
  }
  pass=clip((row[0].pitch-v)/width);
  answer=envelope;
  hand=id.hand*(i%2?-1:1);
  light=envelope*max(harmony,light)*(.74+.26*clip(call.fit));
  pitch=v;phase=ease(elapsed/end);glint=1-ease(elapsed/(per*.56));
 }
 const height=pitch==null?0:tanh((pitch-r.centre)/max(3,r.spread*.53));
 // The voice owns a pair of comets which follow its register and sustain.
 // A measured answering call takes one to the centre, then the other.
 const reach=quiet*(.36+.64*breadth)*(.91+.045*long);
 const tilt=.12*id.turn+.08*interval;
 const level=press?1:.81;
 const progress=call?(i+ease(elapsed/(per*1.44)))/r.calls.length:0;
 // Keep the first statement intact. Once a voice answers on a return,
 // trace its actual intervals. Let each answer cross more of the stage,
 // then draw the final response back towards the centre.
 const develop=call&&(more||r.release);
 const travel=develop?ease((t-r.calls[0].t)/per):0;
 const voicedPath=[];
 if(develop){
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
   const enter=prev?ease((t-at)/min(per*.32,at-prev.at)):1;
   const life=1-ease((t-at)/(per*(r.release?1.55:2.2)));
   voicedPath.push({x:prev?mix(prev.x,x,enter):x,y:prev?mix(prev.y,y,enter):y,
    at,level:life*clip(n.level)*answer*travel});
  }
 }
 const sweepBack=travel*(r.release?-.55:.86)*progress;
 const sweep=long*(1-progress);
 const crown=more?1:0;
 const lift=.49+.14*breadth+.15*sweep+.08*progress+.046*interval;
 const spread=(.35+.23*id.hinge+.16*progress+.08*crown)*quiet;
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
 const tipX=call?.75-.58*pass:.25+.52*phase;
 const tipY=call?-.50+.89*pass:-.54*height;
 const stone=.114+.049*glint;
 const centre=light*(.65+.45*glint);
 const ink=press?.87:.83;
 const mirror=(press?.83:.28)*(.64+.36*pulse);
 const glow=(.67+.26*id.echo)*strength;
 const rowCount=more?3:2;
 // Each confirmed response opens the next pair of rays. With no
 // response there is no fold. Each side pivots around the same centre.
 const unfold=press?(.78*sweep-.39*progress):(.38*sweep-.18*progress);
 const angle=.76*tanh((unfold+(more?.47:0)-.28*entry)/.76);
 const sa=sin(angle),ca=cos(angle);
 const fit=min(1,.83/(abs(sa)*reach+ca*lift*quiet),
   .92/(ca*reach+abs(sa)*quiet*(.76-.21*sweep)));
 const tongues=[];
 for(let j=0;j<rowCount;j++){
  const u=j/(rowCount-1);
  const start=.04+.115*u;
  const end=1-(.15+.14*progress)*u-.22*sweepBack*(1-u);
  const up=lift*(1-u)-u*(.15+.18*sweep+.23*crown)+sweepBack*(.35-.77*u);
  const bow=curve*(1-u)+u*(.23+.11*id.depth)-sweepBack*.38;
  tongues.push({start,end,up,bow,u});
 }
 // A strong measured leading edge owns the first frame. The slower
 // pitch estimator must confirm the new chord within its analysis window.
 const arrival=r.edges[0]?.[0]===r.start&&r.tones.some(n=>n.start-r.start<.14*per);
 const flash=arrival?r.edges[0][1]*(1-ease(age/(per*.72))):0;
 const flare=entry*max(strength,light,flash);
 return (x,y,o)=>{
  o[0]=o[1]=o[2]=0;
  if(bed){bed.paint(x,y,o);for(let k=0;k<3;k++)o[k]*=bed.cover*.52}
    const X=abs(x),u=(ca*X-sa*y)/(reach*fit),Y=(sa*X+ca*y)/(quiet*fit);
  const z=hypot(1.22*x,y);
  const part=hand*x>0?1:1-.81*answer;
  const body=.145-.175*breadth+.05*id.lean;
  const wing=body+tilt*u;
  let white=0,fire=0,blue=0,orange=0,pink=0;
  if(strength&&u<=1.12){
   for(const v of tongues){
    const d=(u-v.start)/(v.end-v.start);
    if(d<-.15||d>1.13)continue;
    const q=clip(d),arch=4*q*(1-q);
    const leading=wing-v.up*q-v.bow*arch;
    const trailing=leading+spread*arch*(1-.47*v.u);
    const a=ease((1.07-d)/.18)*ease((d+.08)/.17);
    const thin=.068+.057*arch+.016*press;
    const line=a*bell((Y-leading)/thin);
    const edge=a*bell((Y-leading+.021)/.055);
    const shadow=a*bell((Y-trailing)/(.071+.026*arch));
    const catchLight=bell((q-tipX)/.29)*part*light*arch;
    const peak=sharp*ease((q-.52)/.42);
    const hot=edge*(.08+.31*q+.77*catchLight+peak+.38*flare);
    const side=(.66+.31*arch)*line;
    white+=hot;
    if(!press){blue+=side+shadow*.34;pink+=v.u*side*.66;fire+=shadow*.84}
    else{
     pink+=side*(1-v.u*.56)+.23*shadow;
     orange+=shadow*(.69+.3*crown)+side*v.u;
     blue+=shadow*(1-v.u)*.54;
    }
    if(v.u===0){
     // The reflected lower seam is the answering register of the chord.
     const response=wing+(.71-.21*sweep-.16*progress)*q+.15*arch;
     const reflected=a*bell((Y-response)/(.083+.051*arch))*mirror;
     blue+=reflected;pink+=reflected*.54;
     white+=reflected*(.37+peak);
     fire+=a*bell((Y-response+.18*arch)/.067)*.76*mirror;
    }
   }
  }
  const facet=bell((abs(X*1.19)+abs(y)-(.18+.07*sweep))/.094);
  const heart=bell(z/.182);
  const sun=kick*(.88*heart+.78*facet);
  const burst=flare*bell((z-.18-.92*(1-entry))/.137)*bell((abs(y)-.78*X)/.27)
   +flash*bell((abs(y)-.81*X)/.103)*bell(z/.74);
  const initial=glow*(.62+.32*press)*facet;
  const leadX=tipX*reach;
  const leadY=tipY*quiet;
  const comet=(1-travel)*centre*part*bell((abs(X-leadX)+.84*abs(y-leadY))/(1.65*stone));
  const bassArc=slide*bell((y-.84+.67*plunge+.53*X)/.087)*bell(X/.76);
  const tail=(1-travel)*centre*part*bell((X-leadX-(y-leadY)*.54)/.094)*bell((y-leadY+.07)/.30);
  let stroke=0,point=0;
  for(let j=0;j<voicedPath.length;j++){
   const b=voicedPath[j],a=voicedPath[j-1];
   if(j===voicedPath.length-1)point=b.level*bell((abs(x-b.x)+.83*abs(y-b.y))/.19);
   if(!a)continue;
   const dx=b.x-a.x,dy=b.y-a.y;
   const f=clip(((x-a.x)*dx+(y-a.y)*dy)/max(.00001,dx*dx+dy*dy));
   const d=hypot(x-a.x-f*dx,y-a.y-f*dy);
   stroke=max(stroke,mix(a.level,b.level,f)*bell(d/.094));
  }
  const line=glow*ink*(1-travel*(r.release?.83:.30)*progress);
  const shining=line*white+1.31*comet+sun+burst+point*1.6;
  o[0]+=stroke*(hand>0?1.28:.1);
  o[1]+=stroke*.83;
  o[2]+=stroke*(hand>0?.075:1.21);
  const warm=press?1:.11;
  o[0]+=line*(.035*blue+.15*fire+pink+orange)+shining+.92*initial+tail+.12*bassArc;
  o[1]+=line*(.56*blue+.025*fire+.002*pink+.31*orange)+.94*shining+.18*initial+.49*tail+.89*bassArc;
  o[2]+=line*(blue+fire+(.93-.83*warm)*pink+.004*orange)+(.96-.29*warm)*shining+initial*.55+.15*tail+bassArc;
 };
}

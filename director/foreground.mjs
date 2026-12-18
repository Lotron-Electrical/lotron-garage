// Let a recognisable played line displace the repeating arrangement.
// Planning operates on notes. It never generates a note to complete a loop.
import {vocalLines} from './vocals.mjs?v=43';
import {stringLines} from './strings.mjs';
const {min,max,abs,hypot}=Math;
const clamp=x=>max(0,min(1,x)),smooth=u=>clamp(u)**2*(3-2*clamp(u));
const q=(a,u)=>a[Math.floor(u*(a.length-1))];
function phrases(rows,kind,song,pairs){
 const per=song.per,lines=[];
 for(const row of rows){
  const notes=row.notes.filter(n=>Number.isFinite(n.at+n.pitch+n.end+n.v)&&n.end>n.at&&
    !pairs.some(p=>n.at>=p.start&&n.at<p.end));
  if(!notes.length)continue;
  notes.sort((a,b)=>a.at-b.at);
  const start=notes[0].at,end=max(...notes.map(n=>n.end));
  const prev=lines.at(-1);
  if(prev&&start<=prev.end+per*.68){
   prev.notes.push(...notes);prev.end=max(prev.end,end);
  }else lines.push({kind,start,end,notes:[...notes]});
 }
 for(const l of lines){
  l.notes.sort((a,b)=>a.at-b.at);
  const pitch=l.notes.map(n=>n.pitch).sort((a,b)=>a-b);
  l.mid=(q(pitch,.95)+q(pitch,.05))/2;
  l.range=max(2.5,(q(pitch,.95)-q(pitch,.05))/2);
  l.title=kind==='vocal'?'Vocal rhythm':'Bowed melody';
  // A brief ornament colours the instrument already on stage. Give a
  // sustained independent phrase its own space only when it develops.
  const span=l.end-l.start;
  l.foreground=kind==='vocal'?l.notes.length>=12:
   span>=per*8&&l.notes.length>=5||l.end>=song.dur-2*per;
  const steps=l.notes.slice(1).map((n,i)=>n.pitch-l.notes[i].pitch);
  l.lift=steps.reduce((a,s)=>a+Math.sign(s),0)/max(1,steps.length);
  l.interval=steps.reduce((a,s)=>a+abs(s),0)/max(1,steps.length);
  l.tail=0;
 }
 return lines;
}
export function featuredParts(song,pairs){
 if(!song.voiceFeatures)return [];
 return [...phrases(vocalLines(song),'vocal',song,pairs),
  ...phrases(stringLines(song),'bow',song,pairs)].sort((a,b)=>a.start-b.start);
}

// Keep a single contour through each line. Place its bends at measured
// attack fractions, smoothing over nearby notes. Similar returns on the
// two halves of a phrase bring the two sides of the drawing together.
function contour(line,per,id){
 const span=max(.035,line.end-line.start);
 const notes=line.notes.map((n,i)=>{
  const prev=line.notes[i-1],next=line.notes[i+1];
  const step=prev?(n.pitch-prev.pitch):0;
  return {at:(n.at-line.start)/span,
   pitch:Math.tanh((n.pitch-line.mid)/line.range),turn:Math.tanh(step/4),
   gap:clamp(((next?.at??line.end)-n.at)/per)};
 });
 const radius=max(.09,min(.36,1.7*per/span));
 const sample=Array.from({length:65},(_,i)=>{
  const u=i/64;
  let value=0,weight=0;
  for(const n of notes){
   const v=(u-n.at)/radius,w=(.5+n.gap)/(1+v*v)**2;
   value+=w*(n.pitch+.42*n.turn);weight+=w;
  }
  return value/weight;
 });
 const mean=sample.reduce((s,v)=>s+v,0)/sample.length;
 const symmetry=clamp(1-sample.slice(0,33).reduce((s,v,i)=>s+abs(v-sample[64-i]),0)/33);
 const at=u=>{
  const p=clamp(u)*64,i=min(63,Math.floor(p));
  return sample[i]+(sample[i+1]-sample[i])*(p-i)-mean;
 };
 const inclination=.46*id.turn+.23*line.lift;
 return {at,notes,symmetry,c:Math.cos(inclination),s:Math.sin(inclination),
  curvature:.37*id.curve+.22*line.lift,
  seam:.026+.15*(1-symmetry)*id.hinge};
}

export function playLeads(stage,story){
 const {harmonicId:id,leads,beats,layers}=story.composition;
 if(!leads?.length)return stage;
 const per=story.per,voices=leads.filter(l=>l.kind==='vocal'),bows=leads.filter(l=>l.kind==='bow');
 const profiles=new Map(leads.map(l=>[l,contour(l,per,id)]));
 // The low line owns its own edge. No vowel or bow can move the kick.
 const gaps=beats.slice(1).map((b,i)=>clamp((b.at-beats[i].at)/(2*per)));
 const reach=gaps.reduce((s,v)=>s+v,0)/max(1,gaps.length);
 const foot={base:.65+.098*id.aspect,arc:.16*id.curve,
  span:.17+.16*id.hinge,travel:.26+.24*reach};
 const featured=layers.filter(l=>['chime','stabs','descent'].includes(l.kind));
 const place=(l,p)=>clamp(.5+(p-l.mid)*.5/l.range)*2-1;
 function playing(lines,t,isBow){
  const line=lines.find(l=>t>=l.start&&t<l.end);
  if(!line)return null;
  const i=line.notes.findLastIndex(n=>n.at<=t),n=line.notes[i];
  if(!n)return null;
  const prev=line.notes[i-1],next=line.notes[i+1];
  const stop=min(n.end,next?.at??Infinity);
  const life=max(.035,stop-n.at),age=t-n.at;
  const u=clamp(age/life),hot=(1-smooth(age/min(life*.85,isBow?.22:.112)));
  const bend=prev&&n.at-prev.end<per*.45?1-smooth(age/min(life*.6,isBow?.19:.085)):0;
  const pitch=place(line,n.pitch)+(prev?place(line,prev.pitch)-place(line,n.pitch):0)*bend;
  const shade=next&&next.at-stop<.055?.38:0;
  const fade=1-(1-shade)*smooth(1-(stop-t)/min(life*(isBow?.46:.35),isBow?.16:.08));
  const level=(.7+.3*clamp(n.v))*fade;
  const path=profiles.get(line),step=path.notes[i];
  return {pitch,level,u,hot,i,line,path,step};
 }
 let voice,bow,ink,hit,apex,bypass,sharing,fold,accent;
 function frame(t){
  voice=playing(voices,t,false);
  bow=playing(bows,t,true);
  bypass=!voice&&!bow;
  sharing=!bypass&&featured.some(l=>l.start<=t&&t<l.end);
  const sustained=bow&&!voice&&layers.some(l=>l.kind==='held'&&l.end-l.start>max(per*6,bow.line.end-bow.line.start)&&l.start<bow.line.end&&l.end>bow.line.start);
  accent=!bypass&&!sharing&&(sustained||(!voice?.line.foreground&&!bow?.line.foreground));
  if(bypass||sharing||accent)stage.frame(t);
  if(bypass||accent)return;
  const kick=beats.findLast(n=>n.at<=t);
  hit=kick&&!sharing?(.75+.25*kick.v)*(1-smooth((t-kick.at)/(per*.62)))**2:0;
  apex=story.scenes.some(s=>s.payoff&&s.start<=t&&t<s.end);
  ink=voice?.level||0;
  if(voice){
   const {pitch:p,hot,u,path,step}=voice;
   const size=(.39+.13*id.span+.14*id.branch+.095*step.gap)*(sharing?.69:1);
   fold={
    y:sharing?.59-.115*p:(bow?.19:-.08)-p*(bow?.11:.22),
    span:size*(1+.15*p-(.055+.13*step.gap)*smooth(u)),
    lift:(path.curvature+.10*hot*id.hand)*(sharing?.62:1),
    slope:.26*id.lean+.15*p+.22*voice.line.lift+.13*step.turn,
    thick:.083+.041*id.depth+.037*hot
   };
  }
 }
 function add(x,y,rgb){
  if(bypass)return stage.add(x,y,rgb);
  if(accent){
   stage.add(x,y,rgb);
   const n=voice||bow;
   const point=(n.step.turn||((n.i%2?1:-1)*.75))*(1-2*smooth(n.u));
   const weight=1-smooth(abs(point-(x*n.path.c+y*n.path.s)*id.hand-.14*y*n.pitch)/.42);
   const glint=n.level*(.75*n.hot+1.15*weight);
   const m=max(...rgb);
   rgb[0]+=glint*m*(voice?1:.14);
   rgb[1]+=glint*m*.45;
   rgb[2]+=glint*m*(voice?.08:1);
   return rgb;
  }
  if(sharing)stage.add(x,y,rgb);
  else rgb[0]=rgb[1]=rgb[2]=0;
  const ax=abs(x);
  if(hit&&y>.48){
   const r=hypot(max(0,ax-foot.span-foot.travel*hit),y-foot.base-foot.arc*(x*x-.15));
   const light=hit*1.58*smooth((.107-r)/.06);
   rgb[0]+=.018*light;rgb[1]+=.46*light;rgb[2]+=light;
  }
  if(voice&&ink){
   const f=fold,path=voice.path,r=(ax-path.seam)/f.span,z=clamp(r);
   const h=z*(1-z)*4;
   const branch=x*id.hand<0?z:z*path.symmetry+(1-z)*(1-path.symmetry);
   const edge=f.y+f.slope*(z-.4)-f.lift*h-(sharing?.095:.173)*path.at(branch);
   const taper=f.thick*(.50+.50*h+.21*voice.step.turn*(z-.5));
   const mark=smooth(.5+min(taper-abs(y-edge),r*f.span,(1-r)*f.span)/.067);
   const core=voice.hot*(1-.6*z);
   const light=mark*ink*(.46+1.44*voice.hot);
   rgb[0]+=light;rgb[1]+=light*(.04+.5*z*z+.5*core);rgb[2]+=light*(.4*(1-z)+.052+.5*core);
  }
  if(bow&&bow.level&&!sharing){
   const {path,step}=bow;
   const span=(.65+.14*id.aspect+.12*step.gap)*(apex?1.12:1);
   const p=x/span,u=clamp((p+1)/2);
   const y0=(voice?-.48:-.08)-.20*bow.pitch;
   const rise=path.curvature*(voice?.42:.8);
   const tilt=(.12*id.turn+.087*step.turn)*id.hand;
   const bowing=-(voice?.105:.19)*path.at(id.hand>0?u:1-u);
   const dy=y-y0-rise*(p*p-.45)-(tilt+.33*bow.line.lift)*p-bowing;
   const sweep=(step.turn||((bow.i%2===0)?1:-1))*id.hand>0?u:1-u;
   const point=.075+.85*smooth(bow.u);
   const shine=1-smooth(abs(sweep-point)/.218);
   const edge=(1-abs(p))*span;
   const glow=(d,w)=>smooth(.5+min(edge,w-abs(d))/.062);
   const width=(.057+.029*shine+.024*(1-abs(p)));
   let stroke=glow(dy,width);
   if(apex&&!voice)stroke+=.65*glow(dy-(.15+.25*(1-p*p)),width*.67);
   const light=stroke*bow.level*(.4+.6*bow.hot+.93*shine);
   rgb[0]+=light*(.084+.84*shine);rgb[1]+=light*(.27+.45*u+.25*shine);rgb[2]+=light;
  }
  return rgb;
 }
 return {frame,add};
}

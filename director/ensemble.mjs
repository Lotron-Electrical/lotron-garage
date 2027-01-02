import {drawScore} from './draw-graph.mjs?v=45';
// A frame is a pure evaluation of a polyphonic score. Geometry and velocity
// are computed in score space, never by rotating or stretching a bitmap.
const {abs,min,max,sin,cos,PI,round,hypot,floor,ceil,exp}=Math;
const tau=2*PI,clip=x=>min(1,max(0,x)),ease=x=>clip(x)**2*(3-2*clip(x));
const lerp=(a,b,t)=>a+(b-a)*t,step=(a,b)=>((a-b)%12+18)%12-6;
const W=44,H=34;
function sample(array,u){
 const f=clip(u)*(array.length-1),i=floor(f);
 return lerp(array[i]||0,array[i+1]??array[i]??0,f-i);
}

function tint(c,offset){
 const [r,g,b]=c,hi=max(r,g,b),lo=min(r,g,b),span=hi-lo;
 if(!span)return c;
 let hue=(hi===r?(g-b)/span:hi===g?2+(b-r)/span:4+(r-g)/span)+offset;
 return [0,4,2].map(d=>lo+span*clip(abs(((hue+d+12)%6)-3)-1));
}
export function ensemble(s,song,ink,surface){
 const {parts,layers,id}=s.composition,per=s.per,bar=per*4;
 const plate=new Float32Array(W*H*4);
 let motion=null,climax=false;
 let t,K,S,loud=0,duck=0,voicePulse,voiceSide,voicePlace;
 const continuous=s.composition.development.continuous;
 let front=0,velocity=0,position=0,textureHit=0;
 // Build a stage in the coordinates of this recording. Each voice
 // travels on the same pitch contour, even in passages with no hook.
 // A stable vertical interval holds the two hands apart. A change of
 // sign moves their meeting place to a different point on the curve.
 const sequence=id.tune?.length?id.tune:id.rhythm;
 const mean=sequence.reduce((a,b)=>a+b,0)/sequence.length;
 const range=max(.01,...sequence.map(x=>abs(x-mean)));
 const profile=sequence.map(x=>(x-mean)/range);
 const widthRatio=.68+.39*id.aspect+.11*(1-id.span);
 const skew=.48*(id.hinge-.5)+.29*id.balance;
 const sweep=.055+.075*id.span+.09*id.echoPitch;
 const C=cos(id.turn),D=sin(id.turn);
 function project(x,y){
  // Interpolate only in space. The clock belongs to the note.
  const z=clip(.5+.46*x)*(profile.length-1);
  const j=floor(z),value=lerp(profile[j],profile[j+1]??profile[j],ease(z-j));
  const ridge=sweep*value*(1-.61*abs(y));
  const u=.93*x+.19*id.curve*y*y+skew*y;
  const v=widthRatio*y+ridge+.15*id.balance*x;
  const fit=1/max(1,hypot(u,v));
  return [(C*u-D*v)*fit,(D*u+C*v)*fit];
 }
 // Project both endpoints and the waist before rasterisation. A straight
 // movement in time can follow an arc, split or turn as the melody does.
 function mark(x,y,a,length,width,pigment,power,heat=0,taper=0,cut=0,lip=0,corner=.5,bend=0){
  if(power<.004||width<.004||length<.004)return;
  const dx=cos(a)*length,dy=sin(a)*length;
  const [l,b]=project(x-dx,y-dy),[r,t]=project(x+dx,y+dy);
  const [mx,my]=project(x,y),half=.5*hypot(r-l,t-b);
  const turn=Math.atan2(t-b,r-l);
  const delta=(my-(b+t)*.5)*cos(turn)-(mx-(l+r)*.5)*sin(turn);
  const bias=clip(.64*id.corner+.36*corner);
  const size=width*(.69+.28*id.aspect+.09*id.attack);
  stamp((l+r)*.5,(b+t)*.5,turn,half,size,pigment,power,heat,taper,
   cut*(.71+.29*id.rim),lip,bias,bend+min(half*.47,max(-half*.47,delta)));
 }
 // One convex, tapered element. Exponent controls the cross-section,
 // a displaced cutout the wall, a ridge the direction of incident light.
 // Facing parts meet with a maximum instead of additive white clipping.
 function stamp(x,y,a,length,width,pigment,power,heat=0,taper=0,cut=0,lip=0,corner=.5,bend=0){
  if(power<.004||length<.004||width<.004)return;
  if(motion){
   // Loudness increases reach. The balance of high and low partials
   // opens the two sides. Pitch concentration changes the curvature.
   // All three controls come from the live phrase, even without a beat.
   const {swell,open,focus}=motion;
   const side=Math.tanh(4*x+2*y);
   x*=1+.19*swell+.09*open;
   y=y*(1+.15*swell-.11*open)+.064*focus;
   a+=side*(.18*open+.13*focus);
   length*=1+.16*swell+.08*focus;
   width*=1+.12*swell+.07*open;
   bend+=.072*open*side;
   power*=1+.52*swell+.14*open;
  }
  const co=cos(a),si=sin(a),extent=width*1.65+abs(bend),dx=abs(co)*length+abs(si)*extent+.055,dy=abs(si)*length+abs(co)*extent+.055;
  const l=max(0,ceil(21.5+22*(x-dx))),r=min(43,floor(21.5+22*(x+dx)));
  const top=max(0,ceil(16.5+17*(y-dy))),bottom=min(33,floor(16.5+17*(y+dy)));
  const soft=.036;
  for(let j=top;j<=bottom;j++){
   const yy=(j-16.5)/17-y;
   for(let i=l;i<=r;i++){
    const xx=(i-21.5)/22-x,along=co*xx+si*yy;
    const u=along/length,du=abs(u);
    if(du>1+soft/length)continue;
    const across=co*yy-si*xx-bend*(1-u*u);
    const tapering=1+taper*u,rd=corner<.5?1-du*(1-2*corner):1-(1-Math.sqrt(max(0,1-u*u)))*(corner*2-1);
    const h=width*max(.01,rd*tapering),edge=min(length-abs(along),h-abs(across));
    if(edge< -soft)continue;
    let f=ease(.5+edge/(2*soft));
    if(cut>0){
     const inset=abs(across-lip*h);
     const mask=min(length*cut-abs(along+length*lip*.4),h*cut-inset);
     f*=1-ease(.5+mask/(2*soft));
    }
    const ridge=clip(.5+across/.058),glow=clip(1-abs(across+.28*h)/(.052+.09*width));
    const v=power*f*(.47+.37*ridge+.21*glow+.15*u);
    const p=4*(j*W+i);
    for(let k=0;k<3;k++)plate[p+k]=max(plate[p+k],pigment[k]*v);
    plate[p+3]=max(plate[p+3],heat*f*(.32+.68*glow)*(.68+.32*u));
   }
  }
 }
 // A phrase has its own notes but inherits a skeleton from the
 // intervals repeated across the recording. Articulation, dissonance
 // and reply timing still belong to the current statement.
 const skeletons=new WeakMap();
 function skeleton(d){
  const m=d.motif;
  if(!m.nodes.length||!id.tune?.length||profile.length<2)return m;
  // A reversal is a bend in the line, not a reason to tile it around
  // a circle. The actual distribution of intervals lays out the spans.
  const gaps=profile.slice(1).map((v,j)=>v-profile[j]);
  const distance=gaps.reduce((a,b)=>a+abs(b),0);
  if(!distance)return m;
  const lift=profile.at(-1)-profile[0],outer=abs(lift)/distance;
  const repeats=gaps.filter(v=>!v).length;
  const turns=gaps.filter((v,j)=>v*gaps[j-1]<0).length;
  const voiced=profile.length-repeats;
  const balance=profile.reduce((a,v,j)=>a+(j/(profile.length-1)-.5)*v,0)/profile.length;
  const emphasis=gaps.indexOf(max(...gaps.map(abs)))>=0?1:-1;
  const lengths=gaps.map((v,i)=>abs(v)/distance+.5/gaps.length+.18*sample(id.rhythm,i/gaps.length));
  const span=lengths.reduce((a,v)=>a+v,0);
  const axis=[0];
  for(const w of lengths)axis.push(axis.at(-1)+w/span);
  // A return to a pitch can close the outline. A sustained unison
  // separates neighbouring parts. A leap gives them a common point.
  const match=profile.filter((v,j)=>profile.indexOf(v)<j&&profile[j-1]!==v).length;
  const ratio=max(...gaps.map(abs))/distance;
  const closure=clip((1-outer)*(.2+.8*id.echoPitch)+match/gaps.length);
  const order=1+min(3,round(id.echoPitch*turns+match*id.echo));
  const opposite=order===1&&voiced>2;
  const vacancies=clip(.16+.67*outer+.2*repeats/gaps.length);
  const width=PI*(.22+.58*closure+.33*ratio);
  const n=m.nodes.length;
  const nodes=m.nodes.map((p,j)=>{
   const u=n===1?.5:j/(n-1),v=sample(profile,u),w=sample(axis,u);
   const offset=sample(id.rhythm,u);
   const base=sample(profile,0)*(1-w)+sample(profile,1)*w;
   const phase=(w-.5)*width+id.phase*.12;
   const tilt=clampSlope(sample(profile,u+.16)-sample(profile,u-.16));
   const chord=v-base;
   const stretch=.83+.17*d.range;
   const strut=order>1?.45+.21*offset+.23*v:.19*emphasis;
   const side=order>1?sin(phase)*strut:.88*(2*w-1);
   const height=order>1?.17+strut*cos(phase)+.1*chord:
      .59*v+.2*chord+.23*(offset-.5)+strut;
   return {...p,x:stretch*(side+.17*p.x),y:stretch*(.84*height+.17*p.y),
     tilt:(order>1?-phase:0)+tilt*.77+p.tilt*.22,
     span:.10+.14*offset+.26*p.span+.07*abs(v-base),
     fork:p.fork||v===profile[0]&&j>1};
  });
  function clampSlope(v){return Math.atan2(v,.47)}
  const links=m.links.map(e=>({...e,bend:.42*e.bend+.11*(nodes[e.a].tilt-nodes[e.b].tilt),
   width:e.width*(.78+.36*ratio),
   split:e.split&&(d.offbeat>.4||vacancies>.7)}));
  // An answer in the opposite register countermoves. A unison
  // projects along the time axis without a second image.
  return {...m,nodes,links,order,reflect:opposite,reverse:opposite&&emphasis<0,
    axis:.19*id.phase+.22*d.direction+balance,
    aperture:clip(.24*m.aperture+.63*vacancies),twist:.36*lift+.26*m.twist};
 }
 function body(p,q,opacity){
  if(opacity<.004)return;
  let phrase=skeletons.get(p);
  if(!phrase){
   const d=p.layout.design,motif=skeleton(d);
   const design={...d,motif,transport:{...d.transport,
    turn:.44*d.transport.turn+.43*id.balance+.19*id.curve}};
   phrase={...p.layout,design};
   skeletons.set(p,phrase);
  }
  drawScore(mark,{...p,layout:phrase},q,t,per,opacity);
 }

 // Repeated statements use their internal rhythm, including a real
 // suspension. The lead advances one solid face per recorded note.
 function call(row,side,power,answer,g,A,B){
  if(power<.005)return;
  const n=row.notes.length,span=max(.1,row.end-row.at);
  const {pause,open}=row;
  const completion=row.notes.at(-1).at;
  const cadence=ease((t-completion)/(.66*per));
  const lift=clip(abs(row.step)/5),vary=min(answer,3);
  const repeated=row.notes.filter((v,j)=>j&&v.pitch===row.notes[j-1].pitch).length;
  const spread=clip(1.27-id.span+repeated*.09);
  const turn=side*(.15*id.turn+.19*row.axis+.09*vary);
  const base=side===id.hand?A:B;
  for(let j=0;j<n;j++){
   const v=row.notes[j],dt=t-v.at;if(dt<0)continue;
   const rise=.20+.80*ease((dt+.02)/max(.075,v.duration)),flash=1-ease(dt/(per*1.29));
   const u=.42*v.place+.58*(v.at-row.at)/span;
   const bend=step(v.pitch,row.notes[max(0,j-1)].pitch)/6;
   const elevation=.48*v.lean-.1*lift;
   const strength=power*(.54+.67*flash+.11*row.level),hot=flash*.78+.18*K;
   const pigment=j===n-1&&row.step?ink.gold:base;
   if(pause){
    // Both banks leave a real opening. No motion in the gap until
    // the last pitch physically pulls them together.
    if(j===n-1){
     const r=rise*(.135+.082*flash);
     mark(0,0,PI*.25+turn,r,r,ink.gold,strength,hot,0,.12*answer,0,.48);
    }else{
     const h=j/max(1,n-2)-.5;
     const z=side*(.47-.23*cadence+.16*abs(h)+.085*bend);
     const a=side*(h*1.6+.48*bend)+turn;
     const y=.91*h+.13*v.lean;
     mark(z,y,a,rise*(.15+.07*id.aspect),rise*.106,pigment,strength,hot,.38*bend,.13*answer,0,id.hinge);
     mark(z+side*.2,y*1.14,a,.125*rise,.06*rise,side>0?A:B,strength*.56,hot*.48,-.25,0,0,id.corner);
    }
   }else{
    // Time supplies azimuth. Pitch assigns the rise and width. Repeated
    // unisons move the hinge away from centre and carve out a hollow.
    const yaw=side*((u-.5)*(1.06+1.36*spread)+row.axis+.2*v.lean+.13*bend+.09*cadence);
    const a=(side>0?0:PI)+turn+yaw;
    const r=rise*(.54+.21*sin(PI*u)+.12*lift+.09*v.lean);
    const x=side*(.045+open*.14+.23*id.span*u);
    const y=(id.span>.5?elevation*.6:.06)+.08*row.attack;
    const inward=.047+.11*id.span;
    const w=(.089+.064*sin(PI*u)+.017*S)*(.58+.42*rise);
    const skew=(.44-v.lean*.25)*id.lean+.3*bend;
    const outline=clip(.14*repeated+.4*open+.08*vary);
    const l=.5*r*(1-.18*repeated);
    mark(x+(l+inward)*cos(a),y+(l+inward)*sin(a),a,l,w,pigment,strength,hot,skew,outline,.43*bend,.04+.38*id.span);
    if(repeated||open){
     const a2=a+id.hand*(.13+.14*id.depth);
     mark(x+.73*cos(a2),y+.73*sin(a2),a2+PI/2,(.112+.17*loud)*rise,(.051+.012*loud)*rise,side>0?A:B,strength*.67,hot,.32*v.lean*(1-loud),0,0,id.rim);
    }
   }
  }
 }
 function motif(block,g,A,B,power){
  const i=block.run.findLastIndex(row=>row.at<=t);
  if(i<0)return;
  const row=block.run[i],last=block.run[i-1];
  const sing=(r,p,j)=>{
   call(r,r.side,p,block.answer,g,A,B);
   const join=r.cadence||r.crest||j%4===3;
   const finish=r.notes.at(-1).at;
   if(r.pause){
    // The answer has to earn the empty half of the stage. The first
    // statement is one-sided until its last recorded pitch arrives.
    const reply=continuous?(r.cadence||block.answer?ease((t-finish)/(.62*per)):0):(.7+.3*ease((t-finish)/per));
    if(reply>0)call(r,-r.side,p*reply,block.answer,g,A,B);
   }
   else if(join)call(r,-r.side,p*ease((t-finish)/per),block.answer,g,A,B);
   if(r.echo&&t>=r.echo)call(r,-r.side,.5*p*(1-ease((t-r.echo)/per)),block.answer,g,A,B);
  };
  if(last&&t<last.release)sing(last,power*ease((last.release-t)/per)*(1-.59*ease((t-row.at)/per)),i-1);
  sing(row,power,i);
 }
 function drums(b,g,A,B,power,attack){
  const time=(t-b.start)/(b.end-b.start);
  const a=.55*id.pitchAxis+.51*id.turn+.38*id.curve+.23*sin(PI*time);
  for(const [j,lane] of b.lanes.entries()){
   const side=j?1:-1,n=lane.positions.length;
   for(let i=0;i<n;i++){
    const slot=lane.positions[i],prev=lane.notes.findLast(h=>h.at<=t&&h.place===i);
    const sync=prev?1-ease((t-prev.at)/(1.83*per)):0;
    const u=.61*((i+.5)/n)+.39*slot/16,x=1.58*(u-.5);
    const height=.19+.14*id.rhythm[slot]+.13*cos(PI*u+g.axis);
    const y=side*(height-.1*sync*ease((t-(prev?.at??t))/.095)+.108*sin(time*tau+u*PI))+.19*id.curve*x*x;
    const theta=a+id.curve*x*.59;
    const x0=x*cos(a)-y*sin(a),y0=x*sin(a)+y*cos(a);
    const h=.086+sync*.114*ease((t-(prev?.at??t))/.095)+.044*id.depth;
    const stroke=power*.27+sync*max(power*.87,attack*(prev?.v??0));
    const w=min(.18,.59/n);
    mark(x0,y0,theta,w,h,j?B:A,stroke,sync*.85*attack,-.34*side,.32*id.corner,0,id.hinge);
    if(loud<1)mark(x0-side*(h+.10)*sin(theta),y0+side*(h+.10)*cos(theta),theta,w*.64,.054,j?A:B,stroke*.65*(1-loud),sync*.4*attack*(1-loud),0,0,0,id.corner);
   }
   // A syncopation can fall between every stored beat slot. Give that
   // exact subdivision a position without quantising its time.
   for(const e of lane.notes){
    const dt=t-e.at;
    if(e.place>=0||dt<0||dt>per*.72)continue;
    const u=e.recurring?(e.pulse+.5)/16:.45*e.slot/16+.55*clip((e.location+.5)/max(1,n));
    const x=1.54*(u-.5);
    const k=1-ease(dt/(per*.72));
    const y=side*(.49+.12*id.curve*cos(PI*u)-.105*k);
    const x0=x*cos(a)-y*sin(a),y0=x*sin(a)+y*cos(a);
    const tilt=a+.61*id.curve*x+side*id.hinge;
    mark(x0,y0,tilt,.082+.074*k,.069+.037*k,j?B:A,
      attack*(.43+.72*e.v)*k,.56*k,.36*side,.12,0,id.corner);
   }
  }
 }
 // Follow a measured glissando without quantising it to a musical grid.
 // The descending front stays attached to pitch even in a fast retrigger.
 function glide(n,g,A,B,power){
  const curve=n.contour,i=max(0,curve.findLastIndex(v=>v[0]<=t));
  const first=curve[0][1],last=curve.at(-1)[1],span=max(2,abs(last-first));
  const at=n.articulations?.findLast(v=>v<=t)??n.at;
  const strike=1-ease((t-at)/min(.145,.45*per));
  const size=clip((n.end-n.at)/per);
  const pos=clip((t-n.at)/max(.05,n.end-n.at));
  const pitch=k=>{
   const p=curve[k],q=curve[k+1]??p;
   return lerp(p[1],q[1],clip((t-p[0])/max(.01,q[0]-p[0])));
  };
  // A pulsed descending note owns a moving plane. Register fall
  // sets its opening, the overtone structure bends each edge and the
  // recording's own rhythmic asymmetry shears its direction of travel.
  const axis=.09+id.depth*.47+.35*id.attack;
  const spread=.18+.45*clip(span/12);
  const curveBend=id.curve*id.cut*.15;
  const tip=clip(n.pitch/120);
  for(let j=0;j<min(i+1,10);j++){
   const y=(.22+.38*size)*(clip((first-pitch(i-j))/span)*2-1);
   const opacity=power*(j===0?1:.41*(1-j/10)**2);
   const r=.13+.34*size-.085*pos;
   for(const side of [-1,1]){
    const a=side*(axis*.46+spread*pos)+id.turn*.38;
    const x=side*(.065+r*.74+.078*sin(pos*PI))+.14*id.lilt+.10*id.turn*(1-pos);
    mark(x,y+.07*cos(a)+side*id.bias,a,r,.083+.036*strike,j===0?A:B,opacity,opacity*strike,.54*side*tip,.65*id.rim,0,id.corner,curveBend);
    if(id.echoPitch>.28&&j===0)mark(x,y-.13,a,r*.56,.043,B,opacity*.68,strike*.55,-.53*side,0,0,id.hinge,curveBend*.7);
   }
  }
 }
 // Differentiate tongued notes from sustained tones. Keep the chord
 // in place between attacks. Open a new band of light only when a
 // measured overtone stack and a measured edge agree on another note.
 function articulated(a,g,power){
  const notes=a.notes,j=notes.findLastIndex(n=>n.at<=t);
  if(j<0)return;
  const n=notes[j],prior=notes[max(0,j-1)],dt=t-n.at;
  const u=dt/n.unit;
  const p=lerp(prior.pitch,n.pitch,ease(u/.83));
  const level=(p-a.low)/a.spread;
  const ringing=(1-ease((u-.11)/.86)),air=1-ease((u-.22)/1.48);
  const punch=ringing*(.67+.33*n.v),tone=.12+.25*air+.74*punch;
  const y=.68*(.5-level),spread=.24+.36*level+.13*id.rim;
  const shade=tint(ink.gold,.37*(n.brightness-.5)+.18*id.bias);
  const teeth=climax?2+round(id.branch*1.65):2;
  const turn=.22*id.turn;
  const reach=.67+.18*n.brightness;
  for(const side of [-1,1]){
   for(let k=0;k<teeth;k++){
    const v=k/(teeth-1),angle=turn+side*((v-.5)*spread*1.43+.14*(level-.5));
    const r=reach*(.81+.14*cos(v*PI+id.bias)+.06*air);
    const z=k===0?shade:tint(ink.orange,-.44*v-.17*id.curve);
    const d=.045+r*.5;
    const w=(.052+.015*id.hinge+.022*punch)*(1-.21*v);
    const light=power*tone*(1.26-.41*v);
    mark(side*d*cos(angle),y+side*d*sin(angle)+(v-.5)*.15,angle,r*.5,w,
      z,light,light*punch*(k===0?.9:.28),side*.49,0,0,id.hinge,.044*id.curve*(v-.5));
    // The attack starts at the throat and lights the flared rim.
    const edge=r+.036;
    mark(side*edge*cos(angle),y+side*edge*sin(angle)+(v-.5)*.15,angle,
      .04+.017*punch,w*1.43,shade,light*(.23+.84*punch),.85*punch*power,side*.26,0,0,id.corner);
   }
  }
  mark(0,y,turn,.094,.091+.025*punch,shade,tone*power,.88*punch*power,0,0,0,.09);
 }
 function play(a,g,A,B,power){
  if(a.kind==='stabs'){articulated(a,g,power);return}
  const chime=a.kind==='chime',syllable=a.kind==='syllable';
  for(const [j,n] of a.notes.entries()){
   const dt=t-n.at;
   if(dt<0)break;
   if(t>n.end+a.tail)continue;
   const age=clip(dt/(n.end-n.at+.001));
   const onset=n.articulations?.findLast(x=>x<=t)??n.at;
   const hit=1-ease((t-onset)/min(.29,.72*per));
   const p=power*(.66+.34*n.v)*(1-ease((t-n.end)/a.tail));
   const v=(n.pitch-a.low)/a.spread;
   const u=j/max(1,a.notes.length-1);
   if(n.contour?.length)glide(n,g,A,B,p);
   else if(chime){
    const x=id.hand*(u-.5)*1.43,y=.58-v*1.16-.12*hit;
    const theta=.49*id.turn+.32*(v-.5);
    const k=p*(1-ease(dt/(n.end-n.at+a.tail)));
    mark(x,y,theta,.09+.051*hit,.127+.07*hit,ink.gold,k*1.5,.88*hit,.12,.11*age,0,id.hinge);
    mark(x,y+.16+age*.22,theta,.067,.17*(1-age)+.03,B,k*.77,hit*.28,.37,0,0,id.corner);
   }else if(syllable){
    const side=id.hand*(j%2?1:-1);
    const d=(.22+.47*ease(age))*(1-.22*id.rim);
    const y=(.42+.20*sin(PI*u+.35*id.turn)+.16*(.5-v))*cos(.57*id.turn);
    const theta=id.turn*.65+side*(.17+.39*age+id.bias)+.24*g.curl;
    const k=p*(1-ease((dt-.094)/(n.end-n.at+a.tail*.61)));
    const accent=tint(A,2.65+id.lilt);
    mark(side*d,y,theta,.13+.128*hit,.103+.045*hit,accent,k*1.68,hit*.56,side*.53,.22,0,id.hinge,.074*id.curve);
    if(climax&&id.echoPitch>.24)mark(-side*d,y*.9,-theta,.088+.071*hit,.075,B,k*.86,hit*.28,-side*.38,0,0,id.corner);
    if(climax)mark(side*(d+.19),y+.06,theta,.063,.132,A,k*.61,hit*.46,side*.38,0,0,id.corner);
   }else{
    // The voice traces the joints established by its own phrase.
    // A held note owns one continuous span. Its pitch assigns a register,
    // the measured interval to the next note supplies its tangent.
    const d=g.design,m=d.motif;
    if(!m.nodes.length)continue;
    const register=clip(v),advance=ease(age);
    const distance=z=>abs(step(n.pitch,z.pitch+d.transpose))+.8*abs(z.u-u);
    const node=m.nodes.reduce((a,b)=>distance(a)<=distance(b)?a:b);
    const next=a.notes[j+1],before=a.notes[j-1];
    const delta=next?step(next.pitch,n.pitch):before?step(n.pitch,before.pitch):0;
    const tangent=m.axis+.43*node.tilt+.13*delta*advance;
    const centre=.51*Math.tanh((69-n.pitch)/14)+.21*(.5-register);
    const stretch=ease((dt+.042)/min(max(.14,n.end-n.at),per));
    const length=(.13+.27*stretch+.51*node.span)*(.86+.29*d.range);
    const width=.069+.071*n.v+.024*hit;
    const bend=.21*Math.tanh(node.tension+m.twist+.19*delta);
    const reach=.14+.37*stretch+.047*d.echo;
    const order=m.reflect?2:min(climax?4:2,m.order);
    const angle=tangent+.29*d.direction*advance+.15*m.twist*node.lag;
    for(let k=0;k<order;k++){
     const axis=m.axis+k*tau/order,C=cos(axis),S=sin(axis);
     const x=order>1?reach:.67*node.x+.14*delta/6;
     const y=centre*(order>1?.44:1)+.38*node.y+.19*(advance-.5)*d.direction;
     const dx=x*C-y*S,dy=y*C+x*S;
     const slope=angle+k*tau/order;
     const weight=p*(.86+.32*hit);
     mark(dx,dy,slope,length,width,k%2?B:A,weight,.55*hit,
      .52*(1-2*register),m.aperture*.76,m.twist*.3,m.bevel,bend);
     if(climax&&node.fork)mark(dx-width*sin(slope)*1.8,dy+width*cos(slope)*1.8,slope,
       .72*length,.047,B,weight*.7,.32*hit,.19,0,0,id.hinge,.8*bend);
    }
   }
  }
 }
 // The attack changes light immediately. A displacement must
 // accelerate and decelerate. No keyframe queue, no time stepping.
 function force(events,now){
  let z=0;
  for(let i=events.findLastIndex(e=>e[0]<=now);i>=0;i--){
   const [at,v]=events[i],elapsed=now-at;
   if(elapsed>.31)break;
   const pulse=1-ease(elapsed/min(.31,.68*per));
   z=max(z,pulse*ease((v-.58)/.35));
  }
  return z;
 }
 // A noise pulse and the sound underneath it inhabit one structure.
 // Four mirrored walls enclose a dark opening. The spectral balance
 // shapes their curvature and depth. Only the measured edges ignite.
 // The onset train plays one unfolding contour. The pulse can light
 // its ends without resetting either the span or the phrase's progress.
 function unfolding(a,g,A,B,returning,exit=0){
  const at=returning?a.start:a.soundStart;
  if(t<at){duck=returning?1:0;return}
  const u=clip((t-at)/max(.1,a.end-at));
  const head=returning?1-u:u;
  const attack=a.notes.findLast(n=>n.at<=t);
  const pop=attack?attack.v*(1-ease((t-attack.at)/min(.22,(a.interval||per)*.68))):0;
  const start=returning?ease((t-at)/(.72*per)):ease((t-at+.02)/.095);
  const end=returning?ease((a.end-t)/(.82*per)):1;
  // A short, bass-free reprise remembers the proportions of the first
  // phrase at the scale of the remaining sound.
  const first=s.composition.textures[0];
  const scale=returning?.24+.38*clip((a.end-at)/max(per,first.end-first.soundStart)):1;
  const reach=(.145+.74*ease(head)+.055*id.aspect)*scale;
  const opening=(.18+.39*ease(head))*scale;
  const spread=ease((head-.3)/.49);
  const arc=.14+.21*id.branch;
  duck=returning?1-start:exit**2;
  const pieces=14;
  for(const side of [-1,1])for(const sign of [-1,1]){
   const sideLight=sign>0?1:spread;
   if(!sideLight)continue;
   const path=v=>scale*(1-spread)*.105-sign*(opening*v+scale*arc*spread*Math.sin(PI*v)*.44);
   for(let j=0;j<pieces;j++){
    const u0=j/pieces,u1=(j+1)/pieces,k=(u0+u1)/2;
    const x0=side*u0*reach,x1=side*u1*reach,y0=path(u0),y1=path(u1);
    const width=(.049+.025*id.aspect+.025*k+.01*pop)*Math.sqrt(scale);
    const tip=pop*(.23+.77*k);
    const power=start*end*sideLight*(.51+.36*k+.73*tip)*(1-exit)**2;
    mark((x0+x1)/2,(y0+y1)/2,Math.atan2(y1-y0,x1-x0),hypot(x1-x0,y1-y0)*.65+.017,width,
      side===sign?A:B,power,tip*.86*(1-exit),0,0,0,.24);
   }
  }
 }
 // The bass brings back the intervals and timing of the last call as a
 // complete chord. Its two sides expand together. Each low attack passes
 // the highlight to the next interval. The snare owns the outside ends.
 function cadence(b,A,B,power){
  const row=b.run.at(-1),notes=row.notes,count=notes.length;
  const hits=s.feet.filter(n=>n[1]>.74&&n[0]>=b.start-per/8&&n[0]<=t);
  const last=hits.at(-1);
  const low=last?last[1]*(1-ease((t-last[0])/(.84*per))):0;
  const accent=s.backbeat.findLast(n=>n[0]<=t&&n[1]>.74);
  const high=accent?accent[1]*(1-ease((t-accent[0])/(.58*per))):0;
  const arch=sin(PI*clip((t-b.start)/(b.end-b.start)));
  const turn=row.axis*.37+.095*id.turn+.12*b.answer*row.side;
  const c=cos(turn),d=sin(turn);
  const space=max(.1,row.end-row.at);
  for(const [j,n] of notes.entries()){
   const u=j/max(1,count-1),fraction=(n.at-row.at)/space;
   const lo=last?ease((t-last[0])/(.38*per))*(1-ease((t-last[0])/(1.4*per))):0;
   const hi=accent?ease((t-accent[0])/(.4*per))*(1-ease((t-accent[0])/per)):0;
   const x=.125+.665*(.74*u+.26*fraction);
   const y=.52+.18*n.lean-.11*arch*sin(PI*u);
   const width=.075+.025*id.aspect+.024*low;
   const h=.095+.052*u+.03*n.duration/per+.067*hi;
   const lead=j===hits.length%count;
   const powerUp=lead?low:0;
   for(const side of [-1,1])for(const sign of [-1,1]){
    const X=x*side,Y=y*sign;
    const a=turn+PI/2+side*sign*(.52-.4*u+.22*n.lean+.17*arch+.67*hi-.4*lo);
    mark(c*X-d*Y,c*Y+d*X,a,h,width,j%2?B:A,
     power*(.54+.41*low+.58*powerUp+.64*high*u),power*(.75*powerUp+.65*high*u),
     sign*.27*n.lean,0,0,.33+.18*id.hinge);
   }
  }
  const r=.105+.047*low;
  mark(0,0,PI*.25+turn,r,r,ink.gold,power*(.68+.64*low),low*power,0,0,0,.43);
 }
 function texture(a,g,A,B,level){
  const [lo,mid,high,air]=a.balance;
  const at=clip((t*a.rate-a.from)/max(1,a.envelope.length-1));
  if(t<a.soundStart)return;
  const breath=sample(a.envelope,at);
  const brilliance=sample(a.colour,at);
  const bloom=.35+.65*ease((t-a.soundStart)/.11);
  level*=bloom;
  const note=a.notes.findLast(v=>v.at<=t);
  const dt=note?t-note.at:Infinity;
  const beat=note?note.v*(1-ease(dt/(a.interval*.68))):0;
  const pivot=.38*g.axis+.27*id.turn;
  const c=cos(pivot),d=sin(pivot);
  const radius=(.40+.36*mid+.12*id.span)*(.62+.18*breath+.34*brilliance);
  const depth=.16+.12*lo+.11*high;
  const wing=.48+.32*lo+.15*id.hinge;
  const n=3+round(2*high+2*a.contrast);
  for(const side of [-1,1])for(let j=0;j<n;j++){
   const u=(j+.5)/n,b=2*u-1;
   const v=1-b*b;
   const x=radius*wing*b;
   const y=side*radius*(.13+depth*v+.13*(1-abs(b))+.054*id.curve*b);
   const alpha=pivot+side*Math.atan((-.26*Math.sign(b)-2*depth*b+.054*id.curve)/wing);
   const half=radius*wing/n*(.98+.31*abs(b));
   const w=.048+.047*v+.038*air;
   const edge=.26+.74*abs(b),flare=beat*edge;
   const light=(.055+.31*breath+.58*brilliance)*(.58+.42*v);
   mark(c*x-d*y,d*x+c*y,alpha,half,w,A,level*(light+flare),level*flare*.8,
       -.36*b,0,0,.24+.34*id.hinge,side*.012);
   const outside=y+side*(.098+.065*high);
   mark(c*x-d*outside,d*x+c*outside,alpha,.83*half,.044,
    B,level*(.042*breath+1.5*beat),level*beat*.72,-.23*b,0,0,.32);
  }
 }
 function frame(now,index,kick,snare,expression){
  motion=expression||null;
  t=now;K=force(s.feet,t);S=force(s.backbeat,t);plate.fill(0);
  const q=s.scenes[index],p=parts[index],g=p.layout;
  climax=!!q.payoff;
  // A loud scene is a few bold shapes (Lloyd 2026-12-17): one mark for each drum hit,
  // no second figure where a connected line already owns the picture, and the dashes round a
  // called phrase join into arcs.
  loud=ease((q.energy-.55)/.15);
  const A=g.design.lead;
  let B=g.design.answer;
  if(hypot(...A.map((v,j)=>v-B[j]))<.57)B=tint(A,2+id.spacing);
  const noise=s.composition.textures.find(a=>a.start<=t&&t<a.end);
  const recall=s.composition.development.recall;
  if(continuous&&(noise||recall&&t>=recall.start&&t<recall.end)){
   front=0;velocity=0;position=0;textureHit=0;voicePulse=0;
   const origin=noise?q:s.scenes[0];
   unfolding(noise||recall,g,ink[origin.A],ink[origin.B],!noise);
   return;
  }
  if(continuous&&index){
   const prev=s.composition.textures.find(a=>abs(a.end-q.start)<1e-4);
   if(prev&&t<prev.end+per*.5){
    const origin=s.scenes[index-1];
    front=velocity=textureHit=voicePulse=0;
    unfolding(prev,g,ink[origin.A],ink[origin.B],false,ease((t-prev.end)/(.5*per)));
    return;
   }
  }
  if(noise&&!continuous){
   duck=0;voicePulse=0;
   texture(noise,g,A,B,1);
   return;
  }
  // Novel entries have priority from their measured first onset. The
  // architecture stays intact as its lighting yields to the new voice.
  const sounding=p.actors.map(j=>layers[j]).filter(a=>t>=a.start&&t<a.end+a.tail);
  // Keep the most prominent register through an overlap. Rank the
  // whole sustained line, never individual frames or spectral bins.
  const featured=sounding.filter(a=>a.kind==='held'&&!a.notes[0].contour)
   .sort((a,b)=>b.priority-a.priority||a.start-b.start).slice(0,climax?2:1);
  const lanes=sounding.filter(a=>a.kind!=='held'||a.notes[0].contour||featured.includes(a));
  const block=p.calls.find(b=>t>=b.start&&t<b.end);
  const rhythm=p.drums.find(b=>t>=b.start&&t<b.end);
  const resolve=p.arrivals.find(b=>t>=b.start&&t<b.end);
  const fill=p.fills.find(b=>t>=b.start&&t<b.end);
  const envelope=a=>ease((t-a.start+.021)/min(.31,per*.72))*ease((a.end-t)/per);
  const vocals=lanes.some(a=>a.kind==='syllable');
  // Joined surfaces receive their own travelling accents rather than a
  // second silhouette on top of a coherent held line.
  voicePulse=0;
  for(const line of lanes){
   if(line.kind==='texture')continue;
   for(const [j,n] of line.notes.entries()){
    if(n.at>t)break;
    const at=n.articulations?.findLast(x=>x<=t)??n.at;
    const dt=(t-at)/per;
    const strength=(1-ease(dt))*(line.kind==='syllable'?1:.6)*n.v;
    if(strength>voicePulse){
     voicePulse=strength;
     voiceSide=id.hand*(j%2?1:-1);
     voicePlace=clip(.32+.32*step(n.pitch,q.root)/6+.53*dt);
    }
   }
  }

  const levelOf=a=>{
   const event=a.notes[0],solo=!!event.contour;
   const decay=(1-ease((t-a.end)/a.tail))*(solo||a.kind==='chime'||a.kind==='stabs'?1:.38+.62*ease((t-a.start+.021)/min(.14,per*.34)));
   const newEntry=1-ease((t-a.start)/(per*4));
   const main=solo||a.kind==='chime'||a.kind==='stabs';
   const focus=main?1:a.kind==='held'?(vocals?.78:1):1;
   const strength=focus*(main?1:(.4+.47*a.priority+.13*newEntry));
   return decay*strength*(main?1:.96-.35*envelopeOfBlock);
  };
  // The lead enters on the recorded attack. Outgoing voices
  // fade only as the first note opens, keeping the stage occupied.
  const transfer=block?min(.52,max(.28,per*.83)):1;
  const envelopeOfBlock=block?ease((t-block.start)/transfer)*ease((block.end-t)/per):0;
  const special=lanes.filter(a=>a.notes[0].contour||a.kind==='chime'||a.kind==='stabs');
  const focus=max(0,...special.map(a=>levelOf(a)*(a.kind==='stabs'?1:ease((t-a.start+.012)/min(.14,per*.31)))));
  // Quiet ornamentation on an already tied part belongs on its outline.
  const soloOpacity=surface*focus;
  const separated=1-surface;
  duck=surface*(1-.92*soloOpacity);

  // Give a sustained solo or a new syllabic line first refusal;
  // independent drums occupy the rest of the space on a lighter plane.
  const called=lanes.reduce((n,a)=>a.kind==='syllable'?max(n,levelOf(a)):n,0);
  const lead=lanes.reduce((n,a)=>a.kind==='held'?max(n,levelOf(a)):n,0);
  const openVoice=clip(lead+called);
  const beats=rhythm?envelope(rhythm)*(1-.98*openVoice):0;
  const arrival=resolve?envelope(resolve):0;
  if(continuous){
   // A picked-out gesture can take the stage. A normal sustained
   // vowel, a click or a snare is an articulation of the existing form.
   // Amplitude is instantaneous. Its motion is tied to the sung length.
   front=0;position=0;velocity=0;textureHit=0;
   for(const line of lanes){
    const n=line.notes.findLast(n=>n.at<=t);
    if(!n||t>=n.end+per*.36||!['held','syllable'].includes(line.kind))continue;
    const age=t-n.at;
    const energy=(.45+.55*n.v)*(1-ease((t-n.end)/(.36*per)));
    const flash=(1-ease(age/(.58*per)))*energy;
    if(energy>front){
     front=energy;
     position=clip(.28+.4*(n.pitch-line.low)/line.spread+.3*ease(age/max(.1,n.end-n.at)));
    }
    velocity=max(velocity,flash);
   }
   // Interlocking percussion is applied once, after the sustained
   // voice and its accompanying notes have been composited.
   const resolving=resolve?.run.at(-1)?.pause;
   const leadsInto=block&&p.arrivals.some(a=>a.run.at(-1)?.pause&&abs(a.start-block.end)<.001);
   const take=block?ease((t-block.start+.025)/min(.31,per*.59))*(leadsInto?1:ease((block.end-t)/per)):0;
   const transition=resolving?ease((t-resolve.start)/(.54*per)):0;
   const chorus=resolving?ease((resolve.end-t)/per):0;
   const feature=max(focus,take,chorus);
   duck=surface*(1-feature)**2;
   const enter=index?ease((t-q.start+1/48)/min(.38,.67*per)):1;
   const level=(q.relation==='pulse'&&!q.closed?1:(1-surface)*(1-loud*ease((surface-.5)/.3)))*(1-feature)**2;
   if(enter<1)body(parts[index-1],s.scenes[index-1],level*(1-enter));
   body(p,q,level*enter);
   if(resolving){
    const level=chorus*(1-focus)*(1-take);
    if(transition<1){
     const row=resolve.run.at(-1),prior=s.scenes.findLast(scene=>scene.start<resolve.start)??q;
     for(const side of [-1,1])call(row,side,(1-transition)*level,resolve.answer,g,ink[prior.A],ink[prior.B]);
    }
    cadence(resolve,ink[q.A],ink[q.B],transition*level);
   }
   if(block&&take>0)motif(block,g,ink[q.A],ink[q.B],Math.sqrt(take)*(1-focus));
   for(const line of special){
    const power=levelOf(line);
    if(power>.004)play(line,g,A,B,power);
   }
   return;
  }
  const accentWeight=clip(max(1.3*focus,envelopeOfBlock,1.14*beats,1.12*arrival,max(1.13*lead*(1-called),called*.24)));
  const priorTexture=s.composition.textures.find(a=>abs(a.end-q.start)<1e-4);
  const enter=q.entrance ? .58+.42*ease((t-q.start)/min(.12,per*.4)):
   index?ease((t-q.start+1/48)/(priorTexture?.18:q.cutIn?.18:per*.96)):1;
  const opacity=(q.relation==='pulse'&&!q.closed?1:separated)*(1-.996*accentWeight)**2;
  if(enter<1&&priorTexture){
   const old=s.scenes[index-1];
   texture(priorTexture,parts[index-1].layout,ink[old.A],ink[old.B],1-enter);
  }else if(enter<1)body(parts[index-1],s.scenes[index-1],opacity*(1-enter));
  body(p,q,opacity*enter);
  if(rhythm&&beats>0)drums(rhythm,g,A,B,beats*separated*(1-.99*max(focus,envelopeOfBlock,arrival))**2,
   separated*(1-openVoice)**2*(1-.97*max(focus,envelopeOfBlock,arrival))**2);
  if(resolve&&arrival>0){
   // Re-orchestrate the intervals of the last call. A wide jump
   // separates registers into banks. A close line keeps the notes in
   // angular order. Repeated pitches join on one hollow articulation.
   const row=resolve.run.at(-1),notes=row.notes,n=notes.length;
   const span=max(.12,row.end-row.at);
   const range=max(...notes.map(n=>n.pitch))-min(...notes.map(n=>n.pitch));
   const separate=ease(range/12),origin=row.pitch*PI/6;
   const v=ease((t-resolve.start)/bar);
   const wave=ease((t-resolve.start)/max(per,resolve.end-resolve.start));
   const turn=id.turn+id.hand*(.4*v+wave*(PI-.13*range))+.13*row.axis;
   const C=cos(turn),D=sin(turn);
   for(let j=0;j<n;j++){
    const note=notes[j],u=(note.at-row.at)/span;
    const next=notes[j+1],d=note.pitch-notes[max(j-1,0)].pitch;
    const delta=(next?.pitch??0)-note.pitch;
    const azimuth=PI*(.56*j/n+.44*u*(n-1)/n);
    const length=.21+.06*v+.04*S+.052*note.lean;
    const depth=.15+.18*v+.03*note.lean-.08*K;
    const wide=.091+.049*id.span+.055*K;
    const place=.48+.19*note.lean+.065*sin(origin);
    const elevation=1.28*(.32*j/(n-1)+.68*u-.5);
    const lean=.53*Math.tanh(delta*.27)+.37*id.bias;
    for(const side of [-1,1]){
     const x=side*lerp((depth+length)*cos(azimuth),place,separate);
     const y=side*lerp((depth+length)*sin(azimuth),elevation,separate);
     const angle=turn+lerp(azimuth,lean+id.hand*.17*wave,separate)+(side<0?PI:0);
     mark(C*x-D*y,D*x+C*y,angle,length,wide,j%2?A:B,
       separated*arrival*(.8+.42*K)*(1-.98*focus)**2,.46*K,
       .36*note.lean,d===0&&j?.69:id.rim*.67,.23*id.curve,id.corner*.74,
       .085*Math.tanh(.23*d));
    }
   }
  }
  if(block)motif(block,g,A,B,separated*(1-.96*focus)**2*ease((block.end-t)/per));
  for(const a of lanes){
   const solo=a.notes[0].contour||a.kind==='chime'||a.kind==='stabs';
   const accompaniment=a.kind==='syllable'&&special.some(l=>l.kind==='stabs');
   const trim=!climax&&a.kind==='held'&&called>0?1-.94*called:1;
   const power=levelOf(a)*trim*(solo?1:accompaniment?.94:separated*(1-.98*focus)**2*(1-.97*envelopeOfBlock)**2*(1-.42*beats)**2*(1-.82*arrival)**2);
   // A held part keeps its own coordinate system across a
   // downbeat. The palette can change under it without rotating it.
   const anchor=parts[max(0,s.scenes.findLastIndex(x=>x.start<=a.start))].layout;
   if(power>.004)play(a,anchor,A,B,power);
  }
  if(climax&&fill)for(const [j,n] of fill.notes.entries()){
   const dt=t-n.at;if(dt<0||dt>per*.68)continue;
   const u=j/max(1,fill.notes.length-1),x=(2*u-1)*.79;
   const v=n.v*(1-ease(dt/(per*.68)));
   mark(x,n.side*(.77-.145*cos(g.axis+u*PI)),id.turn,.066,.091,B,v*separated,v*.76,-id.bias,0,0,id.hinge);
  }
 }
 function add(x,y,o,core){
  const i=round(x*22+21.5),j=round(y*17+16.5);
  const p=4*(j*W+i);
  if(i<0||i>=W||j<0||j>=H){o[0]=o[1]=o[2]=0;return 0}
  if(continuous){
   // Pitch traces both halves without creating another silhouette.
   const ridge=clip(1-abs(abs(x)-position)/.28);
   const glint=velocity*(.18+.82*ridge)+textureHit*(.36+.64*abs(x));
   const intensity=1+.34*front*ridge+1.05*glint;
   for(let c=0;c<3;c++)o[c]*=intensity;
   core+=.43*glint*clip(max(...o)*4);
  }
  // A tied note can illuminate an articulated edge. In a passage
  // dominated by separate voices it never adds a competing outline.
  const cover=clip(5*max(plate[p],plate[p+1],plate[p+2]));
  const sustain=duck*(cover+(1-cover)*ease(surface));
  for(let c=0;c<3;c++)o[c]=o[c]*sustain+plate[p+c];
  if(surface&&voicePulse>0){
   const reach=clip(1-abs((voiceSide>0?x:y)-voicePlace*2+1)/.26);
   const lift=voicePulse*reach*surface;
   for(let c=0;c<3;c++)o[c]*=1+.23*lift;
  }
  return max(core*sustain,plate[p+3]);
 }
 return {frame,add};
}

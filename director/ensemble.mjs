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
 let t,K,S,duck=0,pitchDrift=0,voicePulse,voiceSide,voicePlace;
 const continuous=s.composition.development.continuous;
 let front=0,velocity=0,position=0,textureHit=0,treble=0,bass=0;
 // One convex, tapered element. Exponent controls the cross-section,
 // a displaced cutout the wall, a ridge the direction of incident light.
 // Facing parts meet with a maximum instead of additive white clipping.
 function mark(x,y,a,length,width,pigment,power,heat=0,taper=0,cut=0,lip=0,corner=.5,bend=0){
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
 // Place an object on a pitch contour. Sequential attacks carve distances
 // along it. The amount of return in the music bends that plane into a fan.
 // Phase is integrated from beats. Nothing advances while a note is held.
 function body(p,q,opacity){
  if(opacity<.005)return;
  const played=([a])=>a>=q.start&&a<q.end&&a<=t&&t-a<per*2;
  if(!p.events.some(played)&&!p.strikes.some(played)&&
     !p.sustains.some(a=>a.start<=t&&t<a.end))return;
  const g=p.layout,age=max(0,t-q.start),st=clip(age/(q.end-q.start));
  const swell=q.swell?ease((t-q.swell[0])/max(.1,q.swell[2])):1;
  const anticipation=q.pressure?ease(1-(q.pressure-t)/(2*bar)):0;
  const A=tint(ink[q.A],.38*id.curve+.46*q.tilt);
  let B=tint(ink[q.B],.58*id.lilt-.32*q.tilt);
  if(hypot(...A.map((v,j)=>v-B[j]))<.42)B=tint(A,1.7+id.spacing);
  const previous=p.events.findLast(n=>n[0]<=t);
  const hold=p.sustains.find(v=>t>=v.start&&t<v.end);
  const time=hold?t-min((t-hold.start)*.73,(hold.end-t)*.64):t;
  const z=(time-q.start)/bar;
  const breathe=sin(z*PI*.62+g.phase);
  const dialog=p.dialogues.find(b=>b.start<=t&&b.end>t);
  const reply=dialog?.rows.findLast(r=>r.at<=t);
  const fade=q.close||q.role==='outro'?(.5+.5*ease((s.endOfMusic-t)/(3*bar))):1;
  const entry=!q.start?.31+.69*ease(t/(bar*1.38)):1;
  const radius=g.size*(.92+.065*breathe+.065*ease(st)+.058*K)*(.41+.59*swell)*(1-.37*anticipation)*fade*entry;
  const motion=(1+.5*(q.returning?1:0))*(st-.5);
  const incline=g.axis+.32*id.lean*breathe+g.shift*motion*(1+.42*q.energy);
  const live=p.events.filter(n=>n[0]<=t&&t-n[0]<per*1.36);
  const last=previous?1-ease((t-previous[0])/per):0;
  const tilt=previous?step(previous[2],q.root)/6*ease((t-previous[0])/.13):0;
  const pitch=g.poise;
  // Before the peak a phrase gets one coherent outline. It can open
  // into a pair when the music asks and answer across the centre.
  const rows=q.payoff?g.turns:min(2,g.turns);
  const count=max(2,min(g.n,q.payoff?round(9/rows):rows>1?2:3));
  const peak=q.payoff?1:0;
  // A point on the phrase can be a hinge, the centre of a plate, or
  // a negative opening. This construction is made from this song's
  // sequence of intervals and the spacing of its actual drum accents.
  const span=1.15*g.curl+.26*id.balance+.31*g.swing*sin(z*1.3);
  const woven=id.rim+.46*g.echo;
  const twin=g.reflection&&(q.payoff||rows===1)&&rows<3&&(g.n<=4||rows===1);
  const copies=rows*(twin?2:1);
  for(let j=0;j<count;j++){
   const u=(j+.5)/count,b=2*u-1,v=sample(pitch,u),slope=sample(pitch,u+.13)-sample(pitch,u-.13);
   const slot=g.attacks.length?g.attacks[j%g.attacks.length]:null;
   const offset=slot===null?0:id.rhythm[slot];
   const interval=g.attacks.length?((g.attacks[(j+1)%g.attacks.length]-slot+16)%16||16)/16:1/count;
   const swing=sin(g.phase+u*PI*(1.2+id.span)+PI*z*.66);
   let excitation=0;
   for(const n of live){
    const distance=abs(step(n[2],q.root)-v*4);
    const power=(1-ease((t-n[0])/(per*1.36)))*(.55+.45*n[1]);
    excitation=max(excitation,power*exp(-distance*distance*.29));
   }
   // A rhythmic slot only fires if it was actually played.
   const beat=p.strikes.reduce((k,[at,strength,cell,returns])=>cell===slot&&at<=t?max(k,strength*(returns?1.12:.85)*(1-ease((t-at)/(.87*per)))):k,0);
   const rise=.075*excitation*ease((t-(previous?.[0]??t))/.11)+.065*beat*offset*K;
   const roll=.09*g.swing*swing;
   const arms=rows>=2;
   const centre=twin?.36+.13*id.spacing:arms?.48:.01;
   const curve=(arms?.41:.68)*span;
   const longitudinal=(arms?.57:.85)*b*(1-.12*abs(curve))+.15*g.swerve*v;
   const axial=centre+(twin?.10:.23)*v+roll+.25*curve*(1-b*b)+.13*tilt*last+rise;
   const bend=b*curve;
   const axis=longitudinal*cos(bend)-axial*sin(bend);
   const cross=longitudinal*sin(bend)+axial*cos(bend);
   const angle=bend+.58*slope+id.turn*.64+.4*id.lilt*swing;
   const latch=.38+.56*id.hinge;
   const thickness=(.061+.058*id.aspect+.036*q.energy+.036*excitation+.018*K)/Math.sqrt(max(1,copies*.58));
   const half=(.133+.28*interval+.078*g.swerve+.073*excitation+.041*S)/Math.sqrt(max(1,copies*.61));
   const scale=1/max(1,hypot(axis,cross)*radius+half*.9);
   for(let c=0;c<copies;c++){
    const side=twin&&c%2?-1:1;
    const theta=incline+tau*floor(c/(twin?2:1))/rows;
    const shade=(c+j%2)%2?B:A;
    const along=axis*radius,perp=cross*radius*side;
    const x=(along*cos(theta)-perp*sin(theta))*scale;
    const y=(along*sin(theta)+perp*cos(theta))*scale;
    const a=theta+side*angle+(id.corner-.5)*PI*.85+side*g.variation*.08;
    const energy=.39+.24*offset+.24*excitation+.27*beat+.2*peak+.16*(1-abs(b));
    const floorLight=reply?(reply.side===side?.95:.24):1;
    const startPulse=.39+.61*ease((age+per*.44)/(per*(.8+u*.77)));
    const light=energy*opacity*floorLight*startPulse;
    const tip=max(beat*.42,excitation*.54,S*.23);
    const aperture=.64*ease((woven-.62)/.53)+.09*sin(st*PI);
    const shear=(id.cut-.5)*.8+.25*slope;
    mark(x,y,a,half*scale,thickness,shade,light,tip,shear,aperture,.35*id.curve,id.corner,.16*id.curve*(1-id.cut)*side);
    if(peak&&count*copies<8){
     const h=side*thickness*(1.35+.84*latch);
     mark(x-sin(a)*h,y+cos(a)*h,a,half*.67,.046+.018*K,shade===A?B:A,light*(.38+.34*peak),tip*.58,-shear,0,0,id.hinge);
    }
   }
  }
 }

 // Repeated statements use their internal rhythm, including a real
 // suspension. The lead advances one solid face per recorded note.
 function call(row,side,power,answer,g,A,B){
  if(power<.005)return;
  const n=row.notes.length,span=max(.1,row.end-row.at);
  const gaps=row.notes.slice(1).map((note,j)=>note.at-row.notes[j].at);
  const pause=gaps.at(-1)>max(per,span*.5);
  const open=gaps[0]>max(per,span*.5);
  const cadence=ease((t-row.end)/(.66*per));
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
     mark(x+.73*cos(a2),y+.73*sin(a2),a2+PI/2,.112*rise,.051*rise,side>0?A:B,strength*.67,hot,.32*v.lean,0,0,id.rim);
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
   const gap=r.end-r.notes.at(-2).at;
   if(gap>max(per,(r.end-r.at)/2)){
    // The answer has to earn the empty half of the stage. The first
    // statement is one-sided until its last recorded pitch arrives.
    const reply=continuous?(r.cadence||block.answer?ease((t-r.end)/(.62*per)):0):(.7+.3*ease((t-r.end)/per));
    if(reply>0)call(r,-r.side,p*reply,block.answer,g,A,B);
   }
   else if(join)call(r,-r.side,p*ease((t-r.end)/per),block.answer,g,A,B);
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
    mark(x0-side*(h+.10)*sin(theta),y0+side*(h+.10)*cos(theta),theta,w*.64,.054,j?A:B,stroke*.65,sync*.4*attack,0,0,0,id.corner);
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
    // Register separates voice positions. Coincident pitches face
    // one another while a wide pitch range cuts independent apertures.
    const y=.205*Math.tanh((69-n.pitch)/8)+.158*(.5-v)+pitchDrift;
    const phase=id.phase+.27*id.balance+.12*id.hand*a.return;
    const transverse=id.turn*.74+id.bias*.42;
    const travel=ease((dt+.03)/max(.10,min(2*per,n.end-n.at)));
    const strain=(.4+.6*id.separation)*(.58+id.cut*.42);
    const arms=climax?1+round(id.echoPitch*id.span+abs(id.lilt)+.24*g.axial):1;
    const order=clip(id.attack+.32*id.span-.16);

    // Rearticulate in light first. Sustain the hinge through retriggers.
    const opening=1-ease(dt/min(.33,.82*per));
    const gap=.08+.078*id.separation-.06*opening;
    const reach=(.15+.47*ease((dt+.046)/(.58*per))+.109*opening);
    const skew=step(n.pitch,s.mood.key)/6;
    const bend=.24*id.curve*(.83-.5*order);
    const sideMotion=skew*.32+(.17+.15*strain)*sin(PI*age+phase);
    const height=(.075+.115*order+.041*opening)/Math.sqrt(arms);
    const pivot=transverse+.48*(g.axis-id.turn)+(.14+.26*abs(id.lilt))*(travel-.5)+.25*skew;
    const sing=ease((dt+.054)/.15);
    for(let k=0;k<arms;k++)for(const side of [-1,1]){
     const dir=pivot+PI*k/arms;
     const angle=dir+side*sideMotion;
     const distance=(gap+reach*.48+.045*(1-order))*(1+.13*id.balance*side);
     const h=y*(.88+.22*id.depth)+.047*(1-2*k)+side*id.bias*.24;
     const growth=.82+.18*sing;
     const x0=side*distance*cos(dir)-h*sin(dir);
     const y0=side*distance*sin(dir)+h*cos(dir);
     const outline=clip(.76*id.rim+.32*id.separation);
     const wing=reach*.54*(1-.08*k)*growth;
     const ink=k%2?B:A;
     mark(x0,y0,angle,wing,height,ink,p*(.80+.35*hit),.53*hit,side*(.56-.3*id.aspect),outline,id.bias,id.corner,bend);
     const extra=1.54*height+bend*.59;
     if(climax&&(arms===1||order>.7&&k===0))mark(x0-sin(angle)*extra,y0+cos(angle)*extra,angle,
        wing*(.42+.38*order),.045+.023*hit,B,p*.67,.42*hit,side*.29,0,0,id.hinge,bend*.68);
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
   const pulse=ease(elapsed/.095)*(1-ease((elapsed-.095)/.215));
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
  const A=tint(ink[q.A],.21*id.curve+.26*q.tilt);
  let B=tint(ink[q.B],.31*id.lilt-.24*q.tilt);
  if(hypot(...A.map((v,j)=>v-B[j]))<.57)B=tint(A,2+id.spacing);
  const noise=s.composition.textures.find(a=>a.start<=t&&t<a.end);
  const recall=s.composition.development.recall;
  if(continuous&&(noise||recall&&t>=recall.start&&t<recall.end)){
   front=0;velocity=0;position=0;textureHit=0;treble=0;bass=0;voicePulse=0;
   const origin=noise?q:s.scenes[0];
   unfolding(noise||recall,g,ink[origin.A],ink[origin.B],!noise);
   return;
  }
  if(continuous&&index){
   const prev=s.composition.textures.find(a=>abs(a.end-q.start)<1e-4);
   if(prev&&t<prev.end+per*.5){
    const origin=s.scenes[index-1];
    front=velocity=textureHit=treble=bass=voicePulse=0;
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
  const lanes=p.actors.map(j=>layers[j]).filter(a=>t>=a.start&&t<a.end+a.tail);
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
  pitchDrift=0;
  for(const [j,n] of p.events.entries()){
   if(!j||t<n[0]||t-n[0]>per*1.85)continue;
   const previous=p.events[j-1],dt=(t-n[0])/per;
   if(n[0]-previous[0]>per*2)continue;
   const travel=ease(dt/.31)*(1-ease(dt/1.85));
   pitchDrift-=step(n[2],previous[2])*.036*travel;
  }
  pitchDrift=.18*Math.tanh(pitchDrift/.18);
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
   front=0;position=0;velocity=0;textureHit=0;treble=0;bass=0;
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
   if(rhythm)for(const [i,lane] of rhythm.lanes.entries()){
    const n=lane.notes.findLast(n=>n.at<=t);
    if(!n)continue;
    const power=n.v*(1-ease((t-n.at)/(.54*per)));
    if(i)treble=max(treble,power);else bass=max(bass,power);
   }
   const resolving=resolve?.run.at(-1)?.style==='suspend';
   const leadsInto=block&&p.arrivals.some(a=>a.run.at(-1)?.style==='suspend'&&abs(a.start-block.end)<.001);
   const take=block?ease((t-block.start+.025)/min(.31,per*.59))*(leadsInto?1:ease((block.end-t)/per)):0;
   const transition=resolving?ease((t-resolve.start)/(.54*per)):0;
   const chorus=resolving?ease((resolve.end-t)/per):0;
   const feature=max(focus,take,chorus);
   duck=(1-feature)**2;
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
  const accentWeight=clip(max(1.3*focus,envelopeOfBlock,1.14*beats,1.12*arrival,1.13*max(lead,called*.62)));
  const priorTexture=s.composition.textures.find(a=>abs(a.end-q.start)<1e-4);
  const enter=q.entrance ? .58+.42*ease((t-q.start)/min(.12,per*.4)):
   index?ease((t-q.start+1/48)/(priorTexture?.18:q.cutIn?.18:per*.96)):1;
  const opacity=separated*(1-.996*accentWeight)**2;
  if(enter<1&&priorTexture){
   const old=s.scenes[index-1];
   texture(priorTexture,parts[index-1].layout,ink[old.A],ink[old.B],1-enter);
  }else if(enter<1)body(parts[index-1],s.scenes[index-1],opacity*(1-enter));
  body(p,q,opacity*enter);
  if(rhythm&&beats>0)drums(rhythm,g,A,B,beats*separated*(1-.99*max(focus,envelopeOfBlock,arrival))**2,
   separated*(1-.76*openVoice*(1-id.separation))*(1-.97*max(focus,envelopeOfBlock,arrival))**2);
  if(resolve&&arrival>0){
   const v=ease((t-resolve.start)/bar),row=resolve.run.at(-1),n=row.notes.length;
   for(let j=0;j<n*2;j++){
    const note=row.notes[j%n],u=(note.at-row.at)/max(.12,row.end-row.at);
    const angle=PI*(.56*j/n+.44*(u*(n-1)/n+floor(j/n)))+id.turn+v*id.hand*.4+(t-resolve.start)/bar*.22;
    const gap=.15+.18*v+.03*note.lean-.08*K;
    const width=.22+.065*v+.04*S;
    const h=.09+.075*id.span+.055*K;
    mark((gap+width)*cos(angle),(gap+width)*sin(angle),angle,width,h,j%2?A:B,separated*arrival*(.8+.42*K)*(1-.98*focus)**2,.46*K,.36*note.lean,id.rim*.67,.25*id.curve,id.corner*.74);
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
   const glint=velocity*(.18+.82*ridge)+textureHit*(.36+.64*abs(x))+
    treble*abs(x)+bass*(1-abs(x));
   const intensity=1+.34*front*ridge+1.05*glint;
   for(let c=0;c<3;c++)o[c]*=intensity;
   core+=.43*glint*clip(max(...o)*4);
  }
  for(let c=0;c<3;c++)o[c]=o[c]*duck+plate[p+c];
  if(surface&&voicePulse>0){
   const reach=clip(1-abs((voiceSide>0?x:y)-voicePlace*2+1)/.26);
   const lift=voicePulse*reach*surface;
   for(let c=0;c<3;c++)o[c]*=1+.23*lift;
  }
  return max(core*duck,plate[p+3]);
 }
 return {frame,add};
}

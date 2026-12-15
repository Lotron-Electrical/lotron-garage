// Deterministic player. The score is data, with no model or network calls in the render loop.
const palette={ice:[.015,.51,1],iris:[.36,.035,1],rose:[1,.018,.24],ember:[1,.033,.055],gold:[1,.41,.017],violet:[.31,.022,1],mint:[.018,1,.5]};
const {abs,min,max,cos,sin,atan2,hypot,PI}=Math;
const clamp=x=>max(0,min(1,x)), smooth=x=>clamp(x)**2*(3-2*clamp(x));
const soft=x=>abs(x)>=1?0:(1-x*x)**2;
function recent(events,t){
 let lo=0,hi=events.length;
 while(lo<hi){const i=(lo+hi)>>1;if(events[i][0]<=t)lo=i+1;else hi=i}
 return lo-1;
}
function layer(sheet,score,levels){
 const tracks=Object.fromEntries(sheet.elements.map(e=>[e.id,e.events]));
 const per=sheet.per;
 let t,scene,A,B,width,dir,phase,gain,notes,beat,bass,voice,pad,snare,hat,kick,accent,spin,pressure,open,light,age,peak,focus;
 let strokes=[];
 let hint,glowLevel;
 let shimmer=0,horns,hornTime;
 let echo,echoPhase,echoLevel;
 let start,kicks,snares,hats,ribbonWidth,flow,reflection,voiceHeight,secondary,glint;
 // Each attack has its own lifetime. No new note rewinds a travelling wave.
 function pulses(id,attack,release,hold=0){
  const list=[],ev=tracks[id];
  for(let i=recent(ev,t);i>=0;i--){
   const [at,len,p,v,family,n]=ev[i],a=t-at;
   if(a>hold+attack+release)break;
   const k=(.28+.72*v)*smooth(a/attack)*(1-smooth((a-attack-min(len,hold))/release));
   if(k>.00001)list.push({a,p,k,n:family>=0?n:Math.round((at-.046)/per)});
  }
  return list;
 }
 function envelope(list){
  let total=0,pitch=0;
  for(const e of list){total+=e.k;pitch+=e.k*e.p}
  return {k:1-Math.exp(-1.8*total),p:(pitch+6)/(total+.1)};
 }
 function frame(time,idx){
  t=time;
  start=score.scenes[idx][0];const [,type,ca,cb,w,d]=score.scenes[idx];
  scene=type;A=palette[ca];B=palette[cb];dir=d;width=w;
  age=t-start;beat=(t-.046)/per;phase=beat*PI/8;
  gain=1;
  for(const [l,h] of score.cuts){
   if(t>=l&&t<h)gain=0;
   else if(t<l)gain*=smooth((l-t)/.17);
   else gain*=smooth((t-h)/.092);
  }
  const sample=t*50;let db=0,weight=0;
  const span=scene==='silk'?32:8;
  for(let i=Math.floor(sample)-span;i<=Math.ceil(sample)+span;i++){
   const k=soft((i-sample)/span);db+=(levels[i]??-100)*k;weight+=k;
  }
  db/=weight;
  light=.64+.36*clamp((db+24)/22);
  gain*=1-smooth((t-229)/2)*(1-smooth((db+54)/29));
  gain*=smooth((240.55-t)/1.4);
  kicks=pulses('kick',.055,.46);snares=pulses('snare',.055,.28);hats=pulses('hat',.06,.18);
  kick=envelope(kicks);snare=envelope(snares);
  bass=envelope(pulses('bass',.29,.61,2.6));
  voice=envelope(pulses('vocal',.34,.68,.29));
  pad=envelope(pulses('pad',.44,1.3,.9));
  glint=envelope(pulses('synth-A',.23,.64,.06)).k;
  let [startHit,strength]=score.accents[recent(score.accents,t)]??[-100,0];
  accent={a:t-startHit,k:strength*smooth((t-startHit)/.065)*(1-smooth((t-startHit)/1.36))};
  peak=start>=166.444&&start<179.244;
  pressure=scene==='silk'&&start<51.146?smooth((t-44.746)/6.4):scene==='gate'&&start>=160?smooth((t-160.044)/5.96):0;
  
  if(start<51.146)gain*=1-smooth((t-50.346)/.8);
  // Doors anticipate each main bass attack. Short ornaments colour them
  // without moving their centres. The opening swell overrides the normal bass retrigger.
  open=.22;
  if(start<140){
   const ev=tracks.bass;
   let gap=1;
   for(let i=recent(ev,t+.38);i>=0;i--){
    const [at,len]=ev[i],dt=t-at;
    if(dt>.75)break;
    if(len>=.4)gap*=dt<0?1-smooth((dt+.38)/.38):smooth(dt/.75);
   }
   open=.22+.48*gap;
  }else open=.19+.56*(1-pressure);
  // Follow the phrase to its end without anticipating the following bass hit.
  const swell=score.swell;
  if(scene==='gate' && swell && t>=start && start<=swell.start && t<swell.release){
   const u=clamp((t-swell.start)/(swell.end-swell.start));
   const grow=.28*u+.72*smooth(u), blend=smooth((t-swell.end)/(swell.release-swell.end));
   open=(1-blend)*(.065+.715*grow)+blend*open;
   bass.k=(1-blend)*(.30+.58*grow)+blend*bass.k;
   light=(1-blend)*(.69+.31*grow)+blend*light;
  }
  spin=phase*.46+.32*sin(phase*.5);
  voiceHeight=.115*sin((t-140.745)*.91);
  // Slow phrases carry geometry. The same path survives colour changes.
  hint=score.hints?.find(h=>t>=h[0]&&t<h[1]);
  glowLevel=0;
  if(hint){
   const u=(t-hint[0])/(hint[1]-hint[0]);
   glowLevel=hint[3]*smooth(u/.31)*smooth((1-u)/.36);
  }
  const g=score.glitter;
  shimmer=peak && g ? g.strength*smooth((t-g.start-.45)/.72)*smooth((g.end-t)/.85):0;
  if(scene==='horn'){
   const brass=score.brass[start>200?1:0];
   hornTime=t-brass.times[0];
   horns=brass.times.map((at,j)=>{
    const a=t-at;
    return {a,enter:smooth(a/.065),reach:smooth((a+.02)/.16),power:1-smooth(a/.45)};
   });
  }
  // Curves are computed once per audio frame. Both arrangements share
  // the original four attacks and the same path into the next ribbon.
  strokes=[];
  if(scene==='horn' && hornTime>=0){
   const z=hornTime,turn=smooth((z-.65)/1.85);
   const settle=smooth((z-3.9)/2.48);
   const breath=.5-.5*cos(PI*(z-.8)/1.6);
   const arch=score.brassStyle!=='bloom';
   const endTime=start>200?216.843:114.445;
   for(let j=0;j<4;j++){
    const v=horns[j];if(!v.enter)continue;
    const pts=[];
    const reach=.085+.915*smooth(v.a/.28);
    const follow=.5+.5*cos(PI*(z-.8)/1.6-.88*j);
    const width=.066+.011*snare.k;
    for(let k=0;k<=32;k++){
     const u=k/32*reach;
     let x,y;
     if(arch){
      // Open from a shared hinge, then let the tips turn back in.
      const theta=.16+j*.335+turn*(.14+.52*u*u+.21*breath)+.05*kick.k;
      const length=(.98-.097*j)*(1-turn*.22)+.068*follow*turn;
      x=.018+length*u*sin(theta);
      y=.36-.32*turn-length*u*cos(theta);
     }else{
      // One returning loop per note. The adjacent loops share a centre.
      const theta=j*PI/2+PI/4+turn*(PI*.46)+.17*breath;
      const lift=sin(PI*u);
      const r=(.55+.21*turn+.065*follow+.026*kick.k)*lift;
      const curl=.74*(2*u-1)+.19*turn*lift;
      x=r*sin(theta+curl);y=-r*cos(theta+curl);
     }
     const tx=arch?.28*u:.28*sin(PI*u)*(j<2?1:-1);
     const ty=(start>200?1:-1)*(.20*cos(4.25*abs(tx)+(t-endTime)*PI/12.8)+.13*(abs(tx)-.45));
     pts.push([x*(1-settle)+tx*settle,y*(1-settle)+ty*settle]);
    }
    const seg=[];
    for(let k=1;k<pts.length;k++){
     const [x,y]=pts[k-1],dx=pts[k][0]-x,dy=pts[k][1]-y;
     seg.push({x,y,dx,dy,inv:1/max(1e-9,dx*dx+dy*dy),u:k/32});
    }
    strokes.push({arch,seg,width,reach,settle,j,tip:pts.at(-1),
     weight:v.enter*(.35+.30*follow+.72*v.power+.18*kick.k),
     shine:v.enter*(.2+.85*v.power+.3*snare.k),head:(v.a%1.6)/1.6});
   }
  }
  const intro=start<51.146, reprise=start>=114.445&&start<140.745;
  const elapsed=t-(intro?0:reprise?114.445:216.843);
  flow=elapsed*PI/12.8;
  ribbonWidth=(intro?.21+.77*(1-(1-clamp(elapsed/44.746))**1.65):reprise?.29+.47*smooth(elapsed/26.3):.65-.44*smooth(elapsed/13))*(1-.77*pressure);
  const reply=score.reprise;
  echo=echoLevel=0;
  if(reprise && reply){
   // The vocal phrase heard at 0.247 returns at 118.245 and 123.445.
   // Keep the original ribbon in place. Its gold answer unfolds behind it.
   const appear=smooth((t-reply.in)/(reply.voice-reply.in));
   const develop=smooth((t-reply.voice)/(reply.answer-reply.voice));
   const resolve=1-smooth((t-reply.fold)/(reply.end-reply.fold));
   echo=(.36*appear+.64*develop)*resolve;
   echoPhase=flow-reply.lag*PI/12.8;
   echoLevel=appear*resolve*(.21+.14*develop+.12*voice.k);
  }
  reflection=intro?smooth((elapsed-11)/10):reprise?.65:.55*(1-smooth(elapsed/11));
  secondary=(start>=96.045&&start<105.645)||(start>=193.644&&start<208.044);
  notes=[];
  // Retain each attack. Phrase position determines the path, pitch bends it.
  for(const id of ['synth-A','synth-B']){
   const events=tracks[id];
   for(let j=recent(events,t);j>=0;j--){
    const [at,,p,v,family,n]=events[j],a=t-at;
    if(a>.68)break;
    const side=id==='synth-A'?1:-1;
    const pos=family>=0?(n%5)/4:((p+3)%12)/11;
    notes.push([.10+.78*pos,.024*(p-63),side,v*smooth(a/.12)*(1-smooth(a/.68)),a]);
   }
  }
 }
 function add(x,y,o){
  if(!gain){o[0]=o[1]=o[2]=0;return o}
  const X=abs(x),Y=abs(y),r=Math.sqrt(x*x+y*y),square=max(X,Y);
  let a=0,b=0,c=0,gold=0;
  if(scene==='silk'){
   const w=ribbonWidth,edge=smooth((w-X)/.105);
   const f=(start>=114.445&&start<140.745?-1:1)*(.20*cos(4.25*X+flow)+.13*(X-.45));
   const gleam=soft((X-w*(.49-.42*cos(flow*1.45)))/.17);
   const line=soft((y-f)/.106)*edge;
   a=line*(.39+.35*voice.k+.18*pad.k)+.085*edge*soft((y-f)/.22);
   b=soft((y+f)/.087)*edge*reflection*(.21+.29*pad.k);
   c=line*gleam*(.14+.46*glint);
   if(echoLevel){
    const trail=-(.20*cos(4.25*X+echoPhase)+.13*(X-.45));
    const curve=f+echo*(trail-f+.197);
    const trim=smooth((w+.045*echo-X)/.115);
    gold=echoLevel*trim*soft((y-curve)/.078)*(.63+.37*gleam);
    b*=1-.85*echo;
   }
   // Highlights live on the current curves. Nothing changes their travel.
   if(glowLevel && ['thread','echo','memory'].includes(hint[2])){
    const trail=-(.20*cos(4.25*X+echoPhase)+.13*(X-.45));
    const path=hint[2]==='echo'?f+echo*(trail-f+.197):f;
    const end=hint[2]==='memory';
    const space=max(.245,w-.04);
    for(let j=0;j<3;j++){
     const u=(.19+.34*j)*space;
     const spark=soft((X-u)/.067)*soft((y-path)/.083);
     const v=glowLevel*spark*(.72+.28*cos(flow*3-j*.73));
     if(end)gold+=v;else c+=v;
    }
   }
   b+=pressure*.42*soft((square-1+pressure*.92)/.055);
  }else if(scene==='duet'){
   // The pickup opens two arms. An ascending run travels outwards on
   // each voice's own arm. Its trail remains attached as the arms turn.
   const angle=atan2(y,x),unwind=smooth((age-1.55)/2.4);
   const extent=.38+.65*smooth(age/1.65)-.31*smooth((age-4)/1.32);
   const bend=angle+(.85+1.28*unwind)*PI*r-PI*(.18*age+.24*smooth(age/1.6));
   const side=cos(bend),distance=abs(sin(bend))*max(.21,r);
   const edge=smooth((extent-r)/.14)*smooth(r/.15);
   const line=soft(distance/.122)*edge;
   const glow=soft(distance/.215)*edge;
   const body=line*(.39+.23*glint)+.09*glow;
   if(side>0)a=body;else b=body;
   for(const [u,p,sign,k,dt] of notes){
    if(side*sign<=0)continue;
    const pos=.105+.92*dt+.15*u+.14*p;
    const spark=soft((r-pos)/.165)*k;
    c+=spark*line*1.04;
    if(sign>0)a+=spark*glow;else b+=spark*glow;
   }
   c+=soft(r/.145)*(.12+.67*kick.k+.18*snare.k);
  }else if(scene==='horn'){
   // The brass is the scene. Its held final note opens into a single arch.
   const z=hornTime;
   if(z<0){
    // Two preparatory bass steps focus down to a point before the pickup.
    const w=.66-.22*smooth((z+1.2)/.32)-.4*smooth((z+.85)/.8);
    const edge=smooth((.93-Y)/.25)*smooth(-z/.17);
    a=soft((X-w*(.39+.63*Y))/.092)*edge*(.38+.67*kick.k);
    b=soft((X-w*(.58+.72*Y))/.13)*edge*(.3+.46*bass.k);
   }else{
    for(const f of strokes){
     const px=f.arch?X:x;
     let best=.025,along=0;
     for(const q of f.seg){
      const dx=px-q.x,dy=y-q.y;
      if(abs(dx)>.24||abs(dy)>.24)continue;
      const frac=clamp((dx*q.dx+dy*q.dy)*q.inv);
      const dist=(dx-frac*q.dx)**2+(dy-frac*q.dy)**2;
      if(dist<best){best=dist;along=q.u}
     }
     const dist=Math.sqrt(best),core=soft(dist/f.width);
     const tip=soft(hypot(px-f.tip[0],y-f.tip[1])/.09);
     const join=1-.72*f.settle;
     if(glowLevel&&hint[2]==='wings'&&f.j<3)c+=glowLevel*tip;
     const trace=soft((along-f.head)/.17)*sin(PI*f.head)**2*(1-f.settle);
     a=max(a,core*f.weight*(1-.12*f.j)*(1-.52*f.settle));
     b=max(b,soft(dist/.116)*f.weight*(.19+.14*f.j)*join);
     c=max(c,(tip+core*trace)*f.shine*join);
    }
    const border=smooth((.97-max(X,Y))/.105);
    a*=border;b*=border;c*=border;
   }
  }else if(scene==='gate' && start<80 && t>54.4){
   // Curve the two existing bars into one oval, pulse with the drums,
   // then straighten its sides for the diamond. No reset at a bass onset.
   const bend=smooth((t-54.4)/2.45), settle=smooth((t-56.845)/.8);
   const diamond=smooth((t-70.45)/6.4);
   const cycle=t<63.94?51.146:t<70.446?63.946:70.446;
   const phrase=t-cycle;
   const grow=smooth(phrase/3.3);
   const contraction=smooth((phrase-3.3)/1.4);
   const loop=.29+.51*grow-.38*contraction-.13*smooth((phrase-5.7)/.7);
   const radius=(t<63.94?.68-.35*smooth((t-56.85)/.79)+.46*smooth((t-57.64)/3.3)-.34*smooth((t-60.94)/1.48):loop)+.045*kick.k;
   const ring=r*(1-diamond)+.77*(X+Y)*diamond;
   const legacy=X-.78-.105*cos(3*y)*.88;
   const curve=legacy*(1-bend)+(ring-radius)*bend;
   const edge=bend+(1-bend)*smooth((1-Y)*6);
   a=soft(curve/(.13996-.05396*bend))*edge*(.9896-.52*bend+.33*bend*bass.k);
   b=soft((curve-.16)/.055)*(edge*bend+(1-bend)*smooth((1-Y)*4))*(.2904+.24*bend*snare.k);
   c=soft(curve/.069)*bend*(.19+.34*sin(atan2(y,x)*2-phase)**4);
   if(glowLevel&&hint[2]==='ring'){
    const phase6=cos(6*atan2(y,x)+spin);
    c+=glowLevel*soft(curve/.095)*smooth((phase6-.69)/.31);
   }
   if(t>=63.94){
    // One broken ring on the response. Two opposed arcs take up the
    // two independent synth lines when they enter together.
    const theta=atan2(y,x);
    const turn=(t-63.94)*PI/3.2;
    const gap=smooth((t-64)/1.7)*(1-smooth((t-74.75)/2));
    const gate=smooth((cos(2*theta-turn*2)+.47)/.79);
    a*=1-gap*(1-gate); b*=1-gap*gate; c*=1-gap*.85;
    for(const [u,p,side,k,dt] of notes){
     const arc=cos(theta-turn-side*(.3+1.7*dt));
     const trace=soft((ring-radius-.078*side)/.11)*smooth((arc-.59)/.41);
     c+=k*trace*gap;
    }
   }
   for(const h of kicks)c+=soft((ring-.04-h.a*1.92)/.112)*h.k*settle*.92;
   for(const h of snares)b+=soft((ring-1.12+1.4*h.a)/.078)*h.k*settle*.75;
  }else if(scene==='gate'){
   const q=open+.105*cos(3*y)*bass.k+.024*kick.k;
   a=soft((X-q)/(.081+.067*bass.k))*(.18+.92*bass.k)*smooth((1-Y)*6);
   b=soft((X-q-.16)/.055)*bass.k*.33*smooth((1-Y)*4);
   for(const h of snares)b+=soft((y-dir*(h.n%2?1:-1)*(.86-2.3*h.a))/.125)*h.k*smooth((X-q+.29)*5);
   if(glowLevel&&hint[2]==='gather'){
    const sep=.61-.34*pressure;
    c+=glowLevel*soft((X-q)/.085)*(soft(y/.095)+soft((Y-sep)/.095));
   }
   if(start>140)b+=soft((y-voiceHeight)/.11)*voice.k*smooth((q-X)*9);
   for(const h of kicks)c+=soft((square-.05-h.a*1.98)/.105)*h.k*.86;
   for(const h of hats)c+=h.k*soft((X-.88)/.08)*soft((Y-.79)/.1);
  }else if(scene==='kite'||scene==='crown'){
   const theta=atan2(y,x),crown=scene==='crown';
   const lobes=cos(6*theta+spin);
   const shape=crown?r/(.81+.155*lobes):(X+Y)*.77;
   const q=width*(.33+.29*bass.k+.085*cos(phase))+.021*kick.k;
   a=soft((shape-q)/.108)*(.34+.66*bass.k);
   for(const h of kicks){
    const wave=dir>0?.12+1.91*h.a:1.02-1.91*h.a;
    b+=soft((shape-wave)/.13)*h.k*1.26;
   }
   if(peak){
    const petal=cos(6*theta+spin+PI);
    if(shimmer){
     const h=sin(127.1*x+311.7*y)*43758.5453,sp=h-Math.floor(h);
     // Fixed sparse points only on the contour, no travelling glitter shell.
     if(sp<.16){
      const cycle=max(0,sin((t-score.glitter.start)*(5+sp*18)+sp*140));
      const rim=soft((shape-.96)/.118);
      const dust=shimmer*cycle**5*rim;
      c+=dust;gold+=dust*.32;
     }
    }
    const bloom=max(kick.k,voice.k*.62,accent.k*.64);
    a+=soft((shape-.94)/(.067+.077*bloom))*(.19+.84*bloom);
    b+=soft((r-.64-.23*petal)/.086)*(.33+.62*kick.k)*smooth((petal+.68)*1.6);
    c+=soft((r-.94-.18*petal)/.06)*(.65*snare.k+.41*accent.k);
   }else if(secondary)
     a+=soft((shape-.93)/.068)*(.31+.46*voice.k);
   for(const h of snares){
    const ray=sin((crown?3:2)*theta+spin+.5*PI*(h.n%2));
    c+=soft(ray/.22)*smooth((r-.11)*8)*smooth((1-r)*9)*h.k*.87;
   }
   for(const h of hats)c+=soft((square-.92)/.065)*soft((min(X,Y)-.21*(h.n%4))/.118)*h.k*.65;
   for(const [u,p,s,k,dt] of notes){
    const point=soft((shape-.38-.59*dt-.25*p)/.095)*soft(((s>0?X:Y)-u)/.19)*k;
    if(s>0)b+=point;else a+=point*.71;
   }
  }else{
   const q=smooth((240.55-t)/10.7);
   a=soft((r-.27*q)/.079)*.44*q;
   c=soft(r/(.055+.094*q))*.31;
  }
  if(accent.k>0){
   const front=.045+1.72*accent.a;
   c+=soft((r-front)/.175)*accent.k;
   b+=soft((r-front*.68)/.084)*accent.k*.63;
   if(peak)a+=smooth((front-r)*4)*accent.k*.68;
  }
  const power=gain*(scene==='gate'&&start<80&&t>54.4?1+(light-1)*smooth((t-54.4)/.85):light);
  for(let i=0;i<3;i++)o[i]=power*(A[i]*a+B[i]*b+gold*palette.gold[i]+c*[1,.86,.66][i]);
  return o;
 }
 return {frame,add};
}

// Crossfade two moving scenes, never a frozen last frame. Both use the audio clock.
export function play(sheet,score,levels){
 const current=layer(sheet,score,levels),previous=layer(sheet,score,levels),other=[0,0,0];
 const exchange=score.conversation;
 const lines=exchange?sheet.elements.find(e=>e.id===exchange.track).events.filter(e=>exchange.families.includes(e[4])):[];
 let fans=[],handoff=0;
 let mix=1,pull,dim;
 function frame(t){
  const i=max(0,recent(score.scenes,t)), [start,scene]=score.scenes[i];
  const duration=scene==='duet'?.5:scene==='silk'?1.35:scene==='tail'?1.7:.68;
  mix=i?smooth((t-start)/duration):1;
  if([51.146,63.946,153.644,166.444].includes(start))mix=smooth((t-start)/.12);
  const fall=score.fall;
  pull=1; dim=1;
  if(fall && t>=fall.start && t<fall.end){
   const back=t>=fall.return;
   const progress=clamp((t-fall.start)/(fall.extinct-fall.start));
   const u=back?smooth((t-fall.return)/(fall.end-fall.return)):1-(.42*progress+.58*smooth(progress));
   pull=.035+.965*u;
   dim=smooth(u/.14);
  }
  // Paired phrases take the foreground. Each played note leaves a
  // sustained rib in the fan, with the third phrase closing both sides.
  fans=[];handoff=0;
  if(exchange && t>=exchange.start && t<exchange.end){
   handoff=smooth((t-exchange.start)/.38)*smooth((exchange.end-t)/.55);
   for(const [at,,pitch,vel,id,n] of lines){
    const a=t-at;if(a<0)continue;
    const group=exchange.families.indexOf(id);
    const tail=group===0?1-smooth((t-102.85)/1.78):1-smooth((t-104.36)/.91);
    const launch=smooth(a/.26),level=smooth(a/.072)*(.38+vel+.38*(1-smooth(a/.36)));
    if(group===2)fans.push({both:true,level:level*(1-smooth(a/.61)),height:.74-.53*n,reach:launch});
    else fans.push({sign:group===0?1:-1,level:tail*level,
      slope:(n-2)*.43+.014*(pitch-60),reach:launch*(.81+.13*vel)});
   }
  }
  current.frame(fall && t>=fall.start && t<fall.return?fall.start:t,i);
  if(mix<1)previous.frame(t,i-1);
 }
 function add(x,y,o){
  if(!dim){o[0]=o[1]=o[2]=0;return o}
  const px=x,py=y;
  x/=pull; y/=pull;
  current.add(x,y,o);
  if(mix<1){
   previous.add(x,y,other);
   for(let i=0;i<3;i++)o[i]=mix*o[i]+(1-mix)*other[i];
  }
  if(pull<1){
   // A small ember carries the last few frames below the panel spacing.
   const radius=.083+.055*pull;
   const ember=soft(hypot(px,py)/radius)*(1-smooth(pull/.48));
   const edge=smooth((1.13-max(abs(x),abs(y)))/.13);
   for(let k=0;k<3;k++)o[k]=dim*(edge*o[k]+ember*[1,.56,.23][k]);
  }
  if(handoff>0){
   let left=0,right=0,join=0;
   for(const f of fans){
    if(f.both){
     join+=f.level*soft((abs(y)-abs(f.height))/.087)*smooth((f.reach-abs(x))/.19);
    }else{
     const along=.91+f.sign*x;
     const taper=smooth(along/.12)*smooth((f.reach-along)/.16);
     const k=f.level*taper*soft((y-along*f.slope)/.097);
     if(f.sign===1)left+=k;else right+=k;
    }
   }
   for(let j=0;j<3;j++)o[j]=(1-.9*handoff)*o[j]+handoff*(
     left*palette.gold[j]+right*palette.ice[j]+join*[1,.69,.46][j]);
  }
  return o;
 }
 return {frame,add};
}





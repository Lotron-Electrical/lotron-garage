// Deterministic player. The score is data, with no model or network calls in the render loop.
import {lookOf,metric,spaceOf,warp} from './look.mjs';
const BASE={orange:[1,.19,.004],pink:[1,.017,.49],coral:[1,.071,.09],teal:[.006,.75,.68],cobalt:[.021,.11,1],silver:[.53,.72,1],steel:[.20,.35,.75],ice:[.015,.51,1],iris:[.36,.035,1],rose:[1,.018,.24],ember:[1,.033,.055],gold:[1,.41,.017],violet:[.31,.022,1],mint:[.018,1,.5]};
const {abs,min,max,cos,sin,atan2,hypot,PI}=Math;
const clamp=x=>max(0,min(1,x)), smooth=x=>clamp(x)**2*(3-2*clamp(x));
const soft=x=>abs(x)>=1?0:(1-x*x)**2;
function recent(events,t){
 let lo=0,hi=events.length;
 while(lo<hi){const i=(lo+hi)>>1;if(events[i][0]<=t)lo=i+1;else hi=i}
 return lo-1;
}

const sample=(values,index)=>{
 const x=max(0,min(values.length-1,index)),a=Math.floor(x);
 return values[a]+(values[min(a+1,values.length-1)]-values[a])*(x-a);
};
// Glide (flicker 1218, Lloyd 2026-12-18 "High frequency flashing is bad. Unless it's a strobe effect intentionally"). Whole-figure
// brightness used to jump on every kick and snare (an instant crest, then a fall within a fifth of a second), so a loud passage
// pumped the whole ceiling four or five times a second. Brightness now follows a glide of the hits: each onset rises over
// 90 ms and fades with a 0.45 s time constant, summed, so a steady beat holds a near-steady level that swells with the
// playing. It is a pure function of the time (no state), so a seek or a 10 fps test reads the same value as playback.
// events: [time, value] rows sorted by time. Returns 0..1.
const TAU=.45;
export function glide(events,t,tau=TAU){
 let s=0;
 for(let i=recent(events,t);i>=0;i--){
  const a=t-events[i][0];if(a>4*tau)break;
  s+=events[i][1]*smooth(a/.09)*Math.exp(-a/tau);
 }
 return 1-Math.exp(-1.1*s);
}
function spacing(score,at){
 const next=lane=>lane[recent(lane,at+.095)+1]?.[0]??Infinity;
 return min(next(score.feet),next(score.backbeat))-at;
}
function layer(tracks,score,song,curves){
 const LOOK=lookOf(song,BASE),palette=LOOK.palette,dist=metric(LOOK.p),kiteDist=metric(LOOK.q);
 const SPACE=warp(spaceOf(song,score.geometry));   // the song's own fold of the plane (look.mjs)
 const {per,F,geometry:g}=score,bar=per*4;
 let hot=0,flare,kickGlide=0,own=null;
 // One wave per beat (quiet-waves 1218, brief: "try one wave per beat, not per hit"). ih plays five kicks a second in its
 // quiet kite scenes; each started a front of its own, so the ceiling flashed five times a second. In a quiet scene only the
 // first kick or snare of each beat (the first hit at least 0.9 of a beat after the last one that led) starts a front; the
 // hits between ride on it. A loud scene still answers every hit with its own mark (marks).
 const LEAD={kick:[],snare:[]};
 const HAT_EV=song.hats.map(([at,v])=>[at,v]),NOTE_EV=[...tracks.lead,...tracks.motif].map(e=>[e[0],e[3]]).sort((a,b)=>a[0]-b[0]);
 // A snare landing with the beat's leading kick (within 70 ms) leads too: the kick's arc below, the snare's above, so a
 // backbeat on the kick still shows its snare.
 {let last=-Infinity;
  for(const [at,id,i] of [...tracks.kick.map((e,i)=>[e[0],'kick',i]),...tracks.snare.map((e,i)=>[e[0],'snare',i])].sort((a,b)=>a[0]-b[0]))
   if(at-last>=.9*per){LEAD[id][i]=true;last=at}else LEAD[id][i]=at-last<.07}
 let sustain,stroke,drive,scalePulse,cue,scale,ringMode,elapsed,arc,tiltX,tiltY,fold,signature,rotation;
 const skew=g.articulation*(1-.6*g.legato);

 let t,scene,A,B,width,dir,phase,gain,notes,beat,bass,voice,pad,snare,kick,accent,spin,pressure,open,light,age,peak,focus,busy=0;
 let strokes=[],answers=[];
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
   // a drum stroke rises over 80 ms instead of switching on in one frame (flicker 1218)
   const k=(.28+.72*v)*((id==='kick'||id==='snare')?
    smooth(a/.08)*(1-smooth(a/release)):smooth(a/attack)*(1-smooth((a-attack-min(len,hold))/release)));
   if(k>.00001)list.push({a,p,k,n:family>=0?n:Math.round((at-(song.bars[0]||0))/per),snare:id==='snare',lead:LEAD[id]?.[i]??true});
  }
  return list;
 }
 function envelope(list){
  let total=0,pitch=0;
  for(const e of list){total+=e.k;pitch+=e.k*e.p}
  return {k:1-Math.exp(-1.8*total),p:(pitch+6)/(total+.1)};
 }

 function frame(time,idx){
  t=time;cue=score.scenes[idx];start=cue.start;place=idx;
  scene=cue.figure;A=palette[cue.A];B=palette[cue.B];width=cue.width;dir=cue.dir;
  age=t-start;elapsed=t-cue.from;beat=(t-(song.bars[0]||0))/per;
  const f=t*F;
  phase=beat*PI/8;
  gain=1;light=.56+.44*sample(curves.drive,f);
  // Phrase-scale motion continues under individual drum strokes.
  // Hold the axes of the motif. Vary the returning line by colour
  // and phrasing without deforming its silhouette on every bar.
  scale=1;
  flare=scene==='crown'&&cue.energy>.48?smooth(elapsed/per)*smooth((cue.to-t)/per):0;
  for(const [l,r,v] of score.hush)if(t>=l&&t<r)scale-=.26*v*sin(PI*(t-l)/(r-l))**2;
  kicks=pulses('kick',.052,.44);snares=pulses('snare',.058,.28);hats=pulses('hat',.06,.18);
  if(cue.reserveUntil){
   const room=smooth(1-(cue.reserveUntil-t)/per);
   for(const lane of [kicks,snares,hats])for(const h of lane)h.k*=room;
  }
  // A roll cannot fit several complete travelling fronts. Let the
  // previous front fold away as a new stroke takes over. On isolated
  // beats keep the long travel, including the outer rim of a bass hit.
  for(const lane of [kicks,snares])for(const h of lane){
   const at=t-h.a;
   const gap=spacing(score,at);
   const dense=smooth((.38-gap)/.19);
   h.k*=1-dense*(.29+.67*smooth((h.a-.09)/.17));
  }
  kick=envelope(kicks);
  // The energy crest follows the attack. Keep its duration shorter
  // than the beat, with the spatial wave continuing after the crest.
  const span=min(.32,per*.77);
  stroke=0;
  for(const e of kicks)stroke=max(stroke,e.k*(1-smooth(e.a/span)));
  focus=scene==='crown'?.65:scene==='kite'?.28:scene==='gate'?.68:scene==='horn'?.48:1;
  // drive brightens and widens the whole figure: it follows the glide of the kicks, never the instant stroke (flicker 1218)
  kickGlide=glide(score.feet,t);
  drive=kickGlide*focus;
  scalePulse=1;snare=envelope(snares);
  bass={k:sample(curves.low,f)};
  sustain=scene==='crown'||scene==='kite'?envelope(pulses('bass',.29,.61,2.6)).k:0;
  glint=envelope(pulses('lead',.20,.62)).k;
  voice={k:clamp(.6*glint+1.4*sample(curves.pitch,f))};
  pad={k:sample(curves.pad,f)};

  let [startHit,strength]=score.accents[recent(score.accents,t)]??[-100,0];
  accent={a:t-startHit,k:strength*smooth((t-startHit)/.065)*(1-smooth((t-startHit)/1.36))};

  peak=cue.payoff;
  pressure=cue.pressure?smooth(1-(cue.pressure-t)/(4*bar)):0;
  if(scene==='silk'&&cue.pressure&&!cue.reprise)gain*=1-smooth(1-(cue.pressure-t)/(2*per));
  if(!cue.strain&&!cue.reprise){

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

  const swell=cue.swell&&!cue.strain&&!cue.counterline&&{start:cue.swell[0],end:cue.swell[0]+cue.swell[2],release:cue.swell[0]+cue.swell[2]+2*per};
  if(scene==='gate'&&swell&&t<swell.release){

   const u=clamp((t-swell.start)/(swell.end-swell.start));
   const grow=.28*u+.72*smooth(u), blend=smooth((t-swell.end)/(swell.release-swell.end));
   open=(1-blend)*(.065+.715*grow)+blend*open;
   bass.k=(1-blend)*(.30+.58*grow)+blend*bass.k;
   light=(1-blend)*(.69+.31*grow)+blend*light;
  }
  spin=phase*.46+.32*sin(phase*.5);

  voiceHeight=.115*sin(elapsed*.91);
  arc=elapsed-cue.warmup;


  const turn=smooth((t-cue.start)/max(per,cue.end-cue.start));
  const bias=cue.motion==='open'?turn:cue.motion==='fold'?1-turn:.5;
  const angle=['duet','stairs','swing','braid'].includes(scene)?
   cue.axis*(.67+sin(phase*.43)*.52)+.035*cue.pitchShift*(.35+bias):0;
  tiltX=cos(angle);tiltY=sin(angle);
  fold=skew*(.65+.35*cos(phase*.38));
  signature=cue.address===undefined?0:.11*sin(phase+.7*cue.address);
  rotation=phase*g.hand*.42;
  ringMode=scene==='orbit'||scene==='gate'&&cue.exchange&&arc>=0;

  // Slow phrases carry geometry. The same path survives colour changes.
  hint=score.hints?.find(h=>t>=h[0]&&t<h[1]);
  glowLevel=0;
  if(hint){
   const u=(t-hint[0])/(hint[1]-hint[0]);
   glowLevel=hint[3]*smooth(u/.31)*smooth((1-u)/.36);
  }

  shimmer=peak?.21*smooth((t-score.peak-per)/(2*per))*smooth((score.peak+8*bar-t)/(2*per)):0;
  if(scene==='horn'){
   const brass=cue.solo;

   hornTime=t-brass.times[0];
   horns=brass.times.map((at,j)=>{
    const a=t-at;
    return {a,enter:smooth(a/.065),reach:smooth((a+.02)/.16),power:1-smooth(a/.45)};
   });
  }

  strokes=[];
  if(scene==='horn'&&hornTime>=0){
   const z=hornTime,turn=smooth((t-cue.solo.times.at(-1))/(bar*1.2));
   const endTime=cue.to-2*per,settle=smooth(1-(endTime-t)/min(1.5*bar,endTime-cue.solo.times.at(-1)));
   const breath=.5-.5*cos(PI*(z-2*per)/bar),arch=g.span>.35;
   for(let j=0;j<horns.length;j++){

    const v=horns[j];if(!v.enter)continue;
    const pts=[];
    const reach=.085+.915*smooth(v.a/.28);
    const follow=.5+.5*cos(PI*(z-.8)/1.6-.88*j);
    const width=.066+.011*snare.k+.004*drive;
    for(let k=0;k<=32;k++){
     const u=k/32*reach;
     let x,y;
     if(arch){
      // Open from a shared hinge, then let the tips turn back in.
      const theta=.16+j*1.34/horns.length+.009*cue.solo.pitch[j]+turn*(.14+.52*u*u+.21*breath)+.05*kick.k;
      const length=(.98-.38*j/horns.length)*(1-turn*.22)+.068*follow*turn;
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
     const ty=(!cue.invert?1:-1)*(.20*cos(4.25*abs(tx)+(t-endTime)*PI/(8*bar))+.13*(abs(tx)-.45));
     pts.push([x*(1-settle)+tx*settle,y*(1-settle)+ty*settle]);
    }
    const seg=[];
    for(let k=1;k<pts.length;k++){
     const [x,y]=pts[k-1],dx=pts[k][0]-x,dy=pts[k][1]-y;
     seg.push({x,y,dx,dy,inv:1/max(1e-9,dx*dx+dy*dy),u:k/32});
    }
    strokes.push({arch,seg,width,reach,settle,j,tip:pts.at(-1),
     weight:v.enter*(.35+.30*follow+.72*v.power+.18*kick.k),
     shine:v.enter*(.2+.85*v.power+.3*snare.k),head:(v.a%bar)/bar});
   }
  }

  const spanBars=cue.close?8*bar:cue.to-cue.from;
  const progress=clamp(elapsed/max(per,spanBars));
  flow=(elapsed+cue.pickup)*PI/(8*bar);
  ribbonWidth=(cue.close?.68-.45*smooth(progress):cue.reprise?.28+.49*smooth(progress):
   .21+.77*(1-(1-progress)**1.65))*(1-.74*pressure);
  echo=echoLevel=0;echoPhase=flow-PI/4;
  if(cue.reprise){
   const appear=smooth(progress*7),develop=smooth((progress-.1)*4),resolve=1-smooth((progress-.72)/.28);
   echo=(.36*appear+.64*develop)*resolve;
   echoLevel=appear*resolve*(.21+.14*develop+.12*voice.k);
  }
  reflection=cue.reprise?.65:cue.close?.55*(1-smooth(progress)):smooth((progress-.21)*5);
  secondary=cue.secondary;
  // Recurrent subdivisions strike the same part of the contour.
  // A variation in an otherwise empty slot answers from across the room.
  answers=[];
  if(scene==='swing'||scene==='stairs'||scene==='duet'||scene==='orbit'){
   const ev=score.performers;
   for(let j=recent(ev,t);j>=0;j--){
    const [at,v,lane,slot,theta,variation]=ev[j],a=t-at;
    if(a>per)break;
    const direction=theta+(variation?PI:0)+a/per*.74;
    answers.push([cos(direction),sin(direction),(.13+.48*variation)*v*smooth(a/.08)*smooth(1-a/per)]);
   }
  }
  notes=[];
  for(const key of ['lead','motif']){
   const events=tracks[key];
   for(let j=recent(events,t);j>=0;j--){
    const [at,,pitch,v,,n,lane]=events[j],a=t-at;
    if(a>.68)break;
    const side=lane;
    notes.push([.1+.78*((n%5)/4),.024*(pitch-63),side,v*smooth(a/.095)*(1-smooth(a/.68)),a]);
   }
  }
  // Loud scenes draw a few bold shapes (loud-bold 1217, Lloyd 2026-12-17 "So that means it didn't meet my brief that I asked
  // for"). Every drum and note family drew its own extra stroke beside the figure (kick shells, snare rays, hat dots, note
  // sparks, impact fronts, answer sparks, the payoff petals and the crown's corner sparks), and the song's fold repeated
  // each one round the panel. A loud passage has the most hits at once, so loudness added strokes: Dream Dog's loudest tenth
  // drew a median 8 shapes and gaps, 16 at the 90th percentile, the hand show 6 and 10. Ablation: dropping those strokes
  // took dd 8 to 4, ih 9 to 2. In a loud scene their strength is handed to the figure itself instead: the hits still flash
  // the figure (perform's strike, crack and slash), they no longer add shapes. busy is the scene's own energy (audio
  // only), constant inside a scene, so nothing pops mid-scene. The payoff's accent front and the answer sparks are
  // dropped in a loud scene, not moved: the drum crest still whitens the figure (perform).
  busy=smooth((cue.energy-.55)/.15);
  // flicker 1218 (Lloyd 2026-12-18 "we have lost so much detail"): zeroing the strokes above took every drum and note out of
  // the loud picture. Each sound keeps one mark of its own instead, drawn once on the panel (not repeated by the fold, which
  // is what tangled them) in its own place: the kick an arc below the middle, the snare a bar to the left, the
  // hat a dot above, a note a spark to the right (quiet-waves 1218). Only the newest hit of each family is drawn.
  own=null;
  const markW=smooth((cue.energy-.45)/.15);   // marks start a little below a loud scene: a mid scene can still carry the loudest bars
  if(markW>0){
   const newest=l=>{const m=l.reduce((m,h)=>!m||h.a<m.a?h:m,null);return m&&{...m}};
   const n=notes.reduce((m,x)=>!m||x[4]<m[4]?x:m,null);
   // the kick and snare marks follow the song's own analysed hits (what is heard), not the show's drum lanes: those are
   // the director's own detector, which can land 80 ms off the sound or be held back before a reserve (quiet-waves 1218)
   const heard=(list,snare)=>{const i=list?recent(list,t):-1;if(i<0)return null;const a=t-list[i][0];
    return a<.5?{a,k:.28+.72*clamp(list[i][1]),n:i,snare}:null};
   // the hat dot and the note spark hold a glow on a glide of their hits and tick on each hit in one place per scene: a
   // run of fast hats or notes reads as a steady light that ticks, not a blob that blinks on and off (look check 1218)
   own={w:markW,kick:heard(song.kicks,false),snare:heard(song.snares,true),hat:heard(song.hats,false),note:n&&[...n],
    hatGlow:glide(HAT_EV,t,.3),noteGlow:glide(NOTE_EV,t,.35)};
  }
  // the hits between a beat's leading hit ride on its front in a quiet scene; a loud scene drew their marks above
  for(const list of [kicks,snares])for(const h of list)if(!h.lead)h.k*=busy;
  if(busy>0){
   const keep=1-busy;
   for(const list of [kicks,snares,hats])for(const h of list)h.k*=keep;
   for(const n of notes)n[3]*=keep;
   for(const w of answers)w[2]*=keep;
   accent={a:accent.a,k:accent.k*keep};
   flare*=keep;
  }
  balance(t);

 }
 let panelX,panelY,margin;
 const mirror=[0,0,0];
 // Each drum front in its own spot (quiet-waves 1218, Lloyd 2026-12-18 "But for it to be constantly flashing/flickering?
 // Extremely unpleasant to watch"). A kick or snare front was a whole closed contour round the figure, and the fold repeated
 // it, so every hit lifted the whole room (ih 33 s of 3+ room flashes a second, rb 13, uw 5; kick fronts off: 11, 2).
 // A front now lights one arc of the panel, about a sixth of the way round, so each hit still travels where the figure is
 // but lights only its own spot: the kick's arc below the middle, the snare's above it. Inside a scene every hit lands in
 // the same spot; the spot turns to a new place only at a scene change (music-light-show rule 5).
 const SPOT=.7,SPOT_SOFT=.3,SPREAD=1.9,MARK=2,SPOT_GAIN=1.15;
 let place=0;   // the scene's index: every repeat of a sound lands in the same place inside a scene (music-light-show rule 5)
 let pang=0;
 const spotAngle=h=>(h.snare?-PI/2:PI/2)+SPREAD*(((place+1)*.618034)%1-.5);
 const at=h=>SPOT_GAIN*smooth((cos(pang-spotAngle(h))-SPOT)/SPOT_SOFT);
 function add(x,y,o){
  hot=0;
  panelX=x;panelY=y;pang=atan2(y,x);
  margin=smooth((1.025-max(abs(x),abs(y)))/.13)*smooth((1.21-hypot(x,y))/.17);
  if(flare)margin=max(margin,flare*smooth((1.03-max(abs(x),abs(y)))/.11));
  if(!margin){o[0]=o[1]=o[2]=0;return o}
  y*=LOOK.flip;   // the song's own orientation (look.mjs)
  // The song's own fold (look.mjs) shows one wedge of the figure round the centre. The wedge is read from both sides of
  // the figure's axis, so a figure drawn below its axis (a line, a wave) is never folded out of sight.
  if(plain){draw(x,y,o);return o}
  // zoom > 1 only when the fold would light too much of the panel (area()). A rosette is drawn smaller round the centre. A
  // band's y is its radius and x its turn, so scaling both would show more turns and a flipped copy past the centre: a band
  // keeps its turns and is drawn in a narrower strip, with black above and below it.
  let zx=zoom,zy=zoom;
  if(!SPACE.mirror){zx=1;if(abs(y)*zoom>1){o[0]=o[1]=o[2]=0;if(own&&!probing)marks(panelX,panelY,o);return o}}   // a mark sits on the panel, not in the band
  const [u,v]=SPACE.at(x*zx,y*zy);
  draw(u,v,o);
  // A crown, kite, stairs or swing figure carries its own repeat round the centre (petals, steps). Read from both sides of the fold
  // as well, its petals cross their mirror image into an interlaced knot; in a loud scene it is drawn from one side only.
  if(SPACE.mirror&&v&&!(busy>.5&&OWN_REPEAT.has(scene))){const h=hot;draw(u,-v,mirror);hot=max(h,hot);for(let i=0;i<3;i++)o[i]=max(o[i],mirror[i])}
  for(let i=0;i<3;i++)o[i]*=level;
  if(own&&!probing)marks(panelX,panelY,o);
  return o;
 }
 // the loud scene's own mark per sound (see frame). Panel coordinates, x across (44 lights), y down (34). Each mark rises over
 // 35-50 ms and moves while it fades, so a hit reads as motion in its own place, not a flash of the room.
 function marks(x,y,o){
  const w=own.w*light*margin;let k=0,s=0,h=0,n=0;
  const {kick,snare,hat,note}=own;
  if(kick&&kick.a<.5){const r=hypot(x,y*1.3),rad=.42;
   k=soft((r-rad)/.13)*kick.k*at(kick)*smooth(kick.a/.04)*(1-smooth(kick.a/.5))}   // its arc, not the whole ring (quiet-waves 1218)
  // homes (quiet-waves 1218): the kick below the middle, the snare to the left, the hat above, a note to the right, each
  // against the figure (not out on the panel's edge), so a viewer can tell which sound answered by where it lights
  if(snare&&snare.a<.36){const at=-(.8-.25*snare.a),mid=snare.n%2?-.25:.25;
   s=soft((x-at)/.08)*smooth((.3-abs(y-mid))/.12)*snare.k*smooth(snare.a/.035)*(1-smooth(snare.a/.36))}
  if(hat&&hat.a<.5){const at=.42+.12*(place%3);
   h=soft(hypot(x-at,(y+.78)*1.3)/.12)*(.5+.5*own.hatGlow)*(.3+.7*smooth(hat.a/.03)*(1-smooth(hat.a/.2)))*(1-smooth((hat.a-.2)/.28))}
  if(note){const [z,,side]=note;
   n=soft(hypot(x-.76,(y-side*.3)*1.3)/.18)*(.5+.5*own.noteGlow)*(.4+.6*smooth(note[4]/.04)*(1-smooth(note[4]/.25)))*(1-smooth((note[4]-.3)/.38))}
  for(let i=0;i<3;i++)o[i]+=w*MARK*(1.1*k*A[i]+1.0*s*B[i]+1.4*h*palette.silver[i]+1.0*n*palette.gold[i]);
 }
 // A fold repeats the figure, so a thin line drawn six times would light the room six times as much as the song asks for.
 // Each frame the folded drawing is held to the plain figure's light as the panel shows it (the display curve of
 // preview.mjs), measured on a coarse 11 x 9 grid of the panel (99 points, drawn plain and folded), by a 14-step bisection
 // for the level in 0.05 .. 1.6.
 const OWN_REPEAT=new Set(['crown','kite','stairs','swing']);
 let probing=false,plain=false,level=1,zoom=1,want=1,last=-Infinity;
 const GX=11,GY=9;
 const probe=[0,0,0],shown=new Float64Array(GX*GY);
 const seen=v=>{v=max(0,v);return Math.sqrt(v/(v+.44))};
 function balance(t){
  probing=true;try{balance1(t)}finally{probing=false}
 }
 function balance1(t){
  let flat=0,n=0;const was=level;level=1;const z=zoom;zoom=1;
  for(let j=0;j<GY;j++)for(let i=0;i<GX;i++){
   const x=(i+.5)/(GX/2)-1,y=(j+.5)/(GY/2)-1;
   plain=true;add(x,y,probe);flat+=seen(max(probe[0],probe[1],probe[2]));
   plain=false;add(x,y,probe);shown[n++]=max(probe[0],probe[1],probe[2]);
  }
  flat*=1.6;   // folded figures may stand a little brighter than the plain line: below 1.6 quiet lines drop under readable
  const at=k=>{let s=0;for(let q=0;q<n;q++)s+=seen(k*shown[q]);return s};
  if(at(1)<1e-6){zoom=z;return}
  let lo=.05,hi=1.6;
  if(at(lo)>=flat)level=lo;
  else if(at(hi)<=flat)level=hi;
  else{
  for(let q=0;q<14;q++){const mid=(lo+hi)/2;if(at(mid)<flat)lo=mid;else hi=mid}
  level=(lo+hi)/2;
  }
  // the level eases (0.2 s) instead of being re-solved from scratch each frame: a hit that changes the figure's light no
  // longer pumps the whole drawing up and down (flicker 1218); a repeated frame keeps it, a seek snaps
  {const dt=t-last;if(dt===0)level=was;else if(dt>0&&dt<1)level=was+(level-was)*(1-Math.exp(-dt/.2))}
  area(t,z);
 }
 // Area ceiling (loud-simple 1217). balance() holds the folded drawing to the plain figure's light, but a fold spreads that
 // light round the panel: on a loud passage the repeated wedges filled the room with a busy coloured filigree (the loudest
 // tenth of Dream Dog lit 54 % of the panel, the hand show 40 %). Ablation: drawing plain in those frames took the lit
 // share to 44 % (Infohazard 41 to 27 %); figure size and the 1.6 light allowance changed little. The fold is the song's
 // own figure, so it is kept; what it may not do is fill the room. When the folded figure would light more than AREA of
 // the 99 probe points, the whole drawing is drawn smaller round the centre (lit area falls as 1/zoom^2), up to 1.5x,
 // leaving black round it as the hand show does (a band: a narrower strip, area falls as 1/zoom). The zoom eases (about a third of a second) so a kick never snaps it.
 const LIT=.3,AREA=.30,FULL=.36;
 function area(t,z){
  let lit=0;
  for(let q=0;q<GX*GY;q++)if(seen(level*shown[q])>LIT)lit++;
  const r=lit/(AREA*GX*GY);
  want=min(1.5,max(1,SPACE.mirror?Math.sqrt(r):r));
  // loud-bold 1217: shrinking a loud figure only made its tangle smaller and its strokes thinner. Once a loud scene's extra
  // strokes are gone the figure is simple, so it fills the panel again: a figure lighting less than AREA is drawn larger (up
  // to 1/.7), as the hand show's loud figures reach the panel's edges, and it is drawn smaller only past FULL (a bold band
  // that would flood the room).
  if(busy>.5&&OWN_REPEAT.has(scene)){const f=lit/(FULL*GX*GY),k=r<1?r:f>1?f:1;want=min(1.5,max(.7,SPACE.mirror?Math.sqrt(k):k))}
  const dt=t-last;last=t;
  zoom=dt===0?z:dt>0&&dt<1?z+(want-z)*(1-Math.exp(-dt/.33)):want;   // a repeated frame (pause, a fall's held time) keeps its zoom; a seek snaps
 }
 function draw(x,y,o){
  if(scene!=='horn'&&scene!=='tail'){
   const tx=tiltX*x-tiltY*y;y=tiltY*x+tiltX*y;x=tx;
  }
  x/=scale*scalePulse;y/=scale*scalePulse;


  if(!gain){o[0]=o[1]=o[2]=0;return o}
  const X=abs(x),Y=abs(y),r=dist(x,y),square=max(X,Y);
  let a=0,b=0,c=0,gold=0;
  if(cue.closed){
   // Two closed loops share a waist. Taper into a small crossed
   // ribbon in the hush. Neither the width nor height depends on a hit.
   const size=.235+.97*cue.energy+.042*voice.k+.025*sin(phase);
   const u=abs(tiltX*panelX-tiltY*panelY)/size;
   const v=(tiltY*panelX+tiltX*panelY)/size;
   const lobe=.49+.08*sin(phase*.5)+.06*cue.variation;
   const hush=1-smooth((cue.energy-.1)/.17);
   const loop=hypot((u-.5)*2,v/(lobe*(.4+u)));
   const cross=max(2*(u-1),1.6*(abs(v)-.87*u));
   const d=1+(1-hush)*(loop-1)+hush*cross;
   const band=soft((d-1)*size/(.128+.031*kick.k));
   const side=smooth(.5+panelX*4*dir);
   a=band*(.91-.79*side);b=band*(.12+.79*side);
   c=band*voice.k*.38;
  }else if(scene==='silk'){
   const w=ribbonWidth,edge=smooth((w-X)/.105);
   const f=(cue.reprise?-1:1)*(.20*cos((3.7+g.span)*LOOK.wave*X+flow)+.13*(X-.45));

   const gleam=soft((X-w*(.49-.42*cos(flow*1.45)))/.17);
   const line=soft((y-f)/(.106+.032*drive))*edge;
   a=line*(.39+.35*voice.k+.18*pad.k)+.085*edge*soft((y-f)/.22);
   b=soft((y+f)/.087)*edge*reflection*(.21+.29*pad.k);
   // A travelling filament inside the V. The rim retains its hue.
   hot=soft((y-f)/.056)*edge*(.24+.62*gleam+.45*echo);
   c=line*gleam*(.14+.46*glint);
   for(const h of kicks)b+=line*soft((X-h.a*2.2)/.126)*h.k*at(h)*.7;
   if(echoLevel){
    const trail=-(.20*cos((3.7+g.span)*LOOK.wave*X+echoPhase)+.13*(X-.45));
    const curve=f+echo*(trail-f+.197);
    const trim=smooth((w+.045*echo-X)/.115);
    gold=echoLevel*trim*soft((y-curve)/.078)*(.63+.37*gleam);
    hot=max(hot,soft((y-curve)/.055)*trim*echo*.94);
    b*=1-.85*echo;
   }
   // Highlights live on the current curves. Nothing changes their travel.
   if(glowLevel && ['thread','echo','memory'].includes(hint[2])){
    const trail=-(.20*cos((3.7+g.span)*LOOK.wave*X+echoPhase)+.13*(X-.45));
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
   b+=pressure*(cue.reprise?.05:.42)*soft((square-1+pressure*.92)/.055);
  }else if(scene==='braid'){
   // Two alternating lines pass above and below each other. Notes run
   // from opposite ends and stay on their assigned strand.
   const u=.8*x+.6*y,v=.8*y-.6*x;
   const twist=4*LOOK.wave*u+phase*dir;
   const offset=(.27+.11*voice.k)*sin(twist);
   const ends=smooth((.99-abs(u))/.18);
   const front=.5+.5*cos(twist);
   a=ends*soft((v-offset)/(.114+.026*drive))*(.36+.54*front);
   b=ends*soft((v+offset)/.105)*(.9-.54*front);
   for(const [z,p,side,k,dt] of notes){
    const gleam=soft((side*u+.87-2.7*dt-p)/.19)*k;
    if(side>0)a+=a*gleam;else b+=b*gleam;
   }
  }else if(scene==='duet'){
   // The pickup opens two arms. An ascending run travels outwards on
   // each voice's own arm. Its trail remains attached as the arms turn.
   const angle=atan2(y,x),unwind=smooth((elapsed-bar)/(1.5*bar));
   const extent=.38+.65*smooth(elapsed/bar)-.31*smooth(1-(cue.to-t)/bar);
   const bend=angle+(.85+(1+.35*g.span)*unwind)*PI*r-PI*(.29*elapsed/bar+.24*smooth(elapsed/bar));
   const side=cos(bend),distance=abs(sin(bend))*max(.21,r);
   const edge=smooth((extent-r)/.14)*smooth(r/.15);
   const line=soft(distance/(.122+.04*drive))*edge;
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
   for(const h of kicks)b+=glow*soft((r-2.2*h.a)/.18)*h.k*at(h);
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
     hot=max(hot,join*(1.6*tip+.82*trace*core));
     c=max(c,(tip+core*trace)*f.shine*join);
    }
    const border=smooth((.97-max(X,Y))/.105);
    a*=border;b*=border;c*=border;
   }

  }else if(ringMode){
   const bend=scene==='orbit'?1:smooth(arc/(1.5*bar)),settle=bend;
   const diamond=cue.next==='kite'?smooth(1-(cue.to-t)/(4*bar)):0;
   // Breath follows the phrase. The answer expands over two bars,
   // pulls back over one and settles during the last two beats.
   const cycle=4*bar,age=(elapsed%cycle)/bar;
   const expand=smooth(age/2),contract=smooth(age-2);
   const finish=smooth(2*(age-3.5));
   const inhale=.30+.50*expand-.37*contract-.13*finish;
   const entry=.68-.38*smooth((arc-1.5*bar)/(.5*bar));
   const radius=(scene==='gate'&&elapsed<cycle?entry:inhale)+.045*kick.k;

   const ring=r*(1-diamond)*(1+.14*fold*cos(3*atan2(y,x)+rotation))+.77*1.41421*kiteDist(x*.70711,y*.70711)*diamond;
   const legacy=X-open-LOOK.bow*.105*cos(3*y)*bass.k-.024*kick.k-signature*fold;
   const curve=legacy*(1-bend)+(ring-radius)*bend;
   const edge=bend+(1-bend)*smooth((1-Y)*6);
   const depth=.081+.067*bass.k;
   a=soft(curve/(depth+(.086-depth)*bend))*edge*((1-bend)*(.18+.92*bass.k)+bend*(.47+.33*bass.k));
   b=soft((curve-.16)/.055)*(edge*bend+(1-bend)*smooth((1-Y)*4))*((1-bend)*.33*bass.k+bend*(.29+.24*snare.k));
   c=soft(curve/.069)*bend*(.19+.34*sin(atan2(y,x)*2-phase)**4);
   if(glowLevel&&hint[2]==='ring'){
    const phase6=cos(6*atan2(y,x)+spin);
    c+=glowLevel*soft(curve/.095)*smooth((phase6-.69)/.31);
   }

   if(scene==='orbit'){
    const theta=atan2(y,x),turn=elapsed*PI/(2*bar);
    const gap=smooth(elapsed/bar)*smooth((cue.to-t)/bar);

    const gate=smooth((cos(2*theta-turn*2)+.47)/.79);
    if(cue.coil){
     const winding=cos(theta+8*r-turn);
     const coil=smooth((winding-.63)/.37)*smooth(r/.14)*smooth((radius-r)/.13);
     b=.9*b+.35*coil;
    }
    // Silver is a narrow lit ridge, not a grey fill on the whole ring.
    if(cue.A==='silver')hot=max(hot,.86*soft(curve/.068)*(.6+.4*gate));
    a*=1-gap*(1-gate); b*=1-gap*gate; c*=1-gap*.85;
    for(const [u,p,side,k,dt] of notes){
     const arc=cos(theta-turn-side*(.3+1.7*dt));
     const trace=soft((ring-radius-.078*side)/.11)*smooth((arc-.59)/.41);
     c+=k*trace*gap;
    }
   }
   if(bend<1){
    const q=X-legacy;
    for(const h of kicks)c+=soft((square-.05-h.a*1.98)/.105)*h.k*at(h)*.86*(1-bend);
    for(const h of hats)c+=h.k*soft((X-.88)/.08)*soft((Y-.79)/.1)*(1-bend);
    for(const h of snares)b+=soft((y-dir*(h.n%2?1:-1)*(.86-2.3*h.a))/.125)*h.k*at(h)*smooth((X-q+.29)*5)*(1-bend);
   }
   for(const h of kicks)c+=soft((ring-.04-h.a*1.92)/.112)*h.k*at(h)*settle*.92;
   for(const h of snares)b+=soft((ring-1.12+1.4*h.a)/.078)*h.k*at(h)*settle*.75;
  }else if(scene==='gate'){
   const q=open+LOOK.bow*.105*cos(3*y)*bass.k+.024*kick.k+signature*fold;
   a=soft((X-q)/(.081+.067*bass.k))*(.18+.92*bass.k)*smooth((1-Y)*6);
   b=soft((X-q-.16)/.055)*bass.k*.33*smooth((1-Y)*4);
   for(const h of snares)b+=soft((y-dir*(h.n%2?1:-1)*(.86-2.3*h.a))/.125)*h.k*at(h)*smooth((X-q+.29)*5);
   if(glowLevel&&hint[2]==='gather'){
    const sep=.61-.34*pressure;
    c+=glowLevel*soft((X-q)/.085)*(soft(y/.095)+soft((Y-sep)/.095));
   }
   if(cue.counterline||cue.strain||cue.n>0){
    const cross=soft((y-voiceHeight)/.10)*smooth((q-X)*9);
    b+=cross*(.44+.56*voice.k);
    hot=max(hot,soft((X-q)/.075)*smooth((1-Y)*5)*(.63+.32*cue.energy));
   }
   for(const h of kicks)c+=soft((square-.05-h.a*1.98)/.105)*h.k*at(h)*.86;
   for(const h of hats)c+=h.k*soft((X-.88)/.08)*soft((Y-.79)/.1);
  }else if(scene==='kite'||scene==='crown'){
   const theta=atan2(y,x),crown=scene==='crown';
   const lobes=cos(cue.petals*theta+spin);
   const shape=crown?r/(.81+.155*lobes):
    .77*1.41421*kiteDist(x*.70711,y*.70711)+.25*fold*(r-.77*1.41421*kiteDist(x*.70711,y*.70711)+.12*r*cos(4*theta+rotation));
   const body=.33+.29*bass.k+.085*cos(phase);
   // Carry a stable inner contour through double hits. The transient
   // brightens it without moving its centre.
   const q=width*(body-.12*bass.k+.12*sustain);
   a=soft((shape-q)/.108)*(.34+.66*bass.k);
   for(const h of kicks){
    const wave=dir>0?.12+1.91*h.a:1.02-1.91*h.a;
    b+=soft((shape-wave)/.13)*h.k*at(h)*(.75+.45*soft((shape-q)/.24));
   }
   // Physical panel anchors stay still while the crown turns.
   // Trade the pulse between corners and opposite edge centres.
   if(flare){
    const px=abs(panelX),py=abs(panelY);
    const ex=smooth((.091-abs(px-.864))/.049);
    const ey=smooth((.109-abs(py-.824))/.063);
    const corners=ex*ey,ends=ex*smooth((.104-py)/.059);
    const caps=ey*smooth((.084-px)/.046);
    const wave=.5+.5*cos(PI*beat);
    const sparks=flare*(corners*(.24+.73*wave+.36*kick.k)+
      ends*(.21+.68*(1-wave)+.38*snare.k)+caps*(.21+.48*wave+.36*voice.k));
    a+=sparks;b+=sparks*.28;hot=max(hot,sparks*(1.15+.33*shimmer));
   }
   if(peak&&busy<.5){   // a loud scene: the payoff's extra petals and rays are strokes too (see frame)
    const petal=-lobes;
    const bloom=max(kick.k,voice.k*.62,accent.k*.64);
    a+=soft((shape-.94)/(.057+.059*bloom))*(.19+.84*bloom);
    b+=soft((r-.64-.23*petal)/.067)*(.33+.62*kick.k)*smooth((petal+.68)*1.6);
    c+=soft((r-.94-.18*petal)/.06)*(.65*snare.k+.41*accent.k);
   }else if(busy>.5){
    // Loud: the hand show's loud frames are a few bold bands of the figure's own outline nested out to the panel's edge, in
    // two or three inks (manager audit 1217: one hollow ring with an empty middle is not that). The song's own outline
    // (petals, kite metric, fold) is repeated as an answer band in B and an outer band in A reaching the edge, with a gold
    // core band inside when there is room. The kick brightens the answer band instead of drawing a shell of its own.
    const k=smooth((busy-.5)/.2);
    b+=k*soft((shape-q-.2)/.12)*(.5+.5*kick.k);
    // the outer band only where it still lands inside the panel, the gold core only where there is room; both ramp with q
    // (q breathes with the bass every frame, so a hard gate would pop a whole band)
    a+=k*smooth((.52-q)/.1)*soft((shape-q-.4)/.12)*(.38+.34*voice.k);
    gold+=k*smooth((q-.3)/.08)*soft((shape-q+.19)/.1)*(.42+.38*bass.k);
   }else if(secondary)
     a+=soft((shape-.93)/.068)*(.31+.46*voice.k);
   for(const h of snares){
    const ray=sin((crown?cue.petals/2:2)*theta+spin+.5*PI*(h.n%2));
    c+=soft(ray/.22)*smooth((r-.11)*8)*smooth((1-r)*9)*h.k*at(h)*.87;
   }
   for(const h of hats)c+=soft((square-.92)/.065)*soft((min(X,Y)-.21*(h.n%4))/.118)*h.k*.65;
   for(const [u,p,s,k,dt] of notes){
    const point=soft((shape-.38-.59*dt-.25*p)/.095)*soft(((s>0?X:Y)-u)/.19)*k;
    if(s>0)b+=point;else a+=point*.71;
   }

  }else if(scene==='stairs'||scene==='swing'){
   const sway=sin(phase)*.35;
   const u=scene==='swing'?abs(x-.46*sin(phase+y)):abs(y-.31*cos(3*x+phase));
   const v=scene==='swing'?y:x;
   const step=cos(PI*v*g.spokes+sway);
   const reach=smooth((.98-abs(v))/.13);
   const path=u-.24-.1*cos(phase*.65+dir*v);
   // loud: no step light along the arms (folded, the steps read as thin stripes, uw 110 s); two bold bands instead
   const st=1-busy;
   a=soft(path/.136)*reach*(.52+.37*step*st+.2*busy);
   b=soft((path-.18+.07*busy)/.091)*reach*((.34-.32*step)*st+.5*busy);
   for(const h of kicks)c+=soft((path+.2-h.a*1.54)/.088)*h.k*at(h)*reach;
   for(const h of snares)b+=soft((v-dir*(.91-4*h.a))/.13)*soft(path/.3)*h.k*at(h);
  }else{
   // A soft landing slows the last ring while the audio fades.
   const release=score.endOfMusic+2*bar;
   const q=smooth((release-t)/max(per,release-cue.from));

   a=soft((r-.27*q)/.09)*.44*q;
   c=soft(r/(.055+.094*q))*.31;
  }
  // Keep each new subdivision attached to the active surface.
  if((cue.melody||cue.address!==undefined)&&scene!=='horn'){
   for(const [u,p,side,k,dt] of notes){
    const d=soft(((side>0?X:Y)-u+.12*cos(phase)-p)/.135);
    c+=d*k*min(1,a+b)*.72;
   }
  }
  if(accent.k>0){
   const front=.045+1.72*accent.a;
   // Break a broad impact front into moving arcs during the bloom.
   const slit=peak?.24+.76*soft(cos(atan2(y,x)*3+spin)/.78):1;
   const room=scene==='kite'||scene==='crown'?.46:1;
   c+=soft((r-front)/.105)*accent.k*slit*room;
   b+=soft((r-front*.68)/.071)*accent.k*.48*slit*room;

  }

  for(const [dx,dy,intensity] of answers){
   const spark=soft((dx*y-dy*x)/.155)*smooth((dx*x+dy*y)/.28);
   c+=intensity*spark*min(1,a+b);
  }
  // Lift the travelling edges without filling the unlit background.
  const talking=scene==='silk'||scene==='duet'||scene==='horn';
  const impact=kickGlide*(peak?.74:talking?.31:.12);   // the glide, not the instant kick (flicker 1218)
  // A quiet passage keeps a readable line: below a .4 drive the lone figure is drawn fuller (the hand show keeps its quiet
  // lines about twice as bright as the plain level rule gave; measured on its intro, breakdown and outro, generated-show 1217)
  const power=gain*light*margin*(1+.52*impact+.48*drive)*(1+1.6*smooth((.4-drive)/.3));
  // Expand only the existing bands. Dark gaps remain dark.
  b+=drive*min(.63,a+b)*.46;

  for(let i=0;i<3;i++)o[i]=power*(A[i]*a+B[i]*b+gold*palette.gold[i]+
     c*(.8*A[i]+.2*B[i]));
  return o;
 }
 return {frame,add,heat:()=>hot,busy:()=>busy};
}

export function perform(score,song,curves){
 const palette=lookOf(song,BASE).palette;
 const {per,F,scenes}=score;
 curves.pad=Float32Array.from(song.pad,v=>clamp(v));
 const strikes=list=>list.map(([t,v],j)=>[t,0,0,v,0,j]);
 // Keep nearby pitch steps on the same arm. After a rest, the
 // answering line starts on the other arm. Pitch classes wrap at C.
 const voices=[{t:-Infinity,p:0,n:0},{t:-Infinity,p:0,n:0}];
 let active=0;
 const lead=song.notes.map(([t,v,p])=>{
  const gap=t-voices[active].t;
  if(gap>per*1.5){active=1-active;voices[active].n=0}
  else {
   const cost=q=>abs((p-q.p+18)%12-6)+min(3,(t-q.t)/per)+(t-q.t<.25*per?4:0);
   if(cost(voices[1-active])+1<cost(voices[active]))active=1-active;
  }
  const voice=voices[active];
  voice.t=t;voice.p=p;
  return [t,0,60+p,min(1,2*v),0,voice.n++,active?1:-1];
 });
 // Soft corroborating hits light the existing path in the accent
 // layer. Only primary strokes get a moving highlight of their own.
 const waves=lane=>strikes(lane.filter(h=>h[1]>.74));
 const tracks={kick:waves(score.feet),snare:waves(score.backbeat),hat:strikes(song.hats),
  bass:song.bassNotes.map(([t,p,l,v])=>[t,l,p,v]),
  lead,
  motif:score.calls.map(([t,n,p,v])=>[t,0,62+p,.58+.42*v,0,n,p<0?-1:1])};
 const current=layer(tracks,score,song,curves),previous=layer(tracks,score,song,curves),other=[0,0,0];
 let lift=0,strobe=0,slashOn=1,strike,crack,shine,headroom,heat,ringAccent,slash,accentInk;
 let fans=[],handoff=0,mix=1,pull=1,dim=1;
 function frame(t){
  const i=max(0,scenes.findLastIndex(s=>s.start<=t)),cue=scenes[i];
  // Shared attack after all figure crossfades, including entrances
  // where the travelling waves are intentionally held in reserve.
  heat=0;slash=null;accentInk=palette[cue.B];
  ringAccent=cue.figure==='orbit'||cue.exchange;
  function attack(events){
   let amount=0;
   for(let j=recent(events,t);j>=0;j--){
    const [at,v]=events[j],a=t-at;
    if(a>.28)break;
    // Leave a valley when drums alternate rapidly. Treat near-unisons
    // as one arrival so they do not clip each other's crest.
    const space=spacing(score,at);
    // Attack, temperature and the travelling front have independent
    // lifetimes. The white centre cools before the shape dies away.
    const span=min(.23,max(.10,space-.052));
    // Reserve a short roll's brightest point for its final stroke.
    const room=.67+.33*smooth((space-.11)/.09);
    const crest=smooth((v-.47)/.42)*(1-smooth(a/min(.19,span)));
    if(events[j][2])heat=max(heat,crest*room*(events===score.backbeat?.72:1));
    if(events===score.backbeat&&v>.62&&a<.23&&!slash)
     slash={side:j%2?1:-1,age:a,travel:.14+3.75*a,level:smooth((v-.6)/.26)*(1-smooth(a/.23))};
    amount=max(amount,room*(.36+.64*smooth((v-.49)/.41))*(1-smooth(a/span)));
   }
   return amount;
  }
  strike=attack(score.feet);const kickHeat=heat;crack=attack(score.backbeat);
  shine=max(strike,crack);
  // Ease down a lingering bright stroke just before another strong
  // attack. Close doublets share the crest instead of strobbing.
  let recovery=0;
  for(const lane of [score.feet,score.backbeat]){
   const next=lane[recent(lane,t)+1];
   if(!next)continue;
   const gap=next[0]-t;
   recovery=max(recovery,smooth((next[1]-.58)/.32)*smooth(gap/.048)*smooth((.14-gap)/.09));
  }
  headroom=1-.52*recovery*(1-shine);

  // Begin the incoming stroke on the first display sample at or
  // after the downbeat. Keep the outgoing line for a short dissolve.
  const duration=min(cue.end-cue.start,per*(cue.figure==='tail'?4:cue.figure==='silk'?2:1.5));
  mix=i?smooth((t-cue.start+1/48)/duration):1;
  pull=1;dim=1;
  // flicker 1218: the hits no longer flash the whole figure. Its light swells with the glide of kicks and snares; the white
  // crest (heat) is a deliberate strobe only: the payoff scene's first two bars, on the kick alone (at most one flash a beat)
  lift=.4*(glide(score.feet,t)*.6+glide(score.backbeat,t)*.4);   // a gentle swell, not a pump
  strobe=cue.payoff&&Number.isFinite(score.peak)&&t>=score.peak&&t<score.peak+8*per?1:0;
  heat=strobe?kickHeat:0;
  headroom=1;
  const point=score.falls.find(([a,b,c])=>t>=a&&t<c+.85*per);
  const fall=point&&{start:point[0],extinct:point[1],return:point[2],end:point[2]+.85*per};

  if(fall && t>=fall.start && t<fall.end){
   const back=t>=fall.return;
   const progress=clamp((t-fall.start)/(fall.extinct-fall.start));
   const u=back?smooth((t-fall.return)/(fall.end-fall.return)):1-(.42*progress+.58*smooth(progress));
   pull=.035+.965*u;
   dim=smooth(u/.14);
  }

  const live=sample(curves.presence,t*F);
  const memory=.36*smooth((t-score.tail)/(2*per))*smooth((score.endOfMusic-t)/(6*per));
  dim*=max(live,memory)*smooth(t/.16)*smooth((score.endOfMusic-t)/1.4);
  for(const [a,b] of score.silences){
   if(t>=a&&t<b)dim=0;
   else dim*=t<a?smooth((a-t)/.17):smooth((t-b)/.092);
  }
  fans=[];handoff=0;
  const exchange=score.fans.find(v=>t>=v.start&&t<v.end);
  if(exchange){
   const {start,end,rows}=exchange;
   handoff=.86*smooth((t-max(start,rows[0][0]-per/4))/per)*smooth((end-t)/(1.5*per));
   for(const [j,[at,group,pitch,vel]] of rows.entries()){
    const a=t-at;if(a<0)continue;
    const n=j%5;
    const tail=smooth((end-t)/(group===0?4*per:2*per));

    const launch=smooth(a/.26),level=smooth(a/.067)*(.38+vel+.38*(1-smooth(a/.36)));
    if(group===2)fans.push({both:true,level:level*(1-smooth(a/.61)),height:.76-.17*n,reach:launch});
    else fans.push({sign:group===0?1:-1,level:tail*level,
      slope:(n-2)*.43+.014*(pitch-6),reach:launch*(.81+.13*vel)});
   }
  }
  current.frame(fall && t>=fall.start && t<fall.return?fall.start:t,i);
  // the snare's travelling slash: rises over 40 ms instead of the instant crack; a loud scene draws the snare's own bar
  // (layer marks) instead, so the slash is not drawn there (flicker 1218)
  slashOn=1-current.busy();
  if(mix<1)previous.frame(t,i-1);
  core();
 }
 // White budget (loud-calm 1217). A drum crest whitens the figure. It used to whiten every lit pixel, so in a loud passage
 // (a strong kick on every beat) a folded figure, repeated round the panel, flashed as a dense white lace. The hand show's
 // loud frames keep their white to the stroke centres (about a third of the lit area at most). Each frame the crest is
 // allowed only on the brightest quarter of the lit figure: the 75th percentile of the lit values on an 11 x 9 probe grid
 // is the cut, and the crest fades in above it. Quiet frames are untouched in shape: their cut follows their own light.
 let cut=0;
 const CX=11,CY=9,probeOut=[0,0,0],lits=new Float64Array(CX*CY);
 function core(){
  cut=0;
  if(!dim||heat<=0)return;
  let n=0;
  for(let j=0;j<CY;j++)for(let i=0;i<CX;i++){
   base((i+.5)/(CX/2)-1,(j+.5)/(CY/2)-1,probeOut);
   const v=max(probeOut[0],probeOut[1],probeOut[2]);
   if(v>.06)lits[n++]=v;
  }
  if(n<4)return;
  const s=Array.from(lits.subarray(0,n)).sort((a,b)=>a-b);
  cut=s[Math.floor(.75*(n-1))];
 }
 let filament=0;
 function add(x,y,o){
  base(x,y,o);
  return finish(x/pull,y/pull,o);   // finish works in the pulled space, as base draws (a fall shrinks the figure)
 }
 function base(x,y,o){
  filament=0;
  if(!dim){o[0]=o[1]=o[2]=0;return o}
  const px=x,py=y;
  x/=pull; y/=pull;
  current.add(x,y,o);
  filament=current.heat();
  if(mix<1){
   previous.add(x,y,other);
   filament=mix*filament+(1-mix)*previous.heat();
   for(let i=0;i<3;i++)o[i]=mix*o[i]+(1-mix)*other[i];
  }
  if(pull<1){
   // A small ember carries the last few frames below the panel spacing.
   const radius=.083+.055*pull;
   const ember=soft(hypot(px,py)/radius)*(1-smooth(pull/.48));
   const edge=1-smooth((1-pull)/.15)*(1-smooth((1.13-max(abs(x),abs(y)))/.13));
   for(let k=0;k<3;k++)o[k]=(edge*o[k]+ember*[1,.56,.23][k]);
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
   filament=(1-handoff)*filament+handoff*join;
   for(let j=0;j<3;j++)o[j]=(1-.9*handoff)*o[j]+handoff*(
     left*palette.gold[j]+right*palette.ice[j]+join*[1,.69,.46][j]);
  }

  // Snare pairs cut across opposite sides and travel out on the
  // answer hue. A simultaneous kick keeps the centre of the stroke.
  if(slash&&slashOn>0){
   const along=.78*x+slash.side*.625*y,across=.78*y-slash.side*.625*x;
   const lift=soft((abs(along)-slash.travel)/.093)*smooth((.72-abs(across))/.29)
    *smooth((1.02-hypot(x,y))/.22)*slash.level*smooth(slash.age/.04)*slashOn;
   const path=smooth(max(o[0],o[1],o[2])/.19);
   for(let j=0;j<3;j++)o[j]+=.79*lift*accentInk[j]*path;
  }
  return o;
 }
 function finish(x,y,o){
  if(!dim)return o;
  // Preserve a black interval between overlapping strokes. Ease the
  // dim shoulder, retaining the centre of the stroke and its hue.
  const value=max(o[0],o[1],o[2]);
  const contrast=.65+.35*smooth(value/.31);
  // Reserve headroom on each contour. A kick lights its body, a snare
  // catches the shoulder. Avoid adding a second flash on coincident hits.
  if(!value)return o;
  const edge=1-smooth(value/.56);
  const hit=lift*(.3+.12*edge)+strobe*strike;   // a glide; a full hit only inside the strobe (frame)
  const floor=min(o[0],o[1],o[2]);
  const chroma=value-floor;
  // Keep the ring broken into hot facets. A full white circle would
  // swallow the coloured stroke, especially on a sustained bass note.
  const facet=ringAccent?.1+.9*smooth((abs(x*y)-.04)/.17):1;
  const crest=cut?smooth((value-cut)/max(.03,.35*cut)):1;   // white budget: only the brightest quarter (core())
  const glint=max(clamp(filament),min(1,1.18*heat)*facet*smooth((value-.06)/.43)*crest);
  const power=dim*contrast*(.92*headroom+hit*(1.2+edge*.55));
  for(let j=0;j<3;j++){
   const pure=(o[j]-floor+.012*value)/(chroma+.012*value);
   const ink=.12*pure*pure+.88*pure;
   o[j]=power*value*(ink+(.005+.88*glint)*(1-ink));
  }
  return o;
 }
 return {frame,add};
}

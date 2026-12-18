// Compile a recording into a sequence of related drawings. Everything in
// the result is plain data so a worker and a random seek agree exactly.
const {abs,cos,sin,PI,max,min,round,floor,hypot}=Math;
const tau=2*PI, limit=x=>min(1,max(0,x)), ease=x=>limit(x)**2*(3-2*limit(x));
const avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:0;
const interval=(a,b)=>((a-b)%12+18)%12-6;
function hash(xs,h=2166136261){
 for(const x of xs)h=Math.imul(h^round(x*1024),16777619);
 return h>>>0;
}
function fraction(h,i){
 let x=h+Math.imul(i,0x9e3779b9);
 x=Math.imul(x^(x>>>16),0x7feb352d);
 x=Math.imul(x^(x>>>15),0x846ca68b);
 return ((x^(x>>>16))>>>0)/4294967296;
}
function colour(h,s){
 return [0,4,2].map(k=>.006+.994*(1-s+s*limit(abs(((h*6+k+60)%6)-3)-1))**1.7);
}
// Anchors are positions in a phrase, never instructions to strike a note.
// Repeated notes can meet at one joint. A rest interrupts the connection.
// A reply can form a face with its earlier statement.
function construct(v,key){
 const {pitches,space,accents,depth,echo,range,order,overlap,offbeat,energy,minor}=v;
 const rand=i=>fraction(key,i);
 const rows=[],links=[],faces=[],seen=new Map();
 const total=pitches.length,N=min(total,max(2,round(2+energy*2+range*1.8+depth)));
 const arc=(.15+.72*echo+.36*overlap-.24*offbeat)*PI;
 const roll=(rand(2)-.5)*1.24,flex=(.26+.55*depth)*(.72+.48*rand(3));
 const winding=minor?-1:1;
 const join=(j,k,step)=>{
  const a=rows[j],b=rows[k],d=hypot(a.x-b.x,a.y-b.y);
  if(d<.09)return;
  links.push({a:j,b:k,width:(.055+.09*b.v)/(1+.08*order),
   weight:.42+.46*a.v,bend:min(.37,d*.38)*Math.tanh(step*.47+roll),
   split:b.rest>.48&&b.rest>.8*echo,edge:abs(step)>4});
 };
 for(let j=0;j<N;j++){
  const ix=round(j*(total-1)/max(1,N-1));
  const p=pitches[ix],s=space[ix],velocity=accents[ix],u=N===1?.5:j/(N-1);
  const y=v.height[ix],a=(2*u-1)*arc+roll+.33*y;
  const radial=.38+.22*velocity+.18*y+.14*s;
  const turn=order>1?.58+.38*echo:.09+.68*overlap;
  const x=(1-turn)*((2*u-1)*.79)+turn*radial*sin(a);
  const h=(1-turn)*flex*y+turn*(radial*cos(a)-.2*(1-echo));
  const old=seen.get(p);
  const tilt=(winding*.19+roll+.25*interval(p,pitches[0]))+.58*a;
  rows.push({x,y:h,tilt,u,v:velocity,tension:v.dissonance[ix],pitch:p,
    rest:s,lag:limit(s*.65+.35*u),span:(.08+.23*s+.045*velocity),fork:old!=null&&j-old>1});
  const base=j>0?interval(p,rows[j-1].pitch):0;
  if(j&&s<.89)join(j-1,j,base);
  if(old!=null&&j-old>1){
   join(old,j,base);
   faces.push([old,j-1,j]);
  }else if(j>=2&&base*interval(rows[j-1].pitch,rows[j-2].pitch)<0&&overlap>.36){
   faces.push([j-2,j-1,j]);
  }
  seen.set(p,j);
 }
 const mass=avg(rows.map(n=>n.x)),centre=avg(rows.map(n=>n.y));
 for(const n of rows){
  n.x-=mass;n.y-=centre;
  if(order>1){
   // Keep a clearance between neighbouring voices in a round.
   n.y=max(.24,.50+.55*n.y);
   n.x=Math.tanh(n.x)*min(.89,3.2/order);
  }
 }
 const scale=.84/max(.73,...rows.map(n=>hypot(n.x,n.y)+n.span*.57));
 for(const n of rows){n.x*=scale;n.y*=scale}

 return {nodes:rows,links,faces,order,reflect:v.reflect,twist:roll,
   aperture:limit(.56*echo+.31*overlap+.22*rand(4)),axis:PI*(rand(6)-.5)*.48+v.direction*.48,
   bevel:rand(9),depth,stagger:offbeat*(.45+.33*rand(7)),extent:range};
}
function planPhrase(s,c,q,p,history){
 const within=v=>v.start<q.end&&v.end>q.start;
 const chords=(c.harmony?.chords||[]).filter(within);
 const local=p.events.filter(e=>e[0]>=q.start&&e[0]<q.end);
 const actors=p.actors.map(j=>c.layers[j]).filter(a=>within(a)&&a.kind!=='texture');
 const strikes=p.strikes.filter(e=>e[0]>=q.start&&e[0]<q.end).sort((a,b)=>a[0]-b[0]);
 const active=actors.flatMap(a=>a.notes).filter(n=>n.at>=q.start&&n.at<q.end&&
  Number.isFinite(n.pitch)&&n.confidence>0).sort((a,b)=>a.at-b.at);
 const tonal=active.map(n=>[n.at,n.v,n.pitch]);
 // The raw note tuple is [time, duration, pitch class, strength].
 const tones=tonal.length>=3?tonal:local.map(([at,dur,pc,power])=>[at,power??dur,pc]);
 // Unpitched music has its own spatial map from the actual subdivisions.
 // Do not insert artificial pitched events into the performance.
 const src=tones.length?tones:strikes.length?strikes:chords.flatMap(a=>a.pitches.map(k=>[a.start,a.margin,k]));
 const line=src.slice(0,24);
 const steps=line.map((e,j)=>j?interval(e[2],line[j-1][2]):0);
 const gaps=line.map(([at],j)=>j?(at-line[j-1][0])/s.per:0);
 const pitch=line.map(e=>round(e[2]));
 const centre=avg(pitch);
 const height=pitch.map(x=>Math.tanh((x-centre)/4));
 const density=limit((strikes.length+local.length)*s.per/(3*max(s.per,q.end-q.start)));
 const space=gaps.map((g,j)=>limit((j?g:gaps[1]??1)/1.75));
 const dissonance=line.map(([at,,k])=>{
  const chord=chords.find(v=>v.start<=at&&at<v.end);
  return chord?avg(chord.pitches.map(v=>Number([1,2,6].includes(abs(interval(k,v)))))):0;
 });
 const tension=avg(chords.map(v=>v.tension));
 const resolution=chords.length>1?chords[0].tension-chords.at(-1).tension:0;
 const agreement=avg(chords.map(a=>a.common.length/max(1,a.pitches.length)));
 const offbeat=avg(gaps.slice(1).map(n=>2*abs(round(n)-n)));
 const depth=limit(.39*q.low+.38*c.id.depth+.23*density);
 const range=limit((max(0,...steps)-min(0,...steps))/10);
 const overlap=limit(actors.reduce((a,v)=>a+min(v.end,q.end)-max(v.start,q.start),0)/max(.01,q.end-q.start)*.46+.3*agreement);
 const direction=avg(steps.map(Math.sign));
 const contour=steps.slice(1,7),onsets=gaps.slice(1,7).map(v=>round(v*4));
 const stamp=hash([...contour,...onsets,tones.length?1:0]);
 const recall=contour.length>=3&&history.get(stamp);
 const echo=limit(.42*p.layout.echo+.26*agreement+.17*Number(p.layout.hook!=null)+.27*Number(!!recall));
 const cycle=steps.slice(1).findIndex((_,j)=>j>0&&j*2<=steps.length-1&&
   steps.slice(1,j+1).every((d,k)=>d===steps[1+j+k]&&abs(gaps[1+k]-gaps[1+j+k])<.14));
 const order=cycle>0?min(6,1+round(echo*cycle)):1+round(echo**2*(1+q.energy*2.8));
 const reflect=p.dialogues.some(within)||cycle>0&&order===1;
 const energy=limit(q.energy*(q.payoff?1:.82)+.18*density);
 const signature=hash([...steps,...gaps,...chords.flatMap(k=>k.pitches),...p.layout.attacks],c.id.key);
 const accents=line.map(e=>limit(e[1]));
 const motif=recall?.motif??construct({pitches:pitch,space,accents,depth,echo,range,order,overlap,offbeat,
  energy,minor:s.mood.minor,height,dissonance,direction,reflect},c.id.key);
 const transpose=recall?interval(pitch[0],motif.nodes[0].pitch):0;
 const support=[...actors.flatMap(a=>a.notes.filter(n=>n.confidence>0).map(n=>[n.at,n.end])),
  ...chords.filter(c=>c.pitches.length).map(c=>[c.start,c.end])];
 const statement=recall?recall.statement+1:0;
 const tone=.54+.19*Number(!!s.mood.minor)+.12*Math.tanh(q.tilt)-.58*depth+.07*agreement;
 const hue=tone+(fraction(c.harmonicId.key,2)-.5)*.34+interval(q.root,s.mood.key)*.018;
 const hue2=hue+(.27+.18*echo+.04*tension)*(direction<0?-1:1);
 const lead=colour(hue,.99),answer=colour(hue2,.97);
 // No oscillator changes the layout between events. Integration runs
 // from the onset to the measured release or the end of the phrase.
 const design={motif,signature,statement,transpose,support,echo,density,tension,resolution,depth,range,offbeat,
   direction,overlap,lead,answer,origin:recall?.origin??q.start,
   force:limit((q.payoff?.58:0)+.34*energy+.28*tension+.13*range),
   reach:.43+.36*energy+.09*range+.09*agreement,angles:steps.map(n=>n/6),
   confidence:{pitch:active.length?avg(active.map(n=>limit(n.confidence))):avg(tones.map(n=>limit(n[1]))),attacks:avg(strikes.map(n=>limit(n[1]))),
     harmony:avg(chords.map(v=>limit(v.margin))),repetition:echo},
   transport:{turn:direction*PI*.58+(echo-.5)*c.id.hand,spread:.15+.64*offbeat,
    tension:chords.map(v=>[limit((v.start-q.start)/(q.end-q.start)),v.tension])}};
 // Project continuous partials through the SAME note graph as the
 // individual attacks. Adjacent pitch classes join cleanly, a broken
 // rhythm leaves more room for the folds between their bearings.
 const scatter=limit(c.id.timingScatter+offbeat*(1-s.geometry.legato));
 // A legato voice has correlated partials. Bending the common axis
 // once for every overtone would turn a held line into a jagged one.
 const spread=limit((1-s.geometry.legato)*(.44+.64*scatter)+scatter**2)**2;
 const signaturePath=motif.nodes.map((node,j)=>({
   freq:1+abs(interval(node.pitch,motif.nodes[max(0,j-1)].pitch)),phase:node.tilt+node.lag*PI,
   dx:node.x*(.28+.72*node.v),dy:node.y*(.29+.71*node.tension)
 }));
 const harmonics=signaturePath.slice(0,4);
 // The first partial follows the contour. Higher ones move the edge
 // independently according to measured anticipation and release.
 design.field={harmonics,spread,angle:motif.axis*spread,turn:design.transport.turn*spread,
   fold:range*spread,drift:statement%2?-direction:direction,
   spacing:motif.nodes.map(n=>n.lag),mass:avg(accents),scale:spread*(overlap-.5),
   response:limit(overlap+tension*.32),extension:limit(range+.26*depth)};
 if(contour.length>=3)history.set(stamp,design);
 return design;
}
// Evidence is kept separate from playback. A harmonic interpretation
// or a grid fit may explain a position but can never enqueue an onset.
// Scores are support ratios, not probabilities of instrument identity.
function evidence(s,c){
 const scale=s.mood.minor?[0,2,3,5,7,8,10]:[0,2,4,5,7,9,11];
 const bins=Array.from({length:12},(_,j)=>avg((s.units??[]).map(u=>u.ch?.[j]||0)));
 const mass=bins.reduce((a,b)=>a+b,0);
 const support=mass?scale.reduce((a,j)=>a+bins[(s.mood.key+j)%12],0)/mass:0;
 const mode=3+Number(!s.mood.minor),third=bins[(s.mood.key+mode)%12];
 const alternate=bins[(s.mood.key+7-mode)%12];
 const tonal=limit((support-7/12)/(1-7/12));
 const key={root:s.mood.key,minor:s.mood.minor,confidence:tonal,
   modeConfidence:limit((third-alternate)/max(.0001,third+alternate))};
 const beats=(c.rhythm?.blocks??[]).map(b=>({start:b.start,end:b.end,
  subdivision:b.name,phase:b.phase,confidence:limit(b.weight)}));
 const drums=(list,lane)=>list.map(([at,v,,edge])=>({at,lane,level:v,
  confidence:limit(Math.sqrt(v*(edge??0))),edge:!!edge}));
 const onsets=[...drums(s.feet??[],'kick'),...drums(s.backbeat??[],'snare')]
   .sort((a,b)=>a.at-b.at);
 const progression=(c.harmony?.chords??[]).map(k=>({
   start:k.start,end:k.end,label:k.label??null,confidence:limit(k.margin),
   tension:k.tension,pitches:k.pitches,bass:k.bass,shared:k.common
 }));
 return {key,tempo:{bpm:60/s.per,confidence:avg(beats.map(b=>b.confidence))},
   beats,onsets,progression};
}
export function scoreSpace(s){
 const c=s.composition,history=new Map();
 const reading=c.evidence=evidence(s,c);
 c.intents=s.scenes.map((q,i)=>{
  const p=c.parts[i],design=p.layout.design=planPhrase(s,c,q,p,history);
  const {motif,origin,statement}=design;
  // Public debug identifier refers to this phrase's geometry only.
  q.figure=hash(motif.nodes.flatMap(n=>[n.x,n.y,n.tilt,n.pitch]),c.id.key).toString(36);
  const parts=p.actors.map(j=>c.layers[j]).filter(a=>a.start<q.end&&a.end>q.start);
  const grid=reading.beats.filter(b=>b.start<q.end&&b.end>q.start);
  const timing=avg(grid.map(b=>b.confidence));
  const confidence={...design.confidence,tonality:reading.key.confidence,timing};
  const dynamics=q.energy-(s.scenes[i-1]?.energy??q.energy);
  const texture={air:q.air,tilt:q.tilt,low:q.low,density:design.density};
  const arc={dynamics,tension:design.tension,release:design.resolution,
    drive:limit(.5*q.energy+.32*design.density+.18*abs(dynamics)),
    space:limit((1-design.density)*(.5+.5*(q.air??0)))};
  return {start:q.start,end:q.end,action:q.intent,voices:[...new Set(parts.map(a=>a.kind))],
    motif:q.figure,origin,statement,confidence,energy:q.energy,tension:design.tension,
    texture,arc,transpose:design.transpose,relation:q.relation};
 });
}

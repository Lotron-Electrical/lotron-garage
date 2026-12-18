// Derive a harmonic drawing once. Geometry contains only relative
// distances, bearings and ink. No playback clock or scheduled attacks.
const {min,max,abs,round,floor,PI,sin,cos}=Math;
const clip=x=>min(1,max(0,x));
const pc=x=>((x%12)+12)%12;
const mix=(a,b,t)=>a+(b-a)*t;
function hue(h){
 return [0,4,2].map(k=>.006+.994*clip(abs(((h+k)%6+6)%6-3)-1)**1.85);
}
export function inks(h,contrast){
 return [hue(h),hue(h+contrast),hue(h-1.03),hue(h+contrast+.88)];
}
function length(v){
 // Device notes remain open until the corresponding partial drops out.
 return Number.isFinite(v.end-v.start)?max(0,v.end-v.start):1;
}
function register(notes){
 const byPitch=new Map();
 for(const n of notes){
  const v=length(n)*(n.support??1)*(.25+.75*(n.level??1));
  byPitch.set(n.pitch,(byPitch.get(n.pitch)||0)+v);
 }
 return [...byPitch].sort((a,b)=>b[1]-a[1]||a[0]-b[0]);
}
export function bedDesign(d,id){
 const root=d.root,held=register(d.notes);
 const occupancy=held.reduce((z,[,w])=>z+w,0)||1;
 let breadth=0,colour=0,tension=0;
 const classes=[];
 for(const [p,w] of held){
  const k=pc(p-root),f=w/occupancy;
  breadth+=f*min(1,abs(p-root)/18);
  colour+=f*sin(k*PI/6);
  tension+=f*(1-cos(k*PI*7/6))*.5;
  if(!classes.includes(k))classes.push(k);
 }
 // A lone pitch leaves open space. Simultaneous intervals can join two
 // sectors into a loop, or pass underneath a neighbour on their way out.
 const voice=d.voicing??clip(breadth*2),interval=classes[1]??0;
 const overlap=clip(.54*voice+.28*breadth+.18*tension);
 const density=clip(.34*id.branch+.28*overlap+.22*id.echo+.16*abs(id.turn));
 const order=2+round(3*density+1.7*abs(sin(interval*PI/6))+.8*breadth);
 const symmetry=order%2===0?2:classes.length===1?order:1;
 const paths=[];
 // A sustained part moves in its own register. The opening intervals
 // set up a permanent spacing system. No attack can move these anchors.
 const melody=id.tune??[];
 const motion=melody.slice(1).map((k,i)=>k-melody[i]);
 const travel=motion.reduce((s,x)=>s+abs(x),0);
 const stride=max(1,...motion.map(abs));
 const span=travel?abs(melody.at(-1)-melody[0])/travel:0;
 const direction=motion.find(x=>x!==0)??0;
 const steps=motion.map(x=>x/stride);
 const section=order%2===0?order/2:order;
 const flow=Array.from({length:order},(_,j)=>{
  const k=floor((j%section)*steps.length/section);
  const step=steps[k]??0;
  const after=steps[(k+1)%max(1,steps.length)]??0;
  return {step,after,turn:after*step<0,offset:.28*step+.08*after};
 });
 const h=pc(7*root)/2+colour+id.turn;
 for(let j=0;j<order;j++){
  // Antipodal paths share a contour. Octaves share a hue, but the
  // highest partial gets the greatest reach.
  const [p,w]=held[(j%(order/symmetry))%held.length];
  const degree=pc(p-root);
  const tilt=sin(degree*PI/6+id.turn);
  const slope=cos(degree*PI/6+id.phase);
  const interval=pc(classes[(j%(order/symmetry)+1)%classes.length]-degree);
  const tension=(1-cos(interval*PI*7/6))*.5;
  const size=clip(w/held[0][1]);
  const branch=clip(.49*tension+.31*voice+.2*id.hinge);
  const flowAt=flow[j],{step,after,turn,offset}=flowAt;
  const accent=abs(step);
  const length=(.58+.21*size+.11*clip((p-40)/36)+.065*slope)*(travel?.73+.32*accent:1);
  const anchor=.13+.13*id.aspect+.08*branch+.13*abs(step-after);
  const bend=.49*tilt+.24*colour+.19*id.curve+.62*step;
  const gap=.06+.25*branch+.07*breadth;
  const coupled=voice>.23||degree!==0;
  // The next interval determines the endpoint of this path. Parallel
  // intervals run outwards. Reversals can meet a neighbouring register.
  const join=coupled&&turn?Math.sign(step):order<=4&&overlap+tension*.53>.64?Math.sign(tilt)||id.hand:0;
  const fork=order<=4&&!join&&branch>.60&&overlap>.45&&j%(order/symmetry)===0;
  // A sector carries one sustained interval. Control points are in
  // sector angles and panel radii, so different connections change both
  // the outline and the dark openings within it.
  paths.push({anchor,length,bend,gap,join,fork,degree,size,offset,
   bridge:join?flow[(j+join+order)%order].offset-offset:0,
   bias:.28*(after-step),stretch:span*step,
   curve:.22+.59*(.5+.5*slope),width:.058+.025*size+.012*id.aspect,
   rootward:coupled&&(!travel||turn||!step||step*direction<0)});
 }
 return {paths,order,ink:inks(h,2.06+.83*tension),squash:1.04+.28*(1-breadth)+.31*span,
  spin:id.hand*(1-.68*span)/(30+24*id.echo+17*breadth),tilt:colour,
  aperture:.095+.1*breadth+.075*id.aspect,overlap};
}

// Use the first statement as a spatial memory for each harmonic return.
// A pitch interval moves a curve in height. The spacing between pitches
// places the bends along it. Reversals in the line create separate spans.
export function voiceDesign(r,id){
 const tones=register(r.tones),root=tones[0]?.[0]??r.centre;
 const rows=r.calls.map(c=>c.contour).filter(row=>row.length>1);
 const notes=rows.length?rows.reduce((a,b)=>b.length>a.length?b:a):
   r.melody.map(n=>({at:n.start,pitch:n.pitch}));
 const first=notes[0]?.pitch??root;
 const span=max(.001,(notes.at(-1)?.at??0)-(notes[0]?.at??0));
 const extent=max(0,...notes.map(n=>abs(n.pitch-first)));
 const limit=max(1,extent);
 const width=clip(extent/12);
 const velocity=notes.length<2?0:clip((notes.length-1)/(5*span));
 const shape=notes.map(n=>({u:(n.at-notes[0].at)/span,h:(n.pitch-first)/limit}));
 let turns=0,direction=0;
 for(let j=1;j<shape.length;j++){
  const d=Math.sign(shape[j].h-shape[j-1].h);
  if(d&&direction&&d!==direction)turns++;
  if(d)direction=d;
 }
 const terminal=shape.at(-1)?.h??0;
 const bend=shape.reduce((a,n)=>a+n.h-n.u*terminal,0)/max(1,shape.length);
 const positions=[];
 for(const [pitch,weight] of tones){
  const step=pc(pitch-root);
  if(positions.some(k=>k.step===step))continue;
  positions.push({step,w:weight/tones[0][1]});
  if(positions.length===5)break;
 }
 const intervals=positions.map(n=>sin(n.step*PI/6));
 const bias=intervals.reduce((n,x)=>n+x,0)/max(1,intervals.length);
 // Keep the actual turning points. A returning pitch closes its
 // contour. An unresolved line keeps its endpoints apart. Successive
 // reversals allocate space in proportion to musical time.
 const knots=shape.filter((v,j)=>!j||j===shape.length-1||
  (v.h-shape[j-1].h)*(shape[j+1].h-v.h)<=0);
 const steps=knots.slice(1).map((v,j)=>({width:v.u-knots[j].u,rise:v.h-knots[j].h}));
 const lengths=steps.map(v=>.35*v.width+.65*abs(v.rise));
 const mass=lengths.reduce((a,b)=>a+b,0);
 const facets=steps.map((v,j)=>({
  unit:mass?lengths[j]/mass:0,direction:Math.sign(v.rise),
  time:v.width,fold:clip(abs(v.rise)*.75+.25*abs(terminal)),
  gap:clip(v.width*steps.length-1)
 }));
 const closure=extent?1-clip(abs(terminal)*2):0;
 const contrast=2.05+.63*abs(bias)+.32*id.aspect;
 const h=pc(7*root)/2+.57*id.turn+.52*terminal;
 // Preserve the wide, bilateral lift of a descending unison. A turning
 // line folds across the centre. An ascent opens on an oblique axis.
 const sides=1+min(2,turns);
 const voiceCount=1+Number(positions.length>1&&positions[1].w>.18);
 const sectors=positions.map(({step,w})=>({
  slope:sin(PI*step/6)*(.24+.25*w),weight:w,
  opening:.08+.19*abs(cos(PI*step/6)),tilt:cos(PI*step/6+id.phase)*.41
 }));
 const highHue=.76*terminal+.31*sin(h)+.28*id.turn+1.4*(1-abs(terminal));
 return {shape,sides,facets,closure,voiceCount,sectors,terminal,bend,bias,width,velocity,
  axis:PI*.19*max(0,terminal)*id.hand+id.turn*.18+bend*.38,
  ink:inks(h,contrast),answer:inks(h+1.08+terminal*.54,contrast),
  forte:inks(highHue,1.05+.57*abs(bias))};
}

export function profileAt(shape,u){
 if(!shape.length)return 0;
 for(let i=1;i<shape.length;i++){
  const a=shape[i-1],b=shape[i];
  if(u>b.u)continue;
  const k=clip((u-a.u)/max(.001,b.u-a.u));
  return mix(a.h,b.h,k*k*(3-2*k));
 }
 return shape.at(-1).h;
}

// Evaluate the exact distance from each lamp to the nearby segments.
// Spatial buckets also work for an irregular ceiling with no grid.
export function drawing(){
 const n=10,tiles=Array.from({length:n*n},()=>[]);
 const tile=x=>min(n-1,max(0,floor((x+1)*n*.5)));
 function span(a,b,width,ink,level,heat=0){
  if(level<=.001)return;
  const dx=b[0]-a[0],dy=b[1]-a[1];
  const segment={x:a[0],y:a[1],dx,dy,inv:1/max(.0000001,dx*dx+dy*dy),
    r:1/(width*width),ink,level,heat};
  const x0=tile(min(a[0],b[0])-width),x1=tile(max(a[0],b[0])+width);
  const y0=tile(min(a[1],b[1])-width),y1=tile(max(a[1],b[1])+width);
  for(let j=y0;j<=y1;j++)for(let i=x0;i<=x1;i++)tiles[j*n+i].push(segment);
 }
 function paint(x,y,out){
  let r=0,g=0,b=0;
  const cells=tiles[tile(y)*n+tile(x)];
  for(const s of cells){
   const xx=x-s.x,yy=y-s.y;
   const u=clip((xx*s.dx+yy*s.dy)*s.inv);
   const dx=xx-u*s.dx,dy=yy-u*s.dy;
   const q=(dx*dx+dy*dy)*s.r;
   if(q>=1)continue;
   const w=(1-q)*(1-q),power=w*s.level,white=w*w*s.heat;
   r=max(r,power*s.ink[0]+white);
   g=max(g,power*s.ink[1]+white);
   b=max(b,power*s.ink[2]+white);
  }
  out[0]+=r;out[1]+=g;out[2]+=b;
 }
 return {span,paint};
}

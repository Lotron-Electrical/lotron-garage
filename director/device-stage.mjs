import {perform} from './gestures.mjs?v=47';
import {blossom} from './drone.mjs?v=45';
import {bedDesign} from './bed-geometry.mjs?v=45';
import {tracePoint,points} from './points.mjs?v=46';
import {liveWeave} from './weave.mjs?v=49';
const {max,min,abs,round}=Math;
const clip=x=>max(0,min(1,x)),ease=x=>clip(x)**2*(3-2*clip(x));
function push(list,item){
 list.push(item);
 if(list.length>64)list.splice(0,32);
}

// Maintain independent releases for each confirmed part. A pitch and
// attack must agree on its register. Ambiguous attacks stay on the lead.
function instruments(plan,part,layers){
 let registers=plan.registers??[];
 function play(profile,n,t){
  let index=layers.findIndex(a=>a.kind===profile.kind);
  let active=layers[index];
  if(!active||n.at>active.end+plan.per||
    n.pitch<active.low||n.pitch>active.low+active.spread){
   active={...profile,start:n.at,notes:[]};
   if(index<0)index=layers.length;
   layers[index]=active;
  }
  active.end=n.end=t;
  push(active.notes,n);
 }
 function feed(input){
  const {t,note,attack,sustain,brightness}=input;
  if(note&&attack!=null){
   const [p,v]=note;
   const short=registers.filter(r=>r.kind!=='held'&&r.pitches.includes(p)&&
    (r.kind!=='stabs'||brightness>.15));
   if(short.length!==1)return;
   const profile=short[0];
   play(profile,{at:attack,pitch:p,v,brightness,unit:profile.unit},t);
   return profile.kind;
  }
  if(!sustain)return;
  const active=layers.find(a=>a.notes.at(-1)?.at===sustain.at);
  if(active){
   const n=active.notes.at(-1);
   if(t-n.end<.08)active.end=n.end=t;
   return;
  }
  // The analysis may arrive halfway through a tone. Continue it from
  // its measured age without issuing another attack on acquisition.
  const held=registers.find(r=>r.kind==='held'&&r.pitches.includes(sustain.pitch));
  if(held&&t-sustain.at>=.3*plan.per)play(held,{...sustain},t);
 }
 function clear(){layers.length=part.actors.length=0}
 function frame(t){
  // An expired register must not count as ongoing musical support.
  part.actors.length=0;
  for(let i=0;i<layers.length;i++){
   const a=layers[i];
   if(t>=a.start&&t<a.end+a.tail)part.actors.push(i);
  }
 }
 const sounding=()=>part.actors.map(i=>layers[i].kind);
 return {feed,frame,clear,sounding,observe(plan){registers=plan.registers??[]}};
}

// A scene is an open score. Only incoming measurements write to its
// instrument lanes. No event from the analysis window can play again.
function scene(plan,start){
 const {per,layout,id,geometry,continuous,downbeat}=plan;
 const q={...plan.cue,start,from:start,end:start+16*per,to:Infinity,
  unfold:16*per,melody:true,warmup:0,pickup:0};
 const part={layout,origin:plan.home,events:[],strikes:[],sustains:[],actors:[],
  calls:[],drums:[],arrivals:[],fills:[],dialogues:[]};
 const score={per,F:1,geometry,mood:{key:plan.key},scenes:[q],feet:[],backbeat:[],accents:[],calls:[],
  hush:[],falls:[],silences:[],fans:[],performers:[],peak:start,tail:Infinity,endOfMusic:Infinity,
  composition:{id,development:{continuous},parts:[part],layers:[],textures:[]}};
 const tracks={kick:[],snare:[],hat:[],bass:[],lead:[],motif:[]};
 const curves={drive:[0],low:[0],pitch:[0],presence:[1]};
 const player=perform(score,{notes:[],bars:[downbeat-(plan.lead??0)],pad:[0]},curves,tracks);
 const feature=instruments(plan,part,score.composition.layers);
 const bells=[],high=points(bells);
 let lastDrum=-Infinity;
 const lastSlot=new Map();
 let previousWhite=false,whiteAt=-Infinity,whiteCredit=0,turn=0,held=null;
 const drone=plan.drone?.notes.length&&{...plan.drone,start,end:Infinity,entrances:[],figures:[],
   notes:plan.drone.notes.map(n=>({...n,start,end:Infinity}))};
 // Resolve the projected chord only after the live stage has combined
 // the learned melodic spacing with the currently audible partials.
 if(drone){
  drone.design=bedDesign(drone,plan.harmonicId);
  drone.order=drone.design.order;
 }
 let bed=null,bedWeight=0,bedSeen=-Infinity;
 function feed(input){
  const {t,hits,note,pitch,drive,low,tone,pad,stable,audible,power,binHz}=input;
  curves.drive[0]=drive;curves.low[0]=low;
  curves.pitch[0]=tone;curves.pad[0]=pad;
  // Keep accepting a real strike beyond the nominal phrase length when
  // a change has yet to be confirmed. Only a stable pitch holds a shape.
  q.end=max(q.end,t+.09);
  const role=feature.feed(input);
  if(stable){
   if(!held||held.pitch!==pitch||t>held.end){held={start:t,end:t,pitch};part.sustains[0]=held}
   held.end=t+.09;
  }
  for(const [lane,v] of hits){
   if(lane!==2&&v>.74)lastDrum=t;
   const slot=((round((t+(input.early??0)-downbeat)*4/per)%16)+16)%16;
   const key=lane*16+slot,repeat=t-(lastSlot.get(key)??-Infinity)<per*16;
   lastSlot.set(key,t);
   if(lane===2){push(tracks.hat,[t,0,0,v,0,slot]);continue}
   // Spend a fraction of the phrase on white. Dense alternation
   // cannot create a white strobe or flash the whole room.
   whiteCredit=min(1,whiteCredit+.31+.19*q.energy);
   const white=v>.78&&!previousWhite&&t-whiteAt>.32&&whiteCredit>=1;
   if(white){whiteAt=t;whiteCredit=0}
   previousWhite=white;
   push(lane?score.backbeat:score.feet,[t,v,Number(white),v]);
   push(part.strikes,[t,v,slot,repeat,lane]);
   if(v>.74)push(lane?tracks.snare:tracks.kick,[t,0,0,v,0,slot]);
   push(score.performers,[t,v,lane,slot,slot*Math.PI/8,Number(!repeat)]);
  }
  if(note){
   const [p,v]=note,at=input.attack??t;
   if(input.attack!=null&&p>=78&&p<=103&&at-lastDrum>.05&&(!role||role==='chime')&&
     input.brightness<.52&&v>.17){
    push(bells,tracePoint(bells,{at,pitch:p,v,span:0},id,per));
   }
   const side=part.events.length&&at-part.events.at(-1)[0]>per?++turn:turn;
   push(part.events,[at,v,p%12]);
   push(tracks.lead,[at,0,60+p%12,v,0,p%12,side%2?1:-1]);
   if(drone)push(drone.figures,{at,end:t,pitch:p,v,index:round((p-drone.root)*drone.order/12),
     accent:role==='syllable'});
  }
  const bell=bells.at(-1);
  if(bell&&input.sustain?.at===bell.at&&t-bell.at<=per)
   bell.span=min(.68,t-bell.at+.14);
  if(drone&&power){
   // A bed may survive an answering melody, but only if its own
   // constituent partials are still present in the current spectrum.
   let total=0,matched=0;
   for(const v of power)total+=v;
   for(const n of drone.notes){
    const j=round(440*2**((n.pitch-69)/12)/binHz);
    matched+=power[j-1]+power[j]+power[j+1];
   }
   if(audible&&matched>.12*total)bedSeen=t;
   bedWeight=ease((t-start)/per)*(1-ease((t-bedSeen)/per));
   const last=drone.figures.at(-1);
   if(last&&pitch===last.pitch&&t-last.end<.1)last.end=t;
  }
 }
 function frame(t){
  feature.frame(t);
  high.frame(t);
  player.frame(t);
  bed=drone&&bedWeight>0?blossom(drone,t,per,plan.harmonicId):null;
 }
 const petals=[0,0,0];
 function add(x,y,out){
  player.add(x,y,out);
  if(bed){
   petals.fill(0);bed.paint(x,y,petals);
   const mix=bed.cover*bedWeight;
   for(let j=0;j<3;j++)out[j]=out[j]*(1-(drone.high?.2:.8)*mix)+petals[j]*mix;
  }
  return high.add(x,y,out);
 }
 function clear(){
  // After a blackout no decaying strike can light a different sound.
  for(const list of Object.values(tracks))list.length=0;
  score.feet.length=score.backbeat.length=score.performers.length=0;
  part.events.length=part.strikes.length=part.sustains.length=0;
  feature.clear();held=null;bedSeen=-Infinity;bedWeight=0;lastSlot.clear();
  bells.length=0;lastDrum=-Infinity;
  if(drone)drone.figures.length=0;
 }
 return {plan,start,frame,feed,add,clear,observe:feature.observe,sounding:feature.sounding};
}

// Keep the recording's spatial choices across windows, independently
// for the rhythmic drawing and its held harmony. Register, separation,
// texture, the balance of voices and all envelopes remain local.
function style({key,hand,phase,turn,curve,aspect,hinge,corner}){
 return {key,hand,phase,turn,curve,aspect,hinge,corner};
}
// A song can introduce its melody long after the pulse, or vice versa.
// Learn the two spatial profiles independently. Later windows still
// supply live strikes, current chords, registers, strength and motion.
function learn(memory,id){
 if(!memory.tune&&id.tune?.some(v=>v!==id.tune[0])){
  memory.tune=id.tune.slice();
  memory.balance=id.balance;memory.echoPitch=id.echoPitch;
 }
 if(!memory.rhythm&&id.rhythm?.some(v=>v>0)){
  memory.rhythm=id.rhythm.slice();
  memory.echo=id.echo;
 }
}

// Remember a spatial relationship, not an old cue, performance or
// palette. A transposed reply must light the same joints on its new notes.
function reprise(plan,prior){
 const {layout}=plan,d=layout.design,m=prior.motif;
 // Window boundaries may put the first drawn node on another beat.
 // Compare the first pitches of the two *matched* phrases instead.
 const transpose=((prior.transpose+plan.anchor-prior.anchor)%12+18)%12-6;
 const statement=prior.statement+1;
 const field={...d.field,harmonics:prior.harmonics,spacing:prior.spacing,
  angle:m.axis*d.field.spread,drift:statement%2?-d.direction:d.direction};
 return {...plan,cue:{...plan.cue,figure:prior.figure,returning:true},
  layout:{...layout,axis:prior.axis,phase:prior.phase,variation:statement,
   design:{...d,motif:m,field,statement,transpose},title:'The phrase returns'}};
}

// Repeated short notes have one instrument for the passage. Updating
// the register from a newer window must not rotate or rebuild its bar.
function pluckedLine(){
 let profile=null,player=null,start,last=-Infinity,end=Infinity,per,fade;
 let weight=0,count=0;
 const rgb=[0,0,0];
 function clear(){
  player?.clear();player=null;last=-Infinity;end=Infinity;weight=count=0;
 }
 function offer(plan){
  profile=plan.plucks?{...plan.plucks,id:plan.id,per:plan.per}:null;
 }
 function feed({note,attack,hits,stable,t}){
  // A recognised replay can keep feeding the stage without drawing it.
  if(player&&t>=end+fade)clear();
  const pitched=note&&attack!=null;
  if(pitched&&profile?.register.includes(note[0])&&attack>last){
   if(!player){
    player=liveWeave(profile);per=profile.per;
    fade=min(.16,per*.35);start=attack;
   }
   end=Infinity;last=attack;count++;
   player.strike({at:attack,pitch:note[0],v:note[1]});
  }else if(player&&end===Infinity&&(pitched||hits.length||stable)&&(!profile||t-last>2.6*per)){
   // Release to a different sounding part on its own entrance. A
   // clock subdivision on its own can never bring the backdrop back.
   end=t;
  }
  return player&&end===Infinity;
 }
 function frame(t){
  if(!player)return;
  if(t>=end+fade){clear();return}
  weight=ease((t-start)/fade)*(1-ease((t-end)/fade));
  player.frame(t);
 }
 function add(x,y,out){
  if(!weight)return;
  rgb.fill(0);player.add(x,y,rgb);
  for(let j=0;j<3;j++)out[j]+=(rgb[j]-out[j])*weight;
 }
 const sounding=t=>player&&t-last<=2.6*per?['plucks']:[];
 return {clear,offer,feed,frame,add,sounding,get weight(){return weight},get count(){return count}};
}

export function liveStage(){
 const themes=new Map(),rgb=[0,0,0],prior=[0,0,0];
 const opening=[];
 const plucks=pluckedLine();
 let identity=null;
 let current=null,retiring=null,pending=null,weight=0,lastSound=-Infinity,gain=0,size=1,sum=0,drawn=0;
 let first=-Infinity,lastFrame=0,changes=0,audibleNow=false,painted=false;
 function enter(plan,t,at){
  if(identity)plan={...plan,id:{...plan.id,...identity.rhythm},
   harmonicId:{...plan.harmonicId,...identity.harmony}};
  const key=plan.layout.design.motif.nodes.length&&plan.motif;
  const prior=key&&themes.get(key);
  // A shared fragment of overlapping analysis windows isn't a new
  // performance. Count only independent, completed statements.
  if(prior&&plan.heardFrom<=prior.through+plan.per/8){pending=null;return}
  if(prior)plan=reprise(plan,prior);
  else if(current&&current.plan.cue.relation===plan.cue.relation&&plan.motif&&
           plan.motif!==current.plan.motif&&!plan.drone){
   // The same sustained surface would hide a changed melody. Let the
   // new intervals take the stage in their independent arrangement.
   plan={...plan,id:{...plan.id,joined:0},continuous:false};
  }
  if(key){
   const {axis,phase,design}=plan.layout;
   const {motif,statement,field:{harmonics,spacing}}=design;
   themes.delete(key);
   themes.set(key,{figure:plan.cue.figure,motif,statement,axis,phase,harmonics,spacing,
    anchor:plan.anchor,transpose:design.transpose,through:plan.heardThrough});
   if(themes.size>64)themes.delete(themes.keys().next().value);
  }
  // The first worker response takes time. Preserve the remaining tails
  // of recent attacks with their original timestamps. No PCM or reused
  // FFT buffer is kept here, and no attack is rescheduled on entry.
  const recent=opening.filter(n=>t-n.t<min(.68,plan.per*1.5));
  const start=min(at,recent[0]?.attack??recent[0]?.t??t);
  retiring=current;current=scene(plan,start);pending=null;changes++;painted=false;
  for(const n of recent)current.feed(n);
  opening.length=0;
  if(!retiring)first=t;
 }
 function offer(plan){
  // The first short worker pass draws an opening. Wait for a bar of
  // evidence before establishing a stable identity for the whole take.
  if(plan.duration>=4*plan.per&&(plan.notes>=4||plan.beats>=4||plan.drone)){
   identity??={rhythm:style(plan.id),harmony:style(plan.harmonicId)};
   learn(identity.rhythm,plan.id);
   learn(identity.harmony,plan.harmonicId);
  }
  // A new register can support the next note immediately. Choreography
  // still changes only on the musical entrance checked below.
  current?.observe(plan);
  plucks.offer(plan);
  pending=plan;
 }
 function feed(input){
  const {t,audible,hits,note}=input;
  audibleNow=audible;
  if(!audible)return;
  if(t-lastSound>.19){
   opening.length=0;current?.clear();retiring=null;plucks.clear();painted=false;
  }
  lastSound=t;
  const weaving=plucks.feed(input);
  if(pending&&(!current||!weaving)){
   const {per,downbeat,metered,phrase}=pending;
   const strike=hits.some(([i,v])=>i!==2&&v>.65);
   const at=strike?t:(input.attack??t);
   const age=current?(at-current.start)/per:Infinity;
   const bar=(at+(input.early??0)-downbeat)/(4*per);       // `early`: a called strike is fed ahead of its sound
   const onBar=abs(bar-round(bar))*4<.21;
   const onset=note&&input.attack!=null||strike;
   const newBed=input.stable&&!current?.plan.drone&&pending.drone?.notes.some(n=>n.pitch===input.pitch);
   const shift=current&&phrase>current.start+4*per;
   // A new statement needs musical space and a real entrance, or `turn`:
   // the beat tracker's word that a section or phrase has just begun.
   if(!current||newBed&&age>=8||input.turn&&age>=7.5||(onset&&age>=(shift?8:15.5)&&(!metered||onBar||shift&&age>16||age>24)))
    enter(pending,t,at);
  }
  if(!current&&(note||hits.length)){
   const {power,...event}=input;
   push(opening,event);
  }
  current?.feed(input);retiring?.feed(input);
 }
 // `shaped` is the size of the light for the section that is playing: 1 is the drawing as made.
 function frame(t,shaped=1){
  if(!current)return;
  size=shaped;
  const rest=t-lastSound;
  gain=ease((t-first)/.28)*(1-ease((rest-.045)/.145));
  // On a measured rest only intensity fades. Freeze both sides of a
  // handover rather than continuing to turn a discarded arrangement.
  if(!gain||!audibleNow||rest>.045){
   if(!painted)gain=0;
   return;
  }
  weight=ease((t-current.start)/min(.55,current.plan.per));
  if(weight===1)retiring=null;
  plucks.frame(t);
  if(plucks.weight<1){current.frame(t);retiring?.frame(t)}
  lastFrame=t;painted=true;
 }
 function add(x,y,out){
  if(!gain){out[0]=out[1]=out[2]=0;return out}
  if(plucks.weight<1){
   current.add(x,y,out);
   if(retiring){
    retiring.add(x,y,prior);
    for(let j=0;j<3;j++)out[j]=weight*out[j]+(1-weight)*prior[j];
   }
  }else out[0]=out[1]=out[2]=0;
  plucks.add(x,y,out);
  for(let j=0;j<3;j++)out[j]*=gain*size;
  return out;
 }
 function pix(u,v,x,z,out){
  add(u,v,rgb);
  sum+=max(rgb[0],rgb[1],rgb[2]);drawn++;
  out.setRGB(min(2,rgb[0]),min(2,rgb[1]),min(2,rgb[2]));
 }
 function info(){
  const p=current?.plan;
  return {changes,frame:lastFrame,lastSound,layout:plucks.weight?'Plucked phrase':p?.layout.title,
   plucks:plucks.count,figure:p?.cue.figure,key:p?.id.key,
   themes:themes.size,statement:p?.layout.design.statement,transpose:p?.layout.design.transpose,
   instruments:gain?(plucks.weight===1?plucks.sounding(lastFrame):current.sounding()):[],identity:identity?.rhythm.key,
   bpm:p?.metered?round(60/p.per):null,window:p?.duration};
 }
 // mean light of the last frame, 0 while nothing has been drawn
 function mean(){const m=drawn?sum/drawn:0;sum=drawn=0;return m}
 // The same from a quarter of the points, before the frame is drawn, and a way to turn that frame down.
 function peek(){let m=0;for(let y=0;y<9;y++)for(let x=0;x<11;x++){add((x+.5)/5.5-1,(y+.5)/4.5-1,rgb);m+=min(2,max(rgb[0],rgb[1],rgb[2]))}return m/99}
 return {offer,feed,frame,add,pix,mean,peek,dim(k){size*=k},info};
}

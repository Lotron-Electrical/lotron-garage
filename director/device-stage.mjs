import {perform} from './gestures.mjs?v=43';
import {blossom} from './drone.mjs';
const {max,min,abs,round}=Math;
const clip=x=>max(0,min(1,x)),ease=x=>clip(x)**2*(3-2*clip(x));
function push(list,item){
 list.push(item);
 if(list.length>64)list.splice(0,32);
}

// A scene is an open score. Only incoming measurements write to its
// instrument lanes. No event from the analysis window can play again.
function scene(plan,start){
 const {per,layout,id,geometry,continuous,downbeat}=plan;
 const q={...plan.cue,start,from:start,end:start+16*per,to:Infinity,
  unfold:16*per,melody:true,warmup:0,pickup:0};
 const part={layout,origin:plan.home,events:[],strikes:[],sustains:[],actors:[],
  calls:[],drums:[],arrivals:[],fills:[],dialogues:[]};
 const score={per,F:1,geometry,scenes:[q],feet:[],backbeat:[],accents:[],calls:[],
  hush:[],falls:[],silences:[],fans:[],performers:[],peak:start,tail:Infinity,endOfMusic:Infinity,
  composition:{id,development:{continuous},parts:[part],layers:[],textures:[]}};
 const tracks={kick:[],snare:[],hat:[],bass:[],lead:[],motif:[]};
 const curves={drive:[0],low:[0],pitch:[0],presence:[1]};
 const player=perform(score,{notes:[],bars:[downbeat],pad:[0]},curves,tracks);
 const lastSlot=new Map();
 let previousWhite=false,whiteAt=-Infinity,whiteCredit=0,turn=0,held=null;
 const drone=plan.drone&&{...plan.drone,start,end:Infinity,entrances:[],figures:[],
   notes:plan.drone.notes.map(n=>({...n,start,end:Infinity}))};
 let bed=null,bedWeight=0,bedSeen=-Infinity;
 function feed({t,hits,note,pitch,drive,low,tone,audible,power,binHz}){
  curves.drive[0]=drive;curves.low[0]=low;
  curves.pitch[0]=tone;curves.pad[0]=tone;
  if(audible){
   // Let the existing contour sustain while the input is present.
   // The bounds are extended by actual captured samples, never by a loop.
   if(!held||t-held.end>.09){held={start:t,end:t};part.sustains[0]=held}
   held.end=t+.09;
  }
  for(const [lane,v] of hits){
   const slot=((round((t-downbeat)*4/per)%16)+16)%16;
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
   push(part.strikes,[t,v,slot,repeat]);
   if(v>.74)push(lane?tracks.snare:tracks.kick,[t,0,0,v,0,slot]);
   push(score.performers,[t,v,lane,slot,slot*Math.PI/8,Number(!repeat)]);
  }
  if(note){
   const [p,v]=note;
   const side=part.events.length&&t-part.events.at(-1)[0]>per?++turn:turn;
   push(part.events,[t,v,p%12]);
   push(tracks.lead,[t,0,60+p%12,v,0,p%12,side%2?1:-1]);
   if(drone)push(drone.figures,{at:t,end:t,pitch:p,v,index:round((p-drone.root)*drone.order/12),
     accent:plan.voice==='syllable'});
  }
  if(drone){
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
  return out;
 }
 return {plan,start,frame,feed,add};
}

export function liveStage(){
 const themes=new Map(),rgb=[0,0,0],prior=[0,0,0];
 let current=null,retiring=null,pending=null,weight=0,lastSound=-Infinity,gain=0;
 let first=-Infinity,lastFrame=0,changes=0;
 function enter(plan,t){
  // A measured returning tune recalls its first spatial arrangement.
  const prior=plan.motif&&themes.get(plan.motif);
  if(prior){
   plan={...plan,id:{...prior.id,joined:plan.id.joined},layout:{...prior.layout,size:plan.layout.size,
     variation:prior.layout.variation+1,title:'The phrase returns'}};
  }else if(current?.plan.cue.figure===plan.cue.figure&&plan.motif&&
           plan.motif!==current.plan.motif&&!plan.drone){
   // The same sustained surface would hide a changed melody. Let the
   // new intervals take the stage in their independent arrangement.
   plan={...plan,id:{...plan.id,joined:0},continuous:false};
  }
  if(plan.motif){
   themes.set(plan.motif,{id:plan.id,layout:plan.layout});
   if(themes.size>64)themes.delete(themes.keys().next().value);
  }
  retiring=current;current=scene(plan,t);pending=null;changes++;
  if(!retiring)first=t;
 }
 function offer(plan){pending=plan}
 function feed(input){
  const {t,audible,hits,note}=input;
  if(audible)lastSound=t;
  if(pending&&audible){
   const {per,downbeat,metered,phrase}=pending;
   const age=current?(t-current.start)/per:Infinity;
   const bar=(t-downbeat)/(4*per);
   const onBar=abs(bar-round(bar))*4<.21;
   const onset=note||hits.some(([i,v])=>i!==2&&v>.65);
   const newBed=!current?.plan.drone&&pending.drone?.notes.some(n=>n.pitch===input.pitch);
   const shift=current&&phrase>current.start+4*per;
   // Never turn an estimated beat into a light cue. A new statement
   // needs both musical space and a real entrance on the capture clock.
   if(!current||newBed&&age>=8||(onset&&age>=(shift?8:15.5)&&(!metered||onBar||shift&&age>16||age>24)))
    enter(pending,t);
  }
  current?.feed(input);retiring?.feed(input);
 }
 function frame(t){
  if(!current)return;
  const rest=t-lastSound;
  gain=ease((t-first)/.28)*(1-ease((rest-.045)/.145));
  if(!gain)return;
  weight=ease((t-current.start)/min(.55,current.plan.per));
  if(weight===1)retiring=null;
  current.frame(t);retiring?.frame(t);
  lastFrame=t;
 }
 function add(x,y,out){
  if(!gain){out[0]=out[1]=out[2]=0;return out}
  current.add(x,y,out);
  if(retiring)retiring.add(x,y,prior);
  for(let j=0;j<3;j++)out[j]=gain*(retiring?weight*out[j]+(1-weight)*prior[j]:out[j]);
  return out;
 }
 function pix(u,v,x,z,out){
  add(u,v,rgb);
  out.setRGB(min(2,rgb[0]),min(2,rgb[1]),min(2,rgb[2]));
 }
 function info(){
  const p=current?.plan;
  return {changes,frame:lastFrame,lastSound,layout:p?.layout.title,figure:p?.cue.figure,key:p?.id.key,
   bpm:p?.metered?round(60/p.per):null,window:p?.duration};
 }
 return {offer,feed,frame,add,pix,info};
}

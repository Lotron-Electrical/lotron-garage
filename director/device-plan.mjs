import {analyseRecording} from './recording.mjs?v=46';
import {prepare} from './automatic.mjs?v=49';
import {phrases} from './phrasing.mjs?v=47';

// Only a register and the way it was played survive a window. In
// particular, no event time or note sequence can fire again on stage.
function registers(layers,end,per){
 const used=new Set(),out=[];
 for(const l of layers.slice().sort((a,b)=>b.end-a.end)){
  if(l.end<end-2*per||used.has(l.kind)||
    !['held','syllable','chime','stabs'].includes(l.kind))continue;
  const notes=l.notes.filter(n=>n.end>end-4*per&&Number.isFinite(n.pitch));
  if(!notes.length||l.kind!=='held'&&notes.length<2)continue;
  const pitches=Array.from(new Set(notes.map(n=>Math.round(n.pitch)))).sort((a,b)=>a-b);
  used.add(l.kind);
  out.push({kind:l.kind,pitches,low:l.low,spread:l.spread,priority:l.priority,
   tail:l.tail,return:l.return,unit:l.kind==='stabs'?notes.at(-1).unit:undefined});
 }
 return out;
}

// Anchor the comparison at a measured bar or phrase entrance. A worker
// can finish at any point in a tune. Its last six notes may straddle two
// different phrases, and an overlapping window is not another performance.
// Keep interval and rhythm relationships only, never a playable sequence.
export function phraseIdentity(notes,bars,per,start,end,origin){
 const tolerance=per/8;
 const last=bars.findLastIndex(t=>t<=end+tolerance);
 const from=last>0&&bars[last-1]>=start-tolerance?bars[last-1]:start;
 const to=last>0&&from===bars[last-1]?bars[last]:end+tolerance;
 const line=notes.filter(n=>n[0]>=from-tolerance&&n[0]<to-tolerance).slice(0,7);
 if(line.length<4||line.at(-1)[0]<end-8*per||new Set(line.map(n=>n[2])).size<2)return {motif:null};
 const shape=line.slice(1).map(([at,,p],i)=>{
  const step=((p-line[i][2])%12+12)%12;
  return step+'/'+Math.round(4*(at-line[i][0])/per);
 });
 // These are pitch classes, not absolute register. Keep a repeat on
 // its original joint and wrap B -> C without inventing an octave.
 const anchor=line[0][2],contour=line.map(([, ,p])=>((p-anchor)%12+18)%12-6);
 return {motif:shape.join(','),anchor,contour,
  heardFrom:origin+line[0][0],heardThrough:origin+line.at(-1)[0]};
}

// A short recording can have a single chord root despite many distinct
// attacks. A root is not a melody. Use a measured motif where available,
// or the sounding phrase itself. An unpitched opening keeps rhythm only.
function profile(id,steps,contour){
 const tune=steps?.some(v=>v!==steps[0])?steps.slice(0,8):(contour??[]);
 const direction=tune.slice(1).reduce((sum,v,i)=>sum+Math.sign(v-tune[i]),0);
 return {...id,tune,balance:direction/Math.max(1,tune.length-1)};
}

// A completed, recurring bar supplies positions only. The unfinished
// bar cannot move those positions or supply the next strike.
function pluckedBar(song,story,origin){
 const analysis=phrases(song,story),run=analysis?.riff.at(-1);
 if(!run)return null;
 const bars=analysis.rows.slice(...run).filter(r=>r.locked&&r.to-r.from>=3.875*song.per);
 const bar=bars.at(-1);
 if(!bar||song.dur-bar.to>=4*song.per)return null;
 const cells=new Map();
 for(const n of bar.strokes){
  if(n.slot!=null&&n.v>(cells.get(n.slot)?.v??0))cells.set(n.slot,n);
 }
 const slots=[...cells.keys()].sort((a,b)=>a-b);
 const pitches=slots.map(i=>cells.get(i).pitch);
 if(new Set(pitches).size<2)return null;
 const register=new Set(bars.slice(-4).flatMap(b=>b.strokes.map(n=>n.pitch)));
 return {slots,pitches,register:[...register],downbeat:origin+bar.from};
}

// Work in capture time. A moving window ends at the last sample we
// received. It says nothing about a fade, a coda or the next drum hit.
export async function arrangeWindow(samples,rate,end){
 const duration=samples.length/rate,origin=end-duration;
 const song=await analyseRecording({numberOfChannels:1,length:samples.length,
  sampleRate:rate,duration,getChannelData:()=>samples});
 song.openEnded=true;
 for(const section of song.sections)if(section.role==='outro')section.role='breakdown';
 const {story}=prepare(song);
 const {composition:c,per,geometry}=story;
 const q=story.scenes.at(-1),part=c.parts.at(-1);
 // Preserve spatial decisions and rhythm, discard the recorded performance.
 // A horn fan needs a completed solo. Only the geometry of that line is
 // available in real time, so keep the independent instrument layout.
 const joined=q.relation!=='solo';
 const {contour,...theme}=phraseIdentity(song.notes,song.bars,per,q.start,duration,origin);
 const id=profile(c.id,song.motif?.steps,contour);
 const harmonicId=profile(c.harmonicId,song.motif?.steps,contour);
 const bed=c.harmony?.drones.findLast(b=>b.end>duration-per&&b.notes.some(v=>v.end>duration-per));
 // Without a measured held harmony, quick notes own a pitch graph.
 // A circular carrier would keep turning between independent plucks.
 if(!joined||q.relation==='run'&&!bed)id.joined=0;
 const continuous=joined&&c.development.continuous;
 const {figure,relation,A,B,dir,width,role,variation,energy,root,tilt,petals,closed,
  axis,pitchShift,motion,coil,secondary,strain,n,counterline,returning}=q;
 const cue={figure,relation,A,B,dir,width,role,variation,energy,root,tilt,petals,closed,
  axis,pitchShift,motion,coil,secondary,strain,n,counterline,returning,
  payoff:q.payoff&&story.peak>=0&&duration-story.peak<16*per};
 const layers=c.layers.filter(l=>l.end>duration-4*per);
 const drone=bed&&{root:bed.root,high:bed.high,voicing:bed.voicing,bias:bed.bias,
  notes:bed.notes.filter(v=>v.end>duration-per).map(({pitch,support,level})=>({pitch,support,level}))};
 // Preserve spatial design, discard offline sustain intervals and
 // chord envelopes. They belong to a different transport timeline.
 const {support,...design}=part.layout.design;
 const layout={...part.layout,design:{...design,transport:{...design.transport,tension:[]}}};
 return {end,duration,per,geometry,id,continuous,layout,home:part.origin,cue,
  plucks:pluckedBar(song,story,origin),
  edges:song.toneEdges,
  key:song.mood.key,registers:registers(layers,duration,per),
  harmonicId,drone,...theme,phrase:origin+q.start,
  downbeat:origin+(song.bars.at(-1)??0),metered:song.bars.length>=2,
  voice:layers.at(-1)?.kind,notes:song.notes.length,beats:story.feet.length+story.backbeat.length};
}

if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope){
 self.onmessage=async({data:{epoch,samples,rate,end}})=>{
  try{self.postMessage({epoch,plan:await arrangeWindow(samples,rate,end)})}
  catch(error){self.postMessage({epoch,error:String(error)})}
 };
}

import {analyseRecording} from './recording.mjs?v=44';
import {prepare} from './automatic.mjs?v=44';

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
 const joined=q.figure!=='horn';
 const id=joined?c.id:{...c.id,joined:0};
 const continuous=joined&&c.development.continuous;
 const {figure,A,B,dir,width,role,variation,energy,root,tilt,petals,closed,
  axis,pitchShift,motion,coil,secondary,strain,n,counterline,returning}=q;
 const cue={figure,A,B,dir,width,role,variation,energy,root,tilt,petals,closed,
  axis,pitchShift,motion,coil,secondary,strain,n,counterline,returning,
  payoff:q.payoff&&story.peak>=0&&duration-story.peak<16*per};
 const layers=c.layers.filter(l=>l.end>duration-4*per);
 const bed=c.harmony?.drones.findLast(b=>b.end>duration-per&&b.notes.some(v=>v.end>duration-per));
 const drone=bed&&{order:bed.order,root:bed.root,high:bed.high,voicing:bed.voicing,bias:bed.bias,
  notes:bed.notes.filter(v=>v.end>duration-per).map(({pitch,support,level})=>({pitch,support,level}))};
 // Use the actual contour and rhythm as a short-term motif address.
 // Transposing a reply doesn't change its intervals.
 const notes=song.notes.filter(n=>n[0]>=duration-8*per).slice(-6);
 const motif=notes.length>=4?notes.slice(1).map(([at,,p],i)=>
  ((p-notes[i][2]+12)%12)+'/'+Math.round(4*(at-notes[i][0])/per)).join(','):null;
 return {end,duration,per,geometry,id,continuous,layout:part.layout,home:part.origin,cue,
  edges:song.toneEdges,
  key:song.mood.key,registers:registers(layers,duration,per),
  harmonicId:c.harmonicId,drone,motif,phrase:origin+q.start,
  downbeat:origin+(song.bars.at(-1)??0),metered:song.bars.length>=2,
  voice:layers.at(-1)?.kind,notes:song.notes.length,beats:story.feet.length+story.backbeat.length};
}

if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope){
 self.onmessage=async({data:{epoch,samples,rate,end}})=>{
  try{self.postMessage({epoch,plan:await arrangeWindow(samples,rate,end)})}
  catch(error){self.postMessage({epoch,error:String(error)})}
 };
}

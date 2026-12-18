import {counterpoint} from './interlock.mjs?v=45';
import {featuredParts} from './foreground.mjs?v=45';
import {pulseTextures} from './texture.mjs';
import {rhythmMap,address} from './rhythm.mjs';
// A score is made once, before the first frame. All locations are relative to
// the panel, all note times are in seconds measured from the audio transport.
import {articulations, sharedHarmonics} from './articulation.mjs';
import {voices} from './voices.mjs?v=45';
const {min,max,abs,round,PI,sin}=Math;
const clip=x=>min(1,max(0,x)),ease=x=>clip(x)**2*(3-2*clip(x));
const mean=a=>a.reduce((s,x)=>s+x,0)/max(1,a.length);
const step=(a,b)=>((a-b)%12+18)%12-6;

function seed(values) {
 let h=2166136261;
 for(const x of values) h=Math.imul(h^round(x*64),16777619);
 return h>>>0;
}
function unit(h,n){
 h=(h+Math.imul(n+1,0x9e3779b9))|0;
 h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);
 return ((h^(h>>>16))>>>0)/4294967296;
}
function identity(s) {
 const {geometry:g,direction:d,units}=s;
 const sustained=mean(d.sustains.map(m=>m.end-m.start))*d.sustains.length/s.dur;
 const tune=s.steps.length?s.steps.slice(0,8):units.map(x=>x.root).filter((r,i)=>!i||r!==units[i-1].root).slice(0,8);
 const rhythm=g.signature;
 // Keep the existing rhythmic stage independent of the harmony renderer.
 const key=seed([...tune,...rhythm,g.lilt,g.depth,g.centre,...units.flatMap(x=>[x.root,x.stats[4],x.stats[7]])]);
 const rnd=n=>unit(key,n), strength=rhythm.map((a,i)=>a-rhythm[(i+8)%16]);
 const echo=1-mean(strength.map(abs));
 const echoPitch=mean(units.map(u=>Number(u.hook>=0)));
 const overlap=mean(units.map(u=>min(u.stats[3],u.stats[6])));
 const balance=mean(tune.slice(1).map((x,i)=>Math.sign(x-tune[i])));
 // The longer the harmony stays joined, the more the notes share a surface.
 // Occupancy is measured in seconds of stable pitch, not number of events.
 const joined=ease(3*sustained-1);
 const timingScatter=d.groups.length?mean(d.groups.map(group=>{
  const gaps=group.notes.slice(1).map((n,j)=>n.at-group.notes[j].at);
  const avg=mean(gaps);
  return mean(gaps.map(h=>abs(h-avg)))/max(.025,avg);
 })):1-echo;
 const separation=clip(1-overlap*1.8);
 const branch=clip(.58*echoPitch+.42*echo);
 const turn=(rnd(2)-.5)*PI*.68+.48*balance;
 const cut=clip(.38*rnd(7)+.42*g.articulation+.2*(1-g.centre));
 const bias=mean(strength.slice(0,8));
 const ratio=g.signature.indexOf(max(...rhythm));
 const curve=sin(turn*2.5)+.62*bias;
 return {key,tune,joined,timingScatter,echo,echoPitch,overlap,branch,balance,turn,cut,curve,separation,
   depth:g.depth,span:g.span,lean:g.lean,hand:g.hand,attack:g.articulation,
   axes:2+round(3*branch+abs(bias)),pitchAxis:PI*(ratio/16-.5)+.46*balance,
   aspect:.38+.45*rnd(4),spacing:.18+.52*separation,hinge:.24+.52*rnd(3),
   rim:clip(.6*g.centre+.46*(1-rnd(1))),bias,lilt:g.lilt,corner:rnd(5),
   rhythm,phase:rnd(6)*2*PI};
}
// Stop a high attack from being counted once per harmonic. Keep multiple
// independent roles at the same time, including over a call or a drum fill.
function ideas(list,per) {
 const byRole=new Map(),out=[];
 for(const n of list.slice().sort((a,b)=>a.at-b.at)){
  const last=byRole.get(n.role);
  const close=last && n.at-last.end<(n.role==='held'?per:per*.94);
  const connected=last&&n.group!=null&&last.group===n.group;
  let line=last;
  if(!last||n.contour||(!connected&&(!close||(n.group!=null&&n.group!==last.group)))){
   line={kind:n.role,group:n.group,start:n.at,end:n.end,notes:[],priority:0};
   byRole.set(n.role,line);out.push(line);
  }
  line.notes.push(n);line.end=max(line.end,n.end);
  line.priority=max(line.priority,n.confidence*(.56+.44*n.v));
 }
 const memory=new Map();
 for(const a of out){
  const seq=a.notes,ps=seq.map(n=>n.pitch),grad=seq.slice(1).map((n,j)=>n.pitch-ps[j]);
  a.low=min(...ps);a.high=max(...ps);
  const tag=a.kind+' '+grad.slice(0,4).map(Math.sign).join(',');
  const old=memory.get(tag);a.return=old?old.return+1:0;memory.set(tag,a);
  a.spread=max(1,a.high-a.low);
  a.direction=Math.sign(ps.at(-1)-ps[0])||1;
  a.title=({stabs:'Articulated melody',held:'Sustained melody',syllable:'Rhythmic entrance',chime:'Pitched strikes',sweep:'Pitch sweep',descent:'Pitch descent'})[a.kind]||'New voice';
  a.reason=a.kind==='held'?'The shape holds between attacks.':
   seq[0].contour?'The lead follows the recorded pitch.':
   seq.length+' attacks retain their own spacing.';
  a.tail=a.kind==='stabs'?seq[0].unit:per*(a.kind==='held'?1.12:.76);
 }
 return out;
}
function design(s,q,u,id,index,prior) {
 const inside=x=>x[0]>=q.start&&x[0]<q.end;
 const hits=s.notes.filter(inside),chord=u.flatMap(v=>[v.root]);
 const hook=u.find(v=>v.hook>=0)?.hook;
 const old=hook!=null?prior.get(hook):null;
 const startNotes=hits.slice(0,12);
 // Repeated notes retain their address. Intervals place the next hinge.
 const pitches=startNotes.length>=2?startNotes.map(x=>x[2]):chord;
 let y=0;
 const line=pitches.map((p,i)=>i?(y+=step(p,pitches[i-1])):0);
 const mid=mean(line),extent=max(2,...line.map(p=>abs(p-mid)));
 const poise=line.map(y=>(y-mid)/extent);
 const accents=Array.from({length:16},(_,j)=>mean(u.map(v=>v.cell[j])));
 const avg=mean(accents);
 const attacks=accents.map((x,k)=>x>=accents[(k+1)%16]&&x>accents[(k+15)%16]&&x>avg?k:-1).filter(k=>k>=0);
 const times=startNotes.map(n=>n[0]);
 const delays=times.slice(1).map((t,i)=>t-times[i]);
 const spread=mean(delays.map(d=>abs(d-mean(delays))))/s.per;
 const pitchCount=new Set(pitches).size;
 const registry=seed([id.key/64,...pitches,...attacks,...chord,q.tilt]);
 const n=min(8,max(2,round((pitchCount+attacks.length)*.53+q.energy)));
 const progression=(q.end-q.start)/(4*s.per);
 const pulse=mean(u.map(v=>v.stats[5]));
 const repeat=mean(u.map(v=>Number(v.hook>=0)));
 const variation=old?(old.variation+1):0;
 const alternating=s.direction.alternating.some(v=>q.start<v.end&&q.end>v.start);
 const echo=clip(.48*id.echo+.38*repeat+.14*(1-spread));
 const swerve=clip(.43*id.separation+.53*spread+.3*abs(id.lilt));
 const axial=clip(.34*id.branch+.32*echo+.18*repeat+.38*q.energy+.28*(q.payoff?1:0)-.22*id.separation);
 const turns=q.payoff?max(2,id.axes):1+(axial>.65?1:0)+(axial>.84?1:0);
 const reflection=alternating||echo>.53||id.echoPitch>.46;
 const pivot=unit(registry,7);
 const axis=id.turn+.51*(poise.at(-1)||0)+.78*(pivot-.5)+.24*step(q.root,s.mood.key)/6;
 const curl=min(1.8,max(-1.8,id.curve*(.25+.68*q.energy)+id.hand*(.65*echo+.72*(q.payoff?1:0))+.38*id.lilt));
 const distance=(q.pressure?-.19:0)+.2*(q.swell?1:0)+.16*(q.burst?1:0);
 const reach=min(.98,.49+.27*q.energy+.14*id.span+.13*clip(progression/4)+distance);
 const local={n,turns,reflection,poise,axis,curl,echo,swerve,axial,
   spacing:clip(id.spacing+.32*(pulse-.5)),cut:clip(id.cut+.34*(q.tilt||0)),
   size:reach,shift:(.29+.48*pulse)*id.hand,swing:clip(.55*spread+.35*id.separation),
   length:progression,phase:id.phase+PI*.5*pivot,attacks};
 // A recognised phrase recalls its own arrangement, with different weight,
 // register and reach. No other recording can supply these coordinates.
 const layout=old?{...old,turns:q.payoff?turns:old.turns,size:reach,axis:old.axis+step(q.root,old.root)*.042,shift:local.shift}:local;
 Object.assign(layout,{variation,root:q.root,hook});
 if(hook!=null)prior.set(hook,layout);
 layout.title=q.payoff?'Full ensemble':old?'The phrase returns':alternating?'Two answering parts':
   q.pressure?'Drawing inward':q.swell?'Bass entrance':q.reprise?'A quieter reply':
   pulse>q.lead?'Rhythm leads':'Melody leads';
 return layout;
}
export function composeLight(s,song){
 const d=s.direction,id=identity(s),memory=new Map();
 const rhythm=rhythmMap(song);
 // Every feature keeps its measured attack time. The grid determines
 // which part of the contour lights up again when a pattern returns.
 for(const b of d.drums)for(const lane of b.lanes)for(const note of lane.notes){
  const anchor=address(rhythm,note.at);
  note.recurring=anchor.repeat;
  note.pulse=anchor.slot;
 }
 const voicesAt=voices(song,s);
 const attacks=song.voiceFeatures?articulations(song,s.per):[];
 const partsHeard=voicesAt.filter(n=>!sharedHarmonics(n.contour,attacks,song.voiceFeatures?.rate));
 const layers=ideas([...partsHeard,...attacks],s.per);
 const beats=[],pairs=counterpoint(song,beats);
 const leads=featuredParts(song,pairs);
 const textures=pulseTextures(s,song,layers);
 // Noise has overtones, but an unstable pitch estimate inside an
 // unpitched pulse train does not establish a second instrument.
 for(const a of textures)for(let j=layers.length-1;j>=0;j--){
  const row=layers[j];
  if(row.start>=a.end||row.end<=a.start)continue;
  const notes=row.notes.filter(n=>n.at<a.start||n.at>=a.end);
  if(!notes.length){layers.splice(j,1);continue}
  row.notes=notes;row.start=notes[0].at;row.end=notes.at(-1).end;
  row.low=min(...notes.map(n=>n.pitch));row.high=max(...notes.map(n=>n.pitch));
  row.spread=max(1,row.high-row.low);
 }
 for(const a of textures)layers.push(a);
 layers.sort((a,b)=>a.start-b.start);
 for(const a of textures){a.tail=0;a.priority=1}
 const phrase=s.scenes.map((q,i)=>{
  const u=s.units.filter(v=>v.start>=q.start-1e-4&&v.start<q.end);
  if(!u.length)u.push(s.units.findLast(v=>v.start<=q.start)||s.units[0]);
  return design(s,q,u,id,i,memory);
 });
 // Index the full polyphony independently of the annotations in the player.

 const arrivals=d.cues.filter(x=>x.kind==='resolve');
 const highlighted=layers.filter(l=>l.kind==='texture'||l.notes[0].contour||l.notes.length>1||l.end-l.start>s.per);
 const musical=[...d.blocks,...d.drums,...d.alternating,...d.fills,...arrivals,
   ...d.cues.filter(x=>['solo','exchange','fall','swell'].includes(x.kind))];
 d.cues=[...pairs,...leads,...highlighted,...musical.filter(c=>!textures.some(a=>a.start<=c.start&&c.start<a.end))].sort((a,b)=>a.start-b.start||b.end-a.end);
 const parts=s.scenes.map((q,i)=>{
  const spans=z=>z.start<q.end+s.per&&z.end+2*s.per>q.start;
  const events=s.notes.filter(n=>n[0]>=q.start-2*s.per&&n[0]<q.end+s.per);
  const strikes=[...s.feet.map(e=>[e[0],e[1],0]),...s.backbeat.map(e=>[e[0],e[1],1])].filter(e=>e[0]>=q.start-s.per&&e[0]<q.end+s.per)
    .map(([at,v,lane])=>{
     const pos=address(rhythm,at);
     return [at,v,pos.slot,pos.repeat,lane];
    });
  return {layout:phrase[i],events,strikes,actors:layers.map((l,j)=>spans(l)?j:-1).filter(j=>j>=0),
    drums:d.drums.filter(spans),dialogues:d.alternating.filter(spans),
    calls:d.blocks.filter(spans),arrivals:arrivals.filter(spans),fills:d.fills.filter(spans),
    sustains:d.sustains.filter(spans)};
 });
 // A held note is evidence about the melody already in progress.
 // Count whole stretches once even when two harmonics were separated.
 // When that line carries more of the arrangement than drums and
 // short replies, keep a single connected shape through each phrase.
 function coverage(rows){
  let end=0,total=0;
  for(const a of [...rows].sort((a,b)=>a.start-b.start)){
   total+=max(0,a.end-max(a.start,end));end=max(end,a.end);
  }
  return total;
 }
 const sung=coverage(layers.filter(a=>a.kind==='held'));
 const rhythmTime=coverage([...d.drums,...d.blocks]);
 const continuous=sung>rhythmTime&&sung*2>s.endOfMusic&&id.joined<1;
 const development={sung,rhythmTime,continuous};
 if(continuous){
  // One address for a returning relation. A change of instrumentation
  // can shift its register or its colour without changing its axis.
  const home=new Map();
  for(const [i,q] of s.scenes.entries()){
   const part=parts[i],line=part.layout;
   const family=line.hook!=null?'hook'+line.hook:q.from;
   if(!home.has(family))home.set(family,{axis:line.axis,swing:line.curl,phase:line.phase,first:q.start});
   part.origin=home.get(family);
   if(q.relation==='bass'&&q.counterline&&q.role==='drop'&&q.start>q.from){
    q.exchange=true;q.warmup=q.start-q.from;
   }
  }
  // Test the coda for a return of the exposed, unpitched opening.
  // Require an actual run of treble attacks with the low part gone.
  const first=textures.find(x=>x.start===s.scenes[0].start);
  const tail=s.scenes.find(q=>q.relation==='decay');
  if(first&&tail){
   const impulses=(song.impulses||[]).filter(([t,v])=>t>=tail.start&&t<s.endOfMusic&&v>.45);
   const edge=impulses.findIndex(([t])=>{
    const i=round(t*song.F);
    const N=round(song.F*s.per);
    if(max(0,...song.bass.slice(i,i+N))>.12)return false;
    const high=song.spectrum.FL.at(-1);
    return max(0,...high.slice(i,i+N))>max(0,...song.spectrum.FL[0].slice(i,i+N));
   });
   if(edge>=0&&impulses.length-edge>=first.notes.length/2){
    const strikes=impulses.slice(edge).map(([at,v])=>({at,v}));
    development.recall={start:strikes[0].at,end:s.endOfMusic,notes:strikes};
   }
  }
 }
 // A single extra snare can change a bar's transient count. No drum
 // or edge count is allowed to set the angle or curvature of a pad.
 const key=seed([...id.tune,round(60/s.per),...s.units.map(x=>x.root)]);
 const turn=(unit(key,2)-.5)*PI*.68+.48*id.balance;
 const harmonicId={...id,key,turn,curve:sin(turn*2.5)+.62*id.bias,
    aspect:.38+.45*unit(key,4),hinge:.24+.52*unit(key,3),phase:unit(key,6)*2*PI};
 return {id,harmonicId,layers,parts,rhythm,textures,pairs,leads,beats,development};
}

import {phrases} from './phrasing.mjs?v=48';
import {upperLine} from './upper-line.mjs?v=48';
const {abs,min,max,hypot,floor}=Math;
const clip=x=>min(1,max(0,x));
const q=(a,u)=>a.length?[...a].sort((x,y)=>x-y)[floor((a.length-1)*u)]:0;
const range=ns=>[q(ns,.08),q(ns,.92)];
const hasReply=(r,n)=>n.shine>.12*r.power&&n.upper>n.mid*.76&&n.v>.28;
const between=(x,a,b)=>x>=a&&x<b;

function pattern(rows){
 const slots=[],pitches=[];
 if(!rows.length)return {slots,pitches};
 for(let slot=0;slot<16;slot++){
  const notes=rows.flatMap(r=>r.strokes.filter(n=>n.slot===slot));
  if(notes.length<rows.length/3)continue;
  slots.push(slot);
  pitches.push(q(notes.map(n=>n.pitch),.5));
 }
 return {slots,pitches};
}

// A repeated treble reply between actual bass attacks, or a pitched
// ostinato that would be hidden by the sustained stage. Require a phrase,
// not isolated coincident hits. Dedicated duets already own both lanes.
export function counterpointPlan(song,story){
 const c=story.composition;
 if(c.pairs?.length)return null;
 const found=phrases(song,story);
 if(!found)return null;
 const {rows,riff,pulse}=found,{per}=story;
 const held=c.harmony?.regions?.filter(r=>r.high)??[];
 const parts=[];
 for(const [a,b] of riff){
  const cover=held.filter(h=>h.end>rows[a].from&&h.start<rows[b-1].to);
  if(!cover.length)continue;
  const bar=pattern(rows.slice(a,b));
  if(bar.slots.length<4)continue;
  // Match the subdivision again through changes in bass and voicing.
  const related=rows.map(r=>r.order>.64&&r.strokes.length>=5&&
   bar.slots.filter(j=>r.lo[j]>.06*r.power).length>=.5*bar.slots.length);
  const stop=cover.at(-1).end;
  let end=b;
  while(end<rows.length&&rows[end].from<stop-per*.1)end++;
  for(let j=a;j<end;j++){
   const recall=j>=b&&(related[j]||related[j-1]||related[j-2]&&related[j+1])&&
    related.slice(max(b,j-2),min(end,j+3)).filter(Boolean).length>=2;
   const playing=j<b||recall;
   const r=rows[j];
   const notes=playing?r.notes.filter(n=>n.slot!=null&&n.pitch!=null&&
    (n.mid>.085*r.power||bar.slots.includes(n.slot)&&n.upper>.065*r.power)&&n.v>.21):[];
   const kind=playing?(recall?'return':'picked'):'exposed';
   const last=parts.at(-1);
   if(last&&last.bar===bar&&last.kind===kind&&last.to===j){last.to++;last.notes.push(...notes)}
   else parts.push({kind,from:j,to:j+1,notes,bar});
  }
 }
 for(const [a,b] of pulse){
  const block=rows.slice(a,b);
  const responses=block.map(r=>r.notes.filter(n=>n.slot%4&&hasReply(r,n)).length);
  if(block.length<4||q(responses,.5)<2)continue;
  const prior=rows[a-1];
  const pickup=prior?.notes.find(n=>n.sub>prior.power*.5&&n.mid>prior.power*.44&&n.v>=.55);
  const from=pickup?a-1:a;
  const bar=pattern(block);
  const part={kind:'exchange',bar,from,to:b,notes:[],pickup:pickup?.at};
  const priorPart=parts.at(-1);
  if(priorPart?.kind==='exchange'&&from-priorPart.to<=3)priorPart.to=b;
  else parts.push(part);
 }
 if(!parts.length)return null;
 const upper=upperLine(song);
 const ref=max(.0001,q(rows.map(r=>r.power),.92));
 const bassRef=q(rows.map(r=>r.e[0]),.95);
 const trebleRef=q(rows.map(r=>r.e[3]),.90);
 const pieces=[];
 for(const p of parts.sort((a,b)=>a.from-b.from)){
  const {from,to,kind,bar,notes}=p;
  const block=rows.slice(from,to),first=block[0],last=block.at(-1);
  const dance=kind==='exchange';
  const start=p.pickup??(dance?first.bass[0]?.at:null)??notes[0]?.at??first.start;
  const end=last.to;
  if(end<=start)continue;
  const prior=pieces.at(-1);
  if(prior&&start<=prior.start)continue;
  if(prior&&start-prior.end<per*.5)prior.end=start;
  const section={start,end,kind,bar,notes:[],replies:[],attacks:[],lift:[]};
  for(const n of notes)section.notes.push({at:n.at,slot:n.slot,pitch:n.pitch,v:n.v});
  for(let i=from;i<to;i++){
   const r=rows[i];
   const airy=kind==='exposed';
   for(const n of r.notes){
    if(n.at<start)continue;
    // In an exposed voice, a consonant and a strong vowel start
    // can be separate. A decaying vowel has no measured upper rise.
    const syllable=airy&&n.upper>.15*r.power&&n.v>.35&&
     (n.shine>r.power*.05||n.upper>.30*r.power&&n.top!=null);
    if((dance?hasReply(r,n)&&n.slot%4:syllable||
      n.shine>r.power*.22&&n.v>.42&&n.upper>n.mid)){
     section.replies.push({at:n.at,v:clip(n.upper/r.power+.24*n.v),pitch:n.top??n.pitch,
      slot:n.slot});
    }
   }
   if(dance){
    // The grid only tests regularity. Keep the source attack time.
    // A missing beat can be recovered only at a real low-frequency edge.
    const bass=r.sub>.14?r.bass.slice():[];
    for(const n of r.notes){
     const interleaved=r.kicks>=2&&r.sub>.2&&n.mid>.8*r.power&&n.v>=.6;
     if(!interleaved&&(n.sub<.19*r.power||n.mid<.45*r.power||n.v<.4))continue;
     if(n.slot%4!==0||abs(n.at-r.from-n.slot*per/4)>per/10)continue;
     if(!bass.some(m=>abs(m.at-n.at)<per/3))bass.push({at:n.at,v:n.v});
    }
    if(p.pickup&&i===from&&!bass.some(m=>abs(m.at-start)<per/3))
     bass.push({at:start,v:first.notes.find(n=>n.at===start).v});
    for(const n of bass.sort((a,b)=>a.at-b.at)){
     if(n.at<start||n.at-(section.attacks.at(-1)?.at??-1)<per*.55)continue;
     const depth=clip(r.e[0]/max(.001,bassRef));
     const air=clip(r.e[3]/max(.001,trebleRef));
     const heat=clip(hypot(r.e[4],r.e[5])/r.power*3);
     section.attacks.push({at:n.at,v:n.v,depth,air,heat,energy:clip(r.power/ref)});
    }
   }else if(airy&&r.sub>.45){
    const firstLow=r.notes.find(n=>n.mid>r.power*.6&&n.sub>r.power*.5);
    if(firstLow)section.lift.push({at:firstLow.at,v:firstLow.v});
   }
  }
  pieces.push(section);
 }
 for(let i=0;i<pieces.length;i++){
  const p=pieces[i],next=pieces[i+1];
  if(next&&next.start<=p.end+per*1.5)p.end=next.start;
  if(p.kind==='exchange'&&!next&&story.endOfMusic-p.end<per*24){
   const tail=rows.filter(b=>b.from>=p.end-per*.1);
   if(!tail.some(b=>b.kicks>=3))p.end=story.endOfMusic;
  }
  for(const track of ['replies','notes','attacks','lift'])
   p[track]=p[track].filter(n=>between(n.at,p.start,p.end));
  p.upper=upper.filter(n=>between(n.at,p.start,p.end)&&
   (n.end-n.at>per*.38||n.confidence>.76));
  // A bowed onset can bridge a gap in the upper partial tracker.
  // Collapse coincident or already ringing notes into a single gesture.
  for(const l of c.leads??[]){
   if(l.kind!=='bow')continue;
   for(const n of l.notes){
    if(!between(n.at,p.start,p.end)||n.end-n.at<per*.4||n.pitch==null)continue;
    if(p.upper.some(x=>n.at>=x.at-per*.22&&n.at<x.end+per*.12))continue;
    const end=min(n.end,p.upper.find(x=>x.at>n.at)?.at??p.end);
    if(end-n.at>=per*.4)p.upper.push({...n,end});
   }
  }
  p.upper.sort((a,b)=>a.at-b.at);
  for(let j=1;j<p.upper.length;j++)
   p.upper[j-1].end=min(p.upper[j-1].end,p.upper[j].at);
  if(p.kind==='exchange'){
   // A high partial on the answer is evidence for that answer. It
   // needs independent sustain before it can start a second line.
   p.upper=p.upper.filter(n=>n.end-n.at>=per*.72||
    !p.replies.some(r=>abs(n.at-r.at)<per*.18));
   scoreExchanges(p,story,rows);
   // Struck keys (the stereo ringing tones) under the kicks. A key that
   // already answers as a reply keeps that one owner.
   p.keys=(song.resonances??[]).filter(n=>between(n.at,p.start,p.end)&&n.v>.4&&
    n.pitch!=null&&!p.replies.some(r=>abs(n.at-r.at)<per*.08))
    .map(n=>({at:n.at,pitch:n.pitch,v:n.v}));
  }
 }
 const ranges=range(upper.map(n=>n.pitch));
 return pieces.length?{pieces,ranges,ref,per,downbeat:rows[0].from}:null;
}

// A phrase has one perspective. Each bass stroke inherits it at the
// instant of attack. Its tail retains it across a musical boundary.
function scoreExchanges(p,story,rows){
 let lastBass=false,returns=0;
 p.changes=[];
 for(const s of story.scenes){
  if(s.start>=p.end||s.end<=p.start)continue;
  const within=n=>between(n.at,s.start-story.per/10,s.end-story.per/10);
  const beats=p.attacks.filter(within);
  if(!beats.length)continue;
  const depth=q(beats.map(n=>n.depth),.5);
  const roof=q(beats.map(n=>n.air),.5);
  const density=p.replies.filter(within).length/beats.length;
  const legato=p.upper.reduce((u,n)=>u+max(0,min(n.end,s.end)-max(n.at,s.start)),0)/(s.end-s.start);
  const bass=depth>.74;
  if(bass&&!lastBass)returns++;
  lastBass=bass;
  const local=pattern(rows.filter(b=>between(b.from,s.start-.1*story.per,s.end-.1*story.per)));
  const tones=local.pitches;
  const [lo,hi]=range(tones);
  const contour=tones.map(n=>clip((n-lo)/max(1,hi-lo))-.5);
  const mode={at:beats[0].at,split:clip((roof-depth+.1)*1.6),contour,
   open:clip((legato-.32)*1.8),weight:clip((depth-.51)*2.5),
   sync:clip(density),returning:bass&&returns>1};
  p.changes.push(mode);
  for(const b of beats)b.section=p.changes.length-1;
 }
}

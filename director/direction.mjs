// Compile musical relationships before allocating any space on the ceiling.
// The objects in this file are plain data. Rendering and seeking never change them.
const {min,max,abs,round,floor,PI}=Math;
const clamp=v=>min(1,max(0,v));
const mean=a=>a.reduce((x,y)=>x+y,0)/max(1,a.length);
const inside=(ev,a,b)=>ev.filter(e=>e[0]>=a&&e[0]<b);
const mod=(n,d)=>(n%d+d)%d;
const interval=(a,b)=>mod(a-b+6,12)-6;
const overlap=(a,b)=>a.start<b.end&&b.start<a.end;
const quant=(a,p)=>a.length?a.slice().sort((a,b)=>a-b)[floor(p*(a.length-1))]:0;
function groupByGap(list,gap){
 const runs=[];
 for(const e of list){
  if(!runs.length||e.at-runs.at(-1).at(-1).at>gap)runs.push([]);
  runs.at(-1).push(e);
 }
 return runs;
}
// Reconstruct a phrase from the refined attacks. Only a detected note owns a stroke.
function phrases(score,song){
 const groups=[];
 for(const [at,index,pitch,confidence] of score.calls){
  if(!index)groups.push([]);
  groups.at(-1)?.push({at,index,pitch,confidence});
 }
 return groups.map(notes=>{
  const at=notes[0].at;
  const occurrence=song.motif.occ.reduce((a,b)=>abs(a[0]-at)<abs(b[0]-at)?a:b);
  return {at,notes,pitch:occurrence[1],variant:occurrence[4],end:notes.at(-1).at};
 }).filter(g=>g.notes.length>=3&&g.end>g.at);
}
// Keep a recurring run intact, including its pickup and transposed cadence.
// When phrases are very close together, use a real rest to divide the runs.
function calls(score,song,groups){
 const {per,geometry:g}=score,bar=4*per,blocks=[];
 for(const run of groupByGap(groups,2.25*bar)){
  if(run.length<3||mean(run.map(x=>x.notes[0].confidence))<.52)continue;
  const start=run[0].at,last=run.at(-1),answer=blocks.length;
  const pitch=run[0].pitch;
  const close=score.scenes.find(q=>q.start>last.end&&q.start-last.end<bar);
  const end=min(score.endOfMusic,close?.start??last.end+bar);
  const widths=run.flatMap(q=>q.notes.slice(1).map((n,i)=>n.at-q.notes[i].at));
  const base=quant(widths,.5);
  const motif=song.motif.steps;
  const distance=max(1,...motif.map(abs));
  const voice=motif.reduce((n,v,i)=>i&&v===motif[i-1]?n+1:n,0);
  const transpose=last.pitch-pitch;
  for(const [i,row] of run.entries()){
   row.step=row.pitch-pitch;
   // Register, a suspension and a return through a large interval each
   // need a different spatial resolution. Preserve it on every repeat.
   const register=motif.at(-1)-motif[0];
   const rhythm=row.notes.map(n=>(n.at-row.at)/(row.end-row.at));
   const spread=mean(rhythm)-.5;
   row.attack=spread;
   row.axis=.6*spread+.026*register;
   row.angle=(row.pitch%12)*PI/12;
   // A suspension is a relationship in the phrase. A muted key
   // cannot change its geometry or the path of an earlier note.
   const gaps=row.notes.slice(1).map((note,j)=>note.at-row.notes[j].at);
   const long=max(per,(row.end-row.at)*.5);
   row.pause=gaps.at(-1)>long;row.open=gaps[0]>long;
   // A long rest changes the choreography. Use the typical gaps of
   // the whole motif so one noisy onset cannot change the construction.
   const r=song.motif.ioi;
   if(r?.length===row.notes.length&&r.length>=3){
    const half=(r.at(-1)-r[0])/2;
    row.pause=r.at(-1)-r.at(-2)>max(per,half);
    row.open=r[1]-r[0]>max(per,half);
   }
   // Fold the answer into the same hinge. Look ahead for an actual echo
   // attack in the decay of the last note. No free-running delay effect.
   const echo=song.motif.delay;
   if(song.motif.echoes&&echo>0){
    const target=row.end+echo;
    const note=song.notes.find(n=>abs(n[0]-target)<.065&&n[0]<(run[i+1]?.at??end)
      &&n[2]===mod(row.pitch+motif.at(-1),12));
    if(note)row.echo=note[0];
   }
   row.side=(answer%2?-1:1)*g.hand*(i%2?-1:1);
   row.until=run[i+1]?.at??end;
   row.release=min(end,(run[i+1]?.end??end)+per);
   row.cadence=i===run.length-1||row.step!==0;
   for(const [j,n] of row.notes.entries()){
    n.place=j/max(1,motif.length-1);
    n.lean=n.pitch/distance;
    n.duration=min(per*.72,max(.075,.9*((row.notes[j+1]?.at??n.at+base)-n.at)));
   }
  }
  const orthogonal=voice>0;
  for(const row of run){
   const phrase=score.scenes.findLast(q=>q.start<=row.at);
   row.crest=!!phrase?.payoff;
   row.level=phrase?.energy??.5;
   row.rotation=(phrase?.root??0)*PI/6;
  }
  const reason=run.length+' calls of '+motif.length+' notes'+(transpose?' ending '+abs(transpose)+' semitones '+(transpose>0?'higher':'lower'):' with a shared contour')+'.';
  const timing=run[0].pause?' The last note closes the gap.':
   run[0].open?' The first note hangs before the others arrive.':'';
  blocks.push({kind:'calls',title:answer?'The answer returns':'Call and answer',reason:reason+timing,start,end,run,answer,orthogonal,transpose,base});
 }
 return blocks;
}
// A-B-A-B is much stronger evidence of a conversation than two adjacent
// unrelated bars. The same slot stays at the same address on the repeat.
function dialogues(score,song){
 const {hookOf:ids,bars,hookTpl,per,notes}=song,blocks=[];
 for(let i=0;i+3<ids.length;i++){
  if(ids[i]<0||ids[i+1]<0||ids[i]===ids[i+1]||ids[i]!==ids[i+2]||ids[i+1]!==ids[i+3])continue;
  let j=i+4;
  while(j<ids.length&&ids[j]===ids[j-2])j++;
  const start=bars[i],end=min(bars[j]??song.dur,score.endOfMusic),rows=[];
  for(let k=i;k<j;k++){
   const at=bars[k],until=bars[k+1]??end,template=hookTpl[ids[k]];
   const found=inside(notes,at,until).map(([time,v,pc])=>{
    const slot=round((time-at)*4/per);
    const match=template.find(([s,p])=>abs(s-slot)<=1&&p===pc);
    return {at:time,v,pc,slot:match?.[0]??slot,extra:!match};
   });
   rows.push({at,until,side:(k-i)%2?1:-1,id:ids[k],notes:found});
  }
  blocks.push({start,end,kind:'dialogue',title:'Two answering phrases',
   reason:'Two melodic bars alternate '+(j-i)+' times. Each keeps its side.',rows});
  i=j-1;
 }
 return blocks;
}
// Find long, stable pitch-class ridges. Chroma is evidence of a pitch, not
// evidence that a singer (rather than a keyboard) made it.
function findHolds(song){
 const {spectrum:{chroma,tonal},F,per}=song,out=[];
 if(!chroma)return out;
 const hop=max(1,round(.09*F));
 let pc=-1,start=0;
 for(let i=0;i<=tonal.length+hop;i+=hop){
  const bins=Array(12).fill(0);
  for(let j=i;j<min(i+hop,tonal.length);j++)if(tonal[j]>.14)
   for(let k=0;k<12;k++)bins[k]+=chroma[12*j+k];
  const top=max(...bins),pitch=!top?-1:bins[pc]>=top*.82?pc:bins.indexOf(top);
  if(pitch===pc)continue;
  if(pc>=0&&(i-start)/F>=max(.6,1.5*per))
   out.push({start:(start+1)/F,end:min(song.dur,(i+1)/F),pc});
  start=i;pc=pitch;
 }
 return out;
}

// A short deviation from the established drum pattern is a fill.
// Leave the regular pattern on the primary relation. Only changed attacks travel.
function fills(song,sustains){
 const {per}=song,out=[];
 const notes=[...song.hats.filter(h=>h[1]>.5&&h[2]).map(([at,v])=>({at,v,side:1})),
  ...song.snares.filter(h=>h[1]>.44&&h[2]).map(([at,v])=>({at,v,side:-1}))].sort((a,b)=>a.at-b.at);
 const unique=notes.filter((v,i)=>!i||v.at-notes[i-1].at>.055);
 for(const group of groupByGap(unique,.72*per)){
  if(group.length<3||group.length>9)continue;
  const start=group[0].at,stop=group.at(-1).at;
  const held=sustains.find(h=>h.start<=start&&h.end>stop);
  const next=song.bars.find(t=>t>stop&&t-stop<1.15*per);
  if(!held&&!next&&group.length<4)continue;
  out.push({kind:'fill',start,end:stop+.68*per,notes:group,held,
   title:held?'Hold against the fill':'Drum variation',
   reason:group.length+' extra high attacks travel along the lit edges.'});
 }
 return out;
}
function drumPhrases(score,song,played=song){
 const {bars,per,kickM,snareM}=song,seq=[],out=[];
 for(let i=0;i<bars.length;i++){
  const a=kickM.id[i],b=snareM.id[i];
  if(a<0||b<0)continue;
  const k=kickM.roots[a],s=snareM.roots[b];
  if(!k||!s||k===s)continue;
  const prev=seq.at(-1);
  if(prev&&prev.to===i&&(prev.k===k||prev.s===s)){prev.to++;continue}
  seq.push({k,s,from:i,to:i+1});
 }
 for(const {k,s,from,to} of seq){
  if(to-from<3)continue;
  const start=bars[from],end=bars[to]??score.endOfMusic;
  const lanes=[played.kicks,played.snares].map((list,idx)=>{
   const root=idx?s:k,positions=Array.from({length:16},(_,j)=>j).filter(j=>root&(1<<j));
   return {positions,notes:inside(list,start,end).filter(n=>n[1]>.34).map(([at,v])=>{
    const slot=mod(round((at-start)*4/per),16);
    const place=positions.indexOf(slot);
    // Preserve the off-pattern subdivision between its two neighbours.
    // The percussion timing stays at the real attack.
    const next=positions.findIndex(x=>x>slot);
    const right=next<0?positions.length:next;
    const before=positions[right-1]??positions.at(-1)-16;
    const after=positions[right]??positions[0]+16;
    const location=place>=0?place:right-1+(slot-before)/max(1,after-before);
    return {at,v,slot,place,location};
   })};
  });
  if(lanes.some(l=>l.notes.length<4))continue;
  out.push({kind:'rhythm',title:'Interlocking drums',start,end,lanes,
   reason:'A drum pattern persists across '+(to-from)+' bars. Bass and backbeat take opposite sides.'});
 }
 return out;
}
export function writeDirection(score,song,curves,played){
 const {per,geometry:g,scenes}=score,bar=4*per;
 const groups=phrases(score,song),blocks=calls(score,song,groups);
 const alternating=dialogues(score,song),sustains=findHolds(song);
 const drums=drumPhrases(score,song,played),fillsList=fills(song,sustains);
 const cues=[];
 const valid=q=>q.end-q.start>.1&&q.start>=0&&q.end<=score.dur+.001;
 const room=q=>valid(q)&&!cues.some(v=>overlap(q,v));
 const reserve=q=>{if(room(q))cues.push(q)};
 // The suspension and the resting solo must not compete for screen space.
 for(const [start,low,hit] of score.falls)reserve({kind:'fall',start,low,end:hit+per*.85,
  title:'Collapse and release',reason:'A spectral descent and bass cut resolve on a new low attack.'});
 for(const q of scenes){
  if(q.relation==='solo'&&q.solo)reserve({kind:'solo',start:q.start,end:q.end,
   title:'Exposed phrase',reason:q.solo.times.length+' melodic attacks open separate strokes before a long gap.'});
 }
 blocks.forEach(reserve);
 alternating.forEach(reserve);
 // Resolve a run into its next large arrival. Similar arrivals can bring
 // the same motif back at architectural scale, even in a different key.
 const arrivals=[];
 for(const b of blocks){
  const follow=scenes.find(q=>q.start>=b.end-.02&&q.start-b.end<3*bar&&(q.payoff||q.burst||q.swell||q.role==='drop'));
  if(!follow)continue;
  const end=min(follow.to,follow.start+8*bar);
  const arrival={kind:'resolve',start:follow.start,end,title:'The full phrase opens',
   reason:'The bass arrival brings the preceding calls together.',// A later harmony recalls the intervals, never the original player.
   run:b.run.slice(-2).map(r=>({...r,notes:r.notes.map(n=>({...n}))})),answer:b.answer,
   orthogonal:b.orthogonal,transpose:b.transpose,
   bass:inside(song.kicks,follow.start,end),snare:inside(song.snares,follow.start,end),
   hats:inside(song.hats,follow.start,end)};
  if(room(arrival)){arrivals.push(arrival);reserve(arrival)}
 }
 for(const f of score.fans)reserve({kind:'exchange',start:f.start,end:f.end,
   title:'Passing the lead',reason:'Short melodic attacks trade sides before the exposed line.'});
 // Hold a continuous bass entry above ornaments. Carry echo time from the audio.
 for(const [i,q] of scenes.entries()){
  const last=scenes[i-1];
  q.cutIn=!!(q.entrance||(q.swell&&q.swell[0]>=q.start-per&&q.swell[0]<q.start+per)||
   (q.burst&&!last?.burst)||(q.payoff&&!last?.payoff));
  if(q.relation==='bass'&&q.swell&&q.start===q.from&&!q.strain)
   reserve({kind:'swell',start:q.start,end:min(q.to,q.swell[0]+q.swell[2]),
    title:'One long opening',reason:'A sustained bass entrance controls the entire movement.'});
  if(q.relation==='legato'&&q.reprise){
   const events=inside(song.notes,q.from,q.to);
   const begin=events.find(n=>n[0]>q.from+bar),reply=events.find(n=>begin&&n[0]>=begin[0]+2*bar&&n[2]===begin[2]);
   if(begin&&reply&&reply[0]<q.to-bar)
    q.echo=[begin[0],reply[0],max(reply[0],events.at(-1)[0]-bar)];
  }
  if(q.relation==='tutti'&&!q.payoff&&scenes.some(p=>p.from===q.from&&p.payoff)){
   const release=last?.payoff?q.start:scenes.find(p=>p.from===q.from&&!p.payoff).start;
   const fraction=clamp((q.start-release)/max(per,q.to-release));
   // Draw in the radius after the crest so the return of the second
   // contour has space. Save the wide rim for the closing answer.
   q.width*=.91+.09*fraction*fraction;
  }
  if(q.relation==='legato'&&q.role==='intro'&&q.to-q.from>8*bar){
   const relief=q.to-4*bar;
   q.unfold=max(bar,relief-q.from);
   if(q.end<=relief&&q.start<q.from+.45*q.unfold){q.A='ice';q.B='iris'}
   if(q.end>relief&&q.pressure){q.A='ice';q.B='rose'}
  }
 }
 drums.sort((a,b)=>b.end-b.start-(a.end-a.start));
 for(const d of drums){
  // A phrase maintains its architecture. Do not replace it on a snare.
  let lastEnd=-Infinity;
  for(const q of scenes){
   if(q.start<lastEnd+bar||q.next==='solo'||q.relation==='tutti'&&q.from<=score.peak||q.fall||q.from<score.peak&&q.to>score.peak||q.start<d.start-.03||q.end>d.end+.03||q.payoff||q.close||q.strain||q.reprise||q.solo||q.relation==='decay')continue;
   if(!room(q))continue;
   lastEnd=q.end;
   reserve({...d,start:q.start,end:q.end});
  }
 }

 // A long-held note is an occasion to let movement stop. Track only
 // unusually long ridges within this song. Release at the measured end.
 const long=quant(sustains.map(h=>h.end-h.start),.86);
 const holds=[];
 for(const h of sustains){
  if(h.end-h.start<max(long,2*per)||!room(h))continue;
  const q=scenes.findLast(x=>x.start<=h.start);
  if(!q||q.end<h.end||q.strain||q.payoff||q.swell||q.relation==='decay'||q.relation==='solo')continue;
  // A stationary pitch under a moving line can be accompaniment.
  // Let the melody continue when distinct pitch classes keep attacking.
  const moving=inside(song.notes,h.start,h.end).filter(n=>n[2]!==h.pc);
  if(moving.length*per>(h.end-h.start)*.2)continue;
  holds.push(h);
 }
 cues.sort((a,b)=>a.start-b.start);
 return {cues,holds,fills:fillsList,arrivals:arrivals.length,groups,blocks,sustains,alternating,drums,
  step:song.motif?.steps??[],hand:g.hand,voice:score.geometry.legato};
}

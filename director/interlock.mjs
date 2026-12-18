// An interlocking pair is a clock established by repeated low spectra
// and a separate, pitched reply that repeatedly attacks between them.
// The clock is a hypothesis to test, never an event source.
const {min,max,round,abs,log2,floor}=Math;
const clip=x=>max(0,min(1,x));
const median=a=>a.sort((a,b)=>a-b)[floor(a.length/2)]||0;
function attacks(song){
 const {peaks,rate}=song.voiceFeatures;
 const edge=[];
 for(const [at,v] of song.impulses||[]){
  const f=round(at*rate);
  const windows=[[-3,-1],[1,3],[4,5]];
  const [pre,hit,tail]=windows.map(([lo,hi])=>{
   const row=new Float32Array(115).fill(-80);
   for(let i=f+lo;i<=f+hi;i++)for(const k of peaks[i]||[]){
    const p=round(69+12*log2(floor(k/256)/880));
    row[p]=max(row[p],k%256/2-64);
   }
   return row;
  });
  const loud=(lo,hi)=>max(...hit.subarray(lo,hi));
  const bass=loud(20,65),top=loud(66,100);
  const low=[];
  for(let p=28;p<65;p++)if(hit[p]>bass-10&&hit[p]>pre[p]+5)low.push(p);
  const timbre=[];
  for(let p=66;p<=99;p++){
   if(hit[p]<top-8||hit[p]<pre[p]+3)continue;
   const life=tail[p]-hit[p];
   const rise=hit[p]-pre[p];
   if(life< -15)continue;
   const val=hit[p]+.17*min(15,rise)+.18*min(life,0);
   timbre.push({p,val,level:hit[p],rise,life});
  }
  timbre.sort((a,b)=>b.val-a.val);
  const kick=low.length>=3&&bass-top>5&&v>.55;
  const gap=peaks[round((at+song.per*.24)*rate)]||[];
  const bed=max(-60,...gap.filter(k=>k>=350*512&&k<2300*512).map(k=>k%256/2-64));
  const tone=timbre.length&&top>0&&v>.34?timbre[0]:null;
  edge.push({at,v,bass,top,low,kick,bed,tone,timbre});
 }
 return edge;
}
export function counterpoint(song,beats=[],measureOnly=false){
 const per=song.per;
 if(!song.voiceFeatures||!song.impulses||!per)return [];
 const all=attacks(song);
 const parts=[];
 let run=[];
 function interpret(){
  let lows=run;
  run=[];
  if(lows.length>=4)beats.push(...lows.map(({at,v})=>({at,v})));
  if(lows.length<6)return;
  // Only give the pair the entire stage when the note rises
  // cleanly above the sound between beats. The middle register
  // must clear by about three doublings of amplitude.
  const prominent=lows.map(l=>{
   const reply=all.find(n=>n.tone&&abs(n.at-l.at-per*.5)<per*.085);
   return reply?reply.top-l.bed:-80;
  });
  if(median(prominent.slice())<18)return;
  const ordered=lows.flatMap(u=>u.low);
  const repeated=ordered.filter(k=>ordered.filter(p=>p===k).length>=lows.length*.55);
  if(new Set(repeated).size<2)return;
  const bright=median(lows.map(h=>h.top));
  const off=all.filter(n=>n.at>lows[0].at&&n.at<lows.at(-1).at+per*.95&&n.tone&&n.top>=bright-2);
  const pairs=lows.map(l=>off.find(n=>abs(n.at-l.at-per*.5)<per*.085));
  if(pairs.filter(Boolean).length<lows.length*.8)return;
  const response=pairs.filter(Boolean);
  const lift=median(response.map(e=>e.top))-bright;
  if(lift<5||median(response.map(e=>e.timbre.length))<2)return;
  let notes=exposedNotes(song,lows,all);
  if(notes.length<4||new Set(notes.map(n=>n.pitch)).size<2)return;
  notes=combineReplies(song,notes,lows,all,pairs,measureOnly);
  const low=min(...notes.map(n=>n.pitch)),high=max(...notes.map(n=>n.pitch));
  const mid=(low+high)/2,range=max(4,(high-low)/2);
  const start=lows[0].at,end=max(lows.at(-1).at+per*.8,notes.at(-1).end);
  parts.push({start,end,notes,mid,range,kind:'pair',title:'Pitched notes and kick',tail:0,priority:1,kicks:lows.map(({at,v})=>({at,v})),lift});
 }
 for(const event of all){
  const last=run.at(-1);
  const covered=last&&run.length>=3&&abs((event.at-last.at)/per-1)<.08&&
    event.low.filter(p=>last.low.includes(p)).length>=3&&event.v>.7;
  if(!event.kick&&!covered)continue;
  const prev=run.at(-1);
  if(prev){
   const dt=(event.at-prev.at)/per;
   if(dt<.9)continue;
   if(abs(dt-1)>.09)interpret();
  }
  run.push(event);
 }
 interpret();
 return parts;
}
export {attacks};

// One mallet can set several resonances ringing. Cluster by leading
// edge, separately from the bass. A kick never consumes a treble onset.
function combineReplies(song,notes,lows,events,replies,measureOnly){
 const first=lows[0].at,per=song.per,stop=lows.at(-1).at+per;
 const window=min(.06,.115*per);
 const taps=(song.resonances||[]).filter(n=>n.at>=first&&n.at<stop);
 const centre=median(notes.map(n=>n.pitch)),body=median(replies.filter(Boolean).map(n=>n.top));
 // A responding pitched attack can alternate with another tone at
 // the same subdivision. Preserve octave spacing within the new voice.
 const registers=taps.map(n=>n.pitch);
 const centrePitch=median(registers.slice());
 const bottom=median(registers.filter(p=>p<centrePitch-3))||centrePitch;
 const top=median(registers.filter(p=>p>bottom+5));
 const midpoint=top&&bottom?(top+bottom)*.5:median(registers.slice());
 const shift=12*round((centre-midpoint)/12);
 const candidates=[...notes.map(n=>({...n,source:'partials'}))];
 function insert(n){
  const i=candidates.findIndex(m=>abs(n.at-m.at)<window);
  if(i<0)candidates.push(n);
  else if(n.source==='resonance'){
   const old=candidates[i];
   // The ringing overtone is often a few tens of milliseconds either
   // side of the struck key. It confirms the key, not its register
   // or its attack time. Keep those from the pitched centre channel.
   candidates[i]={...old,v:max(n.v,old.v),sideAt:n.at,sidePitch:n.pitch};
  }
  else if(candidates[i].source==='resonance'){
   const side=candidates[i];
   candidates[i]={...n,v:max(n.v,side.v),sideAt:side.at,sidePitch:side.pitch};
  }
 }
 const offbeat=n=>n.tone&&n.top>=body-5&&abs(((n.at-first)/per)%1-.5)<.085;
 for(const e of replies.filter(Boolean))if(offbeat(e)){
  insert({at:e.at,v:e.v,pitch:e.tone.p+12*round((centre-e.tone.p)/12),source:'reply'});
 }
 if(taps.length>=4){
  let last=stop;
  for(const n of song.resonances){
   if(n.at<first)continue;
   if(n.at-last>per*1.12)break;
   if(n.at>=stop&&(!taps.some(m=>abs(m.pitch-n.pitch)<=1)||
     !events.some(e=>abs(e.at-n.at)<window)))continue;
   insert({...n,pitch:n.pitch+shift,source:'resonance'});
   last=max(last,n.at);
  }
  // When the kick falls away, follow clearly articulated plucks only
  // while the pitched reply is still being played.
  for(const e of events)if(e.at>=stop&&e.at<=last&&offbeat(e))
   insert({at:e.at,v:e.v,pitch:e.tone.p+12*round((centre-e.tone.p)/12),source:'reply'});
 }
 if(!measureOnly)for(const n of candidates){
  const centre=song.toneEdges?.find(m=>abs(m.anchor-n.at)<.0001&&m.pitch===n.pitch);
  if(centre){n.anchor=n.at;n.at=centre.at}
  // If a different channel articulates the same key distinctly before
  // its main strike, light only the small amber end of that key. The
  // full gold face always waits for the centred pitch to attack.
  if(n.sideAt!=null){
   if(n.at-n.sideAt>=.015)n.tip=n.sideAt;
   else if(n.sideAt>n.at)n.at=(n.at+n.sideAt)/2;
  }
 }
 return candidates.sort((a,b)=>a.at-b.at).map(n=>({...n,role:'keys',end:n.at+per*.5}));
}

// Plot a single bank of resonators for the phrase. The cadence of each
// pitch locates its key on the curve. Approaches by leap cut a sharper
// face than stepwise arrivals. Repeats always return to that same key.
function keyboard(pair,id,per){
 const keys=new Map(),{sin,cos,PI}=Math;
 for(const [i,n] of pair.notes.entries()){
  const prev=pair.notes[i-1],p=n.pitch;
  if(!keys.has(p))keys.set(p,{pause:0,leap:0,count:0});
  const k=keys.get(p);
  k.pause+=clip((n.at-(prev?.at??pair.start))/per);
  k.leap+=prev?Math.tanh((p-prev.pitch)/5):0;
  k.count++;
 }
 for(const [pitch,k] of keys){
  const v=(pitch-pair.mid)/pair.range;
  const pause=k.pause/k.count,leap=k.leap/k.count;
  const arch=sin(id.phase)*(.14+.12*id.hinge);
  const theta=id.turn*.72+arch*v*2+.28*leap;
  k.x=id.hand*(v*(.46+.2*id.aspect)+.14*(pause-.5)*(1-v*v));
  k.y=-.18-.28*v+arch*(.52-v*v)+.055*leap;
  k.c=cos(theta);k.s=sin(theta);
  k.h=.17+.079*id.aspect+.08*pause-.038*v;
  k.width=.096+.049*id.hinge+.031*(1-pause);
  k.taper=.16+.59*abs(leap);
  k.facet=clip(.5+.38*cos(id.phase+PI*v)+.22*abs(leap));
 }
 const gaps=pair.kicks.slice(1).map((n,j)=>(n.at-pair.kicks[j].at)/per);
 const lean=median(gaps.map(g=>g-1));
 return {keys,base:.59+.09*id.aspect,arc:.12*sin(id.phase)+.4*lean,
  extent:.29+.11*id.hinge,travel:.29+.15*id.aspect};
}

// A two-part phrase owns the output. There is no backing picture,
// reverb from another pattern, synthesized beat or general flash here.
export function playPair(player,story){
 const pairs=story.composition.pairs;
 if(!pairs.length)return player;
 const {harmonicId:id}=story.composition,per=story.per;
 const layouts=new Map(pairs.map(line=>[line,keyboard(line,id,per)]));
 const smooth=u=>clip(u)**2*(3-2*clip(u));
 let pair,note,down,x,y,h,width,gold,cool,radius,layout,key;
 function frame(t){
  pair=pairs.find(line=>t>=line.start&&t<line.end);
  if(!pair){player.frame(t);return}
  const bass=pair.kicks.findLast(hit=>hit.at<=t);
  const age=bass?(t-bass.at)/per:1;
  down=bass?(.72+.28*bass.v)*(1-smooth(age/.66))**2:0;
  layout=layouts.get(pair);
  radius=layout.extent+layout.travel*down;
  const j=pair.notes.findLastIndex(n=>(n.tip??n.at)<=t);
  note=pair.notes[j];
  if(!note)return;
  const next=pair.notes[j+1];
  const ring=min(per*.74,next?(next.tip??next.at)-note.at:per,pair.end-note.at);
  const u=(t-note.at)/max(.02,ring);
  gold=(.72+.28*note.v)*(1-smooth((u-.06)/.94))**1.28;
  cool=1-smooth(u/.58);
  // Repeated pitches revisit precisely the same resonator. The first
  // edge stays at its played location. Only the decay changes length.
  key=layout.keys.get(note.pitch);
  const settle=.068*smooth(u);
  x=key.x+key.s*settle;
  y=key.y+key.c*settle;
  h=key.h*(.82+.18*gold);
  width=key.width;
  if(t<note.at){
   const age=(t-note.tip)/(note.at-note.tip);
   gold=.48-.29*smooth(age);cool=0;
   x+=key.s*h*.57;y+=key.c*h*.57;h*=.43;width*=.84;
  }
 }
 function add(xp,yp,out){
  if(!pair)return player.add(xp,yp,out);
  out[0]=out[1]=out[2]=0;
  if(down>0&&yp>.38){
   const dx=max(0,abs(xp)-radius+.075);
   const r=Math.hypot(dx,yp-layout.base-layout.arc*(xp*xp-.22));
   const q=down*(.9+.72*down)*smooth((.105-r)/.063);
   out[0]=q*(.008+.072*down);out[1]=q*(.21+.27*down);out[2]=q;
  }else if(note&&gold>0){
   const u=abs((xp-x)*key.c-(yp-y)*key.s),v=abs((xp-x)*key.s+(yp-y)*key.c);
   const inset=width*key.taper*clip(v/h),corner=.023+.055*(1-key.facet);
   const edge=width-u-inset*(key.facet+(1-key.facet)*clip(v/h));
   const dx=max(0,corner-edge),dy=max(0,v-h+corner);
   const wall=min(edge,h-v,corner-Math.hypot(dx,dy));
   const lum=gold*(1.22+.8*cool)*smooth(.5+wall/.062);
   const glint=cool*clip(1-v/(h*.9));
   out[0]=lum;out[1]=lum*(.37+.51*glint);out[2]=lum*(.012+.53*glint);
  }
  return out;
 }
 return {frame,add};
}

// A struck resonator can leave a strong octave and a faint fundamental.
// Compare returning attacks over changing chords. Shared partials must
// rise out of the preceding sound on both takes. A regular beat alone
// cannot fill the holes. Allow a small stretch in the higher modes.
function exposedNotes(song,lows,all){
 const {peaks,rate}=song.voiceFeatures,per=song.per;
 const candidates=[];
 for(const [j,bass] of lows.entries()){
  for(const a of all){
   const u=(a.at-bass.at)/per,slot=round(u*4);
   if(slot<0||slot>=4||abs(u-slot/4)>.08)continue;
   const f=round(a.at*rate),pre=new Map(),now=new Map();
   for(let k=f-4;k<=f+4;k++)for(const n of peaks[k]||[]){
    const hz=floor(n/256)*.5,db=n%256*.5-64;
    if(hz<180)continue;
    const p=round(69+12*log2(hz/440)),dbs=k<f-1?pre:now;
    if(!dbs.has(p)||dbs.get(p).db<db)dbs.set(p,{hz,p,db});
   }
   const fresh=Array.from(now.values()).filter(x=>x.hz>=650&&x.db-(pre.get(x.p)?.db??-80)>=3);
   candidates.push({at:a.at,v:a.v,j,slot,fresh,now});
  }
 }
 const notes=[];
 const average=median(candidates.map(a=>max(-60,...a.fresh.map(x=>x.db))));
 const close=(x,y)=>abs(log2(x.hz/y.hz))<.009;
 // Use the shortest strong return of the entire pattern. Shorter
 // loops in the accompaniment seldom carry the same upper partials.
 let lag=0,quality=0;
 for(let i=2;i<=lows.length/2;i++){
  let score=0,count=0;
  for(const a of candidates){
   if(a.j+i>=lows.length||!a.slot)continue;
   count++;
   const b=candidates.find(b=>a.j+i===b.j&&a.slot===b.slot);
   if(!b)continue;
   const similar=a.fresh.filter(x=>b.fresh.some(y=>close(x,y)));
   score+=similar.length/max(a.fresh.length,b.fresh.length,1);
  }
  if(score/max(1,count)>quality){lag=i;quality=score/count}
 }
 if(!lag)return [];
 for(const a of candidates){
  let best=null;
  for(const b of candidates){
   if(a.slot!==b.slot||abs(a.j-b.j)!==lag)continue;
   const common=a.fresh.filter(x=>b.fresh.some(y=>close(x,y)));
   for(const low of common)for(const high of common){
    if(high.hz<=low.hz)continue;
    const left=b.fresh.find(y=>close(low,y));
    const right=b.fresh.find(y=>close(high,y));
    for(const [m,h] of [[2,4],[4,6],[4,9]]){
     const stretch=high.hz*m/(low.hz*h);
     const other=right.hz*m/(left.hz*h);
     if(min(stretch,other)<.997||max(stretch,other)>1.018)continue;
     const fundamental=low.hz/m;
     if(fundamental<180||fundamental>1200)continue;
     const strength=.66*min(low.db,left.db)+.34*min(high.db,right.db);
     if(m===2&&common.some(x=>abs(log2(x.hz/(3*fundamental)))<.02))continue;
     // A lower octave needs direct support. A full harmonic series
     // at an accompanying fundamental belongs to the chord instead.
     const support=(o,hz)=>Array.from(o.now.values()).some(x=>abs(log2(x.hz/hz))<.03);
     if(m===2&&[a,b].some(y=>support(y,fundamental*.5)&&support(y,fundamental*1.5)&&support(y,fundamental)))continue;
     const octave=m===2&&support(a,fundamental*.5)&&!support(a,fundamental)?-12:0;
     const pitch=round(69+12*log2(fundamental/440))+octave;
     const votes=candidates.filter(c=>c.slot===a.slot&&(c.j-a.j)%lag===0&&
       c.fresh.some(x=>close(x,low))&&c.fresh.some(x=>close(x,high))).length;
     const rank=strength+6*log2(votes);
     if(!best||rank>best.rank)best={at:a.at,pitch,rank,v:a.v,step:a.slot,partial:[low.hz,high.hz],strength,margin:min(low.db-max(...a.fresh.map(x=>x.db)),left.db-max(...b.fresh.map(x=>x.db))),repeat:b.at};
    }
   }
  }
  if(best)notes.push(best);
 }
 for(const n of notes){
  const octave=notes.filter(m=>m.partial.every((hz,i)=>abs(log2(hz/n.partial[i]))<.012)&&m.pitch%12===n.pitch%12);
  n.pitch=median(octave.map(m=>m.pitch));
 }
 const loud=notes.filter(n=>n.strength>=average-6&&n.margin>=-9);
 // Recover a quieter strike behind a simultaneous kick only when both
 // of its modes agree with an exposed stroke elsewhere in this line.
 return notes.filter(n=>loud.includes(n)||loud.some(m=>m.partial.every((f,i)=>abs(log2(f/n.partial[i]))<.012)))
  .map(n=>({...n,confidence:1,role:'keys',end:n.at+per*.5}));
}
export {exposedNotes};

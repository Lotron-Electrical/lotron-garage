// Estimate fundamental and formant motion directly from partials, retaining
// the octave of the voice even when the fundamental itself is masked.
const {min,max,abs,round,floor,log2}=Math;
const unit=x=>max(0,min(1,x)),stamp=t=>round(1000*t)/1000;
const avg=a=>a.reduce((s,x)=>s+x,0)/max(1,a.length);
const midi=hz=>69+12*log2(hz/440);
function series(row){
 const hz=[],level=[];
 let high=-90;
 for(const n of row){
  const h=floor(n/256)/2;
  if(h<100)continue;
  const d=n%256/2-64;
  if(h>=320&&h<3400)high=max(high,d);
  hz.push(h);level.push(d);
 }
 if(high<-24)return [];
 const best=[];
 // A syllable often excites several partials around the vocal resonances.
 // Two neighbouring upper harmonics constrain the missing fundamental.
 const db=new Float32Array(9),bins=new Float32Array(9);
 for(let i=0;i<hz.length;i++){
  if(level[i]<high-11)continue;
  for(let harmonic=2;harmonic<=4;harmonic++){
   const root=hz[i]/harmonic;
   if(root<110||root>550)continue;
   db.fill(-100);bins.fill(0);
   for(let k=0;k<hz.length;k++){
    const h=round(hz[k]/root);
    if(h<1||h>8)continue;
    const err=abs(hz[k]-root*h)/max(8,root*h*.022);
    if(err>1)continue;
    const d=level[k]-err*3;
    if(d>db[h]){db[h]=d;bins[h]=hz[k]/h}
   }
   const strength=k=>unit(1+(db[k]-high)/22);
   const a=strength(1),b=strength(2),c=strength(3),d=strength(4);
   if(!c||!(b||d))continue;
   const highBand=max(strength(5),strength(6),strength(7),strength(8));
   const core=(b+c+d)/3;
   const main=max(db[2],db[3],db[4]);
   const rich=(min(1,b+c+d-1)+min(1,2*min(c,max(b,d))))/2;
   const centre=(bins[2]*b+bins[3]*c+bins[4]*d)/(b+c+d);
   const p=midi(centre),key=round(p);
   const quality=.48*core+.16*rich+.09*highBand+.07*a+
     .20*unit(1+(main-high)/9);
   if(quality<.35||best[key]&&best[key].quality>=quality)continue;
   const vowel=unit((main-db[1]+3)/12)*unit(1+(db[3]-high)/16);
   best[key]={quality,p,vowel,rich,loud:main-high,centre,high};
  }
 }
 // If one chord could be heard as a deep subharmonic, prefer an
 // upper complete series to a coincidental alignment of several notes.
 for(const q of best)if(q&&best[round(q.p)+12]?.quality>q.quality*.66)q.quality*=.56;
 return best;
}
// A short open vowel can put its energy into the fundamental and
// upper formants, with a weak middle. Keep this weaker interpretation
// only for a demonstrably new root with several agreeing partials.
function uncovered(peaks,f){
 const stack=[];
 for(const n of peaks[f].slice(0,5)){
  const hz=floor(n/256)/2;
  if(hz<140||hz>550)continue;
  const p=round(midi(hz));
  if(stack.some(n=>n.p===p))continue;
  const level=k=>max(-80,...(peaks[k]||[]).filter(v=>abs(floor(v/256)/2-hz)<hz*.04).map(v=>v%256/2-64));
  const fresh=level(f)-max(level(f-2),level(f-3));
  if(fresh<8||level(f+1)<level(f)-10)continue;
  const orders=new Set();
  for(let j=f;j<=f+3;j++)for(const v of peaks[j]||[]){
   const h=floor(v/256)/2/hz;
   if(h>=1.9&&h<10&&abs(h-round(h))<.03*h)orders.add(round(h));
  }
  if(orders.size>=2)stack.push({p,quality:.55,vowel:.25,slide:0,rise:1,count:2,score:.65,root:true});
 }
 return stack;
}
function syllables(song,frames){
 const {rate:F,peaks}=song.voiceFeatures;
 const result=[];
 for(const [t,v] of song.impulses){
  const first=round(t*F);
  const prev=[],ahead=[];
  for(let k=max(0,first-4);k<min(first+5,frames.length);k++){
   const row=frames[k];
   for(let p=0;p<row.length;p++)if(row[p]){
    const q=row[p];
    if(k<=first-1)prev[p]=max(prev[p]||0,q.quality);
    if(k<=first)continue;
    const a=ahead[p]??(ahead[p]=[]);
    a.push(q);
   }
  }
  const candidates=[];
  ahead.forEach((row,p)=>{
   const q=row.reduce((u,s)=>s.quality>u.quality?s:u);
   const support=avg(row.map(e=>e.quality))*min(1,row.length/2);
   const quality=.55*q.quality+.45*support;
   const slide=max(...row.map(e=>e.p))-min(...row.map(e=>e.p));
   const vowel=avg(row.map(e=>e.vowel));
   const rise=unit((q.quality-(prev[p]||0))/.55);
   const motion=unit(slide/.38);
   const score=quality+.09*vowel+.09*rise+.17*motion;
   const active=quality>.615&&vowel>.19&&row.length>1&&slide>.19;
   const peak=quality>.66&&row.length>=3&&slide>.28&&q.loud>-5;
   candidates.push({at:t,p,loud:q.loud,score,quality,vowel,slide,rise,active,peak,count:row.length,v});
  });
  candidates.sort((a,b)=>b.score-a.score);
  if(candidates.length)result.push(candidates);
 }
 let index=0;
 for(let f=2;f<frames.length-2;f++){
  const at=stamp((f-.5)/F);
  while(index<result.length&&result[index][0].at<at-.05)index++;
  const near=result[index]?.[0].at<=at+.05?result[index]:null;
  for(const q of uncovered(peaks,f)){
   if(near){
    if(!near.some(m=>m.p===q.p&&m.quality>=q.quality))near.push({...q,at:near[0].at,v:near[0].v});
   }else result.splice(index,0,[{...q,at,v:.6}]);
  }
 }
 return result;
}
// Find a voice repeating with a different backing. Strong bends on the same
// syllables are anchors. A paired phrase may reinforce a buried note but
// must have independent harmonic evidence for every sung event.
function match(rows,per){
 rows=rows.filter(row=>row.some(n=>!n.root));
 if(!rows.length)return [];
 const source=rows.map(row=>row.filter(n=>!n.root&&n.quality>.40));
 const pairs=[];
 for(let n=4;n*per<rows.at(-1)[0].at;n++){
  const dt=n*per;
  let j=0;
  const events=[];
  for(let i=0;i<source.length;i++){
   const a=source[i];if(!a.length)continue;
   const target=a[0].at+dt;
   while(j<rows.length&&rows[j][0].at<target-.057)j++;
   if(j>=rows.length)break;
   const b=source[j];
   if(!b.length||b[0].at>target+.057)continue;
   let top;
   for(const p of a)for(const q of b){
    if(p.p!==q.p)continue;
    const score=(p.score+q.score)*.5;
    const active=p.active||q.active;
    const peak=(p.peak&&q.active)||(q.peak&&p.active);
    if(!top||score>top.score)top={p,q,i,j,score,active,peak,at:p.at};
   }
   if(top&&top.score>.65)events.push(top);
  }
  const anchors=events.filter(e=>e.peak);
  let end=-1;
  for(const seed of anchors){
   const near=anchors.filter(e=>e.at>=seed.at&&e.at<seed.at+per*8&&abs(seed.p.p-e.p.p)<=7);
   if(near.length<5||new Set(near.map(e=>e.p.p)).size<2)continue;
   const back=near.at(-1).at;
   if(back-seed.at<per*2)continue;
   const previous=pairs.at(-1);
   if(previous&&end>=seed.at){
    previous.end=end=max(end,back);
    previous.seeds.push(...near);
   }else{
    end=back;
    pairs.push({start:seed.at,end,dt,seeds:[...near],events});
   }
  }
 }
 return pairs;
}
function events(all,groups,per){
 for(const group of groups){
  const seeds=[...new Set(group.seeds)];
  const mid=avg(seeds.map(n=>n.p.p));
  const range=max(3,...seeds.map(n=>abs(n.p.p-mid)));
  for(const e of group.events){
   if(e.at<group.start-per*1.25||e.at>group.end+per*1.25||abs(e.p.p-mid)>range+1.5)continue;
   const scale=min(1,seeds.length/7);
   const weight=scale*(e.score+.10*e.active+.12*e.peak);
   for(const n of [e.p,e.q]){
    n.weight=(n.weight||0)+weight;
    n.support=(n.support||0)+1;
   }
  }
 }
 const result=[];
 for(const row of all){
  const n=row.filter(n=>n.support).sort((a,b)=>b.weight-a.weight)[0];
  if(!n)continue;
  const active=n.active||n.peak;
  if(n.quality<.47||n.count<2||n.support<2&&!(active||n.score>.78))continue;
  n.sung=n.quality>=.60&&n.slide>.19;
  result.push(n);
 }
 return result;
}
function articulate(notes,per){
 const lines=[];
 let run=[];
 function finish(){
  if(run.length>=7&&new Set(run.map(e=>e.p)).size>=3){
   const melodic=run.filter(n=>n.sung);
   const transitions=run.slice(1).filter((n,i)=>n.p!==run[i].p);
   const warm=run.filter(n=>n.vowel>.3);
   if(melodic.length/run.length>.25&&warm.length/run.length>.25&&transitions.length>run.length*.32){
    lines.push(...run);
   }
  }
  run=[];
 }
 // Confirm a moving line locally. Repetitive chopping of one pitch,
 // steady chords and held keys under a drum track do not qualify.
 for(let i=0;i<notes.length;i++){
  const n=notes[i];
  const near=notes.slice(max(0,i-10),i+11).filter(m=>abs(n.at-m.at)<per*1.60&&abs(n.p-m.p)<7);
  const voiced=near.filter(m=>m.sung);
  const pitches=new Set(near.map(m=>m.p));
  if(voiced.length<2||pitches.size<3||!voiced.some(m=>m.peak))continue;
  if(n.support<.52*avg(near.map(m=>m.support))&&!n.sung)continue;
  const prev=run.at(-1);
  if(prev&&n.at-prev.at>per*1.7)finish();
  else if(prev&&n.p===prev.p&&n.at-prev.at<per*.6&&n.rise<.25&&n.support<prev.support*.75)continue;
  run.push(n);
 }
 finish();
 return lines;
}
// A clear rendition can help identify another one buried under a drum
// or accompaniment. Only actual local impulses with a measured matching
// harmonic stack may participate. Never insert a note by extrapolation.
function recall(all,core,per){
 for(const q of core)q.clear=true;
 const first=all[0][0].at,last=all.at(-1)[0].at;
 for(let step=-floor((last-first)/per);step*per<=last-first;step++){
  if(abs(step)<4)continue;
  const dt=step*per;
  let j=0;
  const pairs=[];
  for(const q of core){
   const target=q.at+dt;
   if(target<first-.05)continue;
   while(j<all.length&&all[j][0].at<target-.05)j++;
   if(j>=all.length)break;
   let n;
   for(let k=j;k<all.length&&all[k][0].at<=target+.05;k++){
    const m=all[k].find(n=>n.p===q.p&&n.count>=2&&n.quality>.47);
    if(m&&(!n||m.quality>n.quality))n=m;
   }
   if(n)pairs.push(n);
  }
  for(let i=0;i<pairs.length;i++){
   const n=pairs[i];
   const near=pairs.slice(max(0,i-8),i+9).filter(m=>abs(m.at-n.at)<per*3&&abs(m.p-n.p)<7);
   if(near.length<6||new Set(near.map(m=>m.p)).size<3)continue;
   if(near.filter(m=>m.slide>.18&&m.quality>.6).length<2)continue;
   n.matches=(n.matches||0)+1;
   n.agree=(n.agree||0)+near.length;
  }
 }
 const potential=[];
 for(const row of all){
  const rank=q=>(q.agree||0)+1000*Number(Boolean(q.clear&&q.peak&&q.rise>.3))+32*q.score;
  const n=row.slice().sort((a,b)=>rank(b)-rank(a))[0];
  if(!n.clear&&!(n.matches>=2))continue;
  n.matches=n.matches||0;
  potential.push(n);
 }
 return potential.filter((n,i)=>{
  const near=potential.slice(max(0,i-24),i+25).filter(m=>abs(m.at-n.at)<per*4);
  const voice=near.filter(m=>m.clear);
  const best=max(...near.map(m=>m.matches));
  if(voice.length<3||!voice.some(m=>m.peak)){
   // A much louder backing can bury the motion of individual vowels.
   // A complete recurrent contour, not an isolated pitch, must survive.
   const contour=near.filter(m=>m.matches>=max(5,best*.55));
   if(contour.length<7||!contour.some(m=>m.peak)||new Set(contour.map(m=>m.p)).size<3)return false;
   return n.matches>=max(5,best*.5);
  }
  const support=n.matches/max(1,best);
  if(support>=.4&&n.matches>=2&&(!n.root||support>.5&&n.matches>=4)){
   if(!n.clear&&!n.root&&n.slide<.08&&n.rise<.15&&n.vowel>.24)return false;
   return true;
  }
  if(n.root)return false;
  const bracketed=voice.some(m=>m.at<n.at&&n.at-m.at<per*.65)&&voice.some(m=>m.at>n.at&&m.at-n.at<per*.65);
  if(bracketed&&n.clear&&(support>=.32||n.peak))return true;
  return n.clear&&((n.peak&&n.rise>.15)||n.matches>=best*.23&&n.p<avg(voice.map(m=>m.p)));
 });
}
// Trace the same formants through a sustain, ignoring isolated missing
// frames. A new attack always truncates the release of the previous vowel.
function release(note,next,frames,F,per){
 const start=round(note.at*F),limit=min(start+round(F*1.6*per),frames.length);
 let last=start,peak=-Infinity;
 for(let k=start;k<limit&&k/F<next;k++){
  const q=frames[k][note.p];
  if(q&&q.quality>.52&&q.loud>=-7&&q.high+q.loud>=peak-12){
   last=k;peak=max(peak,q.high+q.loud);
  }
  if(k-last>max(3,round(F*.08)))break;
 }
 return stamp(min(next,max(note.at+.105,last/F+.060)));
}
function assemble(notes,per,frames,F){
 const lines=[];
 let run=[];
 function finish(){
  const first=run.findIndex(n=>n.peak&&n.clear||n.slide>.28&&n.matches>=3);
  let i=first;
  while(i>0&&run[i].at-run[i-1].at<per*.71)i--;
  if(i>0)run=run.slice(i);
  while(run.length>1&&run[0].p!==run[1].p&&(
    run[0].rise<.15&&run[0].slide<.10||
    !run[0].clear&&run[0].slide<.17&&run[0].matches<run[1].matches*.80
   ))run.shift();
  if(first!==-1&&run.length>=6&&new Set(run.map(n=>n.p)).size>=3){
   const ns=run.map((n,j)=>({at:n.at,pitch:n.p,v:unit(n.v),end:release(n,run[j+1]?.at||Infinity,frames,F,per)}));
   lines.push({start:ns[0].at,end:ns.at(-1).end,notes:ns});
  }
  run=[];
 }
 for(const n of notes){
  const prev=run.at(-1);
  if(prev&&n.p===prev.p&&n.at-prev.at>per*.8&&n.rise<.2&&n.slide<.21&&!n.peak)continue;
  if(prev&&n.at-prev.at>per*1.37)finish();
  else if(prev&&n.p===prev.p&&n.rise<.20&&!n.peak&&(n.matches<prev.matches*.70||n.slide<.17&&n.at-prev.at>per*.35))continue;
  run.push(n);
 }
 finish();
 return lines;
}
export function vocalLines(song){
 if(!(song?.voiceFeatures?.rate>0)||!song.voiceFeatures.peaks?.length||!song.impulses?.length||!(song.per>0))return [];
 const frames=song.voiceFeatures.peaks.map(series);
 const all=syllables(song,frames);
 if(!all.length)return [];
 const groups=match(all,song.per);
 const core=articulate(events(all,groups,song.per),song.per);
 if(!core.length)return [];
 const chosen=recall(all,core,song.per);
 let cursor=0;
 for(const n of chosen){
  while(cursor<song.notes?.length&&song.notes[cursor][0]<n.at-.045)cursor++;
  const a=song.notes?.[cursor];
  if(a&&a[2]===n.p%12&&a[0]<=n.at+.016)n.at=stamp(a[0]);
 }
 const lines=assemble(chosen,song.per,frames,song.voiceFeatures.rate);
 for(let i=1;i<lines.length;i++){
  const prev=lines[i-1];
  if(prev.end>lines[i].start)prev.end=prev.notes.at(-1).end=lines[i].start;
 }
 return lines;
}

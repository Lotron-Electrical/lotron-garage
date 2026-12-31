// Car edit: the camera cuts, surges, tilts and flashes to the music (Lloyd 2027-01-01 "cool edit moves, angles and effects like this
// to the music. Make sure you understand the link between the music and the visuals").
// The rules come from the 13 reels he sent, measured move by move against their own sound:
//   cut      on a strong hit, one, two or half a beat apart        58 % on a strong hit, 35 % by chance
//   flash    in the first frames after a cut, never by itself      92 % beside a cut, 39 % by chance
//   blur     a smear inside a shot, on a strong hit                56 % on a strong hit, 34 % by chance
//   shape    a wide shot held up to the drop, a run of even one-beat close-ups from the drop, then a long shot that surges
//   black    beside a cut                                      68 % beside a cut, 33 % by chance: half a beat before a drop, a blink before a run
// Zooms, whips, ramps and tilts had no sound of their own in the reels (31 to 41 % on a hit, 33 to 39 % by chance). Here they ride the hits above:
// a whip or a spin carries the last close-up of a run into the long shot, and its fastest moment is the cut.
// Nothing runs on a timer: a beat with no hit under it gets no cut. Everything is a function of the song's time, so a seek lands right.

export const STRONG=.6;                    // of the loud hits round it (their 90th percentile), as the reels were scored
const WEIGHT={kick:1,snare:.9,'synth-A':.55,bass:.4,hat:.3};
const LOUD={drop:1,peak:1,groove:1};
const PHRASE={peak:[1,1,1,1,4,.5,.5,.5,.5,2,4],drop:[1,1,1,1,4],groove:[2,2,4,1,1,1,1,4],calm:[8],build:[8]};
export const FLASH_GAP=.5;                 // at most two flashes a second, under the three that photosensitivity rules allow
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),smooth=x=>{x=clamp(x);return x*x*(3-2*x)};

// every sound that lands together is one hit, as loud as its parts
export function hitsOf(sheet){
 const all=[];
 for(const e of sheet.elements)for(const v of e.events)all.push([v[0],(WEIGHT[e.id]??.4)*(v[3]??1),e.id]);
 all.sort((a,b)=>a[0]-b[0]);
 const out=[];
 for(const [t,s,id] of all){
  const h=out.at(-1);
  if(h&&t-h.t<.045){h.sum+=s;if(s>h.top){h.top=s;h.t=t}h.ids.add(id)}
  else out.push({t,sum:s,top:s,ids:new Set([id])});
 }
 // its loudest part, and a third of what lands with it: a kick alone is still a strong hit in a song that doubles some of them
 for(const h of out)h.s=h.top+.35*(h.sum-h.top);
 // loud is judged against the 15 s round it, as in the reels, but never against a stretch of near silence
 const p90=a=>a.sort((x,y)=>x-y)[Math.floor(a.length*.9)]||1,all90=p90(out.map(h=>h.s));
 let i=0,j=0;
 return out.map(h=>{
  while(out[i].t<h.t-7.5)i++;
  while(j<out.length&&out[j].t<=h.t+7.5)j++;
  return {t:h.t,s:Math.min(1,h.s/Math.max(.4*all90,p90(out.slice(i,j).map(x=>x.s)))),kick:h.ids.has('kick')};
 });
}
function beatsOf(sheet){
 const out=[];
 sheet.bars.forEach((b,i)=>{
  const n=sheet.bars[i+1]??b+4*sheet.per,step=Math.abs(n-b-4*sheet.per)<sheet.per?(n-b)/4:sheet.per;
  for(let k=0;k<4;k++)out.push(b+k*step);
 });
 return out;
}
const lower=(a,t,key=x=>x)=>{let i=0,j=a.length;while(i<j){const m=i+j>>1;if(key(a[m])<t)i=m+1;else j=m}return i};
// the strongest hit within w of t, or none
function hitNear(hits,t,w,min){
 let best=null;
 for(let i=lower(hits,t-w,h=>h.t);i<hits.length&&hits[i].t<=t+w;i++)if(hits[i].s>=min&&(!best||hits[i].s>best.s))best=hits[i];
 return best;
}
const kindOf=s=>s.peak?'peak':['drop','groove'].includes(s.role)?s.role:'calm';

// the surges inside a shot: its strong hits, the strongest first, a beat apart, clear of both ends
function surges(hits,a,b,per,max){
 const pool=[];
 for(let i=lower(hits,a+.45*per,h=>h.t);i<hits.length&&hits[i].t<b-.35*per;i++)if(hits[i].s>=STRONG)pool.push(hits[i]);
 pool.sort((x,y)=>y.s-x.s||x.t-y.t);
 const out=[];
 for(const h of pool){if(out.length>=max)break;if(out.every(o=>Math.abs(o.t-h.t)>=.95*per))out.push(h)}
 return out.sort((x,y)=>x.t-y.t);
}
function finish(plan,i){
 const s=plan.shots[i],beats=(s.t1-s.t0)/plan.per;
 s.close=beats<1.6;
 s.surge=s.close?[]:surges(plan.hits,s.t0,s.t1,plan.per,beats<3?1:beats<6?2:4);
 return s;
}

export function planEdit(sheet,song={}){
 const hits=hitsOf(sheet),grid=beatsOf(sheet),per=sheet.per,shots=[],dark=[];
 const sections=sheet.sections,drops=[];
 let n=0;
 sections.forEach((sec,si)=>{
  const next=sections[si+1],kind=kindOf(sec),loud=!!LOUD[kind],into=!loud&&next&&LOUD[kindOf(next)];
  const phrase=PHRASE[into?'build':kind],min=loud?STRONG:.3,end=sec.t1-.3*per;
  const arrives=loud&&(si===0||!LOUD[kindOf(sections[si-1])]);
  // the section opens on its own first hit; with none in it, the shot before carries on
  const open=hitNear(hits,sec.t0,.5*per,min)??hits.slice(lower(hits,sec.t0,h=>h.t)).find(h=>h.s>=min);
  if(!open||open.t>=end)return;
  const cut=(h,first)=>{
   if(shots.length&&h.t-shots.at(-1).t0<.3*per)return false;
   shots.push({t0:h.t,t1:sheet.dur,s:h.s,kind,first,arrive:first&&arrives,n:n++});return true;
  };
  if(cut(open,true)&&arrives&&shots.length>1){drops.push(open.t);dark.push([open.t-.5*per,open.t])}
  let k=0,at=lower(grid,open.t+.5*per)-1;     // the beat this shot started on
  const time=q=>{const i=Math.floor(q);return i>=0&&i+1<grid.length?grid[i]+(q-i)*(grid[i+1]-grid[i]):Infinity};
  for(;;){
   // the beat the phrase asks for; with no hit there, the next beat (or half beat, in a half beat run) that has one
   const want=phrase[k%phrase.length],step=want<1?.5:1;
   let q=step*Math.ceil((at+want)/step-.01),hit=null;
   for(;time(q)<end;q+=step){
    hit=hitNear(hits,time(q),Math.min(.09,.16*per),arrives&&k<4?.35:min);     // the run off a drop takes any clear hit
    if(hit&&hit.t>shots.at(-1).t0+.3*per)break;
    hit=null;
   }
   if(!hit)break;
   at=q;k++;cut(hit,false);
  }
 });
 if(!shots.length)shots.push({t0:0,t1:sheet.dur,s:.5,kind:'calm',first:true,n:0});
 shots[0].t0=Math.min(shots[0].t0,0);
 for(let i=0;i+1<shots.length;i++)shots[i].t1=shots[i+1].t0;
 for(const [a,b] of song.silences||[])if(b<sheet.dur-1)dark.push([a,Math.min(b,a+.8)]);
 const plan={per,hits,shots,dark,drops,dur:sheet.dur,live:false};
 shots.forEach((_,i)=>finish(plan,i));
 flashes(plan);
 return plan;
}
// a flash sits on a cut: the drop, a loud part's first shot, and the first shot of a run of close-ups, which a blink of black sets off.
// the long shot after a run comes in on a whip, the next one on a spin
function flashes(plan){
 let last=-9,turns=0;
 plan.shots.forEach((s,i)=>{
  const p=plan.shots[i-1],run=s.close&&p&&!p.close;
  const f=s.arrive&&i?1:s.first&&LOUD[s.kind]&&i?.6:run&&LOUD[s.kind]?.42*s.s:0;
  s.flash=f&&s.t0-last>=FLASH_GAP?f:0;
  if(s.flash)last=s.t0;
  if(run&&s.flash&&!s.first&&s.t0-p.t0>.3){s.blink=true;plan.dark.push([s.t0-.085,s.t0])}
  if(p&&p.close&&!s.close&&LOUD[s.kind])s.whip=turns++%2?'spin':'whip';
 });
}

// ---- which angle each shot takes: close-ups walk round the car, long shots alternate, no angle twice running
export function castShots(plan,closes,wides){
 let c=0,w=0;
 for(const s of plan.shots)castOne(s,s.close&&closes.length||!wides.length?closes:wides,s.close?c++:w++);
 return plan;
}
function castOne(s,list,i){s.angle=list.length?list[i%list.length]:-1}

// ---- the picture at time t
const REST={i:-1,p:0,punch:0,roll:0,shake:0,flash:0,dark:0,surge:0,whip:0,spin:0};
export function editAt(plan,t,calm=false){
 const i=Math.max(0,lower(plan.shots,t+1e-6,s=>s.t0)-1),s=plan.shots[i];
 if(!s)return REST;
 const T=Math.max(.05,s.t1-s.t0),a=Math.max(0,t-s.t0),x=clamp(a/T);
 // progress along the shot: a steady drift, a push off the cut that dies away, and a surge that is fastest exactly on its hit
 const wide=.3,ks=s.surge.reduce((q,h)=>q+.35+h.s,0),kc=s.close?.5:.18;
 let p=kc*(1-Math.exp(-a/.2)),v=0;
 // live, neither the shot's end nor its next surge is known: each adds its own share, so nothing already drawn moves
 const share=h=>plan.live?.3*(.35+h.s):.75*(.35+h.s)/ks;
 for(const h of s.surge){const q=(t-h.t)/wide+(plan.live?0:.5);p+=share(h)*smooth(q);if(q>0&&q<1)v=Math.max(v,h.s*4*q*(1-q))}
 if(plan.live)p=1-Math.exp(-1.2*(p+.35*(1-Math.exp(-a/Math.max(.3,s.want*.5)))));
 else p=(p+.35*x)/(.35+kc+(ks?.75:0));
 const loud=LOUD[s.kind];let punch=0,shake=0;
 if(loud&&!calm){
  let j=lower(plan.hits,t+1e-6,h=>h.t)-1;
  for(let c=0;j>=0&&c<3;j--,c++){const h=plan.hits[j],d=t-h.t;if(d>.7)break;if(h.s<STRONG||!h.kick)continue;punch=Math.max(punch,h.s*Math.exp(-d/.13));if(h.s>=.97&&s.kind==='peak')shake=Math.max(shake,.35*Math.exp(-d/.16))}
  if(s.arrive)shake=Math.max(shake,Math.exp(-a/.38));
 }
 // a turn: it winds up in the last frames of one shot and settles in the first of the next, going the same way
 const next=plan.shots[i+1],turn={whip:0,spin:0};
 if(!calm){
  if(s.whip)turn[s.whip]=-Math.exp(-a/.055);
  if(next&&next.whip){const q=clamp((t-s.t1)/Math.min(.14,.4*T)+1);if(q)turn[next.whip]=q*q*q}
 }
 let dark=0;for(const [d0,d1] of plan.dark)if(t>=d0&&t<d1)dark=Math.max(dark,Math.min(1,(t-d0)/.09));
 return {i,p,punch,shake,surge:calm?0:v,roll:1-smooth(a/Math.min(T,2.4)),flash:calm?0:s.flash*Math.exp(-a/.085),dark:calm?0:dark,...turn};
}

// ---- live sound (the microphone, this device, the loop mixer): the same rules with no look ahead. bins = dB per FFT bin
export function liveEdit(closes,wides){
 const plan={per:.5,hits:[],shots:[],dark:[],drops:[],dur:1e9,live:true};
 let prev=null,flux=[],last=-9,lastFlash=-9,k=0,c=0,w=0,turns=0,fast=0,slow=0,quiet=-9,peak=1e-6;
 function open(t,s,kind,first,arrive){
  const p=plan.shots.at(-1),want=PHRASE[kind][k++%PHRASE[kind].length];
  if(p)p.t1=t;
  const q={t0:t,t1:t+want*plan.per,s,kind,first,arrive,n:plan.shots.length,want,surge:[],close:want<1.6,flash:0};
  const f=arrive?1:first&&LOUD[kind]?.6:q.close&&p&&!p.close?.42*s:0;
  if(f&&t-lastFlash>=FLASH_GAP){q.flash=f;lastFlash=t}
  if(p&&p.close&&!q.close&&LOUD[kind])q.whip=turns++%2?'spin':'whip';
  castOne(q,q.close&&closes.length||!wides.length?closes:wides,q.close?c++:w++);
  plan.shots.push(q);if(plan.shots.length>64)plan.shots.shift();
 }
 function hear(t,dt,bins,hz,per){
  if(per>.25&&per<1)plan.per=per;
  if(!prev||prev.length!==bins.length)prev=new Float32Array(bins.length);
  let low=0,high=0,level=0;
  for(let i=1;i<bins.length;i++){const f=i*hz;if(f>9000)break;const a=bins[i]>-120?10**(bins[i]/20):0,d=Math.max(0,a-prev[i]);prev[i]=a;level+=a;if(f<150)low+=d;else if(f>2000)high+=d}
  const x=2*low+high;flux.push(x);if(flux.length>50)flux.shift();
  const mean=flux.reduce((a,b)=>a+b,0)/flux.length;peak=Math.max(x,peak*(1-.08*dt),1e-6);
  fast+=(level-fast)*Math.min(1,dt/.5);slow+=(level-slow)*Math.min(1,dt/(slow?9:.5));
  if(fast<.55*slow)quiet=t;
  if(!plan.shots.length)open(t,.5,'calm',true,false);
  if(x>1.7*mean&&x>.12*peak&&t-last>.14){
   last=t;const h={t,s:Math.min(1,x/(.8*peak)),kick:low>.35*high};
   plan.hits.push(h);if(plan.hits.length>64)plan.hits.shift();
   const s=plan.shots.at(-1),kind=fast>1.25*slow?'drop':fast>.7*slow?'groove':'calm',arrive=kind!=='calm'&&t-quiet<1.2&&s.kind==='calm'&&h.s>=STRONG;
   if(arrive){k=0;plan.drops.push(t);open(t,h.s,'drop',true,true)}
   else if(h.s>=(kind==='calm'?.3:STRONG)&&t-s.t0>=(s.want-.15)*plan.per)open(t,h.s,kind,kind!==s.kind,false);
   else if(h.s>=STRONG&&!s.close&&t-s.t0>.45*plan.per&&t-(s.surge.at(-1)?.t??-9)>.95*plan.per)s.surge.push(h);
  }
  const s=plan.shots.at(-1);if(t>s.t1-.3*plan.per)s.t1=t+.5*plan.per;     // no hit yet: the shot carries on
 }
 return {plan,hear};
}

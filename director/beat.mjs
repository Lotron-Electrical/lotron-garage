// Hears the beat, learns what repeats and says what comes next (Lloyd 2026-12-19: "identify the patterns in the music and
// predict them"). A light started when a drum is heard is already late: the sound has been through the capture path, the
// detector and the screen. So every repeating strike is called ahead of time, at the moment that puts its light on the sound.
//
//   tempo      autocorrelation of the onset strength over the last 12 s, then a line fitted through the real strikes
//   patterns   per instrument, which past distance (a beat, a bar, 2, 4, 8 bars) has been predicting its strikes
//   bars       rhythms already heard, recalled as soon as one of their strikes comes back
//   sections   intro, groove, build, drop, break; how long each one ran, so the next change is expected
//
// Evidence rules: nothing is called until its pattern has proved itself, one miss stops that instrument until it is heard
// again, and a strike that was called is not played twice. Plain arithmetic on one 11.6 ms hop.
const {max,min,round,floor,abs,exp,log2,sqrt}=Math;
const SIZE=1024,mod=(a,n)=>((a%n)+n)%n;          // slots kept: 64 bars of sixteenths
const COMB=[[.5,.4],[1,1],[2,1],[3,.6],[4,1.1],[6,.5],[8,1]];   // beats, weight
const SOFT=.03,DULL=.08;                         // share of this track's loudest clicks
const PERIODS=[1,2,4,8,12,16,24,32,48,64,128];   // sixteenths
const LANES=4,KICK=0,SNARE=1,HAT=2,NOTE=3;

export function predictor(dt,{lead=0}={}){
 const N=round(12/dt),nov=new Float32Array(N),maxLag=min(N-1,round(7.3/dt)),ac=new Float32Array(maxLag+2);
 let n,grid,votes,cand,lastFit,lastTempo,strikes,k0;
 // slot memory: strength, offset inside the slot (swing, triplets), pitch; `tag` says which slot a cell holds
 const vel=new Float32Array(SIZE*LANES),off=new Float32Array(SIZE*LANES),pitch=new Int16Array(SIZE),tag=new Int32Array(SIZE);
 const shown=new Uint8Array(SIZE*LANES),called=new Uint8Array(SIZE*LANES);
 const match=new Float32Array(PERIODS.length*LANES),total=new Float32Array(PERIODS.length*LANES);
 const asleep=new Uint8Array(LANES),downs=new Float32Array(16),heard=new Float32Array(16*2);
 let library,scored,asked,bar,song,profile,stats,lastKick,gap,depth=0,crack=0,click=0,open1=null;
 function forget(){
  vel.fill(0);off.fill(0);pitch.fill(0);tag.fill(-1);shown.fill(0);called.fill(0);match.fill(0);total.fill(0);
  asleep.fill(1);downs.fill(0);heard.fill(0);library=[];scored=asked=k0=-1;bar=0;lastKick=-1e9;gap=8;
  profile={low:0,drive:0,hops:0};
  song={kind:'intro',from:null,lengths:{},bars:[],rise:0,last:null};
 }
 function reset(){
  n=0;depth=crack=click=0;open1=null;nov.fill(0);grid=null;votes=0;cand=0;lastFit=lastTempo=-9;strikes=[];
  stats={called:0,right:0,wrong:0,surprise:0};forget();
 }
 reset();
 const cell=k=>mod(k,SIZE),at=k=>grid.t0+k*grid.s;
 function open(k){const c=cell(k);if(tag[c]!==k){tag[c]=k;pitch[c]=0;
  for(let l=0;l<LANES;l++){const i=c*LANES+l;vel[i]=off[i]=shown[i]=called[i]=0}}return c}
 const get=(k,l)=>{const c=cell(k);return k>=0&&tag[c]===k?vel[c*LANES+l]:0};

 // ---- tempo -------------------------------------------------------------------------------------------------------
 function tempo(){
  const have=min(n,N);if(have<round(3/dt))return 0;
  let mean=0;for(let i=0;i<have;i++)mean+=nov[mod(n-1-i,N)];mean/=have;
  const top=min(maxLag,floor(have*.62)),x=tempo.x??=new Float32Array(N);
  for(let i=0;i<have;i++)x[i]=nov[mod(n-have+i,N)]-mean;
  for(let L=0;L<=top;L++){let s=0;for(let i=L;i<have;i++)s+=x[i]*x[i-L];ac[L]=s/(have-L)}
  if(ac[0]<=1e-9)return 0;
  // A beat repeats at every multiple of itself. Try each tempo in fine steps against one to eight beats at once.
  const read=x=>{const a=floor(x);return a+1>top?null:ac[a]+(ac[a+1]-ac[a])*(x-a)};
  const fits=L=>{
   let s=0,w=0;
   for(const [m,g] of COMB){const v=read(L*m);if(v!=null){s+=g*v;w+=g}}
   return s/w*exp(-.9*log2(60/(L*dt)/122)**2)};
  // The strongest few, then the strikes themselves decide: on the right tempo they fall on its sixteenths.
  const found=[];let p2=0,p1=0;
  for(let L=.3/dt;L<=.92/dt;L*=1.003){const s=fits(L);if(p1>p2&&p1>=s&&p1>0)found.push([p1,L/1.003]);p2=p1;p1=s}
  found.sort((a,b)=>b[0]-a[0]);found.length=min(found.length,7);
  if(!found.length||found[0][0]<.05*ac[0])return 0;
  const judge=(L,s)=>{const [c,per]=tight(L*dt);return [s*(.15+c),per]};
  let best=0,per=0;
  for(const [s,L] of found){const [v,p]=judge(L,s);if(v>best){best=v;per=p}}
  if(!grid&&tight(per)[0]<.42)return 0;                // noise and loose chatter have no beat to lock to
  if(grid){                                            // the tempo already held gives way only to a clearly better one
   const L=4*grid.s/dt,[v,p]=judge(L,max(fits(L),fits(L*1.004),fits(L/1.004)));
   if(v>.5*best)per=p;
  }
  return per;
 }
 // How well the strikes sit on the sixteenths of a period, and the exact period near it where they sit best.
 function tight(per){
  let best=-1,at=per;const t=strikes.at(-1)?.t??0;
  for(let q=-4;q<=4;q++){
   const p=per*(1+q*.0011),w=8*Math.PI/p;let re=0,im=0,g=0;
   for(const h of strikes){if(h.l===NOTE||h.t<t-9)continue;const v=h.v*exp((h.t-t)/6);re+=v*Math.cos(w*(h.t-t));im+=v*Math.sin(w*(h.t-t));g+=v}
   const c=g?sqrt(re*re+im*im)/g:0;if(c>best){best=c;at=p}
  }
  return [best,at];
 }
 // A period alone says nothing about where the sixteenths fall. Take that from the strikes themselves.
 function lock(per,t){
  const s=per/4,w=2*Math.PI/s;let re=0,im=0;
  for(const h of strikes){const g=h.v*(h.l===HAT?.6:h.l===NOTE?.3:1)*exp((h.t-t)/5);re+=g*Math.cos(w*(h.t-t));im+=g*Math.sin(w*(h.t-t))}
  if(!re&&!im)return;
  const t1=t+Math.atan2(im,re)/w,old=grid;
  const keep=song,lib=library;
  forget();
  grid={s,t0:t1-floor((t1-(strikes[0]?.t??t)+4*per)/s)*s};
  if(old&&keep.last){song=keep;song.from=song.anchor=song.held=null}   // slots are counted afresh
  if(old&&abs(old.s/s-1)<.03)library=lib;
  scored=asked=round((t-grid.t0)/s)-1;k0=scored;
  for(const h of strikes){const k=write(h);if(h.l===KICK&&k>=0)lastKick=k}
  if(lastKick<0)lastKick=scored;
  if(song.last){song.from=scored;song.realign=true}
  for(let k=max(0,scored-160);k<=scored;k++)score(k);
 }
 function write(h){
  const k=round((h.t-grid.t0)/grid.s);if(k<0)return -1;
  const c=open(k),i=c*LANES+h.l;
  if(h.v>=vel[i]){vel[i]=h.v;off[i]=h.t-at(k);if(h.l===NOTE)pitch[c]=h.p}
  return k;
 }
 function fit(t){
  // weighted line through the strikes on the beat: period and phase together, recent ones count most
  let S=0,X=0,Y=0,XX=0,XY=0;const ref=round((t-grid.t0)/grid.s);
  for(const h of strikes){
   const k=round((h.t-grid.t0)/grid.s),e=h.t-at(k);
   if(abs(e)>.3*grid.s)continue;
   const place=(k-bar)%4===0?1:(k-bar)%2===0?.6:.3,g=h.v*place*(h.l===HAT?.4:h.l===NOTE?.12:1)*exp((h.t-t)/6),x=k-ref;
   S+=g;X+=g*x;Y+=g*e;XX+=g*x*x;XY+=g*x*e;
  }
  if(S<1.5)return;
  const den=S*XX-X*X;let b=den>1e-6*S*S?(S*XY-X*Y)/(den+40*S):0;
  b=max(-.004*grid.s,min(.004*grid.s,b));
  const a=(Y-b*X)/S;
  grid.t0+=.6*a-ref*.6*b;grid.s+=.6*b;
 }

 // ---- patterns ----------------------------------------------------------------------------------------------------
 // Judge every distance on a finished slot: did the strike that far back say what happened here?
 function score(k){
  const c=open(k);
  for(let l=0;l<LANES;l++){
   const now=vel[c*LANES+l]>0;
   for(let j=0;j<PERIODS.length;j++){
    const P=PERIODS[j],i=j*LANES+l;if(k-P<0)continue;
    const before=get(k-P,l)>0;if(!now&&!before)continue;
    const keep=P<8?.82:.93,same=now&&before&&(l!==NOTE||abs(pitch[c]-pitch[cell(k-P)])<1);
    total[i]=total[i]*keep+1;match[i]=match[i]*keep+(same?1:0);
   }
  }
 }
 const result=[0,0,0,0];                              // chance, strength, offset, pitch
 function expect(k,l){
  let w=0,p=0,v=0,o=0,q=0,g=0;
  for(let j=0;j<PERIODS.length;j++){
   const P=PERIODS[j],i=j*LANES+l,F=match[i]/max(1,total[i]);
   if(total[i]<(l===NOTE?3.6:2.4)||F<.62)continue;
   const a=F**8*min(1,total[i]/5);w+=a;
   let z=0,y=0;
   for(let m=1,f=1;m<=3&&k-m*P>=0;m++,f*=.45){z+=f;const b=get(k-m*P,l);
    if(b){y+=f;const i2=cell(k-m*P)*LANES+l;v+=a*f*b;o+=a*f*off[i2];g+=a*f;if(m===1&&a>q){q=a;result[3]=pitch[cell(k-P)]}}}
   p+=a*y/max(z,1e-9);
  }
  result[0]=w?p/w:0;result[1]=g?v/g:0;result[2]=g?o/g:0;
  if(l!==NOTE&&result[0]<.6)recall(k,l);
  return result;
 }
 // A rhythm heard before comes back. One of its strikes in the right place, and none out of place, brings back the rest.
 function recall(k,l){
  if(!library.length)return;
  const s=mod(k-bar,16),start=k-s;let best=null,most=0;
  for(const e of library){
   let good=0,bad=0;
   // count back through this bar, and the last half of the one before when this one is young
   for(let j=max(start-(s<4?8:0),0);j<k;j++)for(const m of [KICK,SNARE]){
    const a=get(j,m)>0,b=e.v[mod(j-bar,16)*3+m]>0;
    if(a&&b)good++;else if(a)bad++;else if(b&&j<=scored)bad+=.8}
   const value=good-1.6*bad+min(.5,e.n*.05);
   if(good&&value>most){most=value;best=e}
  }
  if(best&&best.v[s*3+l]>0&&most>=.9){result[0]=.7;result[1]=best.v[s*3+l];result[2]=best.o[s*3+l]}
 }
 function remember(start){
  const v=new Float32Array(48),o=new Float32Array(48);let hits=0,kicks=0;
  for(let s=0;s<16;s++)for(let l=0;l<3;l++){const c=cell(start+s);if(tag[c]!==start+s)continue;
   const x=vel[c*LANES+l];v[s*3+l]=x;o[s*3+l]=off[c*LANES+l];if(x&&l<2)hits++;if(x&&!l)kicks++}
  if(hits<2||!kicks)return;
  for(const e of library){let same=0,all=0;
   for(let i=0;i<48;i++)if(i%3<2){const a=v[i]>0,b=e.v[i]>0;if(a||b)all++;if(a&&b)same++}
   if(same/all>.82){e.n++;for(let i=0;i<48;i++){if(v[i])e.o[i]+=.3*(o[i]-e.o[i]);if(i%3===2||v[i]&&!e.v[i]&&e.n<3)e.v[i]=v[i]}return}}
  library.unshift({v,o,n:1});if(library.length>8)library.pop();
 }

 // ---- bars and sections -------------------------------------------------------------------------------------------
 function downbeat(){
  let best=bar,most=-1e9;
  for(let o=0;o<16;o++){
   const K=i=>heard[mod(o+i,16)*2],S=i=>heard[mod(o+i,16)*2+1];
   const v=K(0)+.45*K(8)+.8*(S(4)+S(12))-1.1*S(0)-.7*S(8)-.5*(S(2)+S(6)+S(10)+S(14))+downs[o]+(o===mod(bar,16)?.35:0);
   if(v>most){most=v;best=o}
  }
  bar=best;
 }
 // Sections run in fours and eights from the last place the kick came in or left.
 const line4=k=>max(song.anchor??0,(song.anchor??bar)+64*round((k-(song.anchor??bar))/64));
 function enter(kind,k){
  // A bar or two without the kick is a fill, not a breakdown: the section before it carries on.
  if(kind==='groove'&&song.kind==='break'&&song.held&&k-song.from<=32){
   const h=song.held;song.kind=h.kind;song.from=h.from;song.anchor=h.anchor;song.count=h.count;song.held=null;return}
  song.held=kind==='break'?{kind:song.kind,from:song.from,anchor:song.anchor,count:song.count}:null;
  song.realign=song.missed=song.armed=false;
  if(kind!=='build')song.anchor=k;
  if(song.from!=null){const len=round((k-song.from)/16);if(len>0)song.lengths[song.kind]=len}
  song.last=song.kind;song.kind=kind;song.from=k;song.count=(song.count??0)+1;
 }
 function due(){                                      // where this section is expected to end
  if(song.from==null||!grid)return null;
  const len=song.lengths[song.kind]??0,gone=(scored-song.from)/16;
  if(song.kind==='build'){const a=song.anchor??song.from;return a+128*max(1,Math.ceil((scored-4-a)/128))}
  if(len>=2&&gone<len+.5)return song.from+16*len;
  return song.from+16*8*max(1,Math.ceil((gone-.5)/8));
 }
 function barDone(start){
  let k=0,s=0,h=0,m=0;
  for(let i=0;i<16;i++){k+=get(start+i,KICK)>0;s+=get(start+i,SNARE)>0;h+=get(start+i,HAT)>0;m+=get(start+i,NOTE)>0}
  const d=max(1,profile.hops),b={k,s,h,m,low:profile.low/d,drive:profile.drive/d};
  profile.low=profile.drive=profile.hops=0;
  if(song.realign){song.from=start;song.realign=false}   // after a change of tempo, count from a bar line
  song.bars.push(b);if(song.bars.length>32)song.bars.shift();
  remember(start);
  for(let i=0;i<16;i++){heard[i*2]*=.86;heard[i*2+1]*=.86;downs[i]*=.97}
  for(let i=0;i<16;i++){heard[mod(start+i,16)*2]+=get(start+i,KICK)*.5;heard[mod(start+i,16)*2+1]+=get(start+i,SNARE)*.5}
  const B=song.bars,busy=q=>q.s*1.5+q.h*.5;
  const running=start+16-lastKick<=gap+4,playing=['groove','drop'].includes(song.kind);
  if(running&&(playing||k>=2&&k<=8)){                                      // a kick pattern is running
   if(!playing)enter(song.kind==='build'?'drop':'groove',start);
   song.rise=0;
  }else if(k<2||!running){
   if(playing)enter('break',start);
   else if(song.from==null)song.from=start;
   const a=B.at(-1),z=B.at(-3)??a;
   // Loudness counts only with a roll under it: `drive` is measured against the recent past, so it creeps up in any quiet passage.
   const climbing=busy(a)>busy(z)+.8||a.s>=2&&a.drive>z.drive*1.12&&a.drive>.2||a.s>=6;
   song.rise=max(0,min(1,song.rise+(climbing?.3:-.18)));
   if(song.kind!=='build'&&B.length>=5&&song.rise>=.55)enter('build',line4(start-32));
  }
  downbeat();
 }

 // ---- one hop -----------------------------------------------------------------------------------------------------
 // Returns true for each strike that has already been lit, so the caller plays only the surprises.
 const lit=[],fresh=[];                               // fresh: what was heard this hop, under its settled name
 function feed(input){
  const {t,flux=0,edge,hits,note,attack,low=0,drive=0,audible}=input;
  nov[n%N]=audible?flux:0;n++;lit.length=fresh.length=0;
  if(!audible){                                        // silence is a miss too: every call that nothing answers puts its instrument to sleep
   if(open1&&t-open1.t>=.05)settle();
   catchUp(t);return lit;
  }
  profile.low+=low;profile.drive+=drive;profile.hops++;
  if(open1&&edge)for(let j=0;j<6;j++)open1.edge[j]=max(open1.edge[j],edge[j]);
  for(const [l,v] of hits)lit.push(hit(t,l,v,edge));
  if(open1&&t-open1.t>=.05)settle();
  if(note&&attack!=null)lit.note=strike({t:attack+dt,l:NOTE,v:note[1],p:note[0]});else lit.note=false;
  while(strikes.length&&strikes[0].t<t-12)strikes.shift();
  if(t-lastTempo>.5){
   lastTempo=t;
   const per=tempo();
   if(per){
    const r=grid?4*grid.s/per:0,same=[.5,1,2].some(m=>abs(r/m-1)<.008);
    if(!grid){if(abs(per/cand-1)<.03||n*dt>6&&strikes.length>8)lock(per,t);cand=per}
    else if(same)votes=0;
    else{votes=abs(per/cand-1)<.015?votes+1:1;cand=per;if(votes>=6){votes=0;lock(per,t)}}
   }
  }
  if(grid&&t-lastFit>.25){lastFit=t;fit(t)}
  catchUp(t);
  return lit;
 }
 function catchUp(t){if(grid)while(at(scored+1)+max(.085,.5*grid.s)<t)finish(++scored)}
 // One attack is one drum sound, however many times its parts trip the detector: a kick clicks first and thumps 35 ms later.
 // The light goes by the first trip. What it was is settled 50 ms on, from the whole attack, and that is what is remembered.
 function hit(t,l,v,edge){
  if(open1&&t-open1.t<.055){
   open1.v=max(open1.v,v);
   if(open1.lit||l===HAT||open1.drum&&!open1.soft)return true;
   open1.soft=false;
   open1.drum=true;return false;
  }
  if(open1)settle();
  open1={t,l,v,edge:Float32Array.from(edge??[l===KICK?1:0,l===HAT?0:1,0,0,l===SNARE?1:0,1]),drum:l<2,lit:false,called:false};
  if(!grid)return false;
  // called already? the nearest slot, or the one either side of it
  const k=round((t-grid.t0)/grid.s);
  for(const j of [k,k-1,k+1]){const c=cell(j);if(tag[c]!==j)continue;
   for(let m=0;m<3;m++){const i=c*LANES+m;
    if(called[i]===1&&abs(at(j)+off[i]-t)<.07){called[i]=2;stats.right++;open1.lit=true}}
   if(open1.lit)break}
  // Bass and synth notes trip the detector too. A drum has a click; a note without one gets no flash of its own.
  if(!open1.lit&&edge&&Math.hypot(edge[4],edge[5])<SOFT*click&&edge[0]<.5*depth)return open1.soft=true;
  if(!open1.lit){stats.surprise++;if(k>=0)shown[open(k)*LANES+l]=1}
  return open1.lit;
 }
 function settle(){
  const a=open1,[sub,body,,,snap,air]=a.edge,all=Math.hypot(...a.edge);open1=null;
  // As deep as this track's kicks, and deeper than a snare's body. With no kick playing a snare's thump can look like one.
  const tick=Math.hypot(snap,air);
  click=tick>click?click+.4*(tick-click):click*.97;
  if(tick<DULL*click&&sub<.6*depth)return;
  const kick=sub>.22*body&&sub>.3*depth&&sub>.2*all;
  if(kick){depth+=(sub>depth?.5:.08)*(sub-depth);
   if(snap>1.35*crack&&crack)strike({t:a.t,l:SNARE,v:a.v});
   crack=!crack||snap<crack?snap:crack*1.01;
   strike({t:a.t,l:KICK,v:a.v})}
  else strike({t:a.t,l:snap>.45*air&&body>.4*air?SNARE:HAT,v:a.v});
 }
 function strike(h){
  strikes.push(h);fresh.push(h);
  if(!grid)return false;
  const k=write(h),c=cell(k);if(k<0)return false;
  asleep[h.l]=0;
  if(h.l===KICK){
   if(k-lastKick>=24&&h.v>.5)downs[mod(k,16)]+=2.5,downbeat();   // the kick coming back marks the one
   const line=j=>j-mod(j-bar+8,16)+8,build=song.kind==='build';
   if(build&&abs(k-line(k))<=1&&abs(line(k)-due())<=1&&h.v>.5)enter('drop',line(k));
   else if(!['groove','drop'].includes(song.kind)&&k-lastKick>=3&&k-lastKick<=8&&h.v>.5)enter(build?'drop':'groove',line(lastKick));
   if(k-lastKick<=32)gap=max(gap*.9,k-lastKick);
   lastKick=k;
  }
  for(const j of [k,k-1,k+1]){const q=cell(j);if(tag[q]!==j)continue;
   const i=q*LANES+h.l;
   if(h.l===NOTE){if(called[i]===1&&abs(pitchCalled(j)-h.p)<1){called[i]=2;stats.right++;shown[i]=1;return true}}
   else if(called[i]===1&&abs(at(j)+off[i]-h.t)<.07)called[i]=2}
  if(h.l!==NOTE)return false;
  if(shown[c*LANES+NOTE])return true;
  shown[c*LANES+NOTE]=1;stats.surprise++;
  return false;
 }
 const noteAt=new Map(),pitchCalled=k=>noteAt.get(k)??-99;
 function finish(k){
  const c=open(k);
  for(let l=0;l<LANES;l++){const i=c*LANES+l;
   if(called[i]===1){called[i]=3;stats.wrong++;asleep[l]=1;if(l===NOTE)noteAt.delete(k)}}
  if(noteAt.size>64)noteAt.delete(noteAt.keys().next().value);
  score(k);
  if(song.kind==='build'){                             // the line passed and no drop came: no more holding of breath in this build
   const place=mod(k-(song.anchor??song.from),128);
   if(place===126)song.armed=song.rise>.5;else if(place===4&&song.armed)song.missed=true;
  }
  // The kick has been quiet for longer than it ever rests: the section ended on the last bar line.
  if(['groove','drop'].includes(song.kind)&&k-lastKick>gap+4){const s=lastKick+1;enter('break',s+mod(bar-s,16));gap=8}
  if(mod(k-bar,16)===15)barDone(k-15);
 }
 // Strikes whose light has to start by `t`. Times are when to start it, on the caller's clock.
 const out=[];
 function ahead(t){
  out.length=0;if(!grid)return out;
  asked=max(asked,floor((t-grid.t0)/grid.s)-2);
  while(at(asked+1)-.5*grid.s<=t+lead){
   const k=asked+1;let wait=false;
   const c=open(k),landing=song.kind==='build'&&song.rise>.5&&k===due();
   let drum=false;
   for(let l=0;l<LANES;l++){
    const i=c*LANES+l;if(shown[i]||called[i])continue;
    let [p,v,o,q]=expect(k,l);
    // The drop is the one strike no past bar can show: it ends the build on the phrase line.
    if(landing&&l===KICK){p=1;v=1;o=0}
    else if(asleep[l]||p<.58||l===HAT&&drum)continue;
    if(at(k)+o-lead>t){wait=true;continue}
    if(at(k)+o<t-.02&&lead>0)continue;                       // too late to be a prediction
    called[i]=1;off[i]=o;stats.called++;if(l<2)drum=true;
    if(l===NOTE){noteAt.set(k,q)}
    out.push({l,at:at(k)+o-lead,v:max(.5,v),p:q,drop:landing&&l===KICK});
   }
   if(wait)break;
   asked=k;
  }
  return out;
 }
 const view={};
 function state(t){
  const b=grid?(t+lead-grid.t0)/grid.s:0,next=due();
  view.locked=!!grid;view.per=grid?grid.s*4:.5;view.bpm=60/view.per;
  view.beat=(b-bar)/4;view.section=song.kind;view.count=song.count??0;
  view.since=song.from==null?0:(b-song.from)/4;                      // beats
  view.toNext=next==null||song.kind==='build'&&song.missed?Infinity:(next-b)/4;
  view.build=song.kind==='build'?song.rise:0;view.downbeat=grid?at(bar):0;
  view.stats=stats;
  return view;
 }
 // the slower analysis has its own opinion on where the bar starts
 function hint(time){if(grid&&Number.isFinite(time)){downs[mod(round((time-grid.t0)/grid.s),16)]+=.5}}
 return {heard:()=>fresh,feed,ahead,state,hint,reset,get lead(){return lead},set lead(v){lead=v}};
}

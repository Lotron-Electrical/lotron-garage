// Measures how late the live ceiling is. Plays a known-beat track into the real live director the way the page does
// (256-sample blocks that reach the page after the capture delay, frames on a 60 Hz screen, the planner answering late)
// and reads the light off the rendered ceiling. All times are against the moment the sound is heard.
import * as device from '../director/device.mjs';
const {inputDirector,RISE=.008}=device;                // the old listener has no RISE, and must still run here
import {arrangeWindow} from '../director/device-plan.mjs';
import {RATE} from './live-track.mjs';
export const CAPTURE=.040,SCREEN=.025,THINK=.7;      // seconds: capture path, screen, planner

export async function play({pcm},{capture=CAPTURE,screen=SCREEN,fps=60,until=Infinity}={}){
 const jobs=[],show=inputDirector(RATE,j=>jobs.push({...j,due:j.end+THINK}),null,null,{capture,screen});
 const light=[],seen=[],hop=256,end=Math.min(until,pcm.length/RATE);
 let i=0,cost=0,worst=0;
 const colour={setRGB(r,g,b){colour.v=Math.max(r,g,b)},v:0};
 for(let n=0;n/fps<end;n++){
  const now=n/fps;                                   // context clock = wall clock
  const t0=performance.now();
  while((i+hop)/RATE+capture<=now){
   show.process({end:(i+hop)/RATE+capture,samples:pcm.slice(i,i+hop),side:new Float32Array(hop)});i+=hop}
  const dt=performance.now()-t0;cost+=dt;worst=Math.max(worst,dt);
  while(jobs.length&&jobs[0].due<=now){const j=jobs.shift();
   show.accept({epoch:j.epoch,plan:structuredClone(await arrangeWindow(j.samples,j.rate,j.end))})}
  show.frame(now);
  let sum=0;
  for(let y=0;y<17;y++)for(let x=0;x<22;x++){show.pix((x+.5)/11-1,(y+.5)/8.5-1,0,0,colour);sum+=colour.v}
  light.push([now+screen,sum/374]);
  if(show.beat){const b=show.beat(now);seen.push([now,{...b,pulse:show.pulse?.(now),stats:{...b.stats}}])}
 }
 return {light,seen,show,cpu:cost/(end*1000),worst};
}
const median=a=>{const s=[...a].sort((x,y)=>x-y);return s.length?s[s.length>>1]:NaN};
const pct=(a,p)=>{const s=[...a].sort((x,y)=>x-y);return s.length?s[Math.min(s.length-1,Math.floor(p*s.length))]:NaN};

// For each true strike: when the light climbed half way up its rise.
export function lateness(light,strikes,{from=0,to=Infinity,sections=null}={}){
 const out=[];let missed=0,n=0;
 for(const at of strikes){
  if(at<from||at>to||sections&&!['groove','drop'].includes(sections.findLast(s=>s.at<=at+.05)?.name))continue;
  n++;
  const w=light.filter(([t])=>t>=at-.11&&t<=at+.2);
  let best=null,lo=0;
  for(let i=1;i<w.length;i++){
   if(w[i][1]<w[lo][1])lo=i;
   // the first crest after the valley
   let hi=i;
   const rise=w[hi][1]-w[lo][1];
   if(!best||rise>best.rise)best={rise,lo,hi};
  }
  if(!best||best.rise<.012){missed++;continue}
  const half=w[best.lo][1]+best.rise/2;
  let j=best.lo;while(w[j][1]<half)j++;
  const [t1,v1]=w[j],[t0,v0]=w[Math.max(best.lo,j-1)];
  out.push((t0+(t1-t0)*(v1>v0?(half-v0)/(v1-v0):1)-at)*1000);
 }
 return {n,hit:out.length,missed,median:median(out),p10:pct(out,.1),p90:pct(out,.9),
  onTime:out.filter(x=>Math.abs(x)<=35).length/Math.max(1,n),all:out};
}

// How often the whole ceiling flashes: up by a quarter of its bright level and back down by as much. Most in any one second.
export function flashes(light,from=8){
 const L=light.filter(([t])=>t>from),v=L.map(x=>x[1]),top=[...v].sort((a,b)=>a-b)[Math.floor(v.length*.95)];
 let lo=v[0],hi=v[0],up=false,most=0;const at=[];
 v.forEach((x,i)=>{if(!up){lo=Math.min(lo,x);if(x>lo+.25*top){up=true;hi=x;at.push(L[i][0])}}else{hi=Math.max(hi,x);if(x<hi-.25*top){up=false;lo=x}}});
 for(const a of at)most=Math.max(most,at.filter(t=>t>=a&&t<a+1).length);
 return most;
}

// The same question without drawing: when does each strike's light start, against when the strike sounds?
// `start` already counts the arrival of a stroke's light, so 0 is on the sound.
export function follow({pcm},{capture=CAPTURE,screen=SCREEN,until=Infinity,listener,predictor,leadOf,block=256,labels=null}={}){
 const lead=leadOf({capture,screen}),ears=listener(RATE),beat=predictor(block/RATE,{lead});
 const lanes=[[],[],[],[]],wrong=[],states=[],end=Math.min(until,pcm.length/RATE),arrive=screen+RISE;
 for(let i=0;(i+block)/RATE<end;i+=block){
  const now=(i+block)/RATE+capture,input=ears.read(pcm.subarray(i,i+block),now),lit=beat.feed(input);
  input.hits.forEach(([l],j)=>{if(!lit[j])lanes[l].push({at:now+arrive,called:false})});
  if(input.note&&!lit.note)lanes[3].push({at:now+arrive,called:false,p:input.note[0]});
  for(const e of beat.ahead(now))lanes[e.l].push({at:Math.max(e.at,now-block/RATE)+arrive,called:true,p:e.p,drop:e.drop});
  labels?.push(...beat.heard().map(h=>({...h,t:h.t-capture})));
  states.push([now-capture,{...beat.state(now),stats:{...beat.state(now).stats}}]);
 }
 return {lanes,states,lead};
}
// Pair strikes with lights. Returns lateness in ms, the share on time, and lights with no strike near them.
export function pair(truth,lights,{from=0,to=Infinity,other=[]}={}){
 const want=truth.filter(t=>t>=from&&t<=to),late=[];
 for(const t of want){let best=null;for(const l of lights)if(Math.abs(l.at-t)<.14&&(best==null||Math.abs(l.at-t)<Math.abs(best)))best=l.at-t;
  if(best!=null)late.push(best*1000)}
 const all=[...truth,...other],stray=lights.filter(l=>l.at>=from&&l.at<=to&&!all.some(t=>Math.abs(t-l.at)<.14)).length;
 return {n:want.length,found:late.length,median:median(late),p10:pct(late,.1),p90:pct(late,.9),
  onTime:late.filter(x=>Math.abs(x)<=35).length/Math.max(1,want.length),stray};
}

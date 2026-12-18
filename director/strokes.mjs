// Band peaks describe the arrangement. Only an audible leading edge
// can start a stroke. A broadband attack has ONE spatial owner even
// when it contains both the snap and the low body of a drum.
const {max,min,round,sqrt,hypot}=Math;
const clip=x=>max(0,min(1,x));
const smooth=x=>clip(x)**2*(3-2*clip(x));
function reference(a){
 const levels=Float32Array.from(a,Math.sqrt).sort();
 return max(1e-8,levels[Math.floor((levels.length-1)*.96)]);
}
export function colourOfAttack(rises){
 const [sub,bass,low,mid,high,air]=rises;
 // A snare rattles in both the middle and upper bands. A hi-hat
 // lacks the body. Ignore a quiet upper harmonic riding a low drum.
 const foot=hypot(sub,.52*bass);
 const body=hypot(low,mid);
 const snap=sqrt(min(body,high*1.65)*min(high,body*1.65));
 const tick=air*clip(1-body/max(air,.001));
 return [foot,snap,tick];
}

export function playedDrums(song,kicks,snares){
 if(!song.impulses||!song.spectrum?.E)return {kicks,snares,hats:song.hats};
 const {F,per,spectrum:{E}}=song;
 const ref=E.map(reference);
 const pulses=[[],[],[]];
 const index=new Map();
 for(const [lane,list] of [kicks,snares].entries())for(const e of list){
  if(!e[3])continue;
  const candidates=index.get(e[0])??[];
  candidates[lane]=e;
  index.set(e[0],candidates);
 }
 const hats=song.hats??[];
 let hi=0;
 for(const [time,attack] of song.impulses){
  while(hi<hats.length&&hats[hi][0]<time-2/F)hi++;
  const hat=hats[hi]?.[0]<=time+2/F?hats[hi][1]:0;
  const near=index.get(time);
  const frame=round(time*F);
  // Spectra are centred one hop after their array index. Compare the
  // energy around the onset against a baseline wholly before it.
  const energy=[];
  const rise=E.map((band,i)=>{
   const pre=sqrt(((band[frame-3]||0)+(band[frame-2]||0))*.5);
   const now=sqrt(max(band[frame-1]||0,band[frame]||0,band[frame+1]||0));
   energy.push(max(0,now-pre));
   return max(0,now-pre)/ref[i];
  });
  const gains=colourOfAttack(rise);
  const lane=gains.indexOf(max(...gains)),edge=gains[lane];
  // A quiet band can be loud relative to itself while carrying only
  // leakage. Require physical energy in the winning register relative
  // to this attack before letting it claim a pitched sound.
  const total=hypot(...energy);
  const audible=lane===2?energy[5]:colourOfAttack(energy)[lane];
  if(!total||audible<total*.05)continue;
  if(lane!==0&&energy[3]**2>.96*total**2)continue;
  if(lane===2){
   if(hat&&attack>.32&&edge>.25)pulses[2].push([time,hat*clip(edge),0,attack]);
   continue;
  }
  const candidate=near?.[lane];
  // Require an independently detected drum or a pronounced, broad
  // percussive rise. Never infer the next hit from the metre.
  const broad=lane===0?min(rise[0],rise[1]):min(rise[3],rise[4]);
  if(!candidate&&(broad<.34||attack<.60))continue;
  if(edge<.15||attack<.20)continue;
  const support=smooth(edge/.65)*smooth(attack/.66);
  const strength=clip((candidate?.[1]??.8)*(.52+.48*support));
  if(strength<.45)continue;
  const active=pulses[lane];
  const last=active.at(-1);
  // The trailing edge of a loud low hit can wobble in and out
  // of the detector. Keep independently articulated rolls intact.
  if(last&&time-last[0]<min(.14,per*.36)&&attack<.66*last[3]&&support<.65)continue;
  active.push([time,strength,Number(!!candidate?.[2]&&support>.5),attack]);
 }
 return {kicks:pulses[0],snares:pulses[1],hats:pulses[2]};
}

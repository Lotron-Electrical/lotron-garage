// The whole file is available here. Plan the final reveal, then plant
// references to its geometry in earlier phrases. No wall-clock state.
const {abs,min,max,cos,sin,PI,hypot,atan2}=Math;
const clamp=x=>min(1,max(0,x)), ease=x=>clamp(x)**2*(3-2*clamp(x));
const bell=x=>abs(x)>=1?0:(1-x*x)**2;
function before(a,t){
 let l=0,r=a.length;
 while(l<r){const m=(l+r)>>1;if(a[m][0]<=t)l=m+1;else r=m}
 return l-1;
}
const palettes=[
 [[.04,.66,1],[.54,.07,1],[1,.51,.06]],
 [[.04,1,.62],[.12,.25,1],[1,.16,.29]],
 [[1,.14,.27],[.55,.06,1],[.02,.87,1]],
 [[1,.54,.035],[1,.078,.18],[.13,.93,.83]]
];
const group=id=>id==='kick'||id==='snare'?'drums':id==='bass'?'bass':
 id==='vocal'||id.startsWith('synth')?'melody':id==='hat'?'treble':null;
function partsOf(sheet){
 const parts={drums:[],bass:[],melody:[],treble:[]};
 for(const e of sheet.elements){
  const id=group(e.id);if(!id)continue;
  for(const row of e.events)parts[id].push(row);
 }
 for(const a of Object.values(parts))a.sort((a,b)=>a[0]-b[0]);
 return parts;
}
// Match rhythm plus pitch intervals, independent of transposition.
// Keep only signatures heard in different passages.
function signatures(notes,per){
 const out=new Set();
 for(let i=3;i<notes.length;i++){
  const n=notes.slice(i-3,i+1);
  if(n[3][0]-n[0][0]>per*6)continue;
  const key=n.slice(1).map(v=>[Math.round((v[0]-n[0][0])*4/per),(v[2]-n[0][2]+120)%12].join('/')).join(',');
  out.add(key);
 }
 return out;
}

function atPlan(sc,t){
 let lo=0,hi=sc.length;
 while(lo+1<hi){const m=(lo+hi)>>1;if(sc[m].start<=t)lo=m;else hi=m}
 return lo;
}
export function plan(sheet){
 if(!(sheet.dur>0&&sheet.per>0&&Number.isFinite(sheet.per))||!sheet.sections?.length)throw Error('No usable musical sections');
 const parts=partsOf(sheet),per=sheet.per,bar=4*per;
 const cuts=[0],sections=sheet.sections;
 const add=t=>{if(t>cuts.at(-1)+bar*1.5&&t<sheet.dur-bar)cuts.push(t)};
 for(let i=0;i<sections.length;i++){
  const s=sections[i],end=sections[i+1]?.t0??sheet.dur;
  if(i)add(s.t0);
  // Divide long sections at musical bar lines, leaving room for the answer.
  const bars=sheet.bars.filter(t=>t>=s.t0-.055&&t<end-.055);
  for(let j=8;j<bars.length-2;j+=8)add(bars[j]);
 }
 const scenes=cuts.map((start,i)=>{
  const end=cuts[i+1]??sheet.dur;
  const s=sections.filter(s=>s.t0<=start+.1).at(-1)??sections[0];
  const lines={},stress={};
  for(const [id,hits] of Object.entries(parts)){
   const n=hits.slice(before(hits,start-.031)+1,before(hits,end-.031)+1);
   lines[id]=n;
   stress[id]=n.reduce((sum,v)=>sum+v[3]*(id==='bass'?min(2,.55+v[1]/per):1),0)*per/(end-start);
  }
  const energy=clamp(.64*(s.level??.5)+.36*clamp((stress.drums+stress.bass+stress.treble*.45)/3.6));
  const lead=['melody','bass','drums'].sort((a,b)=>stress[b]-stress[a])[0];
  return {start,end,role:s.role,energy,lead,stress,keys:signatures(lines.melody,per),rhythm:lines.drums.map(v=>Math.round((v[0]-start)*4/per)),returnTo:null};
 });
 let best=-Infinity,peak=0;
 scenes.forEach((s,i)=>{
  const position=(s.start+s.end)/2/sheet.dur;
  const impact=sheet.climax?.[0]>=s.start-.06&&sheet.climax[0]<s.end-.06;
  const launch=s.role==='drop'&&scenes[i-1]?.role!=='drop'?.13:0;
  const power=s.energy+launch+.09*min(1,s.stress.drums)+.11*position+(impact?.33:0)
   -(s.role==='outro'?.5:0)-(i===0&&scenes.length>1?.5:0);
  if(power>best){best=power;peak=i}
 });
 let hash=17;
 for(const h of [...parts.melody.slice(0,96),...parts.drums.slice(0,64)])
  hash=(Math.imul(hash,31)+Math.round(h[0]*4/per)+h[2])>>>0;
 const petals=4+hash%4,colour=(hash>>>6)%palettes.length;
 for(let i=0;i<scenes.length;i++){
  const s=scenes[i],prev=scenes[i-1];
  let most=0;
  for(let j=0;j<i-1;j++){
   const earlier=scenes[j];let matches=0;
   for(const k of s.keys)if(earlier.keys.has(k))matches++;
   if(matches>most&&matches>=2&&matches>=.16*min(s.keys.size,earlier.keys.size)){most=matches;s.returnTo=j}
  }
  // A rhythm can recur under different notes. Require shared syncopated
  // attacks so a four-on-the-floor beat alone does not count as a return.
  if(s.returnTo===null && s.rhythm.length>=8){
   let strongest=.74;
   for(let j=0;j<i-1;j++){
    const old=scenes[j],limit=Math.round(min(s.end-s.start,old.end-old.start)*4/per);
    const a=new Set(s.rhythm.filter(k=>k<limit)),b=new Set(old.rhythm.filter(k=>k<limit));
    const shared=[...a].filter(k=>b.has(k));
    const score=2*shared.length/(a.size+b.size||1);
    if(score>strongest&&shared.filter(k=>k%4).length>=4){
     strongest=score;s.returnTo=j;most=shared.length;
    }
   }
  }
  const quiet=s.role==='breakdown'||s.energy<.42;
  const returning=s.returnTo!==null?scenes[s.returnTo]:null;
  const choice=quiet?['braid','ribbon','arch']:s.lead==='bass'?['arch','orbit','pulse']:
   s.lead==='melody'?['braid','fan','ribbon']:['orbit','pulse','fan'];
  let figure=choice[0];
  if(returning&&returning.figure!=='crown')figure=returning.figure;
  if(i===0||s.role==='outro')figure='ribbon';
  else if(figure===prev.figure)figure=choice.find(x=>x!==prev.figure);
  if(i===peak)figure='crown';
  const transition=!i?'emerge':s.role==='outro'?'memory':i===peak?'release':
   returning?'reprise':s.energy<prev.energy-.17?'fold':
   ['orbit','pulse','crown'].includes(prev.figure)&&['orbit','pulse'].includes(figure)?'morph':
   s.lead!==prev.lead?'handoff':'dissolve';
  const hint=i===peak?'reveal':i>peak?(i===scenes.length-1?'memory':null):
   (i===0||i===peak-1||returning||i===Math.floor(peak/2))?'anticipation':null;
  Object.assign(s,{figure,transition,hint,matches:most,turn:returning?.turn??(i%2?-1:1)});
 }
 for(const s of scenes){delete s.keys;delete s.rhythm}
 return {duration:sheet.dur,per,peak,petals,colour,scenes};
}
export function automatic(sheet,story=plan(sheet)){
 const parts=partsOf(sheet),sc=story.scenes,p=story.per,N=story.petals;
 const [base,answer,accent]=palettes[story.colour],white=[1,.88,.63];
 const control={},out=[0,0,0];
 let now,cur,prev,progress,mix,clock,drum,bass,mel,high,fade,alpha,idx;
 // Measured onset envelopes. A new attack never resets an active gesture.
 function energy(id,rise,decay,hold){
  let v=0;const a=parts[id];
  for(let j=before(a,now);j>=0;j--){
   const h=a[j],age=now-h[0];if(age>rise+decay+hold)break;
   v+=h[3]*ease(age/rise)*(1-ease((age-rise-min(h[1],hold))/decay));
  }
  return 1-Math.exp(-1.45*v);
 }
 function frame(t){
  now=t;idx=atPlan(sc,t);cur=sc[idx];prev=sc[idx-1];
  progress=clamp((now-cur.start)/(cur.end-cur.start));
  clock=t*PI/(p*8);
  mix=idx?ease((t-cur.start)/min((cur.end-cur.start)*.28,p*(cur.transition==='release'?.6:2.5))):1;
  drum=energy('drums',.055,p*.76,.04);
  bass=energy('bass',.16,p*1.1,p*2);
  mel=energy('melody',.13,p*1.04,.22);
  high=energy('treble',.064,.17,.03);
  fade=ease(t/.55)*ease((story.duration-t)/min(3,story.duration*.12));
  if(cur.stress.drums+cur.stress.bass+cur.stress.melody+cur.stress.treble===0)fade*=1-mix;
  // Use a slow envelope for geometry, with quicker responses confined to light.
  alpha=energy('bass',p*.9,p*1.7,p*2);
  control.scene=cur;
 }
 function paint(s,x,y,o){
  const X=abs(x),Y=abs(y),r=hypot(x,y),theta=atan2(y,x),u=clamp((now-s.start)/(s.end-s.start));
  const phi=clock*s.turn, k=s.energy, swell=.5-.5*cos(PI*u);
  const path=.21*cos(X*4.25+phi*.48)+.11*(X-.45);
  const reach=.34+.43*k+.18*swell;
  let a=0,b=0,c=0,guide=0;
  switch(s.figure){
   case 'ribbon':case 'braid':{
    const braid=s.figure==='braid';
    const w=s.role==='outro'?.84-.56*swell:reach;
    const f=path*(braid?1.45:1);
    const edge=ease((w-X)/.15);
    guide=bell((y-f)/.119)*edge;
    a=guide*(.36+.62*mel);
    b=bell((y+f)/.09)*edge*(braid?.46+.32*bass:.16+.13*bass);
    c=guide*bell((X/w-.52+.37*cos(phi))/.23)*(.21+.34*high);
    if(s.returnTo!==null||s.role==='outro')c+=bell((y-f-.17*sin(PI*u))/.074)*edge*.27;
    break;
   }
   case 'arch':{
    const q=.15+.49*swell+.09*alpha;
    const line=X-q-.096*cos(y*3+phi*.41);
    guide=bell(line/.123)*ease((.94-Y)/.18);
    a=guide*(.5+.55*bass); b=bell((line-.155)/.071)*ease((.94-Y)/.18)*(.22+.45*mel);
    c=guide*bell((y-.65*sin(phi))/.24)*(.22+.55*drum);break;
   }
   case 'fan':{
    for(let j=0;j<4;j++){
     const z=.13+j*.29+.22*cos(phi*.58),h=y-.42;
     const along=X*sin(z)-h*cos(z),side=X*cos(z)+h*sin(z);
     const ray=bell(side/.088)*ease((along-.02)/.2)*ease((.84+.085*cos(phi-j)-along)/.22);
     a+=ray*(.19+.22*mel);b+=ray*(.09+.21*cos(phi-j)**2);
     c+=ray*bell((along-.42-.28*sin(phi-j))/.18)*(.25+.36*drum);
    }
    guide=a;break;
   }
   default:{
    const crown=s.figure==='crown';
    let depth=crown?1:s.figure==='pulse'?0:-1;
    if(s===cur&&s.transition==='morph')depth=(prev.figure==='crown'?1:prev.figure==='pulse'?0:-1)*(1-mix)+depth*mix;
    const lobe=cos(N*theta+clock*.69);
    const radius=r*(1-max(0,-depth))+.77*(X+Y)*max(0,-depth);
    const q=.42+.15*alpha+.059*sin(phi*.9)+max(0,depth)*.175*lobe;
    guide=bell((radius-q)/.121);
    a=guide*(.4+.71*bass);
    b=bell((radius-q-.155)/.076)*(.21+.56*drum);
    c=guide*ease((cos((crown?N:2)*theta+phi)-.65)/.35)*(.34+.59*high);
    if(crown){
     a+=bell((r-.73+.125*lobe)/.09)*(.45+.39*mel);
     c+=bell((r-.38-.1*lobe)/.081)*(.23+.72*drum);
     const wave=(now-s.start)/(.96*p*2);
     c+=bell((r-wave)/.16)*1.5;
    }
   }
  }
  if(s.hint==='anticipation'||s.hint==='memory'){
   const strength=sin(PI*u)**2*(s.hint==='memory'?.27:.23);
   const trace=(s.figure==='ribbon'||s.figure==='braid')?
    max(0,cos(PI*N*x/reach+PI))**4:max(0,cos(N*theta+clock*.69))**4;
   c+=guide*trace*strength;
  }
  const colour=s.figure==='crown'?accent:s.turn===1?base:answer;
  const second=colour===base?answer:base;
  const power=(.44+.65*k)*ease((.99-max(X,Y))/.085);
  for(let i=0;i<3;i++)o[i]=power*(a*colour[i]+b*second[i]+c*(s.figure==='crown'?white:accent)[i]);
 }
 function add(x,y,o){
  let k=mix;
  if(cur.transition==='handoff'&&mix<1)k=ease((mix*1.65-.65*(x+1)/2));
  if(cur.transition==='morph')k=ease(mix);
  paint(cur,x,y,o);
  if(k<1){
   const scale=cur.transition==='fold'?1+.94*mix:1;
   paint(prev,x*scale,y*scale,out);
   for(let j=0;j<3;j++)o[j]=k*o[j]+(1-k)*out[j];
  }
  for(let j=0;j<3;j++)o[j]*=fade;
  return o;
 }
 return {frame,add,story,status:()=>control.scene?.figure??'Intro'};
}

// Give a recurring, closely spaced low figure its own part. A beat
// marks a search interval, never an instruction to invent an attack.
const {abs,max,min,round,sqrt,cos,sin,PI,atan2,hypot}=Math;
const clip=x=>min(1,max(0,x)),ease=x=>clip(x)**2*(3-2*clip(x));
const bell=u=>abs(u)>=1?0:(1-u*u)**2;
function percentile(row,q){
 const a=Array.from(row).sort((u,v)=>u-v);
 return a[Math.floor(q*(a.length-1))]||0;
}
function scoreBreaks(s,song){
 const {per,units,composition:c}=s,{F,impulses:edges,spectrum:{E}}=song;
 if(!edges?.length||!E?.length||!units.length)return [];
 const ref=percentile(E[0],.94);
 if(!(ref>0))return [];
 const high=E.slice(-2).map(b=>percentile(b,.92));
 const low=t=>{
  let v=0;
  const i=round(t*F);
  for(let j=max(0,i-1);j<min(E[0].length,i+F*per*.15);j++)v=max(v,E[0][j]);
  return v;
 };
 const grouped=[],gate=percentile(edges.map(n=>n[1]),.72);
 let index=0;
 for(const u of units){
  while(index<edges.length&&edges[index][0]<u.start-per/8)index++;
  const hits=[];
  for(let j=index;j<edges.length;j++){
   const [at,v]=edges[j];
   if(at>=u.start+per*.9)break;
   if(v<gate||low(at)<ref*.48)continue;
   if(hits.length&&at-hits.at(-1).at>per*.42)break;
   if(!hits.length&&abs(at-u.start)>per/8)break;
   hits.push({at,v});
  }
  if(hits.length<2)continue;
  const first=hits[0].at,step=(hits.at(-1).at-first)/(hits.length-1);
  if(hits.some((h,j)=>j&&abs(h.at-hits[j-1].at-step)>.25*step))continue;
  const kicks=song.kicks.filter(([t])=>t>=first-.14*per&&t<=hits.at(-1).at+.14*per);
  if(kicks.length*2<hits.length)continue;
  grouped.push({first,hits,step});
 }
 const phrases=[];
 for(const [i,g] of grouped.entries()){
  const similar=v=>v!==g&&abs(v.step-g.step)<.18*g.step&&v.hits.length===g.hits.length;
  const repeats=grouped.filter(similar);
  if(!repeats.length)continue;
  const scene=s.scenes.find(z=>z.start<=g.first+per/8&&g.first<z.end-per/8);
  const region=c.harmony?.regions.find(z=>z.start<=g.first+per/8&&g.first<z.end-per/8);
  const reply=region?.doubling&&g.first>=region.calls[0].t;
  // Respect the opening of the returned vocal. Only its answering
  // passage can share the drums. Elsewhere reserve the full effect
  // for a percussion peak with this same pattern already established.
  if(region?!reply:!scene?.payoff)continue;
  const left=g.hits.at(-1).at+g.step;
  const stop=min(grouped[i+1]?.first??Infinity,g.first+per*8,
   region?.end??s.scenes.find(v=>v.start>g.first+per/8&&!v.payoff)?.start??s.dur);
  const answers=[];
  for(const [at,v] of s.backbeat){
   if(at<left||at>=stop||v<.76)continue;
   const edge=edges.find(([t,a])=>abs(t-at)<min(.055,.11*per)&&a>=gate);
   if(!edge||edge[0]<left||edge[0]>=stop||answers.at(-1)?.at===edge[0])continue;
   answers.push({at:edge[0],v:edge[1]});
  }
  const treble=[];
  if(!reply&&answers.length){
   for(const [at,v] of edges){
    if(at<answers[0].at+g.step||at>=stop||v<.38)continue;
    if(answers.some(n=>abs(at-n.at)<g.step*.6))continue;
    const k=round(at*F);
    const bright=high.map((scale,n)=>{
     const b=E[E.length-2+n];
     return max(0,max(b[k]||0,b[k+1]||0)-(b[k-2]||0))/max(1e-8,scale);
    });
    if(max(...bright)<.18)continue;
    treble.push({at,v:v*clip(sqrt(max(...bright))),height:bright[1]/(bright[0]+bright[1])});
   }
  }
  const turn=repeats.filter(v=>v.first<g.first).length;
  phrases.push({...g,stop,reply:!!reply,turn,answers,treble});
 }
 return phrases;
}
export function percussionPhrases(stage,s,song){
 const list=scoreBreaks(s,song);
 s.composition.bursts=list;
 if(!list.length)return stage;
 const id=s.composition.harmonicId,per=s.per;
 let paint=null;
 function frame(t){
  stage.frame(t);paint=null;
  const q=list.find(v=>v.first<=t&&t<v.stop);
  if(!q)return;
  const {step,hits,answers,treble,turn}=q;
  const kicks=[],cracks=[],rims=[];
  for(const [j,h] of hits.entries()){
   const dt=t-h.at;
   if(dt<0||dt>1.36*per)continue;
   const order=j/(hits.length-1);
   const u=clip(dt/(per*(1.02+.33*order)));
   kicks.push({r:.09+.23*order+(.49+.11*order)*(1-(1-u)**2),
    core:h.v*(1-ease(dt/(step*.84))),power:h.v*(1-ease(u)),order});
  }
  for(const [j,h] of answers.entries()){
   const dt=t-h.at,span=min(per*.91,(answers[j+1]?.at-h.at||per)*1.35);
   if(dt<0||dt>span)continue;
   const u=dt/span;
   cracks.push({position:.19+.7*(1-(1-u)**2),power:h.v*(1-ease(u)),side:(j+turn)%2?1:-1});
  }
  for(const [j,n] of treble.entries()){
   const dt=t-n.at;
   if(dt<0||dt>per*.6)continue;
   const u=dt/(per*.6);
   rims.push({x:.47+.36*n.height,y:((j+turn)%2?1:-1)*(.18+.48*(1-n.height)+.13*u),v:n.v*(1-ease(u))});
  }
  if(!kicks.length&&!cracks.length&&!rims.length)return;
  const angle=id.phase+turn*id.hand*PI/(2+id.axes);
  const scale=q.reply?.66:1,arms=2*max(2,id.axes);
  paint=(x,y,o)=>{
   const X=abs(x),Y=abs(y),z=hypot(1.12*x,y);
   let punch=0,rim=0,heat=0,metal=0,bar=0;
   if(kicks.length){
    const tooth=cos(arms*(atan2(y,x)-angle));
    const dist=z*(1+(.12+.12*id.hinge)*tooth);
    for(const k of kicks){
     const v=k.power*bell((dist-k.r)/(.104+.048*k.order));
     rim=max(rim,v);heat=max(heat,v*k.order);
     punch=max(punch,k.core*(bell(z/.24)+.84*bell((dist-k.r)/.073)));
    }
   }
   for(const a of cracks){
    const path=y-a.side*(X-.39)*(.58+.37*id.spacing);
    bar=max(bar,a.power*bell(path/.117)*(.48+.83*bell((X-a.position)/.27))*ease((.98-X)/.14));
   }
   for(const n of rims)metal=max(metal,n.v*bell((X-n.x)/.123)*bell((y-n.y)/.115));
   const tint=.5+.5*sin(id.phase);
   o[0]+=scale*(1.4*punch+rim+.72*bar+.13*metal);
   o[1]+=scale*(1.1*punch+.04*rim+.58*heat+.91*bar+.58*metal);
   o[2]+=scale*(.89*punch+(.12+.62*tint)*(rim-heat)+bar+1.25*metal);
  };
 }
 function add(x,y,o){stage.add(x,y,o);if(paint)paint(x,y,o);return o}
 return {frame,add};
}

// The synthetic score holds analysis identity, palette inputs and overall
// energy constant. Only the musical variables under test may change.
import test from 'node:test';
import assert from 'node:assert/strict';
import {scoreSpace} from '../director/score-space.mjs';
import {drawScore} from '../director/draw-graph.mjs';
import {structuralFalls} from '../director/automatic.mjs';

test('a repeated filter cadence never suppresses the other parts between kicks',()=>{
 for(const beat of [.36,.49,.72]){
  const loop=[0,1,2,3].map(i=>[4*i,4*i+.6,4*i+1].map(x=>beat*x));
  const drop=[41,42,43].map(x=>beat*x);
  assert.deepEqual(structuralFalls([...loop,drop],beat,[]),[drop]);
  const rest=[[8.65*beat,8.85*beat]];
  assert.deepEqual(structuralFalls(loop,beat,rest),[loop[2]]);
  assert.deepEqual(structuralFalls([loop[1],drop],beat,[]),[loop[1],drop]);
 }
});

const per=.5,span=6;
const melody=[0,2,5,4,0],rhythm=[.375,.625,.875,1.25,1.625];
function compile(...phrases){
 const s={per,mood:{key:0,minor:false},geometry:{legato:.45},scenes:[],
  composition:{id:{key:31337,hand:1,timingScatter:.25,depth:.48},
   harmonicId:{key:331},parts:[],layers:[],harmony:{chords:[]}}};
 const c=s.composition;
 for(const [i,spec] of phrases.entries()){
  const {pitches=melody,times=rhythm,drums=[],confidence,margin,name='fixture'}=spec;
  const start=i*span,end=start+span;
  s.title=name;s.path=name+'.audio';s.id=name;
  s.scenes.push({start,end,low:.46,energy:.7,tilt:.1,root:0,intent:'statement'});
  const events=pitches.map((k,j)=>[start+times[j],.84,k]);
  const strikes=drums.map(([at,lane,v=.85])=>[start+at,v,Math.round(4*at/per)%16,false,lane]);
  const actors=[];
  if(confidence!=null){
   actors.push(c.layers.length);
   const notes=events.map(([at,v,k])=>({at,v,pitch:60+k,end:at+.12,confidence}));
   c.layers.push({kind:'stabs',start:notes[0].at,end:notes.at(-1).end,notes});
  }
  if(margin!=null)c.harmony.chords.push({start,end,pitches:[60,64,67],common:[60],tension:.18,margin});
  c.parts.push({layout:{echo:.32,shift:.24,attacks:[]},events,strikes,actors,dialogues:[],sustains:[]});
 }
 const evidence=()=>c.parts.map(({events,strikes,sustains})=>({events,strikes,sustains}));
 const initial=structuredClone(evidence());
 scoreSpace(s);
 assert.deepEqual(evidence(),initial,'planning must preserve recorded pulses and releases');
 return s;
}
const plan=(s,i=0)=>s.composition.parts[i].layout.design;
function marks(s,t,i=0){
 const out=[];
 drawScore((x,y,angle,length,width,ink,power,heat=0,taper=0,cut=0,lip=0,corner=.5,bend=0)=>{
  assert.ok([x,y,angle,length,width,...ink,power,heat,taper,cut,lip,corner,bend].every(Number.isFinite));
  if(power>=.004)out.push({x,y,angle,length,width,power,heat,taper,cut,lip,corner,bend});
 },s.composition.parts[i],s.scenes[i],i*span+t,per,1);
 return out;
}
// A deliberately plain 44x34 coverage test. Neither colour, intensity
// nor the number of times a light was painted can change coverage.
function silhouette(s,t){
 const mask=new Uint8Array(44*34);
 for(const m of marks(s,t)){
  const c=Math.cos(m.angle),d=Math.sin(m.angle);
  for(let k=0;k<mask.length;k++){
   const x=(k%44-21.5)/22-m.x,y=(Math.floor(k/44)-16.5)/17-m.y;
   const u=(c*x+d*y)/m.length;
   if(Math.abs(u)>1)continue;
   const h=m.width*(1+u*m.taper);
   const v=c*y-d*x-m.bend*(1-u*u);
   if(Math.abs(v)>h)continue;
   if(Math.abs(u+.4*m.lip)<m.cut&&Math.abs(v-h*m.lip)<h*m.cut)continue;
   mask[k]=1;
  }
 }
 return mask;
}
test('metadata and seek order cannot choose a different drawing',()=>{
 const a=compile({name:'first'}),b=compile({name:'other'});
 assert.deepEqual(a.composition,b.composition);
 assert.deepEqual(a.scenes,b.scenes);
 const frame=marks(a,.947);
 assert.ok(frame.length);
 marks(a,1.45);
 assert.deepEqual(marks(a,.947),frame);
 assert.deepEqual(marks(structuredClone(b),.947),frame);
});

test('a transposition recalls the same drawing and still lights the note in its new key',()=>{
 const up=melody.map(p=>p+1);
 const s=compile({},{pitches:up},{pitches:melody.map(p=>p+3)});
 const [first,second,third]=s.composition.intents;
 assert.equal(second.motif,first.motif);
 assert.equal(third.motif,first.motif);
 assert.deepEqual([first.statement,second.statement,third.statement],[0,1,2]);
 assert.equal(third.origin,first.start);
 assert.deepEqual([0,1,2].map(i=>plan(s,i).transpose),[0,1,3]);
 assert.ok(second.confidence.repetition>first.confidence.repetition);
 for(const i of [0,1,2]){
  assert.ok(marks(s,rhythm[0],i).some(m=>m.heat>0),'missing hot onset on statement '+i);
 }
});

test('both interval and spacing changes redraw the monochrome silhouette at fixed identity',()=>{
 const base=compile({});
 const interval=compile({pitches:[0,5,2,4,0]});
 const spacing=compile({times:[.375,.75,.875,1.5,1.625]});
 // All versions have released their last attack at the time of the probe.
 const original=silhouette(base,2.25);
 assert.ok(original.some(Boolean));
 for(const changed of [interval,spacing]){
  const other=silhouette(changed,2.25);
  assert.ok(other.some(Boolean));
  assert.notDeepEqual(original,other);
 }
});

test('percussion alone draws from actual subdivisions and has no pitched evidence',()=>{
 const drums=[[.25,0],[.75,0],[.5,1],[1.125,1]];
 const a=compile({pitches:[],drums});
 const b=compile({pitches:[],drums:[[.25,0],[.875,0],[.5,1],[1.125,1]]});
 assert.equal(plan(a).confidence.pitch,0);
 assert.equal(plan(a).confidence.harmony,0);
 assert.ok(plan(a).confidence.attacks>0);
 assert.ok(plan(a).motif.nodes.length);
 assert.ok(!a.composition.parts[0].events.length);
 assert.deepEqual(marks(a,.249),[]);
 assert.ok(marks(a,.25).some(m=>m.heat>0));
 assert.notDeepEqual(silhouette(a,1.25),silhouette(b,1.25));
 assert.deepEqual(marks(a,4),[]);
});

test('muting an isolated kick or snare removes its response only from its attack onward',()=>{
 // Intervene after planning so the same note graph plays both takes.
 const at=2.125;
 for(const lane of [0,1]){
  const s=compile({drums:[[at,lane]]});
  // Keep independent support through the decay. Otherwise removing the last
  // strike also changes the phrase's release time.
  s.composition.parts[0].sustains.push({start:1.9,end:2.65});
  const muted=structuredClone(s);
  muted.composition.parts[0].strikes.length=0;
  assert.deepEqual(marks(s,at-.001),marks(muted,at-.001));
  const hot=marks(s,at),quiet=marks(muted,at);
  assert.ok(quiet.length,'the independent melody must remain visible');
  assert.ok(hot.some(m=>m.heat>0));
  assert.ok(quiet.every(m=>!m.heat));
  assert.deepEqual(marks(s,at+.4),marks(muted,at+.4));
 }
});

test('one isolated drum has a single attack and cannot manufacture a second strike on the beat',()=>{
 const at=.531;
 for(const lane of [0,1]){
  const s=compile({pitches:[],drums:[[at,lane]]});
  const muted=structuredClone(s);
  muted.composition.parts[0].strikes.length=0;
  assert.deepEqual(marks(s,at-.001),[]);
  assert.ok(marks(s,at).some(m=>m.heat>0),'missing attack for isolated lane '+lane);
  assert.deepEqual(marks(muted,at),[]);
  for(const offset of [per,2*per,3*per]){
   assert.ok(marks(s,at+offset).every(m=>m.heat===0));
   assert.deepEqual(marks(muted,at+offset),[]);
  }
  assert.deepEqual(marks(s,at+4*per),[]);
 }
});

test('pitch, attack and harmony confidence track their own evidence',()=>{
 const confidence=(p,v,h)=>plan(compile({confidence:p,drums:[[1,0,v]],margin:h})).confidence;
 const base=confidence(.25,.25,.25);
 for(const [field,changed] of [['pitch',confidence(.85,.25,.25)],['attacks',confidence(.25,.85,.25)],
  ['harmony',confidence(.25,.25,.85)]]){
  assert.ok(changed[field]>base[field]);
  for(const key of ['pitch','harmony','attacks'])if(key!==field)assert.equal(changed[key],base[key]);
  assert.ok(Object.values(changed).every(v=>v>=0&&v<=1));
 }
});

test('silence and scene annotations cannot schedule a note or bridge a long rest',()=>{
 const empty=compile({pitches:[]});
 assert.equal(plan(empty).motif.nodes.length,0);
 assert.equal(plan(empty).confidence.pitch,0);
 assert.equal(plan(empty).confidence.attacks,0);
 assert.ok(plan(compile({})).confidence.pitch>0);
 assert.deepEqual(marks(empty,2),[]);
 const s=compile({confidence:.9});
 const q=s.scenes[0];
 q.swell=[0,1,2];q.reprise=true;
 assert.deepEqual(marks(s,rhythm[0]-.001),[]);
 assert.ok(marks(s,rhythm[0]).length);
 assert.deepEqual(marks(s,4.5),[]);
 s.composition.parts[0].sustains.push({start:4.5,end:4.9});
 assert.ok(marks(s,4.5).length);
 assert.deepEqual(marks(s,4.9),[]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {bedDesign,voiceDesign,profileAt} from '../director/bed-geometry.mjs';
import {blossom,turningTime} from '../director/drone.mjs';
import {solo,chorus} from '../director/voices-stage.mjs';
import {sustained} from '../director/resonance.mjs';

const id={turn:.36,hand:-1,branch:.62,echo:.44,phase:.51,curve:.48,lean:.1,
 aspect:.52,hinge:.65,spacing:.32,separation:.53,depth:.55};
const per=.5;
const bed=pitches=>({start:0,end:8,figures:[],entrances:[0,4],root:pitches[0],
 notes:pitches.map((pitch,j)=>({pitch,start:0,end:8,support:.9,level:.95-j*.2}))});
const screen=paint=>{
 const values=[];
 for(let i=0;i<44;i++)for(let j=0;j<34;j++){
  const rgb=[0,0,0];
  paint((i+.5)/22-1,(j+.5)/17-1,rgb);
  assert.ok(rgb.every(Number.isFinite));
  values.push(Math.max(...rgb));
 }
 return values;
};
const mask=paint=>screen(paint).map(v=>v>.13);
test('voicing changes the uncoloured outline and its connections, at fixed root and seed',()=>{
 const a=bed([56]),b=bed([56,59,63]);
 const first=bedDesign(a,id),second=bedDesign(b,id);
 assert.ok(first.paths.every(p=>!p.rootward));
 assert.ok(second.paths.some(p=>p.rootward));
 const x=mask(blossom(a,2,per,id).paint),y=mask(blossom(b,2,per,id).paint);
 assert.ok(x.filter((v,i)=>v!==y[i]).length>100);
 assert.notDeepEqual(first.ink,second.ink);
});
test('identical chord and seed, different interval order changes the held connections',()=>{
 const d=bed([48,52,55,58]);
 const a={...id,tune:[0,-3,-8,-2]},b={...id,tune:[0,-3,3,-2]};
 const one=bedDesign(d,a),two=bedDesign(d,b);
 assert.equal(one.order,two.order);
 assert.deepEqual(one.ink,two.ink);
 assert.notDeepEqual(one.paths.map(p=>p.join),two.paths.map(p=>p.join));
 const x=mask(blossom(d,2,per,a).paint),y=mask(blossom(d,2,per,b).paint);
 assert.ok(x.filter((v,i)=>v!==y[i]).length>100);
});
test('bed retraces a measured phrase without resetting, including on a seek',()=>{
 const d=bed([52,58,63]);
 const frame=t=>screen(blossom(d,t,per,id).paint);
 const a=frame(3);
 assert.equal(turningTime(d,3,per),turningTime(d,5,per));
 assert.deepEqual(frame(5),a);
 d.design=JSON.parse(JSON.stringify(bedDesign(d,id)));
 assert.deepEqual(frame(3),a);
 assert.ok(a.some(v=>v>.4));
});
const phrase=(pitches,times)=>({
 start:0,end:8,edges:[],slides:[],melody:[],centre:64,spread:8,lift:1,
 full:false,doubling:false,release:false,played:false,high:true,
 tones:bed([51,55,58]).notes,
 calls:[{t:3,span:2,fit:1,contour:pitches.map((pitch,i)=>({pitch,at:3+times[i],level:1}))}]
});
test('note direction changes topology, note spacing bends the path',()=>{
 const a=phrase([70,67,63],[0,.4,1]),b=phrase([70,63,67],[0,.4,1]);
 const c=phrase([70,67,63],[0,.8,1]);
 const x=voiceDesign(a,id),y=voiceDesign(b,id),z=voiceDesign(c,id);
 assert.equal(x.sides,1);assert.equal(y.sides,2);
 assert.notEqual(profileAt(x.shape,.4),profileAt(z.shape,.4));
 const show=r=>mask(chorus(r,{per,mood:{key:3}},2,id,null));
 const img=show(a);
 assert.ok(img.some(Boolean));
 assert.notDeepEqual(img,show(b));
 assert.notDeepEqual(img,show(c));
});
test('no measured tone gives no bed or solo light',()=>{
 const r={...phrase([],[]),tones:[],foundation:[],overtones:[]};
 const d=blossom(bed([]),1,per,id);
 assert.equal(d.cover,0);
 assert.ok(screen(solo(r,1,per,id,d)).every(v=>v===0));
});

test('device keeps the compiled shape through an open-ended sounding note',()=>{
 const d=bed([50,54,57]);
 const design=bedDesign(d,id);
 const live={...d,design:structuredClone(design),end:Infinity,entrances:[],
  notes:d.notes.map(v=>({...v,end:Infinity}))};
 assert.deepEqual(screen(blossom(live,2,per,id).paint),screen(blossom(d,2,per,id).paint));
 // A new vocal articulation may only change inner facets.
 const pitch={at:2,end:2.25,index:1,v:1,accent:true};
 const before=screen(blossom(live,2,per,id).paint);
 live.figures.push(pitch);
 const after=screen(blossom(live,2,per,id).paint);
 assert.notDeepEqual(after,before);
 for(let i=0;i<after.length;i++){
  const x=(Math.floor(i/34)+.5)/22-1,y=(i%34+.5)/17-1;
  if(Math.hypot(x,y)>.5)assert.equal(before[i],after[i]);
 }
});

test('a returning chord attacks on entry and unfolds before the first sung response',()=>{
 const r={...phrase([75,70,68],[0,.32,.75]),edges:[[0,1]],
  full:true,played:true,doubling:true};
 const story={per,mood:{key:3},feet:[],backbeat:[]};
 const first=mask(chorus(r,story,0,id,null)).filter(Boolean).length;
 const opened=mask(chorus(r,story,1,id,null)).filter(Boolean).length;
 assert.ok(first>0&&opened>first);
});

test('a busy contour shares a single outline per sector and leaves an open field',()=>{
 const r={...phrase([62,68,63,70,61,65],[0,.15,.25,.4,.72,.94]),full:true,doubling:true};
 const img=mask(chorus(r,{per,mood:{key:3}},2,id,null));
 const fill=img.filter(Boolean).length/img.length;
 assert.ok(fill>.08&&fill<.33);
});

test('a new phrase opens returning pitches on its measured entry only',()=>{
 const r=phrase([62,68,64,70,62],[0,.22,.51,.74,1]);
 const s={per,mood:{key:3},feet:[],backbeat:[]};
 const next={...r,phrasing:[{start:3,angle:.49,pull:.65,open:.88,spacing:.53}]};
 const take=(region,t)=>screen(chorus(region,s,t,id,null));
 const before=take(r,2.95),after=take(next,4.75);
 assert.deepEqual(take(next,2.95),before);
 assert.deepEqual(take(next,3),take(r,3));
 assert.notDeepEqual(after,take(r,4.75));
 assert.deepEqual(take(next,4.75),after);
});
test('only a corroborated answer can close a held gap',()=>{
 const r=phrase([69,67,65],[0,.3,.51]),a=r.calls[0];
 a.suspension=a.contour.at(-1).at;
 const reply={...r,calls:[{...a,resolution:{at:4.35,power:.95,confidence:.82}}]};
 const s={per,mood:{key:3},feet:[],backbeat:[]};
 const take=(region,t)=>screen(chorus(region,s,t,id,null));
 assert.deepEqual(take(r,4.34),take(reply,4.34));
 assert.notDeepEqual(take(r,4.35),take(reply,4.35));
 assert.deepEqual(take(r,5.8),take(reply,5.8));
});
test('a sustained instrument preserves the outline and the two measured rhythm lanes',()=>{
 const d=bed([60,65]),region={...phrase([],[]),high:false,foundation:[],overtones:[],played:false};
 const lanes=[0,1].map(i=>({positions:[0,2],notes:[{at:2,v:1,location:i}]}));
 const story={per,direction:{drums:[{start:1,end:6,lanes}],cues:[]},
  composition:{harmonicId:id,harmony:{drones:[d],regions:[region]}}};
 const show=sustained(null,story);
 const take=t=>{show.frame(t);return screen(show.add)};
 const reference=take(2),early=take(1.9),late=take(2.4);
 const changes=lanes.map(l=>{
  const notes=l.notes;l.notes=[];
  assert.deepEqual(take(1.9),early);
  assert.deepEqual(take(2.4),late);
  const mono=take(2);l.notes=notes;
  assert.notDeepEqual(mono,reference);
  assert.deepEqual(mono.map(Boolean),reference.map(Boolean));
  return mono;
 });
 assert.notDeepEqual(changes[0],changes[1]);
 assert.deepEqual(take(2),reference);
});

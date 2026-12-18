import test from 'node:test';
import assert from 'node:assert/strict';
import {chorus} from '../director/voices-stage.mjs';
import {voiceDesign} from '../director/bed-geometry.mjs';

const id={turn:.27,hand:1,branch:.6,echo:.5,phase:.48,curve:.35,lean:.07,
 aspect:.56,hinge:.62,spacing:.28,separation:.5,depth:.6};
const story={per:.5,mood:{key:0},feet:[],backbeat:[]};
const line=(start,pitch)=>({pitch,start,end:start+.9,strength:.93,attacks:[start],dips:[]});
const call={t:2,span:1,fit:.85,contour:[67,64,70].map((pitch,j)=>({at:2+j*.3,pitch,level:1}))};
function phrase(){
 const r={start:0,end:40,edges:[],slides:[],melody:[],centre:63,spread:8,lift:1,
  full:false,doubling:false,release:true,played:false,high:true,axis:.1,
  tones:[51,56,59].map(pitch=>({start:0,end:40,pitch})),calls:[call]};
 r.design=voiceDesign(r,id);
 return r;
}
function screen(r,t,s=story,owned){
 const paint=chorus(r,s,t,id,null,owned),out=new Float64Array(44*34*3);
 const rgb=[0,0,0];
 for(let j=0;j<34;j++)for(let i=0;i<44;i++){
  paint((i+.5)/22-1,(j+.5)/17-1,rgb);
  out.set(rgb,3*(j*44+i));
 }
 assert.ok(out.every(Number.isFinite));
 return out;
}
const power=img=>img.reduce((a,b)=>a+b,0);
const difference=(a,b)=>a.reduce((v,x,i)=>v+Math.abs(x-b[i]),0);

test('a call releases its lead to the current melody without replaying an expired answer',()=>{
 const r=phrase(),note={...r,melody:[line(7,72)]},low={...r,melody:[line(7,57)]};
 const mask=screen(note,7.3);
 assert.ok(difference(mask,screen(r,7.3))>1);
 assert.ok(difference(mask,screen(low,7.3))>1);
 assert.equal(difference(screen(note,6.999),screen(r,6.999)),0);
 assert.equal(difference(screen(note,8.4),screen(r,8.4)),0);
 assert.equal(difference(mask,screen(note,7.3)),0);
});

test('a sounding line inherits the lead smoothly at call expiry while its phrase keeps its pose',()=>{
 const r=phrase();r.melody=[line(2.85,75)];
 const end=call.t+call.span+story.per*.45;
 const pre=screen(r,end-1e-6),post=screen(r,end+1e-6);
 assert.ok(difference(pre,post)<.01);
 assert.ok(difference(post,screen(phrase(),end+1e-6))>1);
});

test('a new note arriving in a release cannot jump the previous light before it sounds',()=>{
 const r={...phrase(),release:false};
 const next={...r,melody:[{...line(3.08,78),attacks:[]}]};
 assert.ok(difference(screen(r,3.08),screen(next,3.08))<1e-8);
 assert.ok(difference(screen(r,3.16),screen(next,3.16))>1);
});

test('the last measured pitch decays through a gap without a second crest',()=>{
 const r=phrase();r.tones=[];
 const decay=[3,3.06,3.12,3.18,3.24].map(t=>power(screen(r,t)));
 assert.ok(decay[0]>0&&decay.every((v,i)=>!i||v<decay[i-1]));
 assert.equal(decay.at(-1),0);
 assert.equal(power(screen(r,4)),0);
});

test('a sparse drum changes the contour continuously without a flash or a bounce',()=>{
 const r=phrase(),plain=screen(r,8),poses=[];
 for(const lane of ['feet','backbeat']){
  const s={...story,[lane]:[[8,1,1,1]]};
  assert.equal(difference(screen(r,7.999,s),plain),0);
  assert.equal(difference(screen(r,8,s),plain),0);
  const mid=screen(r,8.25,s),held=screen(r,8.50,s);
  assert.ok(difference(plain,mid)>1);
  assert.ok(difference(plain,mid)<difference(plain,held));
  assert.ok(Math.abs(power(mid)/power(plain)-1)<.05);
  assert.equal(difference(screen(r,10,s),held),0);
  assert.equal(difference(screen({...r,inflections:[[],[]]},8.5,s),plain),0);
  assert.equal(power(screen({...r,tones:[]},8.5,s)),0);
  poses.push(held);
 }
 assert.ok(difference(...poses)>1);
});

test('a percussion-led strike retains its original attack and has only one owner',()=>{
 const r={...phrase(),played:true};
 for(const [lane,owner,other] of [['feet','kick','snare'],['backbeat','snare','kick']]){
  const s={...story,[lane]:[[8,1,1,1]]};
  const plain=screen(r,8),hit=screen(r,8,s);
  assert.equal(difference(screen(r,7.999,s),plain),0);
  assert.ok(power(hit)>power(plain)+1);
  assert.equal(difference(screen(r,8,s,{[owner]:true}),plain),0);
  assert.equal(difference(screen(r,8,s,{[other]:true}),hit),0);
  assert.ok(power(screen(r,8.1,s))<power(hit));
  assert.equal(difference(screen(r,8.5,s),plain),0);
 }
});

test('a dip, call entry and rapidly estimated intervals cannot jump the lead',()=>{
 const r=phrase();
 r.melody=[{...line(1.57,67),dips:[[1.62,1.8]],attacks:[1.57,1.8]}];
 const notes=[67,60,53].map((pitch,j)=>({at:2+j*.022,pitch,level:1}));
 r.calls=[{...call,contour:notes}];
 for(const played of [false,true]){
  r.played=played;
  for(const t of [1.8,2,2.022,2.044]){
   assert.ok(difference(screen(r,t-1e-6),screen(r,t+1e-6))<.02);
  }
 }
});

test('losing a drum pattern does not progressively shrink a steady chord',()=>{
 const r=phrase();
 const plain=screen(r,6);
 assert.equal(difference(plain,screen(r,36)),0);
 r.releaseCurve=[{at:12,end:14,loss:.76},{at:14,end:16,loss:0}];
 assert.equal(difference(plain,screen(r,12)),0);
 assert.ok(power(screen(r,14))<power(screen(r,13)));
 assert.ok(power(screen(r,15))>power(screen(r,14)));
 assert.equal(difference(plain,screen(r,16)),0);
});

test('a weak answer cannot cause a full rotation and paired spans take the shorter turn',()=>{
 const r=phrase();
 const move=(angle,confidence)=>screen({...r,phrasing:[{start:6,angle,confidence,spacing:.5,pull:.5,open:0}]},7.5);
 const plain=screen(r,7.5),same=move(Math.PI,1);
 assert.ok(difference(plain,same)<1e-8);
 assert.ok(difference(move(.36,1),move(.36-Math.PI,1))<1e-8);
 assert.equal(difference(move(.36,0),plain),0);
 assert.ok(difference(move(.36,.12),plain)<difference(move(.36,1),plain));
});

test('an overlapping change of heading never flips across the half-turn boundary',()=>{
 const r=phrase();
 r.phrasing=[{start:6,angle:1.2,spacing:.5,pull:.5,open:0},
  {start:6.1,angle:-.6,spacing:.5,pull:.5,open:0}];
 let last=screen(r,6);
 for(let i=1;i<=72;i++){
  const frame=screen(r,6+i/48);
  assert.ok(difference(frame,last)<.26*power(last));
  last=frame;
 }
});

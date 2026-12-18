// Lloyd 2026-12-18 on Infohazard: "Janky back and forth movements".
// V47's kick section launched every shell from the centre at full light,
// so the light snapped inward on each kick and outward again (440 measured
// recoils, 259 of them in this section). These tests hold the fix.
import test from 'node:test';
import assert from 'node:assert/strict';
import {layered} from '../director/weave.mjs';

const id={hand:1,turn:-.097,curve:-.28,pitchAxis:-.785,aspect:.655,phase:2.688,depth:.556};
const per=.4054,gap=.407;
const bar={slots:[0,2,3,4,6,7,8,10,12,14],pitches:[61,66,61,53,69,62,58,64,53,69]};
const changes=[{at:0,split:.31,contour:[.05,.5,-.27,.05,-.5,.05,.5,-.27],open:0,weight:.28,sync:1,returning:false}];
const kicks=Array.from({length:20},(_,k)=>({at:.5+k*gap,v:.7,heat:.7,energy:.7,section:0}));
function make(attacks){
 const piece={kind:'exchange',start:0,end:12,bar,notes:[],upper:[],replies:[],attacks,lift:[],changes};
 const weave={pieces:[piece],per,downbeat:0,ranges:[76,83],ref:1};
 const design={lead:[1,.3,.1],answer:[.1,.4,1]};
 const story={composition:{weave,id,parts:[{layout:{design}}]},scenes:[{start:0}],endOfMusic:12};
 return layered(story,{F:50,spectrum:{E:[Array(1000).fill(1)]}});
}
function grab(p,t){
 p.frame(t);
 const rgb=[0,0,0],grid=[];
 let lit=0,mass=0,radius=0;
 for(let i=0;i<34;i++)for(let j=0;j<44;j++){
  rgb.fill(0);
  const x=(j+.5)/22-1,y=(i+.5)/17-1;
  p.add(x,y,rgb);
  assert.ok(rgb.every(v=>Number.isFinite(v)&&v>=0));
  const v=Math.max(...rgb);
  grid.push(...rgb);
  if(v>.08)lit++;
  mass+=v;radius+=v*Math.hypot(x,y);
 }
 return {grid,lit:lit/1496,r:mass?radius/mass:0};
}

test('repeated kicks never snap the light back towards the centre',()=>{
 const p=make(kicks);
 let prev=grab(p,3),worst=0;
 for(let f=1;f<48*4;f++){
  const g=grab(p,3+f/48);
  worst=Math.max(worst,prev.r-g.r);
  prev=g;
 }
 // V47: 0.065 of the half-ceiling per frame on every kick.
 assert.ok(worst<.03,'inward jump per frame '+worst.toFixed(4));
});
test('a kick shell never switches a ring on in a single frame',()=>{
 const p=make(kicks);
 let prev=grab(p,.45),worst=0;
 for(let f=1;f<48*4;f++){
  const g=grab(p,.45+f/48);
  worst=Math.max(worst,g.lit-prev.lit);
  prev=g;
 }
 assert.ok(worst<.03,'lit area rise per frame '+worst.toFixed(4));
});
test('a roll draws at most two kick shells once the newest has swelled in',()=>{
 const roll=Array.from({length:6},(_,k)=>({...kicks[0],at:.5+k*.2}));
 const t=roll[5].at+.25*per;
 assert.deepEqual(grab(make(roll),t).grid,grab(make(roll.slice(4)),t).grid);
});
test('a shell is reproducible from a seek and dark before its kick',()=>{
 const p=make(kicks.slice(0,1));
 assert.ok(!grab(p,kicks[0].at-.001).grid.some(Boolean));
 const mid=grab(p,kicks[0].at+.3).grid;
 grab(p,5);
 assert.deepEqual(grab(p,kicks[0].at+.3).grid,mid);
});

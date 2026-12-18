import test from 'node:test';
import assert from 'node:assert/strict';
import {loom,liveWeave,layered,screen,multiply,overlay} from '../director/weave.mjs';
import {counterpointPlan} from '../director/countermelody.mjs';

const id={hand:1,turn:.3,curve:.2,pitchAxis:0,aspect:.41,phase:.75,depth:.5};
const bar={per:.5,downbeat:0,id,slots:[0,2,4,7,8,10,14],pitches:[60,65,67,69,67,65,60]};
const note={at:.056,slot:0,pitch:60,v:.95};
function sample(p,t){
 p.frame(t);
 const grid=[];
 const rgb=[0,0,0];
 for(let i=0;i<34;i++)for(let j=0;j<44;j++){
  rgb.fill(0);
  p.add((j+.5)/22-1,(i+.5)/17-1,rgb);
  grid.push(...rgb);
 }
 assert.ok(grid.every(v=>Number.isFinite(v)&&v>=0));
 return grid;
}
function make(notes,upper=[],start=note.at){
 const design={lead:[1,.3,.1],answer:[.1,.4,1]};
 const piece={kind:'picked',start,end:4,bar,notes,upper,lift:[],attacks:[],replies:[]};
 const weave={pieces:[piece],per:bar.per,downbeat:0,ranges:[76,83],ref:1};
 const composition={weave,id,parts:[{layout:{design}}]};
 const story={composition,scenes:[{start:0}],endOfMusic:4};
 const song={F:50,spectrum:{E:[Array(200).fill(1)]}};
 return layered(story,song);
}

test('multiply carves a mask, overlay preserves empty space, screen keeps highlights bounded',()=>{
 assert.equal(multiply(.8,.5),.4);
 assert.equal(multiply(.8,0,0),.8);
 assert.equal(overlay(.25,.5),.25);
 assert.equal(overlay(0,1),0);
 assert.equal(overlay(1,0),1);
 assert.equal(screen(.5,.75),.875);
 for(let i=0;i<=100;i++){
  const a=i/100;
  assert.ok(Math.abs(screen(a,0)-a)<1e-12);
  assert.ok(screen(a,1-a)<=1);
 }
});
test('a slot describes the light position and can never manufacture a strike',()=>{
 const p=make([note]);
 assert.equal(p.full,false);
 assert.ok(!sample(p,note.at-.001).some(Boolean));
 assert.equal(p.full,false);
 const on=sample(p,note.at);
 assert.ok(on.some(Boolean));
 assert.ok(!sample(p,2.056).some(Boolean));
 assert.deepEqual(sample(p,note.at),on);
 assert.ok(!sample(make([]),note.at).some(Boolean));
});
test('both lanes remain independent when one is removed',()=>{
 const upper=[{at:.28,end:1.37,pitch:81,v:.88}];
 const pair=make([note],upper),solo=make([note]),lead=make([],upper);
 assert.deepEqual(sample(pair,.23),sample(solo,.23));
 assert.ok(!sample(lead,.23).some(Boolean));
 assert.notDeepEqual(sample(pair,.44),sample(solo,.44));
 assert.notDeepEqual(sample(pair,.44),sample(lead,.44));
 assert.deepEqual(sample(pair,1.39),sample(lead,1.39));
 assert.ok(!sample(pair,2.9).some(Boolean));
});
test('a repeated live phrase needs new attacks and forgets old ones',()=>{
 const p=liveWeave(bar);
 p.strike(note);
 const a=sample(p,.186);
 assert.ok(a.some(Boolean));
 assert.ok(!sample(p,2.031).some(Boolean));
 p.strike({...note,at:2.056});
 const b=sample(p,2.186);
 assert.ok(a.every((v,i)=>Math.abs(v-b[i])<1e-10));
 p.clear();
 assert.ok(!sample(p,2.187).some(Boolean));
 assert.ok(Number.isFinite(loom({...bar,pitches:[],slots:[]}).hue));
});
test('an unmeasured passage or a scored instrumental duet does not acquire new layers',()=>{
 const story={composition:{pairs:[]}};
 assert.equal(counterpointPlan({},story),null);
 assert.equal(counterpointPlan({},{composition:{pairs:[{}]}}),null);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {playedDrums} from '../director/strokes.mjs';
import {placePoints,points,tracePoint} from '../director/points.mjs';

const id={phase:.8,hand:1,aspect:.77};
function drums(){
 const E=Array.from({length:6},()=>Array(100).fill(0));
 function set(k,end,row){for(let j=k;j<=end;j++)row.forEach((v,i)=>E[i][j]=v)}
 set(10,14,[1,1,.25,.25,.3,.1]);
 set(19,25,[.04,.03,1,1,1,.7]);
 set(55,76,[.92,.9,.08,.03,.03,.03]);
 set(81,85,[0,0,0,0,0,1]);
 const impulses=[[.1,.92],[.19,.87],[.71,.93],[.81,.76]];
 return {F:100,per:.4,impulses,spectrum:{E},hats:[[.809,.88]]};
}
test('one owner on the PCM edge, separate close answers survive',()=>{
 const song=drums();
 const candidates=song.impulses.map(([at,v])=>[at,.96,1,v]);
 const v=playedDrums(song,candidates,candidates);
 assert.deepEqual(v.kicks.map(a=>a[0]),[.1]);
 assert.deepEqual(v.snares.map(a=>a[0]),[.19]);
 assert.deepEqual(v.hats.map(a=>a[0]),[.81]);
});
test('a stationary bass and an unconfirmed subdivision cannot strike',()=>{
 const song=drums(),candidates=[[.71,.95,1,.94],[.34,.96,1,.98]];
 song.impulses=[[.71,.94]];
 assert.deepEqual(playedDrums(song,candidates,[]),{kicks:[],snares:[],hats:[]});
});
test('bass leakage under a ringing note never claims a drum stroke',()=>{
 const impulses=[[.32,.9],[.62,.93]];
 const E=[.001,.002,.02,1,.11,.01].map(v=>Array.from({length:100},(_,k)=>
  (k>=32&&k<38||k>=62&&k<68)?v*v:0));
 const song={F:100,per:.5,spectrum:{E},impulses,hats:impulses};
 const candidate=impulses.map(([t,v])=>[t,v,1,.94]);
 assert.deepEqual(playedDrums(song,candidate,candidate),{kicks:[],snares:[],hats:[]});
});
function notes(){
 const peaks=Array.from({length:140},()=>[]),rate=50;
 const impulses=[];
 for(const [i,f] of [1568,1318.5,1174.5,1046.5].entries()){
  const at=12+i*16;
  for(let j=0;j<10;j++)peaks[at+j].push(Math.round(2*f)*256+154-j*2);
  impulses.push([at/rate,.6]);
 }
 const song={voiceFeatures:{peaks,rate},impulses};
 const s={composition:{id,textures:[],pairs:[],leads:[]},per:.42,feet:[],backbeat:[]};
 return {song,s,peaks};
}
test('one tip per ringing pitch, a falling trail requires a descent',()=>{
 const {song,s}=notes();
 const row=placePoints(s,song);
 assert.deepEqual(row.map(v=>v.at),song.impulses.map(e=>e[0]));
 assert.deepEqual(row.map(v=>v.shape),['spark','rain','rain','rain']);
 assert.ok(row.at(-1).sweep>0);
 const player=points(row);
 const at=t=>{player.frame(t);return player.add(row[0].x,row[0].y,[0,0,0])};
 const tip=at(row[0].at+.07);
 assert.ok(Math.max(...tip)>.1);
 assert.deepEqual(at(row[0].at-.001),[0,0,0]);
 assert.deepEqual(at(2.1),[0,0,0]);
 assert.deepEqual(at(row[0].at+.07),tip);
});
test('no sparkles for a high overtone, percussion, or an occupied duet',()=>{
 const {song,s,peaks}=notes();
 for(const f of peaks)if(f.length)f.push(Math.round(Math.floor(f[0]/256)/2)*256+165);
 assert.equal(placePoints(s,song).length,0);
 const j=notes();j.s.composition.pairs=[{start:0,end:3}];
 assert.equal(placePoints(j.s,j.song).length,0);
 j.s.composition.pairs=[];j.s.feet=j.song.impulses.map(([at])=>[at,1]);
 assert.equal(placePoints(j.s,j.song).length,0);
});
test('centred spectral overlap cannot expose another drawing between two solo notes',()=>{
 const {song,s,peaks}=notes();
 song.dur=2.8;song.F=50;
 song.spectrum={E:Array.from({length:6},(_,i)=>Array(140).fill(i===3?1:0))};
 // The next fundamental becomes dominant one frame before its
 // short-window onset. Its visual start must remain on the onset.
 peaks[27]=peaks[28];
 const row=placePoints(s,song);
 assert.equal(row[0].exposedUntil,row[1].at);
 const player=points(row);
 for(const t of [.536,.557,.56,.585,.615]){
  player.frame(t);
  assert.deepEqual(player.add(.99,.99,[1,1,1]),[0,0,0]);
 }
 player.frame(.2);
 assert.deepEqual(player.add(.99,.99,[1,1,1]),[1,1,1]);
});
test('exposed held pitch follows a line and its actual repetition closes it',()=>{
 const p={at:.2,pitch:86,v:1,span:.55,solitary:true};
 const a=tracePoint([],p,id,.5),b=tracePoint([a],{...p,at:.9},id,.5);
 assert.equal(a.shape,'line');assert.equal(b.shape,'circle');
 const layer=points([a,b]);
 layer.frame(.5);
 assert.ok(Math.max(...layer.add(0,0,[0,0,0]))>.1);
 layer.frame(1.22);
 assert.deepEqual(layer.add(0,0,[0,0,0]),[0,0,0]);
 assert.ok(Math.max(...layer.add(0,.75,[0,0,0]))>.1);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {upperLine} from '../director/upper-line.mjs';

const rate=50;
const tone=(pitch,db=24)=>((Math.round(880*2**((pitch-69)/12))<<8)|Math.round((db+64)*2));
const song=(count,peaks,impulses=[])=>({
 dur:count/rate,voiceFeatures:{rate,peaks:Array.from({length:count},(_,j)=>peaks(j))},
 impulses:impulses.map(t=>[t,1])
});
const pitches=notes=>notes.map(n=>n.pitch);

test('silence, a low plucked series and isolated treble clicks are not an upper line',()=>{
 assert.deepEqual(upperLine({}),[]);
 assert.deepEqual(upperLine(song(70,()=>[])),[]);
 const track=song(80,i=>[tone(56,32),tone(68,24),tone(75.02,20),tone(80,16),
  ...(i%8===0?[tone(89,40)]:[])]);
 assert.deepEqual(upperLine(track),[]);
});

test('a high answering phrase has its own timing over lower attacks',()=>{
 const track=song(95,i=>{
  const low=[tone(52+(i%10<5?0:5),i%5===0?32:22)];
  if(i<10||i>=70)return low;
  const p=i<30?79:i<50?82:77;
  return [...low,tone(p,i<30?24:31),tone(p+12,19)];
 },[.193,.4,.595,.84,.991,1.2]);
 const line=upperLine(track);
 assert.deepEqual(pitches(line),[79,82,77]);
 assert.deepEqual(line.map(n=>n.at),[.193,.595,.991]);
 assert.equal(line.at(-1).end,1.4);
 assert.ok(line[0].v<line[1].v);
 assert.deepEqual(upperLine(JSON.parse(JSON.stringify(track))),line);
 for(const [j,n] of line.entries()){
  assert.ok(n.at<n.end&&n.at>=(line[j-1]?.end??0));
  assert.ok(n.confidence>0&&n.confidence<=1&&n.v>0&&n.v<=1);
 }
});

test('octave and third partials can overtake the fundamental without stealing its line',()=>{
 const track=song(70,i=>[tone(73,24),tone(85,i%12<6?33:18),tone(92.02,22)]);
 assert.deepEqual(pitches(upperLine(track)),[73]);
});

test('rising and falling bends stay on the recorded ridge through louder competing peaks',()=>{
 const track=song(66,i=>{
  const p=75+Math.min(i,65-i)/5;
  return [tone(p,32),tone(p+12,19),tone(i%2?91:96,i%7<3?37:14)];
 });
 const line=upperLine(track),notes=pitches(line);
 assert.equal(notes[0],75);
 assert.equal(notes.at(-1),75);
 assert.ok(Math.max(...notes)>=81);
 assert.ok(notes.every((p,i)=>!i||Math.abs(p-notes[i-1])===1));
 const crest=notes.indexOf(Math.max(...notes));
 assert.ok(notes.every((p,i)=>!i||Math.sign(p-notes[i-1])===(i<=crest?1:-1)));
});

test('a silent break splits the same note and an unrelated drum cannot advance its return',()=>{
 const track=song(80,i=>i<25||i>=40?[tone(78,27)]:[],[.37,.72,1.2]);
 const line=upperLine(track);
 assert.deepEqual(line.map(n=>[n.at,n.end]),[[0,.5],[.8,1.6]]);
});

test('a new leading partial in a decay is not a newly sounded note',()=>{
 const track=song(80,i=>{
  const falling=tone(79,24-.04*i);
  return i<30?[tone(75,37),falling]:[falling];
 });
 assert.deepEqual(pitches(upperLine(track)),[75]);
});

test('a briefly obscured fundamental has one attack if its octave continues',()=>{
 const track=song(80,i=>i===30?[tone(91,17)]:[tone(79,32),tone(91,17)]);
 const notes=upperLine(track);
 assert.deepEqual(notes.map(n=>[n.at,n.end,n.pitch]),[[0,1.6,79]]);
});

test('a passing high register does not interrupt a continuous line with a large leap',()=>{
 const track=song(75,i=>i>=25&&i<39?[tone(94,31)]:[tone(76,30)]);
 assert.deepEqual(pitches(upperLine(track)),[76,76]);
});

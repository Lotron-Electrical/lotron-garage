import test from 'node:test';
import assert from 'node:assert/strict';
import {alignAttacks} from '../director/automatic.mjs';

const align=(hits,edges,bass)=>alignAttacks(hits,edges,512/22050,.5,bass);
test('a late bass maximum and a treble edge share the same recorded attack',()=>{
 const edges=[[.067,.83],[.281,.69]];
 const bass=align([[.14,.98,1]],edges,true);
 const treble=align([[.075,.82,1]],edges,false);
 assert.equal(bass[0][0],.067);
 assert.equal(bass[0][0],treble[0][0]);
 assert.equal(align([[.202,.85,1]],edges,false)[0][0],.202);
});
test('secondary peaks cannot launch a second crest on the same edge',()=>{
 const candidates=[[.201,.98,0],[.29,.85,1]];
 const matched=align(candidates,[[.22,.95]],true);
 assert.deepEqual(matched,[[.22,.98,1,.95]]);
 assert.equal(candidates[0][0],.201);
});
test('a measured flam survives while a slow spectral swell cannot flash white',()=>{
 const hits=align([[.083,.85,1],[.201,.91,1],[.51,.96,1]],[[.041,.78],[.158,.81]],true);
 assert.deepEqual(hits.map(h=>h[0]),[.041,.158,.51]);
 assert.equal(hits[2][2],0);
 assert.ok(hits[2][1]<.74);
});
test('no detected edges means no bright strokes even on a sustained bass swell',()=>{
 const [[at,weight,white,attack]]=align([[.2,1,1]],[],true);
 assert.equal(at,.2);
 assert.ok(weight<.74);
 assert.equal(white,0);
 assert.equal(attack,0);
});

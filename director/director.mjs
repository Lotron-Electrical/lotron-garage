import {automatic} from './automatic.mjs';
import {play} from './smooth.mjs';
import {score,levels} from './score.mjs';
export function direct(sheet,offset=0,song=null){
 const custom=!song&&sheet.id==='dd'&&!sheet.approx;
 const player=custom?play(sheet,score,levels):automatic(sheet,song);
 const scenes=custom?score.scenes.map(([start,figure])=>({start,figure})):player.story.scenes;
 let scene=scenes[0];
 const rgb=[0,0,0];
 function frame(t){
  const time=Math.max(0,t+offset);
  scene=scenes.findLast(s=>s.start<=time)??scenes[0];
  player.frame(time);
 }
 function pix(u,v,x,z,out){
  player.add(u,v,rgb);
  out.setRGB(Math.min(2,rgb[0]),Math.min(2,rgb[1]),Math.min(2,rgb[2]));
 }
 frame(0);
 return {frame,pix,add:player.add,cue:true,sheet,scenes,story:player.story??score,
   status:()=> (custom?'Fold V':'Director')+' · '+scene.figure};
}

import {automatic} from './automatic.mjs?v=49';
// Every show is generated from the song's own analysis (Lloyd 2026-12-17). The hand-made Dream Dog score is kept outside the
// shipped site as a benchmark only; nothing here can pick it.
export function direct(sheet,offset=0,song=null,prepared=null){
 if(!song)throw new Error('direct: a show needs the song analysis');
 const player=automatic(sheet,song,prepared);
 const scenes=player.story.scenes;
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
 return {frame,pix,add:player.add,cue:true,sheet,scenes,story:player.story,
   status:()=>'Director V47 · '+player.story.composition.parts[scenes.indexOf(scene)].layout.title};
}

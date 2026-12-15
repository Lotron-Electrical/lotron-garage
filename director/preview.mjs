import {direct} from './director.mjs';
import {findSheet,sheetFromSong} from '../mus/cues.js';
const $=id=>document.getElementById(id),audio=$('audio'),seek=$('seek'),button=$('play');
const canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d',{alpha:false});
const tiny=document.createElement('canvas');tiny.width=44;tiny.height=34;
const lights=tiny.getContext('2d'),pixels=lights.createImageData(44,34),rgb=[0,0,0];
const grid=new Path2D();
for(let y=5;y<340;y+=10)for(let x=5;x<440;x+=10){grid.moveTo(x+3.35,y);grid.arc(x,y,3.35,0,Math.PI*2)}
let show,attached=false,running=false,base=0,start=0,request=0,objectURL,generation=0;
function time(){return attached?audio.currentTime:base+(running?(performance.now()-start)/1000:0)}
const clock=t=>[Math.floor(t/60),Math.floor(t%60)].map(n=>String(n).padStart(2,'0')).join(':');
function draw(){
 const t=Math.min(time(),Number(seek.max));seek.value=t;
 $('clock').textContent=clock(t)+'.'+Math.floor(t*10)%10;
 show.frame(t);$('scene').textContent=show.status();
 let n=0;
 for(let j=0;j<34;j++)for(let i=0;i<44;i++){
  show.add((i+.5)/22-1,(j+.5)/17-1,rgb);
  for(let k=0;k<3;k++)pixels.data[n++]=Math.round(255*Math.sqrt(rgb[k]/(rgb[k]+.44)));
  pixels.data[n++]=255;
 }
 lights.putImageData(pixels,0,0);
 ctx.fillStyle='#05080e';ctx.fillRect(0,0,440,340);
 ctx.save();ctx.globalAlpha=.34;ctx.imageSmoothingEnabled=true;ctx.drawImage(tiny,0,0,440,340);ctx.restore();
 ctx.save();ctx.clip(grid);ctx.globalCompositeOperation='lighter';ctx.imageSmoothingEnabled=false;
 ctx.fillStyle='#0c1017';ctx.fillRect(0,0,440,340);ctx.drawImage(tiny,0,0,440,340);ctx.restore();
 if(t>=Number(seek.max)-.001&&running)stop();
}
function loop(){draw();if(running)request=requestAnimationFrame(loop)}
function stop(){
 base=time();running=false;cancelAnimationFrame(request);audio.pause();button.textContent='Play';
}
function jump(t){
 if(!show)return;
 base=Math.min(t,+seek.max);start=performance.now();
 if(attached)audio.currentTime=base;
 draw();
}
button.onclick=async()=>{
 if(running)return stop();
 if(time()>=+seek.max-.05)jump(0);
 const token=generation;
 if(attached)try{await audio.play()}catch{if(token===generation)$('message').textContent='Playback blocked. Try another audio file.';return}
 if(token!==generation||running)return;
 start=performance.now();running=true;button.textContent='Pause';loop();
};
audio.onended=stop;
audio.onpause=()=>{if(attached&&running&&audio.paused)stop()};
seek.oninput=()=>jump(+seek.value);
function install(sheet,offset,title,duration){
 show=direct(sheet,offset);seek.max=duration;button.disabled=false;
 $('title').textContent=title;
 const marks=sheet.id==='dd'?[[0,'Opening'],[14,'First hint'],[51,'Swell'],[78,'Vacuum'],[106,'Wings'],[116,'Echo'],[164,'Climax'],[219,'Outro']]:
 show.scenes.map(s=>[s.start,s.figure]);
 $('marks').replaceChildren();
 for(const [t,name] of marks){
  const el=document.createElement('button'),b=document.createElement('b');b.textContent=clock(t);
  el.append(b,name);el.onclick=()=>jump(Math.max(0,t-offset));$('marks').append(el);
 }
 jump(0);
}
async function demo(){
 const token=generation;
 try{
  const sheet=await fetch('../mus/cues/dd.json').then(r=>r.json());
  if(token!==generation)return;
  install(sheet,0,'Dream Dog',243.206);jump(17.6);
 }catch{if(token===generation)$('message').textContent='Preview unavailable. Choose an audio file.'}
}
$('pick').onclick=()=>$('file').click();
$('file').onchange=async e=>{
 const f=e.target.files[0];if(!f)return;e.target.value='';
 const token=++generation;stop();button.disabled=true;seek.disabled=true;$('marks').replaceChildren();
 if(objectURL)URL.revokeObjectURL(objectURL);
 attached=false;objectURL=URL.createObjectURL(f);audio.src=objectURL;
 const say=m=>{if(token===generation)$('message').textContent=m};
 let ac;
 try{
  say('Reading audio on this device…');
  ac=new (window.AudioContext||window.webkitAudioContext)();
  const ab=await ac.decodeAudioData(await f.arrayBuffer());
  if(token!==generation)return;
  const hit=await findSheet(ab,'../mus/cues/').catch(()=>null);
  if(token!==generation)return;
  let sheet=hit?.sheet;
  if(!sheet){
   const {analyse}=await import('../mus/show.js');
   const song=await analyse(ab,x=>say('Analysing track · '+Math.round(100*x)+'%'));
   if(token!==generation)return;
   sheet=sheetFromSong(song);
  }
  attached=true;
  install(sheet,hit?.offset??0,f.name,ab.duration);
  say('Ready · Press Play');
 }catch(err){
  if(token!==generation)return;
  attached=false;say('Could not read this file. Try an MP3.');await demo();
 }finally{if(ac)await ac.close().catch(()=>{});if(token===generation)seek.disabled=false}
};
window.addEventListener('pagehide',stop);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&running)stop()});
demo();

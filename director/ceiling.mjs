// The orthographic view samples the same live player as the room.
export function ceiling(state,stop){
 const by=id=>document.getElementById(id);
 const view=by('ceilingShow'),canvas=by('ceilingGrid'),toggle=by('ceilingOpen');
 const play=by('ceilingPlay'),seek=by('ceilingTime'),clock=by('ceilingClock');
 const ctx=canvas.getContext('2d',{alpha:false}),rgb=[0,0,0];
 const tiny=document.createElement('canvas');tiny.width=44;tiny.height=34;
 const lamps=tiny.getContext('2d'),pixels=lamps.createImageData(44,34);
 const mask=document.createElement('canvas');mask.width=440;mask.height=340;
 const m=mask.getContext('2d'),lens=m.createImageData(440,340);
 for(let y=0,i=0;y<340;y++)for(let x=0;x<440;x++){
  const d=Math.hypot(x%10-4.5,y%10-4.5);
  const k=Math.max(.06,Math.min(1,3.91-d)+.21*Math.exp(-d*d/26));
  lens.data[i++]=6;lens.data[i++]=6;lens.data[i++]=6;lens.data[i++]=255*(1-Math.min(1,k/1.21));
 }
 m.putImageData(lens,0,0);
 let old=-1;
 function draw(){
  const {el,show}=state;
  if(view.hidden||!el||!show?.add)return;
  const t=el.currentTime;
  play.textContent=el.paused?'Play':'Pause';
  // the media clock moves in coarse steps; the show has already advanced on the smooth clock, so redraw every frame while playing
  if(old===t&&el.paused)return;
  old=t;
  let n=0;
  for(let y=0;y<34;y++)for(let x=0;x<44;x++){
   show.add((x+.5)/22-1,(y+.5)/17-1,rgb);
   for(let i=0;i<3;i++)pixels.data[n++]=6+1.06*255*Math.sqrt(rgb[i]/(rgb[i]+.44));
   pixels.data[n++]=255;
  }
  lamps.putImageData(pixels,0,0);ctx.imageSmoothingEnabled=false;
  ctx.drawImage(tiny,0,0,440,340);ctx.drawImage(mask,0,0);
  seek.max=el.duration||1;seek.value=t;
  clock.textContent=Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
 }
 // the phone's back gesture closes the view and stays on the page, as the loop mixer's sheet does
 function open(){if(!state.show?.add)return;old=-1;if(view.hidden)history.pushState({ceiling:1},'');view.hidden=false;toggle.hidden=true;play.focus({preventScroll:true})}
 function shut(){view.hidden=true;toggle.hidden=!state.show?.add}
 function close(){if(!view.hidden&&history.state?.ceiling)history.back();shut()}
 addEventListener('popstate',()=>{if(!view.hidden)shut()});
 toggle.onclick=open;
 by('ceilingRoom').onclick=()=>{close();toggle.focus({preventScroll:true})};
 by('ceilingStop').onclick=stop;
 play.onclick=()=>state.el.paused?state.el.play():state.el.pause();
 seek.oninput=()=>{if(state.el)state.el.currentTime=Number(seek.value)};
 document.addEventListener('keydown',e=>{if(!view.hidden&&e.key==='Escape')close()});
 return {draw,open,close,visible:()=>!view.hidden};
}

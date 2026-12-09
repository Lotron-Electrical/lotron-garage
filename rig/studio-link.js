// THE STUDIO IN THE GARAGE (Lloyd, 2026-12-09: the full NGV studio as the garage's animation creator).
// studio.html is the NGV studio, unchanged at heart: a Caustic style rack whose Lights machines are MADRIX
// style layers. Its sim panel loads this page with ?studio=1. Here the page drops its own chrome, walks
// straight into the garage, and paints the ceiling with the same compositor the hall used
// (show/lightshow.js), fed by the frame and state the studio posts every tick.
//
// The looks were written for the hall's columns, so every garage pixel is given the hall's five facts:
//   col   12 bands across the garage, left to right (0..5 is the hall's north row, 6..11 its south);
//   gap   1..8 across each band, the hall's eight strips around a column;
//   s     0 at the roller door (-z) to 1 at the open front, the hall's height up a strip;
//   colx  where the band sits along its row, 0..1, as in the hall;
//   pid   the pixel's own number, for the looks that scatter.
(function(){
'use strict';
const Q=new URLSearchParams(location.search), STUDIO=Q.has('studio');
const L=window.LotronLive;
let SHOW=null,P=null,on=false;

function facts(px){
  const n=px.length,F={n,s:new Float32Array(n),col:new Uint8Array(n),gap:new Uint8Array(n),colx:new Float32Array(n),pid:new Uint32Array(n)};
  const xs=px.map(p=>p.x),zs=px.map(p=>p.z),x0=Math.min(...xs),x1=Math.max(...xs),z0=Math.min(...zs),z1=Math.max(...zs);
  const wx=Math.max(1,x1-x0),wz=Math.max(1,z1-z0);
  px.forEach((p,i)=>{const fx=Math.min(.99999,(p.x-x0)/wx),b=Math.floor(fx*12);
    F.col[i]=b;F.gap[i]=Math.floor((fx*12-b)*8)+1;F.colx[i]=(b%6)/5;F.s[i]=(p.z-z0)/wz;F.pid[i]=i});
  return F}

function painter(arr,dots,t,boost,c){
  if(!on||!SHOW||!window.NGVShow)return false;
  if(!P||P.n!==dots.length)P=facts(c.P.px);
  const LY=SHOW.state.layers;
  if(LY&&LY.length&&SHOW.paintLayers)SHOW.paintLayers(arr,P,LY);else SHOW.paint(arr,P);
  const g=2.2*boost;for(let i=0;i<dots.length*3;i++)arr[i]*=g;          // the compositor writes 0..1 linear; the ceiling's full is 2.2 x the style boost
  return true}

// the studio's pixel band draws the real garage: send it every pixel's plan position when the design changes
function tellStudio(){const c=window.LotronRig&&window.LotronRig.cur;if(c&&parent!==window)try{parent.postMessage({t:'rig',px:c.P.px.map(p=>[p.x,p.z])},'*')}catch(e){}}
addEventListener('rigpatched',()=>{P=null;tellStudio()});
addEventListener('message',e=>{const m=e.data;if(!m||m.t!=='show'||!window.NGVShow)return;
  if(!SHOW)SHOW=window.NGVShow.createShow();
  if(m.frame)Object.assign(SHOW.frame,m.frame);
  if(m.state){if(!m.state.layers)delete SHOW.state.layers;Object.assign(SHOW.state,m.state)}
  if(m.on!=null)on=!!m.on;
  if(L)L.studio=painter});

if(!STUDIO)return;
// inside the studio: no headline, no panel, no menus; the garage and its ceiling only
document.documentElement.classList.add('in-studio');
const css=document.createElement('style');css.textContent=`
.in-studio nav,.in-studio .intro,.in-studio #designer,.in-studio #spots,.in-studio .carchip,.in-studio .seework,.in-studio .note,
.in-studio #sel,.in-studio .tostreet,.in-studio .wl,.in-studio body>section,.in-studio footer{display:none!important}
.in-studio,.in-studio body{overflow:hidden}`;
document.head.appendChild(css);
// walk in once the scene is up: the car picker opens on entry, so keep the first car and close it
let tries=0;(function go(){if(window.__enter&&document.getElementById('selOk')){window.__enter('garage');
    // keep the first car, then stand by the door looking up, so the ceiling fills the panel
    setTimeout(()=>{const ok=document.getElementById('selOk');if(ok)ok.click();
      setTimeout(()=>{const D=window.__GD(),H=window.__GH();window.__fly([0,1.1,D/2-.3],[0,H,-D*.2]);tellStudio()},900)},1600);return}
  if(++tries<100)setTimeout(go,100)})();
})();

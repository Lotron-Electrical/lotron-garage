// THE PIXEL MAP, GARAGE EDITION (Lloyd, 2026-12-09). In the NGV studio this band laid the hall's strips flat.
// Here it lays the garage ceiling flat: the roller door on the left, the open front on the right, the garage's
// width top to bottom, every pixel where the design put it. The garage panel posts its pixel positions up as
// {t:'rig', px:[[x_mm, z_mm], ...]} whenever the design changes, and every map rebuilds from them.
//
// Each pixel carries the same five facts the garage page gives the looks (rig/studio-link.js), so this band
// and the garage paint the same picture from the same compositor.
(function(){
'use strict';
const Studio=window.Studio=window.Studio||{};
const GAM=new Uint8ClampedArray(1025); for(let i=0;i<=1024;i++){ const x=i/1024; GAM[i]=Math.round(255*(x<=0.0031308?x*12.92:1.055*Math.pow(x,1/2.4)-0.055)); }
const toByte=(v)=>v<=0?0:v>=1?255:GAM[(v*1024)|0];

// until the garage reports in: a 6.5 x 7 m garage of dots at 250 mm, the designer's default
let RIG=(()=>{const o=[];for(let x=-2900;x<=2900;x+=250)for(let z=-3150;z<=3150;z+=250)o.push([x,z]);return o})();
const maps=[];
window.addEventListener('message',e=>{const m=e.data;if(!m||m.t!=='rig'||!Array.isArray(m.px)||!m.px.length)return;RIG=m.px;maps.forEach(f=>f())});

// the same facts as rig/studio-link.js: 12 bands across, 8 strips a band, s from the door to the back wall
function makeP(px){
 const n=px.length,P={n,s:new Float32Array(n),col:new Uint8Array(n),gap:new Uint8Array(n),colx:new Float32Array(n),pid:new Uint32Array(n),u:new Float32Array(n),v:new Float32Array(n)};
 let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9;for(const [x,z] of px){x0=Math.min(x0,x);x1=Math.max(x1,x);z0=Math.min(z0,z);z1=Math.max(z1,z)}
 const wx=Math.max(1,x1-x0),wz=Math.max(1,z1-z0);
 px.forEach(([x,z],i)=>{const fx=Math.min(.99999,(x-x0)/wx),b=Math.floor(fx*12);
  P.col[i]=b;P.gap[i]=Math.floor((fx*12-b)*8)+1;P.colx[i]=(b%6)/5;P.s[i]=(z-z0)/wz;P.pid[i]=i;
  P.u[i]=(z-z0)/wz;P.v[i]=fx});
 return P}
// the grid the image is drawn on: one cell per distinct position, so a dot ceiling reads as blocks and a bar ceiling as lines
function grid(P){const q=(a,max)=>{const s=new Set();for(const v of a)s.add(Math.round(v*max));return Math.max(2,Math.min(max,s.size))};
 return [q(P.u,240)+2,q(P.v,60)+2]}

Studio.createPixmap=function(opts){
 opts=opts||{};
 let P,a,W,H,off,octx,img;
 function build(){P=makeP(RIG);a=new Float32Array(P.n*3);[W,H]=grid(P);off=document.createElement('canvas');off.width=W;off.height=H;
  octx=off.getContext('2d');img=octx.createImageData(W,H)}
 build();maps.push(build);
 function paintImage(overlay){
  const d=img.data;
  for(let i=0;i<d.length;i+=4){ d[i]=10; d[i+1]=11; d[i+2]=14; d[i+3]=overlay?0:255; }
  for(let i=0;i<P.n;i++){ const x=1+Math.round(P.u[i]*(W-3)), y=1+Math.round(P.v[i]*(H-3)), o=(y*W+x)*4, q=i*3;
   const r=toByte(a[q]), gg=toByte(a[q+1]), bb=toByte(a[q+2]);
   d[o]=Math.max(24,r); d[o+1]=Math.max(24,gg); d[o+2]=Math.max(28,bb);
   d[o+3]=overlay?Math.min(215,60+Math.max(r,gg,bb)*2):255; }
  octx.putImageData(img,0,0);
 }
 function blit(cv,labels,overlay){
  const dpr=Math.min(2,window.devicePixelRatio||1), cw=cv.clientWidth, ch=cv.clientHeight;
  if(!cw||!ch)return;
  const w=Math.round(cw*dpr), h=Math.round(ch*dpr);
  if(cv.width!==w||cv.height!==h){ cv.width=w; cv.height=h; }
  const ctx=cv.getContext('2d'), lab=labels?Math.round(12*dpr):0, mh=h-lab;
  if(overlay)ctx.clearRect(0,0,w,h); else { ctx.fillStyle='#08090b'; ctx.fillRect(0,0,w,h); }
  ctx.imageSmoothingEnabled=false; ctx.globalCompositeOperation='source-over'; ctx.globalAlpha=1;
  ctx.drawImage(off,0,0,W,H,0,0,w,mh);
  // 'lighten', not 'lighter': the glow spills into the gaps without making a lit cell brighter than its LED
  if('filter' in ctx){ ctx.save(); ctx.filter='blur('+Math.max(2,Math.round(w/W*0.9))+'px)'; ctx.globalCompositeOperation='lighten'; ctx.globalAlpha=0.55;
   ctx.imageSmoothingEnabled=true; ctx.drawImage(off,0,0,W,H,0,0,w,mh); ctx.restore(); }
  if(labels){ ctx.fillStyle=overlay?'#e9e6df':'#9a978f'; ctx.font=(10*dpr)+'px "IBM Plex Sans",system-ui,sans-serif'; ctx.textBaseline='bottom';
   ctx.textAlign='left'; ctx.fillText('Roller door',4*dpr,h-dpr); ctx.textAlign='right'; ctx.fillText('Front',w-4*dpr,h-dpr);
   ctx.textAlign='center'; ctx.fillText(P.n.toLocaleString('en-AU')+' pixels',w/2,h-dpr); }
 }
 function draw(show,cv,layers,labels,overlay){
  if(!show)return;
  if(layers&&layers.length&&show.paintLayers)show.paintLayers(a,P,layers); else show.paint(a,P);
  paintImage(!!overlay); if(cv)blit(cv,labels,!!overlay);
 }
 function litShare(){ let n=0; for(let i=0;i<P.n;i++){ const q=i*3; if(a[q]+a[q+1]+a[q+2]>0.02)n++; } return n/P.n; }
 return { get P(){return P}, get a(){return a}, draw, litShare, rows:opts.rows||36 };
};
})();

// wiring/phone.html: the phone version of the seven sheets (request 2026-12-14 05:29, via Joe: the A3 sheet on his phone
// came out at 1.5 dp text, min 12). One page, the real print SVG drawn inline and panned: it opens on panel 1 of a sheet
// fitted to the screen width, so the smallest text in that panel reads at 17 dp or more (phone.mjs cuts the panels).
// Prev / next step through the panels in order; Map shows the whole sheet with the panels numbered, tap one to go there.
// One finger pans, two pinch; on a desk drag and the wheel. No timer, no loop: it redraws only on a touch, a tap or a resize.
const esc = v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const CSS = `*{box-sizing:border-box}html,body{margin:0;height:100%;background:#0b0b0c;color:#efeae2;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;-webkit-text-size-adjust:100%}
body{display:flex;flex-direction:column;height:100svh;overflow:hidden}
header,footer{display:flex;align-items:center;gap:8px;padding:4px 8px;background:#141416;border-color:rgba(239,234,226,.14);border-style:solid;border-width:0 0 1px}
footer{border-width:1px 0 0;justify-content:space-between;padding-bottom:max(4px,env(safe-area-inset-bottom))}
a,button,select{font:inherit;color:inherit}
.ic{display:inline-flex;align-items:center;justify-content:center;min-width:48px;min-height:48px;border:0;border-radius:8px;background:transparent;text-decoration:none;font-size:24px;cursor:pointer}
.ic:active,.bt:active{background:rgba(239,234,226,.12)}
select{flex:1;min-width:0;min-height:48px;padding:0 8px;background:#1d1d20;border:1px solid rgba(239,234,226,.2);border-radius:8px;font-size:16px}
.bt{min-width:48px;min-height:48px;padding:0 16px;border:1px solid rgba(239,234,226,.2);border-radius:8px;background:#1d1d20;cursor:pointer;font-size:16px}
.bt[disabled]{opacity:.35}
#n{font-variant-numeric:tabular-nums;color:rgba(239,234,226,.66);font-size:14px;text-align:center;flex:1}
#v{flex:1;position:relative;overflow:hidden;background:#fff;touch-action:none;cursor:grab}
#v svg{position:absolute;inset:0;width:100%;height:100%;display:block}
#k rect{fill:rgba(21,101,192,.08);stroke:#1565c0;vector-effect:non-scaling-stroke;stroke-width:1.5px;cursor:pointer}
#k text{fill:#0d47a1;font-weight:700;text-anchor:middle;dominant-baseline:central;paint-order:stroke;stroke:#fff;pointer-events:none}
#k{display:none}.map #k{display:inline}
.map #v svg>text{visibility:hidden}   /* the map is a key: the sheet text there is under 2 dp, so only the drawing and the numbers show */
#hint{position:absolute;left:8px;right:8px;bottom:8px;margin:0 auto;max-width:320px;padding:8px 16px;border-radius:8px;background:rgba(11,11,12,.86);color:#efeae2;font-size:14px;text-align:center;pointer-events:none;display:none}
.map #hint{display:block}
.err{padding:16px;color:#0b0b0c}`;

export function viewer(sh, P) {
  const data = JSON.stringify({ t: Object.fromEntries(sh.map(s => [s.no, s.title])), p: Object.fromEntries(sh.map(s => [s.no, P[s.no].map(p => [p.x, p.y, p.w, p.h])])) });
  return `<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Wiring sheets on a phone | Lotron Electrical</title><meta name="description" content="The garage wiring sheets, panel by panel, sized to read on a phone.">
<link rel="icon" href="data:,"><style>${CSS}</style></head><body>
<header><a class="ic" href="./" aria-label="Back to the wiring set">&larr;</a>
<select id="s" aria-label="Sheet">${sh.map(s => `<option value="${s.no}">${s.no}. ${esc(s.title)}</option>`).join('')}</select></header>
<div id="v" aria-label="Drawing"><p id="hint">Tap a numbered box</p></div>
<footer><button class="bt" id="pv" aria-label="Previous panel">&#9664;</button><span id="n"></span><button class="bt" id="mp" aria-pressed="false">Map</button><button class="bt" id="nx" aria-label="Next panel">&#9654;</button></footer>
<script>
const D=${data},A=[420,297],V=document.getElementById('v'),N=document.getElementById('n'),S=document.getElementById('s'),PV=document.getElementById('pv'),NX=document.getElementById('nx'),MP=document.getElementById('mp');
let s=1,i=0,svg=null,vb=[0,0,420,297],map=false,cache={};
const q=new URLSearchParams(location.hash.slice(1));if(D.p[q.get('s')])s=+q.get('s');i=Math.max(0,Math.min((+q.get('p')||1)-1,D.p[s].length-1));
function put(){const r=V.getBoundingClientRect(),a=r.height/r.width;let[x,y,w,h]=vb;h=w*a;
 const mw=A[0]*1.25;if(w>mw){w=mw;h=w*a}if(w<8){w=8;h=w*a}
 x=Math.max(-w*.5,Math.min(x,A[0]-w*.5));y=Math.max(-h*.5,Math.min(y,A[1]-h*.5));vb=[x,y,w,h];if(svg)svg.setAttribute('viewBox',vb.join(' '))}
function label(){N.textContent=map?'Sheet '+s+' of 7':'Panel '+(i+1)+' of '+D.p[s].length;PV.disabled=map||i===0;NX.disabled=map||i===D.p[s].length-1;
 history.replaceState(history.state,'','#s='+s+'&p='+(i+1))}
function fit(){const[x,y,w,h]=D.p[s][i],r=V.getBoundingClientRect(),vh=w*r.height/r.width;vb=[x,h<vh?y+h/2-vh/2:y,w,vh];put();label()}
function whole(){const r=V.getBoundingClientRect(),a=r.height/r.width,w=Math.max(A[0],A[1]/a);vb=[(A[0]-w)/2,(A[1]-w*a)/2,w,w*a];put()}
function keys(){const g=svg.querySelector('#k');const r=V.getBoundingClientRect(),fs=Math.max(A[0],A[1]*r.width/r.height)*16/r.width;
 g.innerHTML=D.p[s].map((p,k)=>'<rect data-k="'+k+'" x="'+p[0]+'" y="'+p[1]+'" width="'+p[2]+'" height="'+p[3]+'"/><text x="'+(p[0]+p[2]/2)+'" y="'+(p[1]+p[3]/2)+'" font-size="'+fs+'" stroke-width="'+fs/6+'">'+(k+1)+'</text>').join('')}
function setMap(on,push){map=on;document.body.classList.toggle('map',on);MP.setAttribute('aria-pressed',on);MP.textContent=on?'Close':'Map';
 if(on){keys();whole();if(push)history.pushState({map:1},'',location.hash)}else fit();label()}
async function load(n,keep){s=n;S.value=n;if(!keep)i=0;let t=cache[n];
 if(!t){try{const r=await fetch('sheets/S0'+n+'.svg');if(!r.ok)throw new Error(r.status);t=cache[n]=await r.text()}catch(e){V.innerHTML='<p class="err">Sheet '+n+' did not load. Reload the page to try again.</p>';svg=null;return}}
 V.innerHTML=t.replace(/<svg[^>]*>/,m=>m.replace(/ width="[^"]*"| height="[^"]*"/g,'')+'')+'<p id="hint">Tap a numbered box</p>';svg=V.querySelector('svg');
 svg.setAttribute('preserveAspectRatio','xMinYMin meet');const g=document.createElementNS('http://www.w3.org/2000/svg','g');g.id='k';svg.appendChild(g);map?setMap(true):fit()}
const pt=new Map();let moved=0,pinch=null;
V.addEventListener('pointerdown',e=>{V.setPointerCapture(e.pointerId);pt.set(e.pointerId,[e.clientX,e.clientY]);moved=0;pinch=null});
V.addEventListener('pointermove',e=>{if(!pt.has(e.pointerId))return;const r=V.getBoundingClientRect(),k=vb[2]/r.width,o=pt.get(e.pointerId);
 if(pt.size===1){const dx=e.clientX-o[0],dy=e.clientY-o[1];moved+=Math.abs(dx)+Math.abs(dy);vb[0]-=dx*k;vb[1]-=dy*k;pt.set(e.pointerId,[e.clientX,e.clientY]);put();return}
 pt.set(e.pointerId,[e.clientX,e.clientY]);const[a,b]=[...pt.values()],d=Math.hypot(a[0]-b[0],a[1]-b[1]),mx=(a[0]+b[0])/2-r.left,my=(a[1]+b[1])/2-r.top;
 if(pinch){const f=pinch/d,wx=vb[0]+mx*k,wy=vb[1]+my*k;vb[2]*=f;vb[0]=wx-mx*vb[2]/r.width;vb[1]=wy-my*vb[2]/r.width;moved+=99;put()}pinch=d});
const up=e=>{pt.delete(e.pointerId);if(pt.size<2)pinch=null};V.addEventListener('pointerup',up);V.addEventListener('pointercancel',up);
V.addEventListener('click',e=>{if(moved>8||!map)return;   // pointer capture sends the click to #v, so find the box under the finger
 const r=document.elementsFromPoint(e.clientX,e.clientY).find(x=>x.getAttribute&&x.getAttribute('data-k')!=null);if(!r)return;i=+r.getAttribute('data-k');history.back()});
V.addEventListener('wheel',e=>{e.preventDefault();const r=V.getBoundingClientRect(),k=vb[2]/r.width,mx=e.clientX-r.left,my=e.clientY-r.top,wx=vb[0]+mx*k,wy=vb[1]+my*k,f=Math.exp(e.deltaY*.0015);
 vb[2]*=f;vb[0]=wx-mx*vb[2]/r.width;vb[1]=wy-my*vb[2]/r.width;put()},{passive:false});
PV.onclick=()=>{if(i>0){i--;fit()}};NX.onclick=()=>{if(i<D.p[s].length-1){i++;fit()}};
MP.onclick=()=>map?history.back():setMap(true,true);
addEventListener('popstate',()=>{if(map)setMap(false)});
S.onchange=()=>{if(map)history.back();load(+S.value)};
addEventListener('resize',()=>map?(keys(),whole()):fit());
load(s,true);
</script></body></html>
`;
}

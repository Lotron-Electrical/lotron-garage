// LIVE INPUT AND OUTPUT (Lloyd, 2026-12-09): "the user should be able to connect their own pixel mapping
// software such as resolume, elm or madrix ... so they can control the lights in the simulation themselves".
// A browser cannot hear Art-Net or sACN, so the Lotron bridge (bridge/lotron-bridge.mjs) listens for them and
// passes every universe on over a WebSocket. This file turns those universes back into pixels through the
// same patch the export pack uses, so a show built against the pack lights the sim exactly as it will light
// the rig. It also works the other way: the sim's own lights can be sent out through the bridge as Art-Net,
// to drive the real rig or to record a show into an S-Play.
(function(){
'use strict';
const Rig=window.LotronRig, WW=[1,.93,.84];          // the white channel's colour in the sim: the warm white the ceiling uses
const L={ws:null,url:'ws://127.0.0.1:8790',state:'off',unis:new Map(),last:0,srcs:[],out:null,outBuf:null,studio:null};
window.LotronLive=L;

// ---- source arbitration: live input wins while it is arriving, then the studio, then the page's own motion ----
const GAIN=2.2;                                       // full channel = the brightest the built-in motions reach, before the style boost
window.__pixSrc=function(arr,dots,t,boost){
  const c=Rig.cur;
  if(c&&c.P.px.length===dots.length){
    if(L.state==='live'&&performance.now()-L.last<2000){paintFromUnis(arr,c.P.px,boost);sendOut(arr,c,boost);return true}
    if(L.studio&&L.studio(arr,dots,t,boost,c)){sendOut(arr,c,boost);return true}}
  if(c&&L.out)sendOut(arr,c,boost);
  return false};

function paintFromUnis(arr,px,boost){
  const g=GAIN*boost/255;
  for(let i=0;i<px.length;i++){const p=px[i],u=L.unis.get(p.uni),o=p.ch-1;
    if(!u||u.length<o+4){arr[i*3]=arr[i*3+1]=arr[i*3+2]=0;continue}
    const r=u[o],gg=u[o+1],b=u[o+2],w=u[o+3];
    // DMX levels are display values: undo the gamma so the sim's linear light matches what the eye sees on the rig
    arr[i*3]=lin(r,w*WW[0])*g;arr[i*3+1]=lin(gg,w*WW[1])*g;arr[i*3+2]=lin(b,w*WW[2])*g}}
const LUT=new Float32Array(256);for(let i=0;i<256;i++)LUT[i]=Math.pow(i/255,2.2)*255;
const lin=(c,w)=>LUT[c]+LUT[Math.min(255,Math.round(w))];

// ---- output: the sim's pixels as RGBW bytes, one universe at a time, through the bridge ----
let outT=0;
function sendOut(arr,c,boost){
  if(!L.out||!L.ws||L.ws.readyState!==1)return;
  const now=performance.now();if(now-outT<25)return;outT=now;          // 40 frames a second, the S-Play's recording rate
  const px=c.P.px,n=c.P.unis;
  if(!L.outBuf||L.outBuf.length!==n)L.outBuf=Array.from({length:n},()=>new Uint8Array(512));
  const k=1/(GAIN*boost);
  for(let i=0;i<px.length;i++){const p=px[i];let r=arr[i*3]*k,g=arr[i*3+1]*k,b=arr[i*3+2]*k;
    const w=Math.max(0,Math.min(r/WW[0],g/WW[1],b/WW[2]));r-=w*WW[0];g-=w*WW[1];b-=w*WW[2];   // white channel takes the common part
    const u=L.outBuf[p.uni-1],o=p.ch-1;u[o]=byte(r);u[o+1]=byte(g);u[o+2]=byte(b);u[o+3]=byte(w)}
  for(let j=0;j<n;j++){const m=new Uint8Array(5+512);m[0]=2;m[1]=(j+1)&255;m[2]=(j+1)>>8;m[3]=0;m[4]=2;m.set(L.outBuf[j],5);L.ws.send(m)}}
const byte=v=>v<=0?0:v>=1?255:Math.round(255*Math.pow(v,1/2.2));

// ---- the bridge connection ----
function connect(){
  if(L.ws)try{L.ws.close()}catch(e){}
  set('connecting');let ws;
  try{ws=new WebSocket(L.url)}catch(e){set('nobridge');return}
  ws.binaryType='arraybuffer';L.ws=ws;
  ws.onopen=()=>{set('waiting');join()};
  ws.onerror=()=>set('nobridge');
  ws.onclose=()=>{if(L.ws===ws){L.ws=null;if(L.state!=='off')set('nobridge')}};
  ws.onmessage=e=>{
    if(typeof e.data==='string'){let m;try{m=JSON.parse(e.data)}catch(_){return}
      if(m.t==='hello')L.hello=m;
      if(m.t==='src'){L.srcs.push(m);ui()}
      if(m.t==='err'){L.err=m.msg;ui()}
      return}
    const d=new Uint8Array(e.data);if(d[0]!==1)return;
    const u=d[1]|d[2]<<8,len=d[3]|d[4]<<8;L.unis.set(u,d.slice(5,5+len));L.last=performance.now();
    if(L.state!=='live')set('live')}}
function join(){const c=Rig.cur;if(L.ws&&L.ws.readyState===1&&c)L.ws.send(JSON.stringify({t:'sacn-join',universes:Array.from({length:c.P.unis},(_,i)=>i+1)}))}
function disconnect(){set('off');if(L.ws)try{L.ws.close()}catch(e){}L.ws=null;L.unis.clear();L.srcs=[]}
function setOut(ip){L.out=ip||null;if(L.ws&&L.ws.readyState===1)L.ws.send(JSON.stringify({t:'out',target:L.out,proto:'artnet',base:1}));ui()}
function set(s){L.state=s;ui()}
addEventListener('rigpatched',()=>{join();ui()});

// ---- the Rig tab ----
const MSG={off:'Not connected',connecting:'Looking for the bridge',nobridge:'Bridge not found on this PC',waiting:'Connected. Waiting for your software',live:'Receiving'};
function ui(){
  const el=document.getElementById('rigPane');if(!el)return;const c=Rig.cur;
  const sum=el.querySelector('.rig-sum'),st=el.querySelector('.rig-state'),btn=el.querySelector('#rigLive');
  if(!c){sum.innerHTML='<div class="rk">Pixels</div><div>Downlights are not pixel mapped</div>'}
  else{const P=c.P;sum.innerHTML=[['Pixels',P.px.length.toLocaleString('en-AU')+' RGBW'],['Controllers',`${P.octos} Octo Mk3 · ${P.ports.length} port${P.ports.length>1?"s":""}`],
    ['Universes',`1 to ${P.unis}`],['Player',P.splays>1?`${P.splays} S-Play`:'1 S-Play']].map(([k,v])=>`<div class="rk">${k}</div><div>${v}</div>`).join('')}
  el.querySelector('#rigDl').disabled=!c;
  st.textContent=MSG[L.state]+(L.state==='live'&&L.srcs.length?` from ${L.srcs.map(s=>s.name||s.from).join(', ')}`:'');
  st.dataset.s=L.state;btn.textContent=L.state==='off'?'Connect':'Disconnect';
  el.querySelector('.rig-help').hidden=L.state!=='nobridge';
  el.querySelector('#rigOutBtn').textContent=L.out?'Stop sending':'Send';}

function mount(){
  const d=document.getElementById('designer');if(!d||document.getElementById('rigPane'))return;
  const tabs=d.querySelector('.tabs'),b=document.createElement('button');b.dataset.tab='rig';b.setAttribute('role','tab');b.textContent='Rig';tabs.appendChild(b);
  const p=document.createElement('div');p.className='pane';p.dataset.pane='rig';p.id='rigPane';p.hidden=true;
  p.innerHTML=`
  <div class="rig-sum"></div>
  <button class="rig-wide" id="rigDl" type="button">Download pixel map pack</button>
  <a class="rig-wide rig-studio" href="studio.html">Open the animation studio</a>
  <div class="rig-lbl">Live input</div>
  <div class="rig-row"><span class="rig-state">Not connected</span><button id="rigLive" type="button">Connect</button></div>
  <div class="rig-help" hidden>
    <div><b>1</b> Run the Lotron bridge on this PC</div>
    <div><b>2</b> Send Art-Net or sACN from Resolume, ELM or MADRIX to this PC</div>
    <div><b>3</b> Use the universes in the pack</div></div>
  <div class="rig-lbl">Send to the real rig</div>
  <div class="rig-row"><input id="rigOut" type="text" inputmode="decimal" placeholder="S-Play or Octo IP" aria-label="S-Play or Octo IP address"><button id="rigOutBtn" type="button">Send</button></div>`;
  tabs.parentNode.insertBefore(p,d.querySelector('.build'));
  b.addEventListener('click',()=>{d.querySelectorAll('.tabs button').forEach(x=>{x.classList.toggle('on',x===b);x.setAttribute('aria-selected',String(x===b))});
    d.querySelectorAll('.pane').forEach(x=>x.hidden=x!==p);if(!Rig.cur)Rig.rebuild();ui()});
  // the page's own tab handler hides every pane but its own, ours included
  p.querySelector('#rigDl').onclick=()=>Rig.download();
  p.querySelector('#rigLive').onclick=()=>L.state==='off'?connect():disconnect();
  p.querySelector('#rigOutBtn').onclick=()=>{if(L.out){setOut(null);return}const ip=p.querySelector('#rigOut').value.trim();
    if(!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)){p.querySelector('#rigOut').focus();return}if(L.state==='off')connect();setOut(ip)};
  ui()}

const css=document.createElement('style');css.textContent=`
.rig-sum{display:grid;grid-template-columns:120px 1fr;row-gap:6px;font-size:12px;color:var(--bone)}
.rig-sum .rk,.rig-lbl{font-size:10px;letter-spacing:.3em;text-transform:uppercase;color:var(--mute);line-height:1.9}
.rig-lbl{margin-top:6px}
.designer .rig-wide{border-color:rgba(239,234,226,.3);color:var(--bone);padding:11px;min-height:44px}
.designer .rig-wide:disabled{opacity:.4}
.designer .rig-studio,.designer .rig-studio:link,.designer .rig-studio:visited{display:block;text-align:center;border:1px solid var(--gold);color:var(--bone);font:400 12px var(--sans);letter-spacing:.06em}
.rig-row{display:grid;grid-template-columns:1fr auto;gap:8px;align-items:center;font-size:12px}
.designer .rig-row button{border-color:rgba(239,234,226,.3);color:var(--bone);min-height:40px;padding:0 14px}
.rig-state{color:var(--mute);line-height:1.5}.rig-state[data-s=live]{color:#9fe3a8}.rig-state[data-s=nobridge]{color:#e6b17a}
.rig-help{display:grid;gap:6px;font-size:12px;line-height:1.5;color:var(--mute)}.rig-help[hidden]{display:none}.rig-help b{color:var(--gold);margin-right:8px}
.rig-row input{min-width:0;min-height:40px;background:transparent;border:1px solid rgba(239,234,226,.25);color:var(--bone);font:400 13px var(--sans);padding:0 10px}`;
document.head.appendChild(css);
if(document.readyState==='loading')addEventListener('DOMContentLoaded',mount);else mount();
})();

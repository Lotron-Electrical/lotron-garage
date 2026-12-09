// THE PIXEL MAP (Lloyd, 2026-12-09): "once the lighting rig is installed, we can just load the file in right
// away and no pixel mapping is required on site". The garage design already knows where every pixel is, so
// this file decides how each one is wired (run, controller, port, universe, channel) and writes the files the
// installer loads: a master CSV, an ENTTEC ELM 3D CSV, a MADRIX patch CSV, a Resolume channel table, the
// Octo port settings sheet, a plan image and the rig as JSON. The same patch drives the live input and the
// studio, so what plays in the sim is byte for byte what the rig will receive.
//
// Wiring rules, chosen so the installer never has to think:
//   every pixel is RGBW, 4 channels, 128 pixels to a universe, so a pixel never straddles two universes;
//   each Octo Mk3 port starts on a fresh universe (port p of the job starts at universe 1 + 8p), which is
//   what the Octo does by itself when a port's first universe is set and the rest auto-increment;
//   a run is never split across ports; runs fill a port in order until the next would not fit;
//   dot ceilings run in columns door to back, every other column back to door, so one string snakes through;
//   bar ceilings follow the extrusion runs in the order they were drawn.
(function(){
'use strict';
const CH_PER_PX=4, PX_PER_UNI=128, UNI_PER_PORT=8, PORTS_PER_OCTO=4, SPLAY_UNI=32;

// split the design's pixels into runs, in wiring order. Returns [{name, idx:[pixel indices]}].
function runsOf(R){
  const d=R.dots, out=[];
  if(!d.length)return out;
  if(R.kind==='bar'){
    // run() in the page writes round(L/pitch) pixels per segment, in segment order: walk the same counts
    let k=0;
    R.segs.forEach((s,i)=>{const n=Math.max(1,Math.round(s[3]/R.pitch)),idx=[];for(let j=0;j<n&&k<d.length;j++)idx.push(k++);out.push({name:'Bar '+(i+1),idx})});
    if(k<d.length)out.push({name:'Bar '+(out.length+1),idx:d.slice(k).map((_,j)=>k+j)});
    return out}
  // dots: group by column (same x to the millimetre), door end first, alternate columns reversed
  const cols=new Map();
  d.forEach((p,i)=>{const key=Math.round(p[0]*1000);if(!cols.has(key))cols.set(key,[]);cols.get(key).push(i)});
  [...cols.keys()].sort((a,b)=>a-b).forEach((key,ci)=>{
    const idx=cols.get(key).sort((a,b)=>d[a][1]-d[b][1]);            // the roller door is in the back wall, at -z: data starts there
    if(ci&1)idx.reverse();
    out.push({name:'Column '+(ci+1),idx})});
  return out}

// the patch: one record per pixel, in pixel index order (the order the sim paints in)
function patch(R,opt={}){
  const cap=Math.min(opt.portCap||1024,PX_PER_UNI*UNI_PER_PORT), runs=runsOf(R), px=new Array(R.dots.length), ports=[];
  let port=null;
  const newPort=()=>{const g=ports.length;port={g,octo:Math.floor(g/PORTS_PER_OCTO)+1,port:g%PORTS_PER_OCTO+1,uni0:1+g*UNI_PER_PORT,n:0,runs:[]};ports.push(port)};
  for(const r of runs){
    // a run longer than a whole port is split at the port limit (say so on the sheet), otherwise it moves to a fresh port
    let rest=r.idx.slice(),part=0;
    while(rest.length){
      if(!port||(port.n+Math.min(rest.length,cap)>cap&&port.n>0))newPort();
      const take=rest.splice(0,cap-port.n);
      port.runs.push({name:r.name+(part||rest.length?` part ${part+1}`:''),from:port.n,n:take.length});part++;
      for(const i of take){const k=port.n++,y=R.kind==='bar'?R.GH-.05:R.GH-.002;
        px[i]={id:i+1,octo:port.octo,port:port.port,run:r.name,k,uni:port.uni0+Math.floor(k/PX_PER_UNI),ch:(k%PX_PER_UNI)*CH_PER_PX+1,
          x:Math.round(R.dots[i][0]*1000),y:Math.round(y*1000),z:Math.round(R.dots[i][1]*1000)}}}}
  const unis=ports.length?ports[ports.length-1].uni0+Math.ceil(ports[ports.length-1].n/PX_PER_UNI)-1:0;
  return {px,ports,runs,unis,octos:ports.length?ports[ports.length-1].octo:0,splays:Math.ceil(unis/SPLAY_UNI)}}

// ---- files ----
const csv=rows=>rows.map(r=>r.map(v=>{v=String(v);return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v}).join(',')).join('\r\n')+'\r\n';
function files(R,P){
  const out={}, px=P.px;
  out['pixels.csv']=csv([['pixel','octo','port','run','index_on_port','universe','channel','artnet_universe','x_mm','y_mm','z_mm'],
    ...px.map(p=>[p.id,p.octo,p.port,p.run,p.k+1,p.uni,p.ch,p.uni-1,p.x,p.y,p.z])]);
  // ELM 3D shape CSV, after ENTTEC's support article. ELM's own "Save template" is the authority: check the header against it once.
  out['elm/elm_3d.csv']=csv([['x','y','z','pixel_type','bit_depth','protocol','universe','start_channel'],
    ...px.map(p=>[p.x,p.y,p.z,'RGBW',8,'Art-Net',p.uni-1,p.ch])]);
  // MADRIX works on a voxel grid: one cell per pixel pitch, X across the garage, Y from the door back, Z 0
  const pitch=R.kind==='bar'?R.pitch:R.dotSp, mx=Math.min(...px.map(p=>p.x)), mz=Math.max(...px.map(p=>p.z));
  out['madrix/madrix_patch.csv']=csv([['Product','Display Name','Fixture ID','Position X','Position Y','Position Z','DMX Universe','DMX Channel'],
    ...px.map(p=>['Lotron RGBW Pixel','Pixel '+p.id,p.id,Math.round((p.x-mx)/1000/pitch),Math.round((mz-p.z)/1000/pitch),0,p.uni,p.ch])]);
  // Resolume has no import: a table of where each pixel sits on a 1920 x 1080 canvas, for the Advanced Output
  const xs=px.map(p=>p.x),zs=px.map(p=>p.z),x0=Math.min(...xs),x1=Math.max(...xs),z0=Math.min(...zs),z1=Math.max(...zs);
  const sc=Math.min(1800/Math.max(1,x1-x0),1000/Math.max(1,z1-z0)),ox=(1920-(x1-x0)*sc)/2,oy=(1080-(z1-z0)*sc)/2;
  out['resolume/resolume_pixels.csv']=csv([['pixel','canvas_x','canvas_y','universe','channel','artnet_universe'],
    ...px.map(p=>[p.id,Math.round(ox+(p.x-x0)*sc),Math.round(oy+(z1-p.z)*sc),p.uni,p.ch,p.uni-1])]);
  out['rig.json']=JSON.stringify({v:1,made:new Date().toISOString(),room:{w:R.GW,d:R.GD,h:R.GH},style:R.style,kind:R.kind,
    pixel:{type:'RGBW',channels:CH_PER_PX,perUniverse:PX_PER_UNI},ports:P.ports,pixels:px},null,1);
  out['octo-settings.html']=sheet(R,P);
  out['README.txt']=readme(R,P);
  return out}

function sheet(R,P){
  const rows=P.ports.map(p=>`<tr><td>Octo ${p.octo}</td><td>Port ${p.port}</td><td>${p.n}</td><td>${p.uni0}</td><td>${p.uni0-1}</td><td>1</td><td>${p.runs.map(r=>`${r.name} (${r.n})`).join('<br>')}</td></tr>`).join('');
  return `<!doctype html><meta charset="utf-8"><title>Octo Mk3 port settings</title>
<style>body{font:14px/1.5 Arial,sans-serif;margin:32px;color:#111}h1{font-size:20px;margin:0 0 4px}p{margin:0 0 16px;color:#555}
table{border-collapse:collapse}th,td{border:1px solid #999;padding:6px 10px;text-align:left;vertical-align:top}th{background:#eee}</style>
<h1>Octo Mk3 port settings</h1><p>${R.GW.toFixed(1)} × ${R.GD.toFixed(1)} m garage, ${R.style} ceiling, ${P.px.length} RGBW pixels, ${P.unis} universes.</p>
<table><tr><th>Controller</th><th>Port</th><th>Pixels</th><th>First universe (sACN)</th><th>First universe (Art-Net)</th><th>Start address</th><th>Runs, in data order</th></tr>${rows}</table>
<p style="margin-top:16px">Every port: LED colour order RGBW, 8 bit. Later universes on a port auto-increment.</p>
<p>${P.splays>1?`Needs ${P.splays} S-Play units (32 universes each).`:'Fits one S-Play (32 universes).'}</p>`}

function readme(R,P){
  return [
'LOTRON PIXEL MAP PACK',
`Garage ${R.GW.toFixed(1)} x ${R.GD.toFixed(1)} x ${R.GH.toFixed(1)} m, ${R.style} ceiling`,
`${P.px.length} RGBW pixels, ${P.ports.length} ports, ${P.octos} Octo Mk3, ${P.unis} universes`,
'',
'FILES',
'pixels.csv            every pixel: controller, port, run, universe, channel, position in mm',
'octo-settings.html    what to set on each Octo port',
'elm/elm_3d.csv        ENTTEC ELM: Pixel mapping > import 3D CSV',
'madrix/madrix_patch.csv  MADRIX 5: Patch Editor > File > Import Fixture List',
'resolume/resolume_pixels.csv  Resolume: where each pixel sits on a 1920 x 1080 canvas',
'layout.png            plan view, door at the bottom, runs numbered',
'rig.json              the whole map, for the Lotron tools',
'',
'NUMBERING',
'Universes are counted from 1 (sACN). Art-Net counts from 0, so Art-Net universe = universe - 1.',
'Each pixel uses 4 channels in the order R, G, B, W. 128 pixels fill one universe.',
'Positions: x across the garage, y up from the floor, z from the roller door (negative) toward the open front, in millimetres, origin floor centre.',
'',
'CHECK ONCE',
'ELM: compare elm_3d.csv with ELM\'s own "Save template" header before the first job.',
'MADRIX: map the product "Lotron RGBW Pixel" to a generic 4 channel RGBW fixture when asked.',
''].join('\r\n')}

// plan view image: pixels as dots, run starts marked, door at the bottom
function layoutPNG(R,P){
  const W=1600,H=Math.round(1600*R.GD/R.GW)+120,c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d');
  g.fillStyle='#fff';g.fillRect(0,0,W,H);const s=(W-80)/(R.GW*1000),X=x=>40+(x+R.GW*500)*s,Y=z=>40+(R.GD*500-z)*s;
  g.strokeStyle='#999';g.strokeRect(X(-R.GW*500),Y(R.GD*500),R.GW*1000*s,R.GD*1000*s);
  g.fillStyle='#333';g.font='16px Arial';g.fillText('Roller door',W/2-40,Y(-R.GD*500)+28);
  const hue=p=>`hsl(${(p.octo*4+p.port)*47%360},70%,42%)`;
  for(const p of P.px){g.fillStyle=hue(p);g.fillRect(X(p.x)-2,Y(p.z)-2,4,4)}
  g.font='12px Arial';
  for(const port of P.ports){const first=P.px.find(p=>p.octo===port.octo&&p.port===port.port&&p.k===0);if(!first)continue;
    g.fillStyle='#000';g.beginPath();g.arc(X(first.x),Y(first.z),6,0,7);g.fill();g.fillText(`Octo ${port.octo} P${port.port} in`,X(first.x)+8,Y(first.z)-6)}
  return new Promise(r=>c.toBlob(b=>b.arrayBuffer().then(a=>r(new Uint8Array(a))),'image/png'))}

// ---- a small zip writer (stored, no compression): enough for a handful of text files and one PNG ----
const CRC=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
const crc32=b=>{let c=0xFFFFFFFF;for(let i=0;i<b.length;i++)c=CRC[(c^b[i])&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0};
function zip(entries){
  const enc=new TextEncoder(),parts=[],cd=[];let off=0;
  for(const [name,data] of entries){
    const nb=enc.encode(name),d=typeof data==='string'?enc.encode(data):data,crc=crc32(d);
    const h=new DataView(new ArrayBuffer(30));h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x0800,true);
    h.setUint32(14,crc,true);h.setUint32(18,d.length,true);h.setUint32(22,d.length,true);h.setUint16(26,nb.length,true);
    parts.push(new Uint8Array(h.buffer),nb,d);
    const c=new DataView(new ArrayBuffer(46));c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x0800,true);
    c.setUint32(16,crc,true);c.setUint32(20,d.length,true);c.setUint32(24,d.length,true);c.setUint16(28,nb.length,true);c.setUint32(42,off,true);
    cd.push(new Uint8Array(c.buffer),nb);off+=30+nb.length+d.length}
  const cdLen=cd.reduce((a,b)=>a+b.length,0),e=new DataView(new ArrayBuffer(22));
  e.setUint32(0,0x06054b50,true);e.setUint16(8,entries.length,true);e.setUint16(10,entries.length,true);e.setUint32(12,cdLen,true);e.setUint32(16,off,true);
  return new Blob([...parts,...cd,new Uint8Array(e.buffer)],{type:'application/zip'})}

function save(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();
  setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1000)}

// ---- the live rig: the patch for the current design, rebuilt whenever the design changes ----
const Rig=window.LotronRig={patch,runsOf,files,zip,crc32,PX_PER_UNI,CH_PER_PX,opt:{portCap:1024},cur:null,
  rebuild(){const R=window.__rigInfo&&window.__rigInfo();if(!R||R.dl||!R.dots.length){this.cur=null}else this.cur={R,P:patch(R,this.opt)};
    dispatchEvent(new Event('rigpatched'));return this.cur},
  async download(){const c=this.cur||this.rebuild();if(!c)return false;const f=files(c.R,c.P);f['layout.png']=await layoutPNG(c.R,c.P);
    save(zip(Object.entries(f)),`lotron-pixel-map-${c.R.style}-${c.P.px.length}px.zip`);return true}};
addEventListener('rigchange',()=>Rig.rebuild());
})();

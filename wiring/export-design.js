async()=>{ // run by export-design.py in the page: Lloyd's 00:17 screenshot design
  window.__enter('garage');
  await new Promise(r=>setTimeout(r,1500));
  const b=document.querySelector('button[data-sp="150"]'); if(b) b.click();
  await new Promise(r=>setTimeout(r,800));
  window.__hid({cove:true,graze:true,kick:true});
  await new Promise(r=>setTimeout(r,500));
  const p=window.__power(), R=p.cur, info=window.__rigInfo(), r3=v=>Math.round(v*1000)/1000, pt=q=>[r3(q[0]),r3(q[1])];
  return {src:'window.__power() + window.__rigInfo(), lotron-garage index.html @'+document.querySelector('meta[name=build]')?.content,
    room:{w:info.GW,d:info.GD,h:info.GH,dotSp:info.dotSp},
    eq:R.eq, E:R.Efit, nb:R.nb, H:R.H, rise:r3(R.rise), top:r3(R.top), boxY:p.parts.boxY,
    ctl:p.parts.ctl, dot:p.parts.dot, bar:p.parts.bar, psu:p.parts.psu, inj:p.parts.inj, cap:p.parts.cap, encl:p.parts.encl, din:p.parts.din, cu:p.parts.cu,
    tail:p.parts.tail, csaMax:p.parts.csaMax, vd:p.parts.vd, vdF:p.parts.vdF, load:p.parts.load, mains:p.parts.mains,
    chains:R.chains.map(c=>({n:c.n,uni:c.uni,od:c.od,remote:c.remote,lead:r3(c.lead),node:c.node?R.nodes.indexOf(c.node):-1,pts:c.pts.map(pt),
      secs:c.secs.map(s=>({at:pt(s.at),n:s.n,I:r3(s.I),dv:r3(s.dv),len:r3(s.len),Lf:r3(s.Lf),csa:s.csa,dvF:r3(s.dvF)}))})),
    nodes:R.nodes.map(n=>({at:pt(n.at),k:n.k})), locs:R.locs.length,
    oct:R.oct, octM:R.octM, psus:R.psus, psB:R.psB, bins:R.bins.map(r3), peak:r3(R.peak), pin:r3(R.pin), ipk:r3(R.ipk), per:R.per, circ:R.circ, circ2:R.circ2,
    cB:R.cB, heat:r3(R.heat), feed:R.feed, worst:r3(R.worst), data:r3(R.data), cat6:r3(R.cat6), strings:R.strings, uni:R.uni, steps:R.steps, bom:p.bom,
    hidden:(({price,...h})=>h)(window.__hid()),   // no sell price in a file the public site serves
    doors:{house:(()=>{const z=Math.min(info.GD/2-1.1,info.GD/2-.82/2-.45);return {wall:'x+',z0:r3(z-.41),z1:r3(z+.41)}})(),
           roller:{wall:'z-',w:r3(Math.min(info.GW-.8,Math.max(2.6,info.GW*.68)))}},
    dots:info.dots.length}
}

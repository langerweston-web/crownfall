/* ===== gfx_perf_ops (graphics): per-tick caches for economy lookups + throttled autosave ===== */
(function(){
  let ver=0; const bump=()=>{ver++;};
  const wrapBump=(get,set)=>{const f=get(); if(typeof f!=="function")return; set(function(){try{return f.apply(this,arguments);}finally{bump();}});};
  if(typeof applyCap==="function") wrapBump(()=>applyCap,v=>applyCap=v);
  if(typeof annexPuppet==="function") wrapBump(()=>annexPuppet,v=>annexPuppet=v);
  if(typeof invalidateLand==="function") wrapBump(()=>invalidateLand,v=>invalidateLand=v);
  let pKey="", own=new Map(), coast=new Map();
  function provTables(){ const k=(state.tick|0)+"|"+ver+"|"+(state.mapVer||0);
    if(k!==pKey){ own=new Map(); coast=new Map(); for(const p of provinces){ own.set(p.owner,(own.get(p.owner)||0)+1); if(p.coastal) coast.set(p.owner,(coast.get(p.owner)||0)+1);} pKey=k; } }
  hasPort=function(n){ if(!n||!n.alive)return false; provTables(); return (coast.get(n.id)||0)>0; };
  portCount=function(n){ if(!n)return 0; provTables(); return coast.get(n.id)||0; };
  nCount=function(id){ provTables(); return own.get(id)||0; };
  if(typeof readyKind==="function"){ let bKey="", tbl=new Map();
    readyKind=function(n,kind){ if(!n)return 0; ensureBuildings(); const bs=state.buildings; const k=(state.tick|0)+"|"+ver+"|"+bs.length;
      if(k!==bKey){ tbl=new Map(); for(const b of bs){ const kk=b.owner+"|"+b.kind; tbl.set(kk,(tbl.get(kk)||0)+bldgMul(b)); } bKey=k; }
      return tbl.get(n.id+"|"+kind)||0; }; }
  if(typeof techMul==="function"){ const orig=techMul; const cache=new Map();
    techMul=function(n,key,base){ if(!n||!n.techs) return base==null?1:base;
      let c=cache.get(n.id); const sig=state.tick|0; if(!c||c.sig!==sig){ c={sig,m:Object.create(null)}; cache.set(n.id,c); }
      let v=c.m[key]; if(v===undefined){ v=orig(n,key,1); c.m[key]=v; } return (base==null?1:base)*v; }; }
  // trade partners and neighbours: once per nation per tick
  const perTick=(get,set)=>{const f=get(); if(typeof f!=="function")return; let key="",m=new Map();
    set(function(a){ const k=(state.tick|0)+"|"+(state.phase||""); if(k!==key){key=k;m=new Map();}
      const id=(a&&typeof a==="object")?a.id:a; let r=m.get(id); if(r===undefined){r=f.apply(this,arguments);m.set(id,r);} return Array.isArray(r)?r.slice():r; });};
  if(typeof tradePartners==="function") perTick(()=>tradePartners,v=>tradePartners=v);
  if(typeof neighNats==="function") perTick(()=>neighNats,v=>neighNats=v);
  // autosave was a full JSON save every 3 ticks (a visible hitch); now at most every 20s, plus on leaving the page
  if(typeof autosave==="function"){
    const save=autosave; let lastSave=0;
    autosave=function(force){ const t=performance.now(); if(force!==true && t-lastSave<20000) return; lastSave=t; return save(); };
    const flush=()=>{ try{ save(); lastSave=performance.now(); }catch(e){} };
    window.addEventListener("beforeunload",flush);
    document.addEventListener("visibilitychange",()=>{ if(document.hidden) flush(); });
  }
})();
/* ===== gfx_perf_ops: globe view. The globe repainted every province (and blurred every
   player-province border separately) on every frame, even while paused (~2 fps with many units).
   Now the globe disc is painted once into an offscreen canvas per camera position and reused;
   battle flashes, hover and attack outlines are drawn on top. While the globe spins it skips the blur. */
(function(){
  if(typeof drawGlobeFrame!=="function") return;
  let gver=0;
  if(typeof invalidateLand==="function"){ const f=invalidateLand; invalidateLand=function(){ gver++; return f.apply(this,arguments); }; }
  function paintDisc(c,w,h,moving,noBlur){
    const cx=w/2, cy=h/2+4, R=globe.r;
    const bg=c.createLinearGradient(0,0,0,h); bg.addColorStop(0,"#050814"); bg.addColorStop(1,"#070d17");
    c.fillStyle=bg; c.fillRect(0,0,w,h);
    const glow=c.createRadialGradient(cx,cy,R*0.92,cx,cy,R*1.16);
    glow.addColorStop(0,"rgba(110,190,255,0)"); glow.addColorStop(0.55,"rgba(80,170,255,0.08)");
    glow.addColorStop(0.85,"rgba(120,200,255,0.28)"); glow.addColorStop(1,"rgba(10,20,40,0)");
    c.fillStyle=glow; c.beginPath(); c.arc(cx,cy,R*1.16,0,Math.PI*2); c.fill();
    const ox=cx-R*0.35, oy=cy-R*0.4;
    const oc=c.createRadialGradient(ox,oy,R*0.1,cx,cy,R);
    oc.addColorStop(0,"#3a8fb8"); oc.addColorStop(0.35,"#1c5d7e"); oc.addColorStop(0.7,"#0e3a55"); oc.addColorStop(1,"#071e30");
    c.fillStyle=oc; c.beginPath(); c.arc(cx,cy,R,0,Math.PI*2); c.fill();
    c.save(); c.beginPath(); c.arc(cx,cy,R,0,Math.PI*2); c.clip();
    const shade=c.createLinearGradient(cx-R,cy,cx+R,cy);
    shade.addColorStop(0,"rgba(0,0,0,0.28)"); shade.addColorStop(0.45,"rgba(0,0,0,0)"); shade.addColorStop(1,"rgba(255,240,210,0.08)");
    c.fillStyle=shade; c.fillRect(cx-R,cy-R,R*2,R*2);
    const land=()=>{
    const G=GFX18; G.gpaths=new Map();
    for(const p of provinces){
      if(!p._gVis||!p._gPath)continue;
      const nat=nations[p.owner]; if(!nat)continue;
      let gp=G.gpaths.get(p.owner); if(!gp){ gp=new Path2D(); G.gpaths.set(p.owner,gp); } gp.addPath(p._gPath);
      const col=hexRgb(displayColor(nat));
      let r=col.r,g=col.g,b=col.b;
      const tt=typeof terrainTint==="function"?terrainTint(p,r,g,b):[r,g,b];
      const lit=p._gLit||0.8;
      r=clamp(tt[0]*lit,0,255); g=clamp(tt[1]*lit,0,255); b=clamp(tt[2]*lit,0,255);
      if(p.nukeScar){r=lerp(r,40,0.45);g=lerp(g,40,0.45);b=lerp(b,36,0.4);}
      c.fillStyle=rgb(r,g,b); c.fill(p._gPath,"evenodd");
      if(G.occupied&&G.occupied(p)){
        const H=nations[GFX18.home?GFX18.home[p.id]:p.owner];
        if(H){ c.fillStyle=displayColor(H); c.globalAlpha=0.9; c.fill(p._gPath,"evenodd"); c.globalAlpha=1;
          const pt=G.pattern(c,displayColor(nat)); try{pt.setTransform(new DOMMatrix());}catch(e){} c.fillStyle=pt; c.fill(p._gPath,"evenodd"); }
      }
    }
    c.lineJoin="round"; c.lineWidth=0.6;
    for(const p of provinces){
      if(!p._gVis||!p._gPath)continue;
      const nat=nations[p.owner]; if(!nat)continue;
      c.strokeStyle=shadeColor(displayColor(nat),0.45); c.stroke(p._gPath);
    }
    // country borders: dark casing + each country's colour just inside
    c.lineWidth=2; c.strokeStyle="rgba(6,8,14,0.85)";
    for(const [oid,gp] of G.gpaths){ const n=nations[oid]; if(n&&n.alive) c.stroke(gp); }
    if(!moving){
      c.lineWidth=3.4;
      for(const [oid,gp] of G.gpaths){ const n=nations[oid]; if(!n||!n.alive) continue;
        const k=hexRgb(displayColor(n)); c.strokeStyle=rgb(k.r+(255-k.r)*0.35,k.g+(255-k.g)*0.35,k.b+(255-k.b)*0.35); G.edge(c,gp,gp); }
      c.lineWidth=1; c.strokeStyle="rgba(6,8,14,0.9)";
      for(const [oid,gp] of G.gpaths){ const n=nations[oid]; if(n&&n.alive) c.stroke(gp); }
      c.lineWidth=2.6; c.strokeStyle="rgba(205,52,40,0.85)";
      for(const [a,b] of G.warPairs()){ if(a===state.player||b===state.player) continue; const A=G.gpaths.get(a),B=G.gpaths.get(b); if(A&&B){ G.edge(c,A,B); G.edge(c,B,A); } }
    }
    };
    const land2=()=>{ GFX21.tint=true; try{ land(); } finally{ GFX21.tint=false; } };
    if(typeof GFX18!=="undefined"){ GFX18.cb=land2; paintLand(c,1,true); if(GFX18.cb){ GFX18.cb=null; land2(); } } else land2();
    if(!moving&&GFX18.gpaths){ try{ const all=new Path2D(); for(const gp of GFX18.gpaths.values()) all.addPath(gp);
      const pt=c.createPattern(GFX21.landNoise(),"repeat"); c.save(); c.globalCompositeOperation="soft-light"; c.globalAlpha=0.35; c.fillStyle=pt; c.fill(all,"evenodd");
      const hp=c.createPattern(GFX21.hillTile(),"repeat"); try{ hp.setTransform(new DOMMatrix().scaleSelf(0.6,0.6)); }catch(e){} c.globalCompositeOperation="overlay"; c.globalAlpha=0.5; c.fillStyle=hp; c.fill(all,"evenodd"); c.restore(); }catch(e){} }
    if(state.player>=0){
      // one combined path, blurred once (was one blur per province)
      const all=new Path2D();
      for(const p of provinces) if(p.owner===state.player&&p._gVis&&p._gPath) all.addPath(p._gPath);
      c.lineWidth=2.4; c.strokeStyle="rgba(236,201,112,0.95)";
      if(!moving&&!noBlur){ c.shadowColor="rgba(236,201,112,0.55)"; c.shadowBlur=8; c.stroke(all); c.shadowBlur=0; }
      else { c.save(); c.globalAlpha=0.35; c.lineWidth=6; c.stroke(all); c.restore(); c.stroke(all); }   // v2.6: blur-free glow while turning
    }
    c.restore();
  }
  /* (v2.6: this vector globe is now only the fallback; the projected-texture globe in GFX25 below replaces it.)
     v2.6: the globe never drops detail while it turns. Moving frames are the same full-detail picture
     (texture, hills, borders, names) painted at an adaptive lower resolution (names stay sharp: they are
     drawn on top at full resolution); once the globe has been still for 150 ms the full-resolution
     picture is painted once and reused (no repaint while idle; it refreshes only when owners, colours or
     wars change). "Moving" comes from the camera itself, not globe.dirty (hover hit-tests cleared that
     flag, so every drag frame used to repaint the full-resolution globe, blur included). */
  const gm={cv:null,q:0.7,key:"",lastKey:"",moveT:-1e9,lastT:0,ema:16,sigT:-1e9,sig:"",n:0};
  function gsig(now){
    if(now-gm.sigT<400) return gm.sig; gm.sigT=now;
    let a=0; for(let i=0;i<provinces.length;i++) a=(a*31+provinces[i].owner*7+(provinces[i].nukeScar?3:0))|0;
    let s=a+"|"+state.player+"|"+(gfxLite()?1:0);
    for(const n of nations){ if(n.alive){ s+=","+displayColor(n); if(n.wars&&n.wars.length) s+=":"+n.wars.join("."); } }
    return gm.sig=s;
  }
  const GS=window.__CF_GSTAT={rebuild:0,moving:0,still:0,q:0.7};
  drawGlobeFrame=function(){
    const {cssW:w,cssH:h,dpr}=view;
    if(!w)return;
    if(!globe.r) globeFit();
    if(globe.dirty) buildGlobePaths();
    const now=performance.now();
    const camKey=[globe.lon.toFixed(3),globe.lat.toFixed(3),globe.r.toFixed(2),w|0,h|0,dpr].join("|");
    if(camKey!==gm.lastKey){ gm.lastKey=camKey; gm.moveT=now; }
    const moving=now-gm.moveT<150;
    const dtF=now-(gm.lastT||now); gm.lastT=now;
    const W=Math.max(1,w*dpr|0), H=Math.max(1,h*dpr|0);
    if(moving){
      // adaptive resolution: aim for ~30+ fps while turning, sharpen back up when there is headroom
      if(dtF>0&&dtF<400){ gm.ema=gm.ema*0.7+dtF*0.3; if(gm.ema>30) gm.q=Math.max(0.4,gm.q*0.9); else if(gm.ema<20) gm.q=Math.min(1,gm.q*1.05); }
      const q=gfxLite()?Math.min(gm.q,0.6):gm.q;
      const mw=Math.max(1,Math.ceil(W*q)), mh=Math.max(1,Math.ceil(H*q));
      if(!gm.mv||gm.mv.width!==mw||gm.mv.height!==mh){ gm.mv=document.createElement("canvas"); gm.mv.width=mw; gm.mv.height=mh; }
      const c=gm.mv.getContext("2d"); c.setTransform(1,0,0,1,0,0); c.clearRect(0,0,mw,mh);
      c.setTransform(dpr*q,0,0,dpr*q,0,0); paintDisc(c,w,h,false,true);
      ctx.setTransform(1,0,0,1,0,0); ctx.imageSmoothingEnabled=true; ctx.drawImage(gm.mv,0,0,mw,mh,0,0,mw/q,mh/q);
      gm.key=""; GS.moving++; GS.q=+q.toFixed(2);
    } else {
      if(!gm.cv||gm.cv.width!==W||gm.cv.height!==H){ gm.cv=document.createElement("canvas"); gm.cv.width=W; gm.cv.height=H; gm.key=""; }
      const key=camKey+"|"+gver+"|"+(state.mapVer||0)+"|"+gsig(now);
      if(gm.key!==key){
        const c=gm.cv.getContext("2d"); c.setTransform(1,0,0,1,0,0); c.clearRect(0,0,W,H);
        c.setTransform(dpr,0,0,dpr,0,0); paintDisc(c,w,h,false,false); gm.key=key; GS.rebuild++;
      } else GS.still++;
      ctx.setTransform(1,0,0,1,0,0); ctx.drawImage(gm.cv,0,0);
    }
    gm.moving=moving;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    for(const p of provinces){
      if(!(p.flash>0))continue;
      if(p._gVis&&p._gPath){
        const nat=nations[p.owner]; const col=hexRgb(displayColor(nat||{color:"#888"}));
        const lit=p._gLit||0.8;
        ctx.fillStyle=rgb(lerp(col.r*lit,255,p.flash*0.55),lerp(col.g*lit,255,p.flash*0.55),lerp(col.b*lit,210,p.flash*0.35));
        ctx.fill(p._gPath,"evenodd");
      }
      p.flash=Math.max(0,p.flash-0.03);
    }
    const hover=state.hover>=0?provinces[state.hover]:null;
    if(hover&&hover._gPath){ctx.lineWidth=2;ctx.strokeStyle="rgba(255,255,255,0.9)";ctx.stroke(hover._gPath);}
    if(state.attackTarget>=0){const tp=provinces[state.attackTarget]; if(tp&&tp._gPath){ctx.lineWidth=3;ctx.strokeStyle="rgba(255,80,60,0.95)";ctx.stroke(tp._gPath);}}
    try{ GFX18.liveGlobe(ctx,performance.now()); }catch(e){}
    drawGlobeOverlays();
    drawUnitsGlobe();
    drawGlobeLabels();
    drawParticlesGlobe();
    drawMinimap();
  };
  try{ (window.CROWNFALL||(window.CROWNFALL={})).globeMoving=()=>!!gm.moving; }catch(e){}
})();
/* ===== gfx_perf_ops: unit shadows. Every figure built a new radial gradient every frame
   (thousands per frame with a few hundred units, on the flat map and the globe). Now one shadow
   image is drawn once and stamped, which looks the same. */
(function(){
  if(typeof Unit3D==="undefined") return;
  const K=6, W=17*K, H=6*K;
  const sp=document.createElement("canvas"); sp.width=W; sp.height=H;
  const c=sp.getContext("2d");
  const cx=W/2, cy=H/2;
  const g=c.createRadialGradient(cx,cy,0,cx,cy,10*K);
  g.addColorStop(0,"rgba(0,0,0,0.55)"); g.addColorStop(0.6,"rgba(0,0,0,0.28)"); g.addColorStop(1,"rgba(0,0,0,0)");
  c.fillStyle=g; c.beginPath(); c.ellipse(cx,cy,8.5*K,2.8*K,0,0,Math.PI*2); c.fill();
  Unit3D.drawShadow=function(ctx,x,y,s){
    const w=W/K*s, h=H/K*s;
    if(w<1.5) return;
    ctx.drawImage(sp, x-w/2, y+3-h/2, w, h);
  };
})();
/* ===== gfx_perf_ops: sprite cache for the no-WebGL fallback. When the browser has no WebGL
   (blocked GPU, some laptops, Opera GX limiters) every triangle of every model was skinned,
   sorted and filled on the CPU each frame: ~1.4 s per frame with 400 units. Now each model is
   drawn once per (type, colour, facing, pose, size) into a small image and reused. */
(function(){
  if(typeof Unit3D==="undefined"||typeof Unit3D.drawMesh!=="function") return;
  const raw=Unit3D.drawMesh;
  const cache=new Map(); const bounds=new Map();
  const TAU=Math.PI*2;
  function bnd(typ){
    let b=bounds.get(typ); if(b) return b;
    if(typeof UnitMesh!=="undefined") UnitMesh.init();
    const mesh=UnitMesh.meshes&&(UnitMesh.meshes[typ]||UnitMesh.meshes.rifle);
    if(!mesh||!mesh.length) return null;
    const st=UnitMesh.stride||HQ_STRIDE;
    let R=0.5,y0=0,y1=1;
    for(let o=0;o<mesh.length;o+=st){ R=Math.max(R,Math.hypot(mesh[o],mesh[o+2])); y0=Math.min(y0,mesh[o+1]); y1=Math.max(y1,mesh[o+1]); }
    R+=0.4; y1+=0.5; y0-=0.2;   // room for limb swing and bob
    b={R,y0,y1}; bounds.set(typ,b); return b;
  }
  Unit3D.drawMesh=function(ctx, typ, px, py, scl, rot, bob, col, alpha, phase, anim){
    const useGL=typeof UnitGL!=="undefined"&&UnitGL.ok&&!Unit3D._forceSprite;
    if(useGL || !(scl>0)) return raw.apply(this,arguments);
    const b=bnd(typ); if(!b) return;
    const dpr=Math.min(2,(typeof view!=="undefined"&&view.dpr)||1);
    const sb=Math.pow(2,Math.round(Math.log2(scl)*4)/4);                 // size bucket (19% steps)
    const rb=Math.round((((rot||0)%TAU)+TAU)%TAU/TAU*16)%16;              // 16 facings
    const pb=Math.round((((phase||0)%TAU)+TAU)%TAU/TAU*8)%8;              // 8 walk poses
    const ab=Math.round(Math.max(0,Math.min(1,anim||0))*4);              // aim pose
    const soft=typeof UnitGL!=="undefined"&&!!UnitGL.soft&&!window.__gfx10off;   // v2.10: stands in for the WebGL troops on software renderers -> lighter outline like the WebGL look
    const key=typ+"|"+col+"|"+rb+"|"+pb+"|"+ab+"|"+sb+"|"+dpr+(soft?"|s":"");   // bob is applied as a shift, not cached
    let e=cache.get(key);
    if(!e){
      // supersample small models so the dark outline doesn't swallow them
      const ss=Math.max(1,Math.min(4,14/(sb*dpr)));
      const D=dpr*ss, S=sb*D;
      const w=Math.ceil(2*b.R*S)+6, h=Math.ceil((b.y1-b.y0+b.R*0.7)*S)+6;
      const cv=document.createElement("canvas"); cv.width=w; cv.height=h;
      const ox=w/2, oy=3+(b.y1+b.R*0.35)*S;
      const c=cv.getContext("2d");
      // fill-only render, then one thin dark silhouette outline behind it (like the WebGL look)
      const tmp=document.createElement("canvas"); tmp.width=w; tmp.height=h; const tc=tmp.getContext("2d");
      Unit3D._spriteMode=true;
      try{ raw.call(this, tc, typ, ox, oy, S, rb/16*TAU, 0, col, 1, pb/8*TAU, ab/4); } finally{ Unit3D._spriteMode=false; }
      const sil=document.createElement("canvas"); sil.width=w; sil.height=h; const sc=sil.getContext("2d");
      sc.drawImage(tmp,0,0); sc.globalCompositeOperation="source-in"; sc.fillStyle="rgba(8,10,14,1)"; sc.fillRect(0,0,w,h);
      const o=soft?Math.max(0.7,D*0.4):Math.max(1.2,D*0.75);
      c.globalAlpha=soft?0.22:0.32; c.drawImage(sil,o*1.4,o*2.2);                       // drop shadow
      c.globalAlpha=soft?0.6:0.9;
      for(const [dx,dy] of [[o,0],[-o,0],[0,o],[0,-o],[o*0.7,o*0.7],[-o*0.7,o*0.7],[o*0.7,-o*0.7],[-o*0.7,-o*0.7]]) c.drawImage(sil,dx,dy);
      c.globalAlpha=1; c.drawImage(tmp,0,0);
      e={cv, ox:ox/D, oy:oy/D, w:w/D, h:h/D, sb};
      if(cache.size>3000){ let n=0; for(const k2 of cache.keys()){ cache.delete(k2); if(++n>=300) break; } }   // v2.10: drop the oldest tenth (LRU), not everything at once
      cache.set(key,e);
    } else { cache.delete(key); cache.set(key,e); }
    const k=scl/e.sb;
    const a0=ctx.globalAlpha;
    if(alpha!=null&&alpha!==1) ctx.globalAlpha=a0*alpha;
    ctx.drawImage(e.cv, px-e.ox*k, py-e.oy*k-(bob||0)*scl, e.w*k, e.h*k);
    ctx.globalAlpha=a0;
  };
})();
/* ===== gfx v1.8 (graphics): who owns what during a war =====
   - every country gets a dark outline plus a band of its own colour just inside its border
   - borders between countries at war are drawn red; your own front pulses bright red
   - provinces taken in a war that is still going are striped: occupier's colour over the old owner
   - a province that changes hands flashes white for a couple of seconds
   - the selected foreign country is outlined (animated), never filled
   Works with war_ops' War map: all colours still come from displayColor() inside paintLand. */
/* ===== gfx v2.1 (graphics): map polish helpers (all baked into caches, nothing extra per frame) ===== */
const GFX21=(function(){
  const X={};
  // soft multi-octave value noise, used as a land "terrain" texture and for ocean ripples
  function noiseCanvas(N,oct,seed){
    const cv=document.createElement("canvas"); cv.width=cv.height=N; const g=cv.getContext("2d"); const img=g.createImageData(N,N);
    let sd=seed||7; const rnd=()=>{ sd=(sd*16807)%2147483647; return sd/2147483647; };
    const acc=new Float32Array(N*N); let amp=1, tot=0;
    for(let o=0;o<oct;o++){ const G=4<<o, grid=new Float32Array((G+1)*(G+1)); for(let i=0;i<grid.length;i++) grid[i]=rnd();
      for(let gy=0;gy<=G;gy++){ grid[gy*(G+1)+G]=grid[gy*(G+1)]; } for(let gx=0;gx<=G;gx++){ grid[G*(G+1)+gx]=grid[gx]; }
      for(let y=0;y<N;y++){ const fy=y/N*G, y0=fy|0, ty=fy-y0, sy=ty*ty*(3-2*ty);
        for(let x=0;x<N;x++){ const fx=x/N*G, x0=fx|0, tx=fx-x0, sx=tx*tx*(3-2*tx);
          const a=grid[y0*(G+1)+x0], b=grid[y0*(G+1)+x0+1], c=grid[(y0+1)*(G+1)+x0], d=grid[(y0+1)*(G+1)+x0+1];
          acc[y*N+x]+=amp*((a+(b-a)*sx)+((c+(d-c)*sx)-(a+(b-a)*sx))*sy); } }
      tot+=amp; amp*=0.55; }
    for(let i=0;i<N*N;i++){ const v=Math.max(0,Math.min(255,128+(acc[i]/tot-0.5)*2.4*127)); img.data[i*4]=img.data[i*4+1]=img.data[i*4+2]=v; img.data[i*4+3]=255; }
    g.putImageData(img,0,0); return cv;
  }
  let nz=null, oz=null;
  X.landNoise=()=>nz||(nz=noiseCanvas(256,5,11));
  X.oceanNoise=()=>oz||(oz=noiseCanvas(256,4,29));
  // all land as one path (province shapes never change, so this is built once)
  let land=null, landN=0;
  X.land=()=>{ if(land&&landN===provinces.length) return land; land=new Path2D(); for(const p of provinces) if(p.path) land.addPath(p.path); landN=provinces.length; return land; };
  /* v2.2: baked hillshade relief (world-anchored). Height = terrain mask (mountains high, plains low,
     blurred) x ridged noise; lit from the north-west. One 1440x720 grey image, built once. */
  let rel=null;
  X.relief=()=>{ if(rel) return rel; const t0=performance.now();
    const W=1440,H=720, WW=(typeof RAW!=="undefined"&&RAW.w)||7200, WH=(typeof RAW!=="undefined"&&RAW.h)||3600;
    const m=document.createElement("canvas"); m.width=W; m.height=H; const mc=m.getContext("2d");
    mc.setTransform(W/WW,0,0,H/WH,0,0);
    const TV={mountain:255,forest:120,desert:95,urban:40,plains:60};
    for(const p of provinces){ if(!p.path) continue; const v=TV[p.terrain]||60; mc.fillStyle=`rgb(${v},${v},${v})`; mc.fill(p.path); }
    const md=mc.getImageData(0,0,W,H).data;
    const b=document.createElement("canvas"); b.width=W; b.height=H; const bc=b.getContext("2d");
    bc.filter="blur(7px)"; bc.drawImage(m,0,0); bc.filter="none"; const bd=bc.getImageData(0,0,W,H).data;
    const nz=X.landNoise(), N=nz.width, nd=nz.getContext("2d").getImageData(0,0,N,N).data;
    const smp=(x,y)=>{ x=((x%N)+N)%N; y=((y%N)+N)%N; const x0=x|0,y0=y|0,x1=(x0+1)%N,y1=(y0+1)%N,tx=x-x0,ty=y-y0;
      const a=nd[(y0*N+x0)*4],b2=nd[(y0*N+x1)*4],c2=nd[(y1*N+x0)*4],d=nd[(y1*N+x1)*4];
      return ((a+(b2-a)*tx)*(1-ty)+(c2+(d-c2)*tx)*ty)/255; };
    const hgt=new Float32Array(W*H);
    for(let y=0;y<H;y++) for(let x=0;x<W;x++){ const i=y*W+x; const mk=bd[i*4]/255;
      const r1=1-Math.abs(2*smp(x*0.55,y*0.55)-1), r2=1-Math.abs(2*smp(x*1.7+77,y*1.7+31)-1), f=smp(x*0.25+19,y*0.25+5);
      const mt=Math.max(0,(mk-0.3)/0.7);
      hgt[i]=(0.30+mt*2.6)*(r1*r1*r1*0.9+r2*r2*0.35) + f*0.5; }
    // normalise the slope so the shading has a fixed, clearly visible contrast
    const sl=new Float32Array(W*H); let s2=0,cnt=0;
    for(let y=1;y<H-1;y++) for(let x=1;x<W-1;x++){ const i=y*W+x; if(md[i*4+3]===0) continue;
      const v=(hgt[i-W-1]-hgt[i+W+1])+(hgt[i-1]-hgt[i+1])*0.5; sl[i]=v; s2+=v*v; cnt++; }
    const sd=Math.sqrt(s2/Math.max(1,cnt))||1;
    const out=mc.createImageData(W,H), od=out.data;
    for(let y=1;y<H-1;y++) for(let x=1;x<W-1;x++){ const i=y*W+x; if(md[i*4+3]===0) continue;
      const mk=bd[i*4]/255, mt=Math.max(0,(mk-0.3)/0.7);
      let v=128+(sl[i]/sd)*30*(0.7+mt*0.9) - mt*18 + (1-mk)*8;
      v=v<30?30:v>225?225:v; od[i*4]=od[i*4+1]=od[i*4+2]=v; od[i*4+3]=255; }
    const r=document.createElement("canvas"); r.width=W; r.height=H; r.getContext("2d").putImageData(out,0,0);
    rel={cv:r,WW,WH}; X.reliefMs=Math.round(performance.now()-t0); return rel; };
  // seamless 512px hillshade tile (ridged noise, lit from the north-west): the visible relief at normal zoom
  let ht=null;
  X.hillTile=()=>{ if(ht) return ht; const N=512, nz=X.landNoise(), M=nz.width, nd=nz.getContext("2d").getImageData(0,0,M,M).data;
    const smp=(x,y)=>{ x=((x%M)+M)%M; y=((y%M)+M)%M; const x0=x|0,y0=y|0,x1=(x0+1)%M,y1=(y0+1)%M,tx=x-x0,ty=y-y0;
      const a=nd[(y0*M+x0)*4],b=nd[(y0*M+x1)*4],c=nd[(y1*M+x0)*4],d=nd[(y1*M+x1)*4]; return ((a+(b-a)*tx)*(1-ty)+(c+(d-c)*tx)*ty)/255; };
    const h=new Float32Array(N*N);
    for(let y=0;y<N;y++) for(let x=0;x<N;x++){ const r0=smp(x*0.5,y*0.5), r1=1-Math.abs(2*smp(x*1.5+31,y*1.5+9)-1), r2=1-Math.abs(2*smp(x*3+101,y*3+57)-1);
      h[y*N+x]=r0*0.5+r1*r1*r1*(0.4+r0)*0.9+r2*r2*0.25; }
    const at=(x,y)=>h[(((y%N)+N)%N)*N+(((x%N)+N)%N)];
    const sl=new Float32Array(N*N); let s2=0;
    for(let y=0;y<N;y++) for(let x=0;x<N;x++){ const v=(at(x-1,y-1)-at(x+1,y+1))+(at(x-1,y)-at(x+1,y))*0.5; sl[y*N+x]=v; s2+=v*v; }
    const sd=Math.sqrt(s2/(N*N))||1;
    const cv=document.createElement("canvas"); cv.width=cv.height=N; const g=cv.getContext("2d"); const im=g.createImageData(N,N);
    for(let i=0;i<N*N;i++){ let v=128+(sl[i]/sd)*34-(h[i]-0.6)*20; v=v<35?35:v>220?220:v; im.data[i*4]=im.data[i*4+1]=im.data[i*4+2]=v; im.data[i*4+3]=255; }
    g.putImageData(im,0,0); ht=cv; return ht; };
  const hpats=new WeakMap();
  X.drawRelief=(c,alpha,scale)=>{ const R=X.relief(); c.save(); c.clip(X.land(),"nonzero"); c.globalCompositeOperation="overlay";
    // big mountain ranges (world image), then the fine hillshade tile, stronger when zoomed in
    c.globalAlpha=0.6; c.drawImage(R.cv,0,0,R.WW,R.WH);
    let p=hpats.get(c); if(!p){ p=c.createPattern(X.hillTile(),"repeat"); hpats.set(c,p); }
    try{ p.setTransform(new DOMMatrix().scaleSelf(1.1,1.1)); }catch(e){}
    const z=scale||1; if(!gfxLite()){ c.globalAlpha=Math.max(0.25,Math.min(0.85,0.25+z*0.35)); c.fillStyle=p; c.fillRect(-1e5,-1e5,2e5,2e5); }   // v2.5: Low skips the hillshade tile
    c.restore(); };
  /* v2.2 perf: coastline-only paths (segments used by exactly one province), simplified per zoom.
     Stroking the full land path (every inner border too) with wide round strokes cost ~30 ms a pass. */
  let chains=null; const cps=new Map();
  function coastChains(){ if(chains) return chains; chains=[]; const cnt=new Map(), K=(a,b)=>{ const s1=a.x+","+a.y, s2=b.x+","+b.y; return s1<s2?s1+"|"+s2:s2+"|"+s1; };
    const rings=[]; for(const p of provinces){ for(const r of (p.rings||[])) rings.push(r); for(const r of (p.holes||[])) rings.push(r); }
    for(const r of rings){ const n=r.length; for(let i=0;i<n;i++){ const k=K(r[i],r[(i+1)%n]); cnt.set(k,(cnt.get(k)||0)+1); } }
    for(const r of rings){ const n=r.length; if(n<2) continue; const co=i=>cnt.get(K(r[i],r[(i+1)%n]))===1;
      let st=-1; for(let i=0;i<n;i++) if(!co(i)){ st=i; break; }
      if(st<0){ chains.push(r.concat([r[0]])); continue; }
      let cur=null; for(let t=1;t<=n;t++){ const i=(st+t)%n; if(co(i)){ if(!cur){ cur=[r[i]]; chains.push(cur); } cur.push(r[(i+1)%n]); } else cur=null; } }
    return chains; }
  // coast chains bucketed into 450-unit world tiles, simplified per zoom: only on-screen tiles are stroked
  const TS=450, tcache=new Map();
  function tiles(tol){ let T=tcache.get(tol); if(T) return T; T=new Map(); const t2=tol*tol;
    const get=(tx,ty)=>{ const k=tx+"|"+ty; let e=T.get(k); if(!e){ e={tx,ty,P:new Path2D()}; T.set(k,e); } return e; };
    for(const ch of coastChains()){ if(ch.length<2) continue; let lx=ch[0].x, ly=ch[0].y, cur=null;
      for(let i=1;i<ch.length;i++){ const q=ch[i], dx=q.x-lx, dy=q.y-ly; if(i<ch.length-1&&dx*dx+dy*dy<t2) continue;
        const e=get(Math.floor((lx+q.x)/2/TS),Math.floor((ly+q.y)/2/TS));
        if(e!==cur){ e.P.moveTo(lx,ly); cur=e; } e.P.lineTo(q.x,q.y); lx=q.x; ly=q.y; } }
    if(tcache.size>10) tcache.clear(); tcache.set(tol,T); return T; }
  X.coastPath=(scale,px,c,margin)=>{ const tol=Math.pow(2,Math.round(Math.log2(Math.max(0.05,(px||1)/scale))));
    const T=tiles(tol), P=new Path2D(); let x0=-1e9,y0=-1e9,x1=1e9,y1=1e9;
    if(c){ const m=c.getTransform(), W=c.canvas.width, H=c.canvas.height, g=(margin||0);
      x0=(-m.e)/m.a-g; x1=(W-m.e)/m.a+g; y0=(-m.f)/m.d-g; y1=(H-m.f)/m.d+g; }
    for(const e of T.values()){ if((e.tx+1)*TS<x0||e.tx*TS>x1||(e.ty+1)*TS<y0||e.ty*TS>y1) continue; P.addPath(e.P); }
    return P; };
  X.coast=(c,scale)=>{ const k=Math.max(0.12,Math.min(1,scale*1.4)), mg=80*k/scale; c.save(); c.lineJoin="round";
    const far=scale<0.5||gfxLite(), Lw=X.coastPath(scale,far?5:3,c,mg), Lf=far?Lw:X.coastPath(scale,0.8,c,mg);
    // shallow teal shelf fading out to the deep navy (stacked strokes = cheap gradient), bright surf line
    for(const [w,a] of (far?[[60,0.14],[26,0.2]]:[[70,0.10],[48,0.12],[30,0.15],[16,0.18],[7,0.22]])){ c.lineWidth=w*k/scale; c.strokeStyle=`rgba(46,150,160,${a})`; c.stroke(w>20?Lw:Lf); }
    c.lineWidth=Math.max(1.2,2.6*k)/scale; c.strokeStyle="rgba(190,240,240,0.32)"; c.stroke(Lf); c.restore(); };
  // soft wave lines offshore (two contours cut out of fat strokes), half resolution, under the land
  let wt=null;
  X.waves=(c,scale)=>{ const cv=c.canvas, T=c.getTransform(), k=Math.max(0.35,Math.min(1,scale*1.4)), L=X.coastPath(scale,2.5,c,40*k/scale);
    const hw=Math.ceil(cv.width/2), hh=Math.ceil(cv.height/2);
    if(!wt) wt=document.createElement("canvas"); if(wt.width!==hw||wt.height!==hh){ wt.width=hw; wt.height=hh; }
    const g=wt.getContext("2d"); g.setTransform(1,0,0,1,0,0); g.clearRect(0,0,hw,hh); g.setTransform(new DOMMatrix([0.5,0,0,0.5,0,0]).multiply(T)); g.lineJoin="round"; g.lineCap="round";
    for(const [d,a,dash] of [[30,0.24,[22,12]],[15,0.38,null]]){
      g.globalCompositeOperation="source-over"; g.setLineDash(dash?dash.map(v=>v*k/scale):[]); g.lineWidth=(2*d*k+2.2)/scale; g.strokeStyle=`rgba(200,240,248,${a})`; g.stroke(L);
      g.setLineDash([]); g.globalCompositeOperation="destination-out"; g.lineWidth=(2*d*k-2.2)/scale; g.strokeStyle="#000"; g.stroke(L); }
    c.save(); c.setTransform(1,0,0,1,0,0); c.globalCompositeOperation="destination-over"; c.drawImage(wt,0,0,hw*2,hh*2); c.restore(); };
  // terrain texture over the land fills (soft-light keeps every country's colour, adds relief)
  const pats=new WeakMap();
  X.texture=(c,scale,alpha)=>{ let p=pats.get(c); if(!p){ p=c.createPattern(X.landNoise(),"repeat"); pats.set(c,p); }
    try{ const k=Math.min(1.1,Math.max(0.55,0.5/Math.sqrt(scale))); p.setTransform(new DOMMatrix().scaleSelf(k/scale,k/scale)); }catch(e){}
    c.save(); c.globalCompositeOperation="soft-light"; c.globalAlpha=alpha==null?Math.max(0.32,Math.min(0.55,0.62-scale*0.08)):alpha; c.fillStyle=p; c.fill(X.land(),"evenodd"); c.restore(); };
  // ocean: depth gradient + faint ripples + vignette, cached per screen size
  const oc={cv:null,k:""};
  X.ocean=(ctx,w,h,dpr)=>{
    const k=w+"|"+h+"|"+dpr;
    if(oc.k!==k){ const W=Math.max(1,w*dpr|0), H=Math.max(1,h*dpr|0); const cv=oc.cv&&oc.cv.width===W&&oc.cv.height===H?oc.cv:document.createElement("canvas"); cv.width=W; cv.height=H;
      const g=cv.getContext("2d"); g.setTransform(dpr,0,0,dpr,0,0);
      const lg=g.createLinearGradient(0,0,0,h); lg.addColorStop(0,"#0f3654"); lg.addColorStop(0.5,"#0a2944"); lg.addColorStop(1,"#051629");
      g.fillStyle=lg; g.fillRect(0,0,w,h);
      const rg=g.createRadialGradient(w*0.45,h*0.38,h*0.05,w*0.5,h*0.5,Math.max(w,h)*0.75);
      rg.addColorStop(0,"rgba(90,170,200,0.10)"); rg.addColorStop(0.6,"rgba(0,0,0,0)"); rg.addColorStop(1,"rgba(0,4,12,0.38)");
      g.fillStyle=rg; g.fillRect(0,0,w,h);
      const pt=g.createPattern(X.oceanNoise(),"repeat"); try{ pt.setTransform(new DOMMatrix().scaleSelf(2.2,1.3)); }catch(e){}
      g.globalCompositeOperation="soft-light"; g.globalAlpha=0.22; g.fillStyle=pt; g.fillRect(0,0,w,h); g.globalAlpha=1; g.globalCompositeOperation="source-over";
      oc.cv=cv; oc.k=k; }
    ctx.save(); ctx.setTransform(1,0,0,1,0,0); ctx.drawImage(oc.cv,0,0); ctx.restore();
  };
  // slightly richer land colours while the land is painted (War map colours are applied on top by war_ops)
  X.tint=false; const tc=new Map();
  if(typeof displayColor==="function"){ const dc=displayColor;
    displayColor=function(n){ const c=dc.apply(this,arguments); if(!X.tint||typeof c!=="string"||c[0]!=="#"||c.length!==7) return c;
      let v=tc.get(c); if(v) return v;
      const r=parseInt(c.slice(1,3),16)/255, g=parseInt(c.slice(3,5),16)/255, b=parseInt(c.slice(5,7),16)/255;
      const mx=Math.max(r,g,b), mn=Math.min(r,g,b); let h=0,sat=0,l=(mx+mn)/2; const d=mx-mn;
      if(d>1e-6){ sat=d/(1-Math.abs(2*l-1)); h=mx===r?((g-b)/d+6)%6:mx===g?(b-r)/d+2:(r-g)/d+4; h*=60; }
      sat=Math.min(1,sat*1.10+0.03); l=Math.min(0.72,Math.max(0.24,l*0.97+0.015));
      const C2=(1-Math.abs(2*l-1))*sat, Xc=C2*(1-Math.abs((h/60)%2-1)), m=l-C2/2;
      const [r1,g1,b1]=h<60?[C2,Xc,0]:h<120?[Xc,C2,0]:h<180?[0,C2,Xc]:h<240?[0,Xc,C2]:h<300?[Xc,0,C2]:[C2,0,Xc];
      const hx=v=>Math.round((v+m)*255).toString(16).padStart(2,"0");
      v="#"+hx(r1)+hx(g1)+hx(b1); tc.set(c,v); return v; }; }
  try{ (window.CROWNFALL||(window.CROWNFALL={})).gfx=X; }catch(e){}
  return X;
})();
/* ===== gfx v2.8 (graphics): real country outlines + faint inner lines =====
   state.nationPaths is every province's ring added together, so stroking it drew a dark line around
   every province (with regions, every country looked cracked). Here each ring edge is matched with the
   province on its other side once (shared edges have identical points); per ownership we keep
   - out: country -> Path2D of edges facing another country or the sea (the real outline)
   - inner: one Path2D of edges between two provinces of the same country (drawn thin and faint)
   - innerBy: the same per country (your own dotted lines), poly: outline polylines (globe border). */
var GFX28=(function(){
  const X={key:"",out:new Map(),inner:null,innerBy:new Map(),poly:new Map(),ms:0,edges:0,matched:0};
  let topo=null, topoN=-1;
  function buildTopo(){
    const m=new Map(), T=[]; let edges=0, matched=0;
    for(let pi=0;pi<provinces.length;pi++){ const p=provinces[pi]; const rs=[];
      for(const ring of (p.rings||[]).concat(p.holes||[])){ const n=ring.length; const oth=new Int32Array(n).fill(-1);
        for(let i=0;i<n;i++){ const a=ring[i], b=ring[(i+1)%n]; if(a.x===b.x&&a.y===b.y){ oth[i]=-2; continue; } edges++;
          const k=(a.x<b.x||(a.x===b.x&&a.y<b.y))?a.x+","+a.y+","+b.x+","+b.y:b.x+","+b.y+","+a.x+","+a.y;
          const e=m.get(k);
          if(e===undefined) m.set(k,[pi,rs.length,i]);
          else if(e[0]!==pi&&e.length===3){ oth[i]=e[0]; T[e[0]][e[1]].oth[e[2]]=pi; e.push(1); matched+=2; } }
        rs.push({ring,oth}); }
      T.push(rs); }
    X.edges=edges; X.matched=matched; return T; }
  X.get=function(){
    if(typeof provinces==="undefined"||!provinces.length) return X;
    if(!topo||topoN!==provinces.length){ topo=buildTopo(); topoN=provinces.length; X.key=""; }
    let h=provinces.length; for(let i=0;i<provinces.length;i++) h=(h*31+(provinces[i].owner+2))|0;
    const key=h+"|"+provinces.length; if(key===X.key) return X;
    const t0=performance.now(); const out=new Map(), innerBy=new Map(), poly=new Map(); const inner=new Path2D();
    for(let pi=0;pi<provinces.length;pi++){ const o=provinces[pi].owner;
      let P=out.get(o); if(!P){ P=new Path2D(); out.set(o,P); }
      let PL=poly.get(o); if(!PL){ PL=[]; poly.set(o,PL); }
      let IB=innerBy.get(o); if(!IB){ IB=new Path2D(); innerBy.set(o,IB); }
      for(const {ring,oth} of topo[pi]){ const n=ring.length; if(n<2) continue;
        const isOut=i=>{ const q=oth[i]; return q!==-2&&(q<0||provinces[q].owner!==o); };
        // start the walk just after an inner edge, so an outline stretch isn't split at index 0
        let s=0; for(let i=0;i<n;i++) if(!isOut(i)){ s=(i+1)%n; break; }
        let pen=false, cur=null;
        for(let j=0;j<n;j++){ const i=(s+j)%n, a=ring[i], b=ring[(i+1)%n];
          if(isOut(i)){ if(!pen){ P.moveTo(a.x,a.y); cur=[a.x,a.y]; PL.push(cur); pen=true; } P.lineTo(b.x,b.y); cur.push(b.x,b.y); }
          else { pen=false; const q=oth[i]; if(q>pi){ inner.moveTo(a.x,a.y); inner.lineTo(b.x,b.y); IB.moveTo(a.x,a.y); IB.lineTo(b.x,b.y); } } } } }
    X.out=out; X.inner=inner; X.innerBy=innerBy; X.poly=poly; X.key=key; X.ms=+(performance.now()-t0).toFixed(1); X.builds=(X.builds||0)+1;
    return X; };
  X.outline=oid=>{ const g=X.get(); return g.out.get(oid)||(state.nationPaths&&state.nationPaths.get(oid)); };
  // project one country's outline onto the globe (globeProject from game.js); back-facing points lift the pen
  X.globePath=function(oid){ const PL=X.get().poly.get(oid); if(!PL||typeof globeProject!=="function") return null;
    const path=new Path2D(); let any=false;
    for(const pl of PL){ let pen=false; for(let i=0;i<pl.length;i+=2){ const g=globeProject(pl[i],pl[i+1]); if(!g.vis){ pen=false; continue; }
      if(!pen){ path.moveTo(g.x,g.y); pen=true; } else { path.lineTo(g.x,g.y); any=true; } } }
    return any?path:null; };
  try{ (window.CROWNFALL||(window.CROWNFALL={})).gfxOutlines=()=>({edges:X.edges,matched:X.matched,ms:X.ms,builds:X.builds||0,countries:X.out.size}); }catch(e){}
  return X;
})();
var X29={culled:0,miniHit:0,miniBuild:0}; const MW29=new Map();
const GFX18={cb:null, home:null, last:null, chg:new Map(), pats:new Map(), adjKey:"", adj:null, gpaths:null, gpKey:""};
(function(){
  const G=GFX18;
  const homeOf=i=>{ if(!G.home){ G.home=provinces.map((p,j)=>RAW.provinces[j]?RAW.provinces[j].nid:p.owner); } return G.home[i]; };
  if(typeof newCampaign==="function"){ const f=newCampaign; newCampaign=function(){ const r=f.apply(this,arguments); G.home=provinces.map(p=>p.owner); G.last=null; G.chg.clear(); return r; }; }
  if(typeof applySnap==="function"){ const f=applySnap; applySnap=function(){ const r=f.apply(this,arguments); G.last=null; G.chg.clear(); return r; }; }
  // watch for ownership changes (276 provinces, only re-scanned when the map version changes)
  let lastVer=-1;
  function track(){
    const v=state.mapVer||0; if(v===lastVer&&G.last) return; lastVer=v;
    if(!G.last||G.last.length!==provinces.length){ G.last=provinces.map(p=>p.owner); return; }
    const now=performance.now();
    for(let i=0;i<provinces.length;i++){ const o=provinces[i].owner; if(o!==G.last[i]){ G.chg.set(i,now); G.last[i]=o; } }
  }
  G.track=track;
  G.occupied=function(p){ const h=homeOf(p.id); if(h==null||h===p.owner) return false; const H=nations[h]; return !!(H&&H.alive&&typeof atWar==="function"&&atWar(p.owner,h)); };
  G.pattern=function(c,col){
    let pt=G.pats.get(col); if(pt&&pt.c===c) return pt.p;
    let cv=pt&&pt.cv;
    if(!cv){ cv=document.createElement("canvas"); cv.width=cv.height=14; const g=cv.getContext("2d");
      g.strokeStyle=col; g.lineWidth=4.2; g.lineCap="square";
      for(const o of [-14,0,14]){ g.beginPath(); g.moveTo(o,14); g.lineTo(o+14,0); g.stroke(); } }
    const p=c.createPattern(cv,"repeat"); G.pats.set(col,{c,cv,p}); return p;
  };
  // which pairs of countries actually touch (rebuilt when the map changes)
  G.touching=function(){
    const k=(state.mapVer||0)+"|"+provinces.length; if(G.adjKey===k&&G.adj) return G.adj;
    const s=new Set();
    for(const p of provinces) for(const j of (p.neighbors||[])){ const q=provinces[j]; if(q&&q.owner!==p.owner){ const a=Math.min(p.owner,q.owner), b=Math.max(p.owner,q.owner); s.add(a+","+b); } }
    G.adj=s; G.adjKey=k; return s;
  };
  G.warPairs=function(){
    const out=[]; for(const key of G.touching()){ const [a,b]=key.split(",").map(Number); if(atWar(a,b)) out.push([a,b]); } return out;
  };
  const light=(hex,k)=>{ const c=hexRgb(hex); return rgb(c.r+(255-c.r)*k, c.g+(255-c.g)*k, c.b+(255-c.b)*k); };
  // stroke only the stretch of `path` that lies on top of `clipPath` (shared border trick)
  G.edge=function(c,clipPath,path){ c.save(); c.clip(clipPath,"evenodd"); c.stroke(path); c.restore(); };
  /* v2.9 (graphics): when the flat map is panned past its cached margin only thin strips of the land
     layer are repainted, but every province and every country was still filled/stroked (clipped away).
     With 1,027 regions that was ~20 ms per strip. G.cull (set by the strip repaint) holds the strips in
     map units plus each country's box, so the painters below skip whatever lies outside them. */
  G.cull=null;
  G.mkCull=function(rs,pad){
    const nb=new Map();
    for(const p of provinces){ const b=p.bb; if(!b) continue; let q=nb.get(p.owner);
      if(!q){ nb.set(p.owner,[b.x0,b.y0,b.x1,b.y1]); continue; }
      if(b.x0<q[0])q[0]=b.x0; if(b.y0<q[1])q[1]=b.y0; if(b.x1>q[2])q[2]=b.x1; if(b.y1>q[3])q[3]=b.y1; }
    const hit=(x0,y0,x1,y1)=>{ for(const r of rs) if(x1>=r[0]-pad&&x0<=r[2]+pad&&y1>=r[1]-pad&&y0<=r[3]+pad) return true; return false; };
    const C={rs,nb,hit,
      p:q=>{ const b=q.bb; return !b||hit(b.x0,b.y0,b.x1,b.y1); },
      n:oid=>{ const b=nb.get(oid); return !b||hit(b[0],b[1],b[2],b[3]); }};
    return C;
  };
  function ownershipLayer(c,scale,forCache){
    track();
    if(state.mapDirty||!state.nationPaths) rebuildNationPaths();
    const NP=state.nationPaths; if(!NP) return;
    c.lineJoin="round";
    // occupied provinces: old owner's colour with the occupier's stripes
    const C=forCache?G.cull:null;
    for(const p of provinces){
      if(!p.path||(C&&!C.p(p))||!G.occupied(p)) continue;
      const H=nations[homeOf(p.id)], O=nations[p.owner];
      c.fillStyle=displayColor(H); c.fill(p.path,"evenodd");
      const pat=G.pattern(c,displayColor(O));
      try{ pat.setTransform(new DOMMatrix().scaleSelf(1/scale,1/scale)); }catch(e){}
      c.fillStyle=pat; c.fill(p.path,"evenodd");
    }
    // v2.1: terrain texture, then a soft shadow just inside each border (only in the cached picture)
    try{ GFX21.drawRelief(c,null,scale); }catch(e){ if(!G.rw){G.rw=1;console.warn("relief",e);} }
    const lite25=gfxLite();
    if(!lite25) GFX21.texture(c,scale,0.28);
    const tx26=!!G.texMode;   // v2.6: globe texture bake skips the hairline/blur-scale extras (invisible at globe size)
    const O28=GFX28.get(), OL=oid=>O28.out.get(oid)||NP.get(oid);   // v2.8: real outlines (no lines between a country's own provinces)
    if(O28.inner){ c.lineWidth=(tx26?0.9:0.75)/scale; c.strokeStyle="rgba(10,14,22,"+(tx26?0.16:0.2)+")";
      if(C){ for(const [oid,IB] of O28.innerBy) if(C.n(oid)) c.stroke(IB); } else c.stroke(O28.inner); }   // v2.8: faint lines between provinces / regions of one country
    if(forCache&&!tx26){ // faint dotted province lines inside your own country
      const me=state.player, IB=O28.innerBy.get(me); if(me>=0&&IB){ c.save(); c.setLineDash([2.2/scale,3/scale]); c.lineWidth=1/scale; c.strokeStyle="rgba(255,255,255,0.42)";
        c.stroke(IB); c.restore(); } }
    if(forCache&&!lite25&&!tx26){ c.lineWidth=16/scale; c.strokeStyle="rgba(0,0,0,0.16)";
      for(const [oid,path] of NP){ const n=nations[oid]; if(n&&n.alive&&(!C||C.n(oid))) G.edge(c,path,OL(oid)); } }
    // country outline: dark casing, then each country's own colour just inside its border
    c.lineWidth=Math.max(1.6,2.2*Math.min(1,scale*2))/scale; c.strokeStyle="rgba(6,8,14,0.85)";
    for(const [oid,path] of NP){ const n=nations[oid]; if(n&&n.alive&&(!C||C.n(oid))) c.stroke(OL(oid)); }
    if(forCache){
      c.lineWidth=3.6/scale;
      for(const [oid,path] of NP){ const n=nations[oid]; if(!n||!n.alive||(C&&!C.n(oid))) continue;
        c.strokeStyle=light(displayColor(n),0.35); G.edge(c,path,OL(oid)); }
      // v2.2 bevel: light catches the north-west inner edge, shade on the south-east
      const o=1.3/scale; c.lineWidth=2.4/scale;
      if(!lite25&&!tx26) for(const [oid,path] of NP){ const n=nations[oid]; if(!n||!n.alive||(C&&!C.n(oid))) continue;
        c.save(); c.clip(path,"evenodd");
        c.translate(o,o); c.strokeStyle="rgba(255,255,255,0.30)"; c.stroke(OL(oid));
        c.translate(-2*o,-2*o); c.strokeStyle="rgba(0,0,0,0.34)"; c.stroke(OL(oid)); c.restore(); }
      c.lineWidth=1.1/scale; c.strokeStyle="rgba(6,8,14,0.9)";
      for(const [oid,path] of NP){ const n=nations[oid]; if(n&&n.alive&&(!C||C.n(oid))) c.stroke(OL(oid)); }
    }
    // borders between any two countries at war
    const me=state.player;
    c.lineWidth=3/scale; c.strokeStyle="rgba(205,52,40,0.85)";
    for(const [a,b] of G.warPairs()){
      if(a===me||b===me) continue;   // the player's own front is drawn live (pulsing)
      const A=NP.get(a), B=NP.get(b); if(!A||!B) continue;
      if(C&&!C.n(a)&&!C.n(b)) continue;
      G.edge(c,A,B); G.edge(c,B,A);
    }
  }
  const _pl=paintLand; const noStroke=function(){};
  paintLand=function(c,scale,forCache){
    if(G.cb){ const f=G.cb; G.cb=null; return f(); }   // globe painting borrows paintLand's colour context (war map)
    const sel=state.selected; state.selected=-1;      // selected country is outlined later, not brightened
    GFX21.tint=true;
    c.stroke=noStroke;   // v2.8: game.js strokes every province edge; outlines + faint inner lines come from ownershipLayer
    try{ const C=G.cull;
      if(C&&forCache&&scale>=0.32&&!state.mapDirty&&state.nationPaths&&!G.cullOff){
        // same colours as game's paintLand (zoomed, cached picture), only for provinces in the strips
        for(const p of provinces){ if(!p.path||!C.p(p)) continue; const nat=nations[p.owner]; if(!nat) continue;
          const col=hexRgb(displayColor(nat)); const latK=0.84+0.18*(1-p.cy/WH);
          let r=col.r*latK, g=col.g*latK, b=col.b*latK; [r,g,b]=terrainTint(p,r,g,b);
          if(p.nukeScar){r=lerp(r,40,0.45);g=lerp(g,40,0.45);b=lerp(b,36,0.4);}
          c.fillStyle=rgb(r,g,b); c.fill(p.path,"evenodd"); }
        X29.culled++;
      } else _pl.apply(this,arguments);
    } finally{ state.selected=sel; delete c.stroke; }
    try{ ownershipLayer(c,scale,!!forCache); }catch(e){ if(!G.warned){G.warned=1;console.warn("ownership layer",e);} }
    finally{ GFX21.tint=false; }
  };
  // live layer drawn every frame on top of the (cached) map: your front, capture flashes, selected outline
  G.live=function(c,scale,tnow){
    track();
    const NP=state.nationPaths; const me=state.player;
    const pulse=0.5+0.5*Math.sin(tnow/260);
    if(NP&&me>=0&&NP.get(me)){
      const P=NP.get(me);
      const foes=G.warPairs().filter(([a,b])=>a===me||b===me).map(([a,b])=>a===me?b:a);
      if(foes.length){
        for(const f of foes){ const F=NP.get(f); if(!F) continue;
          c.lineWidth=7/scale; c.strokeStyle="rgba(20,4,4,0.75)"; G.edge(c,F,P); G.edge(c,P,F);
          c.lineWidth=4.2/scale; c.strokeStyle=`rgba(255,${60+pulse*60|0},${40+pulse*30|0},${0.8+pulse*0.2})`; G.edge(c,F,P); G.edge(c,P,F);
        }
      }
    }
    // provinces that just changed hands: white flash pulses for ~2.4s
    for(const [i,t0] of G.chg){
      const age=tnow-t0; if(age>2400){ G.chg.delete(i); continue; }
      const p=provinces[i]; if(!p||!p.path) continue;
      const a=(1-age/2400)*(0.35+0.35*Math.abs(Math.sin(age/140)));
      c.fillStyle=`rgba(255,250,220,${a})`; c.fill(p.path,"evenodd");
      c.lineWidth=3/scale; c.strokeStyle=`rgba(255,255,255,${Math.min(1,a*2)})`; c.stroke(p.path);
    }
    // selected foreign country: bright animated outline, no fill
    const s=state.selected;
    if(NP&&s>=0&&s!==me&&NP.get(s)&&nations[s]&&nations[s].alive){
      const path=GFX28.outline(s)||NP.get(s);
      c.save(); c.lineWidth=4/scale; c.strokeStyle="rgba(0,0,0,0.6)"; c.stroke(path);
      c.lineWidth=2.4/scale; c.strokeStyle="#ffffff"; c.setLineDash([9/scale,6/scale]); c.lineDashOffset=-(tnow/40)/scale; c.stroke(path);
      c.strokeStyle="rgba(120,220,255,0.95)"; c.lineDashOffset=-(tnow/40)/scale+9/scale; c.setLineDash([6/scale,9/scale]); c.stroke(path);
      c.restore();
    }
  };
  G.liveGlobe=function(c,tnow){
    track();
    const GP=G.gpaths; if(!GP) return; const me=state.player;
    const pulse=0.5+0.5*Math.sin(tnow/260);
    const P=GP.get(me);
    if(P&&me>=0){
      for(const [a,b] of G.warPairs()){ if(a!==me&&b!==me) continue; const F=GP.get(a===me?b:a); if(!F) continue;
        c.lineWidth=6; c.strokeStyle="rgba(20,4,4,0.75)"; G.edge(c,F,P); G.edge(c,P,F);
        c.lineWidth=3.6; c.strokeStyle=`rgba(255,${60+pulse*60|0},${40+pulse*30|0},${0.8+pulse*0.2})`; G.edge(c,F,P); G.edge(c,P,F); }
    }
    for(const [i,t0] of G.chg){ const age=tnow-t0; if(age>2400) continue; const p=provinces[i]; if(!p||!p._gVis||!p._gPath) continue;
      const a=(1-age/2400)*(0.35+0.35*Math.abs(Math.sin(age/140)));
      c.fillStyle=`rgba(255,250,220,${a})`; c.fill(p._gPath,"evenodd"); c.lineWidth=2.5; c.strokeStyle=`rgba(255,255,255,${Math.min(1,a*2)})`; c.stroke(p._gPath); }
    const s=state.selected;
    if(s>=0&&s!==me&&GP.get(s)){ const path=GP.get(s);
      c.save(); c.lineWidth=4; c.strokeStyle="rgba(0,0,0,0.6)"; c.stroke(path);
      c.lineWidth=2.4; c.strokeStyle="#ffffff"; c.setLineDash([9,6]); c.lineDashOffset=-tnow/40; c.stroke(path);
      c.strokeStyle="rgba(120,220,255,0.95)"; c.setLineDash([6,9]); c.lineDashOffset=-tnow/40+9; c.stroke(path); c.restore(); }
  };
  // any war starting/ending anywhere changes red borders and stripes: repaint the cached map then
  let wsig="";
  setInterval(()=>{ try{ if(state.phase!=="play") return; let s=""; for(const n of nations) if(n.alive&&n.wars&&n.wars.length) s+=n.id+":"+n.wars.join(".")+";";
    if(s!==wsig){ const first=!wsig; wsig=s; if(!first&&typeof invalidateLand==="function") invalidateLand(); } }catch(e){} },700);
  if(window.CROWNFALL) window.CROWNFALL.gfxOwnership=()=>({occupied:provinces.filter(p=>G.occupied(p)).map(p=>p.name),fronts:G.warPairs().length,recent:G.chg.size});
})();
/* ===== gfx v1.8: tidier map. Same as game.js draw() except: ownership live layer, port dots only on
   your coast (or when zoomed far in), and country/province names that never overlap (big countries win,
   small ones appear as you zoom in). firefight's camera lock is kept. ===== */
(function(){
  if(typeof draw!=="function") return;
  function draw18(){
    const {cssW:w,cssH:h,scale,ox,oy,dpr}=view;
    if(!w)return;
    drawMapBase();
    const tnow=performance.now();
    ctx.setTransform(dpr*scale,0,0,dpr*scale,dpr*ox,dpr*oy);
    try{ GFX18.live(ctx,scale,tnow); }catch(e){ if(!GFX18.w2){GFX18.w2=1;console.warn("live layer",e);} }
    ctx.setTransform(dpr*scale,0,0,dpr*scale,dpr*ox,dpr*oy);
    if(state.selectedProv>=0&&state.selectedProv!==state.attackTarget){const sp=provinces[state.selectedProv];if(sp&&sp.owner!==state.player){ctx.lineWidth=2.2/scale;ctx.strokeStyle="rgba(255,210,120,0.9)";ctx.stroke(sp.path);}}
    // world-space view box for culling
    const vx0=-ox/scale-40, vy0=-oy/scale-40, vx1=(w-ox)/scale+40, vy1=(h-oy)/scale+40;
    const onScr=p=>p.cx>vx0&&p.cx<vx1&&p.cy>vy0&&p.cy<vy1;
    if(scale>=0.22){
      const all=scale>=1.6;
      ctx.fillStyle="rgba(90,200,220,0.85)"; ctx.strokeStyle="rgba(10,30,40,0.7)"; ctx.lineWidth=0.8/scale;
      for(const p of provinces){
        if(!p.coastal||!onScr(p))continue;
        if(!all&&p.owner!==state.player)continue;
        const s=Math.max(2.2,3.4/scale);
        ctx.beginPath(); ctx.arc(p.cx, p.cy+Math.max(4,6/scale), s, 0, Math.PI*2); ctx.fill(); ctx.stroke();
      }
    }
    if(state.invasions){
      for(const inv of state.invasions){
        const p=provinces[inv.pid], att=nations[inv.att];
        if(!p||!att)continue;
        ctx.lineWidth=2.8/scale; ctx.strokeStyle="rgba(80,200,255,0.9)";
        ctx.setLineDash([6/scale,5/scale]); ctx.stroke(p.path); ctx.setLineDash([]);
        const bw=Math.max(12,20/scale), bh=Math.max(2.5,4/scale);
        ctx.fillStyle="rgba(0,0,0,0.55)"; ctx.fillRect(p.cx-bw/2,p.cy-14/scale,bw,bh);
        ctx.fillStyle="#5ec8e8"; ctx.fillRect(p.cx-bw/2,p.cy-14/scale,bw*clamp((inv.progress||0)/100,0,1),bh);
      }
    }
    // push arrows across war borders
    const pulse=0.5+0.5*Math.sin(tnow/280);
    ctx.lineCap="round";
    ctx.fillStyle=`rgba(255,200,160,${0.65+pulse*0.3})`;
    for(const p of provinces){
      for(const j of p.neighbors){
        if(j<=p.id)continue;
        const q=provinces[j];
        if(q.owner===p.owner||!atWar(p.owner,q.owner))continue;
        const mx=(p.cx+q.cx)/2,my=(p.cy+q.cy)/2;
        if(mx<vx0||mx>vx1||my<vy0||my>vy1)continue;
        const ang=Math.atan2(q.cy-p.cy,q.cx-p.cx);
        const dir=(p.capture[String(q.owner)]||0)>(q.capture[String(p.owner)]||0)?ang:ang+Math.PI;
        const len=11+Math.sin(tnow/200+p.id)*3;
        ctx.beginPath();
        ctx.moveTo(mx+Math.cos(dir)*len, my+Math.sin(dir)*len);
        ctx.lineTo(mx+Math.cos(dir+2.5)*len*0.55, my+Math.sin(dir+2.5)*len*0.55);
        ctx.lineTo(mx+Math.cos(dir-2.5)*len*0.55, my+Math.sin(dir-2.5)*len*0.55);
        ctx.closePath(); ctx.fill();
      }
    }
    for(const p of provinces){
      let max=0,who=null;
      for(const k in p.capture)if(p.capture[k]>max){max=p.capture[k];who=+k;}
      if(max>4&&who!=null&&onScr(p)){
        const bw=Math.max(10,18/scale), bh=Math.max(2,3.5/scale);
        ctx.fillStyle="rgba(0,0,0,0.55)"; ctx.fillRect(p.cx-bw/2,p.cy+8/scale,bw,bh);
        ctx.fillStyle=nations[who]?nations[who].color:"#fff";
        ctx.fillRect(p.cx-bw/2,p.cy+8/scale,bw*clamp(max/100,0,1),bh);
      }
    }
    if(scale>=0.28) for(const p of provinces){
      if(!p.capital||!onScr(p))continue;
      const nat=nations[p.owner]; if(!nat||!nat.alive)continue;
      const s=Math.max(3.5,5.5/scale);
      ctx.fillStyle="#f6e3b0"; ctx.strokeStyle="rgba(20,16,8,.85)"; ctx.lineWidth=1/scale;
      ctx.beginPath(); ctx.moveTo(p.cx,p.cy-s*1.25); ctx.lineTo(p.cx+s,p.cy); ctx.lineTo(p.cx,p.cy+s*1.25); ctx.lineTo(p.cx-s,p.cy); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    drawLabels18(w,h,scale,ox,oy,dpr,false);   // v2.7: lay out names first (units under a name know it)...
    drawUnitsAndBattles();
    drawLabels18(w,h,scale,ox,oy,dpr,true);    // ...and paint them over the troops, pins and badges
    drawParticles();
    drawMinimap();
  }
  // ---- labels: computed once per camera/map change, then just painted ----
  const LC={key:"",list:[]}; let isRegionMap=null;
  function landBox(p){ let bw=p.bb.x1-p.bb.x0, bh=p.bb.y1-p.bb.y0; if(bw>WW*0.4) bw=Math.min(140,Math.max(40,bh*1.4)); return Math.max(20,bw*bh); }
  function layout(w,h,scale,ox,oy){
    const me=state.player, groups=new Map();
    for(const p of provinces){ let g=groups.get(p.owner); if(!g){ const n=nations[p.owner]; g={pts:[],n,id:p.owner}; groups.set(p.owner,g);} g.pts.push(p); }
    const cands=[];
    for(const g of groups.values()){
      const n=g.n; if(!n||!n.alive||!g.pts.length) continue;
      const core=g.pts.find(p=>p.capital)||g.pts.slice().sort((a,b)=>landBox(b)-landBox(a))[0];
      let xs=0,ys=0,mass=0,area=0;
      for(const p of g.pts){
        let dx=Math.abs(p.cx-core.cx); if(dx>WW/2) dx=WW-dx;
        const dy=Math.abs(p.cy-core.cy); if(dx*dx+dy*dy>900*900) continue;
        const a=landBox(p); xs+=p.cx*a; ys+=p.cy*a; mass+=a; area+=a*scale*scale;
      }
      if(!mass) continue;
      const sx=xs/mass*scale+ox, sy=ys/mass*scale+oy;
      if(sx<-80||sy<-40||sx>w+80||sy>h+40) continue;
      const mine=g.id===me, foe=me>=0&&atWar(me,g.id);
      const minA=scale<0.2?5200:scale<0.4?2600:1400;   // zoomed out: only bigger countries get a name
      if(!mine&&!foe&&area<minA) continue;
      cands.push({g,sx,sy,area,mine,foe,pri:(mine?1e12:foe?1e11:0)+area});
    }
    cands.sort((a,b)=>b.pri-a.pri);
    const placed=[], out=[];
    const hit=r=>placed.some(q=>r.x<q.x+q.w&&r.x+r.w>q.x&&r.y<q.y+q.h&&r.y+r.h>q.y);
    const maxN=Math.max(8,Math.round(w*h/26000));
    // v2.3: keep-out boxes around every capital pin (pin + its bar), so names never sit on a pin
    const PK={l:15,t:36,b:27};
    const pins=[];
    if(scale>=0.28) for(const p of provinces){ if(!p.capital) continue;   // pins are only drawn from 0.28 up
      const n=nations[p.owner]; if(!n||!n.alive) continue;
      const x=p.cx*scale+ox, y=p.cy*scale+oy; if(x<-40||y<-60||x>w+40||y>h+60) continue;
      pins.push({x:x-PK.l,y:y-PK.t,w:PK.l*2,h:PK.t+PK.b,cy:y}); }
    const onPin=r=>pins.find(q=>r.x<q.x+q.w&&r.x+r.w>q.x&&r.y<q.y+q.h&&r.y+r.h>q.y);
    ctx.save(); ctx.setTransform(1,0,0,1,0,0);
    for(const c of cands){
      if(out.length>=maxN) break;
      const fs=clamp(Math.sqrt(c.area)/18, c.mine||c.foe?10:8.5, 18);
      ctx.font=`700 ${fs}px Georgia,serif`;
      const name=c.g.n.name, tw=ctx.measureText(name).width;
      const sx=clamp(c.sx,tw/2+8,w-tw/2-8); let sy=clamp(c.sy,fs+4,h-fs-6);
      const showArmy=fs>=11&&(c.mine||c.foe);
      const pw=tw+10, ph=fs+4+(showArmy?fs*0.75:0);
      const top0=-(fs+4)/2-8-3, mk=y=>({x:sx-pw/2-3,y:y+top0,w:pw+6,h:ph+6});
      let r=mk(sy);
      // sitting on a capital pin: lift the name (and troop count) clear above it, else drop below it
      for(let k=0;k<3;k++){ const q=onPin(r); if(!q) break;
        const up=q.y-3-(top0+ph+6), dn=q.y+q.h+3-top0;
        const ru=mk(up); sy=(up+top0>2&&!onPin(ru)&&!hit(ru))||dn+top0+ph+6>h-2?up:dn; r=mk(sy); }
      if(!c.mine&&(hit(r)||onPin(r))) continue;
      placed.push(r);
      out.push({name,sx,sy,fs,pw,ph:fs+4,army:showArmy?fmt(c.g.n.army):null,foe:c.foe});
      continue;
    }
    // province names when zoomed in: only where they fit and don't collide
    // v2.8: with the region map (provinces carry "par"), region names only from scale 1.3 up
    if(isRegionMap===null){ try{ isRegionMap=!!(RAW&&RAW.provinces&&RAW.provinces.some(q=>q&&q.par!=null)); }catch(e){ isRegionMap=false; } }
    if(scale>(isRegionMap?1.3:0.55)){
      const fs=clamp(10*scale,9,13); ctx.font=`600 ${fs}px "Segoe UI",sans-serif`;
      for(const p of provinces){
        const sw=(p.bb.x1-p.bb.x0)*scale, sh=(p.bb.y1-p.bb.y0)*scale;
        if(sw<70||sh<40) continue;
        if(p.name===(nations[p.owner]&&nations[p.owner].name)) continue;
        const sx=p.cx*scale+ox, sy=p.cy*scale+oy+10;
        if(sx<0||sy<0||sx>w||sy>h) continue;
        const mk=fs+"|"+p.name; let tw=MW29.get(mk); if(tw===undefined){ tw=ctx.measureText(p.name).width; if(MW29.size>4000) MW29.clear(); MW29.set(mk,tw); }   // v2.9: name widths cached (re-laid out every 150 ms while panning)
        const r={x:sx-tw/2-2,y:sy-fs/2-2,w:tw+4,h:fs+4};
        if(hit(r)||onPin(r)) continue; placed.push(r);
        out.push({prov:true,name:p.name,sx,sy,fs});
      }
    }
    ctx.restore();
    return {out,rects:placed};
  }
  function drawLabels18(w,h,scale,ox,oy,dpr,paint){
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.textAlign="center"; ctx.textBaseline="middle";
    const key=[scale.toFixed(3),ox.toFixed(0),oy.toFixed(0),w,h,state.mapVer||0,state.player,state.tick|0].join("|");
    const now=performance.now();
    if(key!==LC.key){
      const sameZoom=LC.scale!=null&&Math.abs(LC.scale-scale)<1e-4&&LC.mv===(state.mapVer||0);
      if(!sameZoom||now-LC.t>150){ const L=layout(w,h,scale,ox,oy); LC.list=L.out; LC.ox=ox; LC.oy=oy; LC.t=now; LC.scale=scale; LC.mv=state.mapVer||0; }
      LC.key=key;
    }
    const sdx=ox-(LC.ox||ox), sdy=oy-(LC.oy||oy);
    if(sdx||sdy){ ctx.setTransform(dpr,0,0,dpr,dpr*sdx,dpr*sdy); }
    if(!paint){ state._natLabelRects=[];
      for(const L of LC.list) if(!L.prov) state._natLabelRects.push({x:L.sx-L.pw/2+sdx,y:L.sy-L.ph/2-8+sdy,w:L.pw,h:L.ph+(L.army?L.fs*0.75:0)});
      ctx.setTransform(dpr,0,0,dpr,0,0); return; }
    for(const L of LC.list){
      if(L.prov){ ctx.font=`600 ${L.fs}px "Segoe UI",sans-serif`; ctx.lineWidth=3; ctx.strokeStyle="rgba(8,12,20,0.6)"; ctx.strokeText(L.name,L.sx,L.sy); ctx.fillStyle="rgba(255,255,255,0.85)"; ctx.fillText(L.name,L.sx,L.sy); continue; }
      // v2.2: engraved serif small caps with a soft halo instead of a dark box
      const fs2=Math.max(9,L.fs*0.82); ctx.font=`700 ${fs2}px Georgia,"Times New Roman",serif`;
      try{ ctx.letterSpacing=(fs2*0.14).toFixed(1)+"px"; }catch(e){}
      const nm=L.U||(L.U=String(L.name).toUpperCase()); ctx.lineJoin="round";
      ctx.lineWidth=7; ctx.strokeStyle=L.foe?"rgba(70,8,6,0.30)":"rgba(6,10,18,0.28)"; ctx.strokeText(nm,L.sx,L.sy-8);
      ctx.lineWidth=3.2; ctx.strokeStyle=L.foe?"rgba(60,6,4,0.78)":"rgba(6,10,18,0.72)"; ctx.strokeText(nm,L.sx,L.sy-8);
      ctx.fillStyle=L.foe?"#ffd9cf":"#f7efd9"; ctx.fillText(nm,L.sx,L.sy-8);
      try{ ctx.letterSpacing="0px"; }catch(e){}
      if(L.army){ ctx.font=`600 ${Math.max(9,L.fs*0.7)}px "Segoe UI",sans-serif`; ctx.fillStyle="rgba(246,227,176,0.92)"; ctx.fillText(L.army,L.sx,L.sy+L.fs*0.55-6); }
    }
    ctx.setTransform(dpr,0,0,dpr,0,0);
  }
  draw=function(){
    if(state._camLock){ const L=state._camLock; view.scale=view.ts=L.s; view.ox=view.tox=L.ox; view.oy=view.toy=L.oy; if(typeof applyTx==="function") applyTx(); }
    if(state.globeOn&&typeof drawGlobeFrame==="function"){ drawGlobeFrame(); return; }
    draw18();
  };
  draw._ffLock=true;
  if(window.CROWNFALL) window.CROWNFALL.draw=draw;
})();
var drawGlobeLabels=function(){};
/* ===== gfx v1.8: globe names that don't pile up (you and enemies first, then bigger countries) ===== */
(function(){
  if(typeof drawGlobeOverlays!=="function") return;
  const TW=new Map(), GLB=[];
  drawGlobeOverlays=function(){
    const {cssW:w,cssH:h,dpr}=view; GLB.length=0;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    for(const p of provinces){
      if(!p._gScr||!p._gScr.vis||p._gScr.z<0.2)continue;
      let max=0,who=null;
      for(const k in (p.capture||{})) if(p.capture[k]>max){max=p.capture[k];who=+k;}
      if(max>4&&who!=null){
        const bw=18,bh=3.5,x=p._gScr.x,y=p._gScr.y+8;
        ctx.fillStyle="rgba(0,0,0,0.55)"; ctx.fillRect(x-bw/2,y,bw,bh);
        ctx.fillStyle=nations[who]?nations[who].color:"#fff";
        ctx.fillRect(x-bw/2,y,bw*clamp(max/100,0,1),bh);
      }
    }
    if(state.invasions){
      for(const inv of state.invasions){
        const p=provinces[inv.pid]; if(!p||!p._gPath)continue;
        ctx.lineWidth=2.4; ctx.strokeStyle="rgba(80,200,255,0.9)";
        ctx.setLineDash([6,5]); ctx.stroke(p._gPath); ctx.setLineDash([]);
      }
    }
    ctx.textAlign="center"; ctx.textBaseline="middle";
    const me=state.player, c=[];
    const seen=new Set();
    for(const p of provinces){
      if(!p.capital||!p._gScr||!p._gScr.vis||p._gScr.z<0.28)continue;
      const nat=nations[p.owner]; if(!nat||!nat.alive||seen.has(p.owner))continue;
      seen.add(p.owner);
      const sx=p._gScr.x, sy=p._gScr.y;
      if(sx<-40||sy<-20||sx>w+40||sy>h+20)continue;
      const mine=nat.id===me, foe=me>=0&&atWar(me,nat.id);
      c.push({nat,sx,sy,z:p._gScr.z,pri:(mine?1e15:foe?1e14:0)+(nat.gdp||nat.baseGdp||0)});
    }
    c.sort((a,b)=>b.pri-a.pri);
    const placed=[], maxN=Math.max(10,Math.round(w*h/24000));
    for(const L of c){
      if(placed.length>=maxN) break;
      const fs=Math.round(clamp(10+L.z*4,9,16)*2)/2;   // v2.6: half-pixel steps so widths can be cached
      ctx.font=`700 ${fs}px Georgia,serif`;
      const mk=fs+"|"+L.nat.name; let tw=TW.get(mk); if(tw===undefined){ tw=ctx.measureText(L.nat.name).width; if(TW.size>4000) TW.clear(); TW.set(mk,tw); }
      // v2.3: the name sits above the capital pin (pin + bar reach ~36 px above the capital)
      const ly=L.sy-38-fs/2;
      const r={x:L.sx-tw/2-4,y:ly-fs/2-3,w:tw+8,h:fs+6};
      if(L.pri<1e14&&placed.some(q=>r.x<q.x+q.w&&r.x+r.w>q.x&&r.y<q.y+q.h&&r.y+r.h>q.y)) continue;
      placed.push(r);
      GLB.push({t:L.nat.name,x:L.sx,y:ly,f:ctx.font});
    }
    // v2.7: names are painted after the troops (drawGlobeLabels), and their boxes are published so
    // unit models / bases under a name are drawn below it instead of on the 3D layer above it
    state._natLabelRects=placed.map(r=>({x:r.x,y:r.y,w:r.w,h:r.h}));
  };
  // paint the names laid out above; called after the units (drawGlobeFrame), so markers never cover them
  drawGlobeLabels=function(){
    if(!GLB.length) return;
    const {dpr}=view; ctx.save(); ctx.setTransform(dpr,0,0,dpr,0,0); ctx.textAlign="center"; ctx.textBaseline="middle"; ctx.lineJoin="round";
    for(const L of GLB){ ctx.font=L.f; ctx.lineWidth=3.4; ctx.strokeStyle="rgba(8,12,20,0.7)"; ctx.strokeText(L.t,L.x,L.y);
      ctx.fillStyle="rgba(255,255,255,0.97)"; ctx.fillText(L.t,L.x,L.y); }
    ctx.restore(); GLB.length=0;
  };
})();
/* ===== gfx v1.8: map panning is a copy, not a repaint. The land is cached with a margin around
   the screen, so dragging the map just shifts the cached picture; it is only repainted when you zoom,
   the map changes, or you drag past the margin. Ocean is a cheap per-frame gradient. ===== */
(function(){
  if(typeof drawMapBase!=="function"||typeof paintLand!=="function") return;
  let lver=0;
  if(typeof invalidateLand==="function"){ const f=invalidateLand; invalidateLand=function(){ lver++; return f.apply(this,arguments); }; }
  const MC={cv:null,key:"",ox:0,oy:0,m:0};
  window.__CF_MSTAT={repaint:0,direct:0,blit:0};
  drawMapBase=function(){
    const {cssW:w,cssH:h,scale,ox,oy,dpr}=view;
    if(!w||scale==null||ox==null||oy==null) return;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    GFX21.ocean(ctx,w,h,dpr);
    const zooming=Math.abs((view.ts==null?scale:view.ts)-scale)>1e-3;
    const camStill=!zooming&&Math.abs((view.tox==null?ox:view.tox)-ox)<0.2&&Math.abs((view.toy==null?oy:view.toy)-oy)<0.2;
    const m=Math.round(Math.min(240,Math.max(120,Math.max(w,h)*0.2)));
    const base=[scale.toFixed(4),w|0,h|0,dpr,state.mapVer||0,lver,m].join("|");
    const ok=MC.cv&&MC.key===base&&Math.abs(ox-MC.ox)<=m-2&&Math.abs(oy-MC.oy)<=m-2;
    if(!ok&&zooming){
      ctx.setTransform(dpr*scale,0,0,dpr*scale,dpr*ox,dpr*oy);
      GFX21.coast(ctx,scale); paintLand(ctx,scale,false); __CF_MSTAT.direct++;
    } else {
      if(!ok){
        const W=Math.max(1,Math.ceil((w+2*m)*dpr)), H=Math.max(1,Math.ceil((h+2*m)*dpr));
        if(!MC.cv||MC.cv.width!==W||MC.cv.height!==H){ MC.cv=document.createElement("canvas"); MC.cv.width=W; MC.cv.height=H; }
        const c=MC.cv.getContext("2d");
        c.setTransform(1,0,0,1,0,0); c.clearRect(0,0,W,H);
        c.setTransform(dpr*scale,0,0,dpr*scale,dpr*(ox+m),dpr*(oy+m));
        paintLand(c,scale,true);
        if(scale>=0.3) try{ GFX21.waves(c,scale); }catch(e){}
        c.save(); c.globalCompositeOperation="destination-over"; GFX21.coast(c,scale); c.restore();
        MC.key=base; MC.ox=ox; MC.oy=oy; MC.m=m; __CF_MSTAT.repaint++;
      } else __CF_MSTAT.blit++;
      ctx.setTransform(1,0,0,1,0,0);
      ctx.drawImage(MC.cv, Math.round((ox-MC.ox-MC.m)*dpr), Math.round((oy-MC.oy-MC.m)*dpr));
    }
    const tnow=performance.now();
    ctx.setTransform(dpr*scale,0,0,dpr*scale,dpr*ox,dpr*oy);
    for(const p of provinces){ if(p.flash>0){ ctx.fillStyle=`rgba(255,245,210,${Math.min(0.55,p.flash*0.55)})`; ctx.fill(p.path,"evenodd"); } }
    if(state.hover>=0&&provinces[state.hover]){ ctx.fillStyle="rgba(255,255,255,0.08)"; ctx.fill(provinces[state.hover].path,"evenodd"); }
    const key=[Number(scale).toFixed(3),Number(ox).toFixed(1),Number(oy).toFixed(1),state.mapVer||0,w|0,h|0].join("|");
    if(typeof paintPlayerGlowCached==="function") paintPlayerGlowCached(ctx,scale,tnow,key,camStill);
    ctx.setTransform(dpr*scale,0,0,dpr*scale,dpr*ox,dpr*oy);
    if(state.hover>=0&&provinces[state.hover]){ctx.lineWidth=2/scale;ctx.strokeStyle="rgba(255,255,255,0.9)";ctx.stroke(provinces[state.hover].path);}
    if(state.attackTarget>=0){const tp=provinces[state.attackTarget];if(tp){ctx.lineWidth=3/scale;ctx.strokeStyle="rgba(255,80,60,0.95)";ctx.stroke(tp.path);}}
    for(const p of provinces){ if(p.flash>0) p.flash=Math.max(0,p.flash-0.03); }
  };
})();
/* ===== gfx v2.5 (graphics): lag pass =====
   1) DPR cap: the map canvases render at most 1.5x (1x in Low), even on 4K / high-DPI screens.
   2) Layered map cache: SEA (coast shelf, surf, waves) is baked per zoom level and never repainted for
      ownership changes. LAND (colours, relief, borders) and the gold GLOW are separate layers; when a
      province changes hands only its bounding box is repainted (clipped). An invalidate that changed
      nothing on the map repaints nothing.
   3) Zoom / pan never repaint per frame: the cached layers are drawn scaled/shifted (full detail, a bit
      soft for a moment), with a low-res whole-world picture behind them for the edges. Repaints happen
      once the camera has been still for 130 ms, LAND one frame and SEA the next (no single 40 ms hitch).
   4) Idle: the main canvas (and WebGL units) only redraw when something changed; otherwise ~10 fps for
      the slow pulses. Full rate while you interact, the camera moves, units walk, battles/particles run.
   5) Low mode drops waves, the hillshade tile, soft-light texture, bevels and the shadow band, and uses
      lower-resolution caches. ===== */
const GFX25=(function(){
  const X={stat:{land:0,landDirty:0,sea:0,over:0,skipInv:0,xform:0,drawn:0,skipped:0,landMs:0,seaMs:0,dirtyMs:0,overMs:0,maxMs:0}};
  const lite=()=>{ try{ return gfxLite(); }catch(e){ return false; } };
  X.lite=lite;
  // ---- 1) DPR cap ----
  try{
    const d=Object.getOwnPropertyDescriptor(window,"devicePixelRatio")||Object.getOwnPropertyDescriptor(Window.prototype,"devicePixelRatio");
    if(d&&d.get&&d.configurable!==false){
      const real=()=>d.get.call(window)||1;
      X.realDpr=real;
      Object.defineProperty(window,"devicePixelRatio",{configurable:true,enumerable:true,get(){ return Math.min(real(), lite()?1:1.5); }});
    }
  }catch(e){}
  const reDpr=()=>{ try{ if(typeof resize==="function") resize(); }catch(e){} try{ if(typeof UnitGL!=="undefined"&&UnitGL.ok&&UnitGL.resize) UnitGL.resize(); }catch(e){} };
  if(typeof setPerf==="function"){ const sp=setPerf;
    setPerf=function(){ const r=sp.apply(this,arguments); X.forceAll=true; reDpr(); return r; };
    try{ if(window.CROWNFALL) window.CROWNFALL.setPerf=setPerf; }catch(e){} }
  try{ if(typeof view!=="undefined"&&view.dpr&&view.dpr>window.devicePixelRatio+1e-6) setTimeout(reDpr,0); }catch(e){}
  X.relite=()=>{ X.forceAll=true; reDpr(); try{ if(typeof invalidateLand==="function") invalidateLand(); }catch(e){} };   // v2.7: automatic light mode switched on/off

  // ---- 2/3) layered map cache ----
  let lv=0;
  if(typeof invalidateLand==="function"){ const f=invalidateLand; invalidateLand=function(){ lv++; return f.apply(this,arguments); }; }
  const SETTLE=130;
  let camKey="", camT=0, budget=0;
  const S={ land:{bands:4,front:null,back:null,spare:null,content:true},
            glow:{bands:1,front:null,back:null,spare:null,content:true},
            sea:{bands:2,front:null,back:null,spare:null,content:false} };
  let over=null;
  X.layers=S;
  function mk(spare,g){
    const W=Math.max(1,Math.ceil((g.w+2*g.m)*g.dpr*g.R)), H=Math.max(1,Math.ceil((g.h+2*g.m)*g.dpr*g.R));
    let cv=spare&&spare.cv; if(!cv||cv.width!==W||cv.height!==H){ cv=document.createElement("canvas"); cv.width=W; cv.height=H; }
    return {cv,w:g.w,h:g.h,m:g.m,R:g.R,dpr:g.dpr,scale:g.scale,ox:g.ox,oy:g.oy,ck:null,snap:null};
  }
  const k0=L=>L.dpr*L.R;
  function setT(c,L){ const k=k0(L); c.setTransform(k*L.scale,0,0,k*L.scale,k*(L.ox+L.m),k*(L.oy+L.m)); }
  const sameZoom=(L,g)=>!!L&&L.R===g.R&&L.dpr===g.dpr&&L.w===g.w&&L.h===g.h&&L.m===g.m&&Math.abs(L.scale-g.scale)<1e-4;
  const inMargin=(L,g)=>Math.abs(g.ox-L.ox)<=g.m-2&&Math.abs(g.oy-L.oy)<=g.m-2;
  // content snapshot: what the cached LAND / GLOW pictures depend on
  let snapCk=null, snapCur=null;
  /* v2.6: country colours as the map paints them. The war map recolours countries only inside
     paintLand (logic's war_ops wraps it), so asking displayColor() outside it gave the normal colours
     and a war-map switch looked like "nothing changed" to the caches. Ask from inside paintLand. */
  let colCv=null;
  function paintCols(){
    let out=null; const get=()=>{ out=[]; for(const nt of nations){ let k="x"; if(nt.alive){ try{ k=displayColor(nt); }catch(e){ k="?"; } } out[nt.id]=k; } };
    try{ if(!colCv){ colCv=document.createElement("canvas"); colCv.width=colCv.height=1; }
      GFX18.cb=get; paintLand(colCv.getContext("2d"),1,true); }catch(e){} finally{ GFX18.cb=null; }
    if(!out) get(); return out; }
  X.paintCols=paintCols;
  function snapshot(ck){
    if(snapCk===ck&&snapCur) return snapCur;
    const G=GFX18, n=provinces.length, own=new Int32Array(n), occ=new Uint8Array(n); let nuke=0;
    for(let i=0;i<n;i++){ const p=provinces[i]; own[i]=p.owner; try{ occ[i]=G.occupied(p)?1:0; }catch(e){} if(p.nukeScar) nuke+=i+1; }
    let col="", war=""; const pc=paintCols();
    for(const nt of nations){ if(!nt.alive){ col+="x,"; continue; } col+=pc[nt.id]+","; if(nt.wars&&nt.wars.length) war+=nt.id+":"+nt.wars.join(".")+";"; }
    snapCur={own,occ,sig:col+"|"+war+"|"+nuke+"|"+state.player+"|"+lite()}; snapCk=ck; return snapCur;
  }
  function pxRects(L,ids,pad){
    const k=k0(L), out=[]; let area=0;
    for(const i of ids){ const p=provinces[i]; if(!p||!p.bb) continue;
      let x0=(p.bb.x0*L.scale+L.ox+L.m)*k-pad, y0=(p.bb.y0*L.scale+L.oy+L.m)*k-pad, x1=(p.bb.x1*L.scale+L.ox+L.m)*k+pad, y1=(p.bb.y1*L.scale+L.oy+L.m)*k+pad;
      x0=Math.max(0,Math.floor(x0)); y0=Math.max(0,Math.floor(y0)); x1=Math.min(L.cv.width,Math.ceil(x1)); y1=Math.min(L.cv.height,Math.ceil(y1));
      if(x1>x0&&y1>y0){ out.push([x0,y0,x1-x0,y1-y0]); area+=(x1-x0)*(y1-y0); } }
    out.area=area; return out;
  }
  const P={
    land(c,L){ setT(c,L); paintLand(c,L.scale,true); },
    glow(c,L){ if(state.player<0) return; if(state.mapDirty||!state.nationPaths) rebuildNationPaths();
      const path=GFX28.outline(state.player); if(!path) return; setT(c,L); const s=L.scale;   // v2.8: outline only, no gold lines between your own regions
      c.save(); c.shadowColor="rgba(236,201,112,0.9)"; c.shadowBlur=Math.max(6,10*Math.sqrt(s)*k0(L));
      c.lineWidth=3.2/s; c.strokeStyle="rgba(236,201,112,1)"; c.stroke(path); c.restore();
      c.lineWidth=1.4/s; c.strokeStyle="rgba(255,236,170,0.65)"; c.stroke(path); },
    sea(c,L){ setT(c,L); if(!lite()&&L.scale>=0.3) try{ GFX21.waves(c,L.scale); }catch(e){}
      c.save(); c.globalCompositeOperation="destination-over"; GFX21.coast(c,L.scale); c.restore(); },
    over(c,L){ setT(c,L); paintLand(c,L.scale,true); c.save(); c.globalCompositeOperation="destination-over"; GFX21.coast(c,L.scale); c.restore(); }
  };
  let pv=0;   // v2.8: bumped on every change to a cached layer (the static picture below depends on it)
  function paintFull(kind,L){ pv++; const c=L.cv.getContext("2d"); c.setTransform(1,0,0,1,0,0); c.clearRect(0,0,L.cv.width,L.cv.height); c.save(); try{ P[kind](c,L); } finally{ c.restore(); } }
  function paintRects(kind,L,rects){ if(!rects.length) return; pv++; const c=L.cv.getContext("2d"); c.save(); c.setTransform(1,0,0,1,0,0); c.beginPath();
    for(const r of rects){ c.clearRect(r[0],r[1],r[2],r[3]); c.rect(r[0],r[1],r[2],r[3]); } c.clip();
    const cul=(kind==="land"||kind==="over")&&typeof GFX18!=="undefined";
    if(cul){ const k=k0(L), s=L.scale, w=[];
      for(const r of rects){ w.push([(r[0]/k-L.m-L.ox)/s,(r[1]/k-L.m-L.oy)/s,((r[0]+r[2])/k-L.m-L.ox)/s,((r[1]+r[3])/k-L.m-L.oy)/s]); }
      GFX18.cull=GFX18.mkCull(w,30/s); }
    try{ P[kind](c,L); } finally{ if(cul) GFX18.cull=null; c.restore(); } }
  const stamp=(L,ck)=>{ L.ck=ck; L.snap=snapshot(ck); };
  // bring a content layer up to date with the map: nothing, a few dirty boxes, or everything
  function sync(kind,L,ck){
    if(L.ck===ck) return;
    const cur=snapshot(ck), old=L.snap;
    const t0=performance.now();
    if(!old||old.sig!==cur.sig||old.own.length!==cur.own.length){ paintFull(kind,L); X.stat.land++; }
    else { const ids=[]; for(let i=0;i<cur.own.length;i++) if(cur.own[i]!==old.own[i]||cur.occ[i]!==old.occ[i]) ids.push(i);
      if(!ids.length){ X.stat.skipInv++; }
      else { const pad=kind==="glow"?Math.ceil(12+3.2*Math.max(6,10*Math.sqrt(L.scale)*k0(L))):Math.ceil(28*k0(L));
        const rs=pxRects(L,ids,pad);
        if(ids.length>40||rs.area>L.cv.width*L.cv.height*0.5){ paintFull(kind,L); X.stat.land++; }
        else { paintRects(kind,L,rs); X.stat.landDirty++; X.stat.dirtyMs=performance.now()-t0; } } }
    L.ck=ck; L.snap=cur;
  }
  // panned past the cached margin: scroll the picture and paint only the newly exposed strips
  function shift(kind,L,ox,oy){
    const k=k0(L), dx=Math.round((ox-L.ox)*k), dy=Math.round((oy-L.oy)*k), W=L.cv.width, H=L.cv.height;
    if(!dx&&!dy) return;
    if(Math.abs(dx)>=W*0.7||Math.abs(dy)>=H*0.7){ L.ox+=dx/k; L.oy+=dy/k; paintFull(kind,L); X.stat.shiftFull=(X.stat.shiftFull||0)+1; return; }
    // ping-pong: copy into the layer's second canvas at the offset (one copy), then swap
    let alt=L.alt; if(!alt||alt.width!==W||alt.height!==H){ alt=document.createElement("canvas"); alt.width=W; alt.height=H; }
    const c=alt.getContext("2d"); c.setTransform(1,0,0,1,0,0); c.clearRect(0,0,W,H); c.drawImage(L.cv,dx,dy);
    L.alt=L.cv; L.cv=alt;
    L.ox+=dx/k; L.oy+=dy/k;
    const rs=[];
    const pd=kind==="glow"?48:8;   // repaint a little past the seam (soft glow / anti-aliasing match exactly)
    if(dx>0) rs.push([0,0,Math.min(W,dx+pd),H]); else if(dx<0) rs.push([Math.max(0,W+dx-pd),0,Math.min(W,pd-dx),H]);
    if(dy>0) rs.push([0,0,W,Math.min(H,dy+pd)]); else if(dy<0) rs.push([0,Math.max(0,H+dy-pd),W,Math.min(H,pd-dy)]);
    paintRects(kind,L,rs); X.stat.shift=(X.stat.shift||0)+1;
  }
  // keep one layer current: in place (sync / scroll), or a new zoom level built in bands over a few frames
  function update(kind,g,settled,ck){
    const s=S[kind];
    if(s.front&&s.content) sync(kind,s.front,ck);
    if(!s.front){ s.front=mk(s.spare,g); s.spare=null; paintFull(kind,s.front); if(s.content) stamp(s.front,ck); X.stat[kind==="sea"?"sea":"land"]++; return; }
    if(sameZoom(s.front,g)){ s.back=null;   // scroll early (half the margin) when this frame has budget, so layers take turns
      const off=Math.max(Math.abs(g.ox-s.front.ox),Math.abs(g.oy-s.front.oy));
      if(off>g.m-2||(off>g.m*0.45&&budget>0)){ shift(kind,s.front,g.ox,g.oy); budget--; } return; }
    if(!settled){ s.back=null; return; }
    if(s.back&&!(sameZoom(s.back.L,g)&&inMargin(s.back.L,g))) s.back=null;
    if(budget<=0) return;
    if(!s.back){ const L=mk(s.spare,g); s.spare=null; if(s.content) stamp(L,ck);
      const H=L.cv.height, n=s.bands, rows=[]; for(let i=0;i<n;i++){ const y0=Math.floor(H*i/n), y1=Math.floor(H*(i+1)/n); rows.push([0,y0,L.cv.width,y1-y0]); }
      const c=L.cv.getContext("2d"); c.setTransform(1,0,0,1,0,0); c.clearRect(0,0,L.cv.width,H); s.back={L,rows,i:0}; }
    const B=s.back;
    if(s.content&&B.L.ck!==ck){ stamp(B.L,ck); B.i=0; }
    paintRects(kind,B.L,[B.rows[B.i]]); B.i++; budget--; X.stat.bands=(X.stat.bands||0)+1;
    if(B.i>=B.rows.length){ s.spare=s.front; s.front=B.L; s.back=null; pv++; X.stat[kind==="sea"?"sea":"land"]++; }
  }
  function xf(L){ const {scale,ox,oy,dpr}=view; const k=dpr*scale/(k0(L)*L.scale);
    return {k,tx:dpr*(ox-(L.ox+L.m)*scale/L.scale),ty:dpr*(oy-(L.oy+L.m)*scale/L.scale)}; }
  function cov(L){ if(!L) return false; const {k,tx,ty}=xf(L); return tx<=0.5&&ty<=0.5&&tx+L.cv.width*k>=canvas.width-0.5&&ty+L.cv.height*k>=canvas.height-0.5; }
  // draw a cached layer at the current camera (k=1 -> exact pixel copy)
  function blit(L,alpha){
    if(!L) return;
    const {k,tx,ty}=xf(L);
    ctx.save(); if(alpha!=null) ctx.globalAlpha=alpha;
    if(Math.abs(k-1)<1e-6){ ctx.setTransform(1,0,0,1,0,0); ctx.drawImage(L.cv,Math.round(tx),Math.round(ty)); }
    else { ctx.setTransform(k,0,0,k,tx,ty); ctx.imageSmoothingEnabled=true; ctx.drawImage(L.cv,0,0); X.stat.xform++; }
    ctx.restore();
  }
  // low-res whole-world picture, only drawn behind uncovered edges while zooming out or panning far
  function overview(ck){
    const s0=Math.min(0.2,1500/WW), t0=performance.now();
    if(!over){ over=mk(null,{w:WW*s0,h:WH*s0,m:0,R:1,dpr:1,scale:s0,ox:0,oy:0}); paintFull("over",over); stamp(over,ck); }
    else sync("over",over,ck);
    X.stat.over++; X.stat.overMs=performance.now()-t0;
  }
  const ST={cv:null,key:""}; X.staticLayer=ST;
  if(typeof drawMapBase==="function"&&typeof paintLand==="function"){
    drawMapBase=function(){
      const {cssW:w,cssH:h,scale,ox,oy,dpr}=view;
      if(!w||scale==null||ox==null||oy==null) return;
      const now=performance.now();
      ctx.setTransform(dpr,0,0,dpr,0,0);
      if(X.forceAll){ X.forceAll=false; for(const k in S){ S[k].front=S[k].back=S[k].spare=null; } over=null; pv++; }
      const ck=lv+"|"+(state.mapVer||0);
      const ckey=scale+"|"+ox+"|"+oy+"|"+w+"|"+h+"|"+dpr; if(ckey!==camKey){ camKey=ckey; camT=now; }
      const atTarget=Math.abs((view.ts==null?scale:view.ts)-scale)<1e-3&&Math.abs((view.tox==null?ox:view.tox)-ox)<0.5&&Math.abs((view.toy==null?oy:view.toy)-oy)<0.5;
      const settled=atTarget&&now-camT>=SETTLE;
      const m=Math.round(Math.min(240,Math.max(120,Math.max(w,h)*0.2)));
      const gL={w,h,m,R:lite()?0.75:1,dpr,scale,ox,oy}, gS={w,h,m,R:lite()?0.6:1,dpr,scale,ox,oy};
      budget=1;
      update("land",gL,settled,ck); update("glow",gL,settled,ck); update("sea",gS,settled,ck);
      X.settled=settled&&!S.land.back&&!S.glow.back&&!S.sea.back;
      const quiet=settled&&now-lastInput>900;
      if(quiet&&(!over||over.ck!==ck)) overview(ck);
      /* v2.8: static flat-map layer. Once the camera has settled, ocean + sea + land are flattened into
         one canvas, so an idle or animating frame copies one picture instead of three or four. Rebuilt
         only when the camera, size, quality or any cached layer changes; moving frames use the layers. */
      const useOver=!!over&&!(cov(S.land.front)&&cov(S.sea.front));
      const skey=X.settled?ckey+"|"+pv+"|"+lite()+"|"+useOver+"|"+canvas.width+"x"+canvas.height:"";
      if(skey&&ST.key===skey){ ctx.save(); ctx.setTransform(1,0,0,1,0,0); ctx.drawImage(ST.cv,0,0); ctx.restore(); X.stat.staticHit=(X.stat.staticHit||0)+1; }
      else {
        GFX21.ocean(ctx,w,h,dpr);
        if(useOver){ blit(over); X.stat.overUsed=(X.stat.overUsed||0)+1; }
        blit(S.sea.front);
        blit(S.land.front);
        if(skey){ if(!ST.cv||ST.cv.width!==canvas.width||ST.cv.height!==canvas.height){ ST.cv=document.createElement("canvas"); ST.cv.width=canvas.width; ST.cv.height=canvas.height; }
          const sc=ST.cv.getContext("2d"); sc.setTransform(1,0,0,1,0,0); sc.globalCompositeOperation="copy"; sc.drawImage(canvas,0,0); sc.globalCompositeOperation="source-over";
          ST.key=skey; X.stat.staticBuild=(X.stat.staticBuild||0)+1; }
        else if(ST.key) ST.key=""; }
      ctx.setTransform(dpr*scale,0,0,dpr*scale,dpr*ox,dpr*oy);
      for(const p of provinces){ if(p.flash>0){ ctx.fillStyle=`rgba(255,245,210,${Math.min(0.55,p.flash*0.55)})`; ctx.fill(p.path,"evenodd"); } }
      if(state.hover>=0&&provinces[state.hover]){ ctx.fillStyle="rgba(255,255,255,0.08)"; ctx.fill(provinces[state.hover].path,"evenodd"); }
      if(state.player>=0&&S.glow.front){ const pulse=0.55+0.45*Math.sin(now/320); blit(S.glow.front,0.8+0.2*pulse); }
      ctx.setTransform(dpr*scale,0,0,dpr*scale,dpr*ox,dpr*oy);
      if(state.hover>=0&&provinces[state.hover]){ctx.lineWidth=2/scale;ctx.strokeStyle="rgba(255,255,255,0.9)";ctx.stroke(provinces[state.hover].path);}
      if(state.attackTarget>=0){const tp=provinces[state.attackTarget];if(tp){ctx.lineWidth=3/scale;ctx.strokeStyle="rgba(255,80,60,0.95)";ctx.stroke(tp.path);}}
      for(const p of provinces){ if(p.flash>0) p.flash=Math.max(0,p.flash-0.03); }
      const dt=performance.now()-now; if(dt>X.stat.maxMs) X.stat.maxMs=dt;
    };
  }

  // ---- v2.6) globe drawn from a projected map texture ----
  /* The globe used to re-stroke every province, a clipped inner band per country, two texture fills and
     a blurred gold border for every frame it turned (~135 ms per frame without a GPU, 3-9 fps). Now
     the flat map (relief, hills, coast surf, borders, stripes, war colours) is baked once into a
     world texture and projected onto the sphere per pixel, lit per pixel. Turning only re-samples
     pixels (a few ms). Province changes repaint just their boxes in the texture. Names, units, hover,
     fronts and flashes are still drawn on top as before. */
  const GT={lv:{},tab:null,tkey:"",img:null,disc:null,still:null,stillKey:"",q:1,ema:16,moveT:-1e9,lastCam:"",lastT:0,moving:false,
            stat:{texFull:0,texDirty:0,tab:0,frames:0,still:0,move:0,ms:0,texMs:0,q:1}};
  X.globe=GT;
  const PER=7200;   // world x units per 360 degrees (lonlat(): lon=(wx/20-180))
  P.gtex=function(c,L){ setT(c,L); const ls=L.scale*L.thick;
    if(!lite()&&L.big) try{ GFX21.waves(c,Math.max(0.3,ls)); }catch(e){}
    GFX18.texMode=true; try{ paintLand(c,ls,true); } finally{ GFX18.texMode=false; }
    c.save(); c.globalCompositeOperation="destination-over"; try{ GFX21.coast(c,ls); }catch(e){}
    c.fillStyle="rgb(16,58,88)"; c.fillRect(-10,-10,WW+20,WH+20); c.restore(); };
  function texLevel(big){
    const id=big?"big":"small"; let L=GT.lv[id];
    const Tw=big?4096:2048, s=Tw/PER;
    if(!L){ const cv=document.createElement("canvas"); cv.width=Math.ceil(WW*s); cv.height=Math.ceil(WH*s); cv.getContext("2d",{willReadFrequently:true});   // read back on every bake: keep it in CPU memory
      L=GT.lv[id]={cv,w:WW*s,h:WH*s,m:0,R:1,dpr:1,scale:s,ox:0,oy:0,ck:null,snap:null,thick:big?0.5:1,big,Tw:cv.width,Th:cv.height,Pw:Math.round(PER*s),px:null}; }
    return L; }
  function texRead(L,r){ const c=L.cv.getContext("2d");
    if(!L.px||r==="full"){ L.px=new Uint32Array(c.getImageData(0,0,L.Tw,L.Th).data.buffer); return; }
    for(const q of r){ const d=new Uint32Array(c.getImageData(q[0],q[1],q[2],q[3]).data.buffer);
      for(let y=0;y<q[3];y++) L.px.set(d.subarray(y*q[2],(y+1)*q[2]),(q[1]+y)*L.Tw+q[0]); } }
  // what the texture depends on: owners, occupation, and per country its colour + wars
  function tsnap(){
    const G=GFX18, n=provinces.length, own=new Int32Array(n), occ=new Uint8Array(n);
    for(let i=0;i<n;i++){ const p=provinces[i]; own[i]=p.owner; try{ occ[i]=G.occupied(p)?1:0; }catch(e){} occ[i]|=p.nukeScar?2:0; }
    const nk=[], pc=paintCols(); for(const nt of nations){ let k="x"; if(nt.alive){ k=pc[nt.id]; if(nt.wars&&nt.wars.length) k+=":"+nt.wars.join("."); } nk[nt.id]=k; }
    return {own,occ,nk,base:state.player+"|"+lite()+"|"+n};
  }
  /* bring one texture level up to date. Province / colour / war changes repaint only the affected
     provinces' boxes (~10-20 ms). A full bake (first time, player or quality change) is painted in
     bands, one per frame, into a second canvas while the old one stays on screen. */
  const BANDS=16;
  function texSync(L,ck,allowBake){
    const t0=performance.now();
    if(L.queue&&L.queue.length&&!L.bake) texWork(L,t0);
    if(L.ck===ck&&L.px&&!L.bake) return;
    if(L.bake){ const B=L.bake; if(!allowBake) return;
      paintRects("gtex",B.L,[B.rows[B.i]]); B.i++;
      if(B.i>=B.rows.length){ const c=B.L.cv; L.spare=L.cv; L.cv=c; L.px=null; texRead(L,"full"); L.snap=B.snap; L.ck=B.ck; L.bake=null; L.ver=(L.ver||0)+1; GT.stat.texFull++; }
      GT.stat.texMs=+(performance.now()-t0).toFixed(1); return; }
    if(L.ck===ck&&L.px) return;
    const cur=tsnap(), old=L.snap;
    if(!L.px||!old||old.base!==cur.base){
      const H=L.Th, rows=[]; for(let i=0;i<BANDS;i++){ const y0=Math.floor(H*i/BANDS), y1=Math.floor(H*(i+1)/BANDS); rows.push([0,y0,L.Tw,y1-y0]); }
      if(!L.spare||L.spare.width!==L.Tw||L.spare.height!==L.Th){ L.spare=document.createElement("canvas"); L.spare.width=L.Tw; L.spare.height=L.Th; L.spare.getContext("2d",{willReadFrequently:true}); }
      L.bake={L:Object.assign({},L,{cv:L.spare}),rows,i:0,snap:cur,ck}; L.spare=null; L.queue=[];
      const bc=L.bake.L.cv.getContext("2d"); bc.setTransform(1,0,0,1,0,0); bc.clearRect(0,0,L.Tw,L.Th);
      if(allowBake) texSync(L,ck,true); return; }
    const ids=[]; for(let i=0;i<cur.own.length;i++){ const o=cur.own[i];
      if(o!==old.own[i]||cur.occ[i]!==old.occ[i]||cur.nk[o]!==old.nk[o]) ids.push(i); }
    L.ck=ck; L.snap=cur; if(!ids.length) return;
    const rs=pxRects(L,ids,10);
    if(ids.length>120||rs.area>L.Tw*L.Th*0.2){ L.snap={base:"rebake"}; L.ck=null; texSync(L,ck,allowBake); return; }   // big recolour (war map, many captures): bake in bands
    // one clip spanning far-apart boxes rasterises everything in between: group nearby boxes, paint groups separately
    const cl=[]; for(const r of rs){ let a=[r[0],r[1],r[0]+r[2],r[1]+r[3]], hit=true;
      while(hit){ hit=false; for(let i=0;i<cl.length;i++){ const q=cl[i]; if(a[0]<q[2]+24&&q[0]<a[2]+24&&a[1]<q[3]+24&&q[1]<a[3]+24){ a=[Math.min(a[0],q[0]),Math.min(a[1],q[1]),Math.max(a[2],q[2]),Math.max(a[3],q[3])]; cl.splice(i,1); hit=true; break; } } }
      cl.push(a); }
    L.queue=(L.queue||[]).concat(cl.map(a=>[a[0],a[1],a[2]-a[0],a[3]-a[1]]));
    GT.stat.texDirty++; texWork(L,t0); }
  // repaint queued boxes, ~16 ms of work per frame (the rest waits for the next frame)
  function texWork(L,t0){
    if(!L.queue||!L.queue.length) return;
    let n=0; while(L.queue.length&&(n===0||performance.now()-t0<16)){ const r=L.queue.shift(); paintRects("gtex",L,[r]); texRead(L,[r]); n++; }
    L.ver=(L.ver||0)+1; GT.stat.texMs=+(performance.now()-t0).toFixed(1); }
  // per-pixel inverse projection table for one latitude / radius / output size (longitude is just an offset)
  function table(L,bx,by,bw,bh,cx,cy,R,lat){
    const key=[L.Tw,bx,by,bw,bh,cx.toFixed(2),cy.toFixed(2),R.toFixed(3),lat.toFixed(4)].join("|");
    if(GT.tab&&GT.tkey===key) return GT.tab;
    const n=bw*bh; let T=GT.tab;
    if(!T||T.u.length<n) T={u:new Int32Array(n),v:new Int32Array(n),l:new Uint16Array(n)};
    const b1=lat*Math.PI/180, sb=Math.sin(b1), cb=Math.cos(b1), sun=globe.sun||{x:-0.5,y:0.5,z:0.7};
    const ku=L.scale*20*180/Math.PI, kv=L.scale*20*180/Math.PI, v0=90*20*L.scale, iR=1/R, Th=L.Th;
    for(let j=0;j<bh;j++){ const Y=-(by+j+0.5-cy)*iR, YY=Y*Y; let k=j*bw;
      for(let i=0;i<bw;i++,k++){ const Xx=(bx+i+0.5-cx)*iR, d=Xx*Xx+YY;
        if(d>=1){ T.v[k]=-1; continue; }
        const Z=Math.sqrt(1-d);
        const sl=Y*cb+Z*sb; const b=Math.asin(sl>1?1:sl<-1?-1:sl);
        const dl=Math.atan2(Xx,Z*cb-Y*sb);
        T.u[k]=Math.round(dl*ku*16); let v=((v0-b*kv)*16)|0; T.v[k]=v<0?0:v>=Th*16?-2:v;   // 1/16-texel fixed point
        let lit=0.42+0.72*Math.max(0,Xx*sun.x+Y*sun.y+Z*sun.z); lit=lit<0.26?0.26:lit>1.15?1.15:lit;
        T.l[k]=(lit*256)|0; } }
    GT.tab=T; GT.tkey=key; GT.stat.tab++; return T; }
  // sample the texture into an ImageData (nearest texel, lit), longitude as a pixel offset
  // sample the texture into an ImageData, lit per pixel; nearest texel while turning, bilinear when still
  function sample(L,T,img,n,lon,smooth){
    const out=new Uint32Array(img.data.buffer), px=L.px, Tw=L.Tw, Th=L.Th, Pw=L.Pw*16, off=Math.round((lon+180)*20*L.scale*16);
    const tu=T.u, tv=T.v, tl=T.l, deep=0xff000000|(88<<16)|(58<<8)|16;
    for(let k=0;k<n;k++){ const v=tv[k]; if(v===-1){ out[k]=0; continue; }
      const l=tl[k]; let r,g,b;
      if(v===-2){ r=16;g=58;b=88; }
      else { let u=tu[k]+off; if(u>=Pw) u-=Pw; else if(u<0) u+=Pw;
        const x=u>>4, y=v>>4;
        if(!smooth){ const c=x<Tw?px[y*Tw+x]:deep; r=c&255; g=c>>>8&255; b=c>>>16&255; }
        else { const fx=u&15, fy=v&15, x1=x+1>=Pw>>4?0:x+1, y1=y+1<Th?y+1:y;
          const c00=x<Tw?px[y*Tw+x]:deep, c10=x1<Tw?px[y*Tw+x1]:deep, c01=x<Tw?px[y1*Tw+x]:deep, c11=x1<Tw?px[y1*Tw+x1]:deep;
          const w00=(16-fx)*(16-fy), w10=fx*(16-fy), w01=(16-fx)*fy, w11=fx*fy;
          r=((c00&255)*w00+(c10&255)*w10+(c01&255)*w01+(c11&255)*w11)>>8;
          g=((c00>>>8&255)*w00+(c10>>>8&255)*w10+(c01>>>8&255)*w01+(c11>>>8&255)*w11)>>8;
          b=((c00>>>16&255)*w00+(c10>>>16&255)*w10+(c01>>>16&255)*w01+(c11>>>16&255)*w11)>>8; } }
      r=(r*l)>>8; g=(g*l)>>8; b=(b*l)>>8;
      if(r>255)r=255; if(g>255)g=255; if(b>255)b=255;
      out[k]=0xff000000|(b<<16)|(g<<8)|r; } }
  function sky(c,w,h,cx,cy,R){
    const dpr=view.dpr||1, key=[w,h,cx,cy,R.toFixed(1),dpr].join("|");
    if(GT.skyKey!==key){ const W=Math.max(1,w*dpr|0), H=Math.max(1,h*dpr|0);
      if(!GT.sky||GT.sky.width!==W||GT.sky.height!==H){ GT.sky=document.createElement("canvas"); GT.sky.width=W; GT.sky.height=H; }
      const k=GT.sky.getContext("2d"); k.setTransform(dpr,0,0,dpr,0,0); sky0(k,w,h,cx,cy,R); GT.skyKey=key; }
    c.save(); c.setTransform(1,0,0,1,0,0); c.drawImage(GT.sky,0,0); c.restore(); }
  function sky0(c,w,h,cx,cy,R){
    const bg=c.createLinearGradient(0,0,0,h); bg.addColorStop(0,"#050814"); bg.addColorStop(1,"#070d17");
    c.fillStyle=bg; c.fillRect(0,0,w,h);
    const glow=c.createRadialGradient(cx,cy,R*0.92,cx,cy,R*1.16);
    glow.addColorStop(0,"rgba(110,190,255,0)"); glow.addColorStop(0.55,"rgba(80,170,255,0.08)");
    glow.addColorStop(0.85,"rgba(120,200,255,0.28)"); glow.addColorStop(1,"rgba(10,20,40,0)");
    c.fillStyle=glow; c.beginPath(); c.arc(cx,cy,R*1.16,0,Math.PI*2); c.fill(); }
  /* v2.8: the sphere on the graphics card. The same projection and lighting as table()/sample(), done
     per pixel in a WebGL fragment shader from the baked world texture, so turning the globe costs the
     CPU almost nothing and the disc is always full resolution. Used only on a real GPU: on software
     renderers (SwiftShader, llvmpipe, Microsoft Basic Render) the CPU path below is faster, so it stays.
     localStorage "crownfall-glglobe" = "off" forces the CPU path, "force" uses WebGL anyway (testing). */
  const GLG=(function(){
    const G={ok:null,why:"",cv:null,gl:null,prog:null,tex:null,texCv:null,texVer:-1,uploads:0,frames:0,lost:false};
    const pref=()=>{ try{ return localStorage.getItem("crownfall-glglobe")||""; }catch(e){ return ""; } };
    function sh(gl,type,src){ const s=gl.createShader(type); gl.shaderSource(s,src); gl.compileShader(s); if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
    const VS="attribute vec2 a;varying vec2 q;void main(){q=a;gl_Position=vec4(a,0.,1.);}";
    const FS=["precision highp float;varying vec2 q;uniform sampler2D T;uniform vec2 box;uniform vec2 c0;uniform float R;uniform float sb;uniform float cb;",
      "uniform float lon0;uniform vec3 sun;uniform vec2 tv;",   // tv = (texture V of the south edge of the map, unused band = deep sea)
      "void main(){vec2 px=vec2((q.x*.5+.5)*box.x,(.5-q.y*.5)*box.y);float X=(px.x-c0.x)/R;float Y=-(px.y-c0.y)/R;float d=X*X+Y*Y;",
      "if(d>=1.){gl_FragColor=vec4(0.);return;}float Z=sqrt(1.-d);float b=asin(clamp(Y*cb+Z*sb,-1.,1.));float dl=atan(X,Z*cb-Y*sb);",
      "float u=fract((lon0+dl*57.29577951)/360.+.5);float v=(90.-b*57.29577951)/180.*tv.x;vec3 col;",
      "if(v>=tv.y){col=vec3(16.,58.,88.)/255.;}else{col=texture2D(T,vec2(u,v)).rgb;}",
      "float lit=clamp(.42+.72*max(0.,X*sun.x+Y*sun.y+Z*sun.z),.26,1.15);gl_FragColor=vec4(min(col*lit,vec3(1.)),1.);}"].join("");
    function init(){
      G.ok=false; const p=pref(); if(p==="off"){ G.why="off (setting)"; return; }
      try{
        const cv=document.createElement("canvas"); cv.width=cv.height=16;
        const gl=cv.getContext("webgl",{alpha:true,premultipliedAlpha:true,antialias:false,depth:false,stencil:false,preserveDrawingBuffer:true,powerPreference:"high-performance"});
        if(!gl){ G.why="no webgl"; return; }
        let rend=""; try{ const e=gl.getExtension("WEBGL_debug_renderer_info"); rend=String(e?gl.getParameter(e.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)); }catch(e){}
        G.renderer=rend;
        if(p!=="force"&&/swiftshader|llvmpipe|softpipe|software|basic render|mesa offscreen/i.test(rend)){ G.why="software renderer: "+rend; return; }
        const pr=gl.createProgram(); gl.attachShader(pr,sh(gl,gl.VERTEX_SHADER,VS)); gl.attachShader(pr,sh(gl,gl.FRAGMENT_SHADER,FS)); gl.linkProgram(pr);
        if(!gl.getProgramParameter(pr,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
        gl.useProgram(pr);
        const b=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,b); gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
        const la=gl.getAttribLocation(pr,"a"); gl.enableVertexAttribArray(la); gl.vertexAttribPointer(la,2,gl.FLOAT,false,0,0);
        G.u={}; for(const n of ["T","box","c0","R","sb","cb","lon0","sun","tv"]) G.u[n]=gl.getUniformLocation(pr,n);
        G.tex=gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D,G.tex);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        cv.addEventListener("webglcontextlost",e=>{ e.preventDefault(); G.lost=true; G.ok=false; G.why="context lost"; },false);
        G.cv=cv; G.gl=gl; G.prog=pr; G.ok=true; G.why="webgl"+(p==="force"?" (forced)":"");
      }catch(e){ G.ok=false; G.why="init failed: "+(e&&e.message||e); }
    }
    G.use=()=>{ if(G.ok===null) init(); return !!G.ok&&!G.lost; };
    // draw the disc (device pixels bw x bh, sphere centre cxk,cyk, radius Rk) and return the canvas
    G.draw=function(L,bw,bh,cxk,cyk,Rk,lat,lon){
      const gl=G.gl; if(G.cv.width!==bw||G.cv.height!==bh){ G.cv.width=bw; G.cv.height=bh; }
      gl.viewport(0,0,bw,bh);
      if(G.texCv!==L.cv||G.texVer!==L.ver){ gl.bindTexture(gl.TEXTURE_2D,G.tex);
        const pot=(L.Tw&(L.Tw-1))===0&&(L.Th&(L.Th-1))===0;
        if(!pot) gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,L.cv); G.texCv=L.cv; G.texVer=L.ver; G.uploads++; }
      const u=G.u, b1=lat*Math.PI/180, sun=globe.sun||{x:-0.5,y:0.5,z:0.7};
      gl.uniform1i(u.T,0); gl.uniform2f(u.box,bw,bh); gl.uniform2f(u.c0,cxk,cyk); gl.uniform1f(u.R,Rk);
      gl.uniform1f(u.sb,Math.sin(b1)); gl.uniform1f(u.cb,Math.cos(b1)); gl.uniform1f(u.lon0,lon); gl.uniform3f(u.sun,sun.x,sun.y,sun.z);
      // the texture holds WH world units of latitude in Th rows: v (0..1 of the texture) = (90-lat)/180 * (WH*s/Th)
      gl.uniform2f(u.tv,(WH*L.scale)/L.Th,1.0);
      gl.clearColor(0,0,0,0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLE_STRIP,0,4); G.frames++;
      return G.cv; };
    try{ (window.CROWNFALL||(window.CROWNFALL={})).globeGL=()=>({use:G.ok,why:G.why,renderer:G.renderer||"",uploads:G.uploads,frames:G.frames}); }catch(e){}
    return G;
  })();
  X.glGlobe=GLG;
  // the sphere picture (device pixels at resolution q) drawn onto c (css transform)
  function disc(c,w,h,dpr,q,L){
    const cx=w/2, cy=h/2+4, R=globe.r, k=dpr*q;
    const W=Math.ceil(w*k), H=Math.ceil(h*k);
    const bx=Math.max(0,Math.floor((cx-R)*k)-1), by=Math.max(0,Math.floor((cy-R)*k)-1);
    const bw=Math.max(1,Math.min(W,Math.ceil((cx+R)*k)+1)-bx), bh=Math.max(1,Math.min(H,Math.ceil((cy+R)*k)+1)-by);
    const tq=performance.now();
    let glDone=false;
    if(GLG.use()){ try{ const gcv=GLG.draw(L,bw,bh,cx*k-bx,cy*k-by,R*k,globe.lat,globe.lon);
        c.save(); c.imageSmoothingEnabled=true; c.drawImage(gcv,0,0,bw,bh,bx/k,by/k,bw/k,bh/k); glDone=true; GT.stat.gl=(GT.stat.gl||0)+1; }
      catch(e){ GLG.ok=false; GLG.why="draw failed: "+(e&&e.message||e); } }
    if(!glDone){
    const T=table(L,bx,by,bw,bh,cx*k,cy*k,R*k,globe.lat);
    if(!GT.img||GT.img.width!==bw||GT.img.height!==bh) GT.img=new ImageData(bw,bh);
    sample(L,T,GT.img,bw*bh,globe.lon,!GT.moving);

    if(!GT.disc||GT.disc.width<bw||GT.disc.height<bh){ GT.disc=document.createElement("canvas"); GT.disc.width=Math.max(bw,GT.disc?GT.disc.width:0); GT.disc.height=Math.max(bh,GT.disc?GT.disc.height:0); }
    GT.disc.getContext("2d").putImageData(GT.img,0,0);
    c.save(); c.imageSmoothingEnabled=true; c.drawImage(GT.disc,0,0,bw,bh,bx/k,by/k,bw/k,bh/k);
    const per=(performance.now()-tq)/(bw*bh/(k*k));   // ms per css pixel at q=1
    if(GT.moving) GT.cpp=GT.cpp?GT.cpp*0.6+per*0.4:per; }
    // soft limb + a touch of rim light
    c.beginPath(); c.arc(cx,cy,R,0,Math.PI*2); c.lineWidth=1.5; c.strokeStyle="rgba(150,210,255,0.35)"; c.stroke();
    if(state.player>=0){ let all=null, any=false;
      try{ all=GFX28.globePath(state.player); any=!!all; }catch(e){ all=null; }   // v2.8: the real outline, projected
      if(!all){ all=new Path2D(); for(const p of provinces) if(p.owner===state.player&&p._gVis&&p._gPath){ all.addPath(p._gPath); any=true; } }
      if(any){ c.beginPath(); c.arc(cx,cy,R,0,Math.PI*2); c.clip(); c.lineJoin="round"; c.strokeStyle="rgba(236,201,112,0.95)";
        if(GT.moving){ c.globalAlpha=0.35; c.lineWidth=6; c.stroke(all); c.globalAlpha=1; c.lineWidth=2.2; c.stroke(all); }
        else { c.shadowColor="rgba(236,201,112,0.55)"; c.shadowBlur=8; c.lineWidth=2.2; c.stroke(all); c.shadowBlur=0; } } }
    c.restore(); }
  if(typeof drawGlobeFrame==="function"&&typeof buildGlobePaths==="function"&&typeof globe!=="undefined"){
    const prevGlobe=drawGlobeFrame;
    drawGlobeFrame=function(){
      if(X.oldGlobe) return prevGlobe.apply(this,arguments);
      const {cssW:w,cssH:h,dpr}=view; if(!w) return;
      if(!globe.r) globeFit();
      if(globe.dirty) buildGlobePaths();
      const t0=performance.now();
      const cam=[globe.lon.toFixed(3),globe.lat.toFixed(3),globe.r.toFixed(2),w|0,h|0,dpr].join("|");
      if(cam!==GT.lastCam){ GT.lastCam=cam; GT.moveT=t0; }
      const moving=t0-GT.moveT<150; GT.moving=moving;
      const dtF=t0-(GT.lastT||t0); GT.lastT=t0;
      // overlays (fronts, selected outline) use one path per country
      const G=GFX18; G.gpaths=new Map();
      for(const p of provinces){ if(!p._gVis||!p._gPath) continue; let gp=G.gpaths.get(p.owner); if(!gp){ gp=new Path2D(); G.gpaths.set(p.owner,gp); } gp.addPath(p._gPath); }
      const ck=lv+"|"+(state.mapVer||0);
      const L=texLevel(false); texSync(L,ck,!moving||!L.px);   // re-bake bands only while the globe is still
      // not baked yet (the idle pre-bake did not get a chance): finish it now, a one-off ~0.3 s pause
      for(let i=0;i<BANDS+2&&!L.px;i++) texSync(L,ck,true);
      if(!L.px) return prevGlobe.apply(this,arguments);
      if(moving){
        // resolution from the measured cost per pixel: the projected disc gets ~8 ms per frame
        // (less if frames are still slow), so the first frames of a drag are already fast
        if(dtF>0&&dtF<400) GT.ema=GT.ema*0.7+dtF*0.3;
        const area=Math.PI*globe.r*globe.r*Math.min(1,(w*h)/(4*globe.r*globe.r)), cpp=GT.cpp||1e-4;
        GT.bud=Math.max(3,Math.min(12,(GT.bud||6)*(GT.ema>30?0.93:GT.ema<22?1.04:1)));
        GT.q=Math.max(0.4,Math.min(1,Math.sqrt(GT.bud/(cpp*area))));
        const q=GLG.use()?1:(lite()?Math.min(GT.q,0.75):GT.q);   // v2.8: the GPU draws the disc at full resolution
        ctx.setTransform(dpr,0,0,dpr,0,0); sky(ctx,w,h,w/2,h/2+4,globe.r); disc(ctx,w,h,dpr,q,L);
        GT.stillKey=""; GT.stat.move++; GT.stat.q=+q.toFixed(2);
      } else {
        const W=Math.max(1,w*dpr|0), H=Math.max(1,h*dpr|0);
        if(!GT.still||GT.still.width!==W||GT.still.height!==H){ GT.still=document.createElement("canvas"); GT.still.width=W; GT.still.height=H; GT.stillKey=""; }
        const key=cam+"|"+L.Tw+"|"+L.ver+"|"+state.player;
        if(GT.stillKey!==key){ const c=GT.still.getContext("2d"); c.setTransform(dpr,0,0,dpr,0,0); sky(c,w,h,w/2,h/2+4,globe.r); disc(c,w,h,dpr,1,L); GT.stillKey=key; GT.stat.frames++; }
        else GT.stat.still++;
        ctx.setTransform(1,0,0,1,0,0); ctx.drawImage(GT.still,0,0);
      }
      GT.stat.ms=+(performance.now()-t0).toFixed(1);
      ctx.setTransform(dpr,0,0,dpr,0,0);
      for(const p of provinces){
        if(!(p.flash>0)) continue;
        if(p._gVis&&p._gPath){ ctx.fillStyle=`rgba(255,245,210,${Math.min(0.55,p.flash*0.55)})`; ctx.fill(p._gPath,"evenodd"); }
        p.flash=Math.max(0,p.flash-0.03);
      }
      const hover=state.hover>=0?provinces[state.hover]:null;
      if(hover&&hover._gPath){ ctx.fillStyle="rgba(255,255,255,0.08)"; ctx.fill(hover._gPath,"evenodd"); ctx.lineWidth=2; ctx.strokeStyle="rgba(255,255,255,0.9)"; ctx.stroke(hover._gPath); }
      if(state.attackTarget>=0){ const tp=provinces[state.attackTarget]; if(tp&&tp._gPath){ ctx.lineWidth=3; ctx.strokeStyle="rgba(255,80,60,0.95)"; ctx.stroke(tp._gPath); } }
      try{ GFX18.liveGlobe(ctx,performance.now()); }catch(e){}
      drawGlobeOverlays();
      drawUnitsGlobe();
      drawGlobeLabels();
      drawParticlesGlobe();
      drawMinimap();
    };
    // bake the small texture ahead of time while the browser is idle, so the first globe frame is ready
    const ric=window.requestIdleCallback||(f=>setTimeout(()=>f({timeRemaining:()=>50}),200));
    const pre=()=>{ try{
        if(state.phase==="play"&&!state.globeOn&&performance.now()-lastInput>1500&&X.settled!==false){ const L=texLevel(false);
          if(L.snap&&L.px&&!L.bake&&L.snap.base!==(state.player+"|"+lite()+"|"+provinces.length)) L.ck=null;
          if(!L.px||L.bake||L.ck===null){ texSync(L,(lv+"|"+(state.mapVer||0)),true); GT.stat.pre=(GT.stat.pre||0)+1; setTimeout(()=>ric(pre),120); return; } }
      }catch(e){ if(!GT.warned){ GT.warned=1; console.warn("globe prebake",e); } }
      setTimeout(()=>ric(pre),1500); };
    setTimeout(()=>ric(pre),3000);
    try{ const CF=window.CROWNFALL||(window.CROWNFALL={}); CF.globeMoving=()=>!!GT.moving; CF.globeStat=()=>Object.assign({},GT.stat); }catch(e){}
  }

  // ---- 4) idle redraw skipping ----
  let lastInput=0;
  for(const ev of ["pointermove","pointerdown","pointerup","wheel","keydown","keyup","touchmove","touchstart"])
    window.addEventListener(ev,()=>{ lastInput=performance.now(); },{capture:true,passive:true});
  let lastDraw=0, lastSig="", lastW=0, lastH=0;
  function busy(now){
    if(now-lastInput<450) return "input";
    if(state.phase==="play"&&!state.paused) return "running";
    if(state._camLock) return "camLock";
    const sc=view.scale;
    if(view.ts!=null&&Math.abs(view.ts-sc)>1e-4) return "zoom";
    if(view.tox!=null&&(Math.abs(view.tox-view.ox)>0.05||Math.abs(view.toy-view.oy)>0.05)) return "pan";
    if(state.globeOn&&typeof globe!=="undefined"&&(globe.dirty||Math.abs(globe.tlon-globe.lon)>0.01||Math.abs(globe.tlat-globe.lat)>0.01||Math.abs(globe.tr-globe.r)>0.1)) return "globe";
    if(state.particles&&state.particles.length) return "particles";
    if(state.battles&&state.battles.length) return "battles";
    const fx=state.combatFX; if(fx&&((fx.flashes&&fx.flashes.length)||(fx.tracers&&fx.tracers.length)||(fx.shells&&fx.shells.length)||(fx.smokes&&fx.smokes.length))) return "fx";
    if(GFX18.chg&&GFX18.chg.size) return "captureFlash";
    for(const p of provinces) if(p.flash>0) return "flash";
    for(const u of (state.units||[])){ if(u.dest>=0&&u.dest!==u.pid) return "walk"; if(u._firing) return "fire"; }
    if(state.boxSel||state.buildDrag) return "drag";
    if(!state.globeOn&&X.settled===false) return "settle";
    return "";
  }
  function sig(){
    let s=view.scale+"|"+view.ox+"|"+view.oy+"|"+state.hover+"|"+state.selected+"|"+state.selectedProv+"|"+state.attackTarget+"|"+((state.selectedUnits||[]).length)+"|"+(state.mapVer||0)+"|"+lv+"|"+(state.tick|0)+"|"+(state.turnNo||0)+"|"+state.phase+"|"+!!state.globeOn+"|"+state.player;
    if(state.globeOn&&typeof globe!=="undefined") s+="|"+globe.lon+"|"+globe.lat+"|"+globe.r;
    let a=0,n=0; for(const u of (state.units||[])){ a+=(u.ax||0)*1.7+(u.ay||0)*0.3+(u.str||0)*0.01+(u.pid||0); n++; }
    s+="|"+n+"|"+a.toFixed(2)+"|"+((state.buildings||[]).length)+"|"+((state.bases||[]).length);
    return s;
  }
  X.idleFps=10;
  if(typeof draw==="function"){
    const _d=draw;
    draw=function(){
      const now=performance.now();
      const cw=canvas.width, ch=canvas.height;
      const why=busy(now); X.why=why;
      let go=!!why||cw!==lastW||ch!==lastH||now-lastDraw>=1000/X.idleFps-4;
      if(!go){ const s=sig(); if(s!==lastSig) go=true; }
      if(!go){ X.stat.skipped++; return; }
      lastDraw=now; lastW=cw; lastH=ch; X.stat.drawn++;
      const r=_d.apply(this,arguments);
      lastSig=sig();
      return r;
    };
    draw._ffLock=_d._ffLock;
    try{ if(window.CROWNFALL) window.CROWNFALL.draw=draw; }catch(e){}
  }
  X._dbg={paintFull,paintRects,S,shift};
  try{ (window.CROWNFALL||(window.CROWNFALL={})).gfxPerf=()=>Object.assign({dpr:view.dpr,why:X.why,lite:lite()},X.stat); }catch(e){}
  return X;
})();

/* ===== gfx v2.8 (graphics): fewer per-frame costs with many units / regions =====
   1) unitById was a linear search over every unit, and the firefight / hit / figure code calls it per
      shot and per unit every frame (O(units x shots)); it now uses an id -> index map that rebuilds
      itself when the unit list changes (same results, checked on every lookup).
   2) buildGlobePaths re-projected every province ring with 5 trig calls per point on every frame the
      globe turned (1,026 regions: the biggest CPU cost of a globe drag besides the disc). The sines and
      cosines of each point are now computed once, so a frame is multiplies only; same paths. */
(function(){
  if(typeof unitById==="function"){
    let arr=null, len=-1, idx=new Map();
    const rebuild=a=>{ idx=new Map(); for(let i=0;i<a.length;i++){ const u=a[i]; if(u) idx.set(u.id,i); } arr=a; len=a.length; };
    unitById=function(id){
      const a=state.units||[]; if(a!==arr||a.length!==len) rebuild(a);
      let i=idx.get(id); let u=i!=null?a[i]:undefined; if(u&&u.id===id) return u;
      rebuild(a); i=idx.get(id); u=i!=null?a[i]:undefined; return u&&u.id===id?u:undefined; };
    try{ if(window.CROWNFALL) window.CROWNFALL.unitById=unitById; }catch(e){}
  }
  if(typeof buildGlobePaths==="function"&&typeof prepareGlobe==="function"&&typeof globeProject==="function"&&typeof globe!=="undefined"){
    const pre=ring=>{ const n=ring.length, f=new Float64Array(n*4);
      for(let i=0;i<n;i++){ const pt=ring[i]; f[i*4]=Math.sin(pt.lon); f[i*4+1]=Math.cos(pt.lon); f[i*4+2]=Math.sin(pt.lat); f[i*4+3]=Math.cos(pt.lat); } return f; };
    function proj(f,path,K){
      let started=false, visible=0; const {sl0,cl0,sb1,cb1,r,cx,cy}=K;
      for(let o=0;o<f.length;o+=4){ const sL=f[o], cL=f[o+1], sb=f[o+2], cb=f[o+3];
        const sd=sL*cl0-cL*sl0, cd=cL*cl0+sL*sl0;   // sin / cos of (lon - lon0)
        const z=sb1*sb+cb1*cb*cd; if(z<-0.02) continue;
        visible++; const sx=cx+r*cb*sd, sy=cy-r*(cb1*sb-sb1*cb*cd);
        if(!started){ path.moveTo(sx,sy); started=true; } else path.lineTo(sx,sy); }
      if(started) path.closePath(); return visible>2; }
    const _bgp=buildGlobePaths;
    buildGlobePaths=function(){
      try{
        prepareGlobe();
        const {lon:l0,lat:b0,r}=globe, {cssW:w,cssH:h}=view, l0r=l0*Math.PI/180, b1=b0*Math.PI/180;
        const K={sl0:Math.sin(l0r),cl0:Math.cos(l0r),sb1:Math.sin(b1),cb1:Math.cos(b1),r,cx:w/2,cy:h/2+4};
        for(const p of provinces){
          const c=globeProject(p.cx,p.cy);
          if(!c.vis&&c.z<0){ p._gPath=null; p._gVis=false; p._gLit=0; continue; }
          if(!p._llf||p._llfSrc!==p._ll){ p._llf={rings:(p._ll.rings||[]).map(pre),holes:(p._ll.holes||[]).map(pre)}; p._llfSrc=p._ll; }
          const path=new Path2D(); let ok=false;
          for(const f of p._llf.rings) if(proj(f,path,K)) ok=true;
          for(const f of p._llf.holes) proj(f,path,K);
          p._gPath=ok?path:null; p._gVis=ok; p._gLit=globeLight(c); p._gScr=c;
        }
        globe.dirty=false;
      }catch(e){ if(!buildGlobePaths._w){ buildGlobePaths._w=1; console.warn("globe paths",e); } return _bgp.apply(this,arguments); }
    };
  }
})();

/* ===== gfx v2.9 (graphics): minimap from a cached picture =====
   game.js's drawMinimap repainted the ocean and filled every country's full-detail outline into the
   minimap on every frame (~3 ms a frame while panning). The countries only change when ownership or
   colours change, so they are drawn once into a spare canvas; each frame just copies it and draws the
   white view box. Same picture as before. */
(function(){
  if(typeof drawMinimap!=="function") return;
  const _dm=drawMinimap; let cv=null, key="", np=null;
  drawMinimap=function(){
    try{
      const m=$("mini"); if(!m) return;
      if(state.phase==="title"){ m.style.display="none"; return; }
      m.style.display="block";
      if(state.mapDirty||!state.nationPaths) rebuildNationPaths();
      const NP=state.nationPaths, W=m.width, H=m.height;
      let k=W+"x"+H+"|"+state.player+"|"; if(NP) for(const [oid] of NP){ const n=nations[oid]; if(n&&n.alive) k+=oid+":"+displayColor(n)+","; }
      const s=Math.min(W/WW,H/WH), ox=(W-WW*s)/2, oy=(H-WH*s)/2;
      if(!cv||k!==key||NP!==np){
        if(!cv) cv=document.createElement("canvas"); if(cv.width!==W||cv.height!==H){ cv.width=W; cv.height=H; }
        const b=cv.getContext("2d"); b.setTransform(1,0,0,1,0,0); b.clearRect(0,0,W,H);
        b.fillStyle="#0a1c2b"; b.fillRect(0,0,W,H); b.setTransform(s,0,0,s,ox,oy);
        if(NP) for(const [oid,path] of NP){ const n=nations[oid]; if(!n||!n.alive) continue; b.fillStyle=displayColor(n); b.fill(path,"evenodd"); }
        if(state.player>=0&&NP&&NP.has(state.player)){ b.strokeStyle="#f3d27a"; b.lineWidth=2/s; b.stroke(NP.get(state.player)); }
        b.setTransform(1,0,0,1,0,0); key=k; np=NP; X29.miniBuild++;
      } else X29.miniHit++;
      const c=m.getContext("2d"); c.setTransform(1,0,0,1,0,0); c.clearRect(0,0,W,H); c.drawImage(cv,0,0);
      const {cssW:w,cssH:h,scale,ox:vx,oy:vy}=view;
      const x0=-vx/scale, y0=-vy/scale, x1=(w-vx)/scale, y1=(h-vy)/scale;
      c.setTransform(s,0,0,s,ox,oy); c.strokeStyle="rgba(255,255,255,0.85)"; c.lineWidth=1.5/s; c.strokeRect(x0,y0,x1-x0,y1-y0);
      c.setTransform(1,0,0,1,0,0);
    }catch(e){ if(!drawMinimap._w){ drawMinimap._w=1; console.warn("minimap cache",e); } return _dm.apply(this,arguments); }
  };
  try{ (window.CROWNFALL||(window.CROWNFALL={})).gfxCull=()=>Object.assign({},X29); }catch(e){}
})();
/* ===== gfx v2.10 (graphics): one figure list per frame =====
   collectUnitFigures (every unit, base and building -> screen figures) ran two or three times per frame
   (WebGL troops layer, the 2D draw + click areas, the "any big figure" check). Late in a war that is
   ~400 units and ~900 buildings each time. Now it is built once per drawn frame and reused; the click
   areas it fills in are the same list, so they still match what is on screen. */
(function(){
  if(typeof draw!=="function") return;
  let FR=0, memoFr=-1, memo=null, memoIn=null; const st={built:0,reused:0};
  function ensure(){
    if(typeof collectUnitFigures!=="function"||collectUnitFigures._m10) return;
    const inner=collectUnitFigures;
    const m=function(now){
      if(memoFr===FR&&memo&&memoIn===inner&&!window.__gfx10off){ st.reused++; return memo; }
      const r=inner.apply(this,arguments); memo=r; memoFr=FR; memoIn=inner; st.built++; return r; };
    m._m10=true; collectUnitFigures=m;
  }
  const _d=draw;
  draw=function(){ FR++; try{ ensure(); }catch(e){} return _d.apply(this,arguments); };
  draw._ffLock=_d._ffLock;
  try{ if(window.CROWNFALL){ window.CROWNFALL.draw=draw; window.CROWNFALL.gfxFigs=()=>Object.assign({},st); } }catch(e){}
})();

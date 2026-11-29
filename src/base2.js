/* ===== v1.4/v1.5: edge scroll off by default + smaller 3D models ===== */
const EDGEKEY="crownfall-edgescroll";
const MODELSIZEKEY="crownfall-modelsize-v15"; // bumped so v1.4 "small" saves don't stick

function modelSizeMul(){
  const s=state.modelSize||"tiny";
  if(s==="large") return 1;
  if(s==="medium") return 0.8;
  if(s==="small") return 0.55;
  return 0.275; // Tiny (default): ~50% of v1.4 Small, ~27.5% of v1.3
}

function zoomModelScale(){
  if(state.globeOn && typeof globe!=="undefined" && globe){
    return clamp((globe.r||300)/450, 0.22, 1.6);
  }
  const sc=(typeof view!=="undefined" && view && view.scale)||0.15;
  // Matches the old mid/close curve near scale 1.35, but shrinks when zoomed out
  // so models don't cover provinces on the world view (old floor was 0.8).
  return clamp(0.20 + sc*0.83, 0.22, 1.7);
}

function loadV14Prefs(){
  try{
    const e=localStorage.getItem(EDGEKEY);
    // missing or "0" => off; only "1" enables
    state.edgeScroll=e==="1";
  }catch(err){ state.edgeScroll=false; }
  try{
    const s=localStorage.getItem(MODELSIZEKEY);
    state.modelSize=(s==="tiny"||s==="small"||s==="medium"||s==="large")?s:"tiny";
  }catch(err){ state.modelSize="tiny"; }
}

function saveV14Prefs(){
  try{
    localStorage.setItem(EDGEKEY, state.edgeScroll?"1":"0");
    localStorage.setItem(MODELSIZEKEY, state.modelSize||"tiny");
  }catch(err){}
}

function setEdgeScroll(on){
  state.edgeScroll=!!on;
  saveV14Prefs();
  syncV14SettingsUI();
  return state.edgeScroll;
}

function setModelSize(s){
  state.modelSize=(s==="small"||s==="medium"||s==="large")?s:"tiny";
  saveV14Prefs();
  syncV14SettingsUI();
  if(typeof draw==="function") try{ draw(); }catch(e){}
  return state.modelSize;
}

function fillModelSizeButtons(el){
  if(!el) return;
  const cur=state.modelSize||"tiny";
  el.innerHTML=["tiny","small","medium","large"].map(s=>{
    const lab=s[0].toUpperCase()+s.slice(1);
    return `<button class="btn${s===cur?" on":""}" type="button" data-ms="${s}">${lab}</button>`;
  }).join("");
  el.querySelectorAll("button").forEach(b=>{
    b.onclick=()=>setModelSize(b.dataset.ms);
  });
}

function syncV14SettingsUI(){
  const edgeBoxes=["tEdge","helpEdge"].map(id=>document.getElementById(id)).filter(Boolean);
  edgeBoxes.forEach(el=>{ el.checked=!!state.edgeScroll; });
  fillModelSizeButtons(document.getElementById("tModel"));
  fillModelSizeButtons(document.getElementById("helpModel"));
}

function bindV14Settings(){
  const bindEdge=id=>{
    const el=document.getElementById(id); if(!el) return;
    el.checked=!!state.edgeScroll;
    el.onchange=()=>setEdgeScroll(el.checked);
  };
  bindEdge("tEdge");
  bindEdge("helpEdge");
  syncV14SettingsUI();
}

function padHitList(arr, minPx){
  if(!arr) return;
  const m=minPx==null?24:minPx;
  for(const h of arr){
    if(!h) continue;
    const cx=h.x+(h.w||0)/2, cy=h.y+(h.h||0)/2;
    const w=Math.max(h.w||0, m), ht=Math.max(h.h||0, m);
    h.x=cx-w/2; h.y=cy-ht/2; h.w=w; h.h=ht;
  }
}

function installV14(){
  loadV14Prefs();

  // Scale every 3D figure (units + buildings) by the Model size setting.
  // Hits stay a usable click target even when Small is selected.
  if(typeof figureScale==="function"){
    const _fs=figureScale;
    figureScale=function(){
      return zoomModelScale() * modelSizeMul();
    };
  }

  if(typeof Unit3D!=="undefined" && Unit3D.drawAndHit){
    const _dh=Unit3D.drawAndHit.bind(Unit3D);
    Unit3D.drawAndHit=function(ctx, now){
      const r=_dh(ctx, now);
      padHitList(state._unitHits, 24);
      padHitList(state._baseHits, 24);
      padHitList(state._bldHits, 24);
      return r;
    };
  }

  if(typeof armyPanTick==="function"){
    const _apt=armyPanTick;
    armyPanTick=function(dt){
      if(!state.edgeScroll){
        const prev=state._mouseCss;
        state._mouseCss=null;
        const r=_apt(dt);
        state._mouseCss=prev;
        return r;
      }
      return _apt(dt);
    };
  }

  const _bto=typeof bindTitleOptions==="function"?bindTitleOptions:null;
  if(_bto){
    bindTitleOptions=function(){
      _bto();
      bindV14Settings();
    };
  }
  const _bh=typeof bindHelp==="function"?bindHelp:null;
  if(_bh){
    bindHelp=function(){
      _bh();
      bindV14Settings();
    };
  }
  bindV14Settings();

  if(typeof refreshCExports==="function"){
    const _r=refreshCExports;
    refreshCExports=function(){
      _r();
      const C=window.CROWNFALL||(window.CROWNFALL={});
      C.setEdgeScroll=setEdgeScroll;
      C.setModelSize=setModelSize;
      C.modelSizeMul=modelSizeMul;
      C.edgeScroll=()=>!!state.edgeScroll;
      C.modelSize=()=>state.modelSize||"tiny";
      if(typeof zoomModelScale==="function") C.zoomModelScale=zoomModelScale;
      if(typeof armyPanTick==="function") C.armyPanTick=armyPanTick;
    };
    refreshCExports();
  }
}

if(typeof document!=="undefined"){
  if(document.readyState==="loading") document.addEventListener("DOMContentLoaded", installV14);
  else installV14();
}

/* ===== v1.5: no-teleport movement — every unit walks a continuous world path ===== */
function packUnitMotion(u){
  if(!u)return u;
  return {
    id:u.id,owner:u.owner,pid:u.pid,str:u.str,type:u.type,dest:u.dest,manual:u.manual,
    ax:u.ax,ay:u.ay,tx:u.tx,ty:u.ty,fromPid:u.fromPid,assault:u.assault,
    facing:u.facing,loco:u.loco,
    wps:u.wps?u.wps.map(w=>({x:w.x,y:w.y,pid:w.pid,border:!!w.border})):null,
    wpI:u.wpI, route:u.route&&u.route.slice(), hold:!!u._hold, fromDrop:!!u.fromDrop
  };
}
function ensureUnitPos(u){
  if(!u)return;
  if(u.ax==null||u.ay==null){
    const p=provinces[u.pid];
    if(p){ u.ax=u.ax!=null?u.ax:p.cx; u.ay=u.ay!=null?u.ay:p.cy; }
  }
  if(u.tx==null) u.tx=u.ax;
  if(u.ty==null) u.ty=u.ay;
}
function walkUnitTo(u, destPid, opts){
  if(!u||destPid==null||destPid<0)return false;
  ensureUnitPos(u);
  // Province membership changes only when tickUnitTravel crosses the border.
  u.dest=destPid;
  if(opts&&opts.assault) u.assault=destPid;
  if(opts&&opts.manual) u.manual=state.tick;
  if(opts&&opts.fly) u.loco="fly";
  if(opts&&opts.fly){
    const dest=provinces[destPid]; if(!dest)return false;
    u.wps=[{x:u.ax,y:u.ay,pid:u.pid},{x:dest.cx,y:dest.cy,pid:destPid}];
    u.wpI=1; u.tx=dest.cx; u.ty=dest.cy; u._hold=false; u.route=[u.pid,destPid];
    return true;
  }
  return typeof buildTravel==="function"?buildTravel(u,destPid):false;
}

function drawUnitFormationsAtWorldPos(now){
  const zoomed=typeof combatZoomedIn==="function"?combatZoomedIn():true;
  const cell=zoomed?36:80;
  const groups=new Map();
  for(const u of (state.units||[])){
    if(!u||u.str<=0)continue;
    ensureUnitPos(u);
    const k=u.owner+":"+Math.round((u.ax||0)/cell)+":"+Math.round((u.ay||0)/cell);
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k).push(u);
  }
  const hits=[];
  for(const list of groups.values()){
    list.sort((a,b)=>b.str-a.str);
    const owner=list[0].owner, nat=nations[owner]; if(!nat||!nat.alive)continue;
    const col=typeof displayColor==="function"?displayColor(nat):nat.color;
    const mx=list.reduce((s,u)=>s+u.ax,0)/list.length;
    const my=list.reduce((s,u)=>s+u.ay,0)/list.length;
    const pr=scrOf(mx,my);
    if(!pr||!pr.vis)continue;
    if(pr.x<-60||pr.y<-40||pr.x>view.cssW+60||pr.y>view.cssH+40)continue;
    const typ=typeof dominantType==="function"?dominantType(list):list[0].type;
    const str=list.reduce((s,u)=>s+u.str,0);
    const selected=(state.selectedUnits||[]).some(id=>list.some(u=>u.id===id));
    const supplied=list.every(u=>u.supplied!==false);
    if(typeof drawFormation==="function") drawFormation(ctx, pr.x, pr.y-8, typ, col, list.length, selected, str, supplied);
    const s=typeof figureScale==="function"?figureScale():1;
    const hw=16*s, hh=14*s;
    const box={x:pr.x-hw,y:pr.y-hh-8,w:hw*2,h:hh*2+10};
    for(const u of list.slice().reverse()) hits.push({uid:u.id,x:box.x,y:box.y,w:box.w,h:box.h});
  }
  state._unitHits=hits;
}

function installSmoothMotion(){
  if(installSmoothMotion._ok)return;
  installSmoothMotion._ok=true;

  if(typeof retreatDefenders==="function"){
    retreatDefenders=function(p,def,att){
      if(!def||!p)return;
      const us=typeof unitsAt==="function"?unitsAt(p.id,def.id):(state.units||[]).filter(u=>u.pid===p.id&&u.owner===def.id&&u.str>0);
      const opt=(typeof moveAdj==="function"?moveAdj(p):[]).map(j=>provinces[j]).filter(q=>q&&q.owner===def.id);
      for(const u of us){
        if(!opt.length){u.str=0;continue;}
        walkUnitTo(u, opt[0].id);
      }
    };
  }
  if(typeof advanceInto==="function"){
    advanceInto=function(p,nid){
      if(!p)return;
      let moved=0;
      const adj=typeof moveAdj==="function"?moveAdj(p):[];
      for(const j of adj){
        const us=typeof unitsAt==="function"?unitsAt(j,nid):(state.units||[]).filter(u=>u.pid===j&&u.owner===nid&&u.str>0);
        for(const u of us){
          if((u.type==="air")||(typeof normType==="function"&&["air","bomb","transport"].includes(normType(u.type)))) continue;
          if(moved>=3)return;
          walkUnitTo(u, p.id);
          moved++;
        }
      }
    };
  }
  if(typeof beachheadUnits==="function"){
    const _bh=beachheadUnits;
    beachheadUnits=function(nid,pid){
      const us=(typeof unitsOf==="function"?unitsOf(nid):(state.units||[]).filter(u=>u.owner===nid)).filter(u=>u.str>0&&u.type!=="air").sort((a,b)=>b.str-a.str);
      let n=0;
      for(const u of us){
        if(n>=3)break;
        walkUnitTo(u, pid);
        n++;
      }
      if(n===0){
        const att=nations[nid];
        const str=Math.min((att&&att.army||0)*0.12,12000);
        if(str>400 && typeof spawnUnit==="function"){ spawnUnit(nid,pid,str,"rifle"); if(typeof recountArmy==="function") recountArmy(att); }
      }
    };
  }
  if(typeof repatriateUnits==="function"){
    repatriateUnits=function(nid){
      const cap=(typeof nProvs==="function"?nProvs(nid):provinces.filter(p=>p.owner===nid)).find(p=>p.capital)
        || (typeof nProvs==="function"?nProvs(nid)[0]:null);
      if(!cap)return;
      const us=typeof unitsOf==="function"?unitsOf(nid):(state.units||[]).filter(u=>u.owner===nid);
      for(const u of us){
        const p=provinces[u.pid];
        if(!p||p.owner===nid||(typeof allied==="function"&&allied(u.owner,p.owner)))continue;
        walkUnitTo(u, cap.id);
      }
    };
  }
  if(typeof dropParatroops==="function"){
    const _drop=dropParatroops;
    dropParatroops=function(attId,pid,silent){
      const before=new Map();
      for(const u of (state.units||[])) before.set(u.id,{pid:u.pid,ax:u.ax,ay:u.ay,dest:u.dest});
      const ok=_drop(attId,pid,silent);
      for(const u of (state.units||[])){
        const b=before.get(u.id); if(!b)continue;
        if(u.fromDrop && u.pid!==b.pid){
          const destPid=u.pid;
          u.pid=b.pid;
          u.ax=b.ax!=null?b.ax:u.ax; u.ay=b.ay!=null?b.ay:u.ay;
          ensureUnitPos(u);
          u.fromDrop=true;
          walkUnitTo(u, destPid, {fly:true,assault:true});
        }
      }
      return ok;
    };
  }
  if(typeof splitUnit==="function"){
    const _sp=splitUnit;
    splitUnit=function(id){
      const u=typeof unitById==="function"?unitById(id):null;
      const b=_sp(id);
      if(b&&u){
        b.ax=u.ax; b.ay=u.ay; b.tx=u.tx; b.ty=u.ty;
        if(b.dest>=0 && b.dest!==b.pid && typeof buildTravel==="function") buildTravel(b,b.dest);
      }
      return b;
    };
  }
  if(typeof autoFrontFor==="function"){
    const _af=autoFrontFor;
    autoFrontFor=function(n){
      const before=new Map();
      const us=typeof unitsOf==="function"?unitsOf(n&&n.id):[];
      for(const u of us) before.set(u.id,u.dest);
      const r=_af(n);
      for(const u of (typeof unitsOf==="function"?unitsOf(n&&n.id):[])){
        if(u&&u.dest>=0 && u.dest!==before.get(u.id)){
          ensureUnitPos(u);
          if(typeof buildTravel==="function") buildTravel(u,u.dest);
        }
      }
      return r;
    };
  }
  if(typeof snapshot==="function"){
    const _snap=snapshot;
    snapshot=function(){
      const s=_snap();
      if(s) s.units=(state.units||[]).map(packUnitMotion);
      return s;
    };
  }
  if(typeof applySnap==="function"){
    const _ap=applySnap;
    applySnap=function(s){
      const r=_ap(s);
      for(const u of (state.units||[])){
        if(u.hold!=null && u._hold==null) u._hold=!!u.hold;
        ensureUnitPos(u);
        if(u.dest>=0 && u.dest!==u.pid && (!u.wps||!u.wps.length) && typeof buildTravel==="function") buildTravel(u,u.dest);
      }
      return r;
    };
  }
  if(typeof spawnUnit==="function"){
    const _su=spawnUnit;
    spawnUnit=function(nid,pid,str,type,opts){
      const u=_su(nid,pid,str,type,opts);
      if(u){
        // Prefer the military/naval base location when the spawn province has one
        if((u.ax==null||(opts&&opts.atBase!==false)) && typeof state.bases!=="undefined" && !(opts&&opts.ax!=null)){
          const base=(state.bases||[]).find(b=>b.pid===u.pid&&b.owner===nid);
          if(base){
            const pr=provinces[u.pid];
            if(pr){
              const wx=pr.cx+(base.kind==="nav"?14:-16), wy=pr.cy+(base.kind==="nav"?10:-16);
              if(u.ax==null||(u.ax===pr.cx&&u.ay===pr.cy)){ u.ax=wx; u.ay=wy; u.tx=wx; u.ty=wy; }
            }
          }
        }
        ensureUnitPos(u);
        if(u.dest>=0 && u.dest!==u.pid && typeof buildTravel==="function") buildTravel(u,u.dest);
      }
      return u;
    };
  }
  if(typeof drawUnitFormations==="function"){
    const _df=drawUnitFormations;
    drawUnitFormations=function(now){
      const nato=typeof unitStyle==="function" && unitStyle()==="nato";
      if(nato){
        drawUnitFormationsAtWorldPos(now);
        drawUnitFormations._drew=true;
        return;
      }
      // 3D path already uses u.ax/u.ay; keep that wrapper
      return _df(now);
    };
  }

  if(typeof refreshCExports==="function"){
    const _r=refreshCExports;
    refreshCExports=function(){
      _r();
      const C=window.CROWNFALL||(window.CROWNFALL={});
      C.walkUnitTo=walkUnitTo;
      C.tickUnitTravel=typeof tickUnitTravel==="function"?tickUnitTravel:C.tickUnitTravel;
      C.buildTravel=typeof buildTravel==="function"?buildTravel:C.buildTravel;
      C.unitSpeed=typeof unitSpeed==="function"?unitSpeed:C.unitSpeed;
      if(typeof gameTick==="function") C.gameTick=gameTick;
      if(typeof tickCam==="function") C.tickCam=tickCam;
      if(typeof scrOf==="function") C.scrOf=scrOf;
      if(typeof retreatDefenders==="function") C.retreatDefenders=retreatDefenders;
      if(typeof draw==="function") C.draw=draw;
      C.setSimFlags=function(o){
        if(!o)return;
        if(o.paused!=null) state.paused=!!o.paused;
        if(o.speed!=null) state.speed=+o.speed||1;
        if(o.camLock){
          state._camLock={s:view.scale, ox:view.ox, oy:view.oy, ts:view.ts, tox:view.tox, toy:view.toy};
        } else if(o.camLock===false){
          state._camLock=null;
        }
        if(o.accum!=null) state.accum=o.accum;
        if(o.forceTravel!=null) state._forceTravel=!!o.forceTravel;
      };
      C.advanceAccum=function(add, tickMs){
        state.accum=(state.accum||0)+add;
        const T=tickMs||700;
        let n=0;
        while(state.accum>=T){ state.accum-=T; if(typeof gameTick==="function") gameTick(); n++; }
        return n;
      };
      C.getLiveUnit=function(id){ return (state.units||[]).find(u=>u.id===id); };
      C.getUnitWorld=function(){
        return (state.units||[]).filter(u=>u&&u.str>0).map(u=>({id:u.id,owner:u.owner,type:u.type,pid:u.pid,str:u.str,ax:u.ax,ay:u.ay,dest:u.dest,hold:!!u._hold}));
      };
    };
    refreshCExports();
  }
}

if(typeof document!=="undefined"){
  if(document.readyState==="loading") document.addEventListener("DOMContentLoaded", installSmoothMotion);
  else installSmoothMotion();
}

/* ===== Browser compatibility: Opera / Opera GX, audio unlock, FPS cap, fullscreen ===== */
const PERFKEY="crownfall-perf";
const PERF_MODES={
  high:{label:"High", cap:0, lite:false},
  balanced:{label:"Balanced", cap:45, lite:false},
  low:{label:"Low", cap:30, lite:true}
};

function isOperaFamily(){
  const ua=navigator.userAgent||"";
  return /OPR\/|OPX\//.test(ua) || /\bOpera\b/.test(ua);
}
function isOperaGX(){
  const ua=navigator.userAgent||"";
  return /OPX\//.test(ua) || /Opera GX/i.test(ua) || /Edition GX/i.test(ua) || /\bGX\//.test(ua);
}
function browserCompatNote(){
  return "<b>Browser compatibility.</b> Crownfall runs in Chrome, Edge, Opera, Opera GX, Firefox, and Safari. In Opera or Opera GX, if the map feels choppy, set Performance to Low — GX RAM and CPU limiters can cap the frame rate. If multiplayer cannot connect, allow this site in Opera's Ad blocker and Tracker blocker, and pause Opera VPN. Or play in the browser with no install, or use Same computer in Multiplayer.";
}
function mpBlockerHint(){
  if(isOperaFamily())
    return " If you use Opera or Opera GX, allow this site in the Ad blocker and Tracker blocker, and try turning off Opera VPN. You can also use Advanced / having trouble? or play on the same computer.";
  return " A tracker blocker, ad blocker, or VPN may be blocking the connection. You can also use Advanced / having trouble? or play on the same computer.";
}

function loadPerf(){
  let m="high";
  try{ const s=localStorage.getItem(PERFKEY); if(s&&PERF_MODES[s]) m=s; }catch(e){}
  state.perfMode=m;
  return m;
}
function getPerf(){ return PERF_MODES[state.perfMode]?state.perfMode:"high"; }
function perfCapFps(){ return (PERF_MODES[getPerf()]||PERF_MODES.high).cap; }
function perfIsLite(){ return !!(PERF_MODES[getPerf()]||{}).lite; }
function setPerf(mode, silent){
  if(!PERF_MODES[mode]) mode="high";
  state.perfMode=mode;
  try{ localStorage.setItem(PERFKEY, mode); }catch(e){}
  fillPerfButtons(document.getElementById("tPerf"));
  fillPerfButtons(document.getElementById("helpPerf"));
  if(!silent && typeof feedback==="function"){
    const cap=perfCapFps();
    feedback(cap?("Performance: "+PERF_MODES[mode].label+" (FPS cap "+cap+")."):("Performance: "+PERF_MODES[mode].label+" (uncapped)."), "good", false);
  }
  return mode;
}
function fillPerfButtons(host){
  if(!host) return;
  const cur=getPerf();
  host.innerHTML=["high","balanced","low"].map(id=>{
    const on=id===cur?" on":"";
    return `<button class="btn${on}" data-perf="${id}">${PERF_MODES[id].label}</button>`;
  }).join("");
  host.querySelectorAll("button").forEach(b=>{
    b.onclick=()=>setPerf(b.dataset.perf);
  });
}
function fillCompatNotes(){
  const html=browserCompatNote();
  for(const id of ["helpCompat","tCompat"]){
    const el=$(id); if(el) el.innerHTML=html;
  }
}

/* Audio: browsers (including Opera) start AudioContext suspended until a user gesture. */
const _ensureAudio0=typeof ensureAudio==="function"?ensureAudio:null;
ensureAudio=function(){
  if(_ensureAudio0) _ensureAudio0();
  else if(!actx){ try{actx=new (window.AudioContext||window.webkitAudioContext)();}catch(e){} }
  if(actx && actx.state==="suspended"){
    try{ const p=actx.resume(); if(p&&p.catch) p.catch(()=>{}); }catch(e){}
  }
  return actx;
};
function unlockAudioFromGesture(){
  ensureAudio();
  window.__CF_AUDIO_UNLOCKED=!!(actx && actx.state!=="suspended");
}
["pointerdown","keydown","touchstart","click"].forEach(ev=>{
  window.addEventListener(ev, unlockAudioFromGesture, true);
});

/* Fullscreen: Opera supports the standard API and the webkit prefix. F is Fortify, so use a button (or the browser's F11). */
function isFullscreen(){ return !!(document.fullscreenElement||document.webkitFullscreenElement); }
function toggleFullscreen(){
  try{
    if(isFullscreen()){
      const exit=document.exitFullscreen||document.webkitExitFullscreen||document.webkitCancelFullScreen;
      if(exit) return Promise.resolve(exit.call(document)).catch(()=>{});
    }else{
      const el=document.documentElement;
      const req=el.requestFullscreen||el.webkitRequestFullscreen||el.webkitRequestFullScreen;
      if(req) return Promise.resolve(req.call(el)).catch(()=>{});
    }
  }catch(e){}
}
function syncFullButton(){
  const b=$("bFull"); if(b) b.classList.toggle("on", isFullscreen());
}
function bindFullscreen(){
  const b=$("bFull");
  if(b && !b._cfBound){
    b._cfBound=true;
    b.onclick=()=>{ toggleFullscreen(); };
  }
  document.addEventListener("fullscreenchange", syncFullButton);
  document.addEventListener("webkitfullscreenchange", syncFullButton);
}

/* FPS cap + lightweight mode (helps when Opera GX RAM/CPU limiters throttle the tab). */
let _perfLastDraw=0, _fpsEma=60, _fpsSamples=0, _perfHinted=false;
const _frame0=frame;
frame=function(now){
  const cap=perfCapFps();
  if(cap>0 && _perfLastDraw && (now-_perfLastDraw)<(1000/cap-0.5)){
    requestAnimationFrame(frame);
    return;
  }
  if(_perfLastDraw){
    const inst=1000/Math.max(8, now-_perfLastDraw);
    _fpsEma=_fpsEma*0.9+inst*0.1;
    _fpsSamples++;
    if(!_perfHinted && _fpsSamples>90 && _fpsEma<24 && getPerf()==="high"){
      _perfHinted=true;
      const why=isOperaGX()||isOperaFamily()
        ? "This browser is running the game slowly (Opera GX RAM or CPU limiters can do that). Set Performance to Low in Help (?) for a smoother map."
        : "This computer is running the game slowly. Set Performance to Low in Help (?) for a smoother map.";
      if(typeof toast==="function") toast(why, 8000);
      else if(typeof feedback==="function") feedback(why, "ev", false);
    }
  }
  _perfLastDraw=now;
  if(perfIsLite() && state.particles && state.particles.length>24) state.particles.length=24;
  _frame0(now);
};

if(typeof tickParticles==="function"){
  const _tp=tickParticles;
  tickParticles=function(dt){
    if(perfIsLite() && state.particles && state.particles.length>24) state.particles.length=24;
    _tp(dt);
  };
}

/* Friendlier PeerJS errors when Opera's ad/tracker blocker or VPN blocks the broker. */
if(typeof mpFriendlyError==="function"){
  const _fe=mpFriendlyError;
  mpFriendlyError=function(err){
    const t=String((err&&err.type)||err||"");
    if(/webrtc|browser-incompatible|browser/i.test(t))
      return "This browser couldn't start a live game."+mpBlockerHint();
    if(/network|socket|server-error|disconnected|ssl|websocket/i.test(t))
      return "Couldn't reach the game service. Trying again…";
    return _fe(err);
  };
}
if(typeof mpStatus==="function"){
  const _ms=mpStatus;
  mpStatus=function(s, kind){
    if(kind==="error" && s && /Couldn't reach the game service|missing the live-play helper|couldn't start a live game|Couldn't make an invite/i.test(s) && !/Ad blocker|Tracker blocker|Opera VPN/i.test(s)){
      s=String(s).replace(/\.?\s*$/, ".")+mpBlockerHint();
    }
    return _ms(s, kind);
  };
}

function browserInfo(){
  const ua=navigator.userAgent||"";
  let ls=false;
  try{ const k="__cf_ls_probe"; localStorage.setItem(k,"1"); ls=localStorage.getItem(k)==="1"; localStorage.removeItem(k); }catch(e){ ls=false; }
  return {
    ua,
    opera:isOperaFamily(),
    operaGX:isOperaGX(),
    webgl:!!(typeof UnitGL!=="undefined" && UnitGL.ok),
    webglInfo:typeof UnitGL!=="undefined"?(UnitGL.info||UnitGL.fail||""):"",
    unitStyle:typeof unitStyle==="function"?unitStyle():(state.unitStyle||"real"),
    audioState:actx?actx.state:"none",
    audioUnlocked:!!window.__CF_AUDIO_UNLOCKED,
    fullscreenEnabled:!!(document.fullscreenEnabled||document.webkitFullscreenEnabled),
    fullscreen:isFullscreen(),
    localStorage:ls,
    peerjs:typeof Peer==="function",
    perf:getPerf(),
    fpsCap:perfCapFps(),
    fps:Math.round(_fpsEma)
  };
}

function installCompat(){
  loadPerf();
  fillPerfButtons(document.getElementById("tPerf"));
  fillPerfButtons(document.getElementById("helpPerf"));
  fillCompatNotes();
  bindFullscreen();
  const _th=toggleHelp;
  toggleHelp=function(force){
    _th(force);
    const el=$("help");
    const on=el && el.style.display!=="none" && el.style.display!=="";
    if(on){
      fillPerfButtons(document.getElementById("helpPerf"));
      fillCompatNotes();
    }
  };
  if(window.CROWNFALL){
    window.CROWNFALL.ensureAudio=ensureAudio;
    window.CROWNFALL.unlockAudio=unlockAudioFromGesture;
    window.CROWNFALL.audioState=()=>actx?actx.state:"none";
    window.CROWNFALL.toggleFullscreen=toggleFullscreen;
    window.CROWNFALL.isFullscreen=isFullscreen;
    window.CROWNFALL.getPerf=getPerf;
    window.CROWNFALL.setPerf=setPerf;
    window.CROWNFALL.perfCapFps=perfCapFps;
    window.CROWNFALL.browserInfo=browserInfo;
    window.CROWNFALL.isOperaFamily=isOperaFamily;
    window.CROWNFALL.keysDown=()=>Object.assign({}, state.keysDown||{});
  }
}
installCompat();

/* ===== v1.6 UI: top bar layout, hint placement, war/loss alerts ===== */
(function installV16UI(){
  const st=document.createElement("style");
  st.textContent=`
#tr{max-width:calc(50% - 170px);flex-wrap:wrap;justify-content:flex-end}
#tr .seg{flex-wrap:wrap;justify-content:flex-end}
.camHint{top:auto !important;bottom:150px !important}
@media (max-width:1180px){#tr .seg button{padding:4px 6px;font-size:11px}#tr{max-width:calc(50% - 150px)}}
#warAlert{position:absolute;left:50%;top:38%;transform:translate(-50%,-50%);z-index:30;display:none;min-width:320px;max-width:min(480px,90vw);
 background:rgba(30,8,10,.97);border:2px solid #e2504a;border-radius:12px;padding:18px 20px;text-align:center;color:#fbe9e7;
 box-shadow:0 0 0 9999px rgba(0,0,0,.35),0 12px 40px rgba(0,0,0,.6);font:14px/1.45 system-ui;animation:waPulse 1s ease-in-out 3}
#warAlert h3{margin:0 0 6px;font-size:20px;color:#ff7a70;letter-spacing:.5px}
#warAlert .wa-list{margin:8px 0 12px;text-align:left;max-height:160px;overflow:auto}
#warAlert button{background:#e2504a;color:#fff;border:0;border-radius:8px;padding:8px 18px;font-weight:700;cursor:pointer}
@keyframes waPulse{50%{border-color:#ffd0c8}}`;
  document.head.appendChild(st);

  const el=document.createElement("div"); el.id="warAlert";
  (document.getElementById("mapwrap")||document.body).appendChild(el);

  let prevWars=null, prevProvs=null, prevPlayer=-1, queue=[], selfDeclared=new Set();
  if(typeof declareWar==="function"){
    const _dw=declareWar;
    declareWar=function(a,b,silent){ if(a===state.player) selfDeclared.add(b); return _dw(a,b,silent); };
  }
  const online=()=>typeof MP!=="undefined" && MP.mode && MP.mode!=="hotseat";
  function show(){
    if(!queue.length) return;
    const title=queue.some(q=>q.w)?"WAR!":"PROVINCE LOST";
    el.innerHTML=`<h3>⚠ ${title}</h3><div class="wa-list">${queue.map(q=>"• "+q.t).join("<br>")}</div>`+
      `<div class="small" style="opacity:.8;margin-bottom:10px">${online()?"":"Game paused. "}Build a military base and recruit troops to defend.</div><button id="waOk">Got it</button>`;
    el.style.display="block";
    document.getElementById("waOk").onclick=()=>{ el.style.display="none"; queue=[]; };
    if(!online() && state.phase==="play"){ state.paused=true; if(typeof updateSpeed==="function") updateSpeed(); }
    try{ tone(440,.25,"square",.06); setTimeout(()=>tone(330,.35,"square",.06),260); }catch(e){}
  }
  setInterval(()=>{
    if(state.phase!=="play" || state.player<0 || !nations[state.player]){ prevWars=null; return; }
    const me=nations[state.player];
    const wars=new Set(me.wars||[]);
    const provs=new Set(); for(const p of provinces) if(p.owner===state.player) provs.add(p.id);
    if(prevWars && prevPlayer===state.player){
      let added=false;
      for(const w of wars) if(!prevWars.has(w)){
        if(selfDeclared.has(w)){ selfDeclared.delete(w); continue; }
        queue.push({w:1,t:`<b>${nations[w].name}</b> declared war on you.`}); added=true;
      }
      for(const id of prevProvs) if(!provs.has(id)){
        const p=provinces[id], o=nations[p.owner];
        queue.push({t:`<b>${p.name}</b> was taken${o?" by "+o.name:""}.`}); added=true;
      }
      if(added) show();
    }
    prevWars=wars; prevProvs=provs; prevPlayer=state.player;
  },250);
})();

/* ===== v1.6: training queue when every base slot is busy ===== */
(function installTrainQueue(){
  if(typeof buyUnit!=="function"||typeof pickBaseFor!=="function") return;
  const Q=[];
  const _buy=buyUnit;
  let draining=false;
  buyUnit=function(n,type,pid,silent){
    const t=typeof normType==="function"?normType(type):type;
    const isShip=typeof SHIP_TYPES!=="undefined"&&SHIP_TYPES[t];
    const techOk=!isShip||typeof canBuildTypeNew!=="function"||canBuildTypeNew(n,t);
    if(!draining && n && n.id===state.player && techOk && !pickBaseFor(n,t,pid)){
      const kind=(typeof isNavalRecruit==="function"&&isNavalRecruit(t))?"nav":"mil";
      const capable=basesOf(n.id,kind,true).some(b=>baseCanTrain(b,t));
      if(capable){
        if(Q.length>=10){ feedback("Training queue is full (10). Upgrade a base for more slots.","war",true); return false; }
        Q.push({type:t,pid});
        feedback(`Base full, so this unit is queued (${Q.length} waiting). It starts when a slot frees up.`,"good",false);
        return true;
      }
    }
    return _buy(n,type,pid,silent);
  };
  setInterval(()=>{
    if(state.phase!=="play"||state.paused||!Q.length) return;
    const n=nations[state.player]; if(!n){Q.length=0;return;}
    const job=Q[0];
    if(!pickBaseFor(n,job.type,job.pid)) return;
    draining=true;
    let ok=false; try{ ok=buyUnit(n,job.type,job.pid,true); }finally{ draining=false; }
    Q.shift();
    if(!ok) feedback("A queued unit couldn't start (not enough money, steel or oil) and was dropped.","war",false);
  },600);
  window.__cfTrainQueue=Q;
})();
try{ if(window.CROWNFALL){ window.CROWNFALL.getPlaced=()=>({bases:(state.bases||[]).map(b=>({kind:b.kind,owner:b.owner,wx:b.wx,wy:b.wy})),buildings:(state.buildings||[]).map(b=>({kind:b.kind,owner:b.owner,wx:b.wx,wy:b.wy}))}); } }catch(e){}

// v1.6.4 perf: cache coastal-port lookups (was a full province scan per call, many calls per frame)
(function(){
  if(typeof hasPort!=="function")return;
  let _pc=new Map(), _pt=0;
  function refresh(){ const t=performance.now(); if(t-_pt>400){ _pc=new Map(); _pt=t; } }
  hasPort=function(n){
    if(!n||!n.alive)return false; refresh();
    let v=_pc.get(n.id); if(v!==undefined)return v;
    v=false; for(const p of provinces){ if(p.owner===n.id&&p.coastal){v=true;break;} }
    _pc.set(n.id,v); return v;
  };
  // cache default building positions (placed ones use wx/wy directly)
  if(typeof bldgWorldPos==="function"){
    const _bw=bldgWorldPos;
    bldgWorldPos=function(b){
      if(b&&b.wx!=null&&b.wy!=null) return {x:b.wx,y:b.wy};
      if(b&&b._wp&&b._wpPid===b.pid) return b._wp;
      const w=_bw(b); if(b){ b._wp=w; b._wpPid=b.pid; } return w;
    };
  }
})();

// v1.6.4: leaving the globe returns to the flat camera you had (it used to zoom out to the whole world, drawing every unit and label)
(function(){
  if(typeof toggleGlobe!=="function")return;
  const _tg=toggleGlobe; let saved=null;
  toggleGlobe=function(force){
    const was=!!state.globeOn, on=force==null?!was:!!force;
    if(on&&!was) saved={s:view.scale,x:view.ox,y:view.oy};
    const r=_tg.apply(this,arguments);
    if(!on&&was&&saved){ view.ts=view.scale=saved.s; view.tox=view.ox=saved.x; view.toy=view.oy=saved.y; applyTx(); if(typeof bumpMap==="function")bumpMap(); }
    return r;
  };
})();

// v1.8.1: battles freeze while paused (guns kept firing between turns)
(function(){
  if(typeof tickBattleFX!=="function")return;
  const _tb=tickBattleFX;
  tickBattleFX=function(dt){ if(state.phase==="play"&&state.paused) return; return _tb.apply(this,arguments); };
})();
// v1.8.1: unit firefights (muzzle flashes, tracers, sounds) also freeze while paused
(function(){
  if(typeof tickFirefight!=="function")return;
  const _tf=tickFirefight;
  tickFirefight=function(dt){ if(state.phase==="play"&&state.paused) return; return _tf.apply(this,arguments); };
  if(window.CROWNFALL)window.CROWNFALL.tickFirefight=tickFirefight;
})();

/* ===== v1.6 graphics: title fit, distinct neighbor colors, live hover card ===== */
(function installV16Graphics(){
  // 1) Title and other overlays: never clip the top. Cards scroll on short screens and stay centered when they fit.
  const st=document.createElement("style");
  st.textContent=`
.overlay{overflow-y:auto;align-items:flex-start;padding:14px 0}
.overlay>.card{margin:auto}
@media (max-height:760px){#title .card{padding:18px 26px}#title .card h1{font-size:36px}#title .card p{margin:6px 0}}
@media (max-height:620px){#title .card h1{font-size:30px;letter-spacing:.16em}}`;
  document.head.appendChild(st);

  // 2) Recolor nations so countries that touch never share the same or a near-identical color.
  const PALETTE=["#c9a227","#d97706","#c44536","#4d7c0f","#0f766e","#3b5ba5","#6b4fa3","#94408f",
    "#be185d","#2f6f99","#15803d","#92400e","#64748b","#0e7490","#9f1239","#65a30d","#7a5cb8","#b45309"];
  const rgb=h=>{h=h.replace("#","");return [parseInt(h.slice(0,2),16),parseInt(h.slice(2,4),16),parseInt(h.slice(4,6),16)];};
  const dist=(a,b)=>{const x=rgb(a),y=rgb(b);const rm=(x[0]+y[0])/2;const dr=x[0]-y[0],dg=x[1]-y[1],db=x[2]-y[2];
    return Math.sqrt((2+rm/256)*dr*dr+4*dg*dg+(2+(255-rm)/256)*db*db);};
  const NEAR=150;
  try{
    const adj=nations.map(()=>new Set());
    for(const p of provinces){
      const a=p.owner; if(a==null||!adj[a]) continue;
      for(const j of (p.neighbors||[]).concat(p.sea||[])){
        const b=provinces[j]&&provinces[j].owner;
        if(b!=null&&b!==a&&adj[b]){adj[a].add(b);adj[b].add(a);}
      }
    }
    const order=nations.map(n=>n.id).sort((a,b)=>adj[b].size-adj[a].size||a-b);
    const done=new Set();
    for(const id of order){
      const n=nations[id]; const orig=n.color;
      const nb=[...adj[id]].filter(j=>done.has(j)).map(j=>nations[j].color);
      const minTo=c=>nb.length?Math.min(...nb.map(x=>dist(c,x))):1e9;
      if(minTo(orig)<NEAR){
        let best=orig,score=-1;
        for(const c of PALETTE){const m=Math.min(minTo(c),400)*1000-dist(c,orig); if(m>score){score=m;best=c;}}
        n.color=best;
      }
      done.add(id);
    }
    if(typeof bumpMap==="function") bumpMap();
  }catch(e){ console.warn("recolor failed",e); }

  // 3) Hover card: refresh while it is showing, so it follows conquests without the mouse moving.
  if(typeof showTooltip==="function"){
    const _show=showTooltip; let last=null;
    // v2.6: no hover card while you drag the map or turn the globe (it used to sit on top, or pop up mid-drag)
    let down=null, drag=false;
    const hideTip=()=>{ try{ if(tipEl) tipEl.style.display="none"; state.hover=-1; }catch(e){} };
    window.addEventListener("pointerdown",e=>{ if(e.target===canvas){ down=[e.clientX,e.clientY]; drag=false; } },true);
    window.addEventListener("pointermove",e=>{ if(!down||!e.buttons) return;
      if(!drag&&Math.abs(e.clientX-down[0])+Math.abs(e.clientY-down[1])>5){ drag=true; hideTip(); } else if(drag&&tipEl&&tipEl.style.display!=="none") hideTip(); },true);
    const up=()=>{ down=null; if(drag) setTimeout(()=>{ drag=false; },0); };
    window.addEventListener("pointerup",up,true); window.addEventListener("pointercancel",up,true); window.addEventListener("blur",up);
    try{ (window.CROWNFALL||(window.CROWNFALL={})).mapDragging=()=>drag; }catch(e){}
    showTooltip=function(sx,sy,pid){ last=[sx,sy,pid]; if(drag){ hideTip(); return; } return _show(sx,sy,pid); };
    setInterval(()=>{
      try{
        if(drag||!last||!tipEl||tipEl.style.display==="none"||state.hover!==last[2]) return;
        _show(last[0],last[1],last[2]);
      }catch(e){}
    },400);
  }
  // 4) Fleets: ships are stored as counts per nation, so draw them moored offshore of that nation's naval bases.
  if(typeof collectBaseFigures==="function"){
    const _cbf=collectBaseFigures;
    const ORDER=["bb","cv","cl","dd","ss"];
    collectBaseFigures=function(now){
      const out=_cbf(now);
      try{
        if(!state.bases||!state.bases.length) return out;
        const showAll=typeof combatShowUnits==="function"?combatShowUnits():true;
        const figS=(typeof figureScale==="function"?figureScale():1);
        const t=(now||performance.now())/1000;
        const byOwner={};
        for(const b of state.bases){ if(b.kind==="nav"&&!(b.buildLeft>0)) (byOwner[b.owner]=byOwner[b.owner]||[]).push(b); }
        for(const oid in byOwner){
          const nat=nations[oid]; if(!nat||!nat.ships) continue;
          if(!showAll && +oid!==state.player) continue;
          const list=[]; for(const k of ORDER){ const c=Math.min(nat.ships[k]||0,6); for(let i=0;i<c;i++) list.push(k); }
          if(!list.length) continue;
          const bases=byOwner[oid]; const slots=bases.map(()=>[]);
          list.forEach((k,i)=>{ const s=slots[i%bases.length]; if(s.length<5) s.push(k); });
          const col=(typeof displayColor==="function"?displayColor(nat):nat.color)||"#888";
          bases.forEach((b,bi)=>{
            const p=provinces[b.pid]; if(!p||!slots[bi].length) return;
            // offshore direction: toward the sea-linked provinces, else south-east
            let dx=0,dy=0; for(const j of (p.sea||[])){ const q=provinces[j]; if(q){dx+=q.cx-p.cx;dy+=q.cy-p.cy;} }
            let L=Math.hypot(dx,dy); if(L<1){dx=1;dy=0.6;L=Math.hypot(dx,dy);} dx/=L; dy/=L;
            const px=-dy, py=dx; const rot=Math.atan2(dx,dy);
            const _sh=baseShift(b); const c0=typeof scrOf==="function"?scrOf(p.cx+14+_sh.dx,p.cy+10+_sh.dy):{x:p.cx,y:p.cy,vis:true};
            if(!c0||!c0.vis) return;
            const c1=typeof scrOf==="function"?scrOf(p.cx+14+_sh.dx+dx*20,p.cy+10+_sh.dy+dy*20):{x:c0.x+dx,y:c0.y+dy};
            let sx=(c1.x-c0.x), sy=(c1.y-c0.y); const sl=Math.hypot(sx,sy)||1; sx/=sl; sy/=sl;
            const u=12*figS;                       // matches the smaller v1.7 naval base
            slots[bi].forEach((k,i)=>{
              const row=i>>1, side=(i===0?0:(i%2?1:-1))*1.0;
              const along=u*(1.6+row*1.1);
              const x=c0.x+sx*along-sy*side*u, y=c0.y+sy*along+sx*side*u;
              if(x<-40||y<-40||x>view.cssW+40||y>view.cssH+40) return;
              out.push({typ:k,x,y,scl:u*0.8,rot:Math.atan2(sx,sy)+Math.PI/2,bob:0.6,col,base:false,phase:t+i,anim:0});
            });
          });
        }
      }catch(e){}
      return out;
    };
  }
})();

/* ===== v1.7: drag your own buildings and bases to a new spot inside their province ===== */
(function(){
  let cand=null, drag=false;
  function findOwn(sx,sy){
    const inH=h=>h&&sx>=h.x&&sx<=h.x+h.w&&sy>=h.y&&sy<=h.y+h.h;
    for(const h of (state._bldHits||[]).slice().reverse()){ if(!inH(h)) continue;
      const b=(state.buildings||[]).find(x=>x.id===h.bid); if(b&&b.owner===state.player) return b; }
    for(const h of (state._baseHits||[]).slice().reverse()){ if(!inH(h)) continue;
      const b=(state.bases||[]).find(x=>x.id===h.bid); if(b&&b.owner===state.player) return b; }
    return null;
  }
  const local=e=>{ const r=canvas.getBoundingClientRect(); return {sx:e.clientX-r.left, sy:e.clientY-r.top}; };
  window.addEventListener("mousedown",e=>{
    if(e.target!==canvas||e.button!==0||e.altKey||e.shiftKey||state.phase!=="play"||state.globeOn||state.buildDrag) return;
    if(typeof toWorld!=="function") return;
    const {sx,sy}=local(e);
    const onUnit=(state._unitHits||[]).some(h=>h&&sx>=h.x&&sx<=h.x+h.w&&sy>=h.y&&sy<=h.y+h.h);
    if(onUnit) return;                // units on top win: let the normal click select them
    const b=findOwn(sx,sy); if(!b) return;
    cand={b,sx,sy}; drag=false;
    e.stopPropagation();           // keep the map from panning or box-selecting while you grab a building
  },true);
  window.addEventListener("mousemove",e=>{
    if(!cand) return;
    const {sx,sy}=local(e);
    if(!drag && Math.hypot(sx-cand.sx,sy-cand.sy)<6) return;
    drag=true; canvas.style.cursor="grabbing";
    const pid=typeof hitProv==="function"?hitProv(sx,sy):-1;
    if(pid===cand.b.pid){ const w=toWorld(sx,sy); cand.b.wx=w.x; cand.b.wy=w.y; if(typeof bumpMap==="function") bumpMap(); }
    e.stopPropagation();
  },true);
  window.addEventListener("mouseup",e=>{
    if(!cand) return;
    const was=drag; cand=null; drag=false; canvas.style.cursor="";
    if(was){ state._handledClick=true; e.stopPropagation(); }
  },true);
})();

/* v2.5: the infinite box-shadow glow animation repainted the button every frame; the glow is static now. */
/* ===== v1.8: polished End Turn button (logic's turn_ops controls; position and green kept) ===== */
(function(){
  const st=document.createElement("style");
  st.textContent=`
#tc .seg button#bTurn{background:linear-gradient(180deg,#46a85c,#2c7140)!important;color:#fff!important;font:800 14px "Segoe UI",sans-serif;
  padding:7px 20px;letter-spacing:.02em;text-shadow:0 1px 1px rgba(0,0,0,.45);
  box-shadow:inset 0 0 0 1px rgba(170,245,180,.55),inset 0 1px 0 rgba(255,255,255,.25),0 2px 12px rgba(60,200,100,.35);
  transition:transform .08s,box-shadow .15s,filter .15s}
#tc .seg button#bTurn:hover:not(:disabled){filter:brightness(1.15);box-shadow:inset 0 0 0 1px rgba(200,255,205,.8),0 0 18px rgba(90,230,130,.6)}
#tc .seg button#bTurn:active:not(:disabled){transform:translateY(1px) scale(.98)}
#tc .seg button#bTurn:disabled{animation:none;filter:saturate(.5)}
@keyframes cfTurnGlow{0%,100%{box-shadow:inset 0 0 0 1px rgba(170,245,180,.55),0 2px 10px rgba(60,200,100,.25)}50%{box-shadow:inset 0 0 0 1px rgba(190,255,200,.8),0 2px 18px rgba(80,225,120,.55)}}
#tc .seg button#bTurnMode,#tc .seg button#bTurnLen{font-size:11.5px;padding:5px 10px;border:1px solid rgba(255,255,255,.14)}
#tc .seg button#bTurnLen{color:#cfd6e2;background:rgba(255,255,255,.04)}
#tc .seg button#bTurnLen:hover{background:rgba(255,255,255,.1)}`;
  document.head.appendChild(st);
})();


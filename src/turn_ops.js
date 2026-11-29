/* ===== turn_ops (logic): turn-based mode (default). End Turn plays N months, then pauses ===== */
(function(){
  const TMKEY="crownfall-turnmode";
  const pref=()=>{ try{ return localStorage.getItem(TMKEY)!=="0"; }catch(e){ return true; } };
  const savePref=v=>{ try{ localStorage.setItem(TMKEY,v?"1":"0"); }catch(e){} };
  const isMP=()=>(typeof mpActive==="function"&&mpActive())||(typeof MP!=="undefined"&&MP&&MP.mode&&MP.mode!=="hotseat");
  const on=()=>state.turnMode!==false&&!isMP();
  function ensure(){ if(state.turnMode==null)state.turnMode=pref(); if(!state.turnLen)state.turnLen=1; if(state.turnLeft==null)state.turnLeft=0; if(!state.turnNo)state.turnNo=1; }
  function endTurn(){
    if(state.phase!=="play")return; ensure();
    if(!on()){ state.paused=!state.paused; updateSpeed(); return; }
    if(window.__cfActPass&&window.__cfActPass())return; // action turns
    if(!state.paused&&state.turnLeft>0)return; // already playing
    const wa=document.getElementById("warAlert"); if(wa&&wa.style.display==="block")return; // read the alert first
    state.turnLeft=state.turnLen; state.paused=false; updateSpeed();
  }
  const _tick=gameTick;
  gameTick=function(){
    const before=state.tick;
    const r=_tick.apply(this,arguments);
    if(state.tick!==before&&on()&&state.phase==="play"){
      ensure();
      state.turnLeft=Math.max(0,(state.turnLeft||0)-1);
      if(state.turnLeft<=0){ state.paused=true; state.accum=0; state.turnNo++; if(typeof updateSpeed==="function")updateSpeed(); }
    }
    return r;
  };
  const _ss=startAs;
  startAs=function(){ const r=_ss.apply(this,arguments); ensure(); if(on()&&state.phase==="play"){ state.paused=true; state.turnLeft=0; state.turnNo=1; updateSpeed();
      if(typeof notify==="function")notify("Turn-based: plan your moves, then press End Turn (Enter or Space) to play "+(state.turnLen>1?state.turnLen+" months":"one month")+".","info","important"); }
    return r; };
  // top-bar UI
  function mk(){
    const seg=document.querySelector("#tc .seg"); if(!seg||document.getElementById("bTurn"))return;
    const b=document.createElement("button"); b.id="bTurn"; b.className="pause"; b.title="Play the next turn (Enter / Space)"; b.textContent="End Turn ▶";
    b.style.cssText="font-weight:700;background:#2f6f3e;color:#fff";
    b.onclick=e=>{e.stopPropagation();endTurn();}; seg.insertBefore(b,seg.firstChild);
    const m=document.createElement("button"); m.id="bTurnMode"; m.title="Switch between turn-based and real-time";
    m.onclick=e=>{ e.stopPropagation(); ensure(); if(isMP())return; state.turnMode=!state.turnMode; savePref(state.turnMode); if(window.__cfModeSync)window.__cfModeSync(); state.turnLeft=0; if(state.phase==="play")state.paused=true; updateSpeed(); };
    seg.appendChild(m);
    const l=document.createElement("button"); l.id="bTurnLen"; l.title="Months per turn";
    l.onclick=e=>{ e.stopPropagation(); ensure(); const o=[1,3,6]; state.turnLen=o[(o.indexOf(state.turnLen)+1)%o.length]; updateSpeed(); };
    seg.appendChild(l);
  }
  const _us=updateSpeed;
  updateSpeed=function(){
    const r=_us.apply(this,arguments); mk(); ensure();
    if(state.paused&&state.turnLeft>0)state.turnLeft=0; // paused by an alert etc: the turn ends early
    const t=on(), b=$("bTurn"), m=$("bTurnMode"), l=$("bTurnLen");
    if(b){ b.style.display=t?"":"none"; const playing=!state.paused&&state.turnLeft>0; b.textContent=playing?"Playing…":"End Turn "+state.turnNo+" ▶"; b.disabled=playing; b.style.opacity=playing?0.6:1; }
    if(m){ m.textContent=isMP()?"Real-time":(state.turnMode?"Turns":"Real-time"); m.classList.toggle("on",t); m.disabled=isMP(); }
    if(l){ l.style.display=t?"":"none"; l.textContent=state.turnLen+" mo/turn"; }
    const p=$("bPause"); if(p) p.style.display=t?"none":"";
    return r;
  };
  // title screen: game mode choice
  (function titleRow(){
    const after=document.getElementById("tNotify"); if(!after||document.getElementById("tMode"))return;
    const row=document.createElement("div"); row.className="notifyrow"; row.id="tMode";
    row.innerHTML='<div class="lab">Game mode</div><button class="btn" data-m="1">Turn-based</button><button class="btn" data-m="0">Real-time</button>';
    after.parentNode.insertBefore(row,after.nextSibling);
    const sync=window.__cfModeSync=()=>row.querySelectorAll("button").forEach(x=>x.classList.toggle("on",(x.dataset.m==="1")===pref()));
    row.querySelectorAll("button").forEach(x=>x.onclick=()=>{ savePref(x.dataset.m==="1"); state.turnMode=pref(); sync(); });
    sync();
  })();
  const editing=()=>{ const a=document.activeElement; return a&&(a.tagName==="INPUT"||a.tagName==="TEXTAREA"||a.tagName==="SELECT"||a.isContentEditable); };
  document.addEventListener("keydown",e=>{
    if(e.code!=="Enter"&&e.code!=="NumpadEnter"&&e.code!=="Space")return;
    if(state.phase!=="play"||!on()||editing())return;
    e.preventDefault(); e.stopImmediatePropagation(); endTurn();
  },true);
  const _snap=snapshot; snapshot=function(){ const s=_snap.apply(this,arguments); if(s){ s.turnMode=state.turnMode; s.turnLen=state.turnLen; s.turnNo=state.turnNo; } return s; };
  const _ap=applySnap; applySnap=function(s){ const r=_ap.apply(this,arguments); if(s){ state.turnMode=s.turnMode!=null?s.turnMode:pref(); state.turnLen=s.turnLen||1; state.turnNo=s.turnNo||1; state.turnLeft=0; if(on()&&state.phase==="play")state.paused=true; } try{updateSpeed();}catch(e){} return r; };
  const _nc=newCampaign; newCampaign=function(){ const len=state&&state.turnLen; const r=_nc.apply(this,arguments); state.turnMode=pref(); state.turnLen=len||1; state.turnLeft=0; state.turnNo=1; return r; };
  if(window.CROWNFALL){ window.CROWNFALL.endTurn=endTurn; window.CROWNFALL.setTurnMode=v=>{state.turnMode=!!v;savePref(!!v);updateSpeed();}; window.CROWNFALL.turnState=()=>({mode:on(),len:state.turnLen,no:state.turnNo,left:state.turnLeft}); }
  try{ ensure(); updateSpeed(); }catch(e){}
})();

// ---- logic: no new gunfire while the game is paused (between turns, alerts, menus) ----
(function(){
  function quiet(fn){
    return function(dt){
      if(!state || !state.paused) return fn.apply(this, arguments);
      // let shots already in the air finish and fade, but spawn nothing new
      const U=state.units, B=state.battles;
      state.units=[]; state.battles=[];
      try{ return fn.apply(this, arguments); }
      finally{ state.units=U; state.battles=B; }
    };
  }
  if(typeof tickFirefight==="function") tickFirefight=quiet(tickFirefight);
  if(typeof tickBattleFX==="function") tickBattleFX=quiet(tickBattleFX);
})();



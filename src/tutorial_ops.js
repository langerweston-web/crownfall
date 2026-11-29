/* ===== v1.6.4: goal-based tutorial (game) ===== */
(function(){
  const _st=document.createElement("style"); _st.textContent=".tutGoal{margin-top:6px;padding:5px 8px;border-radius:8px;background:rgba(231,197,106,.12);border:1px dashed var(--gold2)}"; document.head.appendChild(_st);
  const _gt=gameTick; gameTick=function(){ const r=_gt.apply(this,arguments); if(state.phase==="play")state._tutEnded=true; return r; };
  /* ---- goal-based tutorial ---- */
  const me=()=>nations[state.player];
  const _bu=buyUnit; buyUnit=function(n){ const r=_bu.apply(this,arguments); if(r&&n&&n.id===state.player)state._tutBought=true; return r; };
  const _pb=placeBuilding; placeBuilding=function(nid){ const r=_pb.apply(this,arguments); if(r&&nid===state.player)state._tutBuilt=true; return r; };
  const _pbs=placeBase; placeBase=function(nid){ const r=_pbs.apply(this,arguments); if(r&&nid===state.player)state._tutBase=true; return r; };
  const hasBase=()=>state._tutBase||(state.bases||[]).some(b=>b.owner===state.player&&b.kind==="mil");
  const STEPS=[
    {t:"Pick your country", d:"Click a country, then press <b>Play as</b>.", goal:"Choose a country", ok:()=>state.phase==="play"},
    {t:"It's turn-based", d:"You get <b>one action</b> per turn: build, recruit, attack or move. After it, the other countries move and your next turn starts by itself.", next:true},
    {t:"Build a military base", d:"Open the <b>Shop</b> tab on the right and drag a <b>Military Base</b> card onto your land.", goal:"Place a Military Base", ok:hasBase},
    {t:"Train troops", d:"Click your base and buy <b>Riflemen</b>.", goal:"Buy any unit", ok:()=>!!state._tutBought},
    {t:"Grow your economy", d:"In the <b>Shop</b> tab, drag a <b>Factory</b> onto your land for more money.", goal:"Place a building", ok:()=>!!state._tutBuilt},
    {t:"Trade", d:"Open the <b>Trade</b> tab on the right.", goal:"Open the Trade tab", ok:()=>state.tab==="trade"},
    {t:"Skip a turn", d:"Nothing to do? Press the green <b>End Turn</b> to pass and let the others move.", goal:"End a turn", ok:()=>!!state._tutEnded},
    {t:"Armies and war", d:"Click troops, then <b>right-click</b> to move or attack. The box at the top left always tells you what to do next.", next:true, last:true}
  ];
  TUT_STEPS.length=0; STEPS.forEach(s=>TUT_STEPS.push(s));
  renderTutorial=function(){
    const box=$("tutor"); if(!box)return;
    if(tutorialSeen()||!state.tipsOn||state.tutStep==null||state.tutStep>=TUT_STEPS.length){box.style.display="none";return;}
    const i=state.tutStep, s=TUT_STEPS[i];
    box.style.display="block"; box.style.pointerEvents="auto";
    const goal=s.goal?`<div class="tutGoal">🎯 ${s.goal}${s.ok&&s.ok()?" ✅":""}</div>`:"";
    box.innerHTML=`<b>${s.t} · ${i+1}/${TUT_STEPS.length}</b><div style="margin-top:6px">${s.d}</div>${goal}<div class="row">${s.next?`<button class="btn gold" id="tipN">${s.last?"Done":"Next"}</button>`:`<button class="btn" id="tipN">Skip step</button>`}<button class="btn" id="tipX">Close</button></div><button class="btn" id="tipNever" style="width:100%;margin-top:4px">Don't show again</button>`;
    state._tutShown=i;
    $("tipN").onclick=()=>advanceTutorial();
    $("tipX").onclick=()=>endTutorial(false);
    $("tipNever").onclick=()=>endTutorial(true);
  };
  function tutCheck(){
    if(!state.tipsOn||state.tutStep==null||state.tutStep>=TUT_STEPS.length)return;
    const s=TUT_STEPS[state.tutStep];
    if(s&&s.ok&&s.ok()){ advanceTutorial(); return; }
    const box=$("tutor"); if(box&&box.style.display==="none"&&state._tutShown!==state.tutStep) renderTutorial();
  }
  function restartTutorial(){
    try{localStorage.removeItem(TIPKEY);}catch(e){}
    state.tipsOn=true; state._tutBought=state._tutBuilt=state._tutEnded=false;
    let i=state.phase==="play"?1:0;
    state.tutStep=i; renderTutorial();
  }
  setInterval(tutCheck,250);
  function addBtn(){ const end=document.getElementById("bTurn")||document.getElementById("bPause"); if(!end||document.getElementById("bTutor"))return;
    const b=document.createElement("button"); b.id="bTutor"; b.textContent="?"; b.title="Restart the tutorial"; b.onclick=e=>{e.stopPropagation();restartTutorial();}; end.parentNode.appendChild(b); }
  addBtn(); setTimeout(addBtn,500);
  try{ if(window.CROWNFALL){ CROWNFALL.restartTutorial=restartTutorial; } }catch(e){}
})();

/* ===== v2.5: Tutorial map (game) — small guided practice war: Belgium vs Luxembourg ===== */
(function(){
  const NORMAL=TUT_STEPS.slice();
  { const st=document.createElement("style"); st.textContent="body.tmapOn #camHint,body.tmapOn #moveHint,body.tmapOn #actBar{display:none!important}"; document.head.appendChild(st); }
  const byName=nm=>{const n=nations.find(x=>x.name===nm);return n?n.id:-1;};
  const ownedBy=(nid)=>provinces.filter(p=>p&&(p.owner===nid||p.nid===nid));
  let ME=-1, FOE=-1, FOEP=-1, STAGE=-1, doneShown=false;
  const on=()=>!!state._tmap&&state.phase==="play";
  const hasBase=()=>(state.bases||[]).some(b=>b.owner===state.player&&b.kind==="mil")||!!state._tutBase;
  const stageName=()=>(STAGE>=0&&provinces[STAGE]&&provinces[STAGE].name)||"East Belgium";
  const hasUnitsInStage=()=>STAGE>=0&&(typeof unitsOf==="function"?unitsOf(state.player):[]).some(u=>u&&u.pid===STAGE&&u.str>0);
  function resolveIds(){
    ME=byName("Belgium"); FOE=byName("Luxembourg"); FOEP=-1; STAGE=-1;
    if(FOE>=0){
      const owned=ownedBy(FOE);
      const named=owned.find(p=>p.name==="Luxembourg")||owned.find(p=>p.capital)||owned[0];
      if(named) FOEP=named.id;
    }
    if(FOEP<0){ const p=provinces.find(x=>x.name==="Luxembourg"); if(p) FOEP=p.id; }
    if(FOEP>=0&&ME>=0){
      const foe=provinces[FOEP];
      const adj=((foe&&foe.neighbors)||[]).map(j=>provinces[j]).filter(p=>p&&(p.owner===ME||p.nid===ME));
      if(adj.length){
        const east=adj.find(p=>/east/i.test(p.name||""));
        STAGE=(east||adj[0]).id;
      } else {
        const p=ownedBy(ME).find(x=>x.name==="East Belgium"||x.name==="East Central Belgium"||/east.*belgium/i.test(x.name||""));
        if(p) STAGE=p.id;
      }
    }
  }
  function needsMoveStep(){
    if(ME<0||FOEP<0)return false;
    return ownedBy(ME).some(p=>!((p.neighbors||[]).includes(FOEP)));
  }
  function mapSteps(){
    const list=[
      {t:"Tutorial map", d:"You are <b>Belgium</b>. Your goal: take <b>Luxembourg</b>, your small neighbour to the south-east. No other country will bother you here.", next:true},
      {t:"Build a military base", d:"Open the <b>Shop</b> tab on the right and drag a <b>Military Base</b> card onto Belgium. That's your action for this turn.", goal:"Place a Military Base", ok:hasBase},
      {t:"Train troops", d:"Click your base and buy <b>Riflemen</b> to build up your army.", goal:"Buy a unit", ok:()=>!!state._tutBought},
      {t:"Declare war", d:"Click <b>Luxembourg</b> on the map, open the <b>Diplo</b> tab and press <b>Declare war</b>.", goal:"Be at war with Luxembourg", ok:()=>FOE>=0&&atWar(state.player,FOE)}
    ];
    if(needsMoveStep()){
      const nm=stageName();
      list.push({t:"Move your army", d:"Move your army to <b>"+nm+"</b>: select your troops and right-click <b>"+nm+"</b>.", goal:"Move troops to "+nm, ok:hasUnitsInStage});
    }
    list.push(
      {t:"Attack", d:"Click your troops, then <b>right-click Luxembourg</b>. Hovering over it shows your chance to win. One winning attack takes it.", goal:"Capture Luxembourg", ok:()=>FOEP>=0&&provinces[FOEP].owner===state.player},
      {t:"You did it!", d:"That's the whole game: build, recruit, declare war, attack. Press <b>Done</b>, then start a real game from the menu.", next:true, last:true}
    );
    return list;
  }
  function useSteps(list){ TUT_STEPS.length=0; list.forEach(s=>TUT_STEPS.push(s)); }
  /* only Luxembourg may fight, and it stays weak */
  const _dw=declareWar; declareWar=function(a,b){
    if(state._tmap&&!document.body.classList.contains("tmapOn")){ state._tmap=false; state.tutorial=false; }
    if(state._tmap){
      const P=state.player;
      if(a===P&&b!==FOE){ if(typeof feedback==="function")feedback("In the tutorial map, only Luxembourg is your target.","bad",false); return false; }
      if(a!==P&&!(a===FOE&&b===P)) return false;
    }
    return _dw.apply(this,arguments);
  };
  const _bu2=buyUnit; buyUnit=function(n){ if(state._tmap&&n&&n.id===FOE&&(state.units||[]).filter(u=>u.owner===FOE).length>=1) return false; return _bu2.apply(this,arguments); };
  if(typeof placeBase==="function"){ const _pb2=placeBase; placeBase=function(nid){ if(state._tmap&&nid===FOE) return false; return _pb2.apply(this,arguments); }; }
  function finish(){
    if(doneShown)return; doneShown=true;
    let m=document.getElementById("tmapDone");
    if(!m){ m=document.createElement("div"); m.id="tmapDone"; m.className="overlay"; document.body.appendChild(m); }
    m.style.display="flex"; m.style.zIndex=60;
    m.innerHTML=`<div class="card"><h1>Tutorial complete</h1><p style="text-align:center">You took Luxembourg. You're ready for the real world.</p><div class="row"><button class="btn gold" id="tmapReal">Start a real game</button><button class="btn" id="tmapStay">Keep playing</button></div></div>`;
    document.getElementById("tmapReal").onclick=()=>{ m.style.display="none"; exit(); $("title").style.display="flex"; if($("tCont"))$("tCont").disabled=!hasSave(); };
    document.getElementById("tmapStay").onclick=()=>{ m.style.display="none"; exit(); if(typeof feedback==="function")feedback("Tutorial over. You can now declare war on any country.","good",false); };
  }
  function exit(){ document.body.classList.remove("tmapOn"); state._tmap=false; state.tutorial=false; useSteps(NORMAL); }
  function startTutorialMap(){
    try{ensureAudio();SFX.click();}catch(e){}
    resolveIds();
    if(ME<0||FOE<0||FOEP<0){ if(typeof feedback==="function")feedback("Tutorial map couldn't load.","bad",false); return; }
    state.diff="easy"; state.scenario="modern";
    try{localStorage.setItem(TIPKEY,"done");}catch(e){} state.tipsOn=false;
    exit(); newCampaign();
    state._tmap=true; state.tutorial=true; doneShown=false;
    resolveIds();
    if(ME<0||FOE<0||FOEP<0){ if(typeof feedback==="function")feedback("Tutorial map couldn't load.","bad",false); return; }
    startAs(ME);
    resolveIds();
    const me=nations[ME], foe=nations[FOE];
    me.money=(me.money||0)+3000; foe.money=0;
    state.units=(state.units||[]).filter(u=>u.owner!==ME); me.army=0; state.selectedUnits=[];
    try{ if(typeof recountArmy==="function") recountArmy(me); }catch(e){}
    document.body.classList.add("tmapOn");
    [300,1200,2500].forEach(ms=>setTimeout(()=>{ if(state._tmap&&!state._tutBought){ state.selectedUnits=[]; try{renderSelPanel();}catch(e){} } },ms));
    try{localStorage.removeItem(TIPKEY);}catch(e){}
    state.tipsOn=true; state._tutBought=state._tutBuilt=state._tutEnded=state._tutBase=false;
    useSteps(mapSteps()); state.tutStep=0; renderTutorial();
    try{ zoomToNation(ME); }catch(e){}
    log("sys","Tutorial map: you are Belgium. Take Luxembourg to win.");
    refreshHUD(); renderPanel(true);
  }
  setInterval(()=>{ if(on()&&FOEP>=0&&provinces[FOEP].owner===state.player) finish(); },400);
  /* any normal new game leaves tutorial mode */
  const _nc=newCampaign; newCampaign=function(){ if(state._tmap) exit(); return _nc.apply(this,arguments); };
  function addTitleBtn(){
    const n=document.getElementById("tNew"); if(!n||document.getElementById("tTutMap"))return;
    const b=document.createElement("button"); b.className="btn"; b.id="tTutMap"; b.textContent="Tutorial Map"; b.title="A small practice war to learn the game";
    b.onclick=startTutorialMap; n.parentNode.insertBefore(b,n.nextSibling);
  }
  addTitleBtn(); setTimeout(addTitleBtn,600);
  try{ if(window.CROWNFALL){ CROWNFALL.startTutorialMap=startTutorialMap; CROWNFALL.tutOrder=(ids,pid)=>orderMove(ids,pid,true); CROWNFALL.tutorialMapInfo=()=>({on:!!state._tmap,me:ME,foe:FOE,foeProv:FOEP,stagePid:STAGE,stageName:STAGE>=0&&provinces[STAGE]?provinces[STAGE].name:null,needMove:needsMoveStep(),step:state.tutStep,steps:TUT_STEPS.length,done:doneShown,myUnits:unitsOf(state.player).map(u=>u.id),foeUnits:unitsOf(FOE).length}); } }catch(e){}
})();

/* ===== v2.6: refuse saves from a different map (game) ===== */
(function(){
  const MSG="This save is from the older 276-province map and can't be loaded in v2.6. Start a new campaign.";
  function incompat(s){
    if(!s) return false;
    if(s.mapProv==null) return true;
    const n=s.provinces?s.provinces.length:null;
    return s.mapProv!==provinces.length || (n!=null && n!==provinces.length);
  }
  function showMapNotice(){
    if(typeof feedback==="function") feedback(MSG,"war",true);
    let el=document.getElementById("tMapWarn");
    if(!el){
      el=document.createElement("p");
      el.id="tMapWarn";
      el.setAttribute("role","alert");
      el.style.cssText="margin-top:10px;padding:8px 10px;border-radius:8px;background:rgba(226,90,74,.15);border:1px solid var(--red);color:var(--text);font-size:13px;line-height:1.45;text-align:center";
      const btn=$("tCont"), row=btn&&btn.parentNode, card=row&&row.parentNode;
      if(row&&card) card.insertBefore(el, row.nextSibling);
      else if($("title")){ const c=$("title").querySelector(".card"); if(c)c.appendChild(el); else $("title").appendChild(el); }
    }
    el.textContent=MSG;
    el.style.display="block";
    try{ if($("title")) $("title").style.display="flex"; }catch(e){}
  }
  function hideMapNotice(){
    const el=document.getElementById("tMapWarn");
    if(el) el.style.display="none";
  }
  const _snap=snapshot;
  snapshot=function(){
    const s=_snap.apply(this,arguments);
    if(s) s.mapProv=provinces.length;
    return s;
  };
  try{ if(window.CROWNFALL) CROWNFALL.save=snapshot; }catch(e){}
  const _apply=applySnap;
  applySnap=function(s){
    if(incompat(s)){ const err=new Error("map mismatch"); err._mapMismatch=true; throw err; }
    hideMapNotice();
    return _apply.apply(this,arguments);
  };
  const _load=loadSave;
  loadSave=function(){
    let s=null;
    try{ s=JSON.parse(localStorage.getItem(SAVEKEY)); }catch(e){}
    if(s && incompat(s)){
      showMapNotice();
      return false;
    }
    return _load.apply(this,arguments);
  };
  const _nc=newCampaign;
  newCampaign=function(){
    hideMapNotice();
    return _nc.apply(this,arguments);
  };
})();

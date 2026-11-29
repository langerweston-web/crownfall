/* ===== war_ops (logic): faster, clearer battles + a battle report after each turn ===== */
(function(){
  const LOSS_K=2.4, CAP_K=1.3;   // battles were ~1-2%/month losses and 12-30 months per province: too slow to feel
  const _tfb=tickFieldBattles;
  tickFieldBattles=function(){
    const before=new Map(); for(const u of (state.units||[])) if(u&&u.str>0) before.set(u,u.str);
    const capB=new Map(); for(const p of provinces) if(p.capture){ const c={}; for(const k in p.capture)c[k]=p.capture[k]; capB.set(p.id,c); }
    const r=_tfb.apply(this,arguments);
    // amplify casualties of this month's fighting
    let changed=false;
    for(const [u,s] of before){ if(u.str>0&&u.str<s){ u.str=Math.max(0,u.str-(s-u.str)*(LOSS_K-1)); changed=true; } }
    if(changed){ state.units=(state.units||[]).filter(u=>u.str>=120); for(const n of nations) if(n.alive) recountArmy(n); }
    // amplify capture progress gains
    for(const b of (state.battles||[])){
      const p=provinces[b.pid]; if(!p||!p.capture)continue;
      const k=String(b.att), was=(capB.get(p.id)||{})[k]||0, now=p.capture[k]||0;
      if(now>was){ p.capture[k]=Math.min(99.5, now+(now-was)*(CAP_K-1)); b.progress=Math.min(100,p.capture[k]); }
      b.casA*=LOSS_K; b.casD*=LOSS_K;
    }
    emergencyDefense();
    recordReport();
    return r;
  };

  // ---- countries defend themselves: conquest takes several breakthroughs, invaded AIs raise troops ----
  const gdpOf=n=>Math.max(1,(n&&(n.gdp||n.baseGdp))||1);
  function stagesNeeded(att,def){
    const size=Math.sqrt(gdpOf(def)/gdpOf(att));
    const provs=(typeof nProvs==="function"?nProvs(def.id).length:2);
    return provs<=1 ? Math.max(2,Math.min(5,Math.round(1+size*1.5))) : Math.max(1,Math.min(3,Math.round(size)));
  }
  const isHuman=id=>id===state.player||(typeof mpIsHuman==="function"&&mpIsHuman(id));
  function draft(def,p,want){
    if(!def||!def.alive||isHuman(def.id)||want<500)return 0;
    const d=def._draft||(def._draft={t:state.tick,used:0});
    if(state.tick-d.t>=12){d.t=state.tick;d.used=0;}
    const cap=Math.max(2500,gdpOf(def)*0.45);
    const str=Math.round(Math.min(want,cap-d.used,Math.max(1500,gdpOf(def)*0.2)));
    if(str<500)return 0;
    spawnUnit(def.id,p.id,str,"rifle",{supplied:true}); d.used+=str;
    def.money=Math.max(0,(def.money||0)-str*0.04);
    recountArmy(def); return str;
  }
  const _ac=applyCap;
  applyCap=function(p,att,def,fromInvasion){
    if(state._actCap||!p||!att||!def||p.owner!==def.id) return _ac.apply(this,arguments);
    const need=stagesNeeded(att,def);
    p._cq=p._cq||{}; const k=String(att.id); p._cq[k]=(p._cq[k]||0)+1;
    if(p._cq[k]<need){
      p.capture={};
      const got=draft(def,p,Math.max(3000,(def.army||0)*0.25));
      const msg=att.name+" broke through "+def.name+"'s lines in "+p.name+" ("+p._cq[k]+"/"+need+")"+(got?" — "+def.name+" rushed "+fmt(got)+" fresh troops to the front":"")+".";
      log("war",msg);
      if(att.id===state.player||def.id===state.player) notify(msg,"war","important");
      return;
    }
    p._cq={};
    return _ac.apply(this,arguments);
  };

  if(typeof retreatDefenders==="function"){
    const _rd=retreatDefenders;
    retreatDefenders=function(p,def,att){
      if(state._actCap) return _rd.apply(this,arguments);
      if(p&&def&&att&&p.owner===def.id){ const need=stagesNeeded(att,def), cur=((p._cq&&p._cq[String(att.id)])||0)+1;
        if(cur<need){ for(const u of unitsAt(p.id,def.id)) u.str*=0.85; return; } } // line breaks, army holds
      return _rd.apply(this,arguments);
    };
  }
  if(typeof advanceInto==="function"){
    const _ai=advanceInto;
    advanceInto=function(p,attId){ if(p&&p.owner!==attId)return; return _ai.apply(this,arguments); };
  }
  function emergencyDefense(){
    for(const b of (state.battles||[])){
      const def=nations[b.def], p=provinces[b.pid]; if(!def||!p||isHuman(def.id))continue;
      const own=(typeof unitsAt==="function"?unitsAt(b.pid,def.id):[]).reduce((s,u)=>s+u.str,0);
      if((b.progress||0)>25||own<b.aStr*0.4) draft(def,p,b.aStr*0.7-own);
    }
  }
  // ---- battle report ----
  let rep={tick:-1,items:[]};
  function recordReport(){
    const me=state.player; if(me==null||me<0)return;
    if(rep.tick!==state.tick){ rep={tick:state.tick,items:[]}; }
    for(const b of (state.battles||[])){
      if(b.att!==me&&b.def!==me)continue;
      const att=b.att===me, foe=nations[att?b.def:b.att]; const p=provinces[b.pid];
      const need=(nations[b.att]&&nations[b.def])?stagesNeeded(nations[b.att],nations[b.def]):1, stg=Math.min(need,((p&&p._cq&&p._cq[String(b.att)])||0)+1);
      rep.items.push({stg,need,pid:b.pid, name:p?p.name:"?", att, foe:foe?foe.name:"?", prog:Math.round(b.progress||0),
        myLoss:att?b.casA:b.casD, foeLoss:att?b.casD:b.casA, winning:att?b.delta>0:b.delta<=0});
    }
  }
  const box=document.createElement("div"); box.id="battleReport";
  box.style.cssText="position:absolute;left:12px;top:64px;z-index:20;display:none;width:300px;max-height:46vh;overflow:auto;background:rgba(14,16,22,.94);border:1px solid #c9a24a;border-radius:10px;padding:10px 12px;color:#eee;font:12.5px/1.4 system-ui;box-shadow:0 8px 24px rgba(0,0,0,.5)";
  (document.getElementById("mapwrap")||document.body).appendChild(box);
  const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;"}[c]));
  const f=v=>typeof fmt==="function"?fmt(Math.round(v)):Math.round(v);
  function goTo(pid){
    const p=provinces[pid]; if(!p)return;
    state.selectedProv=pid;
    if(state.globeOn&&typeof globeLookAt==="function"){ globeLookAt(p.cx,p.cy,false); if(typeof globe!=="undefined")globe.dirty=true; return; }
    if(typeof view!=="undefined"&&view){ const s=view.ts||view.scale; view.tox=(view.cssW||800)/2-p.cx*s; view.toy=(view.cssH||500)/2-p.cy*s; }
    if(typeof bumpMap==="function")bumpMap();
  }
  function show(){
    if(state.phase!=="play"||!rep.items.length){ box.style.display="none"; return; }
    // merge by province (multi-month turns)
    const m=new Map();
    for(const it of rep.items){ const o=m.get(it.pid); if(o){o.myLoss+=it.myLoss;o.foeLoss+=it.foeLoss;o.prog=it.prog;o.winning=it.winning;} else m.set(it.pid,Object.assign({},it)); }
    const list=[...m.values()].sort((a,b)=>(b.myLoss+b.foeLoss)-(a.myLoss+a.foeLoss)).slice(0,8);
    const myL=list.reduce((s,i)=>s+i.myLoss,0), foeL=list.reduce((s,i)=>s+i.foeLoss,0);
    box.innerHTML=`<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><b style="color:#e7c56a;font-size:14px">⚔ Battle report</b><span id="brX" style="cursor:pointer;opacity:.7;padding:0 4px">✕</span></div>`+
      `<div style="opacity:.85;margin-bottom:6px">You lost <b style="color:#ff8a80">${f(myL)}</b> troops · enemy lost <b style="color:#9be89b">${f(foeL)}</b></div>`+
      list.map(i=>{ const col=i.winning?"#6fcf75":"#e2504a";
        const same=i.name===i.foe; const what=i.att?`Attacking <b>${esc(i.name)}</b>${same?"":" ("+esc(i.foe)+")"}`:`Defending <b>${esc(i.name)}</b> from ${esc(i.foe)}`;
        const bar=i.att?i.prog:100-i.prog;
        return `<div class="brRow" data-pid="${i.pid}" style="cursor:pointer;padding:5px 6px;margin:3px 0;border-radius:6px;background:rgba(255,255,255,.05)">`+
          `<div>${what} <span style="float:right;color:${col};font-weight:700">${i.winning?"Winning":"Losing"}</span></div>`+
          `<div style="height:5px;background:#333;border-radius:3px;margin:4px 0"><div style="height:100%;width:${Math.max(2,bar)}%;background:${col};border-radius:3px"></div></div>`+
          `<div style="opacity:.75;font-size:11.5px">${i.need>1?"Line "+i.stg+"/"+i.need+" · ":""}${i.att?"Captured "+i.prog+"%":"Held "+(100-i.prog)+"%"} · losses ${f(i.myLoss)} vs ${f(i.foeLoss)}</div></div>`; }).join("")+
      `<div style="opacity:.6;font-size:11px;margin-top:4px">Click a battle to jump there. Send more troops to battles you're losing.</div>`;
    box.style.display="block";
    box.querySelector("#brX").onclick=()=>{ box.style.display="none"; };
    box.querySelectorAll(".brRow").forEach(r=>r.onclick=()=>goTo(+r.dataset.pid));
  }
  // show at the start of each player turn (turn mode) or every 3 months in real-time
  let turnItems=[], lastShown=-1;
  const _gt=gameTick;
  gameTick=function(){
    const r=_gt.apply(this,arguments);
    if(rep.tick===state.tick) turnItems=turnItems.concat(rep.items);
    const turnMode=state.turnMode!==false;
    if(state.phase==="play"&&((turnMode&&state.paused)||(!turnMode&&state.tick-lastShown>=3))){
      rep.items=turnItems; turnItems=[]; lastShown=state.tick; show();
    }
    return r;
  };
  const _nc=newCampaign; newCampaign=function(){ const r=_nc.apply(this,arguments); turnItems=[]; rep={tick:-1,items:[]}; box.style.display="none"; return r; };
  if(window.CROWNFALL) window.CROWNFALL.battleReport=()=>({items:rep.items.slice(),shown:box.style.display==="block"});

  // ---- AI answers a war: raise troops at once, and march in when it has the edge ----
  function sideStr(id){let s=0;for(const u of (state.units||[]))if(u.owner===id&&u.str>0&&u.type!=="air")s+=u.str;return s;}
  function borderProv(n,foe){
    const ps=provinces.filter(p=>p.owner===n.id); if(!ps.length)return null;
    return ps.find(p=>moveAdj(p).some(j=>provinces[j]&&provinces[j].owner===foe))||ps.find(p=>p.capital)||ps[0];
  }
  const _dw=declareWar;
  declareWar=function(a,b){
    const r=_dw.apply(this,arguments);
    try{
      for(const [me,foe] of [[a,b],[b,a]]){
        const n=nations[me]; if(!n||!n.alive||isHuman(me)||!atWar(me,foe))continue;
        const mine=sideStr(me), theirs=sideStr(foe);
        if(mine>=theirs*0.6)continue;
        const p=borderProv(n,foe); if(!p)continue;
        const got=draft(n,p,Math.max(2000,theirs*0.6-mine));
        if(got&&isHuman(foe)) notify(n.name+" mobilized "+fmt(got)+" troops in "+p.name+".","war","info");
      }
    }catch(e){}
    return r;
  };
  function natStrong(n,t){
    const tp=provinces[t]; if(!tp)return 0;
    const defs=unitsAt(t).filter(u=>u.owner===tp.owner||allied(u.owner,tp.owner)).reduce((s,u)=>s+u.str,0);
    const mil=Math.sqrt(Math.max(1000,tp.pop||0))*0.65*(tp.dev||1);
    return defs+mil;
  }
  const _af=autoFrontFor;
  autoFrontFor=function(n){
    const r=_af.apply(this,arguments);
    try{
      if(!n||!n.alive||!n.wars||!n.wars.length)return r;
      const human=n.id===state.player;
      if(human&&!state.autoFront)return r;
      const groups={};
      for(const u of unitsOf(n.id)){
        if(u.str<=0||u.type==="air")continue;
        if(human&&(u.manual||-40)>=state.tick-4)continue;
        const t=u.assault; if(t==null||t<0||t===u.pid)continue;
        const tp=provinces[t], here=provinces[u.pid];
        if(!tp||!here||tp.owner===n.id||!atWar(n.id,tp.owner))continue;
        if(!moveAdj(here).includes(t))continue;
        (groups[t]=groups[t]||[]).push(u);
      }
      for(const k in groups){
        const t=+k, us=groups[k];
        const mine=us.reduce((s,u)=>s+u.str,0);
        if(mine<natStrong(n,t)*1.4||!canEnterProv(n.id,t))continue;
        for(const u of us){
          if(u.dest===t&&u.wps&&u.wps.length)continue;
          u.dest=t;
          if(typeof ensureUnitPos==="function")ensureUnitPos(u);
          if(typeof buildTravel==="function")buildTravel(u,t);
        }
      }
    }catch(e){}
    return r;
  };

})();

/* ===== war_ops (logic): war map colours, so you can see who owns what during a war ===== */
(function(){
  const KEY="crownfall-warmap"; // auto | on | off
  let mode="auto"; try{ mode=localStorage.getItem(KEY)||"auto"; }catch(e){}
  const me=()=>state.player;
  const active=()=>{ if(state.phase!=="play"||me()==null||me()<0||!nations[me()])return false;
    if(mode==="on")return true; if(mode==="off")return false; return (nations[me()].wars||[]).length>0; };
  const mix=(hex,to,k)=>{ const a=hexRgb(hex),b=hexRgb(to); const h=v=>Math.round(v).toString(16).padStart(2,"0"); return "#"+h(a.r+(b.r-a.r)*k)+h(a.g+(b.g-a.g)*k)+h(a.b+(b.b-a.b)*k); };
  function warColor(n,base){
    const p=me(); if(!n)return base;
    if(n.id===p)return "#3fae5c";
    if(typeof atWar==="function"&&atWar(p,n.id))return "#d64541";
    if(typeof allied==="function"&&allied(p,n.id))return "#4f8fd6";
    return mix(base,"#7d828a",0.72);
  }
  let painting=false;
  const _dc=displayColor;
  displayColor=function(n){ const c=_dc.apply(this,arguments); return (painting&&active())?warColor(n,c):c; };
  const _pl=paintLand;
  paintLand=function(){ painting=true; try{ return _pl.apply(this,arguments); } finally{ painting=false; } };
  // legend + toggle
  const leg=document.createElement("div"); leg.id="warLegend";
  leg.style.cssText="position:absolute;left:50%;bottom:108px;transform:translateX(-50%);z-index:15;display:none;background:rgba(14,16,22,.9);border:1px solid #555;border-radius:8px;padding:4px 10px;color:#eee;font:12px system-ui;white-space:nowrap;pointer-events:none";
  const dot=c=>`<span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${c};margin:0 4px -1px 10px"></span>`;
  leg.innerHTML=`<b>War map</b>${dot("#3fae5c")}You${dot("#4f8fd6")}Allies${dot("#d64541")}Enemies${dot("#7d828a")}Others`;
  (document.getElementById("mapwrap")||document.body).appendChild(leg);
  function btn(){
    const seg=document.querySelector("#tr .seg"); if(!seg)return null;
    let b=document.getElementById("bWarMap");
    if(!b){ b=document.createElement("button"); b.id="bWarMap"; b.title="War map: colour you, allies and enemies (Auto turns on during a war)";
      b.onclick=e=>{ e.stopPropagation(); mode=mode==="auto"?"on":mode==="on"?"off":"auto"; try{localStorage.setItem(KEY,mode);}catch(e){} key=""; tick(); };
      seg.insertBefore(b,seg.firstChild); }
    b.textContent="War map: "+(mode==="auto"?"Auto":mode==="on"?"On":"Off"); b.classList.toggle("on",active());
    return b;
  }
  let key="";
  function tick(){
    btn();
    const a=active(), p=me();
    const k=a+"|"+mode+"|"+(a&&nations[p]?(nations[p].wars||[]).join(",")+"/"+(nations[p].allies||[]).join(","):"");
    leg.style.display=a?"block":"none";
    if(k!==key){ key=k; if(typeof bumpMap==="function")bumpMap(); if(typeof globe!=="undefined"&&globe)globe.dirty=true; }
  }
  setInterval(()=>{ try{tick();}catch(e){} },500);
  if(window.CROWNFALL) window.CROWNFALL.warMap=v=>{ if(v)mode=v; key=""; tick(); return {mode,active:active()}; };
})();


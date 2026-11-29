/* ===== v1.8: advisor box, always shows your next move (game) ===== */
(function(){
  const st=document.createElement("style");
  st.textContent=`#advisor{position:absolute;left:12px;top:56px;z-index:8;width:236px;max-width:calc(50% - 210px);box-sizing:border-box;background:rgba(14,24,40,.94);border:1px solid var(--gold2);border-radius:12px;padding:9px 12px;font-size:12.5px;line-height:1.4;box-shadow:var(--shadow);cursor:pointer;display:none;pointer-events:auto}
#advisor:hover{border-color:var(--gold);background:rgba(24,36,58,.97)}
#advisor .ah{font-size:10.5px;letter-spacing:.08em;text-transform:uppercase;color:var(--gold);opacity:.85}
#advisor .at{font-weight:700;margin-top:2px}#advisor .ad{opacity:.85;margin-top:2px}
#advisor.urgent{border-color:#e25b4a;box-shadow:0 0 0 2px rgba(226,91,74,.35),var(--shadow)}#advisor.urgent .ah{color:#ff8a7a}
#advisor .ax{position:absolute;right:8px;top:5px;opacity:.5;font-size:12px}#advisor .ax:hover{opacity:1}
.cfPulse{animation:cfPulse 1s ease-in-out 3}@keyframes cfPulse{0%,100%{box-shadow:none}50%{box-shadow:0 0 0 4px rgba(231,197,106,.8)}}`;
  document.head.appendChild(st);
  const box=document.createElement("div"); box.id="advisor";
  (document.getElementById("mapwrap")||document.body).appendChild(box);
  let hideUntil=0, cur=null;
  const P=()=>state.player, me=()=>nations[state.player];
  const myUnits=()=>(state.units||[]).filter(u=>u.owner===P());
  function tab(t){ state.tab=t; document.querySelectorAll("#tabs button").forEach(b=>b.classList.toggle("on",b.dataset.t===t)); renderPanel(true); }
  function pulse(el){ if(!el)return; el.classList.remove("cfPulse"); void el.offsetWidth; el.classList.add("cfPulse"); }
  function panTo(x,y,zoomMin){
    const r=$("mapwrap").getBoundingClientRect();
    if(state.globeOn&&typeof globeLookAt==="function"){ globeLookAt(x,y,true); return; }
    const s=Math.max(view.scale, zoomMin||view.scale); view.ts=Math.min(s, view.maxS||s);
    view.tox=r.width/2-x*view.ts; view.toy=r.height/2-y*view.ts;
  }
  // track monthly money change
  let lastMoney=null, net=0;
  const _gt=gameTick; gameTick=function(){ const r=_gt.apply(this,arguments); const n=me(); if(n){ if(lastMoney!=null) net=n.money-lastMoney; lastMoney=n.money; } return r; };
  function pick(){
    const n=me(); if(!n||state.phase!=="play")return null;
    const units=myUnits(), wars=n.wars||[];
    // 1. enemies on your land
    const inv=(state.units||[]).filter(u=>wars.includes(u.owner)&&provinces[u.pid]&&provinces[u.pid].owner===P());
    if(inv.length){
      const byP={}; inv.forEach(u=>byP[u.pid]=(byP[u.pid]||0)+1);
      const pid=+Object.keys(byP).sort((a,b)=>byP[b]-byP[a])[0], p=provinces[pid], foe=nations[inv[0].owner];
      return {u:true,h:"Under attack",t:`${foe?foe.name:"Enemy"} troops are in ${p.name}`,d:`${inv.length} enemy unit${inv.length>1?"s":""} on your land. Click to go there, then select your troops and right-click ${p.name}.`,go:()=>{panTo(p.cx,p.cy,2.2); state.selectedProv=pid;}};
    }
    // 2. money
    if(n.money<0||(net<0&&n.money+net*4<0)) return {u:true,h:"Money",t:n.money<0?"You're in debt":"You'll run out of money soon",d:`You're ${net<0?"losing "+fmt(-net)+" a month":"in the red"}. Raise taxes or the Economy share in your budget, or build factories.`,go:()=>tab("nation")};
    // 3. base
    const bases=(state.bases||[]).filter(b=>b.owner===P());
    if(!bases.some(b=>b.kind==="mil")) return {h:"Next step",t:"Build a Military Base",d:"Drag a Military Base from the bar at the bottom onto your land. Troops are trained there.",go:()=>pulse($("actionBar"))};
    // 4. troops
    const training=(n.trainQ||[]).length+((window.__cfTrainQueue||[]).length);
    if(units.length<3&&!training){ const b=bases.find(b=>b.kind==="mil"); return {h:"Next step",t:"Train troops",d:"Click to open the Shop for your base and buy Riflemen. You need an army to defend and attack.",go:()=>{ if(b)state.selectedBase=b.id; tab("shop"); }}; }
    // 5. research
    if(!(n.rq||[]).length&&!(n.rqueue||[]).length) return {h:"Next step",t:"Pick something to research",d:"Nothing is being researched. Click to open Tech and choose an upgrade.",go:()=>tab("tech")};
    // 6. economy
    const blds=(state.buildings||[]).filter(b=>b.owner===P());
    if(blds.length<2&&n.money>600) return {h:"Next step",t:"Build a Factory",d:"Drag a Factory from the bar at the bottom onto one of your provinces. It earns money every month.",go:()=>pulse($("actionBar"))};
    // 7. idle army at war
    const idle=units.filter(u=>u.dest==null||u.dest<0);
    if(wars.length&&idle.length>=3){
      const c=idle.reduce((a,u)=>{const p=provinces[u.pid]; a.x+=p.cx; a.y+=p.cy; return a;},{x:0,y:0});
      const foe=nations[wars[0]];
      return {h:"War",t:`${idle.length} of your units are standing still`,d:`You're at war with ${foe?foe.name:"an enemy"}. Click to select them, then right-click an enemy province to attack.`,go:()=>{ state.selectedUnits=idle.map(u=>u.id); panTo(c.x/idle.length,c.y/idle.length,1.6); }};
    }
    // 8. at peace with an army: suggest a target
    if(!wars.length&&units.length>=6){
      const cnt={}; (state.units||[]).forEach(u=>cnt[u.owner]=(cnt[u.owner]||0)+1);
      const nb=(typeof neighNats==="function"?neighNats(P()):[]).filter(id=>nations[id]&&nations[id].alive);
      nb.sort((a,b)=>(cnt[a]||0)-(cnt[b]||0));
      const t=nations[nb[0]];
      if(t&&(cnt[t.id]||0)<units.length) return {h:"Idea",t:`${t.name} looks weak`,d:`They have ${cnt[t.id]||0} units and you have ${units.length}. Click to open Diplo, where you can declare war or trade with them.`,go:()=>{ state.selected=t.id; tab("diplo"); }};
    }
    return {h:"All set",t:typeof CROWNFALL!=="undefined"&&CROWNFALL.isTurnMode&&CROWNFALL.isTurnMode()===false?"Things are running":"Press End Turn",d:"Nothing urgent. Build, trade or plan your next war, then end the turn.",go:()=>pulse($("bTurn")||$("bEndTurn"))};
  }
  function render(){
    if(state.phase!=="play"||performance.now()<hideUntil){ box.style.display="none"; return; }
    const a=pick(); cur=a; if(!a){ box.style.display="none"; return; }
    box.className=a.u?"urgent":"";
    const html=`<span class="ax" title="Hide for a minute">✕</span><div class="ah">${a.h}</div><div class="at">${a.t}</div><div class="ad">${a.d}</div>`;
    if(box._h!==html){ box.innerHTML=html; box._h=html; }
    box.style.display="block";
  }
  box.addEventListener("click",e=>{ e.stopPropagation();
    if(e.target.classList.contains("ax")){ hideUntil=performance.now()+60000; box.style.display="none"; return; }
    if(cur&&cur.go){ try{cur.go(); if(typeof SFX!=="undefined"&&SFX.click)SFX.click();}catch(err){} }
  });
  box.addEventListener("mousedown",e=>e.stopPropagation());
  setInterval(render,500);
  try{ if(window.CROWNFALL) CROWNFALL.advisor=()=>cur&&{h:cur.h,t:cur.t}; }catch(e){}
})();

/* title screen: keep the basics, fold the rest under Advanced (game) */
(function(){
  const st=document.createElement("style");
  st.textContent=`#tAdv{margin:8px auto 0;max-width:520px;text-align:center}#tAdv>summary{cursor:pointer;font-size:12px;opacity:.75;list-style:none;padding:4px}#tAdv>summary:hover{opacity:1}#tAdv[open]>summary{margin-bottom:6px}`;
  document.head.appendChild(st);
  let tries=0;
  function fold(){
    const nw=document.getElementById("tNew"); if(!nw){ if(tries++<40)setTimeout(fold,250); return; }
    if(document.getElementById("tAdv"))return;
    const rowOf=el=>el&&el.closest(".notifyrow,.row");
    const rows=[document.getElementById("tNotify"),rowOf(document.getElementById("tUnits")),rowOf(document.getElementById("tModel")),rowOf(document.getElementById("tPerf")),rowOf(document.getElementById("tEdge")),rowOf(document.getElementById("tAbstain"))].filter(Boolean);
    if(!document.getElementById("tMode")&&tries++<12){ setTimeout(fold,250); return; }
    const det=document.createElement("details"); det.id="tAdv";
    det.innerHTML="<summary>⚙ Advanced settings ▸</summary>";
    const tut=rowOf(document.getElementById("tTut"));
    (tut||rowOf(nw)).after(det);
    rows.forEach(r=>{ if(r.contains(nw))return; det.appendChild(r); });
    const cn=document.getElementById("tCompat"); if(cn) det.appendChild(cn);
    const tt=document.getElementById("tTut"); if(tt){ const l=tt.closest("label"); if(l&&l.lastChild&&l.lastChild.nodeType===3) l.lastChild.textContent=" Show me how to play (tutorial)"; }
  }
  fold();
})();

/* one guide at a time: hide the advisor while the tutorial box is open */
(function(){
  setInterval(()=>{ const t=document.getElementById("tutor"), a=document.getElementById("advisor");
    if(t&&a&&t.style.display!=="none"&&t.offsetParent) a.style.visibility="hidden"; else if(a) a.style.visibility=""; },300);
})();
// v1.9: keep Next-step box clear of the Battle report; hide 1x/2x/4x speed in Turns mode
(function(){
  function lay(){
    const a=document.getElementById("advisor"), r=document.getElementById("battleReport");
    if(a){ const show=r&&r.style.display==="block"; a.style.top=show?(r.offsetTop+r.offsetHeight+8)+"px":"56px"; }
    const tm=!!state.turnMode;
    for(const id of ["b1","b2","b4"]){ const b=document.getElementById(id); if(b) b.style.display=tm?"none":""; }
  }
  setInterval(lay,300);
})();
// v2.0: one-action turn bar + log of what each country did (uses logic's actionState / CF_onAction)
(function(){
  const st=document.createElement("style");
  st.textContent=`#actBar{position:absolute;left:50%;bottom:14px;transform:translateX(-50%);z-index:9;display:none;max-width:min(560px,70vw);background:rgba(14,24,40,.95);border:1px solid var(--gold2,#c9a24a);border-radius:12px;padding:7px 14px;color:#eee;font:13px/1.4 system-ui;text-align:center;box-shadow:0 6px 18px rgba(0,0,0,.45);pointer-events:none}
#actBar b{color:#e7c56a}#actBar .ai{color:#ff9a8a}
#actLog{position:absolute;left:12px;bottom:14px;z-index:9;display:none;width:250px;max-width:30vw;background:rgba(14,16,22,.88);border:1px solid #444;border-radius:10px;padding:6px 10px;color:#ddd;font:12px/1.45 system-ui;pointer-events:auto}
#actLog .h{color:#e7c56a;font-weight:600;margin-bottom:2px;display:flex;justify-content:space-between}#actLog .h span{cursor:pointer;opacity:.7}
#actLog .r{cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#actLog .r:hover{color:#fff}#actLog .me{color:#9fd39f}#actLog .foe{color:#ffb4a8}`;
  document.head.appendChild(st);
  const host=document.getElementById("mapwrap")||document.body;
  const bar=document.createElement("div"); bar.id="actBar"; host.appendChild(bar);
  const log=document.createElement("div"); log.id="actLog"; host.appendChild(log);
  const items=[]; let logHidden=false;
  const pn=id=>(typeof provinces!=="undefined"&&provinces[id]&&provinces[id].name)||"";
  const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;"}[c]));
  function line(o){
    const who=o.nation===state.player?"You":(o.nationName||"?"), to=pn(o.to), from=pn(o.from), res=o.result?(typeof o.result==="string"?o.result:(o.result.text||(o.result.won===true?"won":o.result.won===false?"lost":""))):"";
    if(o.kind==="attack") return `⚔ ${who} attacked ${to}${res?" — "+res:""}`;
    if(o.kind==="move") return `➜ ${who} moved ${from?from+" → ":""}${to}`;
    if(o.kind==="recruit") return `＋ ${who} recruited${to?" in "+to:""}`;
    if(o.kind==="build") return `🏗 ${who} ${(o.result&&o.result.text)||o.text||"built"}${to&&!((o.result&&o.result.text)||o.text)?" in "+to:""}`;
    if(o.kind==="peace") return `🕊 ${who} made peace${(o.result&&o.result.text)?" — "+o.result.text:""}`;
    return `⏸ ${who} held`;
  }
  function onAct(o){
    if(!o)return; items.unshift({t:line(o),pid:o.to!=null?o.to:o.from,me:o.nation===state.player,turn:state.turnNo||1}); items.length=Math.min(items.length,8);
    logHidden=false; draw();
  }
  function draw(){
    const C=window.CROWNFALL, a=C&&C.actionState?C.actionState():null;
    const show=!!(a&&a.on&&state.phase==="play");
    if(!show){bar.style.display="none";log.style.display="none";return;}
    if(a.phase==="player"&&!a.usedAction) bar.innerHTML=`<b>Your turn — pick 1 action.</b> Attack or move (right-click a province next to your army), recruit a unit, or buy a base. Research and trade are free.`;
    else if(a.phase==="player") bar.innerHTML=`Done! Other countries are moving…`;
    else bar.innerHTML=`<span class="ai">${esc(a.actorName||"Enemy")}'s turn…</span>`;
    bar.style.display="block";
    if(items.length&&!logHidden){
      log.innerHTML=`<div class="h">What happened<span id="actLogX">✕</span></div>`+items.map((it,i)=>`<div class="r ${it.me?"me":"foe"}" data-i="${i}">${esc(it.t)}</div>`).join("");
      log.style.display="block";
    } else log.style.display="none";
  }
  log.addEventListener("click",e=>{
    if(e.target.id==="actLogX"){logHidden=true;draw();return;}
    const r=e.target.closest(".r"); if(!r)return; const it=items[+r.dataset.i]; if(!it||it.pid==null)return;
    const p=provinces[it.pid]; if(!p)return; state.selectedProv=it.pid;
    if(p.cx!=null){ if(state.globeOn&&typeof globeLookAt==="function") globeLookAt(p.cx,p.cy,true); else { const R=$("mapwrap").getBoundingClientRect(); view.ts=Math.min(Math.max(view.scale,1.6),view.maxS||99); view.tox=R.width/2-p.cx*view.ts; view.toy=R.height/2-p.cy*view.ts; } }
    if(typeof renderPanel==="function") renderPanel(true);
  });
  if(typeof window.CF_on==="function") window.CF_on("action",onAct);
  else { const prev=window.CF_onAction; window.CF_onAction=function(o){ if(typeof prev==="function"){try{prev(o)}catch(e){}} onAct(o); }; }
  setInterval(draw,400);
  if(window.CROWNFALL) window.CROWNFALL.actionLog=()=>items.map(i=>i.t);
})();
// v2.3: attack odds preview when hovering an enemy province with troops selected (uses logic's attackOdds)
(function(){
  const tip=document.createElement("div"); tip.id="oddsTip";
  tip.style.cssText="position:fixed;z-index:30;display:none;pointer-events:none;max-width:280px;background:rgba(14,16,22,.95);border:1px solid #c9a24a;border-radius:9px;padding:6px 10px;color:#eee;font:12.5px/1.4 system-ui;box-shadow:0 6px 16px rgba(0,0,0,.5)";
  document.body.appendChild(tip);
  let mx=0,my=0,last="";
  window.addEventListener("mousemove",e=>{mx=e.clientX;my=e.clientY; if(tip.style.display==="block"){tip.style.left=(mx+16)+"px";tip.style.top=(my+14)+"px";}},{passive:true});
  const col={"likely win":"#7fd47f","even fight":"#e7c56a","risky":"#ffb066","likely loss":"#ff7a6a"};
  function upd(){
    const C=window.CROWNFALL; let html="";
    try{
      if(C&&C.attackOdds&&state.phase==="play"){
        const h=state.hover, p=h>=0&&provinces[h], sel=(state.selectedUnits||[]);
        const mine=sel.filter(id=>{const u=(state.units||[]).find(x=>x.id===id);return u&&u.owner===state.player;});
        const war=p&&p.owner>=0&&p.owner!==state.player&&(typeof atWar==="function"?atWar(state.player,p.owner):true);
        if(war&&mine.length){
          const o=C.attackOdds(mine,h);
          if(o&&o.att!=null){ const c=col[o.label]||"#eee";
            html=`<b style="color:${c}">⚔ ${Math.round(o.chance||0)}% to win · ${o.label||""}</b><div style="opacity:.85">${(o.text||"").replace(/[<>]/g,"")}</div><div style="opacity:.6;font-size:11px">Right-click to attack</div>`; }
        }
      }
    }catch(e){}
    if(html!==last){ tip.innerHTML=html; last=html; }
    tip.style.display=html?"block":"none";
    if(html){tip.style.left=(mx+16)+"px";tip.style.top=(my+14)+"px";}
  }
  setInterval(upd,150);
  if(window.CROWNFALL) window.CROWNFALL.previewAttack=(ids,pid)=>{state.selectedUnits=ids;state.hover=pid;upd();return document.getElementById("oddsTip").innerText;};
})();
// v2.4: bottom-left layout (game owns it) - keep tutorial card, action bar and move log clear of each other and the build bar
(function(){
  const vis=e=>e&&e.offsetParent&&getComputedStyle(e).display!=="none"&&e.offsetWidth>0;
  const hit=(a,b)=>!(a.right<=b.left||a.left>=b.right||a.bottom<=b.top||a.top>=b.bottom);
  function lift(el,obs){
    if(!vis(el))return; let bot=14; el.style.bottom=bot+"px";
    for(let k=0;k<6;k++){
      const r=el.getBoundingClientRect(); let moved=false;
      for(const o of obs){ if(!vis(o)||o===el)continue; const q=o.getBoundingClientRect(); if(hit(r,q)){ bot+=r.bottom-q.top+8; el.style.bottom=bot+"px"; moved=true; break; } }
      if(!moved)break;
    }
  }
  setInterval(()=>{
    const $$=id=>document.getElementById(id);
    const bar=$$("actBar"), log=$$("actLog"), tut=$$("tutor"), ab=$$("actionBar"), di=$$("dockicons");
    lift(tut,[ab,di]); lift(bar,[ab,di,tut]); lift(log,[ab,di,tut,bar]);
  },350);
  // lag: live background blur behind panels is re-computed every frame; use solid glass instead
  const st=document.createElement("style"); st.textContent="*{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}"; document.head.appendChild(st);
})();

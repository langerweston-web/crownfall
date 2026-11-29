/* ===== v1.7 Trade (logic): trade agreements, steel/oil market, AI trade offers ===== */
(function installTrade(){
  const PACT_MONTHS=24, MAX_PACTS_P=5, MAX_PACTS_AI=3, SIGN_FEE_MUL=1.5;
  const BASE={steel:55, oil:75};
  function T(){
    if(!state.tradeSt) state.tradeSt={deals:[], price:{steel:BASE.steel, oil:BASE.oil}, offer:null, nextId:1};
    return state.tradeSt;
  }
  const alive=i=>nations[i]&&nations[i].alive;
  function monthlyIncome(n){ return Math.max(1,(n&&n.ledger&&n.ledger.income)||Math.pow(Math.max(1,n.gdp||1),0.72)*1.15); }
  function dealsOf(id){ return T().deals.filter(d=>d.a===id||d.b===id); }
  function partnerOf(d,id){ return d.a===id?d.b:d.a; }
  function hasPact(a,b){ return T().deals.some(d=>(d.a===a&&d.b===b)||(d.a===b&&d.b===a)); }
  function pactBonus(id,pid){
    const me=nations[id], o=nations[pid]; if(!me||!o) return 0;
    const mi=monthlyIncome(me), oi=monthlyIncome(o);
    let b=0.06*mi*Math.max(0.25,Math.min(1.5,Math.sqrt(oi/mi)));
    if(typeof techMul==="function") b*=techMul(me,"trade",1);
    if(me.sanction>0||o.sanction>0) b*=0.5;
    if((me.wars||[]).length) b*=0.8;
    return b;
  }
  function signFee(id,pid){ return Math.round(pactBonus(id,pid)*SIGN_FEE_MUL); }
  function canPact(a,b){
    const A=nations[a],B=nations[b];
    if(!A||!B||!A.alive||!B.alive||a===b) return "Pick another country.";
    if(atWar(a,b)) return "You can't trade with a country you're at war with.";
    if(hasPact(a,b)) return "You already have a trade agreement.";
    const lim=a===state.player?MAX_PACTS_P:MAX_PACTS_AI;
    if(dealsOf(a).length>=lim) return "You already have "+lim+" trade agreements, the most you can hold.";
    if(dealsOf(b).length>=(b===state.player?MAX_PACTS_P:MAX_PACTS_AI)+1) return B.name+" has no room for another trade partner.";
    if(rel(a,b)<-30) return B.name+" refuses to trade with you while relations are this bad.";
    return null;
  }
  function aiAccepts(aiId,fromId){
    const A=nations[aiId]; const r=rel(aiId,fromId);
    if(r<-30) return false;
    let p=0.55+r/150;
    if(A.personality==="peaceful") p+=0.15; else if(A.personality==="expansionist") p-=0.1;
    if(nations[fromId].sanction>0) p-=0.3;
    if((A.wars||[]).some(w=>allied(w,fromId))) p-=0.4;
    return Math.random()<Math.max(0.05,Math.min(0.95,p));
  }
  function signPact(a,b,silent){
    const t=T();
    t.deals.push({id:t.nextId++,a,b,left:PACT_MONTHS});
    addRel(a,b,8);
    if(!silent){
      const msg=nations[a].name+" and "+nations[b].name+" signed a trade agreement.";
      log("ally",msg);
      if(a===state.player||b===state.player) notify(msg,"ally","important");
    }
  }
  function endPact(d,why){
    const t=T(); t.deals=t.deals.filter(x=>x!==d);
    if(d.a===state.player||d.b===state.player){
      const o=nations[partnerOf(d,state.player)];
      const msg="Trade agreement with "+(o?o.name:"a partner")+" "+why+".";
      log("sys",msg); notify(msg,"war","important");
    }
  }
  function proposePact(target){
    const me=state.player, err=canPact(me,target);
    if(err){ feedback(err,"war",true); return; }
    const fee=signFee(me,target), P=nations[me];
    if((P.money||0)<fee){ feedback("Signing costs "+fmt(fee)+" cr. You don't have enough.","war",true); return; }
    if(aiAccepts(target,me)){
      P.money-=fee; signPact(me,target);
      try{ SFX.ally(); }catch(e){}
    } else {
      addRel(me,target,-2);
      feedback(nations[target].name+" turned down your trade agreement. Better relations help.","war",true);
      T().cool=T().cool||{}; T().cool[target]=(state.tick||0)+6;
    }
    renderPanel(true);
  }

  /* ---- Market: buy/sell steel and oil ---- */
  function priceOf(res,side){
    const p=T().price[res]; const P=nations[state.player];
    let v=side==="buy"?p*1.08:p*0.85;
    if(P&&P.sanction>0) v*=side==="buy"?1.5:0.6;
    if(side==="buy" && typeof techMul==="function" && P) v/=Math.min(1.3,techMul(P,"trade",1));
    return Math.max(1,Math.round(v));
  }
  function trade(res,qty,side){
    const P=nations[state.player]; if(!P) return;
    const t=T();
    if(side==="buy"){
      const cost=priceOf(res,"buy")*qty;
      if((P.money||0)<cost){ feedback("Buying "+qty+" "+res+" costs "+fmt(cost)+" cr. You don't have enough.","war",true); return; }
      P.money-=cost; P[res]=Math.min(9999,(P[res]||0)+qty);
      t.price[res]*=1+0.012*qty;
    } else {
      if((P[res]||0)<qty){ feedback("You only have "+Math.floor(P[res]||0)+" "+res+".","war",true); return; }
      const gain=priceOf(res,"sell")*qty;
      P[res]-=qty; P.money+=gain;
      t.price[res]=Math.max(BASE[res]*0.4,t.price[res]*(1-0.01*qty));
    }
    try{ SFX.click(); }catch(e){}
    if(typeof refreshHUD==="function") refreshHUD();
    renderPanel(true);
  }

  /* ---- Monthly tick ---- */
  function monthTrade(){
    if(state.phase!=="play") return;
    const t=T();
    for(const r of ["steel","oil"]) t.price[r]+= (BASE[r]-t.price[r])*0.06 + (Math.random()-0.5)*BASE[r]*0.03;
    for(const d of t.deals.slice()){
      if(!alive(d.a)||!alive(d.b)){ endPact(d,"ended because a partner collapsed"); continue; }
      if(atWar(d.a,d.b)){ endPact(d,"was torn up by war"); continue; }
      for(const id of [d.a,d.b]){
        const n=nations[id], bonus=pactBonus(id,partnerOf(d,id));
        n.money=(n.money||0)+bonus;
        if(n.ledger){ n.ledger.pacts=(n.ledger.pacts||0)+bonus; n.ledger.net=(n.ledger.net||0)+bonus; }
      }
      if(state.tick%3===0) addRel(d.a,d.b,1);
      d.left--;
      if(d.left<=0){
        const pl=d.a===state.player||d.b===state.player;
        if(!pl && Math.random()<0.6 && rel(d.a,d.b)>0){ d.left=PACT_MONTHS; continue; }
        endPact(d,"expired. Sign a new one in the Trade tab to keep the income");
      }
    }
    // AI-AI agreements among friendly nations
    if(Math.random()<0.35){
      const pool=nations.filter(n=>n.alive&&n.id!==state.player&&!(typeof mpIsHuman==="function"&&mpIsHuman(n.id)));
      const A=pool[Math.floor(Math.random()*pool.length)];
      if(A){
        const cands=neighNats(A.id).filter(b=>b!==state.player&&!canPact(A.id,b)&&rel(A.id,b)>-5);
        const B=cands[Math.floor(Math.random()*cands.length)];
        if(B!=null && aiAccepts(B,A.id)) signPact(A.id,B,true);
      }
    }
    // AI offers the player a deal now and then
    const P=nations[state.player];
    if(P&&P.alive&&!t.offer&&(state.tick||0)>=4&&Math.random()<0.07&&dealsOf(P.id).length<MAX_PACTS_P){
      const cands=[...new Set([...neighNats(P.id),...nations.filter(n=>n.alive).sort((x,y)=>(y.gdp||0)-(x.gdp||0)).slice(0,25).map(n=>n.id)])]
        .filter(o=>o!==P.id&&!canPact(o,P.id)&&!canPact(P.id,o)&&rel(o,P.id)>=0);
      const o=cands[Math.floor(Math.random()*cands.length)];
      if(o!=null){
        t.offer={from:o,until:(state.tick||0)+6};
        const msg=nations[o].name+" offers you a trade agreement worth about "+fmt(pactBonus(P.id,o))+" cr a month. Open the Trade tab to answer.";
        log("ally",msg); notify(msg,"ally","important");
      }
    }
    if(t.offer&&((state.tick||0)>t.offer.until||!alive(t.offer.from)||atWar(t.offer.from,state.player))) t.offer=null;
    if(state.tab==="trade") renderPanel(true);
  }
  if(typeof gameTick==="function"){
    const _gt=gameTick;
    gameTick=function(){ const r=_gt.apply(this,arguments); try{ monthTrade(); }catch(e){ console.warn("trade",e); } return r; };
  }


  /* ---- Direct swaps: credits / steel / oil for another nation's goods ---- */
  const GOODS=["credits","steel","oil"];
  const unitVal=g=>g==="credits"?1:T().price[g];
  function stock(n,g){ return g==="credits"?(n.money||0):(n[g]||0); }
  function addStock(n,g,v){ if(g==="credits") n.money=(n.money||0)+v; else n[g]=Math.max(0,Math.min(9999,(n[g]||0)+v)); }
  function needMul(n,g){ if(g==="credits") return (n.money||0)<monthlyIncome(n)*3?1.3:1; const st=n[g]||0; return st<15?1.6:st<50?1.25:st>300?0.7:1; }
  function swapVerdict(aiId,give,gq,get,gq2){
    // give/gq = what the player gives, get/gq2 = what the player asks for
    const A=nations[aiId], P=nations[state.player];
    if(!A||!A.alive) return {ok:false,why:"That country is gone."};
    if(atWar(aiId,state.player)) return {ok:false,why:"You can't trade with an enemy."};
    if(give===get) return {ok:false,why:"Pick two different goods."};
    if(!(gq>0)||!(gq2>0)) return {ok:false,why:gq2>0?"Offer an amount above zero.":nations[aiId].name+" has none of that to spare. Ask for something else."};
    if(stock(P,give)<gq) return {ok:false,why:"You don't have "+fmt(gq)+" "+give+"."};
    if(stock(A,get)<gq2) return {ok:false,why:A.name+" only has "+fmt(stock(A,get))+" "+get+"."};
    if(get!=="credits" && stock(A,get)-gq2<10) return {ok:false,why:A.name+" can't spare that much "+get+"."};
    if(rel(aiId,state.player)<-30) return {ok:false,why:A.name+" won't deal with you while relations are this bad."};
    const valIn=gq*unitVal(give)*needMul(A,give);
    const valOut=gq2*unitVal(get)*(get==="credits"?1:Math.max(1,needMul(A,get)));
    const want=1.12-rel(aiId,state.player)/300+(P.sanction>0?0.3:0);
    return {ok:valIn>=valOut*want, ratio:valIn/(valOut*want), why:A.name+" wants a better deal. Offer more or ask for less."};
  }
  function doSwap(aiId,give,gq,get,gq2){
    const v=swapVerdict(aiId,give,gq,get,gq2);
    if(!v.ok){ feedback(v.why,"war",true); T().lastSwap={ok:false,msg:v.why}; renderPanel(true); return; }
    const A=nations[aiId], P=nations[state.player];
    addStock(P,give,-gq); addStock(A,give,gq); addStock(A,get,-gq2); addStock(P,get,gq2);
    addRel(aiId,state.player,2);
    const msg="You traded "+fmt(gq)+" "+give+" to "+A.name+" for "+fmt(gq2)+" "+get+".";
    log("ally",msg); T().lastSwap={ok:true,msg};
    try{ SFX.ally(); }catch(e){}
    if(typeof refreshHUD==="function") refreshHUD();
    renderPanel(true);
  }
  function openTradeWith(id){
    if(T().partner!==id){ T().form=null; T().lastSwap=null; }
    T().partner=id; state.tab="trade";
    document.querySelectorAll("#tabs button").forEach(x=>x.classList.toggle("on",x.dataset.t==="trade"));
    renderPanel(true);
  }
  function swapHtml(P){
    const t=T(); let pid=t.partner;
    if(pid==null||!alive(pid)||pid===P.id) pid=(state.selected>=0&&state.selected!==P.id&&alive(state.selected))?state.selected:null;
    if(pid==null) return `<div class="res"><h4>Swap goods</h4><div class="empty">Click a country on the map, or press Trade on its Diplo page, to swap goods with it.</div></div>`;
    const o=nations[pid], f=t.form||{give:"credits",gq:1000,get:"steel",gq2:15};
    const spare=g=>g==="credits"?Math.floor(o.money||0):Math.max(0,Math.floor((o[g]||0)-10));
    if(f.gq2>spare(f.get)) f.gq2=spare(f.get);
    if(!t.form){ f.gq=Math.max(1,Math.ceil(f.gq2*unitVal(f.get)*Math.max(1,needMul(o,f.get))*(1.15-rel(pid,state.player)/300)/(unitVal(f.give)*needMul(o,f.give)))); t.form=f; }
    const opt=(sel)=>GOODS.map(g=>`<option value="${g}"${g===sel?" selected":""}>${g}</option>`).join("");
    const v=swapVerdict(pid,f.give,f.gq,f.get,f.gq2);
    const none=f.gq2<=0?`<span style="color:var(--red)">${o.name} has no ${f.get} to spare. Ask for something else.</span>`:null;
    const hint=none?none:v.ok?`<span style="color:var(--green)">${o.name} would likely accept.</span>`:`<span style="color:var(--red)">${v.why}</span>`;
    return `<div class="res"><h4>Swap goods with ${o.name}</h4>
      <div class="small" style="margin-bottom:6px">They have ${fmt(o.money||0)} cr, ${Math.floor(o.steel||0)} steel and ${Math.floor(o.oil||0)} oil. They pay more for what they're short on. Relations ${Math.round(rel(P.id,pid))}.</div>
      <div class="row" style="align-items:center;gap:6px;flex-wrap:wrap"><span>You give</span><input id="swGq" type="number" min="1" value="${f.gq}" style="width:80px"><select id="swGive">${opt(f.give)}</select>
      <span>for</span><input id="swGq2" type="number" min="1" value="${f.gq2}" style="width:80px"><select id="swGet">${opt(f.get)}</select></div>
      <div class="small" style="margin:6px 0">${hint}</div>
      <div class="row"><button class="btn green" id="swGo">Offer swap</button><button class="btn" id="swFair">Fair price</button></div>
      ${t.lastSwap?`<div style="margin-top:8px;padding:6px 8px;border-radius:6px;font-weight:600;background:${t.lastSwap.ok?"rgba(60,160,90,.25)":"rgba(200,60,60,.28)"}">${t.lastSwap.ok?"✓ ":"✗ "}${t.lastSwap.msg}</div>`:""}</div>`;
  }
  function bindSwap(P){
    const t=T(); const pid=t.partner!=null&&alive(t.partner)&&t.partner!==P.id?t.partner:(state.selected>=0&&state.selected!==P.id?state.selected:null);
    if(pid==null||!document.getElementById("swGo")) return;
    const read=()=>({give:$("swGive").value,gq:Math.max(0,Math.floor(+$("swGq").value||0)),get:$("swGet").value,gq2:Math.max(0,Math.floor(+$("swGq2").value||0))});
    ["swGive","swGet","swGq","swGq2"].forEach(id=>{const el=$(id); if(el) el.onchange=()=>{t.form=read(); t.lastSwap=null; renderPanel(true);};});
    $("swGo").onclick=()=>{const f=read(); t.form=f; doSwap(pid,f.give,f.gq,f.get,f.gq2);};
    $("swFair").onclick=()=>{const f=read(); const A=nations[pid];
      const sp=f.get==="credits"?Math.floor(A.money||0):Math.max(0,Math.floor((A[f.get]||0)-10)); if(f.gq2>sp) f.gq2=sp;
      if(f.gq2<=0){ t.form=f; t.lastSwap={ok:false,msg:A.name+" has no "+f.get+" to spare."}; renderPanel(true); return; }
      f.gq=Math.max(1,Math.ceil(f.gq2*unitVal(f.get)*Math.max(1,needMul(A,f.get))*(1.15-rel(pid,state.player)/300+(P.sanction>0?0.3:0))/(unitVal(f.give)*needMul(A,f.give))));
      t.form=f; t.lastSwap=null; renderPanel(true);};
  }
  if(typeof renderDiplo==="function"){
    const _rd=renderDiplo;
    renderDiplo=function(box,n){
      const r=_rd.apply(this,arguments);
      try{
        if(n&&state.player>=0&&n.id!==state.player&&n.alive&&!atWar(n.id,state.player)&&box){
          const d=document.createElement("div"); d.className="row"; d.style.marginTop="8px";
          d.innerHTML=`<button class="btn green" id="dipTrade" style="font-size:14px;padding:10px 14px">Trade with ${n.name}${hasPact(state.player,n.id)?" (agreement active)":""}</button>`;
          const head=box.querySelector(".head"); if(head&&head.nextSibling) box.insertBefore(d,head.nextSibling); else box.appendChild(d);
          d.querySelector("#dipTrade").onclick=()=>openTradeWith(n.id);
        }
      }catch(e){console.warn("diplo trade",e);}
      return r;
    };
  }

  /* ---- Trade tab UI ---- */
  function renderTrade(box){
    const P=nations[state.player];
    if(!P||state.player<0){ box.innerHTML=`<div class="empty">Pick a country to start trading.</div>`; return; }
    const t=T(), mine=dealsOf(P.id);
    const total=mine.reduce((s,d)=>s+pactBonus(P.id,partnerOf(d,P.id)),0);
    let h=`<div class="head"><div class="flag" style="background:${P.color}"></div><div><h2>Trade</h2><div class="sub">${mine.length}/${MAX_PACTS_P} agreements · ${fmtDelta(total)} cr/month</div></div></div>`;
    if(t.offer&&t.offer.from!=null&&alive(t.offer.from)){
      const o=nations[t.offer.from];
      h+=`<div class="res"><h4>${o.name} offers a trade agreement</h4><div class="small">About ${fmtDelta(pactBonus(P.id,o.id))} cr a month for ${PACT_MONTHS} months, with no signing fee.</div><div class="row"><button class="btn green" id="trAcc">Accept</button><button class="btn" id="trRef">Decline</button></div></div>`;
    }
    h+=swapHtml(P);
    h+=`<div class="res"><h4>Market</h4><div class="small" style="margin-bottom:6px">Buy steel and oil for tanks, planes and ships, or sell what you don't need. Big orders move the price.${P.sanction>0?" <b>Sanctions make trading much worse.</b>":""}</div>`;
    for(const r of ["steel","oil"]){
      h+=`<div class="item" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap"><b style="min-width:84px;text-transform:capitalize">${r} ${Math.floor(P[r]||0)}</b><span class="small" style="min-width:120px">buy ${priceOf(r,"buy")} · sell ${priceOf(r,"sell")}</span>
        <button class="btn" data-tr="${r}|5|buy" style="flex:0 0 auto;min-width:0">Buy 5</button><button class="btn" data-tr="${r}|25|buy" style="flex:0 0 auto;min-width:0">Buy 25</button>
        <button class="btn" data-tr="${r}|5|sell" style="flex:0 0 auto;min-width:0">Sell 5</button><button class="btn" data-tr="${r}|25|sell" style="flex:0 0 auto;min-width:0">Sell 25</button></div>`;
    }
    h+=`</div><div class="res"><h4>Your trade agreements</h4>`;
    h+=mine.length?mine.map(d=>{const o=nations[partnerOf(d,P.id)];return `<div class="item" style="display:flex;align-items:center;gap:6px"><span class="dot" style="background:${o.color}"></span><span style="flex:1">${o.name}</span><span class="small">${fmtDelta(pactBonus(P.id,o.id))}/mo · ${d.left} mo left</span><button class="btn" data-trx="${d.id}" style="flex:0 0 auto;min-width:0">Cancel</button></div>`;}).join(""):`<div class="empty">No agreements yet. Sign one below for steady extra income.</div>`;
    h+=`</div><div class="res"><h4>Propose an agreement</h4><div class="small" style="margin-bottom:6px">Each one adds income to both countries for ${PACT_MONTHS} months and improves relations. Bigger economies pay more. Friendly countries say yes more often.</div>`;
    const cool=t.cool||{};
    const pool=[...new Set([...(state.selected>=0&&state.selected!==P.id?[state.selected]:[]),...neighNats(P.id),...nations.filter(n=>n.alive).sort((x,y)=>(y.gdp||0)-(x.gdp||0)).slice(0,30).map(n=>n.id)])]
      .filter(id=>id!==P.id&&alive(id)&&!hasPact(P.id,id)&&!atWar(P.id,id)).slice(0,14);
    h+=pool.map(id=>{const o=nations[id],err=canPact(P.id,id),cd=(cool[id]||0)>(state.tick||0),r=Math.round(rel(P.id,id));
      return `<div class="item" style="display:flex;align-items:center;gap:6px"><span class="dot" style="background:${o.color}"></span><span style="flex:1">${o.name} <span class="small">(relations ${r>0?"+":""}${r})</span></span><span class="small">${fmtDelta(pactBonus(P.id,id))}/mo · fee ${fmt(signFee(P.id,id))}</span><button class="btn${err||cd?"":" green"}" data-trp="${id}" ${err||cd?`disabled title="${cd?"They just said no. Try again in a few months.":err}"`:""} style="flex:0 0 auto;min-width:0">Propose</button></div>`;}).join("")||`<div class="empty">No partners available right now.</div>`;
    h+=`</div>`;
    box.innerHTML=h;
    box.querySelectorAll("[data-tr]").forEach(b=>b.onclick=()=>{const [r,q,s]=b.dataset.tr.split("|");trade(r,+q,s);});
    box.querySelectorAll("[data-trp]").forEach(b=>b.onclick=()=>proposePact(+b.dataset.trp));
    box.querySelectorAll("[data-trx]").forEach(b=>b.onclick=()=>{const d=T().deals.find(x=>x.id===+b.dataset.trx); if(d){ addRel(d.a,d.b,-10); endPact(d,"was cancelled"); renderPanel(true);} });
    bindSwap(P);
    const acc=document.getElementById("trAcc"), ref=document.getElementById("trRef");
    if(acc) acc.onclick=()=>{const o=t.offer.from; t.offer=null; const e=canPact(P.id,o); if(e) feedback(e,"war",true); else signPact(P.id,o); renderPanel(true);};
    if(ref) ref.onclick=()=>{addRel(P.id,t.offer.from,-3); t.offer=null; renderPanel(true);};
  }
  if(typeof renderPanel==="function"){
    const _rp=renderPanel;
    renderPanel=function(force){
      if(state.tab==="trade"){ const box=$("pbody"); if(box){ renderTrade(box); return; } }
      return _rp(force);
    };
  }
  // Tab button, right after Diplo
  function addTab(){
    const tabs=document.getElementById("tabs"); if(!tabs||tabs.querySelector('[data-t="trade"]')) return;
    const b=document.createElement("button"); b.dataset.t="trade"; b.textContent="Trade";
    const diplo=tabs.querySelector('[data-t="diplo"]');
    if(diplo&&diplo.nextSibling) tabs.insertBefore(b,diplo.nextSibling); else tabs.appendChild(b);
    b.onclick=()=>{state.tab="trade";tabs.querySelectorAll("button").forEach(x=>x.classList.toggle("on",x===b));renderPanel(true);};
  }
  addTab();

  /* ---- Save / load / new game ---- */
  if(typeof snapshot==="function"){
    const _s=snapshot;
    snapshot=function(){ const s=_s.apply(this,arguments); if(s) s.tradeSt=JSON.parse(JSON.stringify(T())); return s; };
  }
  if(typeof applySnap==="function"){
    const _a=applySnap;
    applySnap=function(s){ const r=_a.apply(this,arguments); state.tradeSt=(s&&s.tradeSt)||null; T(); return r; };
  }
  if(typeof newCampaign==="function"){
    const _n=newCampaign;
    newCampaign=function(){ state.tradeSt=null; return _n.apply(this,arguments); };
  }
  const C=window.CROWNFALL||(window.CROWNFALL={});
  C.trade={state:T, propose:proposePact, market:trade, bonus:pactBonus, swap:doSwap, verdict:swapVerdict, open:openTradeWith};
})();


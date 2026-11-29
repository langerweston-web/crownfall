/* ===== action_ops (logic): action turns. Everyone takes a turn and does ONE thing.
   Your turn: one action (attack or move an army one province, or recruit), or End Turn to pass.
   Then each AI country at war with you takes one action you can watch. Then a month passes.
   Battles resolve instantly when someone attacks: real losses, no hidden fighting between turns.
   Hooks for UI (optional, define them anywhere):
     window.CF_onTurnStart(nationId)
     window.CF_onAction({nation, nationName, kind:"attack"|"move"|"recruit"|"hold", from, to, result})
       result for attacks: {win, captured, atkLoss, defLoss, defender, defenderName} ===== */
(function(){
  const isMP=()=>(typeof mpActive==="function"&&mpActive())||(typeof MP!=="undefined"&&MP&&MP.mode&&MP.mode!=="hotseat");
  const on=()=>state&&state.turnMode!==false&&!isMP()&&state.phase==="play";
  const A=state._act={phase:"player",actor:-1,done:false};
  function act(){ if(!state._act)state._act={phase:"player",actor:-1,done:false}; return state._act; }
  const gdpOf=n=>Math.max(1,(n&&(n.gdp||n.baseGdp))||1);
  const human=id=>id===state.player||(typeof mpIsHuman==="function"&&mpIsHuman(id));
  const nm=id=>(nations[id]&&nations[id].name)||"?";
  const fm=v=>typeof fmt==="function"?fmt(Math.round(v)):String(Math.round(v));
  function hook(name,arg){ try{ if(typeof window[name]==="function") window[name](arg); }catch(e){ console.warn(name,e); } }
  function emit(o){ o.nationName=nm(o.nation); hook("CF_onAction",o); }

  // ---- starting armies scale with country size (AI used to start with no troops at all) ----
  function seedAI(){
    for(const n of nations){
      if(!n.alive||human(n.id))continue;
      if(unitsOf(n.id).length)continue;
      n.army=Math.round(clamp(gdpOf(n)*0.55,1500,45000));
      if(typeof seedUnits==="function") seedUnits(n);
    }
  }
  const _sa=startAs;
  startAs=function(){ const r=_sa.apply(this,arguments); try{ seedAI(); const a=act(); a.phase="player"; a.done=false; a.actor=-1; }catch(e){ console.warn(e); } return r; };

  // ---- player's war is decided by actions only: no hidden monthly fighting against the player ----
  const _aw=atWar;
  atWar=function(a,b){ if(state&&state._noPW&&(a===state.player||b===state.player))return false; return _aw(a,b); };
  const _tfb=tickFieldBattles;
  tickFieldBattles=function(){ if(!on())return _tfb.apply(this,arguments); state._noPW=true; try{ return _tfb.apply(this,arguments); } finally{ state._noPW=false; } };
  const _afr=autoFrontFor;
  autoFrontFor=function(n){
    if(!on())return _afr.apply(this,arguments);
    if(n&&n.id===state.player)return;
    state._noPW=true; try{ return _afr.apply(this,arguments); } finally{ state._noPW=false; }
  };
  function freezePlayerWar(){
    const P=state.player;
    for(const u of (state.units||[])){
      const tp=provinces[u.dest];
      if(u.owner===P || (tp&&tp.owner===P) || (provinces[u.assault]&&provinces[u.assault].owner===P)){
        u.dest=-1; u.wps=null; u.route=null; u.assault=-1;
      }
    }
  }

  // ---- unit slide animation (works while paused) ----
  const anims=[];
  function slide(u,pid){
    const p=provinces[pid]; if(!p)return;
    const x0=u.ax!=null?u.ax:p.cx, y0=u.ay!=null?u.ay:p.cy;
    anims.push({u,x0,y0,x1:p.cx,y1:p.cy,t0:performance.now()});
    u.tx=p.cx; u.ty=p.cy; u.facing=Math.atan2(p.cy-y0,p.cx-x0);
    kick();
  }
  // runs only while something is sliding, then stops
  let looping=false;
  function kick(){ if(!looping){ looping=true; requestAnimationFrame(loop); } }
  function loop(){
    const now=performance.now();
    for(let i=anims.length-1;i>=0;i--){
      const a=anims[i], t=Math.min(1,(now-a.t0)/650), e=t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2;
      a.u.ax=a.x0+(a.x1-a.x0)*e; a.u.ay=a.y0+(a.y1-a.y0)*e;
      if(t>=1)anims.splice(i,1);
    }
    if(anims.length)requestAnimationFrame(loop); else looping=false;
  }
  // ---- combat model (one place, shared by fight, estimate and the odds preview so they always agree) ----
  // Luck: each side's strength is multiplied by exp(N(0,1)*SIG/sqrt2), so the attacker wins with chance
  // Phi(ln(attack/defense)/SIG). With SIG=0.6 and dug-in x1.1: equal armies -> defender holds ~56-65%,
  // (more on home soil, where the levy helps), a 2:1 attack wins ~78-84%, 3:1 ~92%, and only ~5:1 or more is a sure thing.
  const SIG=0.6, DIG=1.1;
  const tut=()=>!!state.tutorial;
  const gauss=()=>{ let u=0,v=0; while(!u)u=Math.random(); while(!v)v=Math.random(); return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v); };
  const luck=()=>tut()?0.8+Math.random()*0.4:Math.exp(gauss()*SIG/Math.SQRT2);
  function phi(z){ const t=1/(1+0.2316419*Math.abs(z)), d=0.3989422804*Math.exp(-z*z/2);
    const p=d*t*(0.3193815+t*(-0.3565638+t*(1.781478+t*(-1.821256+t*1.330274)))); return z>0?1-p:p; }
  // tutorial: the old +-20% uniform roll on both sides (exact closed form)
  function uniChance(r){ if(r<=0)return 0; const lo=0.8,hi=1.2; if(r*lo>=hi)return 1; if(r*hi<=lo)return 0;
    // P(r*X>Y), X,Y ~ U(lo,hi): area of {r x > y} in the square, by integrating over x
    const N=200; let s=0; for(let i=0;i<N;i++){ const x=lo+(i+0.5)*(hi-lo)/N; s+=clamp((r*x-lo)/(hi-lo),0,1); } return s/N; }
  const winChance=r=>tut()?uniChance(r):(r>0?phi(Math.log(r)/SIG):0);
  // Dug in: troops that have held a region through one full turn of the other side. Counted in half-rounds
  // (your phase, then the AI phase) so it is fair both ways: whoever moves gives the other side exactly one
  // chance to hit them before they dig in.
  const stamp=()=>(state._rnd||0)*2+(act().phase==="ai"?1:0);
  // Regrouping: troops that just took a region, or were just driven out of one, sit out their side's next attack
  // (they can still move and defend).
  // This slows the tempo, so the other side gets a turn to answer and fronts stop flipping every turn.
  const resting=u=>!tut()&&u._cap!==undefined&&stamp()-u._cap<=2;
  function digMul(u){ return (!tut()&&(u._arr===undefined||stamp()-u._arr>=2))?DIG:1; }
  function moveUnitsTo(us,pid){ for(const u of us){ u._arr=stamp(); u.fromPid=u.pid; u.pid=pid; u.dest=-1; u.wps=null; u.route=null; slide(u,pid); } }
  // national levy: a country's own regions are never truly empty. Reservists scale with its economy and army,
  // spread over its home regions. Occupied land gets no levy and only half the local militia.
  let levyMemo={key:"",v:{}}, capCount=0;
  function homeCount(nid){ let c=0; for(const p of provinces) if(p.owner===nid&&(p.nid===undefined||p.nid===nid))c++; return c; }
  function levyMen(n){
    if(!n)return 0;
    const memo=levyMemo;
    const key=(state._rnd||0)+":"+(state.tick||0)+":"+capCount;
    if(memo.key!==key){ memo.key=key; memo.v={}; }
    if(memo.v[n.id]!==undefined)return memo.v[n.id];
    const pool=gdpOf(n)*0.12+Math.max(0,n.army||0)*0.08;
    const h=Math.max(1,homeCount(n.id));
    return memo.v[n.id]=clamp(pool/Math.sqrt(Math.max(1,h/4)),300,6000);
  }
  // Reservists: an attack on a home region with no army calls up reservists in proportion to the attack (22% of
  // the attacking men), from a national pool (40% of GDP + 15% of the army) that is used up by losses and refills 12%
  // a round. So walking into an empty home region is never a free grab, but a country that keeps losing runs out.
  const CALL=0.22;
  function reservePool(n){ return n?clamp(gdpOf(n)*0.4+Math.max(0,n.army||0)*0.15,2000,40000):0; }
  function reserveLeft(n){ return n?Math.max(0,reservePool(n)-(n._resUsed||0)):0; }
  function defenseOf(dp,us){
    const defN=nations[dp.owner];
    const defs=unitsAt(dp.id).filter(u=>u.owner===dp.owner||allied(u.owner,dp.owner));
    const tech=(defN&&defN.tech)||1;
    let militia=Math.sqrt(Math.max(1000,dp.pop||0))*1.05*(dp.dev||1)*0.62*0.5*tech; // militia halved: it was beating equal armies
    const home=dp.nid===undefined||dp.nid===dp.owner;
    const troops=defs.some(u=>u.str>0);
    let levy=0;
    let callup=0;
    if(home&&!tut()){ levy=levyMen(defN)*Math.max(0.6,tech)*DIG; if(troops)levy*=0.25; // with an army there the levy is a top-up, not the main defense
      else if(us&&us.length){ const am=us.reduce((s,u)=>s+(u.type!=="air"?u.str:0),0); callup=Math.min(am*CALL,reserveLeft(defN));
        const cl=callup*Math.max(0.6,tech)*DIG; if(cl>levy)levy=cl; else callup=0; } }
    else if(!home) militia*=0.5; // locals barely fight for an occupier
    if(troops)militia*=0.35; // militia matters most when a province is empty
    return {defs,militia:militia+levy,levy,home,callup};
  }
  // forts and terrain still help, but half as much as in real-time battles
  // a nation's own capital is its best-defended region (walls, depots, the government's last reserves)
  const CAPMUL=1.2;
  function softMod(dp){ const m=defModOf(dp,false)||1; const cap=(!tut()&&dp.capital&&(dp.nid===undefined||dp.nid===dp.owner))?CAPMUL:1; return (1+(m-1)*0.5)*cap; }
  // attack and defense before luck, exactly as fight() uses them
  // a home region that was just liberated (retaken from an occupier) holds x1.15 for the next 3 half-turns
  const RETAKE=1.25;
  const fresh=dp=>!tut()&&dp._capAt!==undefined&&dp._prevOwner!==undefined&&(dp.nid===undefined||dp.nid===dp.owner)&&stamp()-dp._capAt<=3;
  // recapture cooldown: the side that just lost a region can not hit it back for one full round (its next turn and the one after are covered: 3 half-turns)
  const cooling=(attId,dp)=>!tut()&&dp._capAt!==undefined&&dp._prevOwner===attId&&stamp()-dp._capAt<=3;
  const coolTurns=dp=>Math.floor(Math.max(0,3-(stamp()-dp._capAt))/2)+1;
  function powers(us,dp){
    const {defs,militia,levy,callup}=defenseOf(dp,us);
    const dT=defs.length?dominantType(defs):"rifle", aT=dominantType(us);
    let a=0,d=militia; for(const u of us)a+=unitPower(u,dT,true); for(const u of defs)d+=unitPower(u,aT,false)*digMul(u);
    const mod=softMod(dp)*(fresh(dp)?RETAKE:1); d*=mod;
    if(typeof combinedArmsMul==="function"){ try{ const cm=combinedArmsMul(us,defs); a*=cm.atk; d*=cm.def; }catch(e){} }
    return {a,d,defs,militia,levy,mod,callup};
  }
  function estimate(us,dp){ const w=powers(us,dp); return w.a/(w.d+1); }
  // Garrisons. Whenever troops leave a front-line region (to attack OR to move), part of them stays behind, so
  // a captured front region is never left empty and a counter-attack has to beat real troops.
  // Captured (occupied) land keeps 30%, home land 25% (it also has the levy), 40% when another enemy army stands next to it; at least 1,000 men while the stack can spare it.
  const isFront=(nid,p,except)=>moveAdj(p).some(j=>{const q=provinces[j]; return !!(q&&j!==except&&q.owner>=0&&q.owner!==nid&&_aw(nid,q.owner));});
  // an enemy army right next door (other than the one being attacked): keep 40%, enough to make a raid costly
  const foeArmyNear=(nid,p,except)=>moveAdj(p).some(j=>{ if(j===except)return false; const q=provinces[j]; if(!q||q.owner<0||q.owner===nid||!_aw(nid,q.owner))return false;
    return unitsAt(j).some(u=>u.owner===q.owner&&u.type!=="air"&&u.str>=500); });
  function garrisonWant(nid,p,tot,except){
    const occ=p.nid!==undefined&&p.nid!==nid;
    return Math.min(tot*0.5,Math.max(1000,tot*(foeArmyNear(nid,p,except)?0.4:occ?0.3:0.25)));
  }
  function leaveGarrison(nid,mv,pid){
    if(tut())return;
    const from={}; for(const u of mv)(from[u.pid]=from[u.pid]||[]).push(u);
    for(const k in from){
      const fp=provinces[k]; if(!fp||fp.owner!==nid||+k===pid)continue;
      if(!isFront(nid,fp,pid))continue;
      const tot=from[k].reduce((s,u)=>s+u.str,0); if(tot<800)continue;
      const stay=unitsAt(+k,nid).filter(u=>!mv.includes(u)&&u.type!=="air").reduce((s,u)=>s+u.str,0);
      const keep=garrisonWant(nid,fp,tot,pid)-stay; if(keep<200)continue;
      for(const u of from[k]) u.str-=keep*u.str/tot;
      const big=from[k].reduce((a,b)=>b.str>a.str?b:a);
      const g=spawnUnit(nid,+k,keep,big.type,{manual:big.manual,supplied:big.supplied!==false});
      if(g){ g._arr=big._arr; g._gar=1; }
    }
  }
  // end of round: a captured region that has become front-line since its stack moved on gets a garrison
  // from a stack next to it (troops move, none are created)
  function fillGaps(nid){
    if(tut())return;
    const mineP=provinces.filter(p=>p&&p.owner===nid&&p.nid!==undefined&&p.nid!==nid); // only captured land is filled
    if(!mineP.length)return;
    for(const p of mineP){
      if(p.owner!==nid||p.nid===undefined||p.nid===nid)continue;
      if(unitsAt(p.id,nid).some(u=>u.type!=="air"))continue;
      if(!isFront(nid,p,-1))continue;
      let src=null,sz=0;
      for(const j of moveAdj(p,nid)){ const q=provinces[j]; if(!q||q.owner!==nid)continue;
        const t=unitsAt(j,nid).filter(u=>u.type!=="air"); const s2=t.reduce((s,u)=>s+u.str,0); if(s2>sz){sz=s2;src=t;} }
      if(!src||sz<3000)continue;
      const keep=Math.min(sz*0.2,Math.max(1000,sz*0.12));
      for(const u of src) u.str-=keep*u.str/sz;
      const big=src.reduce((a,b)=>b.str>a.str?b:a);
      const g=spawnUnit(nid,p.id,keep,big.type,{manual:big.manual,supplied:big.supplied!==false});
      if(g){ g._arr=stamp(); g._gar=1; }
    }
    // captured rear regions: a small garrison from a neighbouring stack; a front-line stack only gives if it is big, and each stack gives once
    const gave=new Set();
    for(const p of mineP){
      if(p.owner!==nid||p.nid===undefined||p.nid===nid)continue;
      if(unitsAt(p.id,nid).some(u=>u.type!=="air"))continue;
      let src=null,sz=0,sk=-1;
      for(const j of moveAdj(p,nid)){ const q=provinces[j]; if(!q||q.owner!==nid||gave.has(j))continue;
        const t=unitsAt(j,nid).filter(u=>u.type!=="air"); const s2=t.reduce((s,u)=>s+u.str,0);
        if(s2<(isFront(nid,q,-1)?8000:2500))continue; if(s2>sz){sz=s2;src=t;sk=j;} }
      if(!src)continue;
      const keep=Math.min(sz*0.1,Math.max(600,sz*0.06)); gave.add(sk);
      for(const u of src) u.str-=keep*u.str/sz;
      const big=src.reduce((a,b)=>b.str>a.str?b:a);
      const g=spawnUnit(nid,p.id,keep,big.type,{manual:big.manual,supplied:big.supplied!==false});
      if(g){ g._arr=stamp(); g._gar=1; }
    }
    if(typeof recountArmy==="function"&&nations[nid])recountArmy(nations[nid]);
  }
  // After a capture, beaten troops must actually leave. The real-time retreat walks them out, but turn mode freezes
  // player moves, so they used to stay stuck inside the lost region. Move them now to a neighbouring region their
  // side still holds (the one with the most friendly troops); with nowhere to go they are lost.
  function evacuate(dp,attId){
    for(const u of unitsAt(dp.id)){
      if(u.owner===attId||allied(u.owner,attId)||u.type==="air")continue;
      let best=-1,bs=-1;
      for(const j of moveAdj(dp,u.owner)){ const q=provinces[j]; if(!q||(q.owner!==u.owner&&!allied(u.owner,q.owner)))continue;
        const f=unitsAt(j,u.owner).reduce((s,v)=>s+v.str,0); if(f>bs){bs=f;best=j;} }
      if(best<0){ u.str=0; continue; }
      u.dest=-1; u.wps=null; u.route=null; u.assault=-1; u.fromPid=u.pid; u.pid=best; u._arr=stamp(); slide(u,best);
    }
  }
  function fight(attId,us,pid){
    const dp=provinces[pid], att=nations[attId], defN=nations[dp.owner];
    const pw=powers(us,dp), defs=pw.defs;
    let atk=pw.a*luck(), def=pw.d*luck();
    const share=atk/(atk+def+1);
    let aL=0,dL=0;
    for(const u of us){ const l=u.str*0.32*(1-share); u.str=Math.max(0,u.str-l); aL+=l; }
    for(const u of defs){ const l=u.str*0.38*share; u.str=Math.max(0,u.str-l); dL+=l; }
    const win=atk>def;
    if(attId===state.player&&defN) defN._pwLoss=(defN._pwLoss||0)+dL;
    else if(defN&&defN.id===state.player&&att) att._pwLoss=(att._pwLoss||0)+aL;
    let resL=0; if(pw.callup>0&&defN){ resL=pw.callup*(0.38*share+(win?0.25:0)); defN._resUsed=(defN._resUsed||0)+resL; dL+=resL; }
    let captured=false;
    if(!win&&dp._aw) delete dp._aw[String(attId)]; // a capital's "one more win" is lost when the next attack fails
    if(win){
      const last=nProvs(dp.owner).length<=1&&!state.tutorial; // tutorial: one win takes it
      dp._aw=dp._aw||{}; const k=String(attId); dp._aw[k]=(dp._aw[k]||0)+1;
      if(!last||dp._aw[k]>=2){
        dp._aw={}; capCount++;
        state._actCap=true;
        try{ retreatDefenders(dp,defN,att); applyCap(dp,att,defN,false); } finally{ state._actCap=false; }
        captured=dp.owner===attId;
        if(captured){ dp._capAt=stamp(); dp._prevOwner=defN.id; evacuate(dp,attId); const st=stamp(); for(const u of defs) if(u.str>0)u._cap=st; } // beaten troops regroup too
        if(captured){ const mv=us.filter(u=>u.str>0); leaveGarrison(attId,mv,pid); moveUnitsTo(mv,pid); const st=stamp(); for(const u of mv)u._cap=st; }
      } else {
        for(const u of defs)u.str*=0.8;
      }
    }
    if(typeof spawnBattleFX==="function"){ try{ spawnBattleFX(dp,share>0.6); }catch(e){} }
    for(const n of [att,defN]) if(n&&typeof recountArmy==="function")recountArmy(n);
    const res={win,won:win,captured,atkLoss:Math.round(aL),defLoss:Math.round(dL),reservistLoss:Math.round(resL),defender:defN.id,defenderName:defN.name,odds:Math.round(winChance(pw.a/pw.d)*100)};
    const txt=att.name+" attacked "+dp.name+" ("+defN.name+"): "+(captured?"captured it":win?"broke through, one more win takes it":"pushed back")+". Losses "+fm(aL)+" vs "+fm(dL)+(resL>0?" (incl. "+fm(resL)+" reservists)":"")+".";
    res.text=captured?"captured it":win?"won, 1 more to take it":"lost";
    log("war",txt);
    if(attId===state.player||defN.id===state.player) notify(txt,"war",defN.id===state.player&&captured?"important":"info");
    if(typeof checkFallen==="function")checkFallen();
    if(captured&&typeof bumpMap==="function")bumpMap(); // only redraw the map when a border actually changed
    return res;
  }


  // odds preview for the UI: CROWNFALL.attackOdds(unitIds, provinceId)
  function oddsFor(ids,pid){
    const dp=provinces[pid]; if(!dp)return null;
    const P=state.player;
    // accepts (fromProvinceId, toProvinceId) or (unitIds, toProvinceId)
    const list=typeof ids==="number"?unitsOf(P).filter(u=>u.pid===ids).map(u=>u.id):(ids||[]);
    const all=list.map(unitById).filter(u=>u&&u.str>0&&u.type!=="air");
    if(!all.length)return null;
    const us=all.filter(u=>!resting(u));
    if(!us.length) return {chance:0,resting:true,att:0,def:0,attack:0,defense:0,atkMen:Math.round(all.reduce((s,u)=>s+u.str,0)),defMen:0,militia:0,fortMul:1,needsTwoWins:false,
      label:"regrouping",text:"These troops just took a region and are regrouping: they can attack again next turn."};
    if(cooling(P,dp)) return {chance:0,cooldown:true,resting:true,att:0,def:0,attack:0,defense:0,atkMen:Math.round(us.reduce((s,u)=>s+u.str,0)),defMen:0,militia:0,fortMul:1,needsTwoWins:false,
      label:"just lost",text:dp.name+" just changed hands: you can try to retake it in "+coolTurns(dp)+(coolTurns(dp)>1?" turns.":" turn.")};
    const {a,d,defs,militia,mod,levy,callup}=powers(us,dp);
    // exact win chance for fight()'s luck roll (no sampling noise); shows 100 only when it really is >=99.5%
    let chance;
    if(tut()){ let w=0; const N=400; for(let i=0;i<N;i++){ if(a*(0.8+Math.random()*0.4)>d*(0.8+Math.random()*0.4))w++; } chance=Math.round(w/N*100); } // tutorial: same preview as before
    else chance=Math.round(winChance(a/d)*100);
    const atkMen=us.reduce((s,u)=>s+u.str,0), defMen=defs.reduce((s,u)=>s+u.str,0);
    const last=nProvs(dp.owner).length<=1&&!state.tutorial;
    return {chance,att:Math.round(a),def:Math.round(d),attack:Math.round(a),defense:Math.round(d),atkMen:Math.round(atkMen),defMen:Math.round(defMen),militia:Math.round(militia),levy:Math.round(levy||0),reservists:Math.round(callup||0),fortMul:+mod.toFixed(2),needsTwoWins:last,
      label:chance>=70?"likely win":chance>=40?"even fight":chance>=15?"risky":"likely loss",
      text:"Attack "+fm(a)+" vs defense "+fm(d)+" ("+fm(defMen)+" troops + militia"+(callup>0?" + "+fm(callup)+" reservists":levy>0?" + reserves":"")+(mod>1.05?", fort x"+mod.toFixed(1):"")+"): "+chance+"% to win"+(last?", capital needs 2 wins":"")};
  }
  // ---- player's one action ----
  function playerTurn(){ const a=act(); return on()&&a.phase==="player"&&!a.done; }
  function blocked(){ feedback(act().phase==="ai"?"Wait: the other countries are taking their turns.":"You've used your action this turn.","war",true); return false; }
  const _om=orderMove;
  orderMove=function(ids,dest,manual){
    if(!on()||!manual)return _om.apply(this,arguments);
    if(!playerTurn())return blocked();
    const dp=provinces[dest]; if(!dp)return false;
    const P=state.player;
    const us=(ids||[]).map(unitById).filter(u=>u&&u.owner===P&&u.str>0&&u.type!=="air"&&u.pid!==dest);
    const adj=us.filter(u=>moveAdj(provinces[u.pid],P).includes(dest));
    if(!us.length)return false;
    if(!adj.length){ feedback("One province per turn: right-click a province next to your army.","war",true); return false; }
    const from=adj[0].pid;
    if(dp.owner!==P&&_aw(P,dp.owner)){
      if(cooling(P,dp)){ feedback(dp.name+" just changed hands: you can try to retake it in "+coolTurns(dp)+(coolTurns(dp)>1?" turns.":" turn."),"war",true); return false; }
      const ready=adj.filter(u=>!resting(u));
      if(!ready.length){ feedback("Those troops just took a region and are regrouping: they can attack again next turn. You can still move them, or attack with another army.","war",true); return false; }
      const res=fight(P,ready,dest);
      emit({nation:P,kind:"attack",from,to:dest,result:res});
    } else if(dp.owner===P||allied(P,dp.owner)||canEnterProv(P,dest)){
      if(dp.owner!==P&&!allied(P,dp.owner)&&!_aw(P,dp.owner)) return _om.apply(this,arguments);
      leaveGarrison(P,adj,dest); moveUnitsTo(adj.filter(u=>u.str>0),dest);
      feedback("Moved to "+dp.name+".","good",false);
      emit({nation:P,kind:"move",from,to:dest});
    } else { return _om.apply(this,arguments); }
    finishPlayer();
    return true;
  };
  const _bu=buyUnit;
  buyUnit=function(n,type,pid,silent){
    if(!on()||!n||n.id!==state.player||silent)return _bu.apply(this,arguments);
    if(!playerTurn())return blocked();
    const ok=_bu.apply(this,arguments);
    if(ok){ emit({nation:n.id,kind:"recruit",from:pid!=null?pid:-1,to:pid!=null?pid:-1}); finishPlayer(); }
    return ok;
  };
  // military / naval bases cost your action too
  if(typeof placeBase==="function"){
    const _pb=placeBase;
    placeBase=function(nid,pid,kind,silent,instant){
      if(!on()||nid!==state.player||silent||instant)return _pb.apply(this,arguments);
      if(!playerTurn())return (blocked(),null);
      const b=_pb.apply(this,arguments);
      if(b){ emit({nation:nid,kind:"build",from:pid,to:pid,result:{what:(b.kind==="nav"?"Naval":"Military")+" base",text:"founded a "+(b.kind==="nav"?"naval":"military")+" base"}}); finishPlayer(); }
      return b;
    };
  }
  if(typeof upgradeBase==="function"){
    const _ub=upgradeBase;
    upgradeBase=function(id,silent){
      const b=typeof baseById==="function"?baseById(id):null;
      if(!on()||silent||!b||b.owner!==state.player)return _ub.apply(this,arguments);
      if(!playerTurn())return blocked();
      const ok=_ub.apply(this,arguments);
      if(ok){ emit({nation:b.owner,kind:"build",from:b.pid,to:b.pid,result:{what:"Base upgrade",text:"upgraded a base to level "+b.pendingLevel}}); finishPlayer(); }
      return ok;
    };
  }
  // any building, fort or building upgrade costs your action too
  function gate(fname,ownerOf,label){
    let f; try{ f=eval(fname); }catch(e){ return; } if(typeof f!=="function")return;
    const w=function(){
      const own=ownerOf.apply(null,arguments), silent=arguments[label.silentIdx];
      if(!on()||own!==state.player||silent)return f.apply(this,arguments);
      if(!playerTurn()){ blocked(); return label.fail; }
      const r=f.apply(this,arguments);
      if(r){ const pid=label.pid.apply(null,arguments); emit({nation:own,kind:"build",from:pid,to:pid,result:{what:label.what(r,arguments),text:label.text(r,arguments)}}); finishPlayer(); }
      return r;
    };
    eval(fname+"=w");
  }
  const bname=k=>(typeof BUILDINGS!=="undefined"&&BUILDINGS[k]&&BUILDINGS[k].name)||k;
  const bld=id=>(state.buildings||[]).find(b=>b.id===id);
  gate("placeBuilding",(nid)=>nid,{silentIdx:3,fail:null,pid:(n,p)=>p,what:(r,a)=>bname(a[2]),text:(r,a)=>"began a "+bname(a[2])});
  gate("upgradeBuilding",(id)=>{const b=bld(id);return b?b.owner:-1;},{silentIdx:1,fail:false,pid:(id)=>{const b=bld(id);return b?b.pid:-1;},what:()=>"Upgrade",text:(r,a)=>{const b=bld(a[0]);return "upgraded a "+(b?bname(b.kind):"building");}});
  gate("buildFort",(pid,nid)=>nid,{silentIdx:99,fail:false,pid:(p)=>p,what:()=>"Fort",text:()=>"began fortifications"});
  function finishPlayer(){ const a=act(); a.done=true; refresh(); setTimeout(aiPhase,450); }

  // ---- AI turns ----
  function raise(n,p,want){
    const d=n._raise||(n._raise={t:state.tick,used:0});
    if(state.tick-d.t>=12){d.t=state.tick;d.used=0;}
    const cap=Math.max(3000,gdpOf(n)*0.6);
    const str=Math.round(Math.min(want,cap-d.used,Math.max(1500,gdpOf(n)*0.25),Math.max(0,(n.money||0)/0.03)+1500));
    if(str<500)return 0;
    spawnUnit(n.id,p.id,str,"rifle",{supplied:true}); d.used+=str;
    n.money=Math.max(0,(n.money||0)-str*0.03); recountArmy(n); return str;
  }
  // no ping-pong: a stack never marches straight back to where it just came from (that loop froze the front)
  const backtrack=(n,from,to)=>{ const m=n._lm; return !!(m&&m.from===to&&m.to===from&&(state._rnd||0)-m.r<=3); };
  const noteMove=(n,from,to)=>{ n._lm={from,to,r:state._rnd||0}; };
  // would this region be in danger if its stack left (an enemy stack next to it besides the one at `except`)?
  const facesFoe=(nid,p,except)=>moveAdj(p).some(j=>j!==except&&provinces[j]&&provinces[j].owner===state.player&&unitsAt(j,state.player).some(u=>u.type!=="air"&&u.str>0));
  function aiAct(n){
    const P=state.player;
    // passive AI (tutorial): never attacks or builds, just holds its ground
    if(n.passive||(state.tutorial&&n.id!==P)) return {kind:"hold",from:-1,to:-1};
    const mine=unitsOf(n.id).filter(u=>u.type!=="air");
    const stacks={}; for(const u of mine)(stacks[u.pid]=stacks[u.pid]||[]).push(u);
    const ready={}; for(const u of mine) if(!resting(u))(ready[u.pid]=ready[u.pid]||[]).push(u);
    // 1) attack the best target if the odds are good
    let best=null;
    // combine every stack that borders a target into one attack; get bolder the longer it waits
    const need=Math.max(0.5,0.62-0.04*(n._waited||0));
    const byTarget={};
    for(const k in ready){
      const here=provinces[k]; if(!here)continue;
      for(const j of moveAdj(here,n.id)){
        const q=provinces[j]; if(!q||q.owner!==P)continue;
        const t=byTarget[j]||(byTarget[j]={us:[],from:+k,big:0});
        const sz=ready[k].reduce((s,u)=>s+u.str,0);
        for(const u of ready[k]) if(!t.us.includes(u))t.us.push(u);
        if(sz>t.big){t.big=sz;t.from=+k;}
      }
    }
    // where is the player's army threatening us? (a home region it would likely take)
    let threat=null;
    if(!tut()){
      const pst={}; for(const u of unitsOf(P)) if(u.type!=="air"&&u.str>0)(pst[u.pid]=pst[u.pid]||[]).push(u);
      for(const k in pst){ const pp=provinces[k]; if(!pp)continue;
        for(const j of moveAdj(pp,P)){ const q=provinces[j]; if(!q||q.owner!==n.id)continue;
          const pr=winChance(estimate(pst[k],q)); const w=pr*(q.capital?2:1)*((q.nid===undefined||q.nid===n.id)?1.5:1);
          if(pr>=0.7&&(!threat||w>threat.w))threat={p:q,from:+k,pr,w,men:pst[k].reduce((s,u)=>s+u.str,0)}; } }
    }
    const pArmy=unitsOf(P).reduce((s,u)=>s+(u.type!=="air"?u.str:0),0)||1;
    const pLast=nProvs(P).length<=1;
    for(const j in byTarget){
      const t=byTarget[j], q=provinces[j]; if(cooling(n.id,q))continue; const pr=winChance(estimate(t.us,q));
      // the player's capital or last region: only with a clear edge, so a country is not wiped out on a coin flip
      if(pr<((!tut()&&(pLast||(q.capital&&q.nid===P)))?Math.max(need,0.72):need))continue;
      // a region the player has only just taken: retake it only with a clear edge, or the border flips back and forth
      if(!tut()&&q._capAt!==undefined&&stamp()-q._capAt<=2&&pr<0.8)continue;
      // the enemy army is the real target (that is what ends wars), then its own lost land; empty land is worth least
      const army=unitsAt(+j,P).reduce((s,u)=>s+u.str,0);
      // don't take a region the player's army next door would just take back (that is the endless swap),
      // unless this attack hits most of the player's army
      if(!tut()&&army<0.4*pArmy){ let foe=0; for(const k of moveAdj(q)) if(k!==+j) for(const u of unitsAt(k,P)) if(u.type!=="air")foe+=u.str;
        const mineMen=t.us.reduce((s,u)=>s+u.str,0); if(foe>0.9*mineMen*(1-0.25*(1-pr)))continue; }
      const sc=pr+(army>0?0.35:0)+(q.nid===n.id?0.25:0)+(q.capital?0.1:0)+(threat&&+j===threat.from?0.5:0);
      if(!best||sc>best.sc)best={pr,sc,from:t.from,to:+j,us:t.us,army};
    }
    // don't trade empty regions while the player's army is about to take a home region: shore it up first
    const shore=threat&&best&&best.army<=0&&best.to!==threat.from;
    if(best&&!shore){ n._waited=0; const res=fight(n.id,best.us,best.to); return {kind:"attack",from:best.from,to:best.to,result:res}; }
    if(threat){
      const tp=threat.p, here=unitsAt(tp.id,n.id).reduce((s,u)=>s+u.str,0);
      // move the biggest neighbouring stack in, if that makes the region hold better
      let mv=null;
      for(const j of moveAdj(tp,n.id)){ const st=stacks[j]; if(!st||j===tp.id||provinces[j].owner!==n.id)continue;
        if(backtrack(n,j,tp.id)||facesFoe(n.id,provinces[j],threat.from))continue; // don't open a new hole to plug this one
        const sz=st.reduce((s,u)=>s+u.str,0); if(!mv||sz>mv.sz)mv={k:j,st,sz}; }
      if(mv&&mv.sz>here*0.5){ leaveGarrison(n.id,mv.st,tp.id); moveUnitsTo(mv.st.filter(u=>u.str>0),tp.id); noteMove(n,mv.k,tp.id);
        return {kind:"move",from:mv.k,to:tp.id}; }
      const got=raise(n,tp,Math.max(1500,threat.men*1.1-here));
      if(got){ notify(n.name+" raised "+fm(got)+" troops in "+tp.name+".","war","info"); return {kind:"recruit",from:tp.id,to:tp.id,result:{str:got}}; }
      if(best){ n._waited=0; const res=fight(n.id,best.us,best.to); return {kind:"attack",from:best.from,to:best.to,result:res}; }
    }
    // 2) pick a target and a staging province next to it; gather armies there
    const myP=nProvs(n.id);
    let plan=null;
    for(const p of myP){
      for(const j of moveAdj(p,n.id)){
        const q=provinces[j]; if(!q||q.owner!==P)continue;
        const {defs,militia}=defenseOf(q); const d=defs.reduce((s,u)=>s+u.str,0)+militia;
        const here=(stacks[p.id]||[]).reduce((s,u)=>s+u.str,0);
        const sc=-d+here*0.5;
        if(!plan||sc>plan.sc)plan={sc,stage:p,target:q};
      }
    }
    const gather=()=>{
      if(!plan)return null;
      const others=Object.keys(stacks).map(Number).filter(k=>k!==plan.stage.id)
        .map(k=>({k,str:stacks[k].reduce((s,u)=>s+u.str,0)})).sort((x,y)=>y.str-x.str);
      for(const o of others){
        const lead=stacks[o.k][0];
        const step=pathStep(lead,plan.stage.id);
        const sp=provinces[step];
        if(step>=0&&sp&&(sp.owner===n.id||allied(n.id,sp.owner))&&!backtrack(n,o.k,step)){
          leaveGarrison(n.id,stacks[o.k],step); moveUnitsTo(stacks[o.k].filter(u=>u.str>0),step); noteMove(n,o.k,step);
          return {kind:"move",from:o.k,to:step};
        }
      }
      return null;
    };
    if(plan&&mine.length&&estimate(mine,plan.target)>1.3){ const g=gather(); if(g)return g; }
    // 3) a threatened border province: raise troops there
    threat=null;
    for(const p of myP){
      let foe=0; for(const j of moveAdj(p))for(const u of unitsAt(j,P))foe+=u.str;
      if(!foe)continue;
      const own=unitsAt(p.id,n.id).reduce((s,u)=>s+u.str,0);
      const gap=foe*1.1-own;
      if(gap>0&&(!threat||gap>threat.gap))threat={p,gap};
    }
    if(threat){ const got=raise(n,threat.p,threat.gap); if(got){ notify(n.name+" raised "+fm(got)+" troops in "+threat.p.name+".","war","info"); return {kind:"recruit",from:threat.p.id,to:threat.p.id,result:{str:got}}; } }
    { const g=gather(); if(g)return g; }
    const border=plan?[plan.stage]:myP.filter(p=>moveAdj(p).some(j=>provinces[j]&&provinces[j].owner===P));
    // 4) nothing to do on the front: recruit at the border (or capital)
    const site=border[0]||myP.find(p=>p.capital)||myP[0];
    if(site){ const got=raise(n,site,Math.max(2000,gdpOf(n)*0.15)); if(got){ n._waited=(n._waited||0)+0.5; return {kind:"recruit",from:site.id,to:site.id,result:{str:got}}; } }
    n._waited=(n._waited||0)+1;
    // cut off from you by sea with no way to fight back: after a few turns it asks for peace
    const reach=myP.some(p=>moveAdj(p,n.id).some(j=>provinces[j]&&provinces[j].owner===P));
    if(!reach&&n._waited>=3&&offerPeace(n,n.name+" has no way to reach you and asks to end the war.",true)){
      n._waited=0;
      return {kind:"peaceOffer",from:-1,to:-1,result:{text:"offered peace"}};
    }
    return {kind:"hold",from:-1,to:-1};
  }
  function actors(){ const P=state.player, me=nations[P]; if(!me)return []; return me.wars.filter(id=>nations[id]&&nations[id].alive&&!human(id)); }
  let busy=false;
  function aiPhase(){
    if(busy||!on())return;
    busy=true;
    const a=act(); a.phase="ai";
    freezePlayerWar();
    const list=actors().slice(0,8);
    let i=0;
    const next=()=>{
      if(!on()){ busy=false; return; }
      if(i>=list.length){ endRound(); return; }
      const id=list[i++], n=nations[id];
      if(!n||!n.alive||!_aw(state.player,id)){ next(); return; }
      a.actor=id; hook("CF_onTurnStart",id); refresh();
      let r; try{ r=aiAct(n); }catch(e){ console.warn("aiAct",e); r={kind:"hold",from:-1,to:-1}; }
      if(r.kind==="move") log("war",n.name+" moved troops to "+(provinces[r.to]?provinces[r.to].name:"?")+".");
      if(r.kind==="hold") log("war",n.name+" held its lines.");
      emit(Object.assign({nation:id},r));
      // attacks and moves stay watchable (600 ms), recruits 300 ms; a "hold" has nothing to show, so go straight on: every timer hop
      // also waits for the current render frame, which is ~50 ms late in a long game
      if(r.kind==="hold") next(); else setTimeout(next,(r.kind==="recruit"||r.kind==="build")?300:600);
    };
    next();
  }
  function endRound(){
    try{ for(const n of nations) if(n&&n._resUsed>0) n._resUsed=Math.max(0,n._resUsed-reservePool(n)*0.12); }catch(e){}
    try{ peaceCheck(); for(const id of actors()) warRec(nations[id]); }catch(e){}
    try{ const P=state.player, me=nations[P]; if(me){ fillGaps(P); for(const id of me.wars) if(nations[id]&&nations[id].alive)fillGaps(id); } }catch(e){ console.warn("garrison",e); }
    state._rnd=(state._rnd||0)+1;
    const a=act();
    freezePlayerWar();
    try{ gameTick(); }catch(e){ console.warn("tick",e); }
    freezePlayerWar();
    try{ warEndCheck(); }catch(e){}
    state.paused=true; state.turnLeft=0;
    a.phase="player"; a.done=false; a.actor=-1; busy=false;
    hook("CF_onTurnStart",state.player);
    refresh();
  }
  // End Turn = pass (or skip straight to the AI if you already acted)
  function pass(){
    if(!on())return false;
    const a=act();
    if(a.phase!=="player"||busy)return true;
    const wa=document.getElementById("warAlert"); if(wa&&wa.style.display==="block")return true;
    a.done=true; refresh(); setTimeout(aiPhase,80); return true;
  }
  window.__cfActPass=pass;
  function refresh(){
    try{ if(typeof updateSpeed==="function")updateSpeed(); }catch(e){}
    const b=document.getElementById("bTurn"), a=act(); if(!b||!on())return;
    const l=document.getElementById("bTurnLen"); if(l)l.style.display="none";
    if(a.phase==="ai"){ b.textContent=(a.actor>=0?nm(a.actor):"Enemy")+"'s turn…"; b.disabled=true; b.style.opacity=0.65; }
    else if(a.done){ b.textContent="…"; b.disabled=true; }
    else { b.textContent="End Turn "+(state.turnNo||1)+" ▶"; b.disabled=false; b.style.opacity=1; b.title="Your turn: do ONE thing (right-click to attack/move one province, or recruit), or press to pass."; }
  }
  const _us=updateSpeed;
  updateSpeed=function(){ const r=_us.apply(this,arguments); if(on()){ const a=act(), b=document.getElementById("bTurn"), l=document.getElementById("bTurnLen"); if(l)l.style.display="none";
      if(b&&a.phase==="ai"){ b.textContent=(a.actor>=0?nm(a.actor):"Enemy")+"'s turn…"; b.disabled=true; b.style.opacity=0.65; } } return r; };
  // ---- after a war: a suggested next goal, so a peace doesn't leave you with an idle army and falling money ----
  // CROWNFALL.nextGoal() -> {text, targetNid, kind:"war"|"conquer"|"rival"|"demobilize"|"build", odds, targetPid}
  function nextGoal(){
    const P=state.player, me=nations[P]; if(!me||!me.alive)return null;
    const L=me.ledger||{}, inc=L.income||0, upk=L.upkeep||0;
    const costly=upk>inc&&upk>0;
    const myU=unitsOf(P).filter(u=>u.type!=="air"&&u.str>0);
    const st={}; for(const u of myU)(st[u.pid]=st[u.pid]||[]).push(u);
    const big=Object.values(st).sort((x,y)=>y.reduce((s,u)=>s+u.str,0)-x.reduce((s,u)=>s+u.str,0))[0]||[];
    // best odds against a nation: from a stack that borders it, else the biggest stack against its weakest border region
    function oddsVs(id){
      let b=null;
      for(const k in st){ const pp=provinces[k]; if(!pp)continue;
        for(const j of moveAdj(pp,P)){ const q=provinces[j]; if(!q||q.owner!==id)continue;
          const pr=winChance(estimate(st[k],q)); if(!b||pr>b.pr)b={pr,pid:j}; } }
      if(!b&&big.length){ for(const p of nProvs(P)) for(const j of moveAdj(p,P)){ const q=provinces[j]; if(!q||q.owner!==id)continue;
          const pr=winChance(estimate(big,q)); if(!b||pr>b.pr)b={pr,pid:j}; } }
      return b;
    }
    if(me.wars&&me.wars.length){
      const id=me.wars.find(x=>nations[x]&&nations[x].alive); const o=id!=null?oddsVs(id):null;
      if(id!=null) return {kind:"war",targetNid:id,odds:o?Math.round(o.pr*100):null,targetPid:o?o.pid:-1,
        text:"Win the war with "+nm(id)+(o?": your best attack is "+Math.round(o.pr*100)+"% on "+provinces[o.pid].name+".":".")};
    }
    const cands=[];
    for(const id of neighNats(P)){
      const o=nations[id]; if(!o||!o.alive||allied(P,id)||(me.truce&&me.truce[id]>0)||o.overlord===P||me.overlord===id)continue;
      const od=oddsVs(id); if(!od)continue;
      const ratio=powerOf(me)/Math.max(1,powerOf(o)), r=rel(P,id);
      cands.push({id,pr:od.pr,pid:od.pid,ratio,rival:r<=-20,sc:od.pr+(ratio>1.5?0.25:0)+(r<=-20?0.2:0)+0.3*Math.min(1,gdpOf(o)/gdpOf(me))}); // bigger prizes first when the odds are close
    }
    cands.sort((x,y)=>y.sc-x.sc);
    const c=cands[0], pct=c?Math.round(c.pr*100):0;
    const money=" Your army costs "+fm(upk)+" a month and you earn "+fm(inc)+".";
    if(c&&c.pr>=0.6&&(!costly||c.pr>=0.7)){
      return {kind:c.rival&&c.ratio<1.5?"rival":"conquer",targetNid:c.id,odds:pct,targetPid:c.pid,
        text:"Next goal: "+(c.rival&&c.ratio<1.5?"your rival ":"weak neighbor ")+nm(c.id)+". Your best opening attack is "+pct+"% on "+provinces[c.pid].name+"."+(costly?money+" Win fast or demobilize.":"")};
    }
    if(costly) return {kind:"demobilize",targetNid:c?c.id:-1,odds:c?pct:null,targetPid:c?c.pid:-1,
      text:"Demobilize to save money:"+money+(c?" (Best target, "+nm(c.id)+", is only "+pct+"% for now.)":"")};
    if(c) return {kind:c.rival?"rival":"build",targetNid:c.id,odds:pct,targetPid:c.pid,
      text:"Build up: grow your economy and army. "+nm(c.id)+" is the nearest target, but your best attack is only "+pct+"% for now."};
    return {kind:"build",targetNid:-1,odds:null,targetPid:-1,text:"Build up your economy: no neighbor is in reach right now."};
  }
  function goalNotice(){
    try{ const g=nextGoal(); if(!g||g.kind==="war")return; state._nextGoal=g; state._goalShown=true;
      notify(g.text,"peace","important"); hook("CF_onNextGoal",g); }catch(e){ console.warn("nextGoal",e); }
  }
  // ---- peace with the player is an OFFER (Accept / Refuse), never automatic. AI-vs-AI peace stays automatic.
  // Uses the game's own state.peaceOffer (so the Diplo tab's Accept/Refuse works too) plus a small #peaceAlert box.
  // Refuse keeps the war going and that country won't ask again for PEACE_WAIT rounds.
  const PEACE_WAIT=4;
  let pa=null;
  function peaceBox(){
    if(pa&&document.body.contains(pa))return pa;
    const st=document.createElement("style");
    st.textContent=`#peaceAlert{position:absolute;left:50%;top:38%;transform:translate(-50%,-50%);z-index:31;display:none;min-width:300px;max-width:min(440px,90vw);
 background:rgba(8,24,14,.97);border:2px solid #4caf6e;border-radius:12px;padding:16px 20px;text-align:center;color:#e8f5e9;
 box-shadow:0 12px 40px rgba(0,0,0,.6);font:14px/1.45 system-ui}
#peaceAlert h3{margin:0 0 6px;font-size:19px;color:#8be0a4;letter-spacing:.5px}
#peaceAlert .pa-row{display:flex;gap:10px;justify-content:center;margin-top:12px}
#peaceAlert button{border:0;border-radius:8px;padding:8px 18px;font-weight:700;cursor:pointer;color:#fff;background:#3a8f57}
#peaceAlert button.pa-no{background:#e2504a}`;
    document.head.appendChild(st);
    pa=document.createElement("div"); pa.id="peaceAlert";
    (document.getElementById("mapwrap")||document.body).appendChild(pa); return pa;
  }
  function hidePeace(){ if(pa)pa.style.display="none"; }
  const esc=t=>String(t).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
  // An AI only asks for peace once the war has lasted PEACE_MIN_ROUNDS rounds and (for "failing" offers) it has really lost
  // something: a home region, 25% of its biggest army in this war lost in battles with you, or its army down 25% from that peak.
  const PEACE_MIN_ROUNDS=4;
  const homeOwned=id=>{ let c=0; for(const p of provinces) if(p.owner===id&&(p.nid===undefined||p.nid===id))c++; return c; };
  const menOf=id=>unitsOf(id).reduce((s,u)=>s+(u.type!=="air"&&u.str>0?u.str:0),0);
  function warRec(n,fresh){
    const P=state.player; if(!n)return null;
    if(!_aw(P,n.id)){ n._pw=null; return null; }
    if(fresh||!n._pw||n._pw.vs!==P){ const m=menOf(n.id); n._pw={vs:P,r:state._rnd||0,prov:homeOwned(n.id),peak:m}; n._pwLoss=0; }
    else { const m=menOf(n.id); if(m>n._pw.peak)n._pw.peak=m; }
    return n._pw;
  }
  function peaceAllowed(n,needLoss){
    const w=warRec(n); if(!w)return false;
    if((state._rnd||0)-w.r<PEACE_MIN_ROUNDS)return false;
    if(!needLoss)return true;
    return homeOwned(n.id)<w.prov || (n._pwLoss||0)>=0.25*Math.max(1,w.peak) || menOf(n.id)<=0.75*w.peak;
  }
  if(typeof declareWar==="function"){
    const _dw2=declareWar;
    declareWar=function(a,b){ const r=_dw2.apply(this,arguments); try{ const P=state.player;
      if(a===P&&nations[b])warRec(nations[b],true); else if(b===P&&nations[a])warRec(nations[a],true); }catch(e){} return r; };
  }
  function offerPeace(n,why,needLoss){
    const P=state.player; if(!n||!n.alive||human(n.id)||!_aw(P,n.id))return false;
    if(!peaceAllowed(n,needLoss))return false;
    if((n._peaceAskAt||-99)>(state._rnd||0))return false;
    if(state.peaceOffer&&state.peaceOffer.from===n.id&&state.peaceOffer.to===P&&pa&&pa.style.display==="block")return false; // already asking
    state.peaceOffer={from:n.id,to:P}; state._poSeen={from:n.id};
    log("peace",n.name+" offers you peace.");
    const el=peaceBox();
    el.innerHTML=`<h3>🕊 ${esc(n.name)} offers peace</h3><div>${esc(why)}</div>`+
      `<div class="small" style="opacity:.8;margin-top:6px">Accept: the war ends and you keep what you hold. Refuse: the war goes on.</div>`+
      `<div class="pa-row"><button id="paYes">Accept</button><button id="paNo" class="pa-no">Refuse</button></div>`;
    el.style.display="block";
    document.getElementById("paYes").onclick=()=>acceptPeace(n.id);
    document.getElementById("paNo").onclick=()=>refusePeace(n.id);
    hook("CF_onPeaceOffer",{from:n.id,fromName:n.name,text:why});
    try{ if(state.tab==="diplo")renderPanel(); }catch(e){}
    return true;
  }
  function acceptPeace(id){
    hidePeace(); state._poSeen=null; const P=state.player;
    if(_aw(P,id)){ makePeace(id,P); notify("Peace with "+nm(id)+". You keep what you hold.","peace","important"); }
    state.peaceOffer=null; try{ renderPanel(); }catch(e){}
  }
  function refusePeace(id){
    hidePeace(); state._poSeen=null; const n=nations[id]; if(n)n._peaceAskAt=(state._rnd||0)+PEACE_WAIT;
    if(state.peaceOffer&&state.peaceOffer.from===id)state.peaceOffer=null;
    log("war","You refused peace with "+nm(id)+". The war goes on."); feedback("You refused peace with "+nm(id)+". The war goes on.","war",false);
    try{ renderPanel(); }catch(e){}
  }
  // refused from the Diplo tab (#refP clears state.peaceOffer without peace): start the same wait
  function peaceCheck(){
    const s=state._poSeen; if(!s)return;
    const P=state.player;
    if(!_aw(P,s.from)){ state._poSeen=null; hidePeace(); return; }
    if(!state.peaceOffer||state.peaceOffer.from!==s.from){ const n=nations[s.from]; if(n)n._peaceAskAt=(state._rnd||0)+PEACE_WAIT; state._poSeen=null; hidePeace(); }
  }
  // the base AI (tickAI) already only offers peace to the player; route its offer through the box and the wait
  if(typeof tickAI==="function"){
    const _ta=tickAI;
    tickAI=function(n){
      const P=state.player, before=state.peaceOffer;
      let ph=null;
      // asked recently, war too young, or nothing lost yet: base tickAI must not even make (or announce) its offer
      if(n&&_aw(P,n.id)&&((n._peaceAskAt||-99)>(state._rnd||0)||!peaceAllowed(n,true))){ ph={from:n.id,to:-2}; state.peaceOffer=ph; }
      let r; try{ r=_ta.apply(this,arguments); }
      finally{ try{
        if(ph&&state.peaceOffer===ph)state.peaceOffer=before||null;
        const po=state.peaceOffer;
        if(n&&po&&po!==before&&po!==ph&&po.to===P&&po.from===n.id){ state.peaceOffer=before||null; offerPeace(n,n.name+"'s war effort is failing and it asks to end the war.",true); }
      }catch(e){ console.warn("peace offer",e); } }
      return r;
    };
  }
  if(typeof makePeace==="function"){
    const _mp=makePeace;
    makePeace=function(a,b){
      if(a===state.player||b===state.player){ state._poSeen=null; hidePeace(); }
      const P=state.player, was=nations[P]&&nations[P].wars?nations[P].wars.length:0;
      const r=_mp.apply(this,arguments);
      if((a===P||b===P)&&was&&nations[P]&&!nations[P].wars.length) setTimeout(goalNotice,50);
      return r;
    };
  }
  // a war can also end because the enemy was wiped out; check once a round
  function warEndCheck(){
    const me=nations[state.player]; if(!me)return;
    const n=(me.wars||[]).filter(id=>nations[id]&&nations[id].alive).length;
    if(state._warsLast>0&&n===0&&!state._goalShown) goalNotice();
    state._goalShown=false; state._warsLast=n;
  }
  if(window.CROWNFALL){
    window.CROWNFALL.attackOdds=oddsFor; window.CROWNFALL.actionState=()=>{ const a=act(); return {on:on(),phase:a.phase,actor:a.actor,actorName:a.actor>=0?nm(a.actor):null,usedAction:!!a.done,turn:state.turnNo||1}; };
    window.CROWNFALL.passTurn=pass;
    window.CROWNFALL.nextGoal=nextGoal;
  }
})();



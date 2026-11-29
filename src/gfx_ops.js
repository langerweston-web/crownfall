/* ===== v2.0 prep (graphics): event bus + turn banner + action animations =====
   Works with logic's action_ops.js, which CALLS the hooks:
     window.CF_onTurnStart(nationId)
     window.CF_onAction({nation, nationName, kind:"attack"|"move"|"recruit"|"hold", from, to, result})
   The same two names also SUBSCRIBE when given a function:
     CF_onAction(fn) / CF_onTurnStart(fn)  -> returns unsubscribe()
   Assigning window.CF_onAction = fn (or CF_onTurnStart) later does NOT replace the bus: the setter
   adds fn as a listener, so nobody's hook can knock out anyone else's.
   Generic bus: CF_on(evt, fn) -> unsubscribe, CF_off(evt, fn), CF_emit(evt, data).
   Event data (both names kept, so either style works):
     action:    {kind, type(=kind), nation, owner(=nation), nationName, byPlayer, from, to, result, unit, label}
                kind: attack | move | recruit | hold | build (action_ops: base bought/upgraded, result.text).  result (attacks): {won, win, captured, atkLoss, defLoss, text}
     build:     same shape, kind = building name; from your placeBase/placeBuilding (own channel: CF_on("build", fn))
     turnStart: {nation, nationName, isPlayer, turn, year, month}
   Direct visuals: CF_anim(kind, {from, to, pid, unit, label, result, nation}), CF_banner(text, sub, ms).
   Also on window.CROWNFALL.events. ===== */
(function(){
  const L=new Map();
  const CF_on=function(evt,fn){ if(typeof fn!=="function") return ()=>{}; let s=L.get(evt); if(!s){s=new Set();L.set(evt,s);} s.add(fn); return ()=>s.delete(fn); };
  const CF_off=function(evt,fn){ const s=L.get(evt); if(s) s.delete(fn); };
  const CF_emit=function(evt,data){ const s=L.get(evt); if(!s) return 0; let n=0; for(const fn of [...s]){ try{ fn(data); n++; }catch(e){ console.warn("CF listener for "+evt+" failed:",e); } } return n; };
  const nmOf=id=>(nations[id]&&nations[id].name)||"?";
  // de-dupe: the same action reported twice within 500 ms (our wrapper + action_ops) only fires once
  const recent=new Map();
  function dup(key,ms){ const now=performance.now(); for(const [k,t] of recent) if(now-t>2000) recent.delete(k); if(recent.has(key)&&now-recent.get(key)<ms) return true; recent.set(key,now); return false; }
  function normAction(o){
    const kind=o.kind||o.type, nation=o.nation!=null?o.nation:o.owner;
    return Object.assign({},o,{kind,type:kind,nation,owner:nation,nationName:o.nationName||nmOf(nation),byPlayer:nation===state.player});
  }
  let depth=0;
  function emitAction(o,auto){ if(!o||depth>2) return 0; const d=normAction(o); if((auto||o._auto)&&!d.byPlayer) return 0; delete d._auto;
    if(d.kind!=="hold"&&dup("a|"+d.kind+"|"+d.nation+"|"+d.to,500)) return 0;
    depth++; try{ return CF_emit("action",d); } finally{ depth--; } }
  const turnSeen=new Set();
  function emitTurn(nation){
    if(nation==null) nation=state.player;
    const turn=state.turnNo||1, key=nation+"|"+turn+"|"+state.tick;
    if(turnSeen.has(key)) return 0; turnSeen.add(key); if(turnSeen.size>400) turnSeen.clear();
    return CF_emit("turnStart",{nation,nationName:nmOf(nation),isPlayer:nation===state.player,turn,year:state.year,month:state.month});
  }
  function emitBuild(o){ const d=normAction(o); if(!d.byPlayer) return 0; if(dup("b|"+d.nation+"|"+d.to+"|"+d.kind,500)) return 0; return CF_emit("build",d); }
  const onAction=function(x){ return typeof x==="function"?CF_on("action",x):emitAction(x); };
  const onTurnStart=function(x){ return typeof x==="function"?CF_on("turnStart",x):emitTurn(typeof x==="object"&&x?x.nation:x); };
  const def=(name,val,setEvt)=>{ try{ Object.defineProperty(window,name,{configurable:true,enumerable:true,get:()=>val,
      set:fn=>{ if(typeof fn==="function"&&fn!==val&&setEvt) CF_on(setEvt,fn); }}); }catch(e){ window[name]=val; } };
  def("CF_on",CF_on); def("CF_off",CF_off); def("CF_emit",CF_emit);
  def("CF_onAction",onAction,"action"); def("CF_onTurnStart",onTurnStart,"turnStart");

  // ---------- overlay canvas ----------
  const wrap=document.getElementById("mapwrap")||document.body;
  const cv=document.createElement("canvas"); cv.id="cfFxLayer";
  cv.style.cssText="position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:6";
  wrap.appendChild(cv);
  const cx=cv.getContext("2d");
  const fx=[];
  const proj=(wx,wy)=>{ try{ const p=scrOf(wx,wy); return p&&p.vis!==false?p:null; }catch(e){ return null; } };
  const provPt=pid=>{ const p=provinces[pid]; return p?{x:p.cx,y:p.cy}:null; };
  const ease=t=>1-Math.pow(1-t,3);
  function add(e){ e.t0=performance.now(); fx.push(e); if(fx.length>60) fx.shift(); kick(); }
  function arrow(c,a,b,k,col,w,dash){
    const x=a.x+(b.x-a.x)*k, y=a.y+(b.y-a.y)*k;
    c.save(); c.lineCap="round"; c.strokeStyle=col; c.lineWidth=w; if(dash){c.setLineDash(dash); c.lineDashOffset=-performance.now()/30;}
    c.beginPath(); c.moveTo(a.x,a.y); c.lineTo(x,y); c.stroke(); c.setLineDash([]);
    const ang=Math.atan2(b.y-a.y,b.x-a.x), s=w*3.2;
    c.fillStyle=col; c.beginPath(); c.moveTo(x+Math.cos(ang)*s,y+Math.sin(ang)*s);
    c.lineTo(x+Math.cos(ang+2.5)*s,y+Math.sin(ang+2.5)*s); c.lineTo(x+Math.cos(ang-2.5)*s,y+Math.sin(ang-2.5)*s); c.closePath(); c.fill(); c.restore();
  }
  const DRAW={
    attack(e,t){ // red arrow lunges in, then crossed swords + shock ring at the target
      const a=proj(e.a.x,e.a.y), b=proj(e.b.x,e.b.y); if(!b) return;
      const k=ease(Math.min(1,t/0.45));
      if(a&&t<0.9){ cx.globalAlpha=t<0.6?1:1-(t-0.6)/0.3; arrow(cx,a,b,k,"rgba(20,0,0,.6)",7); arrow(cx,a,b,k,"#ff4a3a",4); cx.globalAlpha=1; }
      if(t>0.4){ const u=(t-0.4)/0.6;
        cx.strokeStyle=`rgba(255,90,60,${1-u})`; cx.lineWidth=3; cx.beginPath(); cx.arc(b.x,b.y,8+u*34,0,Math.PI*2); cx.stroke();
        cx.save(); cx.translate(b.x,b.y-4); cx.scale(1+0.3*(1-u),1+0.3*(1-u)); cx.globalAlpha=Math.min(1,(1-u)*2);
        cx.font="700 22px 'Segoe UI Emoji','Noto Color Emoji',sans-serif"; cx.textAlign="center"; cx.textBaseline="middle";
        cx.lineWidth=4; cx.strokeStyle="rgba(0,0,0,.6)"; cx.strokeText("⚔",0,0); cx.fillStyle="#ffe2c0"; cx.fillText("⚔",0,0); cx.restore();
        if(e.label){ const y=b.y-26-ease(u)*14; cx.globalAlpha=u<0.75?1:1-(u-0.75)/0.25;
          const r=e.result, col=e.label==="Captured!"?"#ffd36a":e.label==="Won"?"#ffc68a":e.label==="Lost"?"#9fc6ff":"#ffd0b0";
          cx.font="800 13px 'Segoe UI',sans-serif"; cx.textAlign="center"; cx.textBaseline="middle";
          cx.lineWidth=3; cx.strokeStyle="rgba(0,0,0,.7)"; cx.strokeText(e.label,b.x,y); cx.fillStyle=col; cx.fillText(e.label,b.x,y);
          if(r&&(r.atkLoss||r.defLoss)){ const f=v=>typeof fmt==="function"?fmt(v):v; const s2="−"+f(r.atkLoss)+" / −"+f(r.defLoss);
            cx.font="600 10.5px 'Segoe UI',sans-serif"; cx.strokeText(s2,b.x,y+13); cx.fillStyle="#e8e2d6"; cx.fillText(s2,b.x,y+13); }
          cx.globalAlpha=1; } }
    },
    move(e,t){ // dashed gold trail grows from origin to destination, ring at the destination
      const a=proj(e.a.x,e.a.y), b=proj(e.b.x,e.b.y); if(!b) return;
      const k=ease(Math.min(1,t/0.6)); cx.globalAlpha=t<0.7?1:1-(t-0.7)/0.3;
      if(a) arrow(cx,a,b,k,"#f3d27a",3,[7,6]);
      if(t>0.5){ const u=(t-0.5)/0.5; cx.strokeStyle=`rgba(243,210,122,${1-u})`; cx.lineWidth=2.5; cx.beginPath(); cx.ellipse(b.x,b.y,6+u*16,(6+u*16)*0.55,0,0,Math.PI*2); cx.stroke(); }
      cx.globalAlpha=1;
    },
    recruit(e,t){ // green rings rise from the base and a "+1 unit" tag floats up
      const b=proj(e.b.x,e.b.y); if(!b) return;
      for(let i=0;i<3;i++){ const u=t*1.3-i*0.15; if(u<0||u>1) continue; cx.strokeStyle=`rgba(110,230,130,${1-u})`; cx.lineWidth=2.5; cx.beginPath(); cx.ellipse(b.x,b.y-u*10,6+u*20,(6+u*20)*0.5,0,0,Math.PI*2); cx.stroke(); }
      const y=b.y-14-ease(t)*26; cx.globalAlpha=t<0.7?1:1-(t-0.7)/0.3;
      cx.font="700 12px 'Segoe UI',sans-serif"; cx.textAlign="center"; cx.textBaseline="middle"; const s="+ "+(e.label||"Unit");
      cx.lineWidth=3; cx.strokeStyle="rgba(0,0,0,.65)"; cx.strokeText(s,b.x,y); cx.fillStyle="#9cf2a8"; cx.fillText(s,b.x,y); cx.globalAlpha=1;
    },
    build(e,t){ // gold square stamps down, dust ring, "Built: X" tag
      const b=proj(e.b.x,e.b.y); if(!b) return;
      const d=Math.min(1,t/0.35), s=14+(1-ease(d))*18;
      cx.globalAlpha=t<0.75?1:1-(t-0.75)/0.25;
      cx.strokeStyle="#f3c65a"; cx.lineWidth=2.5; cx.strokeRect(b.x-s/2,b.y-s/2-6,s,s);
      if(t>0.3){ const u=(t-0.3)/0.7; cx.strokeStyle=`rgba(230,200,140,${1-u})`; cx.beginPath(); cx.ellipse(b.x,b.y+2,8+u*24,(8+u*24)*0.45,0,0,Math.PI*2); cx.stroke(); }
      const y=b.y-22-ease(t)*16; cx.font="700 12px 'Segoe UI',sans-serif"; cx.textAlign="center"; cx.textBaseline="middle"; const s2="Built: "+(e.label||"building");
      cx.lineWidth=3; cx.strokeStyle="rgba(0,0,0,.65)"; cx.strokeText(s2,b.x,y); cx.fillStyle="#ffe39a"; cx.fillText(s2,b.x,y); cx.globalAlpha=1;
    }
  };
  DRAW.hold=function(e,t){ // shield pops up over the capital with a "holds" tag
    const b=proj(e.b.x,e.b.y); if(!b) return;
    const k=Math.min(1,t/0.25), s=(0.6+0.4*ease(k))*1; cx.globalAlpha=t<0.75?1:1-(t-0.75)/0.25;
    cx.save(); cx.translate(b.x,b.y-18); cx.scale(s,s);
    cx.beginPath(); cx.moveTo(0,-11); cx.lineTo(9,-7); cx.lineTo(8,3); cx.quadraticCurveTo(5,9,0,12); cx.quadraticCurveTo(-5,9,-8,3); cx.lineTo(-9,-7); cx.closePath();
    cx.fillStyle="rgba(70,110,170,.95)"; cx.fill(); cx.lineWidth=2; cx.strokeStyle="#cfe0ff"; cx.stroke();
    cx.beginPath(); cx.moveTo(0,-7); cx.lineTo(0,8); cx.moveTo(-5,-1); cx.lineTo(5,-1); cx.strokeStyle="rgba(230,240,255,.85)"; cx.lineWidth=1.6; cx.stroke(); cx.restore();
    cx.font="700 11.5px 'Segoe UI',sans-serif"; cx.textAlign="center"; cx.textBaseline="middle"; const s2=(e.label?e.label+" ":"")+"holds";
    cx.lineWidth=3; cx.strokeStyle="rgba(0,0,0,.65)"; cx.strokeText(s2,b.x,b.y+2); cx.fillStyle="#cfe0ff"; cx.fillText(s2,b.x,b.y+2); cx.globalAlpha=1;
  };
  const DUR={attack:1.3,move:1.0,recruit:1.1,build:1.1,hold:0.95};
  let running=false;
  function kick(){ if(!running){ running=true; requestAnimationFrame(loop); } }
  function loop(){
    const r=wrap.getBoundingClientRect(), dpr=window.devicePixelRatio||1;
    const W=Math.max(1,r.width*dpr|0), H=Math.max(1,r.height*dpr|0);
    if(cv.width!==W||cv.height!==H){ cv.width=W; cv.height=H; }
    cx.setTransform(1,0,0,1,0,0); cx.clearRect(0,0,W,H); cx.setTransform(dpr,0,0,dpr,0,0);
    const now=performance.now();
    for(let i=fx.length-1;i>=0;i--){ const e=fx[i], t=(now-e.t0)/1000/(DUR[e.type]||1.2); if(t>=1){ fx.splice(i,1); continue; }
      try{ DRAW[e.type]&&DRAW[e.type](e,t); }catch(err){ fx.splice(i,1); } }
    cx.globalAlpha=1;
    if(fx.length) requestAnimationFrame(loop); else { running=false; cx.setTransform(1,0,0,1,0,0); cx.clearRect(0,0,W,H); }
  }
  const unitName=t=>{ try{ return (typeof unitKind==="function"&&unitKind(t).name)||t; }catch(e){ return t; } };
  const stats={};
  function anim(type,d){
    if(!DRAW[type]||!d) return false;
    stats[type]=(stats[type]||0)+1;
    const to=d.at||(d.to!=null?provPt(d.to):d.pid!=null?provPt(d.pid):null); if(!to) return false;
    const from=d.from!=null?provPt(d.from):d.fromAt||null;
    add({type,a:from||to,b:to,label:d.label!=null?d.label:(type==="recruit"?unitName(d.unit||"rifle"):type==="build"?"building":""),result:d.result||null});
    return true;
  }
  window.CF_anim=anim;
  // animate the player's own actions, enemy actions during their turns, and anything aimed at the player
  // one stamp per build: our wrapped placeBase/placeBuilding ("build" channel) and action_ops' kind:"build" action
  const stampOnce=to=>!dup("stamp|"+to,900);
  CF_on("action",d=>{ const me=state.player; if(!d) return;
    if(d.kind==="build"){ if(d.byPlayer&&stampOnce(d.to)) anim("build",{to:d.to,label:(d.result&&(d.result.what||d.result.text))||d.text||"Base"}); return; }
    const tgtOwner=d.to!=null&&d.to>=0&&provinces[d.to]?provinces[d.to].owner:-1;
    const foe=me>=0&&d.nation!==me&&typeof atWar==="function"&&atWar(me,d.nation);
    if(!(d.byPlayer||foe||tgtOwner===me)) return;
    if(d.kind==="hold"){ const cap=provinces.find(p=>p.owner===d.nation&&p.capital)||provinces.find(p=>p.owner===d.nation); if(cap) anim("hold",{pid:cap.id,label:d.nationName}); return; }
    const r=d.result||null;
    let label=d.label;
    if(d.kind==="attack"){ const won=r&&(r.won!=null?r.won:r.win); label=!r?"":r.captured?"Captured!":won===true?"Won":won===false?"Lost":""; }
    if(d.kind==="recruit"&&!d.unit&&r&&r.str) label=(typeof fmt==="function"?fmt(r.str):r.str)+" troops";
    anim(d.kind,{from:d.from>=0?d.from:null,to:d.to>=0?d.to:null,pid:d.pid,unit:d.unit,label,result:r,at:d.at});
  });

  CF_on("build",d=>{ if(stampOnce(d.to)) anim("build",{to:d.to,label:d.kind,at:d.at}); });

  // ---------- turn banner ----------
  const ban=document.createElement("div"); ban.id="cfTurnBanner";
  ban.innerHTML='<div class="t"></div><div class="s"></div>';
  wrap.appendChild(ban);
  const st=document.createElement("style");
  st.textContent=`#cfTurnBanner{position:absolute;left:50%;top:16%;transform:translate(-50%,-14px);z-index:30;pointer-events:none;opacity:0;
  padding:10px 34px 9px;border-radius:12px;text-align:center;background:linear-gradient(180deg,rgba(18,24,36,.94),rgba(10,14,22,.94));
  border:1px solid rgba(231,197,106,.7);box-shadow:0 10px 30px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.08);transition:opacity .35s,transform .35s}
#cfTurnBanner.on{opacity:1;transform:translate(-50%,0)}
#cfTurnBanner .t{font:800 26px Georgia,serif;letter-spacing:.08em;color:#f3d98e;text-shadow:0 2px 6px rgba(0,0,0,.6)}
#cfTurnBanner.ai{border-color:rgba(226,90,74,.75);padding:7px 26px 6px}
#cfTurnBanner.ai .t{font-size:19px;color:#ffb3a6}
#cfTurnBanner .s{font:600 12.5px "Segoe UI",sans-serif;color:#cdd5e2;margin-top:2px;letter-spacing:.04em}`;
  document.head.appendChild(st);
  let banT=0;
  window.CF_banner=function(text,sub,ms){ ban.querySelector(".t").textContent=text||""; ban.querySelector(".s").textContent=sub||"";
    ban.classList.add("on"); clearTimeout(banT); banT=setTimeout(()=>ban.classList.remove("on"),ms||1500); };
  CF_on("turnStart",d=>{ const M=(typeof MONTHS!=="undefined"&&MONTHS[d.month])||"";
    if(d.isPlayer){ ban.classList.remove("ai"); window.CF_banner("Turn "+d.turn+" · Your move", (M?M+" ":"")+d.year+" · do one thing"); }
    else { ban.classList.add("ai"); window.CF_banner(d.nationName+"'s turn","Enemy move",750); } });

  // ---------- automatic emits ----------
  const ownerOfIds=ids=>{ const id=Array.isArray(ids)?ids[0]:ids; const u=typeof unitById==="function"?unitById(id):null; return u?{owner:u.owner,from:u.pid}:null; };
  const wrapFn=(get,set,after)=>{ const f=get(); if(typeof f!=="function") return; set(function(){ const pre=after.pre?after.pre.apply(this,arguments):null; const r=f.apply(this,arguments); try{ after.post(r,arguments,pre); }catch(e){} return r; }); };
  wrapFn(()=>orderMove,v=>orderMove=v,{pre:ids=>ownerOfIds(ids), post:(r,a,pre)=>{ if(r===false||!pre) return; const dest=a[1]; const p=provinces[dest]; if(!p) return;
    const atk=p.owner!==pre.owner&&typeof atWar==="function"&&atWar(pre.owner,p.owner);
    emitAction({_auto:1,type:atk?"attack":"move",owner:pre.owner,byPlayer:pre.owner===state.player,from:pre.from,to:dest,ids:[].concat(a[0])}); }});
  if(typeof orderAttackBase==="function") wrapFn(()=>orderAttackBase,v=>orderAttackBase=v,{pre:ids=>ownerOfIds(ids), post:(r,a,pre)=>{ if(r===false||!pre) return;
    const b=typeof baseById==="function"?baseById(a[1]):null; if(!b) return; emitAction({_auto:1,type:"attack",owner:pre.owner,byPlayer:pre.owner===state.player,from:pre.from,to:b.pid,ids:[].concat(a[0])}); }});
  if(typeof focusAttack==="function") wrapFn(()=>focusAttack,v=>focusAttack=v,{post:(r,a)=>{ if(r===false) return; const me=state.player; const cap=provinces.find(p=>p.owner===me&&p.capital);
    emitAction({_auto:1,type:"attack",owner:me,byPlayer:true,from:cap?cap.id:null,to:a[0]}); }});
  wrapFn(()=>buyUnit,v=>buyUnit=v,{post:(r,a)=>{ if(!r) return; const n=a[0]; emitAction({_auto:1,type:"recruit",owner:n&&n.id,byPlayer:!!n&&n.id===state.player,to:a[2],pid:a[2],unit:a[1]}); }});
  wrapFn(()=>placeBase,v=>placeBase=v,{post:(r,a)=>{ if(!r) return; let at=null; try{ if(typeof baseWorldPos==="function"&&typeof r==="object") at=baseWorldPos(r); }catch(e){}
    emitBuild({type:"build",owner:a[0],byPlayer:a[0]===state.player,to:a[1],pid:a[1],kind:a[2]==="nav"?"Naval base":"Military base",at}); }});
  if(typeof placeBuilding==="function") wrapFn(()=>placeBuilding,v=>placeBuilding=v,{post:(r,a)=>{ if(!r) return; const k=a[2];
    const nm=(typeof BUILDINGS!=="undefined"&&BUILDINGS[k]&&BUILDINGS[k].name)||k; let at=null; try{ if(typeof bldgWorldPos==="function"&&r&&typeof r==="object") at=bldgWorldPos(r); }catch(e){}
    emitBuild({type:"build",owner:a[0],byPlayer:a[0]===state.player,to:a[1],pid:a[1],kind:nm,at}); }});

  // turnStart for the player whenever a new turn begins (turn-based mode), including turn 1.
  // action_ops also calls CF_onTurnStart(id) for each enemy turn and for yours; duplicates are dropped.
  let lastTurn=null;
  setInterval(()=>{ try{
    if(state.phase!=="play"){ lastTurn=null; return; }
    const tm=state.turnMode!==false&&!(typeof mpActive==="function"&&mpActive());
    if(!tm||!state.paused) return;
    const a=state._act; if(a&&a.phase==="ai") return;
    const n=state.turnNo||1;
    if(n!==lastTurn){ lastTurn=n; emitTurn(state.player); }
  }catch(e){} },150);

  const C=window.CROWNFALL||(window.CROWNFALL={});
  C.events={on:CF_on,off:CF_off,emit:CF_emit,onAction,onTurnStart,anim,banner:window.CF_banner,stats};
})();

/* ===== gfx v2.1 (graphics): cohesive dark-glass UI + title screen, styling only (no DOM or layout moves) ===== */
(function(){
  const st=document.createElement("style"); st.id="cfGlass21";
  st.textContent=`
:root{--glass:linear-gradient(180deg,rgba(22,31,48,.93),rgba(11,17,29,.95));--glassEdge:rgba(150,175,215,.16);--glassHi:inset 0 1px 0 rgba(255,255,255,.07);--glassSh:0 6px 22px rgba(0,0,0,.42),0 1px 3px rgba(0,0,0,.35)}
.chip,.seg{background:var(--glass);border-color:var(--glassEdge);box-shadow:var(--glassSh),var(--glassHi)}
.brand{text-shadow:0 1px 0 rgba(0,0,0,.6),0 0 14px rgba(231,197,106,.25)}
.seg button,.ib{transition:background .15s,color .15s}
.seg button.on{background:linear-gradient(180deg,#f2d27c,#d9ae4c);box-shadow:inset 0 1px 0 rgba(255,255,255,.35),0 1px 3px rgba(0,0,0,.35)}
#panel{background:linear-gradient(180deg,rgba(20,30,48,.97),rgba(10,16,27,.98));border-left-color:var(--glassEdge);box-shadow:-8px 0 26px rgba(0,0,0,.35)}
#tabs{background:linear-gradient(180deg,rgba(255,255,255,.035),rgba(255,255,255,0));border-bottom-color:var(--glassEdge)}
#tabs button{transition:color .15s,background .15s}
#tabs button:hover{color:#dfe6f2;background:rgba(255,255,255,.04)}
#tabs button.on{background:linear-gradient(180deg,rgba(231,197,106,0),rgba(231,197,106,.09))}
.stat,.item{background:linear-gradient(180deg,rgba(32,44,66,.7),rgba(20,29,45,.7));border-color:var(--glassEdge);box-shadow:var(--glassHi)}
.btn{background:linear-gradient(180deg,rgba(40,54,80,.92),rgba(26,36,55,.92));border-color:rgba(150,175,215,.2);border-radius:8px;box-shadow:var(--glassHi),0 1px 2px rgba(0,0,0,.35);transition:filter .15s,box-shadow .15s}
.btn:hover{filter:brightness(1.18);box-shadow:var(--glassHi),0 2px 8px rgba(0,0,0,.4)}
.btn.gold{background:linear-gradient(180deg,#f2d27c,#d6a944);border-color:#e7c56a;color:#1a1408}
.btn.red{background:linear-gradient(180deg,#b23a2d,#86261c);border-color:#c4473a}
.btn.green{background:linear-gradient(180deg,#25875a,#196140);border-color:#2f9e69}
.btn.blue{background:linear-gradient(180deg,#25609a,#1a4570);border-color:#3274b0}
.toast{background:linear-gradient(180deg,rgba(22,31,48,.96),rgba(12,18,30,.97));border-color:var(--glassEdge);box-shadow:var(--glassSh),var(--glassHi)}
#actionBar,#tip,#econTip,#tutor,#unBanner{background:linear-gradient(180deg,rgba(22,31,48,.96),rgba(11,17,29,.97));border-color:var(--glassEdge);box-shadow:var(--glassSh),var(--glassHi)}
.card{background:linear-gradient(180deg,rgba(24,34,54,.97),rgba(11,17,29,.98));border-color:var(--glassEdge);box-shadow:0 24px 60px rgba(0,0,0,.55),var(--glassHi)}
.card h1{text-shadow:0 2px 0 rgba(0,0,0,.45),0 0 26px rgba(231,197,106,.28)}
#pbody::-webkit-scrollbar-thumb{background:rgba(150,175,215,.22);border-radius:6px}
/* title screen */
#title{background:radial-gradient(ellipse 70% 55% at 50% 42%,rgba(40,70,110,.25),rgba(0,0,0,0) 70%),radial-gradient(ellipse at center,rgba(6,12,22,.55),rgba(3,6,12,.92) 80%),repeating-linear-gradient(0deg,rgba(255,255,255,.018) 0 1px,rgba(0,0,0,0) 1px 46px),repeating-linear-gradient(90deg,rgba(255,255,255,.018) 0 1px,rgba(0,0,0,0) 1px 46px)}
#title .card{position:relative;border:1px solid rgba(231,197,106,.32);box-shadow:0 30px 80px rgba(0,0,0,.65),0 0 0 1px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,255,255,.08),inset 0 0 60px rgba(231,197,106,.04)}
#title .card::before{content:"";position:absolute;left:18%;right:18%;top:-1px;height:2px;border-radius:2px;background:linear-gradient(90deg,rgba(231,197,106,0),#e7c56a,rgba(231,197,106,0))}
#title .card h1{background:linear-gradient(180deg,#fff1c2 0%,#f0cf73 45%,#b8862f 100%);-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-fill-color:transparent;text-shadow:none;filter:drop-shadow(0 2px 1px rgba(0,0,0,.6)) drop-shadow(0 0 18px rgba(231,197,106,.25))}
#title .card .tag{color:#c9b27a;letter-spacing:.42em}
#title .card .tag::before,#title .card .tag::after{content:"";display:inline-block;width:38px;height:1px;vertical-align:middle;margin:0 12px;background:linear-gradient(90deg,rgba(231,197,106,0),rgba(231,197,106,.7))}
#title .card .tag::after{background:linear-gradient(90deg,rgba(231,197,106,.7),rgba(231,197,106,0))}
`;
  document.head.appendChild(st);
})();

/* ===== gfx v2.4b (graphics): hide the one-off camera hint while the turn banner shows (bottom-left layout is game's) ===== */
(function(){ const st=document.createElement("style"); st.id="cfHint24";
  st.textContent=`#mapwrap:has(#cfTurnBanner.on) #camHint{opacity:0!important;transition:opacity .25s}`;
  document.head.appendChild(st); })();

/* ===== gfx v2.7 (graphics): FPS readout + automatic lighter map on slow PCs =====
   A small counter under the top-right buttons: frames per second (last 1 s) and the worst frame of
   the last 5 s. The ` key (left of 1) toggles it (v2.8; it was F, which also builds forts); on by default.
   If the game runs under 30 fps for 5 s in a row on High, the map's expensive layers are dropped
   (the same set Low drops: hillshade/texture/bevels/waves, DPR 1) and a note says so; click the note
   to undo. The Performance setting itself (compat_ops) is not changed. */
var CFX={autoLite:false,autoOff:false,show:true};
function gfxLite(){ try{ return (typeof perfIsLite==="function"&&perfIsLite())||!!CFX.autoLite; }catch(e){ return !!CFX.autoLite; } }
(function(){
  try{ const v=localStorage.getItem("crownfall-fps"); if(v==="0") CFX.show=false; }catch(e){}
  const el=document.createElement("div"); el.id="cfFps";
  el.style.cssText="position:absolute;z-index:40;pointer-events:none;font:600 11px/1.3 Consolas,'SFMono-Regular',monospace;color:#e9e2cc;background:rgba(8,12,20,.72);border:1px solid rgba(255,255,255,.12);border-radius:6px;padding:2px 7px;white-space:nowrap;display:none";
  const note=document.createElement("div"); note.id="cfAutoLite";
  note.style.cssText="position:absolute;z-index:40;font:500 11px/1.35 'Segoe UI',sans-serif;color:#f3ead2;background:rgba(14,18,26,.9);border:1px solid rgba(236,201,112,.45);border-radius:6px;padding:4px 8px;max-width:250px;cursor:pointer;display:none";
  note.textContent="Running under 30 fps, so lighter map detail is on (like Low). Click to turn full detail back on.";
  const host=()=>document.getElementById("mapwrap")||document.body;
  let mounted=false;
  const mount=()=>{ if(mounted) return; const h=host(); if(!h) return; h.appendChild(el); h.appendChild(note); mounted=true; };
  const place=()=>{ try{ const h=host(), tr=document.getElementById("tr"); const H=h.getBoundingClientRect();
      let top=8, right=10; if(tr&&tr.offsetParent){ const R=tr.getBoundingClientRect(); top=R.bottom-H.top+6; right=Math.max(4,H.right-R.right); }
      el.style.top=top+"px"; el.style.right=right+"px"; note.style.top=(top+22)+"px"; note.style.right=right+"px"; }catch(e){} };
  const relite=()=>{ try{ if(typeof GFX25!=="undefined"&&GFX25.relite) GFX25.relite(); }catch(e){} };
  note.addEventListener("click",()=>{ CFX.autoLite=false; CFX.autoOff=true; note.style.display="none"; relite(); });
  window.addEventListener("keydown",e=>{
    if(e.code!=="Backquote"&&e.key!=="`") return; if(e.ctrlKey||e.metaKey||e.altKey||e.repeat) return;   // v2.8: the ` key (F builds forts)
    const t=e.target; if(t&&(t.tagName==="INPUT"||t.tagName==="TEXTAREA"||t.isContentEditable)) return;
    CFX.show=!CFX.show; try{ localStorage.setItem("crownfall-fps",CFX.show?"1":"0"); }catch(e3){}
    el.style.display=CFX.show?"block":"none"; });
  const T=[]; let last=0, lastUi=0, lowSince=0, born=performance.now();
  function tick(t){
    requestAnimationFrame(tick);
    if(document.hidden){ last=0; lowSince=0; return; }
    if(last){ const dt=t-last; if(dt<1000) T.push(t,dt); else lowSince=0; }
    last=t;
    while(T.length&&T[0]<t-5000) T.splice(0,2);
    if(t-lastUi<500) return; lastUi=t;
    let n=0, worst=0; for(let i=0;i<T.length;i+=2){ if(T[i]>=t-1000) n++; if(T[i+1]>worst) worst=T[i+1]; }
    const fps=n; CFX.fps=fps; CFX.worst=Math.round(worst);
    mount(); place();
    if(CFX.show){ el.style.display="block"; el.textContent=fps+" fps · worst "+Math.round(worst)+" ms"+(CFX.autoLite?" · light":""); }
    // automatic lighter map: High only, in a game, after the first 10 s, not after the player undid it
    let high=true; try{ high=typeof getPerf!=="function"||getPerf()==="high"; }catch(e){}
    if(!CFX.autoLite&&!CFX.autoOff&&high&&t-born>10000&&(typeof state==="undefined"||state.phase==="play")){
      if(fps<30){ if(!lowSince) lowSince=t; else if(t-lowSince>=5000){ CFX.autoLite=true; lowSince=0; note.style.display="block"; relite();
          setTimeout(()=>{ if(CFX.autoLite) note.style.opacity="0.75"; },8000); } }
      else lowSince=0;
    }
    if(CFX.autoLite&&!high){ CFX.autoLite=false; note.style.display="none"; relite(); }   // switched to Balanced/Low themselves
  }
  requestAnimationFrame(tick);
  try{ (window.CROWNFALL||(window.CROWNFALL={})).fps=()=>({fps:CFX.fps,worst:CFX.worst,autoLite:CFX.autoLite,show:CFX.show}); }catch(e){}
})();

/* ===== gfx v2.8 (graphics): hover card names the old province of a region =====
   On logic's region map every region carries parName (the province it was split from). When it is set
   and differs from both the region's and the country's name, the card gets a small grey line under the
   title, e.g. "Texas" under "North Texas". No-op on the 276-province map (no parName). The card is
   re-rendered every 400 ms by the live refresh, so the line is re-added whenever the card changes. */
(function(){
  if(typeof showTooltip!=="function"||typeof tipEl==="undefined"||!tipEl) return;
  let has=null;
  const parOf=pid=>{ try{ const p=provinces[pid]; if(!p) return ""; if(p.parName) return String(p.parName);
      const r=(typeof RAW!=="undefined"&&RAW.provinces)?RAW.provinces[pid]:null; return r&&r.parName?String(r.parName):""; }catch(e){ return ""; } };
  const esc=t=>t.replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
  function addPar(pid){
    try{ if(has===null) has=!!(typeof RAW!=="undefined"&&RAW.provinces&&RAW.provinces.some(q=>q&&q.parName));
      if(!has||pid==null||pid<0||tipEl.style.display==="none"||tipEl.querySelector(".cfPar")) return;
      const par=parOf(pid); if(!par) return;
      const p=provinces[pid], n=p&&nations[p.owner]; if(!p||par===p.name||(n&&par===n.name)) return;
      const b=tipEl.querySelector("b"); if(!b) return;
      const d=document.createElement("div"); d.className="cfPar"; d.style.cssText="color:#9aa3b2;font-size:11px;font-weight:500;margin:1px 0 0";
      d.innerHTML=esc(par); b.insertAdjacentElement("afterend",d);
    }catch(e){} }
  let cur=-1;
  const _show=showTooltip;
  showTooltip=function(sx,sy,pid){ cur=pid; const r=_show.apply(this,arguments); addPar(pid); return r; };
  try{ new MutationObserver(()=>{ if(has===false) return; const pid=state.hover>=0?state.hover:cur; addPar(pid); }).observe(tipEl,{childList:true}); }catch(e){}
})();


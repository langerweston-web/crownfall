// game's smoke test (v2.6 staging): loads the region-map build, starts the Tutorial Map,
// plays base->recruit->war->(move to East Central Belgium if needed)->attack.
// Then a 10-turn normal game as Germany. Usage: node smoke.mjs [port]
import {spawn} from 'child_process';
import {fileURLToPath} from 'url';
import path from 'path';
const PORT=+(process.argv[2]||9711);
const HERE=path.dirname(fileURLToPath(import.meta.url));
const FILE='file://'+path.resolve(HERE,'../index.html');
const ch=spawn('google-chrome',['--headless=new','--no-sandbox','--use-gl=swiftshader','--window-size=1280,800',`--remote-debugging-port=${PORT}`,`--user-data-dir=/tmp/smk${PORT}`,'--no-first-run','about:blank'],{stdio:'ignore'});
const W=ms=>new Promise(r=>setTimeout(r,ms));
try{
  let tabs; for(let i=0;i<50;i++){ try{ tabs=await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); break; }catch(e){ await W(200);} }
  if(!tabs) throw new Error('chrome debug port did not open on '+PORT);
  const ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r);
  let id=0; const pend={}; ws.onmessage=m=>{const d=JSON.parse(m.data); if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id];}};
  const send=(method,params={})=>new Promise(r=>{const i=++id; pend[i]=r; ws.send(JSON.stringify({id:i,method,params}));});
  await send('Page.enable'); await send('Page.addScriptToEvaluateOnNewDocument',{source:'window.__errs=[];addEventListener("error",e=>__errs.push(String(e.message)));'});
  await send('Page.navigate',{url:FILE}); await W(6000);
  const ev=async expr=>{
    const res=await send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true});
    if(res.result&&res.result.exceptionDetails){
      const e=res.result.exceptionDetails;
      throw new Error('page: '+(e.exception&&(e.exception.description||e.exception.value)||e.text||JSON.stringify(e)));
    }
    if(res.result&&res.result.result&&res.result.result.subtype==='error'){
      throw new Error('page result error: '+(res.result.result.description||res.result.result.value));
    }
    // CDP wraps as {result:{result:{value}}} or {result:{value}} depending on path
    const r=res.result||res;
    return r.result||r;
  };
  const r=await ev(`(async function(){
    const W=ms=>new Promise(r=>setTimeout(r,ms));
    const C=window.CROWNFALL;
    const waitTurn=async()=>{
      for(let i=0;i<40;i++){
        const a=C.actionState&&C.actionState();
        if(a&&a.on&&a.phase==="player"&&!a.usedAction) return true;
        await W(200);
      }
      return false;
    };
    document.getElementById("tTutMap").click(); await W(3000);
    const i0=C.tutorialMapInfo(), sel=getComputedStyle(document.getElementById("selPanel")||document.body).display;
    const me=C.nations[i0.me];
    const mine=C.provinces.filter(p=>p.owner===me.id);
    const foeProv=i0.foeProv;
    const stagePid=i0.stagePid;
    // Prefer a non-adjacent Belgian region so the move step is actually exercised when the map has one.
    const notAdj=mine.find(p=>!((p.neighbors||[]).includes(foeProv)));
    const cap=mine.find(p=>p.capital)||mine[0];
    const basePid=(notAdj||cap).id;
    const tip=document.getElementById("tipN"); if(tip)tip.click();
    await waitTurn();
    C.placeBase(me.id,basePid,"mil",false,false);
    await W(400);
    if(C.actionState&&C.actionState().phase==="player"&&!C.actionState().usedAction&&C.passTurn) C.passTurn();
    await W(3000); await waitTurn();
    C.buyUnit(me,"rifle",basePid,false);
    await W(400);
    if(C.actionState&&C.actionState().phase==="player"&&!C.actionState().usedAction&&C.passTurn) C.passTurn();
    await W(3000);
    C.declareWar(me.id,i0.foe); await W(500);
    let moved=false, attacks=0, recruits=0;
    for(let t=0;t<14&&C.provinces[foeProv].owner!==me.id;t++){
      await waitTurn();
      const info=C.tutorialMapInfo();
      const units=(C.getUnits?C.getUnits():[]).filter(u=>u.owner===me.id&&u.str>0);
      const ids=info.myUnits||units.map(u=>u.id);
      const atStage=units.filter(u=>u.pid===stagePid);
      const adjToFoe=units.filter(u=>u.pid===foeProv||((C.provinces[u.pid]&&C.provinces[u.pid].neighbors)||[]).includes(foeProv));
      if(ids.length&&stagePid>=0&&!adjToFoe.length){
        const fromAdj=units.filter(u=>((C.provinces[u.pid]&&C.provinces[u.pid].neighbors)||[]).includes(stagePid));
        const moveIds=(fromAdj.length?fromAdj:units).map(u=>u.id);
        C.tutOrder(moveIds,stagePid);
        moved=true;
        await W(3500);
        continue;
      }
      const attackIds=(atStage.length?atStage:adjToFoe.length?adjToFoe:units).map(u=>u.id);
      const od=attackIds.length?C.attackOdds(attackIds,foeProv):null;
      if(!od||od.chance<60){ C.buyUnit(me,"rifle",basePid,false); recruits++;
        await W(200);
        if(C.actionState&&C.actionState().phase==="player"&&!C.actionState().usedAction&&C.passTurn) C.passTurn();
      }
      else { C.tutOrder(attackIds,foeProv); attacks++; }
      await W(3500);
    }
    await new Promise(r=>setTimeout(r,800));
    const st=document.getElementById('tmapStay'); if(st)st.click();
    const nl=C.nations.find(n=>n.name==='Netherlands');
    const warAfter=!!C.declareWar(me.id,nl.id);
    const info=C.tutorialMapInfo();
    return {
      warAfter, selPanelTurn1:sel,
      won:C.provinces[foeProv].owner===me.id,
      done:info.done, log:C.actionLog?C.actionLog():null,
      errs:(window.__errs||[]).concat(window.__CF_ERRORS||[]).slice(0,8),
      provinces:C.provinces.length, nations:C.nations.length,
      stagePid, stageName:info.stageName, needMove:i0.needMove, basePid, baseName:(C.provinces[basePid]&&C.provinces[basePid].name),
      moved, attacks, recruits, steps:i0.steps, foeProv, foeName:(C.provinces[foeProv]&&C.provinces[foeProv].name)
    };
  })()`);
  const tut=r.value||r;
  console.log('TUTORIAL', JSON.stringify(tut));

  // 10-turn normal game as Germany on a fresh campaign in the same page
  const g=await ev(`(async function(){
    const W=ms=>new Promise(r=>setTimeout(r,ms));
    const C=window.CROWNFALL;
    const waitTurn=async()=>{
      for(let i=0;i<40;i++){
        const a=C.actionState&&C.actionState();
        if(a&&a.on&&a.phase==="player"&&!a.usedAction) return true;
        await W(200);
      }
      return false;
    };
    const errs0=((window.__errs||[]).concat(window.__CF_ERRORS||[])).length;
    C.newCampaign();
    const de=C.nations.find(n=>n.name==="Germany");
    C.startAs(de.id);
    await W(800);
    let turns=0, passed=0;
    for(let t=0;t<10;t++){
      const ok=await waitTurn();
      if(!ok) break;
      const a=C.actionState();
      C.passTurn();
      passed++; turns=a&&a.turn!=null?a.turn:t+1;
      await W(800);
    }
    const st=C.getState();
    const errs=((window.__errs||[]).concat(window.__CF_ERRORS||[])).slice(errs0,errs0+8);
    return {ok:errs.length===0&&passed===10, passed, turns, errs, provinces:st.provinces, nations:st.nations, year:st.year, month:st.month, player:de.name, errors:st.errors};
  })()`);
  const ger=g.value||g;
  console.log('GERMANY10', JSON.stringify(ger));
  if(!(tut&&tut.won&&tut.done&&Array.isArray(tut.errs)&&tut.errs.length===0&&tut.warAfter&&ger&&ger.ok)) process.exitCode=1;
}catch(e){console.error(e); process.exitCode=1;}finally{ch.kill(); process.exit(process.exitCode||0);}

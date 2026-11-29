// game's smoke test: loads the build, starts the Tutorial Map, plays base->recruit->war->attack. Usage: node smoke.mjs [port]
import {spawn} from 'child_process';
const PORT=+(process.argv[2]||9701), FILE='file:///workspace/crownfall-src/index.html';
const chromeBin=['google-chrome','chromium','chromium-browser'].find(b=>{try{require}catch(e){};return true;});
const ch=spawn('google-chrome',['--headless=new','--no-sandbox','--use-gl=swiftshader','--window-size=1280,800',`--remote-debugging-port=${PORT}`,`--user-data-dir=/tmp/smk${PORT}`,'--no-first-run','about:blank'],{stdio:'ignore'});
const W=ms=>new Promise(r=>setTimeout(r,ms));
try{
  let tabs; for(let i=0;i<50;i++){ try{ tabs=await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); break; }catch(e){ await W(200);} }
  const ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r);
  let id=0; const pend={}; ws.onmessage=m=>{const d=JSON.parse(m.data); if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id];}};
  const send=(method,params={})=>new Promise(r=>{const i=++id; pend[i]=r; ws.send(JSON.stringify({id:i,method,params}));});
  await send('Page.enable'); await send('Page.addScriptToEvaluateOnNewDocument',{source:'window.__errs=[];addEventListener("error",e=>__errs.push(String(e.message)));'});
  await send('Page.navigate',{url:FILE}); await W(6000);
  const ev=async expr=>(await send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true})).result;
  const r=await ev(`(async function(){
    const W=ms=>new Promise(r=>setTimeout(r,ms)); const C=window.CROWNFALL;
    document.getElementById("tTutMap").click(); await W(3000);
    const i0=C.tutorialMapInfo(), sel=getComputedStyle(document.getElementById("selPanel")||document.body).display;
    const me=C.nations[i0.me]; const cap=C.provinces.find(p=>p.owner===me.id);
    document.getElementById("tipN").click();
    C.placeBase(me.id,cap.id,"mil",false,false); await W(3000);
    C.buyUnit(me,"rifle",cap.id,false); await W(3000);
    C.declareWar(me.id,i0.foe); await W(500);
    for(let t=0;t<6&&C.provinces[i0.foeProv].owner!==me.id;t++){ const u=C.tutorialMapInfo().myUnits; const od=u.length?C.attackOdds(u,i0.foeProv):null; if(!od||od.chance<60)C.buyUnit(me,"rifle",cap.id,false); else C.tutOrder(u,i0.foeProv); await W(3500); }
    await new Promise(r=>setTimeout(r,800)); const st=document.getElementById('tmapStay'); if(st)st.click(); const nl=C.nations.find(n=>n.name==='Netherlands'); const warAfter=!!C.declareWar(me.id,nl.id); return {warAfter, selPanelTurn1:sel, won:C.provinces[i0.foeProv].owner===me.id, done:C.tutorialMapInfo().done, log:C.actionLog(), errs:window.__errs.slice(0,5)}; })()`);
  console.log(JSON.stringify(r.value||r));
}catch(e){console.error(e);}finally{ch.kill();process.exit(0);}

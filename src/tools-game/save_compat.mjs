// Headless save-compat test: 276 live save must not load on the v2.6 region map;
// a stage save must still load via Continue. Usage: node save_compat.mjs
import {spawn} from 'child_process';
import {writeFileSync} from 'fs';

const LIVE_PORT=9720, STAGE_PORT=9721;
const LIVE_URL=`http://127.0.0.1:${LIVE_PORT}/index.html`;
const STAGE_URL=`http://127.0.0.1:${STAGE_PORT}/index.html`;
const MSG="This save is from the older 276-province map and can't be loaded in v2.6. Start a new campaign.";
const W=ms=>new Promise(r=>setTimeout(r,ms));

function serve(port, dir){
  const p=spawn('python3',['-m','http.server',String(port),'--bind','127.0.0.1','--directory',dir],{stdio:'ignore'});
  return p;
}
function chrome(port){
  return spawn('google-chrome',['--headless=new','--no-sandbox','--use-gl=swiftshader','--window-size=1280,800',`--remote-debugging-port=${port}`,`--user-data-dir=/tmp/smk-save-${port}`,'--no-first-run','about:blank'],{stdio:'ignore'});
}
async function attach(dbgPort){
  let tabs;
  for(let i=0;i<50;i++){
    try{ tabs=await (await fetch(`http://127.0.0.1:${dbgPort}/json`)).json(); break; }catch(e){ await W(200); }
  }
  if(!tabs) throw new Error('chrome debug port '+dbgPort+' did not open');
  const page=tabs.find(t=>t.type==='page');
  const ws=new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r=>ws.onopen=r);
  let id=0; const pend={};
  ws.onmessage=m=>{const d=JSON.parse(m.data); if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id];}};
  const send=(method,params={})=>new Promise(r=>{const i=++id; pend[i]=r; ws.send(JSON.stringify({id:i,method,params}));});
  const ev=async expr=>{
    const res=await send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true});
    if(res.result&&res.result.exceptionDetails){
      const e=res.result.exceptionDetails;
      throw new Error('page: '+(e.exception&&(e.exception.description||e.exception.value)||e.text||JSON.stringify(e)));
    }
    const r=res.result||res;
    return r.result||r;
  };
  return {ws,send,ev,close(){ try{ws.close();}catch(e){} }};
}

const liveHttp=serve(LIVE_PORT,'/workspace/crownfall-src');
const stageHttp=serve(STAGE_PORT,'/workspace/cf-v26-stage');
await W(400);
const chLive=chrome(9730);
const chStage=chrome(9731);
const out={};

try{
  // ---- (1) create a save on the LIVE 276 build ----
  const live=await attach(9730);
  await live.send('Page.enable');
  await live.send('Page.addScriptToEvaluateOnNewDocument',{source:'window.__errs=[];addEventListener("error",e=>__errs.push(String(e.message)));'});
  await live.send('Page.navigate',{url:LIVE_URL}); await W(6000);
  const liveSave=await live.ev(`(async function(){
    const W=ms=>new Promise(r=>setTimeout(r,ms));
    const C=window.CROWNFALL;
    C.newCampaign();
    const de=C.nations.find(n=>n.name==="Germany");
    C.startAs(de.id);
    await W(800);
    const snap=C.save();
    localStorage.setItem("crownfall-world-v6", JSON.stringify(snap));
    const raw=localStorage.getItem("crownfall-world-v6");
    const parsed=JSON.parse(raw);
    return {
      ok:!!raw, provCount:parsed.provinces&&parsed.provinces.length,
      hasMapProv:parsed.mapProv!=null, mapProv:parsed.mapProv??null,
      units:(parsed.units||[]).length, nationCount:parsed.nations&&parsed.nations.length,
      phase:parsed.phase, player:parsed.player, rawLen:raw.length,
      errs:(window.__errs||[]).concat(window.__CF_ERRORS||[]).slice(0,8),
      raw
    };
  })()`);
  const liveVal=liveSave.value||liveSave;
  if(!liveVal||!liveVal.raw) throw new Error('failed to capture live save: '+JSON.stringify(liveVal));
  writeFileSync('/tmp/cf-live-276-save.json', liveVal.raw);
  out.live={ok:liveVal.ok, provCount:liveVal.provCount, hasMapProv:liveVal.hasMapProv, mapProv:liveVal.mapProv, units:liveVal.units, nationCount:liveVal.nationCount, phase:liveVal.phase, player:liveVal.player, rawLen:liveVal.rawLen, errs:liveVal.errs};
  console.log('LIVE_SAVE', JSON.stringify(out.live));
  live.close();

  // ---- (2) inject into the stage build, click Continue ----
  const stage=await attach(9731);
  await stage.send('Page.enable');
  await stage.send('Page.addScriptToEvaluateOnNewDocument',{source:
    `try{localStorage.setItem("crownfall-world-v6", ${JSON.stringify(liveVal.raw)});}catch(e){}
     window.__errs=[];addEventListener("error",e=>__errs.push(String(e.message)));`
  });
  await stage.send('Page.navigate',{url:STAGE_URL}); await W(6000);
  const refused=await stage.ev(`(async function(){
    const W=ms=>new Promise(r=>setTimeout(r,ms));
    const C=window.CROWNFALL;
    const before=C.getState();
    const title0=getComputedStyle(document.getElementById("title")).display;
    const btn=document.getElementById("tCont");
    const disabledBefore=!!btn.disabled;
    btn.disabled=false;
    btn.click();
    await W(800);
    const warn=document.getElementById("tMapWarn");
    const toastTxt=[...document.querySelectorAll("#toast .tx")].map(el=>el.textContent).join(" | ");
    const after=C.getState();
    const title=document.getElementById("title");
    return {
      titleBefore:title0,
      titleAfter:getComputedStyle(title).display,
      titleDisplay:title.style.display,
      phaseBefore:before.phase, phaseAfter:after.phase,
      playerAfter:after.player,
      provinces:after.provinces, nations:after.nations,
      disabledBefore,
      warnText:warn?warn.textContent:"",
      warnVisible:!!(warn&&warn.style.display!=="none"&&warn.textContent),
      toastTxt,
      messageShown: !!(warn&&warn.textContent&&warn.textContent.includes("276-province")) || toastTxt.includes("276-province"),
      message: (warn&&warn.textContent)||toastTxt,
      errs:(window.__errs||[]).concat(window.__CF_ERRORS||[]).slice(0,8)
    };
  })()`);
  const ref=refused.value||refused;
  out.refuse=ref;
  console.log('REFUSE_OLD', JSON.stringify(ref));

  const newGame=await stage.ev(`(async function(){
    const W=ms=>new Promise(r=>setTimeout(r,ms));
    const C=window.CROWNFALL;
    document.getElementById("tNew").click();
    await W(1200);
    const st=C.getState();
    const title=document.getElementById("title");
    const de=C.nations.find(n=>n.name==="Germany");
    C.startAs(de.id);
    await W(600);
    const st2=C.getState();
    return {
      afterNew:{phase:st.phase, title:getComputedStyle(title).display, provinces:st.provinces, player:st.player},
      afterStart:{phase:st2.phase, player:st2.player, playerName:de.name, provinces:st2.provinces, year:st2.year},
      errs:(window.__errs||[]).concat(window.__CF_ERRORS||[]).slice(0,8)
    };
  })()`);
  const ng=newGame.value||newGame;
  out.newGame=ng;
  console.log('NEW_GAME', JSON.stringify(ng));
  stage.close();

  // ---- (3) a save made on the stage build still loads via Continue ----
  const stage2ch=chrome(9732);
  await W(400);
  const s2=await attach(9732);
  await s2.send('Page.enable');
  await s2.send('Page.addScriptToEvaluateOnNewDocument',{source:'window.__errs=[];addEventListener("error",e=>__errs.push(String(e.message)));'});
  await s2.send('Page.navigate',{url:STAGE_URL}); await W(6000);
  const made=await s2.ev(`(async function(){
    const W=ms=>new Promise(r=>setTimeout(r,ms));
    const C=window.CROWNFALL;
    C.newCampaign();
    const de=C.nations.find(n=>n.name==="Germany");
    C.startAs(de.id);
    await W(800);
    const snap=C.save();
    localStorage.setItem("crownfall-world-v6", JSON.stringify(snap));
    return {mapProv:snap.mapProv, provCount:snap.provinces.length, phase:snap.phase, player:snap.player, year:snap.year, month:snap.month};
  })()`);
  const madeVal=made.value||made;
  out.stageSave=madeVal;
  console.log('STAGE_SAVE', JSON.stringify(madeVal));
  // reload and Continue
  await s2.send('Page.navigate',{url:STAGE_URL}); await W(6000);
  const loaded=await s2.ev(`(async function(){
    const W=ms=>new Promise(r=>setTimeout(r,ms));
    const C=window.CROWNFALL;
    const has=!!localStorage.getItem("crownfall-world-v6");
    const parsed=JSON.parse(localStorage.getItem("crownfall-world-v6")||"null");
    document.getElementById("tCont").click();
    await W(1000);
    const st=C.getState();
    const title=document.getElementById("title");
    const warn=document.getElementById("tMapWarn");
    const de=C.nations.find(n=>n.name==="Germany");
    return {
      has, mapProv:parsed&&parsed.mapProv, saveProvs:parsed&&parsed.provinces&&parsed.provinces.length,
      phase:st.phase, player:st.player, playerName:de&&st.player===de.id?de.name:null,
      year:st.year, month:st.month, provinces:st.provinces,
      titleDisplay:getComputedStyle(title).display,
      warnShown:!!(warn&&warn.style.display!=="none"&&warn.offsetParent!==null),
      errs:(window.__errs||[]).concat(window.__CF_ERRORS||[]).slice(0,8)
    };
  })()`);
  const ld=loaded.value||loaded;
  out.stageLoad=ld;
  console.log('STAGE_LOAD', JSON.stringify(ld));
  s2.close();
  stage2ch.kill();

  const okLive=out.live.ok && out.live.provCount===276 && out.live.hasMapProv===false && (out.live.errs||[]).length===0;
  const okRefuse=out.refuse.messageShown && out.refuse.message.includes("276-province") && out.refuse.phaseAfter!=="play"
    && (out.refuse.titleAfter==="flex"||out.refuse.titleDisplay==="flex") && (out.refuse.errs||[]).length===0
    && out.refuse.provinces===1027;
  const okNew=out.newGame.afterNew.phase==="pick" && out.newGame.afterStart.phase==="play" && out.newGame.afterStart.playerName==="Germany"
    && (out.newGame.errs||[]).length===0 && out.newGame.afterStart.provinces===1027;
  const okStage=out.stageSave.mapProv===1027 && out.stageLoad.phase==="play" && out.stageLoad.playerName==="Germany"
    && out.stageLoad.provinces===1027 && (out.stageLoad.errs||[]).length===0 && out.stageLoad.warnShown===false;
  out.pass={okLive,okRefuse,okNew,okStage};
  console.log('SUMMARY', JSON.stringify(out.pass));
  if(!(okLive&&okRefuse&&okNew&&okStage)) process.exitCode=1;
}catch(e){
  console.error(e);
  process.exitCode=1;
}finally{
  try{chLive.kill();}catch(e){}
  try{chStage.kill();}catch(e){}
  try{liveHttp.kill();}catch(e){}
  try{stageHttp.kill();}catch(e){}
  process.exit(process.exitCode||0);
}

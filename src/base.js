
"use strict";
const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const TICK = 700, WIN = 0.9, SAVEKEY = "crownfall-world-v6", TIPKEY = "crownfall-tips";
const $ = id => document.getElementById(id);
const canvas = $("c"), ctx = canvas.getContext("2d");
const tipEl = $("tip");

function clamp(v,a,b){return Math.max(a,Math.min(b,v));}
function lerp(a,b,t){return a+(b-a)*t;}
function fmt(n){if(!Number.isFinite(n))return "—";const s=n<0?"-":"";n=Math.abs(n);if(n>=1e6)return s+(n/1e6).toFixed(1)+"M";if(n>=1000)return s+(n>=1e4?(n/1e3).toFixed(1)+"K":Math.round(n).toLocaleString("en-US"));return s+String(Math.round(n));}
function fmtDelta(n){if(!Number.isFinite(n))return "—";const s=n>0?"+":(n<0?"-":"");n=Math.abs(n);return s+fmt(n);}
function hexRgb(h){
  if(!h)return {r:128,g:128,b:128};
  if(typeof h==="string"&&h[0]==="#"){
    let s=h.slice(1); if(s.length===3)s=s[0]+s[0]+s[1]+s[1]+s[2]+s[2];
    const n=parseInt(s,16); if(Number.isFinite(n))return {r:(n>>16)&255,g:(n>>8)&255,b:n&255};
  }
  const m=typeof h==="string"&&h.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if(m)return {r:+m[1],g:+m[2],b:+m[3]};
  return {r:128,g:128,b:128};
}
function rgb(r,g,b,a){return a==null?`rgb(${r|0},${g|0},${b|0})`:`rgba(${r|0},${g|0},${b|0},${a})`;}
function shade(h,k){const c=hexRgb(h);return rgb(clamp(c.r*k,0,255),clamp(c.g*k,0,255),clamp(c.b*k,0,255));}
function dist(a,b){return Math.hypot(a.x-b.x,a.y-b.y);}
function pointInPoly(x,y,poly){let ins=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const xi=poly[i].x,yi=poly[i].y,xj=poly[j].x,yj=poly[j].y;if(((yi>y)!==(yj>y))&&(x<(xj-xi)*(y-yi)/((yj-yi)||1e-12)+xi))ins=!ins;}return ins;}

/* ---------------- Audio ---------------- */
let actx=null, muted=false;
function ensureAudio(){if(!actx){try{actx=new (window.AudioContext||window.webkitAudioContext)();}catch(e){}}}
function tone(freq,dur,type,vol,slide){if(muted||!actx)return;const t=actx.currentTime,o=actx.createOscillator(),g=actx.createGain();o.type=type||"sine";o.frequency.setValueAtTime(freq,t);if(slide)o.frequency.exponentialRampToValueAtTime(slide,t+dur);g.gain.setValueAtTime(vol||0.05,t);g.gain.exponentialRampToValueAtTime(0.001,t+dur);o.connect(g);g.connect(actx.destination);o.start(t);o.stop(t+dur+0.02);}
function noise(dur,vol,freq){if(muted||!actx)return;const n=actx.createBuffer(1,actx.sampleRate*dur,actx.sampleRate);const d=n.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/d.length,1.6);const s=actx.createBufferSource();s.buffer=n;const f=actx.createBiquadFilter();f.type="lowpass";f.frequency.value=freq||400;const g=actx.createGain();g.gain.value=vol||0.08;s.connect(f);f.connect(g);g.connect(actx.destination);s.start();}
const SFX={click(){tone(520,.05,"triangle",.04);},war(){tone(140,.35,"sawtooth",.06,80);},peace(){tone(440,.15,"sine",.05);setTimeout(()=>tone(660,.2,"sine",.04),80);},cap(){tone(300,.12,"square",.035,180);},un(){tone(660,.18,"sine",.05);setTimeout(()=>tone(880,.25,"sine",.045),160);},boom(){tone(880,.2,"triangle",.05);},nuke(){noise(.7,.12,220);tone(70,.8,"sine",.08,40);},ally(){tone(520,.12,"sine",.04);tone(780,.18,"sine",.035);},lose(){tone(200,.4,"sawtooth",.06,80);},win(){tone(523,.2,"sine",.05);setTimeout(()=>tone(659,.25,"sine",.05),140);setTimeout(()=>tone(784,.4,"sine",.05),280);}};

/* ---------------- Unpack world ---------------- */
const RAW = JSON.parse($("worlddata").textContent);
const WW=RAW.w, WH=RAW.h;
const nations=[], provinces=[];
function unpackRing(arr){const r=[];for(let i=0;i<arr.length;i+=2)r.push({x:arr[i],y:arr[i+1]});return r;}
RAW.nations.forEach(n=>{
  nations.push({
    id:n.id,name:n.name,iso:n.iso,color:n.color,basePop:n.pop,baseGdp:n.gdp,
    pop:n.pop,gdp:0,army:Math.max(20,n.army0),tech:n.tech0,money:Math.sqrt(Math.max(1,n.gdp))*18+400,
    budget:{eco:40,mil:40,res:20},alive:true,wars:[],truce:{},allies:[],
    lastWarMonth:-36,lastOffensive:-48,maxWars:1,aiTimer:2+((n.id*7)%5),personality:"peaceful",
    warExh:0,ledger:{income:0,upkeep:0,recruit:0,war:0,net:0},baseProvs:0,
    navy:0,rp:0,techs:{},tech0:n.tech0,overlord:-1,puppets:[],puppetAge:0,
    sanction:0,trade:0,condemned:0,expelled:0,boom:0,revolt:0,nukes:0,nukeCD:0,nukeArmed:false,
    tax:20,conscript:1,tariffs:{},debt:0,manpower:0,rq:[],rqueue:[],trainQ:[],ships:{},stability:70
  });
});
function assignPersonality(n){
  const r=(n.id*17 + (n.iso||"XX").charCodeAt(0)*3)%100;
  let p=r<52?"peaceful":(r<86?"opportunist":"expansionist");
  if(["USA","CHN","RUS","IND","GBR","FRA","DEU","JPN"].includes(n.iso)&&p==="peaceful") p="opportunist";
  n.personality=p;
  n.maxWars=p==="expansionist"?2:1;
}
nations.forEach(assignPersonality);
RAW.provinces.forEach(p=>{
  const rings=p.r.map(unpackRing), holes=(p.h||[]).map(unpackRing);
  const path=new Path2D();
  const add=(ring,close)=>{path.moveTo(ring[0].x,ring[0].y);for(let i=1;i<ring.length;i++)path.lineTo(ring[i].x,ring[i].y);if(close)path.closePath();};
  rings.forEach(r=>add(r,true)); holes.forEach(h=>add(h,true));
  provinces.push({
    id:p.id,name:p.name,nid:p.nid,owner:p.nid,rings,holes,path,
    bb:{x0:p.bb[0],y0:p.bb[1],x1:p.bb[2],y1:p.bb[3]},
    cx:p.cx,cy:p.cy,pop:p.pop,wealth:p.w,dev:1,capital:!!p.cap,coastal:!!p.co,
    neighbors:p.n||[], sea:p.s||[], capture:{}, flash:0, nukeScar:0
  });
});
function allAdj(p){return p.neighbors.concat(p.sea||[]);}
function calcGdp(n){
  let g=0;
  for(const p of provinces){
    if(p.owner!==n.id||!n.alive)continue;
    const w=Number.isFinite(p.wealth)?p.wealth:0, dev=Number.isFinite(p.dev)?p.dev:1, pop=Number.isFinite(p.pop)?p.pop:0;
    g+=w*dev*(pop/1000)*0.22*(p.nukeScar?0.45:1);
  }
  return Number.isFinite(g)?g:0;
}
function syncStartEconomy(){
  for(const n of nations){
    n.baseProvs=n.baseProvs||nCount(n.id);
    n.gdp=calcGdp(n);
    if(!Number.isFinite(n.money)) n.money=Math.sqrt(Math.max(1,n.baseGdp||1))*18+400;
    if(n.warExh==null)n.warExh=0;
    if(n.lastOffensive==null)n.lastOffensive=-48;
    if(!n.techs)n.techs={};
    if(n.rp==null)n.rp=0;
    if(n.overlord==null)n.overlord=-1;
    if(!n.puppets)n.puppets=[];
    if(n.tech0==null)n.tech0=n.tech||1;
    if(!n.navy) n.navy=startNavy(n);
    ensureEcon(n);
    if(!n.manpower) n.manpower=Math.max(2000,(n.pop||0)*0.0035);
    previewLedger(n);
  }
}
function warPower(n){
  if(!n||!n.alive)return 0;
  let p=Math.max(0,n.army)*Math.max(0.6,n.tech)+Math.max(0,n.gdp)*0.12+nCount(n.id)*40;
  if(n.wars&&n.wars.length)p/=(1+n.wars.length*0.5);
  if((n.warExh||0)>25)p*=1-Math.min(0.4,(n.warExh||0)/220);
  if(n.money<0)p*=0.72;
  return p;
}
function defensePower(target, attId){
  let p=warPower(target);
  for(const al of (target.allies||[])){
    const A=nations[al];
    if(!A||!A.alive||al===attId||atWar(al,attId))continue;
    if((A.wars||[]).length>=(A.maxWars||1))continue;
    const honor=A.personality==="peaceful"?0.75:A.personality==="expansionist"?0.4:0.55;
    p+=warPower(A)*honor*0.65;
  }
  return p;
}
function isRunaway(o){
  if(!o||!o.alive)return false;
  const start=Math.max(1,o.baseProvs||1), now=nCount(o.id);
  return now>=Math.max(start+6, Math.ceil(start*2.2), Math.ceil(provinces.length*0.08));
}
function canAffordWar(n){
  const upkeep=Math.max(0,n.army)*0.012;
  if(n.money<upkeep*5+80)return false;
  if(n.ledger&&n.ledger.net<0&&n.money<upkeep*12)return false;
  return true;
}
function previewLedger(n){
  if(!n||!n.alive)return;
  const gdp=Number.isFinite(n.gdp)&&n.gdp>0?n.gdp:calcGdp(n);
  let income=Math.pow(Math.max(1,gdp),0.72)*1.15;
  if(n.sanction>0)income*=0.7; if(n.trade>0)income*=1.14*techMul(n,"trade",1); if(n.boom>0)income*=1.22; if(n.revolt>0)income*=0.75;
  if(typeof state!=="undefined"&&state.congress&&state.congress.armsLimit>0)income*=1.02;
  income*=techMul(n,"income",1);
  if(typeof applyTaxTariff==="function") income=applyTaxTariff(n,income,true);
  const upkeep=Math.max(0,n.army)*0.012*techMul(n,"upkeepA",1);
  const navyUp=Math.max(0,n.navy||0)*0.02*techMul(n,"upkeepN",1);
  const baseUp=typeof nationBaseUpkeep==="function"?nationBaseUpkeep(n.id):0;
  const warCost=(n.wars&&n.wars.length)?(upkeep*0.16+10*n.wars.length):0;
  let tribute=0;
  if(typeof isPuppet==="function"&&isPuppet(n)) tribute=income*0.22;
  n.ledger={income,upkeep,recruit:0,war:warCost,navy:navyUp,bases:baseUp,tribute,net:income-upkeep-navyUp-baseUp-warCost-tribute};
}

/* ---------------- Tech tree, navy, puppets, achievements, stats ---------------- */
const TECHS=[
  {id:"book",name:"Bookkeeping",branch:"eco",cost:35,req:[],desc:"+6% income",fx:{income:1.06}},
  {id:"bank",name:"National Bank",branch:"eco",cost:55,req:["book"],desc:"+8% income",fx:{income:1.08}},
  {id:"industry",name:"Industrialization",branch:"eco",cost:85,req:["bank"],desc:"Provinces develop faster",fx:{dev:1.35,income:1.04}},
  {id:"ftrade",name:"Free Trade",branch:"eco",cost:85,req:["bank"],desc:"+5% income, stronger trade pacts",fx:{income:1.05,trade:1.2}},
  {id:"infra",name:"Modern Infrastructure",branch:"eco",cost:130,req:["industry"],desc:"+10% income and faster population growth",fx:{income:1.10,pop:0.001}},
  {id:"markets",name:"Global Markets",branch:"eco",cost:190,req:["infra","ftrade"],desc:"+12% income",fx:{income:1.12}},
  {id:"standing",name:"Standing Army",branch:"mil",cost:40,req:[],desc:"+12% manpower cap",fx:{maxA:1.12}},
  {id:"rifle",name:"Rifling",branch:"mil",cost:65,req:["standing"],desc:"+8% army strength",fx:{atk:1.08}},
  {id:"staff",name:"General Staff",branch:"mil",cost:90,req:["rifle"],desc:"+12% capture speed",fx:{cap:1.12}},
  {id:"artillery",name:"Artillery Corps",branch:"mil",cost:120,req:["staff"],desc:"+10% strength, +8% capture",fx:{atk:1.10,cap:1.08}},
  {id:"mech",name:"Mechanization",branch:"mil",cost:160,req:["artillery"],desc:"−12% army upkeep",fx:{upkeepA:0.88,maxA:1.06}},
  {id:"nukeprog",name:"Nuclear Program",branch:"mil",cost:260,req:["mech","markets"],desc:"Unlocks nuclear weapons",fx:{nuke:1}},
  {id:"yards",name:"Shipyards",branch:"navy",cost:40,req:[],desc:"+30% fleet construction",fx:{navyBuild:1.3}},
  {id:"merchant",name:"Merchant Marine",branch:"navy",cost:70,req:["yards"],desc:"−15% navy upkeep",fx:{upkeepN:0.85}},
  {id:"dread",name:"Dreadnoughts",branch:"navy",cost:100,req:["merchant"],desc:"+18% naval combat",fx:{navyAtk:1.18}},
  {id:"navalair",name:"Naval Aviation",branch:"navy",cost:140,req:["dread"],desc:"+15% naval combat, better landings",fx:{navyAtk:1.15,invade:1.2}},
  {id:"bluewater",name:"Blue-Water Navy",branch:"navy",cost:190,req:["navalair"],desc:"Cheaper invasions, stronger fleets",fx:{invadeCost:0.75,navyAtk:1.12}},
  {id:"foreign",name:"Foreign Office",branch:"dip",cost:45,req:[],desc:"Diplomacy recovers faster",fx:{}},
  {id:"embassy",name:"Embassy Network",branch:"dip",cost:75,req:["foreign"],desc:"Alliances are easier to keep",fx:{}},
  {id:"intl",name:"International Law",branch:"dip",cost:110,req:["embassy"],desc:"+25% Congress vote weight",fx:{vote:1.25}},
  {id:"hegemony",name:"Hegemony",branch:"dip",cost:170,req:["intl","staff"],desc:"+25% tribute, faster annexation",fx:{tribute:1.25,annex:1}}
];
const TECH_BRANCH={eco:"Economy",mil:"Military",navy:"Navy",dip:"Diplomacy"};
const ACHIEVEMENTS=[
  {id:"first_war",name:"Call to Arms",desc:"Declare a war."},
  {id:"first_cap",name:"First Blood",desc:"Capture a province."},
  {id:"first_kill",name:"Nation Breaker",desc:"Fully annex a country."},
  {id:"puppet1",name:"Sovereign in Name",desc:"Install a puppet government."},
  {id:"puppet3",name:"Puppet Master",desc:"Have three puppets at once."},
  {id:"invasion",name:"Beachhead",desc:"Win a naval invasion."},
  {id:"naval_win",name:"Admiral",desc:"Win a naval battle."},
  {id:"congress_win",name:"Statesman",desc:"Pass a World Congress resolution you proposed."},
  {id:"tiny20",name:"Tiny Titan",desc:"Survive 20 years starting as a small nation."},
  {id:"world",name:"Earth Under One Flag",desc:"Control 90% of the world."},
  {id:"peace",name:"Peacemaker",desc:"Sign a peace treaty."},
  {id:"ally",name:"Entente",desc:"Form an alliance."},
  {id:"continent",name:"Continental",desc:"Control most of a continent."},
  {id:"nukes",name:"Nuclear Club",desc:"Complete the Nuclear Program."},
  {id:"pacifist",name:"Twenty Years' Peace",desc:"Go 20 years without declaring a war."},
  {id:"econ5",name:"Economic Miracle",desc:"Grow GDP to five times its starting size."},
  {id:"army2",name:"Great Host",desc:"Double your starting army."},
  {id:"liberator",name:"Liberator",desc:"Release a puppet."},
  {id:"annex_pup",name:"Iron Crown",desc:"Annex a puppet."},
  {id:"number1",name:"Great Power",desc:"Hold the most provinces in the world."},
  {id:"scholar",name:"Academy",desc:"Unlock ten technologies."},
  {id:"island",name:"Island Hopper",desc:"Take a province you do not share a land border with."}
];
const ACHKEY="crownfall-achs-v1";
function loadAchs(){try{return JSON.parse(localStorage.getItem(ACHKEY)||"{}")||{};}catch(e){return {};}}
function saveAchs(a){try{localStorage.setItem(ACHKEY,JSON.stringify(a));}catch(e){}}
function unlockAch(id){
  const def=ACHIEVEMENTS.find(a=>a.id===id); if(!def)return false;
  const all=loadAchs();
  if(all[id]) return false;
  all[id]={at:Date.now(), year:state.year, month:state.month};
  saveAchs(all);
  if(!state.runAchs)state.runAchs=[];
  if(!state.runAchs.includes(id))state.runAchs.push(id);
  notify("Achievement: "+def.name+" — "+def.desc,"good","important");
  return true;
}

function hasTech(n,id){return !!(n&&n.techs&&n.techs[id]);}
function techMul(n,key,base){
  let v=base==null?1:base;
  if(!n||!n.techs)return v;
  for(const t of TECHS){ if(n.techs[t.id]&&t.fx&&t.fx[key]!=null) v*=t.fx[key]; }
  return v;
}
function techAdd(n,key){
  let v=0; if(!n||!n.techs)return v;
  for(const t of TECHS){ if(n.techs[t.id]&&t.fx&&t.fx[key]!=null) v+=t.fx[key]; }
  return v;
}
function techAvail(n,t){
  if(!n||hasTech(n,t.id))return false;
  return (t.req||[]).every(r=>hasTech(n,r));
}
function techCost(t){return t.cost;}
function unlockTech(n,id,silent){
  const t=TECHS.find(x=>x.id===id); if(!t||!n||hasTech(n,id)||!techAvail(n,t))return false;
  const c=techCost(t);
  if((n.rp||0)<c)return false;
  n.rp-=c; if(!n.techs)n.techs={}; n.techs[id]=true;
  refreshCombatTech(n);
  if(t.fx&&t.fx.nuke){n.nukeArmed=true; n.nukes=Math.max(n.nukes||0,1); if(n.id===state.player){log("ev",n.name+" has developed nuclear weapons."); unlockAch("nukes");}}
  if(n.id===state.player){log("ev",n.name+" researched "+t.name+"."); if(Object.keys(n.techs).length>=10)unlockAch("scholar");}
  if(!silent&&n.id===state.player) notify("Researched "+t.name+".","good","important");
  return true;
}
function refreshCombatTech(n){
  const mil=TECHS.filter(t=>t.branch==="mil"&&hasTech(n,t.id)).length;
  const oth=TECHS.filter(t=>t.branch!=="mil"&&hasTech(n,t.id)).length;
  const base=n.tech0!=null?n.tech0:(n.tech||1);
  n.tech=Math.min(5, base + mil*0.08 + oth*0.02);
}

function hasPort(n){
  if(!n||!n.alive)return false;
  for(const p of provinces){if(p.owner===n.id&&p.coastal)return true;}
  return false;
}
function portCount(n){let c=0; for(const p of provinces)if(p.owner===n.id&&p.coastal)c++; return c;}
function startNavy(n){
  const ports=portCount(n); if(!ports)return 0;
  const sea={GBR:2.0,JPN:1.7,USA:1.55,FRA:1.35,ITA:1.2,RUS:1.15,DEU:1.15,NLD:1.35,ESP:1.15,AUS:1.25,CHN:1.2,IND:1.05,KOR:1.25,TUR:1.1};
  const m=sea[n.iso]||1;
  return Math.max(4, Math.sqrt(Math.max(1,n.baseGdp||1))*0.07*m*Math.sqrt(ports)+ports*6);
}
function navyMax(n){
  const ports=Math.max(1,portCount(n));
  return ports*220* (hasTech(n,"yards")?1.25:1) + Math.sqrt(Math.max(1,n.pop))*0.15;
}
function navyPower(n){
  if(!n||!n.alive)return 0;
  let v=Math.max(0,n.navy||0)*techMul(n,"navyAtk",1)*(0.92+n.tech*0.06);
  if(n.puppets)for(const id of n.puppets){const p=nations[id]; if(p&&p.alive)v+=navyPower(p)*0.4;}
  return v;
}
function navalSuperiority(att,def){return navyPower(att)/(navyPower(def)+1);}
function closestPortDist(attId,pid){
  const q=provinces[pid]; if(!q)return 80;
  let best=80;
  for(const p of provinces){
    if(p.owner!==attId||!p.coastal)continue;
    const d=pairDistDeg(p.id,q.id);
    if(d<best)best=d;
  }
  return best;
}
function invasionCost(att,pid){
  const p=provinces[pid]; if(!p)return 9999;
  const d=closestPortDist(att.id,pid);
  const base=140+d*6+Math.min(400,p.pop/6e5);
  return Math.max(80,Math.round(base*techMul(att,"invadeCost",1)));
}
function invasionOdds(att,def,pid){
  const sup=navalSuperiority(att,def);
  const bonus=techMul(att,"invade",1);
  const score=sup*bonus*(att.id===state.player?1.1:1);
  let label="Poor"; if(score>=1.6)label="Favorable"; else if(score>=1.15)label="Even"; else if(score<0.7)label="Desperate";
  return {sup, score, label, pct:Math.max(5,Math.min(92, Math.round(22+(score-0.5)*38)))};
}
function canInvade(att,pid){
  const p=provinces[pid], A=nations[att];
  if(!p||!A||p.owner===att)return "Invalid target.";
  if(!p.coastal) return "That province is landlocked. Invade a coastal province, request military access to march in, or drop Paratroopers.";
  const D=nations[p.owner]; if(!D||!D.alive)return "No defender.";
  if(!atWar(att,p.owner))return "Declare war first, then invade by sea.";
  if(!hasPort(A))return "You need a port of your own to launch an invasion.";
  if((state.invasions||[]).some(inv=>inv.att===att&&inv.pid===pid&&inv.progress>=0)) return "A landing is already underway.";
  const cost=invasionCost(A,pid);
  if(A.money<cost)return "Need "+fmt(cost)+" cr for transports.";
  return null;
}
function launchInvasion(attId,pid,silent){
  const err=canInvade(attId,pid); if(err){ if(!silent&&attId===state.player)feedback(err,"war",true); return false; }
  const att=nations[attId], p=provinces[pid], def=nations[p.owner];
  const cost=invasionCost(att,pid);
  att.money-=cost; att.navy=Math.max(0,att.navy*0.98);
  if(!state.invasions)state.invasions=[];
  state.invasions.push({att:attId,def:p.owner,pid,progress:8,cost});
  if(!silent){log("war",att.name+" launched a naval invasion of "+p.name+" ("+def.name+")."); if(attId===state.player||p.owner===state.player)notify(att.name+" is landing at "+p.name+".","war","info");}
  return true;
}
function tickInvasions(){
  if(!state.invasions)return;
  const keep=[];
  for(const inv of state.invasions){
    const att=nations[inv.att], def=nations[inv.def], p=provinces[inv.pid];
    if(!att||!att.alive||!def||!def.alive||!p||p.owner!==inv.def||!atWar(inv.att,inv.def)) continue;
    const odds=invasionOdds(att,def,inv.pid);
    // naval clash around the landing
    const a=navyPower(att), d=navyPower(def);
    const hit=0.012+Math.random()*0.01;
    if(a>d){ def.navy=Math.max(0,def.navy*(1-hit*1.15)); att.navy=Math.max(0,att.navy*(1-hit*0.45)); if(att.id===state.player)unlockAch("naval_win"); }
    else { att.navy=Math.max(0,att.navy*(1-hit*1.2)); def.navy=Math.max(0,def.navy*(1-hit*0.5)); }
    const pace=(odds.score*14)*techMul(att,"invade",1)*(att.id===state.player?1.15:1)*(odds.sup>=1.05?1:odds.sup>=0.7?0.55:0.32);
    inv.progress+=Math.min(24, Math.max(2, pace));
    if(odds.sup<0.85 && Math.random()<0.2) inv.progress-=6;
    if(inv.progress<=0 && odds.sup<0.55 && Math.random()<0.35){ /* landing broken up */ continue; }
    if(inv.progress>=100){
      applyCap(p,att,def,true);
      if(typeof beachheadUnits==="function") beachheadUnits(att.id,p.id);
      else {
        const str=Math.min((att.army||0)*0.12,12000);
        if(str>400) spawnUnit(att.id,p.id,str,"inf");
      }
      if(att.id===state.player){unlockAch("invasion"); unlockAch("island");}
      log("cap",att.name+" established a beachhead at "+p.name+".");
      continue;
    }
    if(inv.progress<=0){
      if(att.id===state.player||def.id===state.player)log("war",att.name+"'s landing at "+p.name+" was thrown back.");
      continue;
    }
    keep.push(inv);
  }
  state.invasions=keep;
}
function tickNavalSkirmish(){
  // Light fleet clashes when at war with a short sea front (not a transcontinental teleport).
  for(const n of nations){
    if(!n.alive||!n.wars.length||!n.navy)continue;
    for(const oid of n.wars){
      if(oid<=n.id)continue;
      const o=nations[oid]; if(!o||!o.alive||!o.navy)continue;
      const sea=warPairs(n.id,oid).some(pr=>pr[2]);
      const inv=(state.invasions||[]).some(i=>(i.att===n.id&&i.def===oid)||(i.att===oid&&i.def===n.id));
      if(!sea&&!inv)continue;
      const a=navyPower(n), b=navyPower(o), tot=a+b+1;
      const da=0.008*(b/tot)* (0.9+Math.random()*0.2);
      const db=0.008*(a/tot)* (0.9+Math.random()*0.2);
      n.navy=Math.max(0,n.navy*(1-da)); o.navy=Math.max(0,o.navy*(1-db));
      if(a>b*1.05 && n.id===state.player) unlockAch("naval_win");
      if(b>a*1.05 && o.id===state.player) unlockAch("naval_win");
    }
  }
}

function isPuppet(n){return n&&n.overlord>=0&&nations[n.overlord]&&nations[n.overlord].alive;}
function toHex(r,g,b){const h=x=>("0"+Math.max(0,Math.min(255,x|0)).toString(16)).slice(-2);return "#"+h(r)+h(g)+h(b);}
function displayColor(n){
  if(!n)return "#888888";
  if(!isPuppet(n)||!nations[n.overlord])return n.color;
  const a=hexRgb(n.color), b=hexRgb(nations[n.overlord].color);
  return toHex(a.r*0.52+b.r*0.48, a.g*0.52+b.g*0.48, a.b*0.52+b.b*0.48);
}
function puppetize(winId, loseId, silent){
  const W=nations[winId], L=nations[loseId];
  if(!W||!L||!W.alive||!L.alive||winId===loseId)return false;
  if(isPuppet(L)&&L.overlord===winId)return false;
  if(isPuppet(W))return false;
  makePeace(winId,loseId,true);
  if(isPuppet(L)) releasePuppet(L.overlord,loseId,true);
  L.overlord=winId;
  if(!W.puppets)W.puppets=[];
  if(!W.puppets.includes(loseId))W.puppets.push(loseId);
  L.allies=L.allies.filter(id=>id!==winId);
  W.allies=W.allies.filter(id=>id!==loseId);
  addRel(winId,loseId,25);
  if(!silent){log("ally",L.name+" is now a puppet of "+W.name+"."); if(winId===state.player||loseId===state.player)notify(L.name+" is now a puppet of "+W.name+".","good","info");}
  if(winId===state.player){unlockAch("puppet1"); if((W.puppets||[]).length>=3)unlockAch("puppet3");}
  return true;
}
function releasePuppet(overId, pupId, silent){
  const W=nations[overId], L=nations[pupId];
  if(!L||L.overlord!==overId)return false;
  L.overlord=-1;
  if(W)W.puppets=(W.puppets||[]).filter(id=>id!==pupId);
  addRel(overId,pupId,10);
  if(!silent){log("ally",L.name+" was released from "+(W?W.name:"its overlord")+"'s suzerainty."); if(overId===state.player)unlockAch("liberator");}
  return true;
}
function annexPuppet(overId, pupId, silent){
  const W=nations[overId], L=nations[pupId];
  if(!W||!L||L.overlord!==overId)return false;
  const need=hasTech(W,"hegemony")?8:14;
  if((L.puppetAge||0)<need && overId===state.player){feedback("A puppet must be held for "+need+" months before annexation.","war",true); return false;}
  for(const p of provinces){if(p.owner===pupId){p.owner=overId; p.flash=0.6;}}
  if(state.units){for(const u of state.units) if(u.owner===pupId) u.owner=overId;}
  bumpMap();
  L.alive=false; L.army=0; L.navy=0; L.overlord=-1;
  recountArmy(W);
  W.puppets=(W.puppets||[]).filter(id=>id!==pupId);
  for(const oid of (L.wars||[]).slice())makePeace(pupId,oid,true);
  if(!silent){log("fall",W.name+" annexed its puppet "+L.name+"."); if(overId===state.player){unlockAch("annex_pup"); unlockAch("first_kill");}}
  return true;
}
function tickPuppets(){
  for(const n of nations){
    if(!n.alive)continue;
    if(isPuppet(n)){
      n.puppetAge=(n.puppetAge||0)+1;
      const o=nations[n.overlord];
      // join overlord wars
      if(o){
        for(const oid of o.wars){
          if(!atWar(n.id,oid)&&nations[oid]&&nations[oid].alive&&oid!==n.id){
            if(!n.wars.includes(oid))n.wars.push(oid);
            if(!nations[oid].wars.includes(n.id))nations[oid].wars.push(n.id);
          }
        }
      }
      // rebellion
      if(o&&n.puppetAge>16&&n.id!==state.player){
        const weak=warPower(o)<warPower(n)*1.05 || (o.warExh||0)>70 || o.money<0;
        if(weak && Math.random()<0.08){
          releasePuppet(o.id,n.id,true);
          addRel(o.id,n.id,-40);
          log("war",n.name+" rose against "+o.name+" and broke its vassalage!");
        }
      }
    } else n.puppetAge=0;
    n.puppets=(n.puppets||[]).filter(id=>nations[id]&&nations[id].alive&&nations[id].overlord===n.id);
  }
}
function callPuppetsToWar(masterId, enemyId){
  const W=nations[masterId]; if(!W)return;
  for(const id of (W.puppets||[])){
    const P=nations[id]; if(!P||!P.alive||id===enemyId||atWar(id,enemyId))continue;
    P.wars.push(enemyId); nations[enemyId].wars.push(id);
    log("war",P.name+" joins its overlord "+W.name+" against "+nations[enemyId].name+".");
  }
}

function recordHistory(){
  if(state.player<0||!state.history)return;
  const me=nations[state.player];
  state.history.push({
    t:state.tick,y:state.year,m:state.month,
    provs:nCount(state.player), gdp:me?me.gdp:0, army:me?me.army:0, navy:me?me.navy||0:0,
    money:me?me.money:0, nations:nations.filter(n=>n.alive).length, rp:me?me.rp||0:0
  });
  if(state.history.length>400)state.history=state.history.filter((h,i)=>i%2===0||i>=state.history.length-80);
}
function checkRunAchs(){
  if(state.player<0||state.phase!=="play")return;
  const me=nations[state.player]; if(!me||!me.alive)return;
  const years=yearsElapsed();
  if(me.pop && state.startPop && me.gdp>=(state.startGdp||1)*5) unlockAch("econ5");
  if(state.startArmy && me.army>=state.startArmy*2) unlockAch("army2");
  if((me.puppets||[]).length>=3) unlockAch("puppet3");
  if(Object.keys(me.techs||{}).length>=10) unlockAch("scholar");
  const ranked=nations.filter(n=>n.alive).sort((a,b)=>nCount(b.id)-nCount(a.id));
  if(ranked[0]&&ranked[0].id===me.id && nCount(me.id)>=12) unlockAch("number1");
  if(years>=20 && (state.startPop||0)<8e6) unlockAch("tiny20");
  if(years>=20 && !state.playerDeclaredWar) unlockAch("pacifist");
  if(nCount(me.id)/provinces.length>=WIN) unlockAch("world");
  // continent
  const byC={};
  for(const p of provinces){
    const c=provContinent(p);
    if(!byC[c])byC[c]={total:0,mine:0};
    byC[c].total++;
    if(p.owner===me.id)byC[c].mine++;
  }
  for(const c of Object.keys(byC)){ if(byC[c].total>=8 && byC[c].mine/byC[c].total>=0.7) unlockAch("continent"); }
}
function provContinent(p){
  const lon=p.cx/20-180, lat=90-p.cy/20;
  if(lat<-8 && ((lon>105&&lon<=180)||(lon>=-180&&lon<-110))) return "Oceania";
  if(lon<-25 && lat>12) return "North America";
  if(lon<-25 && lat<=12) return "South America";
  if(lon>=-20 && lon<55 && lat<36 && lat>-40) return "Africa";
  if(lon>=-15 && lon<40 && lat>=36) return "Europe";
  return "Asia";
}

function canDeclareWar(a,b){
  const A=nations[a], B=nations[b];
  if(!A||!B||!A.alive||!B.alive||a===b)return false;
  return true;
}

function aiConsiderInvasion(n){
  if(!hasPort(n)||(n.navy||0)<30)return;
  if((n.warExh||0)>30||!canAffordWar(n))return;
  if((state.invasions||[]).some(i=>i.att===n.id))return;
  const pers=n.personality||"peaceful";
  if(pers==="peaceful")return;
  if(state.tick<18)return;
  // already at war with a coastal enemy we don't border
  const targets=[];
  const wars=n.wars.length?n.wars.slice():[];
  function consider(oid){
    const o=nations[oid]; if(!o||!o.alive)return;
    if(isPuppet(o)||isPuppet(n))return;
    if(oid===state.player&&state.tick<30)return;
    if(warPairs(n.id,oid).length)return; // already have a real front
    if(!hasPort(o))return;
    if(navalSuperiority(n,o)<0.7)return;
    // distance gate: opportunists stay regional; expansionists with blue-water can go farther
    let minD=99;
    for(const p of provinces){if(p.owner!==o.id||!p.coastal)continue; minD=Math.min(minD,closestPortDist(n.id,p.id));}
    const maxD=hasTech(n,"bluewater")?55:(pers==="expansionist"?32:22);
    if(minD>maxD)return;
    const coast=provinces.filter(p=>p.owner===o.id&&p.coastal).sort((a,b)=>a.pop-b.pop)[0];
    if(!coast)return;
    if(n.money<invasionCost(n,coast.id)*1.2)return;
    targets.push({oid,pid:coast.id,d:minD,sup:navalSuperiority(n,o)});
  }
  for(const oid of wars) consider(oid);
  if(!targets.length && n.wars.length===0 && pers==="expansionist" && (state.tick-(n.lastInvasion||-40))>=36 && Math.random()<0.015){
    // rare, regional new naval wars only — not a transcontinental feeding frenzy
    for(const o of nations){
      if(!o.alive||o.id===n.id||atWar(n.id,o.id)||allied(n.id,o.id))continue;
      if(o.id===state.player)continue;
      consider(o.id);
    }
  }
  if(!targets.length)return;
  targets.sort((a,b)=>b.sup-a.sup||a.d-b.d);
  const t=targets[0];
  if(!atWar(n.id,t.oid)){
    if(!declareWar(n.id,t.oid,true))return;
  }
  if(launchInvasion(n.id,t.pid,true)) n.lastInvasion=state.tick;
}

function aiResearch(n){
  if(!n||(n.rp||0)<35)return;
  const avail=TECHS.filter(t=>techAvail(n,t)&&(n.rp>=techCost(t)));
  if(!avail.length)return;
  const pref=n.personality==="opportunist"||n.personality==="expansionist"
    ? {mil:3,navy:hasPort(n)?2.5:0.4,eco:1.6,dip:1}
    : {eco:3,dip:1.6,mil:1.2,navy:hasPort(n)?1.3:0.3};
  avail.sort((a,b)=>(pref[b.branch]||1)/(techCost(b)+1)-(pref[a.branch]||1)/(techCost(a)+1));
  if(Math.random()<0.55) unlockTech(n,avail[0].id,true);
}

function renderTech(box){
  const n=state.player>=0?nations[state.player]:null;
  if(!n){box.innerHTML=`<div class="empty">Start a game to research technologies.</div>`;return;}
  let html=`<div class="head"><div class="flag" style="background:${n.color}"></div><div><h2>Research</h2><div class="sub"><span id="rpLab">${fmt(n.rp||0)} RP</span> · Research slider funds this ledger</div></div></div>`;
  html+=`<div class="small" style="margin-bottom:8px">Unlock upgrades with research points. Prerequisites are along each branch; Nuclear Program sits at the end of Military and needs Global Markets.</div>`;
  html+=`<div class="techgrid">`;
  for(const br of ["eco","mil","navy","dip"]){
    html+=`<div class="techcol"><div class="st">${TECH_BRANCH[br]}</div>`;
    for(const t of TECHS.filter(x=>x.branch===br)){
      const on=hasTech(n,t.id), av=techAvail(n,t), can=av&&(n.rp||0)>=techCost(t);
      const cls=on?"technode on":(can?"technode go":(av?"technode wait":"technode lock"));
      html+=`<button class="${cls}" data-tech="${t.id}" ${on||!can?"disabled":""} title="${t.desc}">
        <b>${t.name}</b><span class="tc">${on?"Researched":techCost(t)+" RP"}</span><span class="td">${t.desc}</span>
      </button>`;
    }
    html+=`</div>`;
  }
  html+=`</div>`;
  box.innerHTML=html;
  box.querySelectorAll("button.technode.go").forEach(b=>{
    b.onclick=()=>{ if(unlockTech(n,b.dataset.tech)) renderPanel(true); };
  });
}
function updateTechLive(){
  const n=state.player>=0?nations[state.player]:null;
  const el=$("rpLab"); if(el&&n)el.textContent=fmt(n.rp||0)+" RP";
}

function renderStats(box){
  const all=loadAchs();
  const me=state.player>=0?nations[state.player]:null;
  let html=`<div class="head"><div class="flag" style="background:${me?me.color:"#888"}"></div><div><h2>Stats & Achievements</h2><div class="sub">${Object.keys(all).length} / ${ACHIEVEMENTS.length} achievements</div></div></div>`;
  html+=`<canvas id="statChart" width="640" height="220"></canvas>`;
  html+=`<div class="legend"><span class="lg p">Provinces</span><span class="lg g">GDP</span><span class="lg a">Army</span><span class="lg n">Nations left</span></div>`;
  if(me){
    html+=`<div class="stats" style="margin-top:10px">${[
      ["Provinces",String(nCount(me.id))],["GDP",fmt(me.gdp)],["Army",fmt(me.army)],["Fleet",fmt(me.navy||0)],
      ["Puppets",String((me.puppets||[]).length)],["Techs",String(Object.keys(me.techs||{}).length)]
    ].map(([k,v])=>`<div class="stat"><div class="k">${k}</div><div class="v">${v}</div></div>`).join("")}</div>`;
  }
  html+=`<div class="st">Achievements</div><div class="achlist">`;
  for(const a of ACHIEVEMENTS){
    const got=all[a.id];
    html+=`<div class="ach ${got?"got":""}"><b>${got?"✓ ":"○ "}${a.name}</b><div class="small">${a.desc}${got?" · unlocked":""}</div></div>`;
  }
  html+=`</div>`;
  box.innerHTML=html;
  drawStatChart($("statChart"));
}
function drawStatChart(cv){
  if(!cv||!state.history||!state.history.length){
    if(cv){const c=cv.getContext("2d"); c.clearRect(0,0,cv.width,cv.height); c.fillStyle="#8b9bb4"; c.font="13px Segoe UI"; c.fillText("History will appear as the years pass.",16,110);}
    return;
  }
  const c=cv.getContext("2d"), W=cv.width, H=cv.height, pad=28;
  const hist=state.history;
  c.clearRect(0,0,W,H);
  c.fillStyle="#172438"; c.fillRect(0,0,W,H);
  function series(key,color){
    const vals=hist.map(h=>+h[key]||0); const mx=Math.max(1,...vals);
    c.beginPath();
    vals.forEach((v,i)=>{
      const x=pad+(W-pad*2)*(i/Math.max(1,vals.length-1));
      const y=H-pad-(H-pad*2)*(v/mx);
      if(i===0)c.moveTo(x,y); else c.lineTo(x,y);
    });
    c.strokeStyle=color; c.lineWidth=2; c.stroke();
  }
  c.strokeStyle="#2a3b55"; c.lineWidth=1;
  for(let i=0;i<5;i++){const y=pad+(H-pad*2)*i/4; c.beginPath();c.moveTo(pad,y);c.lineTo(W-pad,y);c.stroke();}
  series("provs","#e0b25a");
  series("gdp","#4ecf8a");
  series("army","#e25a4a");
  series("nations","#5cb0e8");
}

function renderEndSummary(){
  const box=$("endExtra"); if(!box)return;
  const me=state.player>=0?nations[state.player]:null;
  const years=yearsElapsed();
  const run=state.runAchs||[];
  const sc=SCENARIOS[state.scenario]||SCENARIOS.modern;
  const alive=nations.filter(n=>n.alive).length;
  let html=`<canvas id="statChartEnd" width="640" height="180" style="width:100%;height:140px;background:#172438;border:1px solid var(--line);border-radius:8px;margin-top:10px"></canvas>`;
  html+=`<div class="small" style="text-align:left;margin-top:10px">
    <b>${me?me.name:"Your realm"}</b> · ${diffCfg().name} · ${sc.name}<br>
    ${years.toFixed(1)} years in office · ${me?nCount(me.id):0} provinces · ${fmt(me?me.gdp:0)} GDP · ${fmt(me?me.army:0)} army · ${fmt(me&&me.navy||0)} ships · ${(me&&me.puppets||[]).length} puppets · ${me?Object.keys(me.techs||{}).length:0} techs.<br>
    Nations still standing: ${alive}. Achievements this reign: ${run.length?run.map(id=>{const a=ACHIEVEMENTS.find(x=>x.id===id);return a?a.name:id;}).join(", "):"none"}.
  </div>`;
  box.innerHTML=html;
  if($("statChartEnd"))drawStatChart($("statChartEnd"));
}

/* ---------------- State ---------------- */
const view={scale:1,ox:0,oy:0,ts:1,tox:0,toy:0,cssW:0,cssH:0,minS:0.05,maxS:12,dpr:1};
const state={
  phase:"title", // title|pick|play|end
  player:-1, selected:-1, selectedProv:-1, attackTarget:-1, hover:-1,
  paused:true, speed:1, year:2026, month:0, tick:0,
  log:[], peaceOffer:null, allyOffer:null,
  congress:{open:false, session:0, items:[], history:[], playerProposed:false, nextIn:12, armsLimit:0},
  relations:{}, // "a,b" -> -100..100
  tab:"nation", outcome:null, tipsOn:true, notify:"important", autoAbstain:true, tipI:0, dirty:true, accum:0,
  invasions:[], history:[], runAchs:[], playerDeclaredWar:false,
  startPop:0, startArmy:0, startGdp:0, startYear:2026,
  units:[], battles:[], autoFront:true, selectedUnits:[], unitDrag:null, nextUnitId:1, _unitHits:[],
  particles:[], diff:"normal", scenario:"modern", mapDirty:true, mapVer:0, tutStep:null, nationPaths:null,
  globeOn:false
};
syncStartEconomy();
for(const n of nations){ n.army=0; n.navy=0; n.ships=n.ships||{}; }
state.units=[]; state.bases=[]; state.buildings=[];
rebuildNationPaths();
const TIPS=[
  "Scroll to zoom and drag to pan the globe. Click a country to take its throne.",
  "Hover the Treasury chip for a breakdown of income vs upkeep. Default sliders grow your reserves at peace; wars cost extra but should stay sustainable.",
  "Click a neighbor, then hit the big Declare War button (or right-click them). While at war, click a province and press Attack to focus your offensive there.",
  "Island nations such as Britain, Japan, or Australia cannot be walked into. Build a fleet, win naval superiority, then Invade a coastal province — transports cost treasury.",
  "In a winning peace you can Demand Vassalage instead of annexing. Puppets pay tribute and join your wars, but may rebel if you grow weak.",
  "The Tech tab spends research points from your Research slider. Economy, Military, Navy, and Diplomacy branches culminate in a Nuclear Program.",
  "The World Congress meets each year. Sanction aggressors, force ceasefires, sign trade pacts, or limit arms.",
  "Open Stats for graphs and achievements. Your campaign autosaves. Press Save anytime, or Continue from the title screen later.",
  "Armies appear as divisions on the map. Click or drag a counter to a neighboring province to move it. Split and merge from the action bar (X / G). Auto-front (top right, or O) keeps casual play. Fortify a province with F.",
];

function rk(a,b){return a<b?a+","+b:b+","+a;}
function rel(a,b){if(a===b)return 100;return state.relations[rk(a,b)]||0;}
function addRel(a,b,d){const k=rk(a,b);state.relations[k]=clamp((state.relations[k]||0)+d,-100,100);}
function atWar(a,b){const n=nations[a];return n&&n.wars.includes(b);}
function allied(a,b){return nations[a]&&nations[a].allies.includes(b);}
function nProvs(id){const o=[];for(const p of provinces)if(p.owner===id)o.push(p);return o;}
function nCount(id){let c=0;for(const p of provinces)if(p.owner===id)c++;return c;}
function neighNats(id){const s=new Set();for(const p of provinces){if(p.owner!==id)continue;for(const j of allAdj(p)){const o=provinces[j].owner;if(o!==id&&nations[o]&&nations[o].alive)s.add(o);}}return [...s];}
function borderPairs(a,b){const pairs=[];for(const p of provinces){if(p.owner!==a)continue;for(const j of allAdj(p)){if(provinces[j].owner===b)pairs.push([p.id,j,p.sea.includes(j)]);}}return pairs;}
function closestCoastalPair(a,b){
  let best=null,bd=1e99;
  for(const p of provinces){
    if(p.owner!==a||!p.coastal)continue;
    for(const q of provinces){
      if(q.owner!==b||!q.coastal)continue;
      let d=(p.cx-q.cx)**2+(p.cy-q.cy)**2;
      d=Math.min(d,(p.cx-q.cx-WW)**2+(p.cy-q.cy)**2,(p.cx-q.cx+WW)**2+(p.cy-q.cy)**2);
      if(d<bd){bd=d;best=[p.id,q.id,true];}
    }
  }
  return best;
}
function pairDistDeg(a,b){
  const p=provinces[a], q=provinces[b]; if(!p||!q)return 1e9;
  let d=(p.cx-q.cx)**2+(p.cy-q.cy)**2;
  d=Math.min(d,(p.cx-q.cx-WW)**2+(p.cy-q.cy)**2,(p.cx-q.cx+WW)**2+(p.cy-q.cy)**2);
  return Math.sqrt(d)/20; // coords are 20 px per degree
}
function warPairs(a,b){
  // Automatic fronts: land borders and SHORT sea crossings only. Long sea
  // lanes are not fronts — those require a deliberate naval invasion.
  const pairs=[];
  for(const p of provinces){
    if(p.owner!==a)continue;
    for(const j of (p.neighbors||[])){
      if(provinces[j]&&provinces[j].owner===b) pairs.push([p.id,j,false]);
    }
    for(const j of (p.sea||[])){
      if(provinces[j]&&provinces[j].owner===b && pairDistDeg(p.id,j)<=8) pairs.push([p.id,j,true]);
    }
  }
  if(pairs.length)return pairs;
  const nav=closestCoastalPair(a,b);
  if(nav && pairDistDeg(nav[0],nav[1])<=8) return [[nav[0],nav[1],true]];
  return [];
}
function canReach(a,b){return a!==b && warPairs(a,b).length>0;}
function adjacentTo(nid,p){
  if(!p||nid==null)return false;
  for(const j of allAdj(p)) if(provinces[j]&&provinces[j].owner===nid) return true;
  return false;
}
function powerOf(n){return n.army*n.tech + n.gdp*0.4 + nCount(n.id)*50;}
function isFront(p){if(p.neighbors.some(j=>atWar(p.owner,provinces[j].owner))||(p.sea||[]).some(j=>atWar(p.owner,provinces[j].owner)))return true;if(!p.coastal)return false;for(const oid of (nations[p.owner]&&nations[p.owner].wars||[])){const pairs=warPairs(p.owner,oid);if(pairs.some(pr=>pr[0]===p.id||pr[1]===p.id))return true;}return false;}

function log(kind,text){
  state.log.unshift({kind,text,t:`${state.year} ${MONTHS[state.month].slice(0,3)}`});
  if(state.log.length>600)state.log.pop();
  if(state.tab==="log")renderPanel();
}
const _toastSeen=new Map();
function toast(text,kind){
  if(!text)return;
  const b=$("toast"); if(!b)return;
  const now=(typeof performance!=="undefined"&&performance.now)?performance.now():Date.now();
  const key=(kind||"")+"|"+text;
  const last=_toastSeen.get(key)||0;
  if(now-last<10000)return;
  _toastSeen.set(key,now);
  if(_toastSeen.size>40){const cut=now-30000; for(const [k,t] of _toastSeen) if(t<cut)_toastSeen.delete(k);}
  while(b.children.length>=3) b.firstChild.remove();
  const d=document.createElement("div");
  d.className="toast "+(kind||"");
  const tx=document.createElement("span"); tx.className="tx"; tx.textContent=text;
  const xx=document.createElement("button"); xx.className="xx"; xx.type="button"; xx.setAttribute("aria-label","Dismiss"); xx.textContent="×";
  const gone=()=>{if(d.parentNode)d.remove();};
  d.onclick=gone; xx.onclick=e=>{e.stopPropagation();gone();};
  d.appendChild(tx); d.appendChild(xx);
  b.appendChild(d);
  setTimeout(gone,4500);
}
const NOTIFYKEY="crownfall-notify", ABSTAINKEY="crownfall-autoabstain";
function loadNotifyPrefs(){
  try{
    const n=localStorage.getItem(NOTIFYKEY);
    state.notify=(n==="all"||n==="important"||n==="off")?n:"important";
    const a=localStorage.getItem(ABSTAINKEY);
    state.autoAbstain=a==null?true:a!=="0";
  }catch(e){ state.notify="important"; state.autoAbstain=true; }
  syncNotifyUI();
}
function saveNotifyPrefs(){
  try{
    localStorage.setItem(NOTIFYKEY, state.notify||"important");
    localStorage.setItem(ABSTAINKEY, state.autoAbstain?"1":"0");
  }catch(e){}
  syncNotifyUI();
}
function setNotify(mode){
  state.notify=(mode==="all"||mode==="off")?mode:"important";
  saveNotifyPrefs();
}
function notify(text,kind,level){
  if(!text)return;
  const mode=state.notify||"important";
  if(mode==="off")return;
  if(mode==="important" && level!=="important")return;
  toast(text,kind);
}
function feedback(text,kind,isError){
  const mode=state.notify||"important";
  if(mode==="off")return;
  if(!isError && mode!=="all")return;
  toast(text,kind);
}
function syncNotifyUI(){
  const mode=state.notify||"important";
  document.querySelectorAll("#tNotify button, #helpNotify button, #natNotify button").forEach(b=>{
    b.classList.toggle("on", b.dataset.n===mode);
  });
  const a=$("tAbstain"), b=$("helpAbstain"), c=$("natAbstain");
  if(a)a.checked=!!state.autoAbstain;
  if(b)b.checked=!!state.autoAbstain;
  if(c)c.checked=!!state.autoAbstain;
  const tut=$("tTut");
  if(tut) tut.checked=!!state.tipsOn && !tutorialSeen();
}
function tutorialSeen(){
  try{return localStorage.getItem(TIPKEY)==="done";}catch(e){return false;}
}
function fillNotifyButtons(el){
  if(!el||el.childElementCount)return;
  el.innerHTML=`<button class="btn" data-n="all">All</button><button class="btn" data-n="important">Important only</button><button class="btn" data-n="off">Off</button>`;
  el.querySelectorAll("button").forEach(b=>b.onclick=()=>setNotify(b.dataset.n));
  syncNotifyUI();
}

/* ---------------- Init / new game ---------------- */
function newCampaign(){
  // reset simulation, keep map
  nations.forEach((n,i)=>{
    const src=RAW.nations[i];
    n.pop=src.pop; n.army=0; n.tech=src.tech0;
    n.money=(typeof startTreasury==="function"?startTreasury({gdp:src.gdp,baseGdp:src.gdp}):Math.sqrt(Math.max(1,src.gdp))*18+400); n.budget={eco:40,mil:40,res:20}; n.alive=true;
    n.wars=[]; n.truce={}; n.allies=[]; n.lastWarMonth=-36; n.lastOffensive=-48; n.aiTimer=2+(i%5);
    n.warExh=0; n.ledger={income:0,upkeep:0,recruit:0,war:0,net:0};
    n.navy=0; n.rp=0; n.techs={}; n.tech0=src.tech0; n.overlord=-1; n.puppets=[]; n.puppetAge=0;
    assignPersonality(n);
    n.sanction=0;n.trade=0;n.condemned=0;n.expelled=0;n.boom=0;n.revolt=0;
    n.nukes=0;n.nukeCD=0;n.nukeArmed=false;
    n.tax=20;n.conscript=1;n.tariffs={};n.debt=0;n.rq=[];n.rqueue=[];n.trainQ=[];n.ships={};n.stability=70;n.milAccess=[];n.bombCD=0;n.missileCD=0;
    n.manpower=Math.max(2000,(n.pop||0)*0.0035);
  });
  RAW.provinces.forEach((p,i)=>{
    const q=provinces[i];
    q.owner=p.nid; q.pop=p.pop; q.wealth=p.w; q.dev=1; q.capital=!!p.cap;
    q.capture={}; q.flash=0; q.nukeScar=0;
  });
  state.units=[]; state.battles=[]; state.selectedUnits=[]; state.unitDrag=null; state.nextUnitId=1; state.autoFront=true; state.bases=[]; state.nextBaseId=1;
  state.particles=[]; state.mapDirty=true; state.mapVer=0; state.tutStep=null;
  if(!state.diff)state.diff="normal"; if(!state.scenario)state.scenario="modern";
  syncStartEconomy();
  for(const n of nations){ n.army=0; n.navy=0; n.ships={}; n.baseUnits=0; n.trainQ=[]; n.money=typeof startTreasury==="function"?startTreasury(n):n.money; }
  state.units=[]; state.bases=[]; state.buildings=[]; state.nextBaseId=1; state.nextBldId=1; state.nextUnitId=1;
  state.phase="pick"; state.player=-1; state.selected=-1; state.selectedProv=-1; state.attackTarget=-1; state.paused=true; state.speed=1;
  state.year=2026; state.month=0; state.tick=0; state.log=[]; state.peaceOffer=null; state.allyOffer=null;
  state.congress={open:false,session:0,items:[],history:[],playerProposed:false,nextIn:12,armsLimit:0,autoIn:0};
  state.relations={}; state.outcome=null; state.accum=0;
  state.invasions=[]; state.history=[]; state.runAchs=[]; state.playerDeclaredWar=false;
  $("title").style.display="none"; $("endo").style.display="none";
  const badge=$("unBadge"); if(badge)badge.style.display="none";
  bindCongressBanner(false);
  const ba=$("bAuto"); if(ba){ba.classList.add("on"); ba.textContent="Auto-front";}
  applyScenario(state.scenario||"modern");
  bumpMap();
  state.tab="nation"; state.hover=-1; state.selectedProv=-1; state.selectedUnits=[];
  document.querySelectorAll("#tabs button").forEach(b=>b.classList.toggle("on",b.dataset.t==="nation"));
  startTutorial(0);
  refreshHUD(); renderPanel(true); fitView();
}
function startAs(id){
  if(state.phase!=="pick")return;
  const n=nations[id]; if(!n||!n.alive)return;
  state.player=id; state.selected=id; state.phase="play"; state.paused=false;
  n.budget={eco:40,mil:40,res:20};
  state.playerDeclaredWar=false; state.runAchs=[]; state.history=[];
  state.startPop=n.pop; state.startArmy=n.army; state.startGdp=n.gdp||calcGdp(n);
  recordHistory();
  log("sys","You take office in "+n.name+". Standing armies have been stood down. Drag a Military Base from the Shop or build bar onto your land, train troops, then click them and right-click where they should go. They will walk there. The great powers keep a two-year peace while everyone rebuilds.");
  SFX.click(); startTutorial(state.tipsOn?1:99);
  state.tab="nation"; state.hover=-1; state.selectedProv=-1; state.selectedUnits=[];
  document.querySelectorAll("#tabs button").forEach(b=>b.classList.toggle("on",b.dataset.t==="nation"));
  refreshHUD(); renderPanel(true); zoomToNation(id);
  updateSpeed(); autosave();
}

/* ---------------- Camera ---------------- */
function resize(){
  const r=$("mapwrap").getBoundingClientRect();
  const dpr=Math.min(2,window.devicePixelRatio||1);
  canvas.width=Math.max(1,r.width*dpr); canvas.height=Math.max(1,r.height*dpr);
  view.dpr=dpr; view.cssW=r.width; view.cssH=r.height;
  const pad=16;
  view.minS=Math.min((r.width-pad*2)/WW,(r.height-pad*2)/WH);
  if(!view.scale||view.scale<view.minS*0.5){view.scale=view.minS;view.ox=(r.width-WW*view.scale)/2;view.oy=(r.height-WH*view.scale)/2;}
  view.ts=view.scale; view.tox=view.ox; view.toy=view.oy;
  applyTx();
  invalidateLand();
}
function applyTx(){ctx.setTransform(view.dpr*view.scale,0,0,view.dpr*view.scale,view.dpr*view.ox,view.dpr*view.oy);}
function fitView(smooth){
  const r=$("mapwrap").getBoundingClientRect();const pad=48;
  const s=Math.min((r.width-pad*2)/WW,(r.height-pad*2)/WH);
  view.ts=s; view.tox=(r.width-WW*s)/2; view.toy=(r.height-WH*s)/2;
  if(!smooth){view.scale=view.ts;view.ox=view.tox;view.oy=view.toy;}
  applyTx();
}
function toWorld(sx,sy){return {x:(sx-view.ox)/view.scale,y:(sy-view.oy)/view.scale};}
function zoomAt(sx,sy,factor){
  const baseS=view.ts||view.scale, baseX=view.tox!=null?view.tox:view.ox, baseY=view.toy!=null?view.toy:view.oy;
  const w={x:(sx-baseX)/baseS,y:(sy-baseY)/baseS};
  view.ts=clamp(baseS*factor,view.minS*0.95,view.maxS);
  view.tox=sx-w.x*view.ts; view.toy=sy-w.y*view.ts;
}
function zoomToNation(id){
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9,ok=false;
  for(const p of provinces)if(p.owner===id){ok=true;x0=Math.min(x0,p.bb.x0);y0=Math.min(y0,p.bb.y0);x1=Math.max(x1,p.bb.x1);y1=Math.max(y1,p.bb.y1);}
  if(!ok)return;
  const r=$("mapwrap").getBoundingClientRect(), pad=40;
  const s=clamp(Math.min((r.width-pad*2)/Math.max(40,x1-x0),(r.height-pad*2)/Math.max(40,y1-y0))*0.85,view.minS,view.maxS*0.6);
  view.ts=s; view.tox=r.width/2-((x0+x1)/2)*s; view.toy=r.height/2-((y0+y1)/2)*s;
}

/* ---------------- Simulation ---------------- */
function gameTick(){
  if(state.phase!=="play")return;
  state.month++; if(state.month>=12){state.month=0;state.year++;}
  state.tick++;
  for(const n of nations){
    if(!n.alive)continue;
    for(const k of Object.keys(n.truce)){n.truce[k]--;if(n.truce[k]<=0)delete n.truce[k];}
    if(n.sanction>0)n.sanction--; if(n.trade>0)n.trade--; if(n.condemned>0)n.condemned--;
    if(n.expelled>0)n.expelled--; if(n.boom>0)n.boom--; if(n.revolt>0)n.revolt--;
    if(n.nukeCD>0)n.nukeCD--;
    if(n.bombCD>0)n.bombCD--;
    if(n.missileCD>0)n.missileCD--;
    tickEco(n);
    tickResearch(n);
    tickTraining(n);
  }
  if(typeof tickBases==="function") tickBases();
  tickMedicHeal();
  tickCombat();
  tickNavalSkirmish();
  tickInvasions();
  tickPuppets();
  worldEvents();
  for(const n of nations){if(n.alive&&n.id!==state.player){tickAI(n); aiResearch(n); aiRecruit(n); aiConsiderInvasion(n);}}
  checkFallen();
  maybeCongress();
  recordHistory();
  checkRunAchs();
  checkEnd();
  if(state.tick%3===0)autosave();
  refreshHUD();
  if(state.tab==="nation"||state.sliding||isBudgetEditing()) updateNationLive();
  else if(state.tab==="log") renderPanel();
  else if(state.tab==="stats") renderStats($("pbody"));
  else if(state.tab==="tech") updateTechLive();
  else if(state.tab==="shop") renderShop($("pbody"));
}
function isBudgetEditing(){
  const el=document.activeElement;
  return !!(el&&el.tagName==="INPUT"&&el.type==="range");
}

function tickEco(n){
  const ps=nProvs(n.id);
  if(!ps.length){
    n.ledger={income:0,upkeep:0,recruit:0,war:0,net:0};
    return;
  }
  n.pop=ps.reduce((s,p)=>s+Math.max(0,p.pop||0),0);
  n.gdp=calcGdp(n);
  let income=Math.pow(Math.max(1,n.gdp),0.72)*1.15;
  if(n.sanction>0)income*=0.7; if(n.trade>0)income*=1.14*techMul(n,"trade",1); if(n.boom>0)income*=1.22; if(n.revolt>0)income*=0.75;
  if(state.congress.armsLimit>0)income*=1.02;
  income*=techMul(n,"income",1);
  if(n.id===state.player) income*=diffCfg().playerInc;
  income=applyTaxTariff(n,income);
  const eco=(n.budget.eco||0)/100,mil=(n.budget.mil||0)/100,res=(n.budget.res||0)/100;
  const war=n.wars.length>0;
  const upkeep=Math.max(0,n.army)*0.012*techMul(n,"upkeepA",1);
  const navyUp=Math.max(0,n.navy||0)*0.02*techMul(n,"upkeepN",1);
  const baseUp=typeof nationBaseUpkeep==="function"?nationBaseUpkeep(n.id):0;
  const warCost=war?(upkeep*0.16 + 10*n.wars.length):0;
  let tribute=0, tributeIn=0;
  if(isPuppet(n)){
    const o=nations[n.overlord];
    tribute=income*0.22*techMul(o||n,"tribute",1);
    if(o&&o.alive){o.money=(o.money||0)+tribute; tributeIn=0;}
  }
  const rec=Math.max(0,income*mil-upkeep*0.3);
  let recCost=0, gain=0, navyCost=0;
  const maxA=n.pop*(0.0032+n.tech*0.0007)*techMul(n,"maxA",1)*(state.congress.armsLimit>0?0.85:1);
  n._reinforceCost=0;
  n.money=(Number.isFinite(n.money)?n.money:0)+income-upkeep-navyUp-baseUp-warCost-tribute;
  let interest=0;
  if(n.money<0){
    interest=Math.abs(n.money)*0.012*techMul(n,"interest",1);
    n.money-=interest;
    n.money=Math.max(n.money, -Math.max(80,n.gdp*0.08));
  }
  tickManpower(n,income);
  recCost=n._reinforceCost||0;
  navyCost=0;
  // Fleets grow only when ships are purchased at a Naval Base (shop).
  const essential=upkeep+navyUp+baseUp+warCost+tribute;
  if(!war && income>essential && n.money<income*0.25) n.money=income*0.25;
  if(n.army<0||!Number.isFinite(n.army))n.army=0;
  if(n.navy<0||!Number.isFinite(n.navy))n.navy=0;
  if(!Number.isFinite(n.money))n.money=0;
  n.rp=(n.rp||0)+income*res*0.24;
  refreshCombatTech(n);
  if(n.nukeArmed && state.tick%8===0) n.nukes=Math.min(6,n.nukes+ (res>0.3||hasTech(n,"nukeprog")?1:0));
  for(const p of ps){
    const front=war&&isFront(p);
    let gr=front?0.998:1.0014+eco*0.0018+techAdd(n,"pop"); if((n.tax||20)>22)gr-=((n.tax||20)-22)*0.00008; if(n.boom>0)gr+=0.001; if(n.revolt>0&&front)gr-=0.003; if(p.nukeScar)gr-=0.004;
    p.pop=Math.max(2000,p.pop*gr);
    p.dev=clamp((Number.isFinite(p.dev)?p.dev:1)+eco*0.0045*techMul(n,"dev",1)*(2.6-p.dev)/2.6-(p.nukeScar?0.01:0),0.4,2.8);
    if(p.nukeScar>0)p.nukeScar--;
  }
  n.pop=ps.reduce((s,p)=>s+p.pop,0);
  const tariff=(n._tariffRev||0)-(n._tariffHit||0);
  const tradeB=n._tradeBonus||0;
  const net=income-upkeep-navyUp-baseUp-warCost-recCost-tribute-navyCost-interest;
  n.ledger={income,upkeep,recruit:recCost,war:warCost,navy:navyUp+navyCost,bases:baseUp,tribute,interest,tariff,trade:tradeB,net};
  if(war) n.warExh=Math.min(100,(n.warExh||0)+2.4+n.wars.length*0.9+(n.money<0?2.5:0)+((n.ledger.net<0)?1.2:0));
  else n.warExh=Math.max(0,(n.warExh||0)-3.2);
}
/* ---------------- Field armies & battles ---------------- */
const UTYPE={
  inf:{name:"Infantry",sym:"I",short:"INF"},
  arm:{name:"Armor",sym:"A",short:"ARM"},
  art:{name:"Artillery",sym:"R",short:"ART"},
  air:{name:"Air Wing",sym:"F",short:"AIR"}
};
const TERRAIN_DEF={plains:1, forest:1.18, mountain:1.35, urban:1.16, desert:1.08};
function lonLatOf(p){return {lon:p.cx/20-180, lat:90-p.cy/20};}
function initTerrain(){
  for(const p of provinces){
    if(p.terrain)continue;
    const {lon,lat}=lonLatOf(p);
    const area=Math.max(1,(p.bb.x1-p.bb.x0)*(p.bb.y1-p.bb.y0));
    const dens=p.pop/Math.max(800,area);
    let t="plains";
    if(p.capital||dens>90) t="urban";
    else if((lon>=5&&lon<=16&&lat>=43.5&&lat<=48.2)||(lon>=70&&lon<=96&&lat>=26&&lat<=37.5)||
            (lon>=-80&&lon<=-65&&lat>=-50&&lat<=12)||(lon>=-125&&lon<=-104&&lat>=32&&lat<=60)||
            (lon>=35&&lon<=52&&lat>=35&&lat<=44)||(lon>=12&&lon<=25&&lat>=41&&lat<=49)||
            (lon>=65&&lon<=75&&lat>=30&&lat<=39)||(lat>63&&area<140000)) t="mountain";
    else if(((lon>=-17&&lon<=55&&lat>=12&&lat<=32)||(lon>=36&&lon<=60&&lat>=12&&lat<=32)||
             (lon>=112&&lon<=150&&lat>=-32&&lat<=-16))&&dens<18) t="desert";
    else if(lat>8&&lat<62&&dens<45) t="forest";
    p.terrain=t;
    if(p.fort==null)p.fort=0;
    if(p.forting==null)p.forting=0;
  }
}
function isRiverBorder(a,b){
  // Stable pseudo-rivers on inland land borders (~35%)
  if(a>b){const t=a;a=b;b=t;}
  const pa=provinces[a],pb=provinces[b];
  if(!pa||!pb)return false;
  if(!(pa.neighbors||[]).includes(b))return false;
  const h=(a*73856093)^(b*19349663);
  return (h>>>0)%100<35;
}
function moveAdj(p, forNid){
  const o=(p.neighbors||[]).slice();
  for(const j of (p.sea||[])){
    const q=provinces[j];
    if(pairDistDeg(p.id,j)<=8) o.push(j);
    // Strategic supply/redeploy may use any sea lane between friendly coasts
    else if(forNid!=null && q && (q.owner===forNid || (typeof hasAccess==="function"?hasAccess(forNid,q.owner):allied(forNid,q.owner)))) o.push(j);
  }
  return o;
}
function canEnterProv(nid,pid){
  const p=provinces[pid]; if(!p)return false;
  const o=p.owner;
  return o===nid||atWar(nid,o)||(typeof hasAccess==="function"?hasAccess(nid,o):allied(nid,o));
}
function typeMod(a,d){
  if(a==="arm"&&d==="inf")return 1.25;
  if(a==="arm"&&d==="art")return 0.8;
  if(a==="art"&&d==="arm")return 1.25;
  if(a==="art"&&d==="inf")return 1.1;
  if(a==="inf"&&d==="arm")return 0.85;
  if(a==="inf"&&d==="art")return 0.95;
  return 1;
}
function canBuildType(n,t){
  if(t==="inf")return true;
  if(t==="art")return hasTech(n,"artillery")||hasTech(n,"staff");
  if(t==="arm")return hasTech(n,"mech");
  if(t==="air")return hasTech(n,"navalair")||hasTech(n,"staff");
  return false;
}
function unitsOf(nid){return (state.units||[]).filter(u=>u.owner===nid&&u.str>0);}
function unitsAt(pid,nid){return (state.units||[]).filter(u=>u.pid===pid&&u.str>0&&(nid==null||u.owner===nid));}
function unitById(id){return (state.units||[]).find(u=>u.id===id);}
function recountArmy(n){
  if(!n)return;
  n.army=0;
  for(const u of (state.units||[])) if(u.owner===n.id&&u.str>0) n.army+=u.str;
}
function idealDivSize(n){return clamp(Math.sqrt(Math.max(80,n.army||80))*85, 2200, 16000);}
function nextUnitId(){state.nextUnitId=(state.nextUnitId||1)+1; return state.nextUnitId;}
function spawnUnit(nid,pid,str,type,opts){
  const p=provinces[pid]; if(!p||str<=0)return null;
  const u={id:nextUnitId(),owner:nid,pid,str,type:type||"inf",dest:-1,fromPid:-1,manual:-40,ax:p.cx,ay:p.cy,tx:p.cx,ty:p.cy};
  if(opts) Object.assign(u,opts);
  if(!state.units)state.units=[];
  state.units.push(u);
  return u;
}
function seedUnits(n){
  if(!n||!n.alive)return;
  state.units=(state.units||[]).filter(u=>u.owner!==n.id);
  const ps=nProvs(n.id); if(!ps.length||n.army<20)return;
  const size=idealDivSize(n);
  const count=Math.max(1, Math.min(36, Math.round(n.army/size)));
  const each=n.army/count;
  const w=ps.map(p=>{
    let s=1+p.pop/6e6;
    if(p.capital)s+=3.2;
    if((p.neighbors||[]).some(j=>provinces[j]&&provinces[j].owner!==n.id))s+=2.2;
    return s;
  });
  const sum=w.reduce((a,b)=>a+b,0)||1;
  const slots=ps.map((p,i)=>({p, n:Math.max(0, Math.round(count*w[i]/sum))}));
  let used=slots.reduce((s,x)=>s+x.n,0);
  while(used<count){slots.sort((a,b)=>w[ps.indexOf(b.p)]-w[ps.indexOf(a.p)]); slots[0].n++; used++;}
  while(used>count){const i=slots.findIndex(x=>x.n>0); if(i<0)break; slots[i].n--; used--;}
  let left=n.army;
  for(const sl of slots){
    for(let k=0;k<sl.n;k++){
      const str=k===sl.n-1 && sl===slots[slots.length-1] ? left : Math.min(left, each);
      if(str<80)break;
      spawnUnit(n.id,sl.p.id,str,"rifle");
      left-=str;
    }
  }
  if(left>80){const cap=ps.find(p=>p.capital)||ps[0]; spawnUnit(n.id,cap.id,left,"rifle");}
  recountArmy(n);
  n.baseUnits=unitsOf(n.id).length;
}
function seedAllUnits(){
  if(!state.units)state.units=[];
  initTerrain();
  for(const n of nations) if(n.alive&&n.army>0&&!unitsOf(n.id).length) seedUnits(n);
}
function pathStep(u,dest){
  if(u.pid===dest)return -1;
  const goal=provinces[dest]; if(!goal)return -1;
  // BFS through enterable provinces; friendly cheaper
  const q=[u.pid], prev={}; prev[u.pid]=-2;
  let qi=0, found=false;
  while(qi<q.length && qi<400){
    const id=q[qi++];
    if(id===dest){found=true;break;}
    const p=provinces[id]; if(!p)continue;
    for(const j of moveAdj(p,u.owner)){
      if(prev[j]!=null)continue;
      if(!canEnterProv(u.owner,j) && j!==dest)continue;
      // air may hop one extra friendly, but still uses moveAdj
      prev[j]=id; q.push(j);
    }
  }
  if(!found)return -1;
  let cur=dest;
  while(prev[cur]!=null && prev[cur]!==-2 && prev[cur]!==u.pid) cur=prev[cur];
  return cur===dest||prev[cur]===u.pid?cur:-1;
}
function hopsFriendly(u,dest){
  // how many steps if staying on friendly land
  let id=u.pid, n=0, seen=new Set();
  while(id!==dest && n<12){
    const step=pathStep({owner:u.owner,pid:id},dest);
    if(step<0)return 99;
    const p=provinces[step];
    if(!p||(p.owner!==u.owner&&!(typeof hasAccess==="function"?hasAccess(u.owner,p.owner):allied(u.owner,p.owner)))) return n+1;
    if(seen.has(step))return 99;
    seen.add(step); id=step; n++;
  }
  return n;
}
function orderMove(ids, dest, manual){
  const p=provinces[dest]; if(!p)return false;
  let ok=false;
  for(const id of ids){
    const u=unitById(id); if(!u)continue;
    if(u.owner!==(manual?state.player:u.owner))continue;
    if(!canEnterProv(u.owner,dest) && dest!==u.pid){
      if(manual&&u.owner===state.player) feedback((typeof reachAdvice==="function"?reachAdvice(u.owner,p.owner,dest):("Cannot enter "+p.name+".")),"war",true);
      continue;
    }
    const step=pathStep(u,dest);
    if(step<0 && dest!==u.pid){
      if(manual&&u.owner===state.player) feedback((typeof reachAdvice==="function"?reachAdvice(u.owner,p.owner,dest):("No land or short-sea route to "+p.name+".")),"war",true);
      continue;
    }
    u.dest=dest; if(manual) u.manual=state.tick;
    if(provinces[dest]&&provinces[dest].owner!==u.owner) u.assault=dest;
    ok=true;
  }
  if(ok&&manual){ if(SFX.move)SFX.move(); else SFX.click&&SFX.click(); }
  return ok;
}
function moveUnit(id,dest,manual){return orderMove([id],dest,!!manual);}
function splitUnit(id){
  const u=unitById(id); if(!u||u.str<800){if(u&&u.owner===state.player)feedback("This formation is too small to split.","war",true);return null;}
  const half=u.str*0.5; u.str=half;
  const b=spawnUnit(u.owner,u.pid,half,u.type,{manual:u.manual,dest:u.dest});
  recountArmy(nations[u.owner]);
  if(u.owner===state.player){feedback("Division split.","good",false); if(b&&state.selectedUnits)state.selectedUnits.push(b.id);}
  return b;
}
function mergeUnits(a,b){
  const u=typeof a==="object"?a:unitById(a), v=typeof b==="object"?b:unitById(b);
  if(!u||!v||u.id===v.id||u.owner!==v.owner||u.pid!==v.pid)return false;
  if(u.type!==v.type){ // keep larger type
    if(v.str>u.str) u.type=v.type;
  }
  u.str+=v.str;
  state.units=state.units.filter(x=>x.id!==v.id);
  if(state.selectedUnits)state.selectedUnits=state.selectedUnits.filter(id=>id!==v.id);
  recountArmy(nations[u.owner]);
  return true;
}
function mergeSelected(){
  const ids=(state.selectedUnits||[]).slice();
  const us=ids.map(unitById).filter(Boolean);
  if(us.length<2){feedback("Select at least two units in the same province.","war",true);return false;}
  const pid=us[0].pid, own=us[0].owner;
  const same=us.filter(u=>u.pid===pid&&u.owner===own);
  if(same.length<2){feedback("Units must be stacked in the same province to merge.","war",true);return false;}
  for(let i=1;i<same.length;i++) mergeUnits(same[0],same[i]);
  state.selectedUnits=[same[0].id];
  feedback("Formations merged.","good",false);
  return true;
}
function convertUnit(id,type){
  const u=unitById(id); if(!u)return false;
  const n=nations[u.owner];
  if(!canBuildType(n,type)){feedback("Research the required technology first.","war",true);return false;}
  if(n.money<80){feedback("Need 80 cr to re-equip this unit.","war",true);return false;}
  n.money-=80; u.type=type;
  feedback("Re-equipped as "+(UTYPE[type]||UTYPE.rifle).name+".","good",false);
  return true;
}
function suppliedSet(nid){
  const cap=provinces.find(p=>p.owner===nid&&p.capital)||nProvs(nid)[0];
  const s=new Set();
  if(!cap)return s;
  const q=[cap.id]; s.add(cap.id);
  for(let i=0;i<q.length;i++){
    const p=provinces[q[i]]; if(!p)continue;
    for(const j of moveAdj(p,nid)){
      if(s.has(j))continue;
      const o=provinces[j];
      if(o&&(o.owner===nid||(typeof hasAccess==="function"&&hasAccess(nid,o.owner)))){s.add(j);q.push(j);}
    }
  }
  return s;
}
function isSupplied(pid,nid){
  const s=suppliedSet(nid);
  if(s.has(pid))return true;
  const p=provinces[pid]; if(!p)return false;
  // forward supply: adjacent to a supplied friendly province
  for(const j of moveAdj(p,nid)){
    const q=provinces[j];
    if(q && (q.owner===nid || (typeof hasAccess==="function"?hasAccess(nid,q.owner):allied(nid,q.owner))) && s.has(j)) return true;
  }
  return false;
}
function isEncircled(pid,nid){
  // A province is encircled only if it cannot trace any route home (no forward-supply exception from a thin corridor)
  return !suppliedSet(nid).has(pid) && !isSupplied(pid,nid);
}
function supplyCap(p){return 8000+(p.pop||0)/140+(p.dev||1)*9000+(p.terrain==="urban"?6000:0)+(p.fort||0)*2000;}
function tickUnitMoves(){
  for(const u of (state.units||[])){
    if(!u||u.str<=0||u.dest<0||u.dest===u.pid){ if(u&&u.dest===u.pid)u.dest=-1; continue; }
    const n=nations[u.owner]; if(!n||!n.alive)continue;
    const destP=provinces[u.dest];
    const manual=u.owner===state.player && (u.manual|| -40)>=state.tick-6;
    if(destP && destP.owner!==u.owner && !(typeof hasAccess==="function"?hasAccess(u.owner,destP.owner):allied(u.owner,destP.owner))){
      const already=moveAdj(provinces[u.pid], u.owner).includes(u.dest);
      const cap=destP.capture[String(u.owner)]||0;
      // Auto orders hold the adjacent friendly bank and assault across;
      // players can still walk in, and auto will occupy once the siege is well along.
      if(already && !manual && cap<45) continue;
    }
    const steps=u.type==="air"?3:(hopsFriendly(u,u.dest)<=8?2:1);
    for(let s=0;s<steps;s++){
      if(u.dest<0||u.dest===u.pid)break;
      const step=pathStep(u,u.dest);
      if(step<0){u.dest=-1;break;}
      if(!canEnterProv(u.owner,step)){u.dest=-1;break;}
      const nxt=provinces[step];
      if(nxt&&nxt.owner!==u.owner&&!(typeof hasAccess==="function"?hasAccess(u.owner,nxt.owner):allied(u.owner,nxt.owner))){
        const cap=nxt.capture[String(u.owner)]||0;
        if(!manual && cap<45) break;
      }
      u.fromPid=u.pid; u.pid=step;
      const p=provinces[u.pid]; if(p){u.tx=p.cx;u.ty=p.cy;}
      if(p&&p.owner!==u.owner&&!(typeof hasAccess==="function"?hasAccess(u.owner,p.owner):allied(u.owner,p.owner))){break;}
    }
  }
}
function tickSupply(){
  const cache=new Map();
  const setOf=nid=>{if(!cache.has(nid))cache.set(nid,suppliedSet(nid));return cache.get(nid);};
  const byP=new Map();
  for(const u of (state.units||[])){
    if(u.str<=0)continue;
    const n=nations[u.owner]; if(!n||!n.alive){u.str=0;continue;}
    const p=provinces[u.pid]; if(!p)continue;
    const sup=isSupplied(u.pid,u.owner);
    u.supplied=sup;
    if(!sup){
      const loss=u.str*(u.type==="air"?0.03:0.05);
      u.str=Math.max(0,u.str-loss);
    } else if(p.terrain==="desert"){
      u.str=Math.max(0,u.str-u.str*0.01);
    }
    const k=u.owner+":"+u.pid;
    byP.set(k,(byP.get(k)||0)+u.str);
  }
  for(const [k,tot] of byP){
    const pid=+k.split(":")[1], nid=+k.split(":")[0];
    const p=provinces[pid]; if(!p)continue;
    const cap=supplyCap(p);
    if(tot<=cap*1.5)continue;
    const excess=tot-cap*1.5;
    const share=0.04*excess/tot; // shave the overflow only
    for(const u of unitsAt(pid,nid)) u.str=Math.max(0,u.str-u.str*share);
  }
  state.units=(state.units||[]).filter(u=>u.str>=120);
  for(const n of nations) if(n.alive) recountArmy(n);
}
function airSupport(nid,pid){
  let s=0;
  for(const u of unitsOf(nid)){
    if(u.type!=="air")continue;
    if(u.pid===pid)s+=u.str;
    else if(moveAdj(provinces[u.pid],nid).includes(pid))s+=u.str*0.65;
  }
  return s*0.22;
}
function unitPower(u,oppType,asAtt){
  const n=nations[u.owner]; if(!n)return 0;
  let v=u.str*Math.max(0.6,n.tech)*techMul(n,"atk",1);
  if(u.owner===state.player) v*=diffCfg().playerAtk;
  if(u.type==="air") v*=0.35; // air fights as support more than a stack
  v*=typeMod(u.type,oppType||"inf");
  if(!u.supplied)v*=0.55;
  return Math.max(0,v);
}
function dominantType(us){
  const t={}; for(const u of us){if(u.type==="air")continue; t[u.type]=(t[u.type]||0)+u.str;}
  let best="inf",b=0; for(const k of Object.keys(t)) if(t[k]>b){b=t[k];best=k;}
  return best;
}
function defModOf(p,sea){
  let m=TERRAIN_DEF[p.terrain]||1;
  if(p.capital)m*=1.18;
  if(p.fort)m*=1+0.18*p.fort;
  if(p.nukeScar)m*=0.7;
  if(sea)m*=1.08;
  return m;
}
function tickFieldBattles(){
  const caps=[];
  const battles=[];
  const seenPair=new Set();
  // Gather candidate defending provinces: have enemy units inside, or are bordered by at-war units
  const targets=new Set();
  for(const u of (state.units||[])){
    if(u.str<=0||u.type==="air")continue;
    const p=provinces[u.pid]; if(!p)continue;
    if(p.owner!==u.owner && atWar(u.owner,p.owner)) targets.add(p.id);
    for(const j of moveAdj(p)){
      const q=provinces[j];
      if(q&&q.owner!==u.owner&&atWar(u.owner,q.owner)) targets.add(q.id);
    }
  }
  for(const pid of targets){
    const dp=provinces[pid]; if(!dp)continue;
    const defN=nations[dp.owner]; if(!defN||!defN.alive)continue;
    const defs=unitsAt(pid).filter(u=>u.owner===dp.owner||allied(u.owner,dp.owner));
    // attackers already in the province
    const inside=unitsAt(pid).filter(u=>atWar(u.owner,dp.owner)&&u.type!=="air");
    // cross-border attackers in adjacent friendly (or allied) provinces
    const border=[];
    const seenU=new Set(inside.map(u=>u.id));
    for(const j of moveAdj(dp)){
      for(const u of unitsAt(j)){
        if(u.type==="air"||seenU.has(u.id))continue;
        if(!atWar(u.owner,dp.owner))continue;
        if(!canEnterProv(u.owner,pid))continue;
        const tasked=u.dest===pid || u.assault===pid;
        if(!tasked) continue;
        border.push(u); seenU.add(u.id);
      }
    }
    const atts=inside.concat(border);
    if(!atts.length)continue;
    const sea=atts.every(u=>!(dp.neighbors||[]).includes(u.pid) && (dp.sea||[]).includes(u.pid));
    const river=atts.some(u=>isRiverBorder(u.pid,pid)) && !atts.some(u=>normType(u.type)==="eng");
    const enc=isEncircled(pid,dp.owner);
    const aType=dominantType(atts), dType=dominantType(defs);
    let atk=0, defB=0, aBy={}, dBy={};
    for(const u of atts){const pw=unitPower(u,dType,true); atk+=pw; aBy[u.owner]=(aBy[u.owner]||0)+u.str;}
    for(const u of defs){const pw=unitPower(u,aType,false); defB+=pw; dBy[u.owner]=(dBy[u.owner]||0)+u.str;}
    // militia garrison
    const militia=Math.sqrt(Math.max(1000,dp.pop))*1.05*(dp.dev||1)*0.62;
    defB+=militia*(defN.tech||1);
    // air
    const attNids=[...new Set(atts.map(u=>u.owner))];
    let airA=0, airD=airSupport(dp.owner,pid);
    for(const id of attNids) airA+=airSupport(id,pid);
    // bombers add capture-oriented punch
    for(const u of unitsAt(pid).concat(atts)){
      if(normType(u.type)==="bomb"&&attNids.includes(u.owner)) airA+=u.str*0.25*Math.max(0.6,nations[u.owner].tech);
    }
    const aa=defs.some(u=>normType(u.type)==="aa")||unitsAt(pid).some(u=>u.owner===dp.owner&&normType(u.type)==="aa");
    if(aa){airA*=0.55; airD*=1.1;}
    atk+=airA; defB+=airD;
    if(typeof combinedArmsMul==="function"){ const cm=combinedArmsMul(atts,defs); atk*=cm.atk; defB*=cm.def; }
    let dmod=defModOf(dp,sea);
    if(river&&!inside.length)dmod*=1.15;
    if(enc)dmod*=0.72;
    defB*=dmod;
    const focus=attNids.includes(state.player)&&state.attackTarget===pid;
    if(focus)atk*=1.22;
    const rng=0.92+Math.random()*0.16;
    atk*=rng; defB*=(0.92+Math.random()*0.16);
    const delta=(atk-defB*0.8)/(atk+defB+1);
    // casualties — modest, close to the old abstract rate
    const aLossR=delta>0?0.0042:0.0072;
    const dLossR=delta>0?0.008:0.0038;
    let casA=0,casD=0;
    const aTot=atts.reduce((s,u)=>s+u.str,0)||1;
    const dTot=defs.reduce((s,u)=>s+u.str,0)||1;
    const aMed=typeof medicFactor==="function"?medicFactor(atts):1;
    const dMed=typeof medicFactor==="function"&&defs.length?medicFactor(defs):1;
    const casTechA=techMul(nations[atts[0].owner]||{},"casualty",1);
    const casTechD=techMul(defN,"casualty",1);
    for(const u of atts){const l=u.str*aLossR*(atk/(aTot+1))*2.2*aMed*casTechA; u.str=Math.max(0,u.str-l); casA+=l;}
    for(const u of defs){const l=u.str*dLossR*(defB/(dTot+1))*2.2*dMed*casTechD; u.str=Math.max(0,u.str-l); casD+=l;}
    // capture by leading attacker
    let lead=attNids[0], leadS=0;
    for(const id of attNids){const s=aBy[id]||0; if(s>leadS){leadS=s;lead=id;}}
    const att=nations[lead];
    if(att&&adjacentTo(att.id,dp) || inside.some(u=>u.owner===lead)){
      const key=String(lead);
      if(!dp.capture[key])dp.capture[key]=0;
      const bombB=atts.filter(u=>u.owner===lead&&(normType(u.type)==="bomb"||normType(u.type)==="art"||normType(u.type)==="sf")).length;
      const pace=(sea?32:42)*(focus?1.35:1)*(lead===state.player?1.15:1)*techMul(att,"cap",1)*(enc?1.55:1)*(bombB?1.08+Math.min(0.15,bombB*0.03):1);
      if(delta>0) dp.capture[key]+=Math.min(38, Math.max(3, delta*pace+(delta>0.25?10:0)));
      else dp.capture[key]=Math.max(0,dp.capture[key]+delta*8);
      if(dp.capture[key]>=100) caps.push({p:dp,att,def:defN,fromInvasion:false});
    }
    const b={pid, att:lead, def:dp.owner, atk, defB, casA, casD, delta, progress:clamp(dp.capture[String(lead)]||0,0,100), enc, terrain:dp.terrain, sea, river, aStr:aTot, dStr:dTot+militia};
    battles.push(b);
    if((casA>80||casD>40||delta>0.2) && typeof spawnBattleFX==="function") spawnBattleFX(dp, delta>0.35);
    if((casA>40||casD>40||delta>0.15||delta<-0.15) && (attNids.includes(state.player)||dp.owner===state.player||state.tick%3===0)){
      const an=nations[lead], dn=defN;
      if(an&&dn) log("war", an.name+" fought "+dn.name+" in "+dp.name+" — "+(delta>0?"attacker push":"held")+" (losses "+fmt(casA)+" / "+fmt(casD)+").");
    }
  }
  state.battles=battles;
  state.units=(state.units||[]).filter(u=>u.str>=120);
  for(const n of nations) if(n.alive) recountArmy(n);
  // captures: same one-winner adjacency rule as before, plus in-province occupiers
  const byP=new Map();
  for(const c of caps){
    if(!c||!c.p||!c.att)continue;
    const occ=unitsAt(c.p.id,c.att.id).some(u=>u.type!=="air");
    if(!c.fromInvasion && !adjacentTo(c.att.id,c.p) && !occ)continue;
    const score=c.p.capture[String(c.att.id)]||0;
    const cur=byP.get(c.p.id);
    if(!cur||score>cur.score) byP.set(c.p.id,{p:c.p,att:c.att,def:c.def,score,fromInvasion:c.fromInvasion,occ});
  }
  for(const c of byP.values()){
    retreatDefenders(c.p,c.def,c.att);
    applyCap(c.p,c.att,c.def,c.fromInvasion||c.occ);
    advanceInto(c.p,c.att.id);
  }
  // ticking forts
  for(const p of provinces){ if(p.forting>0){ p.forting--; if(unitsAt(p.id).some(u=>u.owner===p.owner&&normType(u.type)==="eng")) p.forting--; if(p.forting<=0){ p.fort=Math.min(3,(p.fort||0)+1); p.forting=0; } } }
}
function retreatDefenders(p,def,att){
  if(!def)return;
  const us=unitsAt(p.id,def.id);
  const opt=moveAdj(p).map(j=>provinces[j]).filter(q=>q&&q.owner===def.id);
  for(const u of us){
    if(!opt.length){u.str=0;continue;}
    const dest=opt[0];
    u.fromPid=u.pid; u.pid=dest.id; u.dest=-1; u.tx=dest.cx; u.ty=dest.cy;
  }
}
function advanceInto(p,nid){
  // walk a couple of adjacent auto units into the newly taken province
  let moved=0;
  for(const j of moveAdj(p)){
    for(const u of unitsAt(j,nid)){
      if(u.type==="air")continue;
      if(moved>=3)return;
      u.fromPid=u.pid; u.pid=p.id; u.dest=-1; u.tx=p.cx; u.ty=p.cy; moved++;
    }
  }
}
function beachheadUnits(nid,pid){
  const us=unitsOf(nid).filter(u=>u.type!=="air").sort((a,b)=>b.str-a.str);
  let n=0;
  for(const u of us){
    if(n>=3)break;
    u.fromPid=u.pid; u.pid=pid; u.dest=-1;
    const p=provinces[pid]; if(p){u.tx=p.cx;u.ty=p.cy;}
    n++;
  }
  if(n===0){
    const att=nations[nid];
    const str=Math.min((att.army||0)*0.12,12000);
    if(str>400){spawnUnit(nid,pid,str,"rifle"); recountArmy(att);}
  }
}
function tickAutoFront(){
  for(const n of nations){
    if(!n.alive)continue;
    if(n.id===state.player && !state.autoFront) continue;
    autoFrontFor(n);
  }
}
function autoFrontFor(n){
  const us=unitsOf(n.id).filter(u=> (n.id!==state.player) || (u.manual|| -40) < state.tick-4);
  if(!us.length)return;
  if(!n.wars.length){
    // peel leftover attack orders
    for(const u of us) if(u.dest>=0 && provinces[u.dest] && provinces[u.dest].owner!==n.id && !allied(n.id,provinces[u.dest].owner)) u.dest=-1;
    return;
  }
  const fronts=[]; // staging provinces
  const assaultOf={};
  for(const oid of n.wars){
    const pairs=warPairs(n.id,oid);
    for(const [ai,bi] of pairs){
      const mine=provinces[ai]&&provinces[ai].owner===n.id?ai:bi;
      const theirs=mine===ai?bi:ai;
      const ep=provinces[theirs];
      const cap=ep?(ep.capture[String(n.id)]||0):0;
      const stage=(cap>=45 && ep)?theirs:((provinces[mine]&&provinces[mine].owner===n.id)?mine:theirs);
      fronts.push(stage);
      assaultOf[stage]=theirs;
    }
    for(const u of us){ if(provinces[u.pid]&&provinces[u.pid].owner===oid){ fronts.push(u.pid); assaultOf[u.pid]=u.pid; } }
    if(!pairs.length && typeof accessFronts==="function"){
      for(const st of accessFronts(n,oid)){ fronts.push(st.stage); assaultOf[st.stage]=st.assault; }
    }
  }
  const uniq=[...new Set(fronts)];
  if(!uniq.length)return;
  let focus=(n.id===state.player?state.attackTarget:-1);
  if(focus>=0 && !uniq.includes(focus)){
    const fp=provinces[focus];
    const back=fp&&moveAdj(fp,n.id).map(j=>provinces[j]).find(q=>q&&q.owner===n.id);
    if(back){ assaultOf[back.id]=focus; focus=back.id; }
  }
    const cap=nProvs(n.id).find(p=>p.capital);
  let guard=null;
  if(cap&&us.length>=4){
    // light capital garrison
    const there=us.filter(u=>u.pid===cap.id);
    guard=there[0]||us[us.length-1];
    if(guard) guard.dest=cap.id;
  }
  const pool=us.filter(u=>u!==guard && u.type!=="air");
  const airs=us.filter(u=>u.type==="air");
  // assign by nearest front, overweight focus
  const load={}; for(const f of uniq) load[f]=0;
  function score(u,fid){
    const p=provinces[fid], q=provinces[u.pid];
    const d=Math.hypot((p.cx-q.cx),(p.cy-q.cy));
    let s=1/(d+40)+load[fid]*-0.00002;
    if(fid===focus)s+=2.5;
    return s;
  }
  // 60% of player force toward focus if set
  if(focus>=0&&uniq.includes(focus)&&n.id===state.player){
    const k=Math.max(1,Math.round(pool.length*0.6));
    pool.sort((a,b)=>score(b,focus)-score(a,focus));
    for(let i=0;i<k;i++){pool[i].dest=focus; load[focus]+=pool[i].str;}
    for(let i=k;i<pool.length;i++){
      let best=uniq[0],bs=-1e9;
      for(const f of uniq){const sc=score(pool[i],f); if(sc>bs){bs=sc;best=f;}}
      pool[i].dest=best; load[best]+=pool[i].str;
    }
  } else {
    for(const u of pool){
      let best=uniq[0],bs=-1e9;
      for(const f of uniq){const sc=score(u,f); if(sc>bs){bs=sc;best=f;}}
      u.dest=best; load[best]+=u.str;
    }
  }
  for(const u of pool){ if(u.dest>=0 && assaultOf[u.dest]!=null) u.assault=assaultOf[u.dest]; }
  for(const u of airs){
    // base just behind the busiest front
    let best=uniq[0],bs=-1;
    for(const f of uniq) if((load[f]||0)>bs){bs=load[f];best=f;}
    const fp=provinces[best];
    const back=moveAdj(fp).map(j=>provinces[j]).find(q=>q&&q.owner===n.id);
    u.dest=back?back.id:best;
  }
}
function absorbArmyDelta(){
  // Units are only created by paid recruitment (or initial seed). Just keep n.army in sync.
  for(const n of nations) if(n.alive) recountArmy(n);
}
function buildFort(pid,nid){
  const p=provinces[pid], n=nations[nid];
  if(!p||!n||p.owner!==nid)return false;
  if((p.fort||0)>=3){if(nid===state.player)feedback("This province is fully fortified.","war",true);return false;}
  if(p.forting>0){if(nid===state.player)feedback("A fort is already under construction.","war",true);return false;}
  const cost=180+120*(p.fort||0);
  if(n.money<cost){if(nid===state.player)feedback("Need "+fmt(cost)+" cr to fortify.","war",true);return false;}
  const hasEng=unitsAt(pid,nid).some(u=>normType(u.type)==="eng");
  n.money-=cost; p.forting=hasEng?1:2;
  if(nid===state.player){feedback("Fortifications begun in "+p.name+".","good",false); if(SFX.fort)SFX.fort();}
  return true;
}
function repatriateUnits(nid){
  const cap=nProvs(nid).find(p=>p.capital)||nProvs(nid)[0];
  for(const u of unitsOf(nid)){
    const p=provinces[u.pid];
    if(!p||p.owner===nid||allied(u.owner,p.owner))continue;
    if(cap){u.pid=cap.id;u.dest=-1;u.ax=cap.cx;u.ay=cap.cy;u.tx=cap.cx;u.ty=cap.cy;}
  }
}
function onNationDied(n){
  state.units=(state.units||[]).filter(u=>u.owner!==n.id);
}
function hitUnit(sx,sy){
  const hits=state._unitHits||[];
  for(let i=hits.length-1;i>=0;i--){
    const h=hits[i];
    if(sx>=h.x&&sx<=h.x+h.w&&sy>=h.y&&sy<=h.y+h.h)return h.uid;
  }
  return -1;
}
function drawUnitsAndBattles(){
  const now=performance.now();
  drawCombatLayer(now);
}

function renderUnitBar(){
  const bar=$("actionBar"); if(!bar||state.phase!=="play"||state.player<0)return false;
  const ids=(state.selectedUnits||[]).map(unitById).filter(u=>u&&u.owner===state.player);
  if(!ids.length)return false;
  const u=ids[0], n=nations[state.player];
  const typ=UTYPE[u.type]||UTYPE.inf;
  const p=provinces[u.pid];
  let html=`<span class="who" style="color:${displayColor(n)}">${ids.length>1?ids.length+" units":typ.name+" "+fmt(u.str)}</span>`;
  html+=`<span class="who" style="font-weight:500;color:var(--muted)">${p?p.name:""}${u.supplied===false?" · out of supply":""}${p&&p.terrain?" · "+p.terrain:""}</span>`;
  html+=`<button class="btn" id="uSplit">Split</button>`;
  html+=`<button class="btn" id="uMerge">Merge</button>`;
  if(canBuildType(n,"rifle")) html+=`<button class="btn" id="uInf">Riflemen</button>`;
  if(canBuildType(n,"medic")) html+=`<button class="btn" id="uMed">Medics</button>`;
  if(canBuildType(n,"sniper")) html+=`<button class="btn" id="uSnp">Snipers</button>`;
  if(canBuildType(n,"art")) html+=`<button class="btn" id="uArt">Artillery</button>`;
  if(canBuildType(n,"arm")) html+=`<button class="btn" id="uArm">Tanks</button>`;
  bar.innerHTML=html; bar.style.display="flex";
  const bind=(id,fn)=>{const el=$(id); if(el)el.onclick=fn;};
  bind("uSplit",()=>{splitUnit(u.id);renderUnitBar();});
  bind("uMerge",()=>{mergeSelected();renderUnitBar();});
  bind("uInf",()=>{convertUnit(u.id,"rifle");renderUnitBar();});
  bind("uMed",()=>{convertUnit(u.id,"medic");renderUnitBar();});
  bind("uSnp",()=>{convertUnit(u.id,"sniper");renderUnitBar();});
  bind("uArt",()=>{convertUnit(u.id,"art");renderUnitBar();});
  bind("uArm",()=>{convertUnit(u.id,"arm");renderUnitBar();});
  return true;
}
function toggleAutoFront(v){
  state.autoFront=v==null?!state.autoFront:!!v;
  const b=$("bAuto"); if(b){b.classList.toggle("on",state.autoFront); b.textContent=state.autoFront?"Auto-front":"Manual";}
  const c=$("chkAuto"); if(c)c.checked=state.autoFront;
  if(state.player>=0) feedback(state.autoFront?"Fronts will be managed automatically.":"You have direct command of your divisions.","good",false);
}
function frontCount(n){
  let c=0,seen=new Set();
  for(const p of provinces){
    if(p.owner!==n.id)continue;
    for(const j of allAdj(p)){
      const o=provinces[j].owner;
      if(o!==n.id&&atWar(n.id,o)){const k=p.id+":"+o;if(!seen.has(k)){seen.add(k);c++;}}
    }
  }
  return Math.max(1,c);
}
function armyShare(n, targetProvId){
  const f=frontCount(n);
  const base=n.army/f;
  if(n.id===state.player && state.attackTarget>=0){
    if(targetProvId===state.attackTarget) return n.army*0.62 + n.army*0.38/f;
    return n.army*0.38/f;
  }
  return base;
}
function tickCombat(){
  initTerrain();
  absorbArmyDelta();
  tickAutoFront();
  tickUnitMoves();
  tickSupply();
  tickFieldBattles();
}
function resolve(att,def,dp,aShare,dShare,sea,caps){
  if(!att||!def||!dp||dp.owner!==def.id)return;
  // Only the nation whose front actually touches this province may siege it
  if(!adjacentTo(att.id,dp))return;
  const militia=Math.sqrt(Math.max(1000,dp.pop))*1.15*(dp.dev||1);
  const focus=att.id===state.player && state.attackTarget===dp.id;
  const atk=Math.max(40,aShare*att.tech*techMul(att,"atk",1)*(0.92+Math.random()*0.16))*(sea?0.85:1)*(focus?1.25:1);
  const defB=(Math.max(30,dShare*0.65)*def.tech*techMul(def,"atk",1)+militia)*(0.92+Math.random()*0.16)*(dp.nukeScar?0.7:1);
  const delta=(atk-defB*0.8)/(atk+defB+1);
  const key=String(att.id);
  if(!dp.capture[key])dp.capture[key]=0;
  const pace=(sea?32:42)*(focus?1.35:1)*(att.id===state.player?1.15:1)*techMul(att,"cap",1);
  if(delta>0){
    dp.capture[key]+=Math.min(38, Math.max(3, delta*pace + (delta>0.25?10:0)));
    att.army=Math.max(0,att.army-atk*0.004);
    def.army=Math.max(0,def.army-defB*0.008);
  } else {
    dp.capture[key]=Math.max(0,dp.capture[key]+delta*8);
    att.army=Math.max(0,att.army-atk*0.007);
    def.army=Math.max(0,def.army-defB*0.004);
  }
  if(dp.capture[key]>=100)caps.push({p:dp,att,def});
}
function applyCap(p,att,def,fromInvasion){
  if(!p||!att||!def||p.owner!==def.id)return;
  if(typeof canCapture==="function"){ if(!canCapture(att.id,p,fromInvasion))return; }
  else if(!fromInvasion && !adjacentTo(att.id,p))return;
  const was=p.capital; p.owner=att.id; p.capture={}; p.flash=1; p.pop*=0.94;
  if(typeof spawnCaptureFX==="function") spawnCaptureFX(p);
  bumpMap();
  att.army=Math.max(0,att.army*0.995);
  att.warExh=Math.min(100,(att.warExh||0)+8);
  if(state.attackTarget===p.id)state.attackTarget=-1;
  if(was){p.capital=false;const rest=nProvs(def.id);if(rest.length){rest.sort((a,b)=>b.pop-a.pop);rest[0].capital=true;}}
  if(typeof captureBasesAt==="function") captureBasesAt(p.id,att.id,def.id);
  def.lastHitBy=att.id;
  addRel(att.id,def.id,-8);
  log("cap",att.name+" captured "+p.name+" from "+def.name+".");
  if(def.id===state.player) notify(att.name+" captured "+p.name+" from you.","cap","important");
  else if(att.id===state.player) notify(att.name+" captured "+p.name+" from "+def.name+".","cap","info");
  if(att.id===state.player||def.id===state.player)SFX.cap();
  if(att.id===state.player){
    unlockAch("first_cap");
    const land= (p.neighbors||[]).some(j=>provinces[j]&&provinces[j].owner===att.id && !(p.sea||[]).includes(j));
    if(!land && (fromInvasion|| (p.sea||[]).length)) unlockAch("island");
  }
}

function declareWar(a,b,silent){
  const A=nations[a],B=nations[b];
  if(!A||!B||!A.alive||!B.alive||a===b||atWar(a,b))return false;
  if((A.truce[b]||0)>0){
    if(a!==state.player && b!==state.player) return false;
    // Player may break a Congress truce to keep fighting
    if(!silent) log("war","You broke the ceasefire with "+B.name+".");
    delete A.truce[b]; delete B.truce[a];
  }
  if(!canDeclareWar(a,b)){
    if(!silent) feedback((typeof reachAdvice==="function"?reachAdvice(a,b):("Cannot declare war on "+B.name+".")),"war",true);
    return false;
  }
  if(typeof revokeAccess==="function"){ revokeAccess(a,b,true); revokeAccess(b,a,true); }
  if(allied(a,b))breakAlliance(a,b,true);
  A.wars.push(b);B.wars.push(a);A.lastWarMonth=state.tick;B.lastWarMonth=state.tick;
  if(A.lastOffensive==null||a!==state.player) A.lastOffensive=state.tick;
  addRel(a,b,-70);
  // neighbors mildly dislike the aggressor (helps coalitions form)
  for(const nid of neighNats(b)){if(nid!==a)addRel(a,nid,-6);}
  // defensive call — honor rate depends on personality, fear, and current wars
  for(const al of B.allies.slice()){
    if(!nations[al]||!nations[al].alive||al===a||atWar(al,a))continue;
    if(al===state.player){/* offer later */}
    else {
      const Al=nations[al];
      const honor=(Al.personality==="peaceful"?0.72:Al.personality==="expansionist"?0.4:0.55)+rel(al,b)/400;
      const busy=(Al.wars||[]).length>=(Al.maxWars||1) || (Al.warExh||0)>55 || !canAffordWar(Al);
      if(!busy && canReach(al,a) && Math.random()<honor){
        if(declareWar(al,a,true)){
          const msg=Al.name+" honors its alliance with "+B.name+" and joins the war against "+A.name+".";
          log("war",msg);
          if(a===state.player) notify(msg,"war","important");
          else if(b===state.player||al===state.player) notify(msg,"war","info");
        }
      }
    }
  }
  callPuppetsToWar(a,b); callPuppetsToWar(b,a);
  if(a===state.player){state.playerDeclaredWar=true; unlockAch("first_war");}
  if(!silent){log("war",A.name+" declared war on "+B.name+"!");if(a===state.player||b===state.player)SFX.war();}
  if(b===state.player) notify(A.name+" declared war on you!","war","important");
  else if(a===state.player) notify(A.name+" declared war on "+B.name+"!","war","info");
  renderPanel();return true;
}
function makePeace(a,b,silent){
  const A=nations[a],B=nations[b]; if(!A||!B)return;
  A.wars=A.wars.filter(id=>id!==b); B.wars=B.wars.filter(id=>id!==a);
  A.truce[b]=10; B.truce[a]=10; addRel(a,b,15);
  for(const p of provinces){if(p.owner===a)delete p.capture[String(b)];if(p.owner===b)delete p.capture[String(a)];}
  if(state.peaceOffer&&((state.peaceOffer.from===a&&state.peaceOffer.to===b)||(state.peaceOffer.from===b&&state.peaceOffer.to===a)))state.peaceOffer=null;
  // clear invasions between the two
  if(state.invasions)state.invasions=state.invasions.filter(i=>!((i.att===a&&i.def===b)||(i.att===b&&i.def===a)));
  if(typeof repatriateUnits==="function"){repatriateUnits(a);repatriateUnits(b);}
  if(!silent){log("peace",A.name+" and "+B.name+" signed a peace.");if(a===state.player||b===state.player){SFX.peace(); unlockAch("peace");}}
  renderPanel();
}
function formAlliance(a,b,silent){
  const A=nations[a],B=nations[b]; if(!A||!B||allied(a,b)||atWar(a,b)||a===b)return false;
  A.allies.push(b); B.allies.push(a); addRel(a,b,40);
  if(!silent){log("ally",A.name+" and "+B.name+" formed an alliance.");SFX.ally(); if(a===state.player||b===state.player)unlockAch("ally");}
  renderPanel();return true;
}
function breakAlliance(a,b,silent){
  const A=nations[a],B=nations[b]; if(!A||!B)return;
  A.allies=A.allies.filter(id=>id!==b); B.allies=B.allies.filter(id=>id!==a); addRel(a,b,-25);
  if(!silent)log("ally",A.name+" ended its alliance with "+B.name+".");
}
function playerOfferPeace(oid){
  const me=nations[state.player],o=nations[oid]; if(!me||!o)return;
  const winning=powerOf(o)>powerOf(me)*1.25 && nCount(oid)>=nCount(state.player);
  if(winning&&Math.random()<0.65)log("war",o.name+" rejected your peace offer.");
  else makePeace(me.id,o.id);
}
function playerDemandVassal(oid){
  const me=nations[state.player],o=nations[oid]; if(!me||!o||!atWar(me.id,o.id))return;
  const lasted=state.tick-(me.lastWarMonth||-30);
  const winning=warPower(me)>warPower(o)*1.15 || nCount(oid)<Math.max(1,(o.baseProvs||nCount(oid)));
  if(!winning && lasted<6){feedback(o.name+" still has the strength to refuse vassalage.","war",true);return;}
  const accept=warPower(me)>warPower(o)*1.2 || nCount(oid)<Math.max(1,(o.baseProvs||nCount(oid))*0.8);
  if(accept){puppetize(me.id,o.id); renderPanel(true); renderActionBar();}
  else {log("war",o.name+" rejected your demand of vassalage."); feedback(o.name+" rejected the demand.","war",true);}
}
function playerOfferAlly(oid){
  const o=nations[oid],me=nations[state.player]; if(!o||!me)return;
  const score=rel(me.id,o.id)+ (powerOf(me)>powerOf(o)?10:-5) + (o.wars.length?15:0) - (nCount(me.id)>nCount(oid)*3?20:0);
  if(score>-10 && Math.random()<0.7+score/200){formAlliance(me.id,oid);}
  else log("ally",o.name+" declined a formal alliance.");
}

/* ---------------- AI ---------------- */
function tickAI(n){
  n.aiTimer--; if(n.aiTimer>0)return;
  n.aiTimer=3+Math.floor(Math.random()*5);
  const pers=n.personality==="expansionist"?"expansionist":n.personality==="opportunist"?"opportunist":"peaceful";
  const targetBud=pers==="expansionist"?{eco:32,mil:50,res:18}:pers==="opportunist"?{eco:42,mil:38,res:20}:{eco:52,mil:28,res:20};
  if(n.wars.length){targetBud.mil=Math.min(68,targetBud.mil+12);targetBud.eco=Math.max(18,targetBud.eco-8);targetBud.res=100-targetBud.mil-targetBud.eco;}
  if((n.warExh||0)>50){targetBud.mil=Math.max(22,targetBud.mil-8);targetBud.eco=Math.min(60,targetBud.eco+8);targetBud.res=100-targetBud.mil-targetBud.eco;}
  for(const k of ["eco","mil","res"])n.budget[k]=lerp(n.budget[k],targetBud[k],0.28);
  const sm=n.budget.eco+n.budget.mil+n.budget.res; n.budget.eco*=100/sm;n.budget.mil*=100/sm;n.budget.res*=100/sm;
  if(typeof aiManageAccess==="function") aiManageAccess(n);
  if(typeof aiMaybeDistantStrike==="function") aiMaybeDistantStrike(n);
  if(typeof aiBuildBases==="function") aiBuildBases(n);

  // Seek peace when losing, exhausted, broke, or the war has gone stale
  for(const oid of n.wars.slice()){
    const o=nations[oid]; if(!o||!o.alive){makePeace(n.id,oid,true);continue;}
    const myP=nCount(n.id),thP=nCount(oid),myPow=warPower(n),thPow=warPower(o);
    const lasted=state.tick-(n.lastWarMonth||-30);
    const losing=myPow<thPow*0.85||(myP<thP*0.85&&myPow<thPow);
    const stale=lasted>14 && Math.abs(myPow-thPow)/(thPow+1)<0.3;
    const tired=(n.warExh||0)>48 || lasted>22;
    const broke=n.money<0 || (n.ledger&&n.ledger.net<0&&n.money<(n.army*0.012)*3);
    if(losing||stale||tired||broke){
      if(oid===state.player){if(!state.peaceOffer||state.peaceOffer.from!==n.id){state.peaceOffer={from:n.id,to:oid};log("peace",n.name+" offers you peace.");notify(n.name+" offers you peace. Open Diplo to answer.","peace","important"); if(state.tab==="diplo")renderPanel();}}
      else if(losing||tired||broke||Math.random()<0.65) makePeace(n.id,oid);
    }
  }

  // Puppet a beaten rival instead of grinding them down
  for(const oid of n.wars.slice()){
    const o=nations[oid]; if(!o||!o.alive)continue;
    if(oid===state.player)continue;
    const lasted=state.tick-(n.lastWarMonth||-30);
    if(lasted>=8 && nCount(oid)<Math.max(1,(o.baseProvs||nCount(oid))) && warPower(n)>warPower(o)*1.35 && Math.random()<0.22){
      puppetize(n.id,oid);
    }
  }

  // Alliances: threatened neighbors, or a coalition against a runaway
  if(n.allies.length<3 && Math.random()<0.32){
    const threat=neighNats(n.id).filter(i=>nations[i].alive&&!allied(n.id,i)&&!atWar(n.id,i)).sort((a,b)=>warPower(nations[b])-warPower(nations[a]))[0];
    const runaway=nations.filter(o=>o.alive&&o.id!==n.id&&!allied(n.id,o.id)&&isRunaway(o)).sort((a,b)=>nCount(b.id)-nCount(a.id))[0];
    let cand=null;
    if(runaway){
      const friends=neighNats(n.id).filter(i=>i!==runaway.id&&nations[i].alive&&!allied(n.id,i)&&!atWar(n.id,i)&&rel(i,runaway.id)<25);
      if(friends.length)cand=friends.sort((a,b)=>warPower(nations[b])-warPower(nations[a]))[0];
    }
    if(!cand && threat && warPower(nations[threat])>warPower(n)*1.05){
      const pals=neighNats(n.id).filter(i=>i!==threat&&!allied(n.id,i)&&!atWar(n.id,i)&&nations[i].alive);
      if(pals.length)cand=pals[0];
    }
    if(!cand && pers==="peaceful" && Math.random()<0.18){
      const pals=neighNats(n.id).filter(i=>!allied(n.id,i)&&!atWar(n.id,i)&&rel(n.id,i)>-5);
      if(pals.length)cand=pals[Math.floor(Math.random()*pals.length)];
    }
    if(cand!=null){
      if(cand===state.player){if(!state.allyOffer){state.allyOffer={from:n.id};log("ally",n.name+" proposes an alliance.");notify(n.name+" proposes an alliance. Open Diplo to answer.","ally","info"); if(state.tab==="diplo")renderPanel();}}
      else if(Math.random()<0.58)formAlliance(n.id,cand);
    }
  }

  // Offensive war — late, rare, and only with a clear advantage
  if(state.tick<14)return;
  if(n.wars.length>=n.maxWars)return;
  if(n.wars.length>=1 && pers!=="expansionist")return;
  if(n.wars.length>=1 && (n.warExh||0)>20)return;
  const cd=pers==="peaceful"?36:pers==="expansionist"?20:26;
  if(state.tick-(n.lastOffensive||-48)<cd)return;
  if((n.warExh||0)>28)return;
  if(!canAffordWar(n))return;

  const landN=new Set(), seaN=new Set();
  for(const p of provinces){if(p.owner!==n.id)continue;for(const j of p.neighbors){const o=provinces[j].owner;if(o!==n.id&&nations[o]&&nations[o].alive)landN.add(o);}for(const j of (p.sea||[])){const o=provinces[j]&&provinces[j].owner;if(o!==n.id&&nations[o]&&nations[o].alive&&pairDistDeg(p.id,j)<=8)seaN.add(o);}}
  const neigh=[...new Set([...landN,...seaN])];
  let best=null,bestS=0;
  const myPow=warPower(n);
  const runaway=nations.filter(o=>o.alive&&o.id!==n.id&&isRunaway(o)).sort((a,b)=>nCount(b.id)-nCount(a.id))[0];
  function natCent(id){let x=0,y=0,c=0;for(const p of provinces)if(p.owner===id){x+=p.cx;y+=p.cy;c++;}return c?{x:x/c,y:y/c}:{x:0,y:0};}
  const myC=natCent(n.id);
  const minRatio=(pers==="peaceful"?2.05:pers==="expansionist"?1.4:1.55)*diffCfg().aiRatio;

  for(const oid of neigh){
    if(atWar(n.id,oid)||(n.truce[oid]||0)>0||allied(n.id,oid))continue;
    const o=nations[oid]; if(!o||!o.alive)continue;
    // Respect a binding Congress ceasefire already covered by truce
    const theirPow=defensePower(o,n.id);
    let ratio=myPow/(theirPow+1);
    if(oid===state.player){
      if(state.tick<24)continue; // don't steamroll the player early
      ratio*=0.72;
    }
    const vsRunaway=runaway&&oid===runaway.id;
    if(!landN.has(oid)){
      const c=natCent(oid); const d=Math.hypot(myC.x-c.x,myC.y-c.y)/20;
      if(d>28 && !vsRunaway) continue;
      ratio*=0.7;
    }
    // Need a reason other than "they are weaker" — except expansionists with a strong edge
    const busy=o.wars.length>0;
    const hostile=rel(n.id,oid)<-25 || o.condemned>0;
    const midgame=state.tick>=36, late=state.tick>=96;
    const reason=vsRunaway||busy||hostile||(pers==="expansionist"&&ratio>1.7)
      ||(midgame&&pers!=="peaceful"&&ratio>minRatio+0.08)
      ||(late&&ratio>minRatio+0.15);
    if(!reason && pers!=="expansionist") continue;
    if(!reason && pers==="expansionist" && state.tick<20) continue;
    if(oid===state.player && state.tick<48 && !hostile && !vsRunaway) continue;
    if(ratio<minRatio && !vsRunaway) continue;
    if(vsRunaway && ratio<1.15) continue; // coalition still needs a fighting chance
    let score=ratio;
    if(busy)score*=(pers==="opportunist"?1.2:1.05);
    if(vsRunaway)score*=1.25;
    if(hostile)score*=1.1;
    if(oid===state.player)score*=0.8;
    if(score>bestS){best=oid;bestS=score;}
  }
  const pDeclare=(pers==="expansionist"?0.08:pers==="opportunist"?0.045:0.015)*diffCfg().aiDeclare*(state.tick>=96?1.7:state.tick>=36?1.35:1);
  const boost=(runaway&&best===runaway.id)?0.1:0;
  if(best!=null && Math.random()<pDeclare+boost){
    n.lastOffensive=state.tick;
    declareWar(n.id,best);
  }
}

function checkFallen(){
  for(const n of nations){
    if(!n.alive)continue;
    if(!nCount(n.id)){
      n.alive=false;n.army=0;
      if(typeof onNationDied==="function")onNationDied(n);
      for(const oid of n.wars.slice())makePeace(n.id,oid,true);
      for(const a of n.allies.slice())breakAlliance(n.id,a,true);
      const killer=nations[n.lastHitBy];
      log("fall", n.name+" has been conquered!");
      if(killer&&killer.id===state.player) unlockAch("first_kill");
    }
  }
}
function checkEnd(){
  if(state.phase!=="play"||state.player<0)return;
  const total=provinces.length, mine=nCount(state.player);
  if(mine===0||!nations[state.player].alive){endGame(false,nations[state.player].name+" is gone. Your flag has been hauled down.");return;}
  if(mine/total>=WIN)endGame(true,nations[state.player].name+" holds "+Math.round(mine/total*100)+"% of the world after "+Math.round(yearsElapsed())+" years.");
}
function endGame(win,msg){
  state.phase="end";state.paused=true;state.outcome=win?"win":"lose";
  $("endo").style.display="flex"; $("endT").textContent=win?"VICTORY":"DEFEAT"; $("endT").style.color=win?"var(--gold)":"var(--red)";
  $("endM").textContent=msg; log("sys",win?"The Earth is yours.":"Your reign has ended."); (win?SFX.win:SFX.lose)(); updateSpeed();
  if(win) unlockAch("world");
  renderEndSummary();
}

/* ---------------- Events ---------------- */
function worldEvents(){
  if(state.tick<4||state.tick%5!==0)return;
  if(Math.random()<0.22){
    const pool=nations.filter(n=>n.alive);
    const n=pool[Math.floor(Math.random()*pool.length)];
    if(Math.random()<0.55){
      n.boom=8+Math.floor(Math.random()*6);
      log("ev","Economic boom in "+n.name+" — trade and industry surge.");
      if(n.id===state.player)SFX.boom();
    } else if(n.wars.length||n.money<0||n.revolt>0){
      n.revolt=6; n.army*=0.9; n.money*=0.85;
      log("ev","Unrest and protests rock "+n.name+".");
    } else if(Math.random()<0.35){
      n.boom=6; log("ev",n.name+" announces a wave of infrastructure investment.");
    }
  }
  if(state.congress.armsLimit>0)state.congress.armsLimit--;
}

/* ---------------- Nukes ---------------- */
function focusAttack(pid){
  const p=provinces[pid];
  if(!p||state.player<0||p.owner===state.player)return;
  const o=p.owner;
  if(!atWar(state.player,o)){
    if(!declareWar(state.player,o))return;
  }
  state.selectedProv=p.id; state.selected=o;
  const reachable=typeof landPathExists==="function"?landPathExists(state.player,p.id):adjacentTo(state.player,p);
  if(p.coastal && !reachable){
    const err=canInvade(state.player,p.id);
    if(!err){ launchInvasion(state.player,p.id); state.attackTarget=p.id; renderActionBar(); renderPanel(); return; }
    feedback((typeof reachAdvice==="function"?reachAdvice(state.player,o,p.id):err),"war",true);
    renderActionBar(); renderPanel();
    return;
  }
  if(!reachable && !adjacentTo(state.player,p)){
    feedback((typeof reachAdvice==="function"?reachAdvice(state.player,o,p.id):("You have no path to "+p.name+".")),"war",true);
    renderActionBar(); renderPanel();
    return;
  }
  state.attackTarget=p.id;
  log("war","Your armies concentrate on "+p.name+".");
  SFX.click(); renderActionBar(); renderPanel();
}
function canNuke(att,defProv){
  const A=nations[att];
  return A&&A.nukeArmed&&A.nukes>0&&A.nukeCD<=0&&defProv&&defProv.owner!==att&&atWar(att,defProv.owner);
}
function launchNuke(att,defProv){
  if(!canNuke(att,defProv))return;
  const A=nations[att],D=nations[defProv.owner];
  A.nukes--; A.nukeCD=8;
  defProv.pop*=0.35; defProv.dev=Math.min(defProv.dev,0.55); defProv.nukeScar=24; defProv.flash=1.4;
  D.army=Math.max(0,D.army*0.88); A.army=Math.max(0,A.army*0.99);
  // world outrage
  for(const n of nations){if(n.id!==att&&n.alive)addRel(att,n.id,-35);}
  A.condemned=Math.max(A.condemned,18);
  log("fall",A.name+" launched a nuclear strike on "+defProv.name+" ("+D.name+")!");
  SFX.nuke();
  // emergency congress soon
  if(state.congress.nextIn>2)state.congress.nextIn=2;
  renderPanel();
}

/* ---------------- World Congress ---------------- */
function maybeCongress(){
  if(state.phase!=="play")return;
  if(state.congress.open){
    if(state.congress.autoIn>0)state.congress.autoIn--;
    if(state.congress.autoIn<=0) resolveCongress();
    return;
  }
  state.congress.nextIn--;
  if(state.congress.nextIn>0)return;
  openCongress();
}
function bindCongressBanner(show){
  const ban=$("unBanner"); if(!ban)return;
  if(!show){ban.style.display="none"; return;}
  ban.style.display="flex";
  ban.innerHTML=`<span>Congress in session</span><button type="button" class="ib" id="unGo">Open</button><button type="button" class="ib" id="unHide" title="Hide">×</button>`;
  const go=$("unGo"); if(go)go.onclick=e=>{e.preventDefault();e.stopPropagation(); state.tab="un"; document.querySelectorAll("#tabs button").forEach(b=>b.classList.toggle("on",b.dataset.t==="un")); renderPanel();};
  const hi=$("unHide"); if(hi)hi.onclick=e=>{e.preventDefault();e.stopPropagation(); ban.style.display="none";};
}
function openCongress(){
  state.congress.open=true; state.congress.session++; state.congress.playerProposed=false; state.congress.items=[];
  state.congress.nextIn=12; state.congress.autoIn=state.autoAbstain?1:3;
  // Never pause or auto-open a panel — a small badge is enough
  updateSpeed();
  bindCongressBanner(true);
  // AI proposals
  const alive=nations.filter(n=>n.alive&&!n.expelled);
  // find aggressor
  const agg=alive.filter(n=>n.wars.length>0).sort((a,b)=>b.wars.length-a.wars.length||nCount(b.id)-nCount(a.id))[0];
  const wars=[];
  for(const n of alive)for(const o of n.wars)if(o>n.id&&nations[o]&&nations[o].alive){
    if(n.id===state.player||o===state.player) continue; // don't railroad the player's wars
    wars.push([n.id,o]);
  }
  const proposers=alive.filter(n=>n.id!==state.player).sort((a,b)=>powerOf(b)-powerOf(a));
  function addAI(type,payload,from){state.congress.items.push({id:state.congress.items.length,type,from,payload,playerVote:null,result:null});}
  if(agg&&Math.random()<0.75){
    const from=(proposers.find(p=>p.id!==agg.id&&(atWar(p.id,agg.id)||rel(p.id,agg.id)<0))||proposers[0]);
    if(from&&from.id!==agg.id) addAI(agg.nukes&&agg.nukeCD>=0&&agg.condemned?"expel":"sanction",{target:agg.id},from.id);
  }
  if(wars.length&&Math.random()<0.7){
    const [a,b]=wars[Math.floor(Math.random()*wars.length)];
    const from=proposers.find(p=>p.id!==a&&p.id!==b)||proposers[0];
    if(from) addAI("ceasefire",{a,b},from.id);
  }
  if(Math.random()<0.4){const from=proposers.find(p=>p.personality==="merchant")||proposers[1]||proposers[0]; if(from) addAI("trade",{},from.id);}
  if(Math.random()<0.28){const from=proposers.find(p=>p.personality!=="aggressive")||proposers[0]; if(from) addAI("arms",{},from.id);}
  if(agg&&agg.condemned>0&&Math.random()<0.4){const from=proposers[0]; if(from&&from.id!==agg.id) addAI("condemn",{target:agg.id},from.id);}
  if(!state.congress.items.length&&proposers[0]) addAI("trade",{},proposers[0].id);
  log("un","The World Congress convenes (session "+state.congress.session+").");
  SFX.un();
  $("unBadge").style.display="inline";
  bindCongressBanner(true);
  if(state.autoAbstain) state.congress.autoIn=1;
  notify("World Congress is in session. Open the Congress tab to vote.","un","info");
}
function resTitle(it){
  const N=id=>nations[id]?nations[id].name:"?";
  const F=N(it.from);
  switch(it.type){
    case "sanction": return F+" moves to sanction "+N(it.payload.target);
    case "ceasefire": return F+" calls for a ceasefire between "+N(it.payload.a)+" and "+N(it.payload.b);
    case "arms": return F+" proposes a global arms limitation";
    case "trade": return F+" proposes a multilateral trade pact";
    case "condemn": return F+" moves to condemn "+N(it.payload.target);
    case "expel": return F+" moves to suspend "+N(it.payload.target)+" from the Congress";
    default: return "Resolution";
  }
}
function resDesc(it){
  switch(it.type){
    case "sanction": return "The target's income is reduced by 30% for 18 months.";
    case "ceasefire": return "A 10-month truce is imposed and fighting stops immediately.";
    case "arms": return "Worldwide recruitment is curtailed for 12 months.";
    case "trade": return "Nations that vote yes receive a 14% income boost for 16 months.";
    case "condemn": return "The target is diplomatically isolated for a year.";
    case "expel": return "The target loses its vote and Congress privileges for 24 months.";
    default: return "";
  }
}
function aiVoteOn(voter,it){
  if(!voter.alive||voter.expelled)return "abstain";
  const t=it.payload&&it.payload.target, a=it.payload&&it.payload.a, b=it.payload&&it.payload.b;
  if(voter.id===t)return "no";
  let s=rel(voter.id,it.from)*0.25;
  s+=Math.min(25,(powerOf(nations[it.from])/(powerOf(voter)+1)-1)*12); // fear/respect
  if(allied(voter.id,it.from))s+=35;
  if(t!=null){if(allied(voter.id,t))s-=50; if(atWar(voter.id,t))s+=45; s+=rel(voter.id,t)*-0.2; if(nations[t]&&nations[t].condemned)s+=10;}
  if(it.type==="ceasefire"){
    if(voter.id===a||voter.id===b){const other=voter.id===a?b:a; const losing=powerOf(voter)<powerOf(nations[other])*0.8; s+=losing?40:-15;}
    else s+=15;
  }
  if(it.type==="arms")s+=voter.personality==="merchant"?20:voter.personality==="aggressive"?-25:-5;
  if(it.type==="trade")s+=atWar(voter.id,it.from)?-30:18;
  if(it.type==="expel")s+=(t!=null&&nations[t]&&nations[t].nukeArmed&&nations[t].condemned)?20:-5;
  if(voter.id===state.player)return null;
  if(s>12)return "yes"; if(s<-12)return "no"; return Math.random()<0.5?"abstain":(s>0?"yes":"no");
}
function resolveCongress(){
  const items=state.congress.items;
  for(const it of items){
    const votes={yes:[],no:[],abstain:[]};
    for(const n of nations){
      if(!n.alive)continue;
      let v;
      if(n.id===state.player)v=it.playerVote||"abstain";
      else v=aiVoteOn(n,it);
      votes[v].push(n.id);
    }
    const pass=votes.yes.length>votes.no.length;
    it.result={votes,pass};
    applyResolution(it,pass,votes);
    const line=resTitle(it)+(pass?" — PASSED":" — defeated")+" (yes "+votes.yes.length+", no "+votes.no.length+", abstain "+votes.abstain.length+")";
    log("un",line);
    state.congress.history.unshift({t:`${state.year} ${MONTHS[state.month].slice(0,3)}`,text:line,pass});
    if(state.congress.history.length>40)state.congress.history.pop();
    if(pass && it.from===state.player) unlockAch("congress_win");
  }
  state.congress.open=false; $("unBadge").style.display="none"; const ban=$("unBanner"); if(ban)ban.style.display="none";
  SFX.un();
  if(state.tab==="nation") updateNationLive();
  else renderPanel();
}
function applyResolution(it,pass,votes){
  if(!pass)return;
  const t=it.payload&&it.payload.target;
  if(it.type==="sanction"&&t!=null&&nations[t]){nations[t].sanction=Math.max(nations[t].sanction,18);addRel(it.from,t,-20);}
  if(it.type==="ceasefire"){
    const a=it.payload.a,b=it.payload.b;
    const involves=a===state.player||b===state.player;
    if(involves && it.playerVote!=="yes"){log("un","You declined to honor the ceasefire; the war continues.");}
    else {if(atWar(a,b))makePeace(a,b,true);nations[a].truce[b]=Math.max(nations[a].truce[b]||0,6);nations[b].truce[a]=Math.max(nations[b].truce[a]||0,6);}
  }
  if(it.type==="arms"){state.congress.armsLimit=(state.congress.armsLimit||0)+8;}
  if(it.type==="trade"){for(const id of votes.yes){if(nations[id])nations[id].trade=Math.max(nations[id].trade,16);}}
  if(it.type==="condemn"&&t!=null&&nations[t]){nations[t].condemned=Math.max(nations[t].condemned,12);for(const n of nations)if(n.id!==t)addRel(t,n.id,-12);}
  if(it.type==="expel"&&t!=null&&nations[t]){nations[t].expelled=Math.max(nations[t].expelled,24);nations[t].condemned=Math.max(nations[t].condemned,12);}
}
function playerPropose(type,payload){
  if(!state.congress.open||state.congress.playerProposed||state.player<0)return;
  if(nations[state.player].expelled)return;
  state.congress.items.push({id:state.congress.items.length,type,from:state.player,payload:payload||{},playerVote:"yes",result:null});
  state.congress.playerProposed=true;
  log("un","You submitted a resolution to the floor.");
  renderPanel();
}

/* ---------------- Save / load ---------------- */
function snapshot(){
  return {
    v:6, phase:state.phase, player:state.player, selected:state.selected,
    paused:state.paused, speed:state.speed, year:state.year, month:state.month, tick:state.tick,
    log:state.log.slice(0,80), relations:state.relations,
    congress:{open:false,session:state.congress.session,items:[],history:state.congress.history,playerProposed:false,nextIn:state.congress.nextIn,armsLimit:state.congress.armsLimit||0},
    nations:nations.map(n=>({
      id:n.id,pop:n.pop,gdp:n.gdp,army:n.army,tech:n.tech,money:n.money,budget:{...n.budget},
      alive:n.alive,wars:n.wars.slice(),truce:{...n.truce},allies:n.allies.slice(),
      lastWarMonth:n.lastWarMonth,lastOffensive:n.lastOffensive,personality:n.personality,aiTimer:n.aiTimer,
      maxWars:n.maxWars,warExh:n.warExh||0,baseProvs:n.baseProvs,ledger:n.ledger,
      sanction:n.sanction,trade:n.trade,condemned:n.condemned,expelled:n.expelled,boom:n.boom,revolt:n.revolt,
      nukes:n.nukes,nukeCD:n.nukeCD,nukeArmed:n.nukeArmed,
      navy:n.navy||0,rp:n.rp||0,techs:n.techs?{...n.techs}:{},tech0:n.tech0,overlord:n.overlord,puppets:(n.puppets||[]).slice(),puppetAge:n.puppetAge||0,
      tax:n.tax,conscript:n.conscript,tariffs:n.tariffs?{...n.tariffs}:{},debt:n.debt||0,manpower:n.manpower||0,
      rq:(n.rq||[]).map(s=>({...s})),rqueue:(n.rqueue||[]).slice(),trainQ:(n.trainQ||[]).map(s=>({...s})),ships:n.ships?{...n.ships}:{},stability:n.stability||70,
      milAccess:(n.milAccess||[]).slice(),bombCD:n.bombCD||0,missileCD:n.missileCD||0
    })),
    provinces:provinces.map(p=>({id:p.id,owner:p.owner,pop:p.pop,dev:p.dev,wealth:p.wealth,capital:p.capital,capture:{...p.capture},nukeScar:p.nukeScar,terrain:p.terrain,fort:p.fort||0,forting:p.forting||0})),
    invasions:(state.invasions||[]).map(i=>({...i})),
    units:(state.units||[]).map(u=>({id:u.id,owner:u.owner,pid:u.pid,str:u.str,type:u.type,dest:u.dest,manual:u.manual,ax:u.ax,ay:u.ay,tx:u.tx,ty:u.ty,fromPid:u.fromPid,assault:u.assault,facing:u.facing,loco:u.loco,wps:u.wps?u.wps.map(w=>({...w})):null,wpI:u.wpI,route:u.route&&u.route.slice(),hold:!!u._hold,fromDrop:!!u.fromDrop})),
    battles:(state.battles||[]).map(b=>({...b})),
    autoFront:!!state.autoFront, globeOn:!!state.globeOn, nextUnitId:state.nextUnitId||1,
    bases:(state.bases||[]).map(b=>({...b})), nextBaseId:state.nextBaseId||1,
    history:(state.history||[]).slice(-240),
    runAchs:(state.runAchs||[]).slice(),
    playerDeclaredWar:!!state.playerDeclaredWar,
    startPop:state.startPop,startArmy:state.startArmy,startGdp:state.startGdp,startYear:state.startYear||2026,
    diff:state.diff||"normal", scenario:state.scenario||"modern"
  };
}
function applySnap(s){
  if(!s||(s.v!==1&&s.v!==2&&s.v!==3&&s.v!==4&&s.v!==5&&s.v!==6))throw new Error("bad save");
  state.phase=s.phase==="title"?"pick":s.phase; state.player=s.player; state.selected=s.selected;
  state.paused=!!s.paused; state.speed=s.speed||1; state.year=s.year; state.month=s.month; state.tick=s.tick;
  state.log=s.log||[]; state.relations=s.relations||{}; state.congress=Object.assign({open:false,items:[],playerProposed:false},s.congress||{});
  state.peaceOffer=null; state.allyOffer=null; state.outcome=null;
  s.nations.forEach((sn,i)=>{Object.assign(nations[i],sn); nations[i].budget=sn.budget||{eco:40,mil:40,res:20}; if(!nations[i].ledger)nations[i].ledger={income:0,upkeep:0,recruit:0,war:0,net:0}; if(nations[i].warExh==null)nations[i].warExh=0; if(!nations[i].personality)assignPersonality(nations[i]); if(!nations[i].techs)nations[i].techs={}; if(nations[i].navy==null)nations[i].navy=0; if(nations[i].rp==null)nations[i].rp=0; if(nations[i].overlord==null)nations[i].overlord=-1; if(!nations[i].puppets)nations[i].puppets=[]; ensureEcon(nations[i]);});
  state.invasions=s.invasions||[]; state.history=s.history||[]; state.runAchs=s.runAchs||[];
  state.playerDeclaredWar=!!s.playerDeclaredWar; state.startPop=s.startPop||0; state.startArmy=s.startArmy||0; state.startGdp=s.startGdp||0;
  state.startYear=s.startYear||2026; state.diff=s.diff||"normal"; state.scenario=s.scenario||"modern";
  bumpMap();

  s.provinces.forEach((sp,i)=>{const p=provinces[i];p.owner=sp.owner;p.pop=sp.pop;p.dev=sp.dev;p.wealth=sp.wealth;p.capital=sp.capital;p.capture=sp.capture||{};p.nukeScar=sp.nukeScar||0;p.fort=sp.fort||0;p.forting=sp.forting||0;if(sp.terrain)p.terrain=sp.terrain;});
  initTerrain();
  state.units=s.units||[]; state.battles=s.battles||[]; state.autoFront=s.autoFront!==false; state.nextUnitId=s.nextUnitId||(state.units.reduce((m,u)=>Math.max(m,u.id||0),1)+1);
  state.bases=s.bases||[]; state.nextBaseId=s.nextBaseId||((state.bases.reduce((m,b)=>Math.max(m,b.id||0),0))+1);
  if(s.globeOn) toggleGlobe(true);
  state.selectedUnits=[]; state.unitDrag=null;
  if(s.buildings){state.buildings=s.buildings;state.nextBldId=s.nextBldId||1;}
  const ba=$("bAuto"); if(ba){ba.classList.toggle("on",state.autoFront); ba.textContent=state.autoFront?"Auto-front":"Manual";}
  $("title").style.display="none"; $("endo").style.display=state.phase==="end"?"flex":"none";
  refreshHUD(); renderPanel(); updateSpeed();
}
function autosave(){if(state.phase==="play"||state.phase==="end")try{localStorage.setItem(SAVEKEY,JSON.stringify(snapshot()));}catch(e){}}
function saveManual(){try{localStorage.setItem(SAVEKEY,JSON.stringify(snapshot()));feedback("Campaign saved.","good",false);SFX.click();}catch(e){feedback("Could not save.","war",true);}}
function hasSave(){try{return !!localStorage.getItem(SAVEKEY);}catch(e){return false;}}
function loadSave(){try{const s=JSON.parse(localStorage.getItem(SAVEKEY));applySnap(s);feedback("Campaign loaded.","good",false);SFX.click();return true;}catch(e){feedback("No valid save found.","war",true);return false;}}

/* ---------------- Render ---------------- */
/* ---------------- Polish: camera, map, FX, music, scenarios ---------------- */
function yearsElapsed(){
  const y0=state.startYear||2026;
  return (state.year-y0)+(state.month||0)/12;
}
function diffCfg(){
  const d=state.diff||"normal";
  if(d==="easy") return {aiRatio:1.28, aiDeclare:0.5, playerInc:1.12, playerAtk:1.14, name:"Easy"};
  if(d==="hard") return {aiRatio:0.9, aiDeclare:1.25, playerInc:0.95, playerAtk:0.96, name:"Hard"};
  return {aiRatio:1, aiDeclare:1, playerInc:1, playerAtk:1, name:"Normal"};
}
const SCENARIOS={
  modern:{id:"modern",name:"2026 Modern",year:2026,blurb:"The world as it stands. All 202 nations are at peace — for now."},
  ww1:{id:"ww1",name:"1914 Powder Keg",year:1914,blurb:"Modern borders, period blocs: Entente vs Central Powers. A spark could set the world on fire."},
  ww2:{id:"ww2",name:"1939 Storm",year:1939,blurb:"Modern borders, period blocs: Allies and Axis already choosing sides. Germany is restless."},
  chaos:{id:"chaos",name:"Random Chaos",year:2026,blurb:"Shuffled rivalries, odd friendships, and a few wars already underway."}
};
function byIso(iso){return nations.find(n=>n.iso===iso);}
function allyBloc(isos,silent){
  const ns=isos.map(byIso).filter(n=>n&&n.alive);
  for(let i=0;i<ns.length;i++) for(let j=i+1;j<ns.length;j++) formAlliance(ns[i].id,ns[j].id,true);
  for(const a of ns) for(const b of ns) if(a!==b) addRel(a.id,b.id,35);
}
function heatBloc(aIsos,bIsos){
  for(const ia of aIsos){const a=byIso(ia); if(!a)continue;
    for(const ib of bIsos){const b=byIso(ib); if(!b)continue; addRel(a.id,b.id,-40);}}
}
function applyScenario(id){
  const sc=SCENARIOS[id]||SCENARIOS.modern;
  state.scenario=sc.id; state.startYear=sc.year; state.year=sc.year; state.month=0;
  if(sc.id==="ww1"){
    const ent=["GBR","FRA","RUS","BEL","SRB","MNE"];
    const cen=["DEU","AUT","HUN","TUR","BGR"];
    allyBloc(ent,true); allyBloc(cen,true); heatBloc(ent,cen);
    const extras=[["GBR","JPN"],["GBR","PRT"],["FRA","SRB"]];
    for(const [a,b] of extras){const A=byIso(a),B=byIso(b); if(A&&B) formAlliance(A.id,B.id,true);}
    for(const iso of cen){const n=byIso(iso); if(n){n.personality="expansionist"; n.maxWars=2; n.budget={eco:28,mil:54,res:18};}}
    for(const iso of ["GBR","FRA","RUS"]){const n=byIso(iso); if(n){n.personality="opportunist"; n.budget={eco:34,mil:48,res:18};}}
    // A Balkan spark: Austria vs Serbia, if they can reach; otherwise just tension
    const aut=byIso("AUT"), srb=byIso("SRB");
    if(aut&&srb&&canDeclareWar(aut.id,srb.id)) declareWar(aut.id,srb.id,true);
    log("sys","Summer 1914. Two armed camps watch the Balkans.");
  } else if(sc.id==="ww2"){
    const allies=["GBR","FRA","POL","CAN","AUS","NZL","BEL","NLD","NOR"];
    const axis=["DEU","ITA","JPN","HUN","ROU","BGR"];
    allyBloc(allies,true); allyBloc(axis,true); heatBloc(allies,axis);
    const deu=byIso("DEU"), ita=byIso("ITA"), jpn=byIso("JPN"), usa=byIso("USA"), rus=byIso("RUS");
    if(deu){deu.personality="expansionist"; deu.maxWars=2; deu.budget={eco:26,mil:58,res:16};}
    if(ita){ita.personality="expansionist"; ita.budget={eco:30,mil:52,res:18};}
    if(jpn){jpn.personality="expansionist"; jpn.maxWars=2; jpn.budget={eco:30,mil:54,res:16};}
    if(usa){usa.personality="peaceful"; usa.budget={eco:50,mil:30,res:20};}
    if(rus){rus.personality="opportunist"; addRel(rus.id,deu?deu.id:0,-20);}
    log("sys","Autumn 1939. Treaties are signed. The storm has not yet broken over you.");
  } else if(sc.id==="chaos"){
    const alive=nations.filter(n=>n.alive);
    for(const n of alive) addRel(n.id, alive[Math.floor(Math.random()*alive.length)].id, (Math.random()*80-40)|0);
    // a handful of random alliances
    for(let i=0;i<14;i++){
      const a=alive[(Math.random()*alive.length)|0], b=alive[(Math.random()*alive.length)|0];
      if(a&&b&&a.id!==b.id) formAlliance(a.id,b.id,true);
    }
    let wars=0;
    for(let k=0;k<12 && wars<6;k++){
      const a=alive[(Math.random()*alive.length)|0], b=alive[(Math.random()*alive.length)|0];
      if(!a||!b||a.id===b.id||allied(a.id,b.id))continue;
      if(!canDeclareWar(a.id,b.id))continue;
      if(declareWar(a.id,b.id,true)) wars++;
    }
    log("sys","A disordered world. Old friendships are gone; some borders already burn.");
  } else {
    log("sys","A new century. Choose a nation to rule.");
  }
  const ba=$("bAuto"); if(ba){ba.classList.toggle("on",state.autoFront); ba.textContent=state.autoFront?"Auto-front":"Manual";}
}

/* Camera smoothing */
function syncCam(immediate){
  if(immediate){view.scale=view.ts; view.ox=view.tox; view.oy=view.toy;}
  applyTx();
}
function tickCam(dt){
  if(view.ts==null){view.ts=view.scale;view.tox=view.ox;view.toy=view.oy;}
  const k=1-Math.pow(0.0008, Math.max(8,dt)/180);
  const ds=view.ts-view.scale, dx=view.tox-view.ox, dy=view.toy-view.oy;
  if(Math.abs(ds)<1e-4 && Math.abs(dx)<0.15 && Math.abs(dy)<0.15){
    view.scale=view.ts; view.ox=view.tox; view.oy=view.toy;
  } else {
    view.scale+=ds*k; view.ox+=dx*k; view.oy+=dy*k;
  }
  applyTx();
}

/* Map cache + prettier land */
function rebuildNationPaths(){
  const m=new Map();
  for(const p of provinces){
    let path=m.get(p.owner);
    if(!path){path=new Path2D(); m.set(p.owner,path);}
    if(p.path) path.addPath(p.path);
  }
  state.nationPaths=m; state.mapDirty=false;
}
function terrainTint(p,r,g,b){
  const t=p.terrain;
  if(t==="forest"){r=r*0.9+18; g=g*0.92+28; b=b*0.88+8;}
  else if(t==="mountain"){r=r*0.9+22; g=g*0.9+16; b=b*0.88+12;}
  else if(t==="desert"){r=r*0.86+36; g=g*0.88+24; b=b*0.8+4;}
  else if(t==="urban"){r=r*0.94+6; g=g*0.94+6; b=b*0.96+8;}
  return [r,g,b];
}
function paintOcean(c,w,h){
  const g=c.createLinearGradient(0,0,0,h);
  g.addColorStop(0,"#1a4a68"); g.addColorStop(0.35,"#12374f"); g.addColorStop(0.7,"#0c283c"); g.addColorStop(1,"#081c2c");
  c.fillStyle=g; c.fillRect(0,0,w,h);
  const rg=c.createRadialGradient(w*0.5,h*0.42,h*0.1,w*0.5,h*0.5,h*0.85);
  rg.addColorStop(0,"rgba(70,150,180,0.07)"); rg.addColorStop(1,"rgba(0,0,0,0.22)");
  c.fillStyle=rg; c.fillRect(0,0,w,h);
}
function paintLand(c, scale, forCache){
  const hover=(!forCache && state.hover>=0)?provinces[state.hover]:null;
  if(state.mapDirty||!state.nationPaths) rebuildNationPaths();
  const zoomed=scale>=0.32;
  // fills
  if(!zoomed && state.nationPaths){
    for(const [oid,path] of state.nationPaths){
      const nat=nations[oid]; if(!nat||!nat.alive)continue;
      const col=hexRgb(displayColor(nat));
      let r=col.r*0.92,g=col.g*0.92,b=col.b*0.92;
      if(!forCache && state.selected>=0&&oid===state.selected){r=Math.min(255,r*1.08);g=Math.min(255,g*1.08);b=Math.min(255,b*1.08);}
      c.fillStyle=rgb(r,g,b);
      c.fill(path,"evenodd");
    }
  } else {
    for(const p of provinces){
      const nat=nations[p.owner]; if(!nat)continue;
      const col=hexRgb(displayColor(nat));
      const latK=0.84+0.18*(1-p.cy/WH);
      let r=col.r*latK, g=col.g*latK, b=col.b*latK;
      [r,g,b]=terrainTint(p,r,g,b);
      if(p.nukeScar){r=lerp(r,40,0.45);g=lerp(g,40,0.45);b=lerp(b,36,0.4);}
      if(!forCache && p.flash>0){r=lerp(r,255,p.flash*0.55);g=lerp(g,255,p.flash*0.55);b=lerp(b,210,p.flash*0.35);}
      if(!forCache && hover&&hover.id===p.id){r=Math.min(255,r*1.2);g=Math.min(255,g*1.2);b=Math.min(255,b*1.2);}
      if(!forCache && state.selected>=0&&p.owner===state.selected){r=Math.min(255,r*1.07);g=Math.min(255,g*1.07);b=Math.min(255,b*1.07);}
      c.fillStyle=rgb(r,g,b);
      c.fill(p.path,"evenodd");
    }
  }
  c.lineJoin="round";
  if(!zoomed && state.nationPaths){
    c.lineWidth=0.9/scale;
    for(const [oid,path] of state.nationPaths){
      const nat=nations[oid]; if(!nat||!nat.alive)continue;
      c.strokeStyle=shade(displayColor(nat),0.42);
      c.stroke(path);
    }
  } else {
    c.lineWidth=0.7/scale;
    for(const p of provinces){
      const nat=nations[p.owner]; if(!nat)continue;
      c.strokeStyle=shade(displayColor(nat),0.45);
      c.stroke(p.path);
    }
  }
}
function paintPlayerGlow(c,scale,tnow){
  if(state.player<0)return;
  const pulse=0.55+0.45*Math.sin((tnow||0)/320);
  if(state.nationPaths&&state.nationPaths.has(state.player)){
    const path=state.nationPaths.get(state.player);
    c.save();
    c.shadowColor=`rgba(236,201,112,${0.55+pulse*0.35})`;
    c.shadowBlur=Math.max(6,10*Math.sqrt(scale)* (c===ctx?view.dpr:1));
    c.lineWidth=3.2/scale;
    c.strokeStyle=`rgba(236,201,112,${0.8+pulse*0.2})`;
    c.stroke(path);
    c.restore();
    c.lineWidth=1.4/scale;
    c.strokeStyle=`rgba(255,236,170,${0.65})`;
    c.stroke(path);
  } else {
    c.lineWidth=2.6/scale; c.strokeStyle=`rgba(236,201,112,${0.9})`;
    for(const p of provinces)if(p.owner===state.player)c.stroke(p.path);
  }
}

const _landCache={cv:null,key:"",ok:false};
// v1.7.1 perf: the gold border glow uses a blur, which is slow to redraw every frame.
// Render it once per camera position into its own canvas and only fade it in and out.
const _glowCache={cv:null,key:""};
function paintPlayerGlowCached(c,scale,tnow,key,camStill){
  if(state.player<0) return;
  const {cssW:w,cssH:h,ox,oy,dpr}=view;
  if(!camStill || !state.nationPaths || !state.nationPaths.has(state.player)){
    // camera moving: cheap stroke without blur
    if(state.nationPaths&&state.nationPaths.has(state.player)){
      c.lineWidth=2.2/scale; c.strokeStyle="rgba(236,201,112,0.9)"; c.stroke(state.nationPaths.get(state.player));
    } else paintPlayerGlow(c,scale,tnow);
    return;
  }
  const gk=key+"|"+state.player+"|"+(state.mapVer||0);
  const W=Math.max(1,w*dpr|0), H=Math.max(1,h*dpr|0);
  if(!_glowCache.cv||_glowCache.cv.width!==W||_glowCache.cv.height!==H){ _glowCache.cv=document.createElement("canvas"); _glowCache.cv.width=W; _glowCache.cv.height=H; _glowCache.key=""; }
  if(_glowCache.key!==gk){
    const g=_glowCache.cv.getContext("2d");
    g.setTransform(1,0,0,1,0,0); g.clearRect(0,0,W,H);
    g.setTransform(dpr*scale,0,0,dpr*scale,dpr*ox,dpr*oy);
    const path=state.nationPaths.get(state.player);
    g.save(); g.shadowColor="rgba(236,201,112,0.9)"; g.shadowBlur=Math.max(6,10*Math.sqrt(scale)*dpr);
    g.lineWidth=3.2/scale; g.strokeStyle="rgba(236,201,112,1)"; g.stroke(path); g.restore();
    g.lineWidth=1.4/scale; g.strokeStyle="rgba(255,236,170,0.65)"; g.stroke(path);
    _glowCache.key=gk;
  }
  const pulse=0.55+0.45*Math.sin((tnow||0)/320);
  c.save(); c.setTransform(1,0,0,1,0,0); c.globalAlpha=0.8+0.2*pulse; c.drawImage(_glowCache.cv,0,0); c.restore();
}
function invalidateLand(){_landCache.ok=false; state.mapDirty=true;}
function drawMapBase(){
  const {cssW:w,cssH:h,scale,ox,oy,dpr}=view;
  if(!w || scale==null || ox==null || oy==null)return;
  ctx.setTransform(dpr,0,0,dpr,0,0);
  const flashing=false; // v1.7.1 perf: battle flashes are drawn on top of the cached map, so they no longer force a full repaint
  const key=[Number(scale).toFixed(3),Number(ox).toFixed(1),Number(oy).toFixed(1),state.mapVer||0,w|0,h|0].join("|");
  const camStill=Math.abs((view.ts||scale)-scale)<1e-3 && Math.abs((view.tox||ox)-ox)<0.2;
  if(_landCache.ok && _landCache.key===key && !flashing){
    ctx.drawImage(_landCache.cv,0,0,w,h);
  } else if(!camStill){
    paintOcean(ctx,w,h);
    ctx.setTransform(dpr*scale,0,0,dpr*scale,dpr*ox,dpr*oy);
    paintLand(ctx,scale,false);
  } else {
    {
      if(!_landCache.cv||_landCache.cv.width!==Math.max(1,w*dpr)||_landCache.cv.height!==Math.max(1,h*dpr)){
        _landCache.cv=document.createElement("canvas");
        _landCache.cv.width=Math.max(1,w*dpr); _landCache.cv.height=Math.max(1,h*dpr);
      }
      const c=_landCache.cv.getContext("2d");
      c.setTransform(1,0,0,1,0,0); c.clearRect(0,0,_landCache.cv.width,_landCache.cv.height);
      c.setTransform(dpr,0,0,dpr,0,0);
      paintOcean(c,w,h);
      c.setTransform(dpr*scale,0,0,dpr*scale,dpr*ox,dpr*oy);
      paintLand(c,scale,true);
      _landCache.key=key; _landCache.ok=true;
    }
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.drawImage(_landCache.cv,0,0,w,h);   // paint once into the cache, then copy it (was painted twice)
  }
  const tnow=performance.now();
  ctx.setTransform(dpr*scale,0,0,dpr*scale,dpr*ox,dpr*oy);
  // flashes / hover on top of cache
  if(_landCache.ok && _landCache.key===key){
    for(const p of provinces){
      if(p.flash>0){
        const col=hexRgb(displayColor(nations[p.owner]||{color:"#888"}));
        let r=lerp(col.r,255,p.flash*0.55), g=lerp(col.g,255,p.flash*0.55), b=lerp(col.b,210,p.flash*0.35);
        ctx.fillStyle=rgb(r,g,b); ctx.fill(p.path,"evenodd");
      }
    }
    if(state.hover>=0&&provinces[state.hover]){
      const p=provinces[state.hover];
      ctx.fillStyle="rgba(255,255,255,0.08)"; ctx.fill(p.path,"evenodd");
    }
  }
  paintPlayerGlowCached(ctx,scale,tnow,key,camStill);
  if(state.hover>=0&&provinces[state.hover]){ctx.lineWidth=2/scale;ctx.strokeStyle="rgba(255,255,255,0.9)";ctx.stroke(provinces[state.hover].path);}
  if(state.attackTarget>=0){const tp=provinces[state.attackTarget];if(tp){ctx.lineWidth=3/scale;ctx.strokeStyle="rgba(255,80,60,0.95)";ctx.stroke(tp.path);}}
  for(const p of provinces){if(p.flash>0)p.flash=Math.max(0,p.flash-0.03);}
}

/* Particles */
function spawnBurst(x,y,n,col,spread){
  if(!state.particles)state.particles=[];
  for(let i=0;i<n;i++){
    const a=Math.random()*Math.PI*2, v=(spread||1.2)*(0.4+Math.random());
    state.particles.push({x,y,vx:Math.cos(a)*v*14,vy:Math.sin(a)*v*14,life:1,col:col||"#f6e3b0",r:1.2+Math.random()*2.5,g:0.6+Math.random()*0.4});
  }
}
function spawnCaptureFX(p){
  if(!p)return;
  spawnBurst(p.cx,p.cy,18,"#f3d27a",1.6);
  spawnBurst(p.cx,p.cy,10,"#fff6d0",0.8);
  if(typeof SFX!=="undefined"&&SFX.cap)SFX.cap();
  invalidateLand(); state.mapVer=(state.mapVer||0)+1;
}
function spawnBattleFX(p,heavy){
  if(!p)return;
  spawnBurst(p.cx,p.cy,heavy?14:7,"#e25a4a",heavy?1.4:0.8);
  if(typeof SFX!=="undefined"&&SFX.battle)SFX.battle();
}
function tickParticles(dt){
  const list=state.particles; if(!list||!list.length)return;
  const k=dt/16;
  for(const p of list){p.x+=p.vx*k; p.y+=p.vy*k; p.vx*=0.96; p.vy*=0.96; p.life-=0.025*k;}
  state.particles=list.filter(p=>p.life>0);
}
function drawParticles(){
  const list=state.particles; if(!list||!list.length)return;
  const {scale,ox,oy,dpr}=view;
  ctx.setTransform(dpr,0,0,dpr,0,0);
  for(const p of list){
    const sx=p.x*scale+ox, sy=p.y*scale+oy;
    ctx.globalAlpha=Math.max(0,p.life)*p.g;
    ctx.fillStyle=p.col;
    ctx.beginPath(); ctx.arc(sx,sy,p.r+(1-p.life)*2,0,Math.PI*2); ctx.fill();
  }
  ctx.globalAlpha=1;
}

/* Minimap */
function drawMinimap(){
  const cv=$("mini"); if(!cv)return;
  if(state.phase==="title"){cv.style.display="none";return;}
  cv.style.display="block";
  const c=cv.getContext("2d"), W=cv.width, H=cv.height;
  c.setTransform(1,0,0,1,0,0); c.clearRect(0,0,W,H);
  paintOcean(c,W/ (cv.clientWidth? (W/cv.clientWidth):2), H); // will redo simply
  c.fillStyle="#0a1c2b"; c.fillRect(0,0,W,H);
  const s=Math.min(W/WW,H/WH), ox=(W-WW*s)/2, oy=(H-WH*s)/2;
  c.setTransform(s,0,0,s,ox,oy);
  if(state.mapDirty||!state.nationPaths) rebuildNationPaths();
  if(state.nationPaths){
    for(const [oid,path] of state.nationPaths){
      const nat=nations[oid]; if(!nat||!nat.alive)continue;
      c.fillStyle=displayColor(nat);
      c.fill(path,"evenodd");
    }
  }
  if(state.player>=0 && state.nationPaths && state.nationPaths.has(state.player)){
    c.strokeStyle="#f3d27a"; c.lineWidth=2/s; c.stroke(state.nationPaths.get(state.player));
  }
  // viewport
  const {cssW:w,cssH:h,scale,ox:vx,oy:vy}=view;
  const x0=-vx/scale, y0=-vy/scale, x1=(w-vx)/scale, y1=(h-vy)/scale;
  c.strokeStyle="rgba(255,255,255,0.85)"; c.lineWidth=1.5/s;
  c.strokeRect(x0,y0,x1-x0,y1-y0);
  c.setTransform(1,0,0,1,0,0);
}
function bindMinimap(){
  const cv=$("mini"); if(!cv||cv._bound)return;
  cv._bound=true;
  const jump=e=>{
    const r=cv.getBoundingClientRect();
    const s=Math.min(cv.width/WW,cv.height/WH)/ (cv.width/r.width);
    // use css pixels
    const sx=e.clientX-r.left, sy=e.clientY-r.top;
    const sc=Math.min(r.width/WW,r.height/WH);
    const ox=(r.width-WW*sc)/2, oy=(r.height-WH*sc)/2;
    const wx=(sx-ox)/sc, wy=(sy-oy)/sc;
    if(state.globeOn){ globeLookAt(wx,wy,true); }
    else { view.tox=view.cssW/2-wx*view.ts; view.toy=view.cssH/2-wy*view.ts; }
  };
  cv.addEventListener("mousedown",e=>{e.preventDefault();e.stopPropagation(); jump(e); cv._drag=true;});
  window.addEventListener("mousemove",e=>{if(cv._drag) jump(e);});
  window.addEventListener("mouseup",()=>{cv._drag=false;});
}

/* Music */
let _musOn=false, _musNodes=null, _musTimer=null;
function musicPlaying(){return _musOn;}
function stopMusic(){
  _musOn=false;
  if(_musTimer){clearInterval(_musTimer);_musTimer=null;}
  if(_musNodes){try{_musNodes.forEach(n=>{try{n.stop?n.stop():n.disconnect();}catch(e){}});}catch(e){}_musNodes=null;}
  const b=$("bMusic"); if(b)b.classList.remove("on");
}
function startMusic(){
  ensureAudio(); if(!actx)return;
  stopMusic();
  _musOn=true;
  const b=$("bMusic"); if(b)b.classList.add("on");
  const master=actx.createGain(); master.gain.value=0.045; master.connect(actx.destination);
  const pad=actx.createOscillator(); pad.type="sine"; pad.frequency.value=110;
  const pad2=actx.createOscillator(); pad2.type="triangle"; pad2.frequency.value=164.8;
  const pg=actx.createGain(); pg.gain.value=0.35;
  pad.connect(pg); pad2.connect(pg); pg.connect(master);
  pad.start(); pad2.start();
  _musNodes=[pad,pad2,pg,master];
  const scale=[196,220,261.63,293.66,329.63,392];
  let i=0;
  _musTimer=setInterval(()=>{
    if(!_musOn||muted||!actx)return;
    const t=actx.currentTime;
    const o=actx.createOscillator(); o.type="sine";
    o.frequency.value=scale[i%scale.length]*(i%5===0?0.5:1);
    const g=actx.createGain(); g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(0.08,t+0.04); g.gain.exponentialRampToValueAtTime(0.0001,t+0.9);
    o.connect(g); g.connect(master); o.start(t); o.stop(t+1);
    i++;
  },1400);
}
function toggleMusic(){ if(_musOn) stopMusic(); else {ensureAudio(); startMusic();} try{localStorage.setItem("crownfall-music",_musOn?"1":"0");}catch(e){} }

/* SFX extras */
if(typeof SFX!=="undefined"){
  SFX.battle=function(){ if(muted||!actx)return; tone(90+Math.random()*40,.12,"sawtooth",.04,60); noise(.12,.05,500+Math.random()*400); };
  SFX.move=function(){ tone(340+Math.random()*80,.07,"triangle",.03); };
  SFX.fort=function(){ tone(240,.1,"square",.03,180); };
  const _click=SFX.click;
  SFX.click=function(){ tone(500+Math.random()*40,.05,"triangle",.035); };
}

/* Tutorial */
const TUT_STEPS=[
  {t:"Take the throne", d:"Click a country on the map, then click it again (or press Play as) to govern it."},
  {t:"Your ledgers", d:"Economy / Manpower / Research split each month's income. Units, ships, bases, forts and missiles are bought with treasury money in the Shop. The Manpower slider only refills recruitment manpower — it does not raise a free army."},
  {t:"Look around", d:"Scroll to zoom, drag to pan. The minimap in the corner jumps the camera. Your realm glows gold."},
  {t:"Armies", d:"Divisions are the counters on the map. Auto-front (top right, or O) marches them for you. Or drag a counter to a neighboring province."},
  {t:"War & peace", d:"Select a neighbor and Declare War, or right-click them. Island nations need a fleet and a naval invasion. Demand Vassalage in a winning peace."},
  {t:"Hotkeys", d:"Press H anytime for the full keyboard list. Tech, Congress, and Stats live in the right-hand tabs. Good luck."}
];
function renderTutorial(){
  const box=$("tutor"); if(!box)return;
  if(tutorialSeen()||!state.tipsOn||state.tutStep==null||state.tutStep>=TUT_STEPS.length){box.style.display="none";return;}
  const s=TUT_STEPS[state.tutStep];
  box.style.display="block";
  box.innerHTML=`<b>${s.t} · ${state.tutStep+1}/${TUT_STEPS.length}</b><div style="margin-top:6px">${s.d}</div><div class="row"><button class="btn gold" id="tipN">${state.tutStep===TUT_STEPS.length-1?"Done":"Next"}</button><button class="btn" id="tipX">Skip</button></div><button class="btn" id="tipNever" style="width:100%;margin-top:4px">Don't show again</button>`;
  $("tipN").onclick=()=>advanceTutorial();
  $("tipX").onclick=()=>endTutorial(false);
  $("tipNever").onclick=()=>endTutorial(true);
}
function advanceTutorial(){
  state.tutStep=(state.tutStep||0)+1;
  if(state.tutStep>=TUT_STEPS.length) endTutorial(); else renderTutorial();
}
function endTutorial(permanent){
  state.tipsOn=false; state.tutStep=99;
  const box=$("tutor"); if(box)box.style.display="none";
  if(permanent!==false){
    try{localStorage.setItem(TIPKEY,"done");}catch(e){}
    const cb=$("tTut"); if(cb)cb.checked=false;
  }
}
function startTutorial(from){
  if(tutorialSeen()||!state.tipsOn){
    state.tipsOn=false;
    $("tutor")&&($("tutor").style.display="none");
    return;
  }
  state.tutStep=from||0; renderTutorial();
}

/* Help overlay */
const HELP_KEYS=[
  ["Space","Pause / resume"],["1 / 2 / 4","Game speed"],["Scroll or + / −","Zoom"],["R","Fit the world"],
  ["S","Save"],["M","Mute sound"],["♫ or N","Music on/off"],["V","Globe / flat map"],["H or ?","This help"],
  ["C","World Congress"],["O","Toggle Auto-front"],["X","Split selected unit"],["G","Merge selected units"],
  ["F","Fortify selected province"],["Right-click","Move selected units (they walk there)"],["Drag a box","Select troops"],["Move button","Then click the destination"],["Drag a base card","Found a base"],["Middle-drag, WASD, arrows","Pan the map"],["Edge of the screen","Scroll the map"],["Shift-click","Add unit to selection"],["F3","3D / army debug"],["Ctrl+S","Save"]
];
function toggleHelp(force){
  const el=$("help"); if(!el)return;
  const on=force==null? el.style.display==="none":!!force;
  el.style.display=on?"flex":"none";
  const grid=$("helpGrid");
  if(on&&grid&&!grid.childElementCount){
    grid.innerHTML=HELP_KEYS.map(([k,v])=>`<div><b>${k}</b><span>${v}</span></div>`).join("");
  }
  if(on){
    fillNotifyButtons($("helpNotify"));
    if(typeof fillUnitStyleButtons==="function") fillUnitStyleButtons($("helpUnits"));
    const ha=$("helpAbstain");
    if(ha){ ha.checked=!!state.autoAbstain; ha.onchange=()=>{state.autoAbstain=!!ha.checked; saveNotifyPrefs();}; }
  }
  const b=$("bHelp"); if(b)b.classList.toggle("on",on);
}
function bindHelp(){
  const x=$("helpX"), el=$("help");
  if(x)x.onclick=()=>toggleHelp(false);
  if(el)el.addEventListener("click",e=>{if(e.target===el)toggleHelp(false);});
}

function bindTitleOptions(){
  const diff=$("tDiff"), scen=$("tScen"), blurb=$("scBlurb");
  if(diff) diff.querySelectorAll("button").forEach(b=>b.onclick=()=>{
    state.diff=b.dataset.d||"normal";
    diff.querySelectorAll("button").forEach(x=>x.classList.toggle("on",x===b));
  });
  if(scen) scen.querySelectorAll("button").forEach(b=>b.onclick=()=>{
    state.scenario=b.dataset.sc||"modern";
    scen.querySelectorAll("button").forEach(x=>x.classList.toggle("on",x===b));
    if(blurb&&SCENARIOS[state.scenario]) blurb.textContent=SCENARIOS[state.scenario].blurb;
  });
  const tn=$("tNotify");
  if(tn) tn.querySelectorAll("button").forEach(b=>b.onclick=()=>setNotify(b.dataset.n));
  if(typeof fillUnitStyleButtons==="function") fillUnitStyleButtons($("tUnits"));
  const ta=$("tAbstain");
  if(ta) ta.onchange=()=>{state.autoAbstain=!!ta.checked; saveNotifyPrefs();};
  const tut=$("tTut");
  if(tut){ tut.checked=!!state.tipsOn && !tutorialSeen(); }
}

function bumpMap(){state.mapVer=(state.mapVer||0)+1; invalidateLand();}

function hitProv(sx,sy){
  const w=toWorld(sx,sy);
  ctx.setTransform(1,0,0,1,0,0);
  let found=-1, bestA=1e99;
  for(const p of provinces){
    if(w.x<p.bb.x0-10||w.x>p.bb.x1+10||w.y<p.bb.y0-10||w.y>p.bb.y1+10)continue;
    if(ctx.isPointInPath(p.path,w.x,w.y,"evenodd")){
      const a=(p.bb.x1-p.bb.x0)*(p.bb.y1-p.bb.y0);
      if(a<bestA){bestA=a;found=p.id;}
    }
  }
  return found;
}
function draw(){
  const {cssW:w,cssH:h,scale,ox,oy,dpr}=view;
  if(!w)return;
  drawMapBase();
  const hover=state.hover>=0?provinces[state.hover]:null;
  const tnow=performance.now();
  ctx.setTransform(dpr*scale,0,0,dpr*scale,dpr*ox,dpr*oy);
  if(state.selectedProv>=0&&state.selectedProv!==state.attackTarget){const sp=provinces[state.selectedProv];if(sp&&sp.owner!==state.player){ctx.lineWidth=2.2/scale;ctx.strokeStyle="rgba(255,210,120,0.9)";ctx.stroke(sp.path);}}

  // ports (visible when zoomed in)
  if(scale>=0.22){
    for(const p of provinces){
      if(!p.coastal)continue;
      const s=Math.max(2.2,3.4/scale);
      ctx.fillStyle="rgba(90,200,220,0.85)";
      ctx.strokeStyle="rgba(10,30,40,0.7)";
      ctx.lineWidth=0.8/scale;
      ctx.beginPath(); ctx.arc(p.cx, p.cy+Math.max(4,6/scale), s, 0, Math.PI*2); ctx.fill(); ctx.stroke();
    }
  }
  // active naval invasions
  if(state.invasions){
    for(const inv of state.invasions){
      const p=provinces[inv.pid], att=nations[inv.att];
      if(!p||!att)continue;
      ctx.lineWidth=2.8/scale;
      ctx.strokeStyle="rgba(80,200,255,0.9)";
      ctx.setLineDash([6/scale,5/scale]);
      ctx.stroke(p.path);
      ctx.setLineDash([]);
      const bw=Math.max(12,20/scale), bh=Math.max(2.5,4/scale);
      ctx.fillStyle="rgba(0,0,0,0.55)"; ctx.fillRect(p.cx-bw/2,p.cy-14/scale,bw,bh);
      ctx.fillStyle="#5ec8e8";
      ctx.fillRect(p.cx-bw/2,p.cy-14/scale,bw*clamp((inv.progress||0)/100,0,1),bh);
    }
  }

  // war fronts + arrows
  const pulse=0.5+0.5*Math.sin(tnow/280);
  ctx.lineCap="round";
  for(const p of provinces){
    for(const j of p.neighbors){
      if(j<=p.id)continue;
      const q=provinces[j];
      if(q.owner===p.owner)continue;
      const war=atWar(p.owner,q.owner);
      if(!war)continue;
      // contested band is drawn in the combat layer; keep a push arrow
      // arrow mid
      const mx=(p.cx+q.cx)/2,my=(p.cy+q.cy)/2;
      const ang=Math.atan2(q.cy-p.cy,q.cx-p.cx);
      const dir = (p.capture[String(q.owner)]||0)>(q.capture[String(p.owner)]||0)?ang:ang+Math.PI;
      const wob=Math.sin(tnow/200+p.id)*3;
      const len=11+wob;
      ctx.fillStyle=`rgba(255,200,160,${0.65+pulse*0.3})`;
      ctx.beginPath();
      ctx.moveTo(mx+Math.cos(dir)*len, my+Math.sin(dir)*len);
      ctx.lineTo(mx+Math.cos(dir+2.5)*len*0.55, my+Math.sin(dir+2.5)*len*0.55);
      ctx.lineTo(mx+Math.cos(dir-2.5)*len*0.55, my+Math.sin(dir-2.5)*len*0.55);
      ctx.closePath(); ctx.fill();
    }
  }
  // capture bars
  const minLabel=28/scale;
  for(const p of provinces){
    let max=0,who=null;
    for(const k of Object.keys(p.capture))if(p.capture[k]>max){max=p.capture[k];who=+k;}
    if(max>4&&who!=null){
      const bw=Math.max(10,18/scale), bh=Math.max(2,3.5/scale);
      ctx.fillStyle="rgba(0,0,0,0.55)"; ctx.fillRect(p.cx-bw/2,p.cy+8/scale,bw,bh);
      ctx.fillStyle=nations[who]?nations[who].color:"#fff";
      ctx.fillRect(p.cx-bw/2,p.cy+8/scale,bw*clamp(max/100,0,1),bh);
    }
  }
  // capitals (readable once you zoom in; they crowd a world view)
  if(scale>=0.28) for(const p of provinces){
    if(!p.capital)continue;
    const nat=nations[p.owner]; if(!nat||!nat.alive)continue;
    const s=Math.max(3.5,5.5/scale);
    ctx.fillStyle="#f6e3b0"; ctx.strokeStyle="rgba(20,16,8,.85)"; ctx.lineWidth=1/scale;
    ctx.beginPath(); ctx.moveTo(p.cx,p.cy-s*1.25); ctx.lineTo(p.cx+s,p.cy); ctx.lineTo(p.cx,p.cy+s*1.25); ctx.lineTo(p.cx-s,p.cy); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  // labels
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.textAlign="center"; ctx.textBaseline="middle";
  // group by nation — anchor on the capital / core, ignore far-flung overseas and antimeridian-splitting bboxes
  function landBox(p){
    let bw=p.bb.x1-p.bb.x0, bh=p.bb.y1-p.bb.y0;
    if(bw>WW*0.4) bw=Math.min(140, Math.max(40,bh*1.4));
    return Math.max(20,bw*bh);
  }
  const groups=new Map();
  for(const p of provinces){
    if(!groups.has(p.owner))groups.set(p.owner,{pts:[],name:nations[p.owner]&&nations[p.owner].name,alive:nations[p.owner]&&nations[p.owner].alive,army:nations[p.owner]&&nations[p.owner].army,id:p.owner});
    groups.get(p.owner).pts.push(p);
  }
  state._natLabelRects=[];
  for(const g2 of groups.values()){
    if(!g2.alive||!g2.pts.length)continue;
    const core=g2.pts.find(p=>p.capital)||g2.pts.slice().sort((a,b)=>landBox(b)-landBox(a))[0];
    let xs=0,ys=0,mass=0,screenA=0;
    for(const p of g2.pts){
      let dx=Math.abs(p.cx-core.cx); if(dx>WW/2) dx=WW-dx;
      const dy=Math.abs(p.cy-core.cy);
      if(dx*dx+dy*dy>900*900) continue;
      const a=landBox(p);
      xs+=p.cx*a; ys+=p.cy*a; mass+=a;
      const bw=(p.bb.x1-p.bb.x0)>WW*0.4?Math.min(140,Math.max(40,(p.bb.y1-p.bb.y0)*1.4)):(p.bb.x1-p.bb.x0);
      screenA+=bw*scale*(p.bb.y1-p.bb.y0)*scale;
    }
    if(!mass)continue;
    let sx=xs/mass*scale+ox, sy=ys/mass*scale+oy;
    if(sx<-80||sy<-40||sx>w+80||sy>h+40)continue;
    const area=screenA;
    if(area<900 && scale<0.25)continue;
    const fs=clamp(Math.sqrt(area)/18, 8, 18);
    if(fs<9 && area<1600)continue;
    ctx.font=`700 ${fs}px Georgia,serif`;
    const tw=ctx.measureText(g2.name).width;
    sx=clamp(sx, tw/2+8, w-tw/2-8);
    sy=clamp(sy, fs+4, h-fs-6);
    ctx.fillStyle="rgba(8,12,20,0.42)";
    const pw=tw+10, ph=fs+4;
    ctx.fillRect(sx-pw/2,sy-ph/2-8,pw,ph);
    state._natLabelRects.push({x:sx-pw/2,y:sy-ph/2-8,w:pw,h:ph});
    ctx.lineWidth=3; ctx.strokeStyle="rgba(8,12,20,0.55)"; ctx.strokeText(g2.name,sx,sy-8);
    ctx.fillStyle="rgba(255,255,255,0.96)";
    ctx.fillText(g2.name,sx,sy-8);
    if(fs>=11){
      ctx.font=`600 ${Math.max(9,fs*0.7)}px "Segoe UI",sans-serif`;
      ctx.fillStyle="rgba(246,227,176,0.92)";
      ctx.fillText(fmt(g2.army),sx,sy+fs*0.55-6);
    }
  }
  // province labels when zoomed in
  if(scale>0.55){
    ctx.font=`600 ${clamp(10*scale,9,13)}px "Segoe UI",sans-serif`;
    for(const p of provinces){
      const sw=(p.bb.x1-p.bb.x0)*scale, sh=(p.bb.y1-p.bb.y0)*scale;
      if(sw<50||sh<30)continue;
      if(p.name=== (nations[p.owner]&&nations[p.owner].name))continue;
      const sx=p.cx*scale+ox, sy=p.cy*scale+oy;
      ctx.fillStyle="rgba(255,255,255,0.8)";
      ctx.fillText(p.name,sx,sy+10);
    }
  }
  drawUnitsAndBattles();
  drawParticles();
  drawMinimap();
}

function showTooltip(sx,sy,pid){
  if(pid<0){tipEl.style.display="none";return;}
  const p=provinces[pid], n=nations[p.owner];
  let cap=""; let max=0,who=null;
  for(const k of Object.keys(p.capture))if(p.capture[k]>max){max=p.capture[k];who=+k;}
  if(max>1&&who!=null)cap=`<div class="r"><span>Siege</span><span>${Math.floor(max)}% ${nations[who].name}</span></div>`;
  const mods=[];
  if(n.sanction)mods.push("sanctioned"); if(n.trade)mods.push("trade pact"); if(n.boom)mods.push("boom"); if(n.revolt)mods.push("unrest"); if(n.nukeArmed)mods.push("nuclear");
  if(isPuppet(n)&&nations[n.overlord])mods.push("puppet of "+nations[n.overlord].name);
  const inv=(state.invasions||[]).find(i=>i.pid===p.id);
  if(inv)cap+=`<div class="r"><span>Invasion</span><span>${Math.floor(inv.progress)}% ${nations[inv.att]?nations[inv.att].name:""}</span></div>`;
  const bat=(state.battles||[]).find(b=>b.pid===p.id);
  if(bat)cap+=`<div class="r"><span>Battle</span><span>${fmt(bat.aStr)} vs ${fmt(bat.dStr)} · ${Math.floor(bat.progress)}%</span></div>`;
  const here=(state.units||[]).filter(u=>u.pid===p.id);
  if(here.length) cap+=`<div class="r"><span>Units</span><span>${here.length} (${fmt(here.reduce((s,u)=>s+u.str,0))})</span></div>`;
  tipEl.innerHTML=`<b>${p.name}${p.capital?" ★":""}${p.coastal?" ⚓":""}</b><div style="color:${displayColor(n)};margin:2px 0 4px">${n.name}${n.id===state.player?" (you)":""}</div>
    <div class="r"><span>Population</span><span>${fmt(p.pop)}</span></div>
    <div class="r"><span>Development</span><span>${p.dev.toFixed(2)}</span></div>
    ${p.terrain?`<div class="r"><span>Terrain</span><span>${p.terrain}${p.fort?` · fort ${p.fort}`:""}${p.forting?" · building":""}</span></div>`:""}
    ${p.coastal?'<div class="r"><span>Port</span><span>coastal</span></div>':""}
    ${state.player>=0&&p.owner===state.player&&isEncircled(p.id,p.owner)?'<div class="r"><span>Supply</span><span>cut off</span></div>':""}
    ${(n.navy&&(n.id===state.player||state.player>=0))?'<div class="r"><span>Fleet</span><span>'+fmt(n.navy||0)+'</span></div>':""}
    ${mods.length?`<div class="r"><span>Status</span><span>${mods.join(", ")}</span></div>`:""}${cap}`;
  tipEl.style.display="block";
  const tw=tipEl.offsetWidth, th=tipEl.offsetHeight;
  const pad=8, wrW=view.cssW||0, wrH=view.cssH||0;
  let x=sx+16,y=sy+16;
  if(x+tw>wrW-pad)x=sx-tw-12;
  if(y+th>wrH-pad)y=sy-th-12;
  if(x<pad)x=pad; if(y<pad)y=pad;
  if(x+tw>wrW-pad)x=Math.max(pad, wrW-tw-pad);
  if(y+th>wrH-pad)y=Math.max(pad, wrH-th-pad);
  tipEl.style.left=x+"px"; tipEl.style.top=y+"px";
}

/* ---------------- UI ---------------- */
function refreshHUD(){
  $("date").textContent=`${MONTHS[state.month].slice(0,3)} ${state.year}`;
  const p=nations[state.player];
  const el=$("treasury"), tip=$("econTip");
  if(el){
    if(!p){el.textContent="Treasury: —"; el.classList.remove("warn"); if(tip)tip.innerHTML="";}
    else{
      const L=p.ledger||{income:0,upkeep:0,recruit:0,war:0,net:0};
      const money=Number.isFinite(p.money)?p.money:0;
      el.textContent=`Treasury: ${fmt(money)} cr`;
      const falling=L.net<0 || money<0;
      el.classList.toggle("warn", falling);
      if(tip){
        const row=(lab,val,cls)=>`<div class="r ${cls||""}"><span>${lab}</span><span>${val}</span></div>`;
        let note="Hover anytime to see this ledger. Income is split by your Economy / Manpower / Research sliders. Manpower only refills the pool you spend in the Shop — nothing is raised for free.";
        if(money<0) note="Treasury is in deficit. Army upkeep is cutting into reserves — raise Economy or end a war.";
        else if(L.net<0) note="Expenses exceed income this month. Your treasury is shrinking.";
        else if(!p.wars.length) note="At peace with default sliders, the treasury should grow each month.";
        else note="War adds extra costs on top of army upkeep, but a single campaign should stay sustainable.";
        tip.innerHTML=`<div class="hd">Monthly ledger</div>
          ${row("Income", fmtDelta(L.income), "pos")}
          ${row("Army upkeep", fmtDelta(-L.upkeep), L.upkeep?"neg":"")}
          ${L.navy?row("Fleet", fmtDelta(-L.navy), "neg"):""}
          ${L.tribute?row("Tribute", fmtDelta(-L.tribute), "neg"):""}
          ${row("Recruitment", fmtDelta(-L.recruit), L.recruit?"neg":"")}
          ${row("War costs", fmtDelta(-L.war), L.war?"neg":"")}
          ${L.interest?row("Interest", fmtDelta(-L.interest), "neg"):""}
          ${L.tariff?row("Tariffs / trade", fmtDelta(L.tariff), L.tariff>=0?"pos":"neg"):""}
          <div class="r tot ${L.net>=0?"pos":"neg"}"><span>Net</span><span>${fmtDelta(L.net)} cr</span></div>
          <div class="note">${note}</div>`;
      }
      if(falling && state.tick>2){
        if(p._econWarn==null || state.tick-p._econWarn>=18){
          notify(money<0?"Treasury is in deficit — upkeep exceeds income.":"Treasury is shrinking. Hover the chip for a breakdown.","war","info");
          p._econWarn=state.tick;
        }
      }
    }
  }
  $("tCont").disabled=!hasSave();
  if(typeof renderActionBar==="function") renderActionBar();
}
function updateSpeed(){
  $("bPause").classList.toggle("on",state.paused); $("bPause").textContent=state.paused?"Paused":"Pause";
  $("b1").classList.toggle("on",state.speed===1&&!state.paused);
  $("b2").classList.toggle("on",state.speed===2&&!state.paused);
  $("b4").classList.toggle("on",state.speed===4&&!state.paused);
}
function setSpeed(s){state.speed=s;if(state.phase==="play")state.paused=false;updateSpeed();}

function renderPanel(force){
  if((state.sliding||isBudgetEditing())&&state.tab==="nation"){updateNationLive();return;}
  if(!force && state.tab==="nation" && $("seco") && $("natStats")){
    const pid=state.player>=0?state.player:-1;
    if(pid>=0 && +$("natStats").dataset.nid===pid){ updateNationLive(); return; }
  }
  const box=$("pbody");
  if(state.tab==="log"){box.innerHTML=state.log.slice(0,50).map(e=>`<div class="log ${e.kind}"><span class="t">${e.t}</span>${e.text}</div>`).join("")||`<div class="empty">No events yet.</div>`;return;}
  if(state.tab==="un"){renderCongress(box);return;}
  if(state.tab==="tech"){renderTech(box);return;}
  if(state.tab==="stats"){renderStats(box);return;}
  const focus=state.selected>=0?state.selected:state.player;
  let n=nations[focus];
  if(state.tab==="diplo"){renderDiplo(box,n);return;}
  // Nation tab always shows your country during play so attacks/clicks
  // don't replace the budget sliders with a foreign dossier.
  const nationN=(state.phase==="play"||state.phase==="end")&&state.player>=0?nations[state.player]:n;
  // nation tab
  if(!nationN){box.innerHTML=`<div class="empty">Click a country on the map.</div>`;return;}
  n=nationN;
  const ps=nProvs(n.id), isP=n.id===state.player;
  let html=`<div class="head"><div class="flag" style="background:${n.color}"></div><div><h2>${n.name}</h2><div class="sub">${state.phase==="pick"?`Press Play as ${n.name} when you're ready`:(isP?"Your realm":(n.alive?"Foreign power":"Collapsed"))}</div></div></div>`;
  if(!n.ledger||((n.ledger.income||0)===0&&state.tick===0)) previewLedger(n);
  const L=n.ledger||{income:0,upkeep:0,recruit:0,war:0,net:0};
  const money=Number.isFinite(n.money)?n.money:0;
  const gdp=Number.isFinite(n.gdp)?n.gdp:0;
  const army=Number.isFinite(n.army)?n.army:0;
  const pop=Number.isFinite(n.pop)?n.pop:0;
  const tech=Number.isFinite(n.tech)?n.tech:1;
  html+=`<div class="stats" id="natStats" data-nid="${n.id}">${[
    ["Treasury","stTreasury",fmt(money)+" cr"],["GDP","stGdp",fmt(gdp)],["Forces","stArmy",fmt(army)],["Population","stPop",fmt(pop)],
    ["Technology","stTech",tech.toFixed(2)+(n.nukeArmed?" ☢":"")],["Provinces","stProvs",String(ps.length)],
    ["Fleet","stFleet",fmt(n.navy||0)],["Research","stRp",fmt(n.rp||0)+" RP"]
  ].map(([k,id,v])=>`<div class="stat${k==="Treasury"&&(L.net<0||money<0)?" warn":""}" id="box${id}"><div class="k">${k}</div><div class="v" id="${id}">${v}</div></div>`).join("")}</div>`;
  if(isP&&state.phase!=="pick"){
    html+=`<div class="small" id="natLedger" style="margin:2px 0 8px"></div>`;
  }
  const tags=[];
  if(n.sanction)tags.push("Sanctioned "+n.sanction+" mo"); if(n.trade)tags.push("Trade pact"); if(n.boom)tags.push("Boom"); if(n.revolt)tags.push("Unrest"); if(n.condemned)tags.push("Condemned"); if(n.expelled)tags.push("Suspended"); if(n.nukeArmed)tags.push("Nuclear ("+n.nukes+")");
  if(tags.length)html+=`<div class="small" style="margin:6px 0">${tags.join(" · ")}</div>`;
  if(state.phase==="pick")html+=`<div class="row"><button class="btn gold" id="rRule">Play as ${n.name}</button></div>`;
  if(state.phase!=="pick"&&isP){
    html+=`<div class="st">Budget</div><div class="small" style="margin-bottom:6px">Economy and Research take a share of income. The Manpower slider sets how quickly your manpower pool (the cap on paid recruitment) refills — it does not raise free troops. Buy units, ships, bases, forts, and missiles from the treasury.</div>`;
    for(const [id,lab] of [["eco","Economy"],["mil","Manpower"],["res","Research"]]){
      html+=`<div class="sl"><label>${lab}<span id="v${id}">${Math.round(n.budget[id])}%</span></label><input type="range" id="s${id}" min="0" max="100" value="${Math.round(n.budget[id])}"></div>`;
    }
    if(n.nukeArmed){
      html+=`<div class="st">Nuclear Arsenal</div><div class="small">Warheads: ${n.nukes} ${n.nukeCD?("· cooldown "+n.nukeCD+" mo"):""}. Select an enemy province, then strike.</div>`;
    }
    html+=renderNationExtras(n);
    html+=`<div class="st">Fleet</div><div class="small" id="natFleet">Ships: ${fmt(n.navy||0)} · ports ${portCount(n)} · cap ${fmt(navyMax(n))}</div>`;
    if(hasPort(n)) html+=`<div class="row"><button class="btn" id="btnFleet">Expand Fleet (200 cr)</button></div>`;
    html+=`<label class="chkrow"><input type="checkbox" id="chkAuto" ${state.autoFront?"checked":""}> Auto-manage front</label>`;
    if(state.selectedProv>=0&&provinces[state.selectedProv]&&provinces[state.selectedProv].owner===n.id){
      const sp=provinces[state.selectedProv];
      html+=`<div class="row"><button class="btn" id="btnFort">Fortify ${sp.name}${(sp.fort||sp.forting)?` (${sp.fort||0}${sp.forting?"+":""}/3)`:""}</button></div>`;
    }
    if((n.puppets||[]).length){
      html+=`<div class="st">Puppets</div>`;
      for(const id of n.puppets){
        const p=nations[id]; if(!p)continue;
        html+=`<div class="item"><span class="dot" style="background:${displayColor(p)}"></span>${p.name}<span class="sp">${nCount(p.id)}</span></div>
          <div class="row"><button class="btn" data-rel="${id}">Release</button><button class="btn red" data-anx="${id}">Annex</button></div>`;
      }
    }
  }
  html+=`<div class="st">Great Powers</div>`;
  const gp=nations.filter(x=>x.alive).sort((a,b)=>nCount(b.id)-nCount(a.id)).slice(0,7);
  html+=gp.map((x,i)=>`<div class="item"><span class="dot" style="background:${x.color}"></span>${i+1}. ${x.name}${x.id===state.player?" · you":""}<span class="sp">${nCount(x.id)}</span></div>`).join("");
  box.innerHTML=html;
  const rule=$("rRule"); if(rule)rule.onclick=()=>startAs(n.id);
  if(isP&&state.phase!=="pick"){
    const on=(which,val)=>{
      val=clamp(+val,0,100); const keys=["eco","mil","res"]; const oth=keys.filter(k=>k!==which);
      n.budget[which]=val; const rem=100-val, os=n.budget[oth[0]]+n.budget[oth[1]];
      if(os<0.01){n.budget[oth[0]]=rem/2;n.budget[oth[1]]=rem/2;} else {n.budget[oth[0]]=n.budget[oth[0]]/os*rem;n.budget[oth[1]]=n.budget[oth[1]]/os*rem;}
      keys.forEach(k=>{const el=$("s"+k),v=$("v"+k); if(el)el.value=Math.round(n.budget[k]); if(v)v.textContent=Math.round(n.budget[k])+"%";});
    };
    ["eco","mil","res"].forEach(k=>{
      const el=$("s"+k); if(!el)return;
      el.oninput=e=>on(k,e.target.value);
      el.addEventListener("pointerdown",()=>{state.sliding=true;});
    });
    fillNationLedger(n);
    wireNationExtras(n);
    const bf=$("btnFleet");
    if(bf)bf.onclick=()=>{
      if(n.money<200){feedback("Need 200 cr to expand the fleet.","war",true);return;}
      const add=8*techMul(n,"navyBuild",1);
      n.money-=200; n.navy=Math.min(navyMax(n),(n.navy||0)+add);
      feedback("Keel laid: +"+fmt(add)+" ships.","good",false); updateNationLive();
    };
    box.querySelectorAll("[data-rel]").forEach(b=>b.onclick=()=>{releasePuppet(n.id,+b.dataset.rel); renderPanel(true);});
    box.querySelectorAll("[data-anx]").forEach(b=>b.onclick=()=>{annexPuppet(n.id,+b.dataset.anx); renderPanel(true);});
    const ca=$("chkAuto"); if(ca)ca.onchange=()=>toggleAutoFront(ca.checked);
    const ft=$("btnFort"); if(ft)ft.onclick=()=>{buildFort(state.selectedProv,n.id); renderPanel(true);};
  }
}
function fillNationLedger(n){
  const el=$("natLedger"); if(!el||!n)return;
  const L=n.ledger||{income:0,upkeep:0,recruit:0,war:0,net:0};
  el.innerHTML=`This month: income ${fmtDelta(L.income)}, upkeep ${fmtDelta(-L.upkeep)}${L.navy?`, fleet ${fmtDelta(-L.navy)}`:""}${L.tribute?`, tribute ${fmtDelta(-L.tribute)}`:""}${L.war?`, war ${fmtDelta(-L.war)}`:""}${L.recruit?`, reinforcements ${fmtDelta(-L.recruit)}`:""}${L.interest?`, interest ${fmtDelta(-L.interest)}`:""}${L.tariff?`, tariffs ${fmtDelta(L.tariff)}`:""} → <b style="color:${L.net>=0?"var(--green)":"var(--red)"}">${fmtDelta(L.net)} cr</b>${L.net<0?" · treasury shrinking":""}`;
}
function updateNationLive(){
  if(state.tab!=="nation")return;
  const box=$("pbody"); if(!box)return;
  const n=(state.phase==="play"||state.phase==="end")&&state.player>=0?nations[state.player]:nations[state.selected>=0?state.selected:state.player];
  const stats=$("natStats");
  if(!n||!stats||+stats.dataset.nid!==n.id){
    if(state.sliding||isBudgetEditing())return;
    renderPanel();return;
  }
  const L=n.ledger||{income:0,upkeep:0,recruit:0,war:0,net:0};
  const money=Number.isFinite(n.money)?n.money:0;
  const set=(id,val)=>{const el=$(id); if(el)el.textContent=val;};
  set("stTreasury",fmt(money)+" cr");
  set("stGdp",fmt(Number.isFinite(n.gdp)?n.gdp:0));
  set("stArmy",fmt(Number.isFinite(n.army)?n.army:0));
  set("stPop",fmt(Number.isFinite(n.pop)?n.pop:0));
  set("stTech",(Number.isFinite(n.tech)?n.tech:1).toFixed(2)+(n.nukeArmed?" ☢":""));
  set("stProvs",String(nCount(n.id)));
  set("stFleet",fmt(n.navy||0));
  set("stRp",fmt(n.rp||0)+" RP");
  const tb=$("boxstTreasury"); if(tb)tb.classList.toggle("warn", L.net<0||money<0);
  fillNationLedger(n);
  const fl=$("natFleet"); if(fl) fl.textContent=`Ships: ${fmt(n.navy||0)} · ports ${portCount(n)} · cap ${fmt(navyMax(n))}`;
  const nu=$("natUnits"); if(nu) nu.textContent=`${unitsOf(n.id).length} divisions · ${fmt(n.army)} strength`;
  const ca=$("chkAuto"); if(ca&&document.activeElement!==ca) ca.checked=!!state.autoFront;
}
function renderDiplo(box,n){
  let html="";
  if(state.peaceOffer&&state.peaceOffer.to===state.player){
    const f=nations[state.peaceOffer.from];
    html+=`<div class="res"><h4>${f.name} offers peace</h4><div class="row"><button class="btn green" id="accP">Accept</button><button class="btn" id="refP">Refuse</button></div></div>`;
  }
  if(state.allyOffer){
    const f=nations[state.allyOffer.from];
    html+=`<div class="res"><h4>${f.name} proposes an alliance</h4><div class="row"><button class="btn green" id="accA">Accept</button><button class="btn" id="refA">Refuse</button></div></div>`;
  }
  if(!n){box.innerHTML=html+`<div class="empty">Select a country.</div>`;wireDiplo();return;}
  const isP=n.id===state.player, me=state.player>=0?nations[state.player]:null;
  const ov=isPuppet(n)&&nations[n.overlord]?nations[n.overlord].name:null;
  html+=`<div class="head"><div class="flag" style="background:${displayColor(n)}"></div><div><h2>${n.name}</h2><div class="sub">${ov?"Puppet of "+ov+" · ":""}Relations ${me&&!isP?Math.round(rel(me.id,n.id)): "—"}</div></div></div>`;
  if(state.phase==="pick")html+=`<div class="row"><button class="btn gold" id="rRule">Play as ${n.name}</button></div>`;
  else if(me&&!isP&&n.alive){
    const neigh=neighNats(me.id).includes(n.id), war=atWar(me.id,n.id), truce=me.truce[n.id]||0, isAlly=allied(me.id,n.id);
    const reach=canReach(me.id,n.id);
    const focusP=state.selectedProv>=0?provinces[state.selectedProv]:null;
    if(war){
      html+=`<div class="empty" style="color:#f0a8a0;font-style:normal;margin-bottom:8px">You are at war with ${n.name}.</div>`;
      if(focusP&&focusP.owner===n.id){
        const sieging=Math.floor(focusP.capture[String(me.id)]||0);
        html+=`<div class="row"><button class="btn red" id="atkH" style="font-size:15px;padding:12px">Attack ${focusP.name}${sieging?` (${sieging}%)`:""}</button></div>`;
        if(state.attackTarget===focusP.id) html+=`<div class="small">Your armies are concentrating on ${focusP.name}.</div>`;
      } else {
        html+=`<div class="row"><button class="btn red" id="atkN" style="font-size:15px;padding:12px">Attack ${n.name}</button></div>`;
        html+=`<div class="small">Click an enemy province on the map, then Attack to focus the offensive there.</div>`;
      }
      html+=`<div class="row"><button class="btn green" id="offP">Offer Peace</button></div>`;
      html+=`<div class="row"><button class="btn" id="demV">Demand Vassalage</button></div>`;
      const invP=(focusP&&focusP.owner===n.id&&focusP.coastal)?focusP:(typeof bestInvasionTarget==="function"?bestInvasionTarget(me.id,n.id):null);
      if(invP){
        const err=canInvade(me.id,invP.id);
        const odds=invasionOdds(me,n,invP.id);
        const cost=invasionCost(me,invP.id);
        html+=`<div class="invodds">Invade by sea — ${invP.name}: ${odds.label} (${odds.pct}%) · fleet ${odds.sup.toFixed(2)}× · ${fmt(cost)} cr${err? " · "+err:""}</div>`;
        html+=`<div class="row"><button class="btn red" id="invB">Invade by sea: ${invP.name}</button></div>`;
      }
      if(focusP&&focusP.owner===n.id){
        html+=`<div class="row"><button class="btn" id="dropB">Drop Paratroopers on ${focusP.name}</button></div>`;
        const bombErr=typeof canBomb==="function"?canBomb(me.id,focusP.id):null;
        const missErr=typeof canMissile==="function"?canMissile(me.id,focusP.id):null;
        html+=`<div class="row"><button class="btn ${bombErr||me.money<60?"lock":""}" id="bombB" ${bombErr||me.money<60?"disabled":""}>Strategic bombing: ${focusP.name} — 60 cr</button></div>`;
        html+=`<div class="row"><button class="btn ${missErr||me.money<90?"lock":""}" id="missB" ${missErr||me.money<90?"disabled":""}>Missile strike: ${focusP.name} — 90 cr</button></div>`;
      }
      if(me.nukeArmed&&me.nukes>0){
        html+=`<div class="row"><button class="btn red" id="nukeB">Nuclear Strike</button></div>`;
      }
    } else {
      if(isAlly)html+=`<div class="row"><button class="btn" id="brkA">Break Alliance</button></div>`;
      else html+=`<div class="row"><button class="btn blue" id="offA">Propose Alliance</button></div>`;
      if(!reach){
        const tip=typeof reachAdvice==="function"?reachAdvice(me.id,n.id,focusP&&focusP.owner===n.id?focusP.id:null):"You do not share a land border. Declare war, then invade by sea, request military access, or drop Paratroopers.";
        html+=`<div class="empty" style="font-style:normal">${tip}</div>`;
      }
      if(truce>0)html+=`<div class="empty">A ceasefire is in name only for ${truce} month${truce===1?"":"s"} — you may break it.</div>`;
      const already=hasAccess(me.id,n.id);
      if(already) html+=`<div class="small">You have military access through ${n.name}.</div>`;
      else html+=`<div class="row"><button class="btn blue" id="reqAcc">Request military access</button></div>`;
      if(!(n.milAccess||[]).includes(me.id) && !hasAccess(n.id,me.id)) html+=`<div class="row"><button class="btn" id="grAcc">Grant military access</button></div>`;
      html+=`<div class="row"><button class="btn red" id="decW" style="font-size:16px;padding:13px 16px">Declare War on ${n.name}</button></div>`;
      const invP0=(focusP&&focusP.owner===n.id&&focusP.coastal)?focusP:(typeof bestInvasionTarget==="function"?bestInvasionTarget(me.id,n.id):null);
      if(invP0&&hasPort(me)){
        const odds=invasionOdds(me,n,invP0.id), cost=invasionCost(me,invP0.id);
        html+=`<div class="invodds">Invade by sea — ${invP0.name}: ${odds.label} (${odds.pct}%) · ${fmt(cost)} cr (declares war, then lands)</div>`;
        html+=`<div class="row"><button class="btn red" id="invB">Invade by sea: ${invP0.name}</button></div>`;
      }
    }
  } else if(isP) html+=`<div class="empty">Select another country on the map.</div>`;
  if(me&&!isP&&n.alive) html=renderDiploTariffs(html,me,n);
  html+=`<div class="st">Alliances</div>`;
  const al=(me||n).allies.map(id=>nations[id]).filter(Boolean);
  html+=al.length?al.map(x=>`<div class="item"><span class="dot" style="background:${x.color}"></span>${x.name}</div>`).join(""):`<div class="empty">No alliances.</div>`;
  html+=`<div class="st">Wars</div>`;
  const ws=(me||n).wars.map(id=>nations[id]).filter(Boolean);
  html+=ws.length?ws.map(x=>`<div class="item"><span class="dot" style="background:${x.color}"></span>${(me||n).name} vs ${x.name}</div>`).join(""):`<div class="empty">At peace.</div>`;
  box.innerHTML=html; wireDiplo();
  const rule=$("rRule"); if(rule)rule.onclick=()=>startAs(n.id);
  if($("decW"))$("decW").onclick=()=>{declareWar(state.player,n.id);renderActionBar();renderPanel();};
  if($("offP"))$("offP").onclick=()=>playerOfferPeace(n.id);
  if($("demV"))$("demV").onclick=()=>playerDemandVassal(n.id);
  if($("invB"))$("invB").onclick=()=>{
    const pid=state.selectedProv>=0&&provinces[state.selectedProv]&&provinces[state.selectedProv].owner===n.id&&provinces[state.selectedProv].coastal?state.selectedProv:(bestInvasionTarget(state.player,n.id)&&bestInvasionTarget(state.player,n.id).id);
    if(pid==null)return;
    if(!atWar(state.player,n.id)) declareWar(state.player,n.id);
    launchInvasion(state.player,pid);
    renderActionBar(); renderPanel();
  };
  if($("dropB"))$("dropB").onclick=()=>{ if(state.selectedProv>=0) dropParatroops(state.player,state.selectedProv); renderActionBar(); renderPanel(); };
  if($("bombB"))$("bombB").onclick=()=>{ if(state.selectedProv>=0) strategicBomb(state.player,state.selectedProv); renderActionBar(); renderPanel(); };
  if($("missB"))$("missB").onclick=()=>{ if(state.selectedProv>=0) launchMissile(state.player,state.selectedProv); renderActionBar(); renderPanel(); };
  if($("reqAcc"))$("reqAcc").onclick=()=>{ requestAccess(state.player,n.id); renderPanel(); };
  if($("grAcc"))$("grAcc").onclick=()=>{ grantAccess(state.player,n.id); renderPanel(); };
  if($("offA"))$("offA").onclick=()=>playerOfferAlly(n.id);
  if($("brkA"))$("brkA").onclick=()=>breakAlliance(state.player,n.id);
  if($("atkH"))$("atkH").onclick=()=>{focusAttack(state.selectedProv);};
  if($("atkN"))$("atkN").onclick=()=>{const cap=provinces.find(p=>p.owner===n.id&&p.capital)||nProvs(n.id)[0];if(cap)focusAttack(cap.id);};
  box.querySelectorAll("[data-tar]").forEach(b=>b.onclick=()=>{setTariff(state.player,n.id,+b.dataset.tar); renderPanel(true);});
  if($("btnPact"))$("btnPact").onclick=()=>{offerTradePact(state.player,n.id); renderPanel(true);};
  if($("nukeB"))$("nukeB").onclick=()=>{
    let target=null;
    if(state.hover>=0&&provinces[state.hover].owner===n.id)target=provinces[state.hover];
    else target=provinces.find(p=>p.owner===n.id&&p.capital)||nProvs(n.id)[0];
    if(!target)return;
    const btn=$("nukeB");
    if(btn.dataset.ok!=="1"){
      btn.dataset.ok="1";
      btn.textContent="Confirm strike on "+target.name;
      return;
    }
    launchNuke(state.player,target);
    renderPanel(true);
  };
}
function wireDiplo(){
  if($("accP"))$("accP").onclick=()=>{if(state.peaceOffer)makePeace(state.peaceOffer.from,state.peaceOffer.to);};
  if($("refP"))$("refP").onclick=()=>{log("war","You refused peace with "+nations[state.peaceOffer.from].name+".");state.peaceOffer=null;renderPanel();};
  if($("accA"))$("accA").onclick=()=>{if(state.allyOffer)formAlliance(state.allyOffer.from,state.player);state.allyOffer=null;renderPanel();};
  if($("refA"))$("refA").onclick=()=>{log("ally","You declined an alliance with "+nations[state.allyOffer.from].name+".");state.allyOffer=null;renderPanel();};
}
function renderCongress(box){
  let html=`<div class="st">World Congress</div><div class="small">One nation, one vote. Sessions convene about once a year.</div>`;
  if(state.congress.armsLimit)html+=`<div class="item">Global arms limit in force · ${state.congress.armsLimit} mo left</div>`;
  if(state.congress.open){
    html+=`<h3 style="margin:10px 0 6px;font-family:Georgia,serif">Session ${state.congress.session}</h3>`;
    state.congress.items.forEach((it,idx)=>{
      html+=`<div class="res"><h4>${resTitle(it)}</h4><div class="d">${resDesc(it)}</div>`;
      if(!it.result){
        html+=`<div class="row"><button class="btn green vbtn" data-i="${idx}" data-v="yes">Aye</button><button class="btn red vbtn" data-i="${idx}" data-v="no">Nay</button><button class="btn vbtn" data-i="${idx}" data-v="abstain">Abstain</button></div>`;
        html+=`<div class="small">Your vote: <b>${it.playerVote||"not yet cast"}</b></div>`;
      }
      html+=`</div>`;
    });
    if(!state.congress.playerProposed && state.player>=0 && !nations[state.player].expelled){
      html+=`<div class="st">Propose a resolution</div>`;
      html+=`<select id="propType"><option value="sanction">Sanction a nation</option><option value="ceasefire">Enforce a ceasefire</option><option value="arms">Global arms limit</option><option value="trade">Trade pact</option><option value="condemn">Condemn a nation</option><option value="expel">Suspend a nation</option></select>`;
      html+=`<select id="propA"></select><select id="propB" style="display:none"></select>`;
      html+=`<div class="row"><button class="btn gold" id="propGo">Submit proposal</button></div>`;
    }
    html+=`<div class="row"><button class="btn gold" id="callVote">Call the vote & adjourn</button></div>`;
  } else {
    html+=`<div class="empty">The floor is empty. Next session in ${state.congress.nextIn} month${state.congress.nextIn===1?"":"s"}.</div>`;
  }
  html+=`<div class="st">History</div>`;
  html+=state.congress.history.length?state.congress.history.slice(0,12).map(h=>`<div class="log un"><span class="t">${h.t}</span>${h.text}</div>`).join(""):`<div class="empty">No resolutions yet.</div>`;
  box.innerHTML=html;
  box.querySelectorAll(".vbtn").forEach(b=>b.onclick=()=>{state.congress.items[+b.dataset.i].playerVote=b.dataset.v;SFX.click();renderPanel();});
  if($("callVote"))$("callVote").onclick=()=>resolveCongress();
  const fill=(sel,skip)=>{if(!sel)return;sel.innerHTML=nations.filter(n=>n.alive&&n.id!==skip).sort((a,b)=>a.name.localeCompare(b.name)).map(n=>`<option value="${n.id}">${n.name}</option>`).join("");};
  if($("propType")){
    const sync=()=>{const t=$("propType").value; const needT=["sanction","condemn","expel"].includes(t); const cf=t==="ceasefire"; $("propA").style.display=(needT||cf)?"block":"none"; $("propB").style.display=cf?"block":"none"; fill($("propA")); fill($("propB"));};
    $("propType").onchange=sync; sync();
    $("propGo").onclick=()=>{
      const t=$("propType").value; let payload={};
      if(t==="sanction"||t==="condemn"||t==="expel")payload={target:+$("propA").value};
      if(t==="ceasefire")payload={a:+$("propA").value,b:+$("propB").value};
      playerPropose(t,payload);
    };
  }
}

function showTip(i){
  if(!state.tipsOn){$("tutor").style.display="none";return;}
  state.tipI=i;
  if(i>=TIPS.length){$("tutor").style.display="none";try{localStorage.setItem(TIPKEY,"done");}catch(e){}return;}
  $("tutor").style.display="block";
  $("tutor").innerHTML=`<b>Tip ${i+1} of ${TIPS.length}</b><div style="margin-top:6px">${TIPS[i]}</div><div class="row"><button class="btn gold" id="tipN">Next</button><button class="btn" id="tipX">Dismiss</button></div>`;
  $("tipN").onclick=()=>showTip(i+1);
  $("tipX").onclick=()=>endTutorial(true);
}

/* ---------------- Input ---------------- */
let dragging=false, lastX=0, lastY=0, moved=0;
canvas.addEventListener("mousedown",e=>{
  if(e.button>2)return;
  ensureAudio();
  const r=canvas.getBoundingClientRect();
  const sx=e.clientX-r.left, sy=e.clientY-r.top;
  const wantPan=e.button===1 || e.altKey || (e.button===0&&state.phase!=="play");
  if(e.button===0 && state.phase==="play" && !e.altKey){
    const uid=typeof hitUnit==="function"?hitUnit(sx,sy):-1;
    const bid=typeof hitBase==="function"?hitBase(sx,sy):-1;
    state.boxSel={x:sx,y:sy,sx,sy,uid,bid,shifted:!!e.shiftKey};
    dragging=false; moved=0;
    return;
  }
  if(e.button===2){
    state._rpan={sx,sy}; dragging=false; moved=0; lastX=e.clientX; lastY=e.clientY;
    return;
  }
  if(wantPan){
    dragging=true;moved=0;lastX=e.clientX;lastY=e.clientY;canvas.classList.add("drag");
  }
});
window.addEventListener("mouseup",e=>{
  if(state.unitDrag){
    const r=canvas.getBoundingClientRect();
    const sx=(state.unitDrag.lastX||e.clientX)-r.left, sy=(state.unitDrag.lastY||e.clientY)-r.top;
    const to=hitProv(sx,sy);
    const bid=typeof hitBase==="function"?hitBase(sx,sy):-1;
    if(moved>6){
      if(bid>=0 && typeof issueWalk==="function") issueWalk(state.selectedUnits&&state.selectedUnits.length?state.selectedUnits:[state.unitDrag.uid], to, bid);
      else if(to>=0){ if(typeof issueWalk==="function") issueWalk(state.selectedUnits&&state.selectedUnits.length?state.selectedUnits:[state.unitDrag.uid], to, -1); else orderMove(state.selectedUnits&&state.selectedUnits.length?state.selectedUnits:[state.unitDrag.uid], to, true); }
    }
    state.unitDrag=null; renderActionBar();
  }
  if(state.boxSel){
    const box=state.boxSel; state.boxSel=null;
    if(typeof showBoxSel==="function") showBoxSel(false);
    const r=canvas.getBoundingClientRect();
    const sx=e.clientX-r.left, sy=e.clientY-r.top;
    if(moved>6 && state.phase==="play"){
      const ids=typeof unitsInBox==="function"?unitsInBox(box.x,box.y,sx,sy):[];
      if(box.shifted){
        const set=new Set(state.selectedUnits||[]);
        ids.forEach(id=>set.add(id));
        state.selectedUnits=[...set];
      } else state.selectedUnits=ids;
      renderActionBar();
      state._handledClick=true;
    } else {
      // defer to click logic via a synthetic flag
      state._pendingClick={sx:box.x,sy:box.y,shifted:box.shifted,uid:box.uid,bid:box.bid};
    }
  }
  dragging=false;state.sliding=false;canvas.classList.remove("drag");
  state._rpan=null;
});
window.addEventListener("pointerup",()=>{state.sliding=false;});
window.addEventListener("mousemove",e=>{
  const r=canvas.getBoundingClientRect(); const sx=e.clientX-r.left, sy=e.clientY-r.top;
  if(state.buildDrag){ return; }
  if(state.boxSel){
    moved+=Math.abs(e.clientX-(lastX||e.clientX))+Math.abs(e.clientY-(lastY||e.clientY));
    lastX=e.clientX; lastY=e.clientY;
    state.boxSel.sx=sx; state.boxSel.sy=sy;
    if(moved>4 && typeof showBoxSel==="function") showBoxSel(true,state.boxSel.x,state.boxSel.y,sx,sy);
    canvas.style.cursor="crosshair";
    const dest=hitProv(sx,sy); const bid=typeof hitBase==="function"?hitBase(sx,sy):-1;
    state._hoverDest=dest; state._hoverBase=bid;
    return;
  }
  if(state.unitDrag){
    state.unitDrag.lastX=e.clientX; state.unitDrag.lastY=e.clientY;
    moved+=Math.abs(e.clientX-(state.unitDrag.x||e.clientX))+Math.abs(e.clientY-(state.unitDrag.y||e.clientY));
    const to=hitProv(sx,sy); state.unitDrag.to=to; canvas.style.cursor=to>=0?"pointer":"grab";
    state._hoverDest=to; state._hoverBase=typeof hitBase==="function"?hitBase(sx,sy):-1;
    return;
  }
  if(state._rpan && (e.buttons&2)){
    const dx=e.clientX-lastX, dy=e.clientY-lastY;
    lastX=e.clientX; lastY=e.clientY; moved+=Math.abs(dx)+Math.abs(dy);
    if(moved>6){
      if(state.globeOn){
        globe.tlon=globe.lon=globe.lon-dx*0.35; globe.tlat=globe.lat=clamp(globe.lat+dy*0.25,-80,80);
        if(globe.lon>180)globe.lon-=360; if(globe.lon<-180)globe.lon+=360;
        globe.tlon=globe.lon; globe.dirty=true;
      } else { view.ox+=dx;view.oy+=dy;view.tox=view.ox;view.toy=view.oy; applyTx(); }
      canvas.classList.add("drag");
    }
    return;
  }
  if(dragging){const dx=e.clientX-lastX,dy=e.clientY-lastY;
    if(state.globeOn){
      globe.tlon=globe.lon=globe.lon-dx*0.35; globe.tlat=globe.lat=clamp(globe.lat+dy*0.25,-80,80);
      if(globe.lon>180)globe.lon-=360; if(globe.lon<-180)globe.lon+=360;
      globe.tlon=globe.lon; globe.dirty=true;
    } else { view.ox+=dx;view.oy+=dy;view.tox=view.ox;view.toy=view.oy; applyTx(); }
    lastX=e.clientX;lastY=e.clientY;moved+=Math.abs(dx)+Math.abs(dy);return;}
  if(state.phase==="title")return;
  const id=hitProv(sx,sy); state.hover=id; canvas.style.cursor=id>=0?"pointer":"grab"; showTooltip(sx,sy,id);
  state._hoverDest=id; state._hoverBase=typeof hitBase==="function"?hitBase(sx,sy):-1;
});

function hideMapTip(){state.hover=-1; if(tipEl)tipEl.style.display="none";}
canvas.addEventListener("mouseleave",hideMapTip);
const _panelEl=$("panel");
if(_panelEl){ _panelEl.addEventListener("mouseenter",hideMapTip); _panelEl.addEventListener("mousemove",hideMapTip); }

canvas.addEventListener("wheel",e=>{
  e.preventDefault(); ensureAudio();
  const r=canvas.getBoundingClientRect();
    if(state.globeOn){
      const {cssW:w,cssH:h}=view; const minR=Math.min(w,h)*0.22, maxR=Math.min(w,h)*1.85;
      globe.tr=globe.r=clamp((globe.r||globeFit()||globe.r)*(e.deltaY<0?1.12:1/1.12),minR,maxR);
      globe.dirty=true;
    } else zoomAt(e.clientX-r.left,e.clientY-r.top,e.deltaY<0?1.12:1/1.12);
},{passive:false});
function renderActionBar(){
  const bar=$("actionBar"); if(!bar)return;
  if(state.phase!=="play"||state.player<0){bar.style.display="none";bar.innerHTML="";return;}
  if((state.selectedUnits||[]).length && renderUnitBar()) return;
  const pid=state.selectedProv>=0?state.selectedProv:(state.hover>=0?state.hover:-1);
  const focus=state.selected>=0?state.selected:-1;
  const nid=pid>=0?provinces[pid].owner:focus;
  if(nid===state.player && pid>=0 && provinces[pid] && state.phase==="play"){
    const p=provinces[pid], me=nations[state.player];
    let html=`<span class="who" style="color:${displayColor(me)}">${p.name}</span>`;
    const mil=typeof baseAt==="function"?baseAt(p.id,"mil"):null;
    const nav=typeof baseAt==="function"?baseAt(p.id,"nav"):null;
    const fortCost=180+120*(p.fort||0);
    if((p.fort||0)<3 && !p.forting) html+=`<button class="btn" id="abFort">Fortify — ${fmt(fortCost)} cr</button>`;
    if(!mil){
      const err=typeof canPlaceBase==="function"?canPlaceBase(me.id,p.id,"mil"):null;
      html+=`<button class="btn ${err?"lock":"gold"}" id="abMilB" ${err?"disabled":""}>Military Base — ${fmt(baseFoundCost("mil"))} cr</button>`;
    } else if((mil.level||1)<3){
      const err=canUpgradeBase(mil);
      html+=`<button class="btn" id="abMilU" ${err?"disabled":""}>Upgrade mil. base L${mil.level}→${mil.level+1} — ${fmt(baseUpgradeCost(mil.level))} cr</button>`;
    }
    if(p.coastal){
      if(!nav){
        const err=typeof canPlaceBase==="function"?canPlaceBase(me.id,p.id,"nav"):null;
        html+=`<button class="btn ${err?"lock":""}" id="abNavB" ${err?"disabled":""}>Naval Base — ${fmt(baseFoundCost("nav"))} cr</button>`;
      } else if((nav.level||1)<3){
        const err=canUpgradeBase(nav);
        html+=`<button class="btn" id="abNavU" ${err?"disabled":""}>Upgrade nav. base L${nav.level}→${nav.level+1} — ${fmt(baseUpgradeCost(nav.level))} cr</button>`;
      }
    }
    bar.innerHTML=html; bar.style.display="flex";
    const f=$("abFort"); if(f)f.onclick=()=>{buildFort(p.id,me.id);renderActionBar();renderPanel();};
    const mb=$("abMilB"); if(mb)mb.onclick=()=>{placeBase(me.id,p.id,"mil");renderActionBar();renderPanel();};
    const mu=$("abMilU"); if(mu)mu.onclick=()=>{upgradeBase(mil.id);renderActionBar();renderPanel();};
    const nb=$("abNavB"); if(nb)nb.onclick=()=>{placeBase(me.id,p.id,"nav");renderActionBar();renderPanel();};
    const nu=$("abNavU"); if(nu)nu.onclick=()=>{upgradeBase(nav.id);renderActionBar();renderPanel();};
    return;
  }
  if(nid<0||nid===state.player||!nations[nid]||!nations[nid].alive){bar.style.display="none";bar.innerHTML="";return;}
  const n=nations[nid], me=nations[state.player], p=pid>=0?provinces[pid]:null;
  const war=atWar(me.id,n.id);
  let html=`<span class="who" style="color:${displayColor(n)}">${p&&p.name!==n.name?p.name+" · ":""}${n.name}</span>`;
  if(war){
    if(p) html+=`<button class="btn red" id="abAtk">Attack ${p.name}</button>`;
    const invP=(p&&p.coastal)?p:(typeof bestInvasionTarget==="function"?bestInvasionTarget(me.id,n.id):null);
    if(invP){
      const odds=invasionOdds(me,n,invP.id), cost=invasionCost(me,invP.id), err=canInvade(me.id,invP.id);
      html+=`<span class="who" style="font-weight:500;color:var(--muted)">Sea: ${odds.label} ${odds.pct}% · ${fmt(cost)} cr</span>`;
      html+=`<button class="btn red" id="abInv">${err?"Can't invade":"Invade by sea"} ${invP.name}</button>`;
    }
    if(p&&p.owner===n.id){
      html+=`<button class="btn" id="abDrop">Drop Paratroopers</button>`;
      html+=`<button class="btn" id="abBomb">Bomb — 60 cr</button>`;
      html+=`<button class="btn" id="abMiss">Missile — 90 cr</button>`;
    }
    html+=`<button class="btn green" id="abPeace">Offer Peace</button>`;
    html+=`<button class="btn" id="abVas">Demand Vassalage</button>`;
  } else {
    html+=`<button class="btn red" id="abWar">Declare War on ${n.name}</button>`;
    if(!hasAccess(me.id,n.id)) html+=`<button class="btn blue" id="abAcc">Request military access</button>`;
    const invP=(p&&p.coastal)?p:(typeof bestInvasionTarget==="function"?bestInvasionTarget(me.id,n.id):null);
    if(invP&&hasPort(me)){
      const odds=invasionOdds(me,n,invP.id);
      html+=`<button class="btn red" id="abInv">Invade by sea ${invP.name} (${odds.pct}%)</button>`;
    }
    html+=`<button class="btn blue" id="abAlly">Propose Alliance</button>`;
  }
  bar.innerHTML=html; bar.style.display="flex";
  const w=$("abWar"); if(w)w.onclick=()=>{declareWar(me.id,n.id);renderActionBar();renderPanel();};
  const a=$("abAtk"); if(a)a.onclick=()=>focusAttack(p.id);
  const inv=$("abInv"); if(inv)inv.onclick=()=>{
    const invP=(p&&p.coastal)?p:bestInvasionTarget(me.id,n.id);
    if(!invP)return;
    if(!atWar(me.id,n.id)) declareWar(me.id,n.id);
    launchInvasion(me.id,invP.id);
    renderActionBar(); renderPanel();
  };
  const pe=$("abPeace"); if(pe)pe.onclick=()=>playerOfferPeace(n.id);
  const va=$("abVas"); if(va)va.onclick=()=>playerDemandVassal(n.id);
  const al=$("abAlly"); if(al)al.onclick=()=>playerOfferAlly(n.id);
  const ac=$("abAcc"); if(ac)ac.onclick=()=>{requestAccess(me.id,n.id);renderActionBar();renderPanel();};
  const dr=$("abDrop"); if(dr)dr.onclick=()=>{if(p) dropParatroops(me.id,p.id);renderActionBar();renderPanel();};
  const bo=$("abBomb"); if(bo)bo.onclick=()=>{if(p) strategicBomb(me.id,p.id);renderActionBar();renderPanel();};
  const mi=$("abMiss"); if(mi)mi.onclick=()=>{if(p) launchMissile(me.id,p.id);renderActionBar();renderPanel();};
}
canvas.addEventListener("click",e=>{
  if(moved>6){ state._pendingClick=null; return; }
  if(state.phase==="title")return;
  const r=canvas.getBoundingClientRect();
  const sx=(state._pendingClick&&state._pendingClick.sx!=null)?state._pendingClick.sx:(e.clientX-r.left);
  const sy=(state._pendingClick&&state._pendingClick.sy!=null)?state._pendingClick.sy:(e.clientY-r.top);
  const shifted=!!(e.shiftKey||(state._pendingClick&&state._pendingClick.shifted));
  state._pendingClick=null;
  if(state._handledClick){ state._handledClick=false; return; }
  const uid=state.phase==="play"?hitUnit(sx,sy):-1;
  const bid=state.phase==="play"&&typeof hitBase==="function"?hitBase(sx,sy):-1;
  if(uid>=0){
    const u=unitById(uid);
    if(u&&u.owner===state.player){
      if(shifted){
        if(!state.selectedUnits)state.selectedUnits=[];
        if(state.selectedUnits.includes(uid))state.selectedUnits=state.selectedUnits.filter(id=>id!==uid);
        else state.selectedUnits.push(uid);
      } else state.selectedUnits=[uid];
      renderActionBar(); return;
    }
  }
  if(state.phase==="play"&&(state.selectedUnits||[]).length){
    if(bid>=0){
      const b=baseById(bid);
      if(b&&b.owner!==state.player){ if(typeof issueWalk==="function") issueWalk(state.selectedUnits,b.pid,bid); else orderAttackBase(state.selectedUnits,bid,false); renderActionBar(); return; }
    }
    const dest=hitProv(sx,sy);
    if(dest<0){state.selectedUnits=[];renderActionBar();return;}
    if(typeof issueWalk==="function"?issueWalk(state.selectedUnits,dest,-1):orderMove(state.selectedUnits,dest,true)){renderActionBar();return;}
  }
  if(bid>=0){
    const b=baseById(bid);
    state.selectedBase=bid;
    if(b){ state.selectedProv=b.pid; state.selected=b.owner; }
    if(b&&b.owner===state.player){ state.tab="shop"; document.querySelectorAll("#tabs button").forEach(btn=>btn.classList.toggle("on",btn.dataset.t==="shop")); }
    else { state.tab="diplo"; document.querySelectorAll("#tabs button").forEach(btn=>btn.classList.toggle("on",btn.dataset.t==="diplo")); }
    renderPanel(true); renderActionBar(); return;
  }
  const id=hitProv(sx,sy);
  if(id<0){if(state.selectedUnits){state.selectedUnits=[];renderActionBar();}return;}
  const nid=provinces[id].owner;
  if(state.phase==="pick"){
    if(typeof mpPickIso==="function" && typeof MP!=="undefined" && MP.mode && MP.mode!==null && state.phase==="pick"){
      const n=nations[nid]; if(n&&mpPickIso(n.iso)) return;
    }
    if(state.selected===nid)startAs(nid);
    else{state.selected=nid;state.selectedProv=id;renderPanel();feedback("Play as "+nations[nid].name+"? Click again, or press Play as "+nations[nid].name+".","good",false);}
    return;
  }
  state.selected=nid; state.selectedProv=id; state.tab="diplo";
  document.querySelectorAll("#tabs button").forEach(b=>b.classList.toggle("on",b.dataset.t==="diplo"));
  renderPanel(); renderActionBar();
});
canvas.addEventListener("contextmenu",e=>{
  e.preventDefault();
  if(moved>8)return;
  if(state.phase!=="play"||state.player<0)return;
  const r=canvas.getBoundingClientRect();
  const sx=e.clientX-r.left, sy=e.clientY-r.top;
  const bid=typeof hitBase==="function"?hitBase(sx,sy):-1;
  const id=hitProv(sx,sy);
  if((state.selectedUnits||[]).length){
    if(bid>=0){ if(typeof issueWalk==="function") issueWalk(state.selectedUnits, id, bid); renderActionBar(); return; }
    if(id>=0){ if(typeof issueWalk==="function") issueWalk(state.selectedUnits,id,-1); else orderMove(state.selectedUnits,id,true); renderActionBar(); return; }
  }
  if(id<0)return;
  const p=provinces[id];
  if(p.owner===state.player)return;
  state.selected=p.owner; state.selectedProv=id;
  if(bid>=0) state.baseTarget=bid;
  if(atWar(state.player,p.owner)) focusAttack(id);
  else {declareWar(state.player,p.owner); if(atWar(state.player,p.owner)) focusAttack(id);}
  state.tab="diplo"; document.querySelectorAll("#tabs button").forEach(b=>b.classList.toggle("on",b.dataset.t==="diplo"));
  renderPanel(); renderActionBar();
});

document.querySelectorAll("#tabs button").forEach(b=>b.onclick=()=>{state.tab=b.dataset.t;document.querySelectorAll("#tabs button").forEach(x=>x.classList.toggle("on",x===b));renderPanel(true);});
$("bPause").onclick=()=>{if(state.phase!=="play")return;state.paused=!state.paused;updateSpeed();};
$("b1").onclick=()=>setSpeed(1); $("b2").onclick=()=>setSpeed(2); $("b4").onclick=()=>setSpeed(4);
$("bMute").onclick=()=>{muted=!muted;$("bMute").textContent=muted?"🔇":"🔊";ensureAudio();if(!muted)SFX.click();};
$("bSave").onclick=()=>{if(state.phase==="play"||state.phase==="end")saveManual();};
$("bAuto")&&($("bAuto").onclick=()=>toggleAutoFront());
$("bMusic")&&($("bMusic").onclick=()=>toggleMusic());
$("bHelp")&&($("bHelp").onclick=()=>toggleHelp());
bindHelp(); bindMinimap(); bindTitleOptions();
$("bLoad").onclick=()=>loadSave();
$("bMenu").onclick=()=>{$("title").style.display="flex";$("tCont").disabled=!hasSave();};

$("tNew").onclick=()=>{
  ensureAudio();SFX.click();
  const want=$("tTut")&&$("tTut").checked;
  if(want){ try{localStorage.removeItem(TIPKEY);}catch(e){} state.tipsOn=true; }
  else { try{localStorage.setItem(TIPKEY,"done");}catch(e){} state.tipsOn=false; }
  newCampaign();
};
$("tCont").onclick=()=>{ensureAudio();loadSave();};
$("endR").onclick=()=>{state.tipsOn=false;newCampaign();};

window.addEventListener("keydown",e=>{
  if(e.target&&(e.target.tagName==="INPUT"||e.target.tagName==="TEXTAREA"||e.target.tagName==="SELECT"))return;
  if(e.code==="Space"){e.preventDefault();if(state.phase==="play"){state.paused=!state.paused;updateSpeed();}}
  if(e.key==="1")setSpeed(1); if(e.key==="2")setSpeed(2); if(e.key==="4")setSpeed(4);
  if(e.key==="+"||e.key==="="){zoomAt(view.cssW/2,view.cssH/2,1.15);}
  if(e.key==="-"){zoomAt(view.cssW/2,view.cssH/2,1/1.15);}
  if(e.key==="r"||e.key==="R")fitView();
  if((e.key==="s"||e.key==="S")&&(e.ctrlKey||e.metaKey)){e.preventDefault();if(state.phase==="play")saveManual();}
  if(e.key==="F3"){e.preventDefault();if(typeof toggleGlDebug==="function")toggleGlDebug();}
  if(e.key==="m"||e.key==="M"){$("bMute").click();}
  if(e.key==="c"||e.key==="C"){state.tab="un";document.querySelectorAll("#tabs button").forEach(b=>b.classList.toggle("on",b.dataset.t==="un"));renderPanel();}
  if(e.key==="x"||e.key==="X"){const id=(state.selectedUnits||[])[0]; if(id){splitUnit(id);renderActionBar();}}
  if(e.key==="g"||e.key==="G"){mergeSelected();renderActionBar();}
  if(e.key==="f"||e.key==="F"){if(state.phase==="play"&&state.player>=0&&state.selectedProv>=0){buildFort(state.selectedProv,state.player);renderPanel();}}
  if(e.key==="o"||e.key==="O"){if(state.phase==="play")toggleAutoFront();}
  if(e.key==="h"||e.key==="H"||e.key==="?"){e.preventDefault();toggleHelp();}
  if(e.key==="n"||e.key==="N") toggleMusic();
  if(e.key==="v"||e.key==="V"){e.preventDefault();toggleGlobe();}
  if(e.key==="Escape"){toggleHelp(false);}
});
window.addEventListener("resize",resize);

/* ---------------- Loop ---------------- */
let last=performance.now();
function frame(now){
  const dt=Math.min(100,now-last); last=now;
  tickCam(dt);
  tickParticles(dt);
  if(typeof tickBattleFX==="function") tickBattleFX(dt);
  if(state.phase==="play"&&!state.paused){
    state.accum+=dt*state.speed;
    while(state.accum>=TICK){state.accum-=TICK;gameTick();}
  }
  draw();
  requestAnimationFrame(frame);
}


/* ===== Era 2: globe, taxes/tariffs, timed tech tree, recruitment shop ===== */
const VIEWKEY="crownfall-view";
const CONS_LABELS=["Volunteer","Limited","Extensive","Total"];

const UTYPE_NEW={
  rifle:{name:"Riflemen",sym:"R",emoji:"🪖",role:"land",cost:140,mp:7000,time:1,upkeep:1,atk:1,def:1,cap:1},
  sniper:{name:"Snipers",sym:"S",emoji:"🎯",role:"land",cost:200,mp:3500,time:3,upkeep:1.05,atk:1.2,def:0.85,cap:0.8},
  medic:{name:"Medics",sym:"+",emoji:"✚",role:"land",cost:170,mp:4500,time:3,upkeep:0.95,atk:0.45,def:0.7,cap:0.4},
  eng:{name:"Engineers",sym:"E",emoji:"🔧",role:"land",cost:180,mp:5500,time:3,upkeep:1,atk:0.85,def:1.05,cap:1.05},
  mg:{name:"Machine Gunners",sym:"G",emoji:"▬",role:"land",cost:160,mp:5500,time:2,upkeep:1.05,atk:0.9,def:1.35,cap:0.7},
  art:{name:"Artillery",sym:"A",emoji:"💥",role:"land",cost:280,mp:6500,time:4,upkeep:1.2,atk:1.15,def:0.85,cap:1.35},
  arm:{name:"Tanks",sym:"T",emoji:"▣",role:"land",cost:420,mp:7500,time:5,upkeep:1.35,atk:1.35,def:1.1,cap:1.2},
  at:{name:"Anti-Tank",sym:"K",emoji:"▴",role:"land",cost:240,mp:5000,time:3,upkeep:1.1,atk:1.05,def:1.15,cap:0.75},
  aa:{name:"Anti-Air",sym:"V",emoji:"⎇",role:"land",cost:220,mp:4500,time:3,upkeep:1.1,atk:0.8,def:1.0,cap:0.6},
  air:{name:"Fighters",sym:"F",emoji:"✈",role:"air",cost:360,mp:3500,time:5,upkeep:1.3,atk:0.4,def:0.4,cap:0.5},
  bomb:{name:"Bombers",sym:"B",emoji:"★",role:"air",cost:480,mp:4500,time:6,upkeep:1.45,atk:0.5,def:0.3,cap:1.4},
  sf:{name:"Special Forces",sym:"F",emoji:"◆",role:"land",cost:320,mp:2800,time:5,upkeep:1.15,atk:1.25,def:1.05,cap:1.15},
  para:{name:"Paratroopers",sym:"P",emoji:"🪂",role:"land",cost:300,mp:4000,time:4,upkeep:1.2,atk:1.12,def:0.9,cap:1.12},
  marine:{name:"Marines",sym:"M",emoji:"⚓",role:"land",cost:260,mp:5000,time:4,upkeep:1.15,atk:1.15,def:1.0,cap:1.1,naval:true}
};
const SHIP_TYPES={
  dd:{name:"Destroyers",sym:"D",emoji:"🚢",cost:220,time:3,navy:6,need:"yards"},
  cl:{name:"Cruisers",sym:"C",emoji:"🚢",cost:360,time:5,navy:12,need:"merchant"},
  bb:{name:"Battleships",sym:"B",emoji:"⚔",cost:620,time:8,navy:22,need:"dread"},
  cv:{name:"Carriers",sym:"V",emoji:"✈",cost:780,time:10,navy:26,need:"carriers"},
  ss:{name:"Submarines",sym:"U",emoji:"▾",cost:300,time:5,navy:9,need:"subs"}
};

function unitKind(t){ t=t==="inf"||!t?"rifle":t; return UTYPE_NEW[t]||UTYPE_NEW.rifle; }
function normType(t){ return t==="inf"||!t?"rifle":t; }

const TECHS2=[
  // Economy
  {id:"book",name:"Bookkeeping",branch:"eco",cost:35,time:4,req:[],desc:"+6% income",fx:{income:1.06},x:0,y:0},
  {id:"bank",name:"National Bank",branch:"eco",cost:55,time:5,req:["book"],desc:"+8% income",fx:{income:1.08},x:0,y:1},
  {id:"taxcode",name:"Tax Code",branch:"eco",cost:70,time:6,req:["bank"],desc:"Taxes bite less; slightly more income",fx:{income:1.04,unrest:0.85},x:0,y:2},
  {id:"ftrade",name:"Free Trade",branch:"eco",cost:85,time:6,req:["bank"],desc:"+5% income, stronger trade",fx:{income:1.05,trade:1.2},x:0,y:3},
  {id:"centralbank",name:"Central Banking",branch:"eco",cost:140,time:8,req:["taxcode"],desc:"Lower interest on deficits",fx:{interest:0.75,income:1.03},x:0,y:4},
  {id:"markets",name:"Global Markets",branch:"eco",cost:190,time:10,req:["infra","ftrade"],desc:"+12% income",fx:{income:1.12},x:0,y:5},
  // Industry
  {id:"industry",name:"Industrialization",branch:"ind",cost:85,time:6,req:["bank"],desc:"Provinces develop faster",fx:{dev:1.35,income:1.04},x:1,y:0},
  {id:"steel",name:"Steel Mills",branch:"ind",cost:95,time:6,req:["industry"],desc:"+4% strength, +3% income",fx:{atk:1.04,income:1.03},x:1,y:1},
  {id:"infra",name:"Modern Infrastructure",branch:"ind",cost:130,time:8,req:["industry"],desc:"+10% income, faster population growth",fx:{income:1.10,pop:0.001},x:1,y:2},
  {id:"electrification",name:"Electrification",branch:"ind",cost:120,time:8,req:["infra"],desc:"+6% income, faster development",fx:{income:1.06,dev:1.15},x:1,y:3},
  {id:"oil",name:"Oil Industry",branch:"ind",cost:140,time:9,req:["electrification"],desc:"−5% army upkeep, +4% income",fx:{upkeepA:0.95,income:1.04},x:1,y:4},
  {id:"massprod",name:"Mass Production",branch:"ind",cost:160,time:10,req:["steel","electrification"],desc:"+10% manpower cap, cheaper equipment",fx:{maxA:1.10,recruit:0.9},x:1,y:5},
  {id:"computers",name:"Computing",branch:"ind",cost:200,time:12,req:["electrification","massprod"],desc:"+20% research speed, +5% income, second lab",fx:{research:1.2,income:1.05,slots:1},x:1,y:6},
  // Doctrine
  {id:"standing",name:"Standing Army",branch:"doc",cost:40,time:4,req:[],desc:"+12% manpower cap",fx:{maxA:1.12},x:2,y:0},
  {id:"staff",name:"General Staff",branch:"doc",cost:90,time:6,req:["rifle"],desc:"+12% capture speed",fx:{cap:1.12},x:2,y:1},
  {id:"grandstrat",name:"Grand Strategy",branch:"doc",cost:110,time:7,req:["staff"],desc:"+6% capture, better planning",fx:{cap:1.06},x:2,y:2},
  {id:"combined",name:"Combined Arms",branch:"doc",cost:140,time:8,req:["staff","artillery"],desc:"+8% combat strength",fx:{atk:1.08},x:2,y:3},
  {id:"maneuver",name:"Maneuver Warfare",branch:"doc",cost:150,time:9,req:["combined","tanks"],desc:"+8% strength, +6% capture",fx:{atk:1.08,cap:1.06},x:2,y:4},
  // Infantry
  {id:"rifle",name:"Rifling",branch:"inft",cost:65,time:5,req:["standing"],desc:"+8% army strength; riflemen excel",fx:{atk:1.08},x:3,y:0},
  {id:"mgtech",name:"Machine Guns",branch:"inft",cost:90,time:6,req:["rifle"],desc:"Unlocks Machine Gunners",fx:{atk:1.03},x:3,y:1},
  {id:"snipertech",name:"Marksman Schools",branch:"inft",cost:100,time:6,req:["rifle"],desc:"Unlocks Snipers",fx:{},x:3,y:2},
  {id:"specialforcestech",name:"Special Forces",branch:"inft",cost:150,time:9,req:["snipertech","staff"],desc:"Unlocks Special Forces",fx:{atk:1.04},x:3,y:3},
  {id:"moderninf",name:"Modern Infantry",branch:"inft",cost:180,time:11,req:["mgtech","specialforcestech"],desc:"+8% strength, +6% manpower",fx:{atk:1.08,maxA:1.06},x:3,y:4},
  // Armor
  {id:"mech",name:"Mechanization",branch:"armb",cost:160,time:9,req:["artillery"],desc:"−12% upkeep; unlocks Tanks",fx:{upkeepA:0.88,maxA:1.06},x:4,y:0},
  {id:"tanks",name:"Tank Corps",branch:"armb",cost:130,time:7,req:["mech"],desc:"Stronger tank formations",fx:{atk:1.06},x:4,y:1},
  {id:"atguns",name:"Anti-Tank Guns",branch:"armb",cost:110,time:7,req:["artillery"],desc:"Unlocks Anti-Tank units",fx:{},x:4,y:2},
  {id:"heavytank",name:"Heavy Tanks",branch:"armb",cost:180,time:11,req:["tanks"],desc:"+6% strength",fx:{atk:1.06},x:4,y:3},
  {id:"modernarmor",name:"Combined Armor",branch:"armb",cost:200,time:12,req:["heavytank","atguns"],desc:"+8% strength",fx:{atk:1.08},x:4,y:4},
  // Artillery
  {id:"artillery",name:"Artillery Corps",branch:"artb",cost:120,time:7,req:["staff"],desc:"+10% strength, +8% capture; unlocks Artillery",fx:{atk:1.10,cap:1.08},x:5,y:0},
  {id:"howitzer",name:"Howitzers",branch:"artb",cost:130,time:8,req:["artillery"],desc:"+6% capture",fx:{cap:1.06},x:5,y:1},
  {id:"rocketart",name:"Rocket Artillery",branch:"artb",cost:160,time:10,req:["howitzer"],desc:"+8% capture, +5% strength",fx:{cap:1.08,atk:1.05},x:5,y:2},
  // Air
  {id:"airforce",name:"Air Ministry",branch:"airb",cost:80,time:6,req:["staff"],desc:"Unlocks Fighters",fx:{},x:6,y:0},
  {id:"fighters",name:"Fighter Command",branch:"airb",cost:110,time:7,req:["airforce"],desc:"Stronger air cover",fx:{atk:1.04},x:6,y:1},
  {id:"bombers",name:"Bomb Groups",branch:"airb",cost:140,time:9,req:["airforce"],desc:"Unlocks Bombers; +6% capture",fx:{cap:1.06},x:6,y:2},
  {id:"radar",name:"Radar",branch:"airb",cost:130,time:8,req:["fighters","electrification"],desc:"Unlocks Anti-Air; better warning",fx:{atk:1.03},x:6,y:3},
  {id:"jet",name:"Jet Aircraft",branch:"airb",cost:200,time:12,req:["fighters","oil"],desc:"Much stronger air power",fx:{atk:1.08},x:6,y:4},
  {id:"airborne",name:"Airborne Forces",branch:"airb",cost:150,time:9,req:["airforce","staff"],desc:"Unlocks Paratroopers; airdrop on provinces within air range",fx:{cap:1.04},x:6,y:5},
  {id:"missiles",name:"Guided Missiles",branch:"airb",cost:170,time:10,req:["radar","rocketart"],desc:"Unlocks missile strikes on distant enemies",fx:{},x:6,y:6},
  // Navy
  {id:"yards",name:"Shipyards",branch:"navy",cost:40,time:4,req:[],desc:"+30% fleet construction; Destroyers",fx:{navyBuild:1.3},x:7,y:0},
  {id:"merchant",name:"Merchant Marine",branch:"navy",cost:70,time:5,req:["yards"],desc:"−15% navy upkeep; Cruisers",fx:{upkeepN:0.85},x:7,y:1},
  {id:"dread",name:"Dreadnoughts",branch:"navy",cost:100,time:7,req:["merchant"],desc:"+18% naval combat; Battleships",fx:{navyAtk:1.18},x:7,y:2},
  {id:"navalair",name:"Naval Aviation",branch:"navy",cost:140,time:9,req:["dread"],desc:"+15% naval combat, better landings",fx:{navyAtk:1.15,invade:1.2},x:7,y:3},
  {id:"bluewater",name:"Blue-Water Navy",branch:"navy",cost:190,time:11,req:["navalair"],desc:"Cheaper invasions, stronger fleets",fx:{invadeCost:0.75,navyAtk:1.12},x:7,y:4},
  {id:"subs",name:"Submarines",branch:"navy",cost:120,time:8,req:["merchant"],desc:"Unlocks Submarines; +10% naval combat",fx:{navyAtk:1.10},x:7,y:5},
  {id:"carriers",name:"Aircraft Carriers",branch:"navy",cost:180,time:11,req:["navalair"],desc:"Unlocks Carriers; +12% naval combat",fx:{navyAtk:1.12},x:7,y:6},
  // Medicine
  {id:"fieldmed",name:"Field Medicine",branch:"med",cost:60,time:5,req:[],desc:"Unlocks Medics; fewer casualties",fx:{casualty:0.92},x:8,y:0},
  {id:"penicillin",name:"Penicillin",branch:"med",cost:110,time:8,req:["fieldmed"],desc:"Fewer losses, slightly faster population growth",fx:{casualty:0.9,pop:0.0006},x:8,y:1},
  {id:"publichealth",name:"Public Health",branch:"med",cost:100,time:7,req:["fieldmed"],desc:"Faster growth, less unrest",fx:{pop:0.0008,unrest:0.85},x:8,y:2},
  {id:"vaccines",name:"Vaccines",branch:"med",cost:150,time:10,req:["publichealth","penicillin"],desc:"Healthier population",fx:{pop:0.001,unrest:0.9},x:8,y:3},
  // Intel
  {id:"intel",name:"Intelligence Bureau",branch:"spy",cost:70,time:5,req:["foreign"],desc:"Better diplomatic insight",fx:{},x:9,y:0},
  {id:"codes",name:"Cryptography",branch:"spy",cost:100,time:7,req:["intel"],desc:"Faster research slightly",fx:{research:1.06},x:9,y:1},
  {id:"agents",name:"Secret Service",branch:"spy",cost:130,time:8,req:["intel"],desc:"Relations recover faster",fx:{},x:9,y:2},
  // Diplomacy
  {id:"foreign",name:"Foreign Office",branch:"dip",cost:45,time:4,req:[],desc:"Diplomacy recovers faster",fx:{},x:10,y:0},
  {id:"embassy",name:"Embassy Network",branch:"dip",cost:75,time:6,req:["foreign"],desc:"Alliances are easier to keep",fx:{},x:10,y:1},
  {id:"intl",name:"International Law",branch:"dip",cost:110,time:7,req:["embassy"],desc:"+25% Congress vote weight",fx:{vote:1.25},x:10,y:2},
  {id:"tradepacttech",name:"Commercial Treaties",branch:"dip",cost:90,time:6,req:["embassy","ftrade"],desc:"Trade pacts and tariffs work better",fx:{trade:1.25},x:10,y:3},
  {id:"hegemony",name:"Hegemony",branch:"dip",cost:170,time:10,req:["intl","staff"],desc:"+25% tribute, faster annexation",fx:{tribute:1.25,annex:1},x:10,y:4},
  // Nuclear
  {id:"nukeprog",name:"Nuclear Program",branch:"nuke",cost:260,time:18,req:["mech","markets"],desc:"Unlocks nuclear weapons",fx:{nuke:1},x:11,y:0},
  {id:"fission",name:"Fission Weapons",branch:"nuke",cost:200,time:14,req:["nukeprog"],desc:"Stockpile warheads faster",fx:{nuke:1},x:11,y:1},
  {id:"delivery",name:"Delivery Systems",branch:"nuke",cost:220,time:14,req:["nukeprog","jet"],desc:"More reliable nuclear strikes",fx:{},x:11,y:2}
];
const TECH_BRANCH2={
  eco:"Economy",ind:"Industry",doc:"Doctrine",inft:"Infantry",armb:"Armor",artb:"Artillery",
  airb:"Air",navy:"Navy",med:"Medicine",spy:"Intel",dip:"Diplomacy",nuke:"Nuclear"
};
const TECH_COL_X={eco:0,ind:1,doc:2,inft:3,armb:4,artb:5,airb:6,navy:7,med:8,spy:9,dip:10,nuke:11};

function installTechs(){
  if(typeof TECHS!=="undefined"){ TECHS.length=0; for(const t of TECHS2) TECHS.push(t); }
  if(typeof TECH_BRANCH!=="undefined"){
    for(const k of Object.keys(TECH_BRANCH)) delete TECH_BRANCH[k];
    Object.assign(TECH_BRANCH, TECH_BRANCH2);
  }
  if(typeof UTYPE!=="undefined"){
    for(const k of Object.keys(UTYPE)) delete UTYPE[k];
    for(const [k,v] of Object.entries(UTYPE_NEW)) UTYPE[k]={name:v.name,sym:v.sym,short:v.sym,emoji:v.emoji};
    UTYPE.inf={name:"Riflemen",sym:"R",short:"R",emoji:"🪖"};
  }
}

function researchSlots(n){ return 1+(hasTech(n,"computers")?1:0); }
function researchSpeed(n){
  const res=(n.budget&&n.budget.res||0)/100;
  return (0.55+res*0.9)*techMul(n,"research",1);
}
function techById(id){ return TECHS.find(t=>t.id===id); }

function queueResearch(n,id,silent){
  const t=techById(id); if(!t||!n||hasTech(n,id))return false;
  if(!techAvail(n,t) && !(n.rq||[]).some(s=>s.id===id) && !(n.rqueue||[]).includes(id)){
    // allow queueing if prereqs are already queued or researched
    const ok=(t.req||[]).every(r=>hasTech(n,r)||(n.rq||[]).some(s=>s.id===r)||(n.rqueue||[]).includes(r));
    if(!ok)return false;
  }
  if(!n.rq)n.rq=[]; if(!n.rqueue)n.rqueue=[];
  if(n.rq.some(s=>s.id===id)||n.rqueue.includes(id))return false;
  const slot=researchSlots(n);
  if(n.rq.length<slot) n.rq.push({id,prog:0,need:t.time});
  else n.rqueue.push(id);
  if(n.id===state.player&&!silent){log("ev","Queued research: "+t.name+"."); feedback("Queued research: "+t.name+".","good",false);}
  return true;
}
function finishResearch(n,id,silent){
  const t=techById(id); if(!t||!n||hasTech(n,id))return false;
  if(!n.techs)n.techs={}; n.techs[id]=true;
  if(typeof refreshCombatTech==="function") refreshCombatTech(n);
  if(t.fx&&t.fx.nuke){n.nukeArmed=true; n.nukes=Math.max(n.nukes||0,1); if(n.id===state.player){log("ev",n.name+" has developed nuclear weapons."); unlockAch("nukes");}}
  if(n.id===state.player){log("ev",n.name+" finished "+t.name+"."); if(Object.keys(n.techs).length>=10)unlockAch("scholar"); if(!silent) notify("Researched "+t.name+".","good","important");}
  return true;
}
function tickResearch(n){
  if(!n||!n.alive)return;
  if(!n.rq)n.rq=[]; if(!n.rqueue)n.rqueue=[];
  const slot=researchSlots(n);
  while(n.rq.length<slot && n.rqueue.length){
    const id=n.rqueue.shift(); const t=techById(id);
    if(t&&!hasTech(n,id)) n.rq.push({id,prog:0,need:t.time});
  }
  const speed=researchSpeed(n);
  for(const s of n.rq){
    const t=techById(s.id); if(!t)continue;
    const monthly=Math.max(4, (t.cost||40)/Math.max(1,t.time));
    const spend=Math.min(n.rp||0, monthly*speed);
    if(spend<=0) continue;
    n.rp-=spend;
    s.prog += (spend/monthly);
  }
  const done=n.rq.filter(s=>s.prog>=s.need-1e-6);
  n.rq=n.rq.filter(s=>s.prog<s.need-1e-6);
  for(const s of done) finishResearch(n,s.id,n.id!==state.player);
  while(n.rq.length<slot && n.rqueue.length){
    const id=n.rqueue.shift(); const t=techById(id);
    if(t&&!hasTech(n,id)) n.rq.push({id,prog:0,need:t.time});
  }
}

/* ---- Economy: tax, tariffs, conscription, debt ---- */
function ensureEcon(n){
  if(!n)return;
  if(n.tax==null)n.tax=20;
  if(n.conscript==null)n.conscript=1;
  if(!n.tariffs)n.tariffs={};
  if(n.debt==null)n.debt=0;
  if(n.manpower==null)n.manpower=Math.max(2000,(n.pop||0)*0.0035);
  if(!n.rq)n.rq=[]; if(!n.rqueue)n.rqueue=[]; if(!n.trainQ)n.trainQ=[];
  if(!n.ships)n.ships={};
  if(n.stability==null)n.stability=70;
  if(!n.milAccess)n.milAccess=[];
  if(n.bombCD==null)n.bombCD=0;
  if(n.missileCD==null)n.missileCD=0;
}
function taxIncomeMul(n){
  const t=n.tax==null?20:n.tax;
  return 0.72+t/100*1.4; // 20% => 1.00
}
function conscriptMul(n){
  const c=n.conscript==null?1:n.conscript;
  return [0.72,1,1.32,1.7][clamp(c,0,3)];
}
function tariffRate(from,to){
  const a=nations[from]; if(!a)return 0;
  if(a.trade>0 && (typeof rel==="function"?rel(from,to):0)>=0) return Math.min(a.tariffs&&a.tariffs[to]||0, 2);
  if(a.tariffs&&a.tariffs[to]!=null) return a.tariffs[to];
  return 0;
}
function setTariff(from,to,rate){
  const a=nations[from], b=nations[to]; if(!a||!b)return;
  ensureEcon(a);
  a.tariffs[to]=clamp(rate,0,40);
  // relations: raising tariffs annoys, cutting them helps
  if(typeof addRel==="function"){
    if(rate>=20) addRel(from,to,-6);
    else if(rate<=0) addRel(from,to,3);
  }
  if(from===state.player) feedback("Tariff on "+b.name+": "+Math.round(rate)+"%.","good",false);
}
function offerTradePact(from,to){
  const a=nations[from], b=nations[to]; if(!a||!b)return false;
  a.trade=Math.max(a.trade||0,18); b.trade=Math.max(b.trade||0,18);
  ensureEcon(a); ensureEcon(b);
  a.tariffs[to]=0; b.tariffs[from]=0;
  if(typeof addRel==="function") addRel(from,to,8);
  if(from===state.player) log("ally",a.name+" signs a trade pact with "+b.name+".");
  return true;
}
function tradePartners(n){
  const out=[];
  const neigh=typeof neighNats==="function"?neighNats(n.id):[];
  const set=new Set(neigh);
  if(typeof hasPort==="function"&&hasPort(n)){
    for(const o of nations){
      if(!o.alive||o.id===n.id)continue;
      if(hasPort(o)&& (rel(n.id,o.id)>-20)) set.add(o.id);
    }
  }
  for(const id of set){ const o=nations[id]; if(o&&o.alive) out.push(o); }
  return out;
}
function applyTaxTariff(n,income,preview){
  ensureEcon(n);
  income*=taxIncomeMul(n);
  // modest bilateral trade & tariff revenue
  let tariffRev=0, tariffHit=0, tradeBonus=0;
  const parts=tradePartners(n);
  const cap=Math.min(parts.length,12);
  for(let i=0;i<cap;i++){
    const o=parts[i];
    const flow=Math.pow(Math.max(1,n.gdp)*Math.max(1,o.gdp),0.22)*0.09*techMul(n,"trade",1);
    const mine=tariffRate(n.id,o.id)/100;
    const theirs=tariffRate(o.id,n.id)/100;
    tradeBonus+=flow*(1-theirs)*0.55;
    tariffRev+=flow*mine*0.7;
    tariffHit+=flow*theirs*0.45;
    if(mine>=0.25&&theirs>=0.25&&state.tick%5===0&&typeof addRel==="function") addRel(n.id,o.id,-1);
  }
  n._tariffRev=tariffRev; n._tariffHit=tariffHit; n._tradeBonus=tradeBonus;
  income+=tradeBonus+tariffRev-tariffHit;
  // conscription slightly hurts output at higher levels
  const c=n.conscript||1;
  if(c>=2) income*=c===3?0.92:0.97;
  // high tax unrest
  const unrestMul=techMul(n,"unrest",1);
  if(!preview){
    if((n.tax||20)>34 && Math.random()<0.04*(((n.tax||20)-34)/10)*unrestMul){
      n.revolt=Math.max(n.revolt||0,4);
      n.stability=Math.max(20,(n.stability||70)-4);
      if(n.id===state.player) notify("High taxes are stirring unrest.","war","info");
    } else {
      n.stability=clamp((n.stability||70)+((n.tax||20)<=22?0.3:-((n.tax||20)-22)*0.08),15,100);
    }
  }
  return Math.max(0,income);
}
function tickManpower(n,income){
  ensureEcon(n);
  const mil=(n.budget.mil||0)/100;
  const cap=n.pop*(0.004+((n.tech||1)*0.0006))*techMul(n,"maxA",1)*conscriptMul(n)*(state.congress.armsLimit>0?0.85:1);
  n.mpCap=cap;
  // Military slider is a manpower / training-budget cap — it does not raise free troops.
  const grow=n.pop*0.00011*conscriptMul(n)*(0.55+mil*0.9);
  n.manpower=Math.min(cap, Math.max(0,(n.manpower||0)+grow));
  n._reinforceCost=0;
  if(typeof recountArmy==="function") recountArmy(n);
}

function canBuildTypeNew(n,t){
  t=normType(t);
  if(t==="rifle")return true;
  if(t==="sniper")return hasTech(n,"snipertech");
  if(t==="medic")return hasTech(n,"fieldmed");
  if(t==="eng")return hasTech(n,"industry")||hasTech(n,"staff")||hasTech(n,"infra");
  if(t==="mg")return hasTech(n,"mgtech");
  if(t==="art")return hasTech(n,"artillery")||hasTech(n,"staff");
  if(t==="arm")return hasTech(n,"mech");
  if(t==="at")return hasTech(n,"atguns");
  if(t==="aa")return hasTech(n,"radar")||hasTech(n,"airforce");
  if(t==="air")return hasTech(n,"airforce")||hasTech(n,"navalair")||hasTech(n,"staff");
  if(t==="bomb")return hasTech(n,"bombers");
  if(t==="sf")return hasTech(n,"specialforcestech");
  if(t==="para")return hasTech(n,"airborne");
  if(t==="marine")return true;
  if(SHIP_TYPES[t]) return hasTech(n, SHIP_TYPES[t].need);
  return false;
}
function typeModNew(a,d){
  a=normType(a); d=normType(d);
  if(a==="arm"&&d==="rifle")return 1.28;
  if(a==="arm"&&d==="art")return 0.8;
  if(a==="arm"&&d==="at")return 0.7;
  if(a==="art"&&d==="arm")return 1.2;
  if(a==="art"&&d==="rifle")return 1.12;
  if(a==="art"&&d==="mg")return 1.15;
  if(a==="at"&&d==="arm")return 1.45;
  if(a==="mg"&&d==="rifle")return 1.25;
  if(a==="mg"&&(d==="arm"||d==="art"))return 0.8;
  if(a==="sniper"&&(d==="rifle"||d==="medic"||d==="mg"))return 1.3;
  if(a==="sniper"&&d==="arm")return 0.7;
  if(a==="sf"&&(d==="rifle"||d==="mg"))return 1.22;
  if(a==="rifle"&&d==="arm")return 0.85;
  if(a==="rifle"&&d==="art")return 0.95;
  if(a==="aa"&&(d==="air"||d==="bomb"))return 1.5;
  if(a==="air"&&d==="bomb")return 1.2;
  if(a==="bomb"&&(d==="rifle"||d==="mg"||d==="art"))return 1.15;
  return 1;
}

function buyUnit(n,type,pid,silent){
  if(!n||!n.alive)return false;
  ensureEcon(n);
  type=normType(type);
  if(SHIP_TYPES[type]) return buyShip(n,type,silent);
  if(!canBuildTypeNew(n,type)){ if(n.id===state.player&&!silent) feedback("Research the required technology first.","war",true); return false; }
  const def=unitKind(type);
  const cost=def.cost*techMul(n,"recruit",1);
  const mp=def.mp;
  if(n.money<cost){ if(n.id===state.player&&!silent) feedback("Need "+fmt(cost)+" cr to raise "+def.name+".","war",true); return false; }
  if((n.manpower||0)<mp){ if(n.id===state.player&&!silent) feedback("Need "+fmt(mp)+" manpower for "+def.name+".","war",true); return false; }
  const base=typeof pickBaseFor==="function"?pickBaseFor(n,type,pid):-1;
  if(!base){ if(n.id===state.player&&!silent) feedback((typeof noBaseMessage==="function"?noBaseMessage(n,type):"You need a base to recruit."),"war",true); return false; }
  n.money-=cost; n.manpower-=mp;
  if(!n.trainQ)n.trainQ=[];
  const str=idealDivSize(n)*(def.role==="air"?0.7:1)*(def.atk>1.2?0.85:1);
  const months=Math.max(1, Math.ceil((def.time||2)/baseSpeed(base)));
  n.trainQ.push({type,left:months,pid:base.pid,baseId:base.id,str,name:def.name,cost});
  if(n.id===state.player&&!silent) feedback(def.name+" began training at the "+(base.kind==="nav"?"naval":"military")+" base in "+provinces[base.pid].name+" — "+fmt(cost)+" cr, "+months+" mo.","good",false);
  return true;
}
function buyShip(n,type,silent){
  const def=SHIP_TYPES[type]; if(!def)return false;
  if(!canBuildTypeNew(n,type)){ if(n.id===state.player&&!silent) feedback("Research the required naval technology first.","war",true); return false; }
  const base=typeof pickBaseFor==="function"?pickBaseFor(n,type,-1):null;
  if(!base){ if(n.id===state.player&&!silent) feedback("Ships can only be built at a Naval Base. Found one on a coast you own.","war",true); return false; }
  const cost=def.cost*techMul(n,"recruit",1);
  if(n.money<cost){ if(n.id===state.player&&!silent) feedback("Need "+fmt(cost)+" cr to lay down "+def.name+".","war",true); return false; }
  n.money-=cost;
  if(!n.trainQ)n.trainQ=[];
  const months=Math.max(1, Math.ceil((def.time||3)/baseSpeed(base)));
  n.trainQ.push({type,left:months,ship:true,navy:def.navy*techMul(n,"navyBuild",1),name:def.name,baseId:base.id,pid:base.pid,cost});
  if(n.id===state.player&&!silent) feedback(def.name+" laid down at "+provinces[base.pid].name+" — "+fmt(cost)+" cr, "+months+" mo.","good",false);
  return true;
}
function tickTraining(n){
  if(!n||!n.trainQ||!n.trainQ.length)return;
  const keep=[];
  for(const q of n.trainQ){
    const b=typeof baseById==="function"?baseById(q.baseId):null;
    if(q.baseId&&!b){
      if(n.id===state.player) notify(q.name+" training cancelled — the base was lost.","war","info");
      continue;
    }
    q.left-=1;
    if(q.left>0){keep.push(q);continue;}
    if(q.ship){
      n.navy=Math.min(navyMax(n),(n.navy||0)+q.navy);
      n.ships=n.ships||{}; n.ships[q.type]=(n.ships[q.type]||0)+1;
      if(n.id===state.player) notify(q.name+" commissioned at "+((b&&provinces[b.pid]&&provinces[b.pid].name)||"your naval base")+".","good","info");
    } else {
      let pid=b&&provinces[b.pid]&&provinces[b.pid].owner===n.id?b.pid:q.pid;
      if(pid==null||!provinces[pid]||provinces[pid].owner!==n.id){
        const cap=nProvs(n.id).find(p=>p.capital)||nProvs(n.id)[0];
        pid=cap?cap.id:null;
      }
      if(pid!=null) spawnUnit(n.id,pid,q.str,q.type);
      if(n.id===state.player) notify(q.name+" reported for duty in "+(pid!=null&&provinces[pid]?provinces[pid].name:"your territory")+".","good","info");
    }
  }
  n.trainQ=keep;
  if(typeof recountArmy==="function") recountArmy(n);
}
function aiRecruit(n){
  if(!n||n.id===state.player||!n.alive)return;
  ensureEcon(n);
  if(state.tick%3!==(n.id%3))return;
  if((n.trainQ||[]).length>=(n.wars.length?2:1))return;
  if((n.money||0)<240||(n.manpower||0)<5000)return;
  const have=unitsOf(n.id).length;
  if(n.baseUnits==null) n.baseUnits=have;
  const want=Math.min(22,(n.baseUnits||have)+(n.wars.length?3:1));
  if(have>=want)return;
  if(!n.wars.length && Math.random()>0.25)return;
  const cap=want; // keep later have<want check
  const counts={};
  for(const u of unitsOf(n.id)) counts[normType(u.type)]=(counts[normType(u.type)]||0)+1;
  const picks=[];
  if(have<want) picks.push("rifle");
  if(canBuildTypeNew(n,"medic")&&(counts.medic||0)<Math.max(1,have/6)) picks.push("medic");
  if(canBuildTypeNew(n,"art")&&(counts.art||0)<Math.max(1,have/5)) picks.push("art");
  if(canBuildTypeNew(n,"arm")&&n.personality!=="peaceful"&&(counts.arm||0)<Math.max(1,have/6)) picks.push("arm");
  if(canBuildTypeNew(n,"sniper")&&(counts.sniper||0)<2) picks.push("sniper");
  if(canBuildTypeNew(n,"mg")&&(counts.mg||0)<Math.max(1,have/6)) picks.push("mg");
  if(canBuildTypeNew(n,"eng")&&(counts.eng||0)<2) picks.push("eng");
  if(typeof basesOf==="function"&&basesOf(n.id,"nav",false).length&&n.money>500&&canBuildTypeNew(n,"dd")&&Math.random()<0.25) picks.push("dd");
  if(typeof basesOf==="function"&&basesOf(n.id,"nav",false).length&&(counts.marine||0)<2&&Math.random()<0.18) picks.push("marine");
  if(!picks.length){ if(have<want) picks.push("rifle"); else return; }
  const t=picks[Math.floor(Math.random()*picks.length)];
  buyUnit(n,t,-1,true);
}
function forceBreakdown(n){
  const m={};
  for(const u of unitsOf(n.id)){
    const k=normType(u.type), def=unitKind(k);
    if(!m[k])m[k]={name:def.name,emoji:def.emoji,n:0,str:0};
    m[k].n++; m[k].str+=u.str;
  }
  return Object.values(m).sort((a,b)=>b.str-a.str);
}

/* ---- Shop + nation economy UI ---- */
function renderShop(box){
  const n=state.player>=0?nations[state.player]:null;
  if(!n){box.innerHTML=`<div class="empty">Start a game to raise units.</div>`;return;}
  ensureEcon(n);
  if(typeof ensureBases==="function") ensureBases();
  const milBases=typeof basesOf==="function"?basesOf(n.id,"mil",true):[];
  const navBases=typeof basesOf==="function"?basesOf(n.id,"nav",true):[];
  const readyMil=typeof basesOf==="function"?basesOf(n.id,"mil",false):[];
  const readyNav=typeof basesOf==="function"?basesOf(n.id,"nav",false):[];
  let html=`<div class="head"><div class="flag" style="background:${n.color}"></div><div><h2>Recruitment</h2><div class="sub">Treasury ${fmt(n.money)} cr · Manpower ${fmt(n.manpower||0)} / ${fmt(n.mpCap||0)}</div></div></div>`;
  html+=`<div class="small" style="margin-bottom:6px">Everything is purchased with treasury money. Land and air units train only at Military Bases; ships and Marines only at Naval Bases. New formations spawn at the base you pick. The Manpower slider refills your manpower pool — it does not raise a free army.</div>`;

  html+=`<div class="st">Your bases</div>`;
  const list=[...milBases,...navBases];
  if(!list.length) html+=`<div class="empty">No bases. Select one of your provinces and found a Military or Naval Base (coastal).</div>`;
  for(const b of list){
    const p=provinces[b.pid];
    const busy=typeof trainingAt==="function"?trainingAt(b.id):0;
    const slots=baseSlots(b);
    const busyTxt=(b.buildLeft||0)>0&&!b.pendingLevel?("building, "+b.buildLeft+" mo"):((b.buildLeft||0)>0?("upgrading to L"+b.pendingLevel+", "+b.buildLeft+" mo"):(busy+"/"+slots+" slots"));
    const upErr=typeof canUpgradeBase==="function"?canUpgradeBase(b):null;
    const upCost=baseUpgradeCost(b.level);
    html+=`<div class="item"><span>${b.kind==="nav"?"⚓ Naval":"★ Military"} L${b.level} · ${p?p.name:"?"}</span><span class="small">${busyTxt} · upkeep ${fmt(baseUpkeepOf(b))}/mo</span></div>`;
    if((b.level||1)<3 && !((b.buildLeft||0)>0&&!b.pendingLevel)){
      html+=`<div class="row"><button class="btn ${upErr?"lock":""}" data-up="${b.id}" ${upErr?"disabled":""}>Upgrade to L${(b.level||1)+1} — ${fmt(upCost)} cr${upErr?" ("+upErr+")":""}</button></div>`;
    }
  }
  const sel=state.selectedProv>=0?provinces[state.selectedProv]:null;
  if(sel&&sel.owner===n.id){
    const milErr=canPlaceBase(n.id,sel.id,"mil");
    const navErr=canPlaceBase(n.id,sel.id,"nav");
    html+=`<div class="small">Selected: ${sel.name}${sel.coastal?" (coastal)":""}</div>`;
    html+=`<div class="row"><button class="btn ${milErr?"lock":"gold"}" id="shopMilB" ${milErr?"disabled":""}>Build Military Base — ${fmt(baseFoundCost("mil"))} cr${milErr?" · "+milErr:""}</button></div>`;
    html+=`<div class="row"><button class="btn ${navErr?"lock":""}" id="shopNavB" ${navErr?"disabled":""}>Build Naval Base — ${fmt(baseFoundCost("nav"))} cr${navErr?" · "+navErr:""}</button></div>`;
  } else {
    html+=`<div class="small">Select one of your provinces on the map to found or upgrade a base, or to choose where a new unit will train.</div>`;
  }

  if((n.trainQ||[]).length){
    html+=`<div class="st">In training</div>`;
    for(const q of n.trainQ){
      const need=unitKind(q.type).time||SHIP_TYPES[q.type]&&SHIP_TYPES[q.type].time||q.left;
      const pct=clamp(1-q.left/Math.max(1,need),0,1)*100;
      const where=q.pid!=null&&provinces[q.pid]?provinces[q.pid].name:"";
      html+=`<div class="small">${q.name}${q.cost?" · "+fmt(q.cost)+" cr":""}${where?" · "+where:""} · ${Math.max(0,Math.ceil(q.left))} mo left</div><div class="qbar"><i style="width:${pct}%"></i></div>`;
    }
  }

  function shopCard(id,d,naval){
    const cost=(d.cost||0)*techMul(n,"recruit",1);
    const okTech=canBuildTypeNew(n,id);
    const aff=n.money>=cost && (d.mp==null||(n.manpower||0)>=d.mp);
    const bases=naval?readyNav:readyMil;
    const base=typeof pickBaseFor==="function"?pickBaseFor(n,id,state.selectedProv):-null;
    const hasBase=!!base;
    const ok=okTech&&aff&&hasBase;
    const price=fmt(cost)+" cr"+(d.mp!=null?" · "+fmt(d.mp)+" MP":"")+(d.time!=null?" · "+d.time+" mo":"")+(d.navy?(" · +"+d.navy+" ships"):"");
    let why=price;
    if(!okTech) why="Requires technology — "+price;
    else if(!hasBase) why=(naval?"Need a Naval Base — ":"Need a Military Base — ")+price;
    else if(!aff) why="Can't afford — "+price;
    const cls=ok?"shopcard":"shopcard lock";
    return `<button class="${cls}" data-buy="${id}" ${ok?"":"disabled"}><div class="ic">${d.emoji||""} ${d.sym||""}</div><b>${d.name}</b><div class="meta ${ok?"go":""}">${why}</div></button>`;
  }
  html+=`<div class="st">Land & air (Military Bases)</div><div class="shopgrid">`;
  for(const [id,d] of Object.entries(UTYPE_NEW)){
    if(id==="marine")continue;
    html+=shopCard(id,d,false);
  }
  html+=`</div>`;
  html+=`<div class="st">Marines & ships (Naval Bases)</div><div class="shopgrid">`;
  if(UTYPE_NEW.marine) html+=shopCard("marine",UTYPE_NEW.marine,true);
  for(const [id,d] of Object.entries(SHIP_TYPES)){
    html+=shopCard(id,d,true);
  }
  html+=`</div>`;
  const bd=forceBreakdown(n);
  html+=`<div class="st">Fielded forces</div>`;
  if(!bd.length) html+=`<div class="empty">No formations in the field. Buy them above.</div>`;
  else {
    html+=`<div class="forcelist">`;
    for(const r of bd) html+=`<div><span>${r.emoji} ${r.name} ×${r.n}</span><span>${fmt(r.str)}</span></div>`;
    html+=`</div>`;
  }
  box.innerHTML=html;
  box.querySelectorAll("[data-buy]").forEach(b=>b.onclick=()=>{
    const pid=state.selectedProv>=0&&provinces[state.selectedProv]&&provinces[state.selectedProv].owner===n.id?state.selectedProv:-1;
    if(buyUnit(n,b.dataset.buy,pid)) renderShop(box);
  });
  box.querySelectorAll("[data-up]").forEach(b=>b.onclick=()=>{
    if(upgradeBase(+b.dataset.up)) renderShop(box);
  });
  const mb=$("shopMilB"); if(mb) mb.onclick=()=>{ if(sel) placeBase(n.id,sel.id,"mil"); renderShop(box); renderActionBar(); };
  const nb=$("shopNavB"); if(nb) nb.onclick=()=>{ if(sel) placeBase(n.id,sel.id,"nav"); renderShop(box); renderActionBar(); };
}

function techTreeLayout(){
  const colW=168, rowH=78, padX=36, padY=70;
  const pos={};
  for(const t of TECHS){
    const col=TECH_COL_X[t.branch]||0;
    pos[t.id]={x:padX+col*colW, y:padY+(t.y||0)*rowH, t};
  }
  return {pos,w:padX+12*colW+40,h:padY+8*rowH+40,colW,rowH,padX,padY};
}
let _techCam={x:20,y:20,s:1,drag:false,lx:0,ly:0};
function renderTechTree(box){
  const n=state.player>=0?nations[state.player]:null;
  if(!n){box.innerHTML=`<div class="empty">Start a game to research technologies.</div>`;return;}
  ensureEcon(n);
  let html=`<div class="head"><div class="flag" style="background:${n.color}"></div><div><h2>Research</h2><div class="sub"><span id="rpLab">${fmt(n.rp||0)} RP</span> · ${researchSlots(n)} lab${researchSlots(n)>1?"s":""} · speed ${(researchSpeed(n)*100).toFixed(0)}%</div></div></div>`;
  html+=`<div class="small">Research is queued and takes months. Click a node to add it to a lab. Drag the tree, scroll to zoom.</div>`;
  if((n.rq||[]).length||(n.rqueue||[]).length){
    html+=`<div class="st">Labs & queue</div>`;
    for(const s of (n.rq||[])){
      const t=techById(s.id); if(!t)continue;
      const pct=clamp(s.prog/Math.max(0.01,s.need),0,1)*100;
      html+=`<div class="small"><b>${t.name}</b> · ${s.prog.toFixed(1)} / ${t.time} mo</div><div class="qbar"><i style="width:${pct}%"></i></div>`;
    }
    if((n.rqueue||[]).length) html+=`<div class="small">Queued: ${n.rqueue.map(id=>{const t=techById(id);return t?t.name:id;}).join(" → ")}</div>`;
  }
  html+=`<div id="techWrap"><canvas id="techCvs"></canvas></div>`;
  html+=`<div id="techHud"><span>Scroll to zoom · drag to pan · click to queue</span><span>${Object.keys(n.techs||{}).length} / ${TECHS.length} complete</span></div>`;
  box.innerHTML=html;
  paintTechTree(n);
  const wrap=$("techWrap"), cv=$("techCvs");
  if(!wrap||!cv)return;
  wrap.onmousedown=e=>{_techCam.drag=true;_techCam.lx=e.clientX;_techCam.ly=e.clientY;wrap.style.cursor="grabbing";};
  window.addEventListener("mouseup",()=>{_techCam.drag=false; if(wrap)wrap.style.cursor="grab";},{once:false});
  wrap.onmousemove=e=>{
    if(!_techCam.drag)return;
    _techCam.x+=e.clientX-_techCam.lx; _techCam.y+=e.clientY-_techCam.ly;
    _techCam.lx=e.clientX; _techCam.ly=e.clientY; paintTechTree(n);
  };
  wrap.onwheel=e=>{
    e.preventDefault();
    const r=wrap.getBoundingClientRect();
    const xs=e.clientX-r.left, ys=e.clientY-r.top;
    const old=_techCam.s;
    _techCam.s=clamp(_techCam.s*(e.deltaY<0?1.1:1/1.1),0.45,1.8);
    const k=_techCam.s/old;
    _techCam.x=xs-(xs-_techCam.x)*k; _techCam.y=ys-(ys-_techCam.y)*k;
    paintTechTree(n);
  };
  cv.onclick=e=>{
    if(_techCam.drag)return;
    const r=cv.getBoundingClientRect();
    const x=(e.clientX-r.left-_techCam.x)/_techCam.s, y=(e.clientY-r.top-_techCam.y)/_techCam.s;
    const L=techTreeLayout();
    let hit=null;
    for(const t of TECHS){
      const p=L.pos[t.id]; if(!p)continue;
      if(x>=p.x&&x<=p.x+148&&y>=p.y&&y<=p.y+62) hit=t;
    }
    if(hit){
      if(hasTech(n,hit.id)) return;
      if(queueResearch(n,hit.id)) renderTechTree(box);
    }
  };
}
function paintTechTree(n){
  const cv=$("techCvs"), wrap=$("techWrap"); if(!cv||!wrap)return;
  const dpr=Math.min(2,window.devicePixelRatio||1);
  const w=wrap.clientWidth, h=wrap.clientHeight;
  cv.width=w*dpr; cv.height=h*dpr; cv.style.width=w+"px"; cv.style.height=h+"px";
  const c=cv.getContext("2d");
  c.setTransform(dpr,0,0,dpr,0,0);
  c.clearRect(0,0,w,h);
  c.fillStyle="#0b1522"; c.fillRect(0,0,w,h);
  const L=techTreeLayout();
  c.save(); c.translate(_techCam.x,_techCam.y); c.scale(_techCam.s,_techCam.s);
  // column headers
  c.font="700 11px Segoe UI,sans-serif"; c.fillStyle="#b8893a"; c.textAlign="left";
  for(const [br,name] of Object.entries(TECH_BRANCH2)){
    const col=TECH_COL_X[br], x=L.padX+col*L.colW;
    c.fillText(name,x,L.padY-28);
  }
  // prereq lines
  c.lineWidth=1.4; c.strokeStyle="rgba(90,130,170,0.45)";
  for(const t of TECHS){
    const p=L.pos[t.id]; if(!p)continue;
    for(const r of (t.req||[])){
      const q=L.pos[r]; if(!q)continue;
      c.beginPath();
      c.moveTo(q.x+74,q.y+62);
      c.lineTo(p.x+74,p.y);
      c.stroke();
    }
  }
  for(const t of TECHS){
    const p=L.pos[t.id]; if(!p)continue;
    const on=hasTech(n,t.id);
    const queued=(n.rq||[]).some(s=>s.id===t.id)||(n.rqueue||[]).includes(t.id);
    const av=on?false:((t.req||[]).every(r=>hasTech(n,r)||(n.rq||[]).some(s=>s.id===r)||(n.rqueue||[]).includes(r)));
    c.fillStyle=on?"#153326":queued?"#3a2e16":av?"#172438":"#101824";
    c.strokeStyle=on?"#2a8c5c":queued?"#e0b25a":av?"#5cb0e8":"#2a3b55";
    c.lineWidth=on||queued?2:1;
    if(c.roundRect){ c.beginPath(); c.roundRect(p.x,p.y,148,62,7); c.fill(); c.stroke(); }
    else { c.fillRect(p.x,p.y,148,62); c.strokeRect(p.x,p.y,148,62); }
    c.fillStyle="#e8eef7"; c.font="700 11.5px Segoe UI,sans-serif"; c.textAlign="left";
    c.fillText(t.name,p.x+8,p.y+18);
    c.fillStyle=on?"#4ecf8a":"#e0b25a"; c.font="600 10px Segoe UI,sans-serif";
    const slot=(n.rq||[]).find(s=>s.id===t.id);
    const label=on?"Complete":slot?`${slot.prog.toFixed(1)} / ${t.time} mo`:queued?"Queued":`${t.time} mo · ${t.cost} RP`;
    c.fillText(label,p.x+8,p.y+34);
    c.fillStyle="#8b9bb4"; c.font="500 9.5px Segoe UI,sans-serif";
    const desc=t.desc.length>28?t.desc.slice(0,28)+"…":t.desc;
    c.fillText(desc,p.x+8,p.y+50);
    if(slot){
      c.fillStyle="rgba(224,178,90,0.85)";
      c.fillRect(p.x+8,p.y+56,132*clamp(slot.prog/Math.max(0.01,slot.need),0,1),3);
    }
  }
  c.restore();
}

/* ---- Globe ---- */
const globe={lon:-90,lat:22,r:0,tr:0,tlat:22,tlon:-90,dirty:true,cache:null,sun:{x:0.45,y:0.35,z:0.82}};
function lonlat(wx,wy){return {lon:(wx/20-180)*Math.PI/180, lat:(90-wy/20)*Math.PI/180};}
function globeProject(wx,wy){
  const {lon:l0,lat:b0,r}=globe;
  const {cssW:w,cssH:h}=view;
  const {lon,lat}=lonlat(wx,wy);
  const dlon=lon-l0*Math.PI/180, b=lat, b1=b0*Math.PI/180;
  const x=Math.cos(b)*Math.sin(dlon);
  const y=Math.cos(b1)*Math.sin(b)-Math.sin(b1)*Math.cos(b)*Math.cos(dlon);
  const z=Math.sin(b1)*Math.sin(b)+Math.cos(b1)*Math.cos(b)*Math.cos(dlon);
  const cx=w/2, cy=h/2+4;
  return {x:cx+r*x, y:cy-r*y, z, vis:z>-0.02, nx:x, ny:y, nz:z};
}
function globeLookAt(wx,wy,smooth){
  const ll=lonlat(wx,wy);
  globe.tlon=ll.lon*180/Math.PI; globe.tlat=clamp(ll.lat*180/Math.PI,-80,80);
  if(!smooth){globe.lon=globe.tlon;globe.lat=globe.tlat;}
  globe.dirty=true;
}
function globeFit(){
  const {cssW:w,cssH:h}=view;
  globe.tr=Math.min(w,h)*0.46;
  if(!globe.r) globe.r=globe.tr;
  globe.dirty=true;
}
function tickGlobe(dt){
  if(!state.globeOn)return;
  if(!globe.r) globeFit();
  const k=1-Math.pow(0.0008, Math.max(8,dt)/180);
  let dlon=globe.tlon-globe.lon; if(dlon>180)dlon-=360; if(dlon<-180)dlon+=360;
  const dlat=globe.tlat-globe.lat, dr=globe.tr-globe.r;
  if(Math.abs(dlon)>0.02||Math.abs(dlat)>0.02||Math.abs(dr)>0.3){
    globe.lon+=dlon*k; globe.lat+=dlat*k; globe.r+=dr*k;
    if(globe.lon>180)globe.lon-=360; if(globe.lon<-180)globe.lon+=360;
    globe.dirty=true;
  } else { globe.lon=globe.tlon; globe.lat=globe.tlat; globe.r=globe.tr; }
}
function globeLight(p){
  const s=globe.sun;
  const lit=0.38+0.75*Math.max(0, p.nx*s.x+p.ny*s.y+p.nz*s.z);
  return clamp(lit,0.22,1.18);
}
function prepareGlobe(){
  for(const p of provinces){
    if(p._ll)continue;
    p._ll={rings:(p.rings||[]).map(r=>r.map(pt=>lonlat(pt.x,pt.y))), holes:(p.holes||[]).map(r=>r.map(pt=>lonlat(pt.x,pt.y)))};
  }
}
function projectRingLL(ring, outPath, close){
  let started=false, visible=0, hidden=0;
  const {lon:l0,lat:b0,r}=globe;
  const {cssW:w,cssH:h}=view;
  const cx=w/2, cy=h/2+4;
  const b1=b0*Math.PI/180, l0r=l0*Math.PI/180;
  for(const pt of ring){
    const dlon=pt.lon-l0r, b=pt.lat;
    const x=Math.cos(b)*Math.sin(dlon);
    const y=Math.cos(b1)*Math.sin(b)-Math.sin(b1)*Math.cos(b)*Math.cos(dlon);
    const z=Math.sin(b1)*Math.sin(b)+Math.cos(b1)*Math.cos(b)*Math.cos(dlon);
    if(z<-0.02){hidden++; if(started&&close){/* skip back-face verts */} continue;}
    visible++;
    const sx=cx+r*x, sy=cy-r*y;
    if(!started){outPath.moveTo(sx,sy); started=true;}
    else outPath.lineTo(sx,sy);
  }
  if(started&&close) outPath.closePath();
  return visible>2;
}
function buildGlobePaths(){
  prepareGlobe();
  const paths=[];
  for(const p of provinces){
    const c=globeProject(p.cx,p.cy);
    if(!c.vis && c.z<0) { p._gPath=null; p._gVis=false; p._gLit=0; continue; }
    const path=new Path2D();
    let ok=false;
    for(const ring of (p._ll.rings||[])) if(projectRingLL(ring,path,true)) ok=true;
    for(const ring of (p._ll.holes||[])) projectRingLL(ring,path,true);
    p._gPath=ok?path:null; p._gVis=ok; p._gLit=globeLight(c); p._gScr=c;
  }
  globe.dirty=false;
}
function hitProvGlobe(sx,sy){
  if(globe.dirty) buildGlobePaths();
  ctx.setTransform(1,0,0,1,0,0);
  let found=-1, best=1e99;
  for(const p of provinces){
    if(!p._gVis||!p._gPath)continue;
    if(ctx.isPointInPath(p._gPath,sx,sy,"evenodd")){
      const a=Math.max(8, (1-(p._gScr&&p._gScr.z||0))*100);
      if(a<best){best=a;found=p.id;}
    }
  }
  return found;
}
function drawGlobeFrame(){
  const {cssW:w,cssH:h,dpr}=view;
  if(!w)return;
  if(!globe.r) globeFit();
  if(globe.dirty) buildGlobePaths();
  ctx.setTransform(dpr,0,0,dpr,0,0);
  // space
  const bg=ctx.createLinearGradient(0,0,0,h);
  bg.addColorStop(0,"#050814"); bg.addColorStop(1,"#070d17");
  ctx.fillStyle=bg; ctx.fillRect(0,0,w,h);
  const cx=w/2, cy=h/2+4, R=globe.r;
  // atmosphere
  const glow=ctx.createRadialGradient(cx,cy,R*0.92,cx,cy,R*1.16);
  glow.addColorStop(0,"rgba(110,190,255,0)");
  glow.addColorStop(0.55,"rgba(80,170,255,0.08)");
  glow.addColorStop(0.85,"rgba(120,200,255,0.28)");
  glow.addColorStop(1,"rgba(10,20,40,0)");
  ctx.fillStyle=glow; ctx.beginPath(); ctx.arc(cx,cy,R*1.16,0,Math.PI*2); ctx.fill();
  // ocean disc with day lighting
  const ox=cx-R*0.35, oy=cy-R*0.4;
  const oc=ctx.createRadialGradient(ox,oy,R*0.1,cx,cy,R);
  oc.addColorStop(0,"#3a8fb8"); oc.addColorStop(0.35,"#1c5d7e"); oc.addColorStop(0.7,"#0e3a55"); oc.addColorStop(1,"#071e30");
  ctx.fillStyle=oc; ctx.beginPath(); ctx.arc(cx,cy,R,0,Math.PI*2); ctx.fill();
  // terminator shade
  ctx.save(); ctx.beginPath(); ctx.arc(cx,cy,R,0,Math.PI*2); ctx.clip();
  const shade=ctx.createLinearGradient(cx-R,cy,cx+R,cy);
  shade.addColorStop(0,"rgba(0,0,0,0.28)"); shade.addColorStop(0.45,"rgba(0,0,0,0)"); shade.addColorStop(1,"rgba(255,240,210,0.08)");
  ctx.fillStyle=shade; ctx.fillRect(cx-R,cy-R,R*2,R*2);
  // land
  for(const p of provinces){
    if(!p._gVis||!p._gPath)continue;
    const nat=nations[p.owner]; if(!nat)continue;
    const col=hexRgb(displayColor(nat));
    let r=col.r,g=col.g,b=col.b;
    const tt=typeof terrainTint==="function"?terrainTint(p,r,g,b):[r,g,b];
    r=tt[0]; g=tt[1]; b=tt[2];
    const lit=p._gLit||0.8;
    r=clamp(r*lit,0,255); g=clamp(g*lit,0,255); b=clamp(b*lit,0,255);
    if(p.nukeScar){r=lerp(r,40,0.45);g=lerp(g,40,0.45);b=lerp(b,36,0.4);}
    if(p.flash>0){r=lerp(r,255,p.flash*0.55);g=lerp(g,255,p.flash*0.55);b=lerp(b,210,p.flash*0.35);p.flash=Math.max(0,p.flash-0.03);}
    ctx.fillStyle=rgb(r,g,b);
    ctx.fill(p._gPath,"evenodd");
  }
  // borders
  ctx.lineJoin="round";
  for(const p of provinces){
    if(!p._gVis||!p._gPath)continue;
    const nat=nations[p.owner]; if(!nat)continue;
    ctx.strokeStyle=shadeColor(displayColor(nat),0.45);
    ctx.lineWidth=0.7;
    ctx.stroke(p._gPath);
  }
  if(state.player>=0){
    ctx.lineWidth=2.4; ctx.strokeStyle="rgba(236,201,112,0.95)";
    ctx.shadowColor="rgba(236,201,112,0.55)"; ctx.shadowBlur=8;
    for(const p of provinces) if(p.owner===state.player&&p._gVis&&p._gPath) ctx.stroke(p._gPath);
    ctx.shadowBlur=0;
  }
  const hover=state.hover>=0?provinces[state.hover]:null;
  if(hover&&hover._gPath){ctx.lineWidth=2;ctx.strokeStyle="rgba(255,255,255,0.9)";ctx.stroke(hover._gPath);}
  if(state.attackTarget>=0){const tp=provinces[state.attackTarget]; if(tp&&tp._gPath){ctx.lineWidth=3;ctx.strokeStyle="rgba(255,80,60,0.95)";ctx.stroke(tp._gPath);}}
  ctx.restore();
  drawGlobeOverlays();
  drawUnitsGlobe();
  drawParticlesGlobe();
  drawMinimap();
}
function shadeColor(hex,k){
  const c=hexRgb(hex);
  return rgb(c.r*k,c.g*k,c.b*k);
}
function drawGlobeOverlays(){
  const {cssW:w,cssH:h,dpr}=view;
  ctx.setTransform(dpr,0,0,dpr,0,0);
  const tnow=performance.now();
  const pulse=0.5+0.5*Math.sin(tnow/280);
  // fronts
  ctx.lineCap="round";
  for(const p of provinces){
    if(!p._gVis||!p._gScr||!p._gScr.vis)continue;
    for(const j of p.neighbors){
      if(j<=p.id)continue;
      const q=provinces[j]; if(!q||q.owner===p.owner)continue;
      if(!q._gScr||!q._gScr.vis)continue;
      if(!atWar(p.owner,q.owner))continue;
      // front band drawn in combat layer
    }
  }
  // capture bars + invasions
  for(const p of provinces){
    if(!p._gScr||!p._gScr.vis||p._gScr.z<0.2)continue;
    let max=0,who=null;
    for(const k of Object.keys(p.capture||{})) if(p.capture[k]>max){max=p.capture[k];who=+k;}
    if(max>4&&who!=null){
      const bw=18,bh=3.5,x=p._gScr.x,y=p._gScr.y+8;
      ctx.fillStyle="rgba(0,0,0,0.55)"; ctx.fillRect(x-bw/2,y,bw,bh);
      ctx.fillStyle=nations[who]?nations[who].color:"#fff";
      ctx.fillRect(x-bw/2,y,bw*clamp(max/100,0,1),bh);
    }
  }
  if(state.invasions){
    for(const inv of state.invasions){
      const p=provinces[inv.pid]; if(!p||!p._gPath)continue;
      ctx.lineWidth=2.4; ctx.strokeStyle="rgba(80,200,255,0.9)";
      ctx.setLineDash([6,5]); ctx.stroke(p._gPath); ctx.setLineDash([]);
    }
  }
  // labels for visible nations
  ctx.textAlign="center"; ctx.textBaseline="middle";
  const seen=new Set();
  for(const p of provinces){
    if(!p.capital||!p._gScr||!p._gScr.vis||p._gScr.z<0.28)continue;
    const nat=nations[p.owner]; if(!nat||!nat.alive||seen.has(p.owner))continue;
    seen.add(p.owner);
    const sx=p._gScr.x, sy=p._gScr.y;
    if(sx<-40||sy<-20||sx>w+40||sy>h+20)continue;
    const fs=clamp(10+p._gScr.z*4,9,16);
    ctx.font=`700 ${fs}px Georgia,serif`;
    ctx.lineWidth=3; ctx.strokeStyle="rgba(8,12,20,0.55)"; ctx.strokeText(nat.name,sx,sy-8);
    ctx.fillStyle="rgba(255,255,255,0.96)"; ctx.fillText(nat.name,sx,sy-8);
  }
}
function drawUnitsGlobe(){
  const now=performance.now();
  drawCombatLayer(now);
}

function drawParticlesGlobe(){
  if(typeof drawParticles!=="function")return;
  // reuse if particles store world xy; wrap by projecting in a thin override
  if(!state.particles||!state.particles.length)return;
  const {dpr}=view;
  ctx.setTransform(dpr,0,0,dpr,0,0);
  for(const p of state.particles){
    const pr=globeProject(p.x,p.y); if(!pr.vis)continue;
    ctx.globalAlpha=p.life||0.6;
    ctx.fillStyle=p.col||"#ffcc88";
    ctx.beginPath(); ctx.arc(pr.x,pr.y,p.r||2,0,Math.PI*2); ctx.fill();
  }
  ctx.globalAlpha=1;
}
function toggleGlobe(force){
  const on=force==null?!state.globeOn:!!force;
  state.globeOn=on;
  try{localStorage.setItem(VIEWKEY,on?"globe":"flat");}catch(e){}
  const b=$("bGlobe"); if(b){b.classList.toggle("on",on); b.textContent=on?"Flat":"Globe";}
  if(on){
    globeFit();
    if(state.player>=0){
      const cap=nProvs(state.player).find(p=>p.capital)||nProvs(state.player)[0];
      if(cap) globeLookAt(cap.cx,cap.cy,false);
    }
    globe.dirty=true;
  } else {
    if(typeof fitView==="function") fitView();
  }
}

/* ---- Combat hooks for new unit types ---- */
function medicFactor(list){
  const med=list.filter(u=>normType(u.type)==="medic").reduce((s,u)=>s+u.str,0);
  const tot=list.reduce((s,u)=>s+u.str,0)||1;
  return 1-Math.min(0.35, (med/tot)*0.9)*techMul(nations[list[0]?list[0].owner:0]||{techs:{}},"casualty",1);
}
function tickMedicHeal(){
  if(!state.units)return;
  const byP=new Map();
  for(const u of state.units){ if(!byP.has(u.pid))byP.set(u.pid,[]); byP.get(u.pid).push(u); }
  for(const [pid,list] of byP){
    const meds=list.filter(u=>normType(u.type)==="medic"&&u.str>0);
    if(!meds.length)continue;
    const owners=new Set(meds.map(u=>u.owner));
    const power=meds.reduce((s,u)=>s+u.str,0);
    const rate=0.018*Math.min(1.4,power/4000)*techMul(nations[meds[0].owner],"casualty",1);
    for(const u of list){
      if(!owners.has(u.owner)&&!allied(u.owner,meds[0].owner))continue;
      if(normType(u.type)==="medic")continue;
      u.str+=Math.min(idealDivSize(nations[u.owner])*0.04, u.str*rate);
    }
  }
}

/* ---- UI hooks used by patches ---- */
function renderNationExtras(n){
  ensureEcon(n);
  let html=`<div class="st">Policy</div>`;
  html+=`<div class="sl"><label>Tax rate<span id="vtax">${Math.round(n.tax)}%</span></label><input type="range" id="sTax" min="5" max="50" value="${Math.round(n.tax)}"></div>`;
  html+=`<div class="small" id="taxHint">Higher tax raises revenue but slows growth and can cause unrest.</div>`;
  html+=`<div class="sl"><label>Conscription<span id="vcons">${CONS_LABELS[n.conscript||1]}</span></label><input type="range" id="sCons" min="0" max="3" value="${n.conscript||1}"></div>`;
  html+=`<div class="small">Manpower ${fmt(n.manpower||0)} · stability ${Math.round(n.stability||70)}</div>`;
  const bd=forceBreakdown(n);
  html+=`<div class="st">Forces</div><div class="small" id="natUnits">${unitsOf(n.id).length} formations · ${fmt(n.army)} strength</div>`;
  if(bd.length){
    html+=`<div class="forcelist" id="natForces">`;
    for(const r of bd.slice(0,8)) html+=`<div><span>${r.emoji} ${r.name} ×${r.n}</span><span>${fmt(r.str)}</span></div>`;
    html+=`</div>`;
  }
  if((n.trainQ||[]).length) html+=`<div class="small">${n.trainQ.length} unit${n.trainQ.length>1?"s":""} in training</div>`;
  html+=`<div class="row"><button class="btn gold" id="btnShopTab">Open Recruitment</button></div>`;
  html+=`<div class="st">Notifications</div><div class="inotify" id="natNotify"></div>`;
  html+=`<label class="chkrow"><input type="checkbox" id="natAbstain" ${state.autoAbstain?"checked":""}> Auto-abstain in World Congress</label>`;
  html+=`<div class="st">Unit icons</div><div class="inotify" id="natUnitsStyle"></div>`;
  html+=`<div class="small">Realistic: soldier, tank and aircraft silhouettes in your colors. NATO: APP-6 style map symbols.</div>`;
  html+=`<div class="small">Important only: war declared on you, a province lost, a peace offer, finished research, and achievements. Everything else stays in the Chronicle (Log) tab.</div>`;
  return html;
}
function wireNationExtras(n){
  const tax=$("sTax");
  if(tax){
    tax.oninput=()=>{n.tax=+tax.value; const v=$("vtax"); if(v)v.textContent=Math.round(n.tax)+"%";};
    tax.addEventListener("pointerdown",()=>{state.sliding=true;});
  }
  const cons=$("sCons");
  if(cons){
    cons.oninput=()=>{n.conscript=clamp(+cons.value,0,3)|0; const v=$("vcons"); if(v)v.textContent=CONS_LABELS[n.conscript];};
    cons.addEventListener("pointerdown",()=>{state.sliding=true;});
  }
  const sh=$("btnShopTab");
  if(sh)sh.onclick=()=>{state.tab="shop"; document.querySelectorAll("#tabs button").forEach(b=>b.classList.toggle("on",b.dataset.t==="shop")); renderPanel(true);};
  fillNotifyButtons($("natNotify"));
  if(typeof fillUnitStyleButtons==="function") fillUnitStyleButtons($("natUnitsStyle"));
  const na=$("natAbstain");
  if(na) na.onchange=()=>{state.autoAbstain=!!na.checked; saveNotifyPrefs();};
}
function renderDiploTariffs(html, me, n){
  if(!me||!n||me.id===n.id)return html;
  ensureEcon(me);
  const cur=tariffRate(me.id,n.id);
  const theirs=tariffRate(n.id,me.id);
  html+=`<div class="st">Trade & tariffs</div>`;
  html+=`<div class="small">Your tariff on ${n.name}: <b>${Math.round(cur)}%</b> · Theirs: ${Math.round(theirs)}%</div>`;
  html+=`<div class="tarow">`;
  for(const r of [0,10,20,30]) html+=`<button class="btn${cur===r?" gold":""}" data-tar="${r}">${r}%</button>`;
  html+=`</div>`;
  if(!atWar(me.id,n.id)) html+=`<div class="row"><button class="btn blue" id="btnPact">Propose trade pact</button></div>`;
  return html;
}




function unitPowerNew(u,oppType,asAtt){
  const n=nations[u.owner]; if(!n)return 0;
  const kind=unitKind(u.type);
  let v=u.str*Math.max(0.6,n.tech)*techMul(n,"atk",1)*(kind.atk||1);
  if(!asAtt) v*=(kind.def||1);
  if(u.owner===state.player) v*=diffCfg().playerAtk;
  if(kind.role==="air") v*=0.35;
  v*=typeModNew(u.type,oppType||"rifle");
  if(!u.supplied)v*=0.55;
  return Math.max(0,v);
}

function installEra2(){
  installTechs();
  // function overrides
  canBuildType=function(n,t){return canBuildTypeNew(n,t);};
  typeMod=function(a,d){return typeModNew(a,d);};
  unitPower=unitPowerNew;
  const _unlock=unlockTech;
  unlockTech=function(n,id,silent,instant){
    if(instant) return finishResearch(n,id,silent);
    return queueResearch(n,id,silent);
  };
  aiResearch=function(n){
    if(!n)return;
    ensureEcon(n);
    if((n.rq||[]).length>=researchSlots(n)) return;
    if((n.rp||0)<8)return;
    const avail=TECHS.filter(t=>{
      if(hasTech(n,t.id))return false;
      if((n.rq||[]).some(s=>s.id===t.id)||(n.rqueue||[]).includes(t.id))return false;
      return (t.req||[]).every(r=>hasTech(n,r)||(n.rq||[]).some(s=>s.id===r)||(n.rqueue||[]).includes(r));
    });
    if(!avail.length)return;
    const pref=n.personality==="opportunist"||n.personality==="expansionist"
      ? {doc:3,inft:2.4,armb:2.2,artb:2,airb:1.6,navy:hasPort(n)?2.2:0.4,eco:1.6,ind:1.5,dip:1,med:1.3,spy:1,nuke:0.8}
      : {eco:3,ind:2.4,dip:1.6,med:1.8,doc:1.2,navy:hasPort(n)?1.3:0.3,inft:1.1,armb:0.9,artb:0.9,airb:0.8,spy:1,nuke:0.3};
    avail.sort((a,b)=>(pref[b.branch]||1)/(a.time+2)-(pref[a.branch]||1)/(b.time+2));
    if(Math.random()<0.62) queueResearch(n,avail[0].id,true);
  };
  const _renderTech=renderTech;
  renderTech=function(box){ renderTechTree(box); };
  const _draw=draw;
  draw=function(){
    if(state.globeOn){ drawGlobeFrame(); return; }
    _draw();
  };
  const _hit=hitProv;
  hitProv=function(sx,sy){
    if(state.globeOn) return hitProvGlobe(sx,sy);
    return _hit(sx,sy);
  };
  const _fit=fitView;
  fitView=function(smooth){
    if(state.globeOn){ globeFit(); return; }
    return _fit(smooth);
  };
  const _zoomN=zoomToNation;
  zoomToNation=function(id){
    if(state.globeOn){
      const cap=nProvs(id).find(p=>p.capital)||nProvs(id)[0];
      if(cap){ globeLookAt(cap.cx,cap.cy,true); globe.tr=Math.min(view.cssW,view.cssH)*0.78; }
      return;
    }
    return _zoomN(id);
  };
  const _renderPanel=renderPanel;
  renderPanel=function(force){
    if(state.tab==="shop"){ const box=$("pbody"); if(box) renderShop(box); return; }
    return _renderPanel(force);
  };
  const _tickCam=tickCam;
  tickCam=function(dt){ _tickCam(dt); tickGlobe(dt); };
  try{
    const v=localStorage.getItem(VIEWKEY);
    if(v==="globe") state.globeOn=true;
  }catch(e){}
  prepareGlobe();
  const bg=$("bGlobe");
  if(bg){ bg.onclick=()=>toggleGlobe(); bg.classList.toggle("on",!!state.globeOn); bg.textContent=state.globeOn?"Flat":"Globe"; }
}



/* ===== Procedural combat visuals (no external art) ===== */
const UNITSTYLEKEY="crownfall-unitstyle";
function unitStyle(){return state.unitStyle==="nato"?"nato":"real";}
function setUnitStyle(s){
  state.unitStyle=s==="nato"?"nato":"real";
  try{localStorage.setItem(UNITSTYLEKEY,state.unitStyle);}catch(e){}
  syncUnitStyleUI();
}
function loadUnitStyle(){
  try{const s=localStorage.getItem(UNITSTYLEKEY); state.unitStyle=s==="nato"?"nato":"real";}
  catch(e){state.unitStyle="real";}
  syncUnitStyleUI();
}
function syncUnitStyleUI(){
  const cur=unitStyle();
  document.querySelectorAll("#tUnits button, #helpUnits button, #natUnitsStyle button").forEach(b=>{
    b.classList.toggle("on", b.dataset.u===cur);
  });
}
function fillUnitStyleButtons(el){
  if(!el)return;
  if(!el.childElementCount){
    el.innerHTML=`<button class="btn" data-u="real">Realistic</button><button class="btn" data-u="nato">NATO symbols</button>`;
  }
  el.querySelectorAll("button").forEach(b=>b.onclick=()=>setUnitStyle(b.dataset.u));
  syncUnitStyleUI();
}

function scrOf(wx,wy){
  if(state.globeOn&&typeof globeProject==="function") return globeProject(wx,wy);
  return {x:wx*view.scale+view.ox, y:wy*view.scale+view.oy, vis:true, z:1};
}
function combatZoomedIn(){
  if(state.globeOn) return globe.r>Math.min(view.cssW,view.cssH)*0.55;
  return view.scale>=0.32;
}
function combatShowUnits(){
  if(state.globeOn) return globe.r>Math.min(view.cssW,view.cssH)*0.48;
  return view.scale>=0.28;
}

function ensureCombatFX(){
  if(!state.combatFX) state.combatFX={flashes:[],tracers:[],shells:[],smokes:[],craters:[]};
  return state.combatFX;
}
function fxPush(arr, item, cap){
  arr.push(item);
  if(arr.length>cap) arr.splice(0, arr.length-cap);
}

function tickBattleFX(dt){
  const fx=ensureCombatFX();
  const k=Math.min(3, (dt||16)/16);
  const now=(typeof performance!=="undefined"&&performance.now)?performance.now():Date.now();
  // spawn from live battles
  for(const b of (state.battles||[])){
    const p=provinces[b.pid]; if(!p)continue;
    const att=nations[b.att], def=nations[b.def];
    // find a neighbor staging point
    let sx=p.cx, sy=p.cy, ax=p.cx, ay=p.cy;
    const nbs=(p.neighbors||[]).map(j=>provinces[j]).filter(q=>q&&att&&q.owner===att.id);
    if(nbs.length){ax=nbs[0].cx; ay=nbs[0].cy;}
    else {ax=p.cx-40; ay=p.cy;}
    const midX=(ax+p.cx)/2, midY=(ay+p.cy)/2;
    const heavy=(b.casA||0)+(b.casD||0)>80 || (b.delta||0)>0.2;
    const hasArt=!!(b.terrain) && ((b.aStr||0)>0);
    if(Math.random()<0.55*k){
      const t=Math.random();
      fxPush(fx.flashes,{x:ax+(p.cx-ax)*t+randJ(8), y:ay+(p.cy-ay)*t+randJ(8), life:1, g:0.9+Math.random()*0.3}, 40);
    }
    if(Math.random()<0.7*k){
      const t0=Math.random()*0.35, t1=0.55+Math.random()*0.4;
      fxPush(fx.tracers,{
        x1:ax+(p.cx-ax)*t0+randJ(10), y1:ay+(p.cy-ay)*t0+randJ(10),
        x2:ax+(p.cx-ax)*t1+randJ(10), y2:ay+(p.cy-ay)*t1+randJ(10),
        life:1, col:Math.random()<0.5?"#ffe08a":"#ffb35a"
      }, 50);
    }
    if(Math.random()<(heavy?0.18:0.08)*k){
      const x0=ax+randJ(16), y0=ay+randJ(16), x1=p.cx+randJ(22), y1=p.cy+randJ(22);
      fxPush(fx.shells,{x0,y0,x1,y1,t:0,life:1}, 18);
    }
    if(Math.random()<0.22*k){
      fxPush(fx.smokes,{x:midX+randJ(18), y:midY+randJ(14), r:6+Math.random()*8, life:1, vx:0.15+Math.random()*0.25, vy:-0.12-Math.random()*0.2, g:0.35}, 36);
    }
    if(heavy && Math.random()<0.08*k){
      fxPush(fx.craters,{x:p.cx+randJ(24), y:p.cy+randJ(18), r:4+Math.random()*6, life:1}, 24);
    }
  }
  // integrate
  for(const f of fx.flashes){ f.life-=0.12*k; }
  for(const t of fx.tracers){ t.life-=0.1*k; }
  for(const s of fx.shells){
    s.t+=0.06*k; s.life-=0.06*k;
    if(s.t>=1 && !s.hit){
      s.hit=true;
      fxPush(fx.smokes,{x:s.x1,y:s.y1,r:8,life:1,vx:0.1,vy:-0.2,g:0.45},36);
      fxPush(fx.craters,{x:s.x1,y:s.y1,r:5,life:1},24);
      fxPush(fx.flashes,{x:s.x1,y:s.y1,life:1,g:1.2},40);
    }
  }
  for(const s of fx.smokes){ s.x+=s.vx*k; s.y+=s.vy*k; s.r+=0.12*k; s.life-=0.012*k; s.vx*=0.995; }
  for(const c of fx.craters){ c.life-=0.008*k; }
  fx.flashes=fx.flashes.filter(p=>p.life>0);
  fx.tracers=fx.tracers.filter(p=>p.life>0);
  fx.shells=fx.shells.filter(p=>p.life>0);
  fx.smokes=fx.smokes.filter(p=>p.life>0);
  fx.craters=fx.craters.filter(p=>p.life>0);
}
function randJ(n){return (Math.random()*2-1)*n;}

/* ---- figure drawing ---- */
function fillStroke(ctx, col, edge){
  ctx.fillStyle=col; ctx.strokeStyle=edge||"rgba(10,12,16,0.85)"; ctx.lineWidth=1;
  ctx.fill(); ctx.stroke();
}
function drawSoldierFig(ctx,x,y,s,col,face){
  ctx.save(); ctx.translate(x,y); ctx.scale(s,s); if(face<0) ctx.scale(-1,1);
  // shadow
  ctx.fillStyle="rgba(0,0,0,0.25)"; ctx.beginPath(); ctx.ellipse(0,7,4.2,1.4,0,0,Math.PI*2); ctx.fill();
  // legs
  ctx.beginPath(); ctx.moveTo(-1.8,1); ctx.lineTo(-2.6,7); ctx.lineTo(-1.4,7); ctx.lineTo(0,2);
  ctx.lineTo(1.4,7); ctx.lineTo(2.6,7); ctx.lineTo(1.8,1); ctx.closePath(); fillStroke(ctx, shadeHex(col,0.75));
  // torso
  ctx.beginPath(); ctx.moveTo(-3.2,-0.4); ctx.lineTo(3.2,-0.4); ctx.lineTo(2.4,3.2); ctx.lineTo(-2.4,3.2); ctx.closePath();
  fillStroke(ctx,col);
  // head
  ctx.beginPath(); ctx.arc(0,-3.2,1.85,0,Math.PI*2); fillStroke(ctx, shadeHex(col,1.15), "rgba(20,16,12,0.9)");
  // helmet brim
  ctx.beginPath(); ctx.ellipse(0,-3.5,2.15,1.15,0,0,Math.PI*2); fillStroke(ctx, shadeHex(col,0.65));
  // rifle
  ctx.strokeStyle="rgba(30,28,24,0.95)"; ctx.lineWidth=0.9;
  ctx.beginPath(); ctx.moveTo(2.2,0.2); ctx.lineTo(7.4,-1.6); ctx.stroke();
  ctx.restore();
}
function drawTankFig(ctx,x,y,s,col){
  ctx.save(); ctx.translate(x,y); ctx.scale(s,s);
  ctx.fillStyle="rgba(0,0,0,0.25)"; ctx.beginPath(); ctx.ellipse(0,6,8,1.6,0,0,Math.PI*2); ctx.fill();
  // tracks
  ctx.beginPath(); if(ctx.roundRect) ctx.roundRect(-8,1.2,16,4.2,1.4); else ctx.rect(-8,1.2,16,4.2);
  fillStroke(ctx, shadeHex(col,0.55));
  // hull
  ctx.beginPath(); if(ctx.roundRect) ctx.roundRect(-7,-1.6,14,4.4,1.2); else ctx.rect(-7,-1.6,14,4.4);
  fillStroke(ctx,col);
  // turret
  ctx.beginPath(); if(ctx.roundRect) ctx.roundRect(-3.2,-4.4,7.2,3.8,1.1); else ctx.rect(-3.2,-4.4,7.2,3.8);
  fillStroke(ctx, shadeHex(col,1.08));
  // barrel
  ctx.fillStyle=shadeHex(col,0.7); ctx.fillRect(3.4,-3.4,8.5,1.3);
  ctx.strokeStyle="rgba(10,12,16,0.8)"; ctx.strokeRect(3.4,-3.4,8.5,1.3);
  ctx.restore();
}
function drawGunFig(ctx,x,y,s,col){
  ctx.save(); ctx.translate(x,y); ctx.scale(s,s);
  ctx.fillStyle="rgba(0,0,0,0.25)"; ctx.beginPath(); ctx.ellipse(0,5,5,1.3,0,0,Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-5,3.4); ctx.lineTo(5,3.4); ctx.lineTo(3.2,5.2); ctx.lineTo(-3.2,5.2); ctx.closePath();
  fillStroke(ctx, shadeHex(col,0.7));
  ctx.beginPath(); ctx.arc(0,1.6,2.3,0,Math.PI*2); fillStroke(ctx,col);
  ctx.save(); ctx.rotate(-0.55);
  ctx.fillStyle=shadeHex(col,0.75); ctx.fillRect(0,-0.6,9.5,1.2);
  ctx.restore();
  ctx.restore();
}
function drawPlaneFig(ctx,x,y,s,col,ang){
  ctx.save(); ctx.translate(x,y); ctx.rotate(ang|| -0.4); ctx.scale(s,s);
  ctx.fillStyle="rgba(0,0,0,0.22)"; ctx.beginPath(); ctx.ellipse(0,3,6,1.2,0,0,Math.PI*2); ctx.fill();
  // wings
  ctx.beginPath(); ctx.moveTo(-2,0); ctx.lineTo(-9,2.2); ctx.lineTo(-8.4,3.2); ctx.lineTo(2,1.2); ctx.lineTo(8.6,2.8); ctx.lineTo(9,1.6); ctx.lineTo(2,-0.4); ctx.closePath();
  fillStroke(ctx,col);
  // fuselage
  ctx.beginPath(); ctx.moveTo(-6.5,0); ctx.quadraticCurveTo(-2,-1.4,3.5,-1.1); ctx.lineTo(7.2,0); ctx.quadraticCurveTo(3,1.2,-2,1.1); ctx.closePath();
  fillStroke(ctx, shadeHex(col,1.1));
  // tail
  ctx.beginPath(); ctx.moveTo(-5.2,-0.2); ctx.lineTo(-6.8,-3.4); ctx.lineTo(-4.4,-0.6); ctx.closePath(); fillStroke(ctx,col);
  ctx.restore();
}
function drawMedicFig(ctx,x,y,s,col){
  drawSoldierFig(ctx,x,y,s,col,1);
  ctx.save(); ctx.translate(x,y-10*s);
  ctx.fillStyle="#f2f2f2"; ctx.strokeStyle="rgba(20,16,12,0.7)"; ctx.lineWidth=0.8;
  ctx.beginPath(); ctx.rect(-4*s,-3*s,8*s,6*s); ctx.fill(); ctx.stroke();
  ctx.fillStyle="#c0392b";
  ctx.fillRect(-0.8*s,-2.4*s,1.6*s,4.8*s); ctx.fillRect(-2.4*s,-0.8*s,4.8*s,1.6*s);
  ctx.restore();
}
function drawNatoIcon(ctx,x,y,type,col,selected,s){
  const t=normType(type);
  const w=20*s, h=13*s;
  ctx.save();
  ctx.fillStyle=col; ctx.globalAlpha=0.9;
  ctx.strokeStyle=selected?"#f3d27a":"rgba(8,12,16,0.9)";
  ctx.lineWidth=selected?2:1.15;
  ctx.beginPath(); ctx.rect(x-w/2,y-h/2,w,h); ctx.fill(); ctx.stroke();
  ctx.globalAlpha=1; ctx.strokeStyle="rgba(8,12,16,0.9)"; ctx.lineWidth=1.15;
  ctx.beginPath();
  if(t==="arm"){ ctx.ellipse(x,y,w*0.32,h*0.32,0,0,Math.PI*2); }
  else if(t==="art"||t==="aa"||t==="at"){ ctx.arc(x,y,Math.min(w,h)*0.22,0,Math.PI*2); if(t==="art"){ctx.moveTo(x,y);ctx.arc(x,y,1.2*s,0,Math.PI*2);} }
  else if(t==="air"||t==="bomb"){ ctx.moveTo(x-w*0.28,y-h*0.1); ctx.lineTo(x,y+h*0.32); ctx.lineTo(x+w*0.28,y-h*0.1); }
  else if(t==="medic"){ ctx.moveTo(x,y-h*0.28); ctx.lineTo(x,y+h*0.28); ctx.moveTo(x-w*0.22,y); ctx.lineTo(x+w*0.22,y); }
  else { // infantry / default saltire
    ctx.moveTo(x-w*0.28,y-h*0.28); ctx.lineTo(x+w*0.28,y+h*0.28);
    ctx.moveTo(x+w*0.28,y-h*0.28); ctx.lineTo(x-w*0.28,y+h*0.28);
  }
  ctx.stroke();
  if(t==="aa"){ ctx.beginPath(); ctx.arc(x,y+h*0.12,h*0.22,Math.PI,0); ctx.stroke(); }
  if(t==="at"){ ctx.beginPath(); ctx.moveTo(x-w*0.16,y+h*0.28); ctx.lineTo(x,y-h*0.08); ctx.lineTo(x+w*0.16,y+h*0.28); ctx.stroke(); }
  if(t==="eng"){ ctx.font=`700 ${9*s}px Segoe UI,sans-serif`; ctx.fillStyle="#111"; ctx.textAlign="center"; ctx.textBaseline="middle"; ctx.fillText("E",x,y); }
  if(t==="sf"){ ctx.beginPath(); ctx.moveTo(x,y-h*0.3); ctx.lineTo(x+w*0.16,y+h*0.22); ctx.lineTo(x-w*0.16,y+h*0.22); ctx.closePath(); ctx.stroke(); }
  if(t==="para"){ ctx.beginPath(); ctx.arc(x,y-h*0.08,h*0.28,Math.PI,0); ctx.moveTo(x,y-h*0.08); ctx.lineTo(x,y+h*0.22); ctx.stroke(); }
  if(t==="sniper"){ ctx.beginPath(); ctx.moveTo(x-w*0.22,y+h*0.22); ctx.lineTo(x,y-h*0.28); ctx.lineTo(x+w*0.22,y+h*0.22); ctx.stroke(); }
  ctx.restore();
}
function shadeHex(hex,k){
  const c=hexRgb(hex);
  return rgb(clamp(c.r*k,0,255),clamp(c.g*k,0,255),clamp(c.b*k,0,255));
}
function figureScale(){
  if(state.globeOn) return clamp(globe.r/420,0.85,1.6);
  return clamp(0.85+view.scale*0.35,0.8,1.7);
}

function drawFormation(ctx, x, y, type, col, nHint, selected, str, supplied){
  const t=normType(type);
  const s=figureScale();
  const nato=unitStyle()==="nato";
  if(nato){
    drawNatoIcon(ctx,x,y,t,col,selected,s);
  } else {
    const n=clamp(2+Math.min(4, Math.round((nHint||1))),2,5);
    const face=1;
    for(let i=0;i<n;i++){
      const ox=(i-(n-1)/2)*7.2*s + (i%2?0.6:-0.4)*s;
      const oy=(i%2)*3.2*s;
      const figS=s*(t==="arm"||t==="air"||t==="bomb"?1.15:0.95);
      if(t==="arm") drawTankFig(ctx,x+ox*0.7,y+oy*0.4,figS*(i?0.85:1),col);
      else if(t==="art"||t==="aa"||t==="at") drawGunFig(ctx,x+ox*0.65,y+oy*0.4,figS,col);
      else if(t==="air"||t==="bomb") drawPlaneFig(ctx,x+ox*0.9,y+oy*0.5-6*s,figS,col, t==="bomb"?-0.25:-0.45);
      else if(t==="medic") drawMedicFig(ctx,x+ox,y+oy,figS*0.95,col);
      else if(t==="para"){ drawSoldierFig(ctx,x+ox,y+oy,figS,col,face); ctx.save(); ctx.strokeStyle=shadeHex(col,1.2); ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo(x+ox,y+oy-8*figS); ctx.quadraticCurveTo(x+ox-5*figS,y+oy-14*figS,x+ox,y+oy-16*figS); ctx.quadraticCurveTo(x+ox+5*figS,y+oy-14*figS,x+ox,y+oy-8*figS); ctx.stroke(); ctx.restore(); }
      else if(t==="marine"){ drawSoldierFig(ctx,x+ox,y+oy,figS,col,face); }
      else drawSoldierFig(ctx,x+ox,y+oy,figS,col,face);
      if((t==="arm"||t==="air"||t==="bomb") && i>=1) break; // one vehicle/plane, maybe a second smaller
    }
    if(selected){
      ctx.strokeStyle="rgba(243,210,122,0.95)"; ctx.lineWidth=1.8;
      ctx.beginPath(); ctx.ellipse(x,y+2*s,14*s,7*s,0,0,Math.PI*2); ctx.stroke();
    }
  }
  if(supplied===false){
    ctx.fillStyle="#e25a4a"; ctx.fillRect(x-10*s,y+9*s,20*s,2);
  }
  if(combatZoomedIn()){
    ctx.font=`700 ${clamp(9*s,8,12)}px Segoe UI,sans-serif`;
    ctx.textAlign="center"; ctx.textBaseline="top";
    ctx.lineWidth=3; ctx.strokeStyle="rgba(8,12,20,0.55)"; ctx.strokeText(fmt(str),x,y+10*s);
    ctx.fillStyle="rgba(246,227,176,0.95)"; ctx.fillText(fmt(str),x,y+10*s);
  }
}

function drawFrontBands(now){
  const pulse=0.45+0.55*Math.sin((now||0)/280);
  ctx.lineCap="round"; ctx.lineJoin="round";
  for(const p of provinces){
    for(const j of (p.neighbors||[])){
      if(j<=p.id)continue;
      const q=provinces[j]; if(!q||q.owner===p.owner)continue;
      if(!atWar(p.owner,q.owner))continue;
      const a=scrOf(p.cx,p.cy), b=scrOf(q.cx,q.cy);
      if(!a.vis||!b.vis)continue;
      const zoomed=combatShowUnits();
      ctx.strokeStyle=`rgba(180,50,40,${0.28+pulse*0.22})`;
      ctx.lineWidth=zoomed?6.5:10;
      ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.stroke();
      ctx.strokeStyle=`rgba(255,170,90,${0.2+pulse*0.25})`;
      ctx.lineWidth=zoomed?2.2:3.5;
      ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.stroke();
      // hatch ticks along the front when zoomed out
      if(!zoomed){
        const dx=b.x-a.x, dy=b.y-a.y, len=Math.hypot(dx,dy)||1;
        const nx=-dy/len, ny=dx/len;
        ctx.strokeStyle=`rgba(40,18,12,${0.28+pulse*0.15})`;
        ctx.lineWidth=1;
        for(let t=0.15;t<=0.85;t+=0.12){
          const x=a.x+dx*t, y=a.y+dy*t;
          ctx.beginPath(); ctx.moveTo(x-nx*5,y-ny*5); ctx.lineTo(x+nx*5,y+ny*5); ctx.stroke();
        }
      }
    }
  }
}

function drawBattleTheaters(now){
  for(const b of (state.battles||[])){
    const p=provinces[b.pid]; if(!p)continue;
    const c=scrOf(p.cx,p.cy); if(!c.vis)continue;
    const pulse=0.5+0.5*Math.sin((now||0)/200+p.id);
    const close=combatShowUnits();
    // contested zone
    const rx=close?36:22, ry=close?22:14;
    const g=ctx.createRadialGradient(c.x,c.y,4,c.x,c.y,rx+8);
    g.addColorStop(0,`rgba(80,20,12,${0.18+pulse*0.12})`);
    g.addColorStop(0.55,`rgba(180,60,30,${0.16+pulse*0.1})`);
    g.addColorStop(1,"rgba(20,8,4,0)");
    ctx.fillStyle=g; ctx.beginPath(); ctx.ellipse(c.x,c.y,rx+8,ry+8,0,0,Math.PI*2); ctx.fill();
    if(close){
      ctx.strokeStyle=`rgba(230,90,50,${0.45+pulse*0.25})`;
      ctx.lineWidth=1.4; ctx.setLineDash([5,4]);
      ctx.beginPath(); ctx.ellipse(c.x,c.y,rx,ry,0,0,Math.PI*2); ctx.stroke();
      ctx.setLineDash([]);
      // slim progress along the zone
      ctx.fillStyle="rgba(0,0,0,0.45)"; ctx.fillRect(c.x-28,c.y+ry+4,56,4);
      ctx.fillStyle=b.delta>=0?"#e25a4a":"#4ecf8a";
      ctx.fillRect(c.x-28,c.y+ry+4,56*clamp((b.progress||0)/100,0,1),4);
    }
  }
}

function drawCombatFX(now){
  const fx=state.combatFX; if(!fx)return;
  const close=combatShowUnits();
  // craters
  for(const c of fx.craters){
    const p=scrOf(c.x,c.y); if(!p.vis)continue;
    ctx.globalAlpha=Math.max(0,c.life)*0.55;
    ctx.fillStyle="rgba(20,16,12,0.7)";
    ctx.beginPath(); ctx.ellipse(p.x,p.y,c.r,c.r*0.55,0,0,Math.PI*2); ctx.fill();
    ctx.strokeStyle="rgba(40,32,24,0.45)"; ctx.lineWidth=1;
    ctx.stroke();
  }
  // smoke
  for(const s of fx.smokes){
    const p=scrOf(s.x,s.y); if(!p.vis)continue;
    ctx.globalAlpha=Math.max(0,s.life)*s.g;
    ctx.fillStyle="rgba(90,90,90,0.9)";
    ctx.beginPath(); ctx.arc(p.x,p.y,s.r,0,Math.PI*2); ctx.fill();
    ctx.fillStyle="rgba(160,160,160,0.35)";
    ctx.beginPath(); ctx.arc(p.x+s.r*0.25,p.y-s.r*0.2,s.r*0.6,0,Math.PI*2); ctx.fill();
  }
  if(close){
    // shells
    for(const s of fx.shells){
      if(s.hit)continue;
      const a=scrOf(s.x0,s.y0), b=scrOf(s.x1,s.y1); if(!a.vis&&!b.vis)continue;
      const t=clamp(s.t,0,1);
      const mx=(a.x+b.x)/2, my=Math.min(a.y,b.y)-Math.hypot(b.x-a.x,b.y-a.y)*0.28;
      const px=(1-t)*(1-t)*a.x+2*(1-t)*t*mx+t*t*b.x;
      const py=(1-t)*(1-t)*a.y+2*(1-t)*t*my+t*t*b.y;
      ctx.globalAlpha=0.85;
      ctx.strokeStyle="rgba(40,36,32,0.45)"; ctx.lineWidth=1; ctx.setLineDash([3,4]);
      ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.quadraticCurveTo(mx,my,b.x,b.y); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle="#2a241c"; ctx.beginPath(); ctx.arc(px,py,2,0,Math.PI*2); ctx.fill();
    }
    // tracers
    for(const t of fx.tracers){
      const a=scrOf(t.x1,t.y1), b=scrOf(t.x2,t.y2); if(!a.vis&&!b.vis)continue;
      ctx.globalAlpha=Math.max(0,t.life)*0.9;
      ctx.strokeStyle=t.col||"#ffe08a"; ctx.lineWidth=1.3; ctx.lineCap="round";
      ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.stroke();
    }
    // muzzle flashes
    for(const f of fx.flashes){
      const p=scrOf(f.x,f.y); if(!p.vis)continue;
      ctx.globalAlpha=Math.max(0,f.life)*0.95;
      ctx.fillStyle="#fff3c0";
      ctx.beginPath(); ctx.arc(p.x,p.y,2.4*f.g,0,Math.PI*2); ctx.fill();
      ctx.fillStyle="#ff9a3a";
      ctx.beginPath(); ctx.arc(p.x,p.y,1.1*f.g,0,Math.PI*2); ctx.fill();
    }
  }
  ctx.globalAlpha=1; ctx.lineCap="butt";
}

function drawUnitFormations(now){
  const groups=new Map();
  for(const u of (state.units||[])){
    if(u.str<=0)continue;
    const k=u.pid+":"+u.owner;
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k).push(u);
  }
  const hits=[];
  const zoomed=combatZoomedIn();
  for(const list of groups.values()){
    list.sort((a,b)=>b.str-a.str);
    const owner=list[0].owner, nat=nations[owner]; if(!nat||!nat.alive)continue;
    const col=displayColor(nat);
    const pr=scrOf(list[0].ax,list[0].ay);
    if(!pr.vis)continue;
    if(pr.x<-60||pr.y<-40||pr.x>view.cssW+60||pr.y>view.cssH+40)continue;
    const typ=dominantType(list);
    const str=list.reduce((s,u)=>s+u.str,0);
    const selected=(state.selectedUnits||[]).some(id=>list.some(u=>u.id===id));
    const supplied=list.every(u=>u.supplied!==false);
    drawFormation(ctx, pr.x, pr.y-8, typ, col, list.length, selected, str, supplied);
    const s=figureScale();
    const hw=16*s, hh=14*s;
    const box={x:pr.x-hw,y:pr.y-hh-8,w:hw*2,h:hh*2+10};
    // strongest last so hitUnit (reverse scan) prefers it
    for(const u of list.slice().reverse()) hits.push({uid:u.id,x:box.x,y:box.y,w:box.w,h:box.h});
  }
  state._unitHits=hits;
}

function drawMoveArrows(now){
  ctx.lineCap="round";
  for(const u of (state.units||[])){
    if(u.dest<0||u.dest===u.pid)continue;
    const dest=provinces[u.dest]; if(!dest)continue;
    const a=scrOf(u.ax,u.ay), b=scrOf(dest.cx,dest.cy);
    if(!a.vis||!b.vis)continue;
    ctx.strokeStyle=u.owner===state.player?"rgba(236,201,112,0.85)":"rgba(200,220,255,0.45)";
    ctx.lineWidth=u.owner===state.player?2.2:1.3;
    ctx.setLineDash([7,6]); ctx.lineDashOffset=-((now||0)/40)%13;
    ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.stroke();
    ctx.setLineDash([]);
    const ang=Math.atan2(b.y-a.y,b.x-a.x), mx=(a.x+b.x)/2,my=(a.y+b.y)/2;
    ctx.beginPath();
    ctx.moveTo(mx+Math.cos(ang)*8,my+Math.sin(ang)*8);
    ctx.lineTo(mx+Math.cos(ang+2.5)*5,my+Math.sin(ang+2.5)*5);
    ctx.lineTo(mx+Math.cos(ang-2.5)*5,my+Math.sin(ang-2.5)*5);
    ctx.closePath(); ctx.fillStyle=ctx.strokeStyle; ctx.fill();
  }
  if(state.unitDrag&&state.unitDrag.to>=0){
    const u=unitById(state.unitDrag.uid), p=provinces[state.unitDrag.to];
    if(u&&p){
      const a=scrOf(u.ax,u.ay), b=scrOf(p.cx,p.cy);
      if(a.vis&&b.vis){
        ctx.strokeStyle="rgba(236,201,112,0.95)"; ctx.lineWidth=2.4; ctx.setLineDash([5,4]);
        ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.stroke(); ctx.setLineDash([]);
      }
    }
  }
}

function drawFortFigs(){
  if(!combatShowUnits())return;
  for(const p of provinces){
    if(!(p.fort>0||p.forting>0))continue;
    const c=scrOf(p.cx,p.cy); if(!c.vis)continue;
    const x=c.x, y=c.y-16;
    ctx.fillStyle=p.forting?"#c9b37a":"#d8c48a";
    ctx.strokeStyle="rgba(20,16,8,.85)"; ctx.lineWidth=1;
    ctx.beginPath();
    ctx.moveTo(x,y-6); ctx.lineTo(x+6,y); ctx.lineTo(x+3.5,y+6); ctx.lineTo(x-3.5,y+6); ctx.lineTo(x-6,y); ctx.closePath();
    ctx.fill(); ctx.stroke();
  }
}

function drawCombatLayer(now){
  const {dpr}=view;
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.textAlign="center"; ctx.textBaseline="middle";
  // Keep continuous world positions. Never lerp or snap toward a target here —
  // tickUnitTravel is the only thing that advances ax/ay, and only when unpaused.
  for(const u of (state.units||[])){
    if((u.ax==null||u.ay==null) && provinces[u.pid]){
      const p=provinces[u.pid];
      u.ax=u.ax!=null?u.ax:p.cx; u.ay=u.ay!=null?u.ay:p.cy;
      if(u.tx==null) u.tx=u.ax; if(u.ty==null) u.ty=u.ay;
    }
  }
  drawFrontBands(now);
  drawBattleTheaters(now);
  drawCombatFX(now);
  if(combatShowUnits()){
    drawMoveArrows(now);
    drawUnitFormations(now);
    drawFortFigs();
    if(typeof drawBaseFigs==="function") drawBaseFigs();
  } else {
    state._unitHits=[];
  }
}

function drawUnitsAndBattlesNew(){
  if(!state.units)return;
  const now=performance.now();
  drawCombatLayer(now);
}



/* ===== Distant reach: access, worldwide invasions, airborne, strikes ===== */
function hasAccess(walker, landOwner){
  if(walker==null||landOwner==null)return false;
  if(walker===landOwner)return true;
  if(typeof allied==="function" && allied(walker,landOwner))return true;
  const W=nations[walker], L=nations[landOwner];
  if(!W||!L)return false;
  if(typeof isPuppet==="function"){
    if(isPuppet(W)&&W.overlord===landOwner)return true;
    if(isPuppet(L)&&L.overlord===walker)return true;
    if(isPuppet(W)&&isPuppet(L)&&W.overlord===L.overlord)return true;
  }
  return !!(W.milAccess||[]).includes(landOwner);
}
function grantAccess(grantor, walker, silent){
  const G=nations[grantor], W=nations[walker];
  if(!G||!W||grantor===walker)return false;
  if(atWar(grantor,walker))return false;
  if(!W.milAccess)W.milAccess=[];
  if(W.milAccess.includes(grantor))return true;
  W.milAccess.push(grantor);
  addRel(grantor,walker,6);
  if(!silent){
    log("ally",G.name+" granted military access to "+W.name+".");
    if(walker===state.player||grantor===state.player) notify(G.name+" granted military access to "+W.name+".","ally","info");
  }
  return true;
}
function revokeAccess(grantor, walker, silent){
  const W=nations[walker], G=nations[grantor];
  if(!W||!W.milAccess)return;
  const i=W.milAccess.indexOf(grantor);
  if(i>=0){
    W.milAccess.splice(i,1);
    if(!silent&&G) log("ally", (G.name||"A nation")+" revoked military access for "+W.name+".");
  }
}
function aiAcceptAccess(grantor, walker){
  if(grantor===walker||atWar(grantor,walker))return false;
  const G=nations[grantor], W=nations[walker];
  if(!G||!W)return false;
  if((G.wars||[]).some(id=>allied(walker,id)))return false;
  if((W.wars||[]).some(id=>allied(grantor,id)))return false;
  if(allied(grantor,walker)||hasAccess(walker,grantor))return true;
  if(isPuppet(G)&&G.overlord===walker)return true;
  if(isPuppet(W)&&W.overlord===grantor)return true;
  const r=rel(grantor,walker);
  if(r>=20)return true;
  if((G.wars||[]).some(id=>atWar(walker,id)) && r>=-10)return true;
  if(r>=8 && Math.random()<0.4)return true;
  return false;
}
function requestAccess(walker, grantor, silent){
  const G=nations[grantor], W=nations[walker];
  if(!G||!W||grantor===walker)return false;
  if(atWar(walker,grantor)){
    if(!silent&&walker===state.player) feedback("You cannot request access from a country you are at war with.","war",true);
    return false;
  }
  if(hasAccess(walker,grantor)){
    if(!silent&&walker===state.player) feedback("You already have military access through "+G.name+".","good",false);
    return true;
  }
  if(grantor===state.player || aiAcceptAccess(grantor,walker)){
    return grantAccess(grantor,walker,silent);
  }
  if(!silent&&walker===state.player){ feedback(G.name+" refused military access. Improve relations or propose an alliance.","war",true); addRel(walker,grantor,-3); }
  return false;
}
function aiManageAccess(n){
  if(!n||!n.alive||n.id===state.player)return;
  // Rarely request access toward a war target we do not border
  if(n.wars.length && Math.random()<0.18){
    for(const oid of n.wars){
      if(warPairs(n.id,oid).length)continue;
      const bridge=[];
      for(const p of provinces){
        if(p.owner===oid){
          for(const j of (p.neighbors||[])){
            const q=provinces[j]; if(!q||q.owner===n.id||q.owner===oid)continue;
            if(nations[q.owner]&&nations[q.owner].alive&&!atWar(n.id,q.owner)) bridge.push(q.owner);
          }
        }
      }
      const uniq=[...new Set(bridge)];
      if(!uniq.length)continue;
      uniq.sort((a,b)=>rel(n.id,b)-rel(n.id,a));
      const g=uniq[0];
      if(!hasAccess(n.id,g) && rel(n.id,g)>=-5) requestAccess(n.id,g,true);
      break;
    }
  }
  // Rarely grant pending-style: look at high-rel peaceful neighbors
  if(Math.random()<0.08){
    for(const oid of (typeof neighNats==="function"?neighNats(n.id):[])){
      const o=nations[oid]; if(!o||!o.alive||o.id===state.player)continue;
      if(hasAccess(oid,n.id)||atWar(n.id,oid))continue;
      if(aiAcceptAccess(n.id,oid) && rel(n.id,oid)>=30 && Math.random()<0.25) grantAccess(n.id,oid,true);
    }
  }
}

function closestOwnDist(nid,pid){
  const q=provinces[pid]; if(!q)return 99;
  let best=99;
  for(const p of provinces){
    if(p.owner!==nid)continue;
    const d=typeof pairDistDeg==="function"?pairDistDeg(p.id,q.id):Math.hypot(p.cx-q.cx,p.cy-q.cy)/20;
    if(d<best)best=d;
  }
  return best;
}
function airRangeDeg(n){
  let r=22;
  if(hasTech(n,"airborne")) r+=4;
  if(hasTech(n,"fighters")) r+=3;
  if(hasTech(n,"jet")) r+=16;
  if(hasTech(n,"missiles")) r+=8;
  if(hasTech(n,"delivery")) r+=12;
  return r;
}
function missileRangeDeg(n){
  let r=80;
  if(hasTech(n,"jet")) r+=10;
  if(hasTech(n,"delivery")) r+=40;
  return r;
}
function hasCoast(nid){
  for(const p of provinces) if(p.owner===nid&&p.coastal) return true;
  return false;
}
function bestInvasionTarget(attId, defId){
  let best=null, bd=99;
  for(const p of provinces){
    if(p.owner!==defId||!p.coastal)continue;
    const d=closestPortDist(attId,p.id);
    if(d<bd){bd=d;best=p;}
  }
  return best;
}
function landPathExists(attId, destPid){
  const dest=provinces[destPid]; if(!dest)return false;
  if(dest.owner===attId||adjacentTo(attId,dest))return true;
  const q=[], seen=new Uint8Array(provinces.length);
  for(const p of provinces) if(p.owner===attId){ q.push(p.id); seen[p.id]=1; }
  for(const u of (state.units||[])) if(u.owner===attId&&u.str>0&&!seen[u.pid]){ q.push(u.pid); seen[u.pid]=1; }
  let qi=0;
  while(qi<q.length && qi<800){
    const id=q[qi++];
    if(id===destPid)return true;
    const p=provinces[id]; if(!p)continue;
    for(const j of moveAdj(p,attId)){
      if(seen[j])continue;
      if(j===destPid)return true;
      if(!canEnterProv(attId,j))continue;
      seen[j]=1; q.push(j);
    }
  }
  return false;
}
function accessFronts(n, oid){
  const stages=[];
  const q=[], seen=new Uint8Array(provinces.length);
  for(const p of provinces) if(p.owner===n.id){ q.push(p.id); seen[p.id]=1; }
  let qi=0;
  while(qi<q.length && qi<800){
    const id=q[qi++];
    const p=provinces[id]; if(!p)continue;
    for(const j of moveAdj(p,n.id)){
      const r=provinces[j]; if(!r)continue;
      if(r.owner===oid){ stages.push({stage:id, assault:j}); continue; }
      if(seen[j])continue;
      if(canEnterProv(n.id,j) && !atWar(n.id,r.owner)){ seen[j]=1; q.push(j); }
    }
  }
  return stages;
}
function canCapture(attId, p, fromSpecial){
  if(!p||attId==null)return false;
  if(fromSpecial)return true;
  if(adjacentTo(attId,p))return true;
  if((state.units||[]).some(u=>u.owner===attId&&u.pid===p.id&&u.str>0&&normType(u.type)!=="air")) return true;
  for(const j of allAdj(p)){
    const q=provinces[j]; if(!q)continue;
    if(!(q.owner===attId||hasAccess(attId,q.owner)||atWar(attId,q.owner)))continue;
    if((state.units||[]).some(u=>u.owner===attId&&u.pid===q.id&&u.str>0)) return true;
  }
  return false;
}
function reachAdvice(attId, targetId, pid){
  const A=nations[attId], B=nations[targetId];
  if(!A||!B)return "That target cannot be reached.";
  const p=pid!=null?provinces[pid]:null;
  const bits=[];
  if(!atWar(attId,targetId)) bits.push("Declare war on "+B.name+" first (any nation, even if you do not share a border).");
  if(p&&!p.coastal && !hasCoast(targetId)) bits.push(B.name+" is landlocked.");
  const coast=p&&p.coastal?p:bestInvasionTarget(attId,targetId);
  if(hasPort(A)&&coast) bits.push("Invade by sea: launch a landing on a coastal province such as "+coast.name+" from any of your ports (odds shown on the button; naval superiority helps but is not required).");
  else if(!hasPort(A)) bits.push("Develop a port and a fleet, then use Invade by sea on a coastal province.");
  bits.push("In Diplomacy, Request military access from a country that borders the target so your units can march through.");
  if(hasTech(A,"airborne")||canBuildType(A,"para")) bits.push("Drop Paratroopers on a province within air range of your territory.");
  else bits.push("Research Airborne Forces (Air tree) and buy Paratroopers to airdrop within range.");
  if(hasTech(A,"bombers")||(A.units===undefined && (state.units||[]).some(u=>u.owner===A.id&&normType(u.type)==="bomb"))) bits.push("Order a strategic bombing raid.");
  else bits.push("Research Bomb Groups to run strategic bombing raids.");
  if(hasTech(A,"missiles")||hasTech(A,"delivery")) bits.push("Fire a missile strike at a distant province.");
  else bits.push("Research Guided Missiles for long-range strikes.");
  return bits.join(" ");
}

function canDrop(attId, pid){
  const p=provinces[pid], A=nations[attId];
  if(!p||!A||p.owner===attId)return "Invalid drop zone.";
  const D=nations[p.owner]; if(!D||!D.alive)return "No defender.";
  if(!atWar(attId,p.owner))return "Declare war first, then drop Paratroopers.";
  if(!hasTech(A,"airborne")&&!canBuildType(A,"para")) return "Research Airborne Forces and recruit Paratroopers first.";
  const paras=(state.units||[]).filter(u=>u.owner===attId&&normType(u.type)==="para"&&u.str>=400);
  if(!paras.length)return "You have no Paratrooper units ready. Buy them in the Shop, then drop.";
  const range=airRangeDeg(A);
  const inRange=paras.filter(u=> (typeof pairDistDeg==="function"?pairDistDeg(u.pid,pid):closestOwnDist(attId,pid)) <=range);
  const fromHome=closestOwnDist(attId,pid)<=range;
  if(!inRange.length && !fromHome) return "That province is beyond air range of your territory and Paratroopers (range ~"+Math.round(range)+"°).";
  if((state.drops||[]).some(d=>d.pid===pid&&d.att===attId)) return "A drop is already planned there.";
  return null;
}
function dropParatroops(attId, pid, silent){
  const err=canDrop(attId,pid); if(err){ if(!silent&&attId===state.player) feedback(err,"war",true); return false; }
  const p=provinces[pid], A=nations[attId], D=nations[p.owner];
  const range=airRangeDeg(A);
  let paras=(state.units||[]).filter(u=>u.owner===attId&&normType(u.type)==="para"&&u.str>=400);
  paras.sort((a,b)=>{
    const da=typeof pairDistDeg==="function"?pairDistDeg(a.pid,pid):0;
    const db=typeof pairDistDeg==="function"?pairDistDeg(b.pid,pid):0;
    return da-db || b.str-a.str;
  });
  const u=paras.find(x=>(typeof pairDistDeg==="function"?pairDistDeg(x.pid,pid):0)<=range)||paras[0];
  if(!u)return false;
  // AA and distance risk
  const aa=(state.units||[]).filter(x=>x.pid===pid&&x.owner===p.owner&&normType(x.type)==="aa").length;
  const dist=closestOwnDist(attId,pid);
  let chance=0.78 - Math.max(0,dist-12)*0.012 - aa*0.1;
  if(hasTech(A,"fighters")||hasTech(A,"jet")) chance+=0.08;
  chance=clamp(chance,0.28,0.92);
  const ok=Math.random()<chance;
  u.ax=u.tx; u.ay=u.ty;
  if(!ok){
    u.str=Math.max(0,u.str*0.45);
    if(!silent){ log("war",A.name+" paratroop drop on "+p.name+" was intercepted."); if(attId===state.player||p.owner===state.player) notify(A.name+" paratroop drop on "+p.name+" was intercepted.","war","info"); }
    recountArmy(A);
    return false;
  }
  u.pid=pid; u.dest=-1; u.assault=pid; u.tx=p.cx; u.ty=p.cy; u.fromDrop=true;
  u.str=Math.max(200,u.str*(0.82-aa*0.05));
  recountArmy(A);
  if(!silent){ log("war",A.name+" dropped Paratroopers on "+p.name+" ("+D.name+")."); if(attId===state.player||p.owner===state.player) notify(A.name+" dropped Paratroopers on "+p.name+".","war","info"); }
  if(typeof spawnBurst==="function") spawnBurst(p.cx,p.cy,10,"#dfe7f5",1);
  return true;
}

function bomberStrength(n){
  let s=0;
  for(const u of (state.units||[])) if(u.owner===n.id&&u.str>0&&(normType(u.type)==="bomb"||normType(u.type)==="air")) s+=u.str*(normType(u.type)==="bomb"?1:0.35);
  return s;
}
function canBomb(attId,pid){
  const p=provinces[pid], A=nations[attId];
  if(!p||!A||p.owner===attId)return "Invalid target.";
  if(!atWar(attId,p.owner))return "Declare war first, then order a bombing raid.";
  if(!hasTech(A,"bombers") && bomberStrength(A)<400) return "You need Bombers (research Bomb Groups and buy them in the Shop).";
  if(closestOwnDist(attId,pid)>airRangeDeg(A)+8) return "That province is beyond bomber range. Research Jet Aircraft to extend it.";
  if((A.bombCD||0)>0) return "Bomber wings are rearming ("+A.bombCD+" mo).";
  if(A.money<60) return "Need 60 cr for a bombing raid.";
  return null;
}
function strategicBomb(attId,pid,silent){
  const err=canBomb(attId,pid); if(err){ if(!silent&&attId===state.player) feedback(err,"war",true); return false; }
  const p=provinces[pid], A=nations[attId], D=nations[p.owner];
  A.money-=60; A.bombCD=2;
  const pow=Math.max(0.6, bomberStrength(A)/8000);
  const dmg=clamp(0.03+pow*0.04,0.03,0.1);
  p.pop*=(1-dmg*0.7); p.dev=Math.max(0.25,p.dev*(1-dmg)); p.wealth=Math.max(0.15,(p.wealth||1)*(1-dmg*0.8)); p.flash=1;
  if(D) D.army=Math.max(0,D.army*(1-dmg*0.35));
  for(const u of (state.units||[])) if(u.pid===pid&&u.owner===p.owner) u.str=Math.max(0,u.str*(1-dmg*0.25));
  if(typeof damageBasesAt==="function") damageBasesAt(pid, 28);
  if(typeof spawnBurst==="function") spawnBurst(p.cx,p.cy,12,"#c44a2a",1.2);
  if(!silent){ log("war",A.name+" bombed "+p.name+" ("+(D&&D.name)+") for 60 cr."); if(attId===state.player||p.owner===state.player) notify(A.name+" bombed "+p.name+".","war","info"); }
  bumpMap();
  return true;
}
function canMissile(attId,pid){
  const p=provinces[pid], A=nations[attId];
  if(!p||!A||p.owner===attId)return "Invalid target.";
  if(!atWar(attId,p.owner))return "Declare war first, then fire missiles.";
  if(!hasTech(A,"missiles")&&!hasTech(A,"delivery")) return "Research Guided Missiles (or Delivery Systems) first.";
  if(closestOwnDist(attId,pid)>missileRangeDeg(A)) return "Out of missile range.";
  if((A.missileCD||0)>0) return "Missile batteries are reloading ("+A.missileCD+" mo).";
  if(A.money<90) return "Need 90 cr for a missile strike.";
  return null;
}
function launchMissile(attId,pid,silent){
  const err=canMissile(attId,pid); if(err){ if(!silent&&attId===state.player) feedback(err,"war",true); return false; }
  const p=provinces[pid], A=nations[attId], D=nations[p.owner];
  A.money-=90; A.missileCD=3;
  const dmg=0.08;
  p.pop*=0.94; p.dev=Math.max(0.22,p.dev*0.9); p.wealth=Math.max(0.15,(p.wealth||1)*0.9); p.flash=1.15;
  if(D) D.army=Math.max(0,D.army*0.93);
  for(const u of (state.units||[])) if(u.pid===pid&&u.owner===p.owner) u.str=Math.max(0,u.str*0.88);
  if(typeof damageBasesAt==="function") damageBasesAt(pid, 40);
  if(typeof spawnBurst==="function") spawnBurst(p.cx,p.cy,14,"#e07030",1.3);
  if(!silent){ log("war",A.name+" struck "+p.name+" with missiles (90 cr)."); if(attId===state.player||p.owner===state.player) notify(A.name+" struck "+p.name+" with missiles.","war","info"); }
  bumpMap();
  return true;
}
function aiMaybeDistantStrike(n){
  if(!n||!n.alive||n.id===state.player)return;
  if(!n.wars.length)return;
  const pers=n.personality||"peaceful";
  if(pers==="peaceful")return;
  if(Math.random()>((pers==="expansionist"?0.08:0.04)))return;
  const oid=n.wars[0], o=nations[oid]; if(!o)return;
  const targets=provinces.filter(p=>p.owner===oid);
  if(!targets.length)return;
  const p=targets.sort((a,b)=>b.pop-a.pop)[0];
  if(hasTech(n,"airborne") && (state.units||[]).some(u=>u.owner===n.id&&normType(u.type)==="para") && !warPairs(n.id,oid).length && Math.random()<0.35){
    if(!canDrop(n.id,p.id)) dropParatroops(n.id,p.id,true);
    return;
  }
  if(hasTech(n,"missiles")||hasTech(n,"delivery")){ if(!canMissile(n.id,p.id)) launchMissile(n.id,p.id,true); return; }
  if(hasTech(n,"bombers")){ if(!canBomb(n.id,p.id)) strategicBomb(n.id,p.id,true); }
}



/* ===== Military & Naval bases; paid recruitment only ===== */
function ensureBases(){
  if(!state.bases) state.bases=[];
  if(!state.nextBaseId) state.nextBaseId=1;
}
function isNavalRecruit(type){
  type=normType(type);
  return !!(typeof SHIP_TYPES!=="undefined"&&SHIP_TYPES[type]) || type==="marine";
}
function basesOf(nid, kind, incBuild){
  ensureBases();
  return state.bases.filter(b=>{
    if(b.owner!==nid)return false;
    if(kind&&b.kind!==kind)return false;
    const p=provinces[b.pid];
    if(!p||p.owner!==nid)return false;
    if(!incBuild && (b.buildLeft||0)>0 && !b.pendingLevel) return false;
    return true;
  });
}
function baseAt(pid, kind){
  ensureBases();
  return state.bases.find(b=>b.pid===pid&&(!kind||b.kind===kind)&&provinces[b.pid]&&provinces[b.pid].owner===b.owner);
}
function baseById(id){ ensureBases(); return state.bases.find(b=>b.id===id); }
function baseSlots(b){ return b?Math.max(1,(b.level|0))+1:0; }
function baseSpeed(b){ return b?1+Math.max(0,(b.level||1)-1)*0.25:1; }
function baseUpkeepOf(b){
  if(!b)return 0;
  const u=(b.kind==="nav"?8:6)*Math.max(1,b.level||1);
  return (b.buildLeft||0)>0 && !b.pendingLevel?u*0.35:u;
}
function nationBaseUpkeep(nid){
  ensureBases();
  let s=0;
  for(const b of state.bases) if(b.owner===nid) s+=baseUpkeepOf(b);
  return s;
}
function baseFoundCost(kind){ return kind==="nav"?280:220; }
function baseUpgradeCost(level){ return level<=1?180:260; }
function baseFoundTime(kind){ return kind==="nav"?5:4; }
function baseUpgradeTime(level){ return level<=1?3:4; }

function canPlaceBase(nid,pid,kind){
  const p=provinces[pid], n=nations[nid];
  if(!p||!n||p.owner!==nid) return "You can only build a base on land you own.";
  if(kind==="nav"&&!p.coastal) return "Naval bases must be placed on a coastal province.";
  if((state.bases||[]).some(b=>b.pid===pid&&b.kind===kind&&(b.owner===nid||provinces[b.pid]&&provinces[b.pid].owner===nid))) return "This province already has a "+(kind==="nav"?"naval":"military")+" base.";
  const cost=baseFoundCost(kind);
  if((n.money||0)<cost) return "Need "+fmt(cost)+" cr to found this "+(kind==="nav"?"naval":"military")+" base.";
  return null;
}
function placeBase(nid,pid,kind,silent,instant){
  const n=nations[nid], p=provinces[pid];
  if(!n||!p)return null;
  if(!instant){
    const err=canPlaceBase(nid,pid,kind);
    if(err){ if(!silent&&nid===state.player) feedback(err,"war",true); return null; }
    n.money-=baseFoundCost(kind);
  }
  ensureBases();
  const b={id:state.nextBaseId++, owner:nid, pid, kind:kind==="nav"?"nav":"mil", level:1, buildLeft:instant?0:baseFoundTime(kind), pendingLevel:0, hp:100};
  state.bases.push(b);
  if(!silent){
    const when=instant?"":(" Construction will take "+baseFoundTime(kind)+" months ("+fmt(baseFoundCost(kind))+" cr).");
    log("sys",n.name+" founded a "+(b.kind==="nav"?"naval":"military")+" base in "+p.name+"."+when);
    if(nid===state.player) feedback((b.kind==="nav"?"Naval":"Military")+" base planned in "+p.name+" — "+(instant?"ready.":fmt(baseFoundCost(kind))+" cr, "+baseFoundTime(kind)+" mo."),"good",false);
  }
  return b;
}
function canUpgradeBase(b){
  if(!b)return "No base selected.";
  if((b.buildLeft||0)>0 && !b.pendingLevel) return "This base is still under construction.";
  if((b.buildLeft||0)>0 && b.pendingLevel) return "An upgrade is already underway.";
  if((b.level||1)>=3) return "This base is fully upgraded (level 3).";
  const n=nations[b.owner];
  const cost=baseUpgradeCost(b.level);
  if(!n||(n.money||0)<cost) return "Need "+fmt(cost)+" cr to upgrade this base.";
  return null;
}
function upgradeBase(id,silent){
  const b=baseById(id); if(!b)return false;
  const err=canUpgradeBase(b);
  if(err){ if(!silent&&b.owner===state.player) feedback(err,"war",true); return false; }
  const n=nations[b.owner];
  const cost=baseUpgradeCost(b.level);
  n.money-=cost;
  b.pendingLevel=(b.level||1)+1;
  b.buildLeft=baseUpgradeTime(b.level);
  if(!silent&&b.owner===state.player) feedback("Upgrading "+(b.kind==="nav"?"naval":"military")+" base in "+provinces[b.pid].name+" to level "+b.pendingLevel+" ("+fmt(cost)+" cr, "+b.buildLeft+" mo).","good",false);
  return true;
}
function destroyBase(b,reason,silent){
  if(!b)return;
  ensureBases();
  const p=provinces[b.pid], n=nations[b.owner];
  state.bases=state.bases.filter(x=>x.id!==b.id);
  if(!silent){
    log("war",(n?n.name+"'s ":"")+(b.kind==="nav"?"naval":"military")+" base"+(p?" in "+p.name:"")+" was "+(reason||"destroyed")+".");
    if(n&&(n.id===state.player|| (p&&p.owner===state.player))) notify((n.name+"'s ")+(b.kind==="nav"?"naval":"military")+" base was "+(reason||"destroyed")+".","war","info");
  }
}
function captureBasesAt(pid, newOwner, oldOwner){
  ensureBases();
  for(const b of state.bases.slice()){
    if(b.pid!==pid)continue;
    if(Math.random()<0.22){ destroyBase(b,"destroyed in the fighting",false); continue; }
    b.owner=newOwner;
    if((b.level||1)>1 && Math.random()<0.45) b.level=b.level-1;
    b.hp=Math.max(25,Math.round((b.hp||100)*0.7));
    b.buildLeft=0; b.pendingLevel=0;
    const p=provinces[pid], A=nations[newOwner];
    if(A&&p) log("cap",A.name+" captured a "+(b.kind==="nav"?"naval":"military")+" base in "+p.name+".");
  }
}
function tickBases(){
  ensureBases();
  // drop bases on land no longer owned and not mid-capture handled
  for(const b of state.bases.slice()){
    const p=provinces[b.pid];
    if(!p||!nations[b.owner]||!nations[b.owner].alive){ destroyBase(b,"lost",true); continue; }
    if(p.owner!==b.owner) b.owner=p.owner;
  }
  for(const b of state.bases){
    if((b.buildLeft||0)>0){
      b.buildLeft--;
      if(b.buildLeft<=0){
        if(b.pendingLevel){ b.level=b.pendingLevel; b.pendingLevel=0; }
        const p=provinces[b.pid], n=nations[b.owner];
        if(n&&n.id===state.player&&p) notify((b.kind==="nav"?"Naval":"Military")+" base in "+p.name+" is operational (level "+b.level+").","good","info");
      }
    }
  }
}
function seedNationBases(n){
  if(!n||!n.alive)return;
  if(!basesOf(n.id,"mil",true).length){
    const cap=nProvs(n.id).find(p=>p.capital)||nProvs(n.id)[0];
    if(cap) placeBase(n.id,cap.id,"mil",true,true);
  }
  if(!basesOf(n.id,"nav",true).length){
    const coasts=nProvs(n.id).filter(p=>p.coastal).sort((a,b)=>(b.pop||0)-(a.pop||0));
    if(coasts[0]) placeBase(n.id,coasts[0].id,"nav",true,true);
  }
}
function seedAllBases(){
  ensureBases();
  for(const n of nations) if(n.alive) seedNationBases(n);
}
function trainingAt(baseId){
  let c=0;
  for(const n of nations){
    for(const q of (n.trainQ||[])) if(q.baseId===baseId) c++;
  }
  return c;
}
function pickBaseFor(n, type, preferredPid){
  const kind=isNavalRecruit(type)?"nav":"mil";
  const list=basesOf(n.id,kind,false).slice();
  if(!list.length)return null;
  list.sort((a,b)=>{
    const fa=baseSlots(a)-trainingAt(a.id), fb=baseSlots(b)-trainingAt(b.id);
    if(preferredPid!=null){
      if(a.pid===preferredPid&&fa>0)return -1;
      if(b.pid===preferredPid&&fb>0)return 1;
    }
    return (fb-fa)||(b.level-a.level);
  });
  const open=list.find(b=>baseSlots(b)>trainingAt(b.id));
  return open||null;
}
function noBaseMessage(n,type){
  if(isNavalRecruit(type)) return "Ships and Marines can only be built at a Naval Base. Found one on a coastal province you own.";
  return "Land and air units can only be trained at a Military Base. Found one on a province you own.";
}
function damageBasesAt(pid, amt){
  ensureBases();
  for(const b of state.bases.slice()){
    if(b.pid!==pid)continue;
    b.hp=(b.hp||100)-amt;
    if(b.hp<=0) destroyBase(b,"bombed out",false);
  }
}
function aiBuildBases(n){
  if(!n||!n.alive||n.id===state.player)return;
  if((n.money||0)<260)return;
  if(!basesOf(n.id,"mil",true).length){
    const cap=nProvs(n.id).find(p=>p.capital)||nProvs(n.id)[0];
    if(cap) placeBase(n.id,cap.id,"mil",true,false);
    return;
  }
  const coasts=nProvs(n.id).filter(p=>p.coastal);
  if(coasts.length && !basesOf(n.id,"nav",true).length && (n.money||0)>=baseFoundCost("nav")+40){
    placeBase(n.id,coasts[0].id,"nav",true,false);
    return;
  }
  // occasional extra military base or upgrade
  if(n.wars.length && (n.money||0)>900 && Math.random()<0.08){
    const ups=basesOf(n.id,null,false).filter(b=>!canUpgradeBase(b));
    if(ups.length && Math.random()<0.5){ upgradeBase(ups[0].id,true); return; }
    const taken=new Set(state.bases.filter(b=>b.owner===n.id).map(b=>b.kind+":"+b.pid));
    const spots=nProvs(n.id).filter(p=>!taken.has("mil:"+p.id));
    if(spots.length>2 && basesOf(n.id,"mil",true).length<Math.min(4,1+Math.floor(nProvs(n.id).length/6))){
      spots.sort((a,b)=>(b.pop||0)-(a.pop||0));
      if((n.money||0)>=baseFoundCost("mil")+200) placeBase(n.id,spots[0].id,"mil",true,false);
    }
  }
}

function drawBaseFigs(){
  if(typeof combatShowUnits==="function" && !combatShowUnits()){
    // even zoomed out, draw a tiny mark on bases of the player and capitals
  }
  const show=typeof combatShowUnits==="function"?combatShowUnits():true;
  if(!show||!state.bases)return;
  for(const b of state.bases){
    const p=provinces[b.pid]; if(!p)continue;
    const c=typeof scrOf==="function"?scrOf(p.cx,p.cy):{x:p.cx*view.scale+view.ox,y:p.cy*view.scale+view.oy,vis:true};
    if(!c.vis)continue;
    if(c.x<-30||c.y<-30||c.x>view.cssW+30||c.y>view.cssH+30)continue;
    const nat=nations[b.owner];
    const col=nat?displayColor(nat):"#888";
    const x=c.x+(b.kind==="nav"?8:-10), y=c.y+(b.kind==="nav"?8:-20);
    ctx.save();
    ctx.globalAlpha=(b.buildLeft||0)>0&&!b.pendingLevel?0.55:0.95;
    if(b.kind==="nav"){
      // pier + anchor
      ctx.fillStyle=col; ctx.strokeStyle="rgba(8,12,16,0.85)"; ctx.lineWidth=1.1;
      ctx.beginPath(); ctx.rect(x-6,y-3,12,7); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x,y-7); ctx.lineTo(x,y+7);
      ctx.moveTo(x,y+3); ctx.quadraticCurveTo(x-5,y+7,x-5,y+2);
      ctx.moveTo(x,y+3); ctx.quadraticCurveTo(x+5,y+7,x+5,y+2);
      ctx.moveTo(x-3.5,y-1); ctx.lineTo(x+3.5,y-1);
      ctx.stroke();
    } else {
      // chevron + star block
      ctx.fillStyle=col; ctx.strokeStyle="rgba(8,12,16,0.85)"; ctx.lineWidth=1.1;
      ctx.beginPath();
      ctx.moveTo(x,y-8); ctx.lineTo(x+7,y-2); ctx.lineTo(x+4,y+7); ctx.lineTo(x-4,y+7); ctx.lineTo(x-7,y-2);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle="rgba(255,240,200,0.95)";
      ctx.beginPath();
      const R=2.6;
      for(let i=0;i<5;i++){
        const a=-Math.PI/2+i*Math.PI*2/5;
        const x1=x+Math.cos(a)*R, y1=y-1+Math.sin(a)*R;
        if(i===0) ctx.moveTo(x1,y1); else ctx.lineTo(x1,y1);
        const a2=a+Math.PI/5;
        ctx.lineTo(x+Math.cos(a2)*R*0.4, y-1+Math.sin(a2)*R*0.4);
      }
      ctx.closePath(); ctx.fill();
    }
    if((b.level||1)>1){
      ctx.fillStyle="#f6e3b0"; ctx.font="700 8px Segoe UI,sans-serif";
      ctx.textAlign="center"; ctx.textBaseline="bottom";
      ctx.fillText("L"+b.level,x,y-8);
    }
    ctx.restore();
  }
}


/* ---------------- Boot ---------------- */
window.CROWNFALL={
  getState(){const p=state.player>=0?nations[state.player]:null; return {phase:state.phase,year:state.year,month:state.month,paused:state.paused,player:state.player,nations:nations.filter(n=>n.alive).length,provinces:provinces.length,congress:state.congress.session,openCongress:!!state.congress.open,errors:window.__CF_ERRORS||[],attackTarget:state.attackTarget,navy:p&&p.navy||0,rp:p&&p.rp||0,techs:p&&p.techs||{},puppets:p&&p.puppets||[],invasions:(state.invasions||[]).slice(),history:(state.history||[]).length,achs:Object.keys(loadAchs()),units:(state.units||[]).length,battles:(state.battles||[]).length,autoFront:!!state.autoFront,diff:state.diff||"normal",scenario:state.scenario||"modern",startYear:state.startYear||2026,globeOn:!!state.globeOn,tax:p&&p.tax,manpower:p&&p.manpower||0,rq:(p&&p.rq||[]).length,trainQ:(p&&p.trainQ||[]).length,notify:state.notify||"important",autoAbstain:!!state.autoAbstain,unitStyle:(typeof unitStyle==="function"?unitStyle():(state.unitStyle||"real")),bases:(state.bases||[]).length};},
  startAs, gameTick, newCampaign, openCongress, resolveCongress, declareWar, focusAttack, canReach, canDeclareWar, warPairs,
  pickIso(iso){const n=nations.find(x=>x.iso===iso); if(n){state.phase="pick";startAs(n.id);} return n&&n.id;},
  runTicks(n){for(let i=0;i<n;i++)gameTick();},
  launchNuke, save:snapshot, zoomToNation, toast, openCongress, bindCongressBanner,
  nCount, nations, provinces,
  launchInvasion, canInvade, invasionOdds, invasionCost, navalSuperiority, navyPower, hasPort,
  puppetize, releasePuppet, annexPuppet, isPuppet,
  unlockTech, hasTech, TECHS, ACHIEVEMENTS, loadAchs, unlockAch, renderTech, renderStats, renderEndSummary,
  moveUnit, splitUnit, mergeUnits, mergeSelected, convertUnit, buildFort, seedUnits, seedAllUnits,
  unitsOf, unitsAt, unitById, orderMove, toggleAutoFront, isEncircled, isSupplied,
  getUnits(){return (state.units||[]).map(u=>({id:u.id,owner:u.owner,pid:u.pid,name:provinces[u.pid]&&provinces[u.pid].name,str:u.str,type:u.type,dest:u.dest,supplied:u.supplied!==false}));},
  getBattles(){return (state.battles||[]).map(b=>({...b,name:provinces[b.pid]&&provinces[b.pid].name}));},
  setAutoFront(v){toggleAutoFront(!!v);},
  setDiff(d){state.diff=d||"normal";}, setScenario(id){state.scenario=id||"modern";}, applyScenario, yearsElapsed, diffCfg, SCENARIOS,
  toggleHelp, toggleMusic, startTutorial, endTutorial, fitView,
  toggleGlobe, buyUnit, queueResearch, finishResearch, setTariff, offerTradePact, renderShop, renderTechTree,
  setNotify, notify, feedback, loadNotifyPrefs, setUnitStyle, unitStyle,
  grantAccess, requestAccess, hasAccess, revokeAccess, canDrop, dropParatroops, canBomb, strategicBomb, canMissile, launchMissile, reachAdvice, landPathExists, bestInvasionTarget, canCapture,
  placeBase, upgradeBase, basesOf, baseById, seedAllBases, canPlaceBase, tickUnitMoves, nationBaseUpkeep,
  hitUnit, hitBase, hitProv, unitsInBox, orderAttackBase, installModule, canInstallModule, BASE_MODULES, startTreasury, inPeacePeriod, PEACE_MONTHS, fullUnitPath, pathEtaMonths, damageBase, damageBasesAt, buildingsOf, placeBuilding, BUILDINGS, UnitGL, MP, mpHost, mpJoin, mpSendCmd, mpIsHuman, mpPackSnap, mpApplySnap, mpManualHost, mpManualJoin, researchSlots, researchSpeed, techLockedXor, baseCanTrain, baseHasMod, baseSlots, baseSpeed, issueWalk, zoomToNation,
  TECHS, UTYPE, SHIP_TYPES, UTYPE_NEW, applyTaxTariff, taxIncomeMul, tariffRate,
  weakNeighbor(pid){
    const list=neighNats(pid).filter(i=>nations[i].alive).map(i=>({id:i,iso:nations[i].iso,name:nations[i].name,army:nations[i].army,provs:nCount(i),pow:powerOf(nations[i]),reach:canReach(pid,i),declare:canDeclareWar(pid,i)})).sort((a,b)=>a.pow-b.pow);
    return list;
  },
  ownersOf(nid){return provinces.filter(p=>p.owner===nid).map(p=>p.name);},
  captureOn(nid){return provinces.filter(p=>p.owner===nid).map(p=>({name:p.name,cap:p.capture[String(state.player)]||0}));},
  calcGdp, warPower, isRunaway
};
window.__CF_ERRORS=[];
window.addEventListener("error",e=>window.__CF_ERRORS.push(String(e.message||e)));
window.addEventListener("unhandledrejection",e=>window.__CF_ERRORS.push(String(e.reason||e)));

installEra2();
loadNotifyPrefs();
if(typeof loadUnitStyle==="function") loadUnitStyle();
try{if(tutorialSeen())state.tipsOn=false;}catch(e){}
resize(); fitView();
if(state.globeOn) toggleGlobe(true);
$("tCont").disabled=!hasSave();
syncNotifyUI();
requestAnimationFrame(frame);

const params=new URLSearchParams(location.search);
if(params.get("test")==="1"){
  $("title").style.display="none"; state.tipsOn=false;
  newCampaign();
  const usa=nations.find(n=>n.iso==="USA")||nations[0];
  startAs(usa.id);
  state.paused=false;
  window.CROWNFALL.runTicks(18);
  document.body.dataset.test="ok";
  document.body.dataset.provinces=String(provinces.length);
  document.body.dataset.nations=String(nations.length);
  document.body.dataset.errors=String((window.__CF_ERRORS||[]).length);
}

/* ===== Procedural WebGL unit models + Canvas2D 3D fallback (no external assets) ===== */
var UnitMesh={
  _box(x0,y0,z0,x1,y1,z1, tris){
    const f=[
      [x0,y0,z1,x1,y0,z1,x1,y1,z1,x0,y1,z1, 0,0,1],
      [x1,y0,z0,x0,y0,z0,x0,y1,z0,x1,y1,z0, 0,0,-1],
      [x0,y1,z1,x1,y1,z1,x1,y1,z0,x0,y1,z0, 0,1,0],
      [x0,y0,z0,x1,y0,z0,x1,y0,z1,x0,y0,z1, 0,-1,0],
      [x1,y0,z1,x1,y0,z0,x1,y1,z0,x1,y1,z1, 1,0,0],
      [x0,y0,z0,x0,y0,z1,x0,y1,z1,x0,y1,z0, -1,0,0]
    ];
    for(const q of f){
      const n=[q[12],q[13],q[14]];
      const v=[[q[0],q[1],q[2]],[q[3],q[4],q[5]],[q[6],q[7],q[8]],[q[9],q[10],q[11]]];
      for(const idx of [0,1,2,0,2,3]){
        const a=v[idx];
        tris.push(a[0],a[1],a[2], n[0],n[1],n[2]);
      }
    }
  },
  _make(fn){
    const tris=[]; fn(tris);
    return tris;
  },
  init(){
    if(this.ready)return;
    const box=this._box.bind(this);
    const body=(t,sx=1,sy=1,sz=1,hx=0)=>{ // standing person
      box(-0.16*sx,0.0,-0.1*sz,0.16*sx,0.52*sy,0.1*sz,t);
      box(-0.12*sx,0.52*sy,-0.12*sz+hx,0.12*sx,0.82*sy,0.12*sz+hx,t);
      box(-0.36*sx,0.28*sy,-0.07*sz,0.36*sx,0.48*sy,0.07*sz,t);
    };
    const rifle=(t)=>{ body(t); box(0.14,0.30,-0.48,0.22,0.40,0.28,t); box(0.15,0.33,0.28,0.20,0.37,0.42,t); };
    const sniper=(t)=>{ // prone, long rifle
      box(-0.18,0.02,-0.55,0.18,0.22,0.45,t);
      box(-0.12,0.16,0.32,0.12,0.36,0.62,t);
      box(-0.06,0.12,-1.15,0.06,0.20,0.55,t);
      box(-0.07,0.16,-0.15,0.07,0.28,0.05,t);
    };
    const medic=(t)=>{ body(t,1,1,1,0); box(-0.16,0.22,0.12,0.16,0.48,0.32,t); };
    const cross=(t)=>{ box(-0.06,0.0,-0.22,0.06,0.08,0.22,t); box(-0.22,0.0,-0.06,0.22,0.08,0.06,t); };
    const eng=(t)=>{ body(t); box(-0.28,0.0,-0.22,0.05,0.22,0.22,t); box(0.22,0.32,-0.08,0.55,0.42,0.08,t); box(0.48,0.28,-0.18,0.58,0.48,0.18,t); };
    const mg=(t)=>{ // kneeling + wide gun
      box(-0.18,0.0,-0.16,0.18,0.32,0.16,t);
      box(-0.12,0.32,-0.12,0.12,0.58,0.12,t);
      box(-0.35,0.22,-0.10,0.20,0.36,0.12,t);
      box(-0.08,0.18,-0.7,0.28,0.32,0.4,t);
      box(0.10,0.14,-0.22,0.42,0.22,0.22,t);
    };
    const at=(t)=>{ body(t); box(-0.05,0.38,-0.15,0.85,0.50,0.15,t); box(0.70,0.36,-0.10,1.05,0.52,0.10,t); };
    const aa=(t)=>{ // gun carriage, vertical barrel
      box(-0.45,0.0,-0.35,0.45,0.18,0.35,t);
      box(-0.16,0.18,-0.16,0.16,0.38,0.16,t);
      box(-0.07,0.30,-0.07,0.07,1.25,0.07,t);
      box(-0.12,1.12,-0.12,0.12,1.32,0.12,t);
    };
    const sf=(t)=>{ // slimmer, beret, short SMG
      box(-0.14,0.0,-0.09,0.14,0.52,0.09,t);
      box(-0.11,0.52,-0.11,0.11,0.78,0.11,t);
      box(-0.16,0.74,-0.14,0.16,0.84,0.14,t);
      box(-0.30,0.30,-0.06,0.30,0.46,0.06,t);
      box(0.12,0.32,-0.28,0.20,0.40,0.18,t);
    };
    const para=(t)=>{ body(t); box(-0.55,0.95,-0.55,0.55,1.12,0.55,t); box(-0.62,0.88,-0.08,0.62,0.98,0.08,t); box(-0.08,0.80,-0.62,0.08,0.90,0.62,t); box(-0.04,0.72,-0.04,0.04,0.96,0.04,t); };
    const marine=(t)=>{ body(t,1.05,1,1.05,0); box(-0.18,0.74,-0.16,0.18,0.90,0.16,t); box(-0.14,0.20,0.10,0.14,0.48,0.28,t); };
    const arm=(t)=>{ // tank: hull, tracks, turret, barrel
      box(-0.95,0.0,-0.58,0.95,0.22,0.58,t);
      box(-0.80,0.18,-0.48,0.80,0.48,0.48,t);
      box(-0.32,0.48,-0.30,0.36,0.78,0.30,t);
      box(0.30,0.56,-0.09,1.25,0.68,0.09,t);
      box(-0.70,0.08,-0.62,0.70,0.28, -0.48,t);
      box(-0.70,0.08,0.48,0.70,0.28,0.62,t);
    };
    const art=(t)=>{ // howitzer, trails, wheels
      box(-0.7,0.0,-0.22,0.15,0.16,0.22,t);
      box(-0.35,0.10,-0.18,0.25,0.32,0.18,t);
      box(0.10,0.22,-0.08,1.35,0.34,0.08,t);
      box(-0.55,0.0,-0.42,-0.25,0.28,-0.18,t);
      box(-0.55,0.0,0.18,-0.25,0.28,0.42,t);
    };
    const air=(t)=>{ // fighter: slim fuselage, swept wings, tail
      box(-0.95,0.30,-0.10,0.95,0.46,0.10,t);
      box(-0.15,0.28,-0.85,0.35,0.40,0.85,t);
      box(-0.85,0.40,-0.05,-0.55,0.72,0.05,t);
      box(-0.90,0.32,-0.35,-0.55,0.40,0.35,t);
      box(0.55,0.34,-0.08,1.05,0.44,0.08,t);
    };
    const bomb=(t)=>{ // bomber: fat fuselage, long wings, twin engines
      box(-1.15,0.22,-0.18,1.05,0.48,0.18,t);
      box(-0.25,0.20,-1.15,0.45,0.40,1.15,t);
      box(-0.05,0.38,-0.12,0.15,0.62,0.12,t);
      box(-0.15,0.16,-0.70,0.25,0.36,-0.48,t);
      box(-0.15,0.16,0.48,0.25,0.36,0.70,t);
    };
    const transport=(t)=>{ // high-wing cargo, boxy
      box(-1.05,0.18,-0.28,1.05,0.55,0.28,t);
      box(-0.15,0.50,-1.05,0.35,0.62,1.05,t);
      box(-1.05,0.30,-0.06,-0.75,0.72,0.06,t);
      box(0.70,0.22,-0.16,1.20,0.42,0.16,t);
    };
    const dd=(t)=>{ // destroyer: long thin hull, one stack
      box(-1.6,0.0,-0.22,1.6,0.22,0.22,t);
      box(-0.3,0.22,-0.14,0.55,0.55,0.14,t);
      box(0.10,0.55,-0.08,0.28,0.85,0.08,t);
      box(0.7,0.22,-0.08,1.2,0.34,0.08,t);
    };
    const cl=(t)=>{ // cruiser: longer, two turrets
      box(-1.9,0.0,-0.26,1.9,0.24,0.26,t);
      box(-0.5,0.24,-0.16,0.7,0.52,0.16,t);
      box(-1.2,0.22,-0.14,-0.6,0.42,0.14,t);
      box(0.8,0.22,-0.14,1.4,0.42,0.14,t);
      box(-1.15,0.36,-0.06,-0.4,0.46,0.06,t);
    };
    const bb=(t)=>{ // battleship: huge, three turrets
      box(-2.3,0.0,-0.34,2.3,0.26,0.34,t);
      box(-0.6,0.26,-0.20,0.7,0.58,0.20,t);
      box(-1.8,0.22,-0.22,-1.0,0.48,0.22,t);
      box(1.0,0.22,-0.22,1.8,0.48,0.22,t);
      box(-0.15,0.58,-0.12,0.15,0.95,0.12,t);
      box(-1.7,0.42,-0.08,-0.5,0.52,0.08,t);
      box(0.5,0.42,-0.08,1.7,0.52,0.08,t);
    };
    const cv=(t)=>{ // carrier: flat deck + island
      box(-2.2,0.0,-0.45,2.2,0.22,0.45,t);
      box(-2.1,0.22,-0.42,2.1,0.30,0.42,t);
      box(0.5,0.30,0.18,1.2,0.85,0.42,t);
      box(-0.3,0.30,-0.08,0.4,0.40,0.08,t);
    };
    const ss=(t)=>{ // submarine: cigar + sail
      box(-1.5,0.04,-0.18,1.5,0.28,0.18,t);
      box(-0.2,0.28,-0.10,0.25,0.58,0.10,t);
      box(0.8,0.16,-0.04,1.55,0.24,0.04,t);
    };
    const tent=(t)=>{ box(-0.7,0.0,-0.55,0.7,0.45,0.55,t); box(-0.15,0.45,-0.15,0.15,0.7,0.15,t); };
    this.meshes={
      rifle:this._make(rifle), sniper:this._make(sniper), medic:this._make(medic),
      cross:this._make(cross),
      eng:this._make(eng), mg:this._make(mg), at:this._make(at), aa:this._make(aa),
      sf:this._make(sf), para:this._make(para), marine:this._make(marine),
      arm:this._make(arm), art:this._make(art), air:this._make(air), bomb:this._make(bomb),
      transport:this._make(transport), tent:this._make(tent),
      inf:this._make(rifle),
      dd:this._make(dd), cl:this._make(cl), bb:this._make(bb), cv:this._make(cv), ss:this._make(ss)
    };
    this.ready=true;

  }
};

var UnitGL={
  ok:false, gl:null, canv:null, prog:null, ext:null, meshes:{},
  maxInst:800, data:null, fail:"not started", info:"", shaderLog:"",
  init(){
    this.fail="not started"; this.ok=false; this.info="";
    try{
      this.canv=$("c3d");
      if(!this.canv){
        this.canv=document.createElement("canvas");
        this.canv.id="c3d";
        const wrap=$("mapwrap");
        if(!wrap){ this.fail="Map area missing — cannot create a 3D canvas."; return; }
        wrap.insertBefore(this.canv, $("tip")||null);
      }
      this.canv.style.pointerEvents="none";
      const opt={alpha:true,antialias:true,depth:true,premultipliedAlpha:false,preserveDrawingBuffer:false,powerPreference:"high-performance"};
      let gl=null, is2=false, how="";
      try{ gl=this.canv.getContext("webgl2",opt); if(gl){is2=true; how="webgl2";} }catch(e){ how="webgl2 threw: "+(e&&e.message||e); }
      if(!gl){
        try{ gl=this.canv.getContext("webgl",opt); if(gl) how="webgl1"; }catch(e){ how+=(how?"; ":"")+"webgl1 threw: "+(e&&e.message||e); }
      }
      if(!gl){
        try{ gl=this.canv.getContext("experimental-webgl",opt); if(gl) how="experimental-webgl"; }catch(e){ how+=(how?"; ":"")+"experimental-webgl threw: "+(e&&e.message||e); }
      }
      if(!gl){
        this.fail="WebGL is not available ("+(how||"all context requests returned null")+"). Using the Canvas 3D fallback so units still look 3D.";
        return;
      }
      this.gl=gl; this.is2=is2; this.info=how;
      try{
        const dbg=gl.getExtension("WEBGL_debug_renderer_info");
        if(dbg){
          const vend=gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL);
          const rend=gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
          this.info=how+" · "+vend+" · "+rend;
        }
      }catch(e){}
      if(!is2){
        this.ext=gl.getExtension("ANGLE_instanced_arrays");
        if(!this.ext){
          this.fail="This GPU has no instanced-draw support (ANGLE_instanced_arrays). Using the Canvas 3D fallback.";
          return;
        }
      }
      if(!this._compile()){
        this.fail="WebGL shaders failed"+(this.shaderLog?": "+this.shaderLog:".")+" Using the Canvas 3D fallback.";
        return;
      }
      this._makeMeshes();
      this.resize();
      this.ok=true;
      this.fail="";
    }catch(e){
      this.ok=false;
      this.fail="WebGL exception: "+(e&&e.message||e)+". Using the Canvas 3D fallback.";
    }
  },
  resize(){
    if(!this.canv)return;
    const wrap=$("mapwrap"); if(!wrap)return;
    const r=wrap.getBoundingClientRect();
    const dpr=Math.min(2,window.devicePixelRatio||1);
    this.canv.width=Math.max(1,r.width*dpr);
    this.canv.height=Math.max(1,r.height*dpr);
    this.canv.style.width=r.width+"px";
    this.canv.style.height=r.height+"px";
    if(this.gl) this.gl.viewport(0,0,this.canv.width,this.canv.height);
    this.w=r.width; this.h=r.height; this.dpr=dpr;
  },
  _compile(){
    const gl=this.gl;
    const vs=`attribute vec3 aPos; attribute vec3 aNrm;
attribute vec3 iPos; attribute vec3 iCol; attribute float iScl; attribute float iRot; attribute float iBob;
uniform vec2 uRes;
varying vec3 vCol;
void main(){
  float c=cos(iRot), s=sin(iRot);
  vec3 p=aPos;
  p.xz=vec2(c*p.x+s*p.z, -s*p.x+c*p.z);
  p.y+=iBob;
  p*=iScl;
  vec3 n=aNrm;
  n.xz=vec2(c*n.x+s*n.z, -s*n.x+c*n.z);
  float light=0.42+0.58*max(0.0, dot(normalize(n), normalize(vec3(0.35,0.85,0.45))));
  vCol=iCol*light;
  vec2 scr=iPos.xy + vec2(p.x, -p.y - p.z*0.35);
  vec2 clip=(scr/uRes)*2.0-1.0;
  gl_Position=vec4(clip.x, -clip.y, (iPos.z+p.z)*0.001, 1.0);
}`;
    const fs=`precision mediump float; varying vec3 vCol; void main(){ gl_FragColor=vec4(vCol,1.0); }`;
    const vsO=gl.createShader(gl.VERTEX_SHADER); gl.shaderSource(vsO,vs); gl.compileShader(vsO);
    if(!gl.getShaderParameter(vsO,gl.COMPILE_STATUS)){ this.shaderLog=gl.getShaderInfoLog(vsO)||"vertex compile"; return false; }
    const fsO=gl.createShader(gl.FRAGMENT_SHADER); gl.shaderSource(fsO,fs); gl.compileShader(fsO);
    if(!gl.getShaderParameter(fsO,gl.COMPILE_STATUS)){ this.shaderLog=gl.getShaderInfoLog(fsO)||"fragment compile"; return false; }
    const p=gl.createProgram(); gl.attachShader(p,vsO); gl.attachShader(p,fsO); gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS)){ this.shaderLog=gl.getProgramInfoLog(p)||"link"; return false; }
    this.prog=p;
    this.loc={
      aPos:gl.getAttribLocation(p,"aPos"), aNrm:gl.getAttribLocation(p,"aNrm"),
      iPos:gl.getAttribLocation(p,"iPos"), iCol:gl.getAttribLocation(p,"iCol"),
      iScl:gl.getAttribLocation(p,"iScl"), iRot:gl.getAttribLocation(p,"iRot"), iBob:gl.getAttribLocation(p,"iBob"),
      uRes:gl.getUniformLocation(p,"uRes")
    };
    return true;
  },
  _makeMeshes(){
    UnitMesh.init();
    const gl=this.gl;
    this.meshes={};
    for(const k of Object.keys(UnitMesh.meshes)){
      const src=UnitMesh.meshes[k];
      const ab=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,ab);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(src), gl.STATIC_DRAW);
      this.meshes[k]={buf:ab, n:src.length/6, stride:24};
    }
    this.ibuf=gl.createBuffer();
    this.data=new Float32Array(this.maxInst*9);
  },
  _hex(c){
    const s=String(c||"#888").replace("#","");
    const n=s.length===3?s[0]+s[0]+s[1]+s[1]+s[2]+s[2]:s;
    return [parseInt(n.slice(0,2),16)/255, parseInt(n.slice(2,4),16)/255, parseInt(n.slice(4,6),16)/255];
  },
  draw(now){
    if(!this.ok||!this.gl) return;
    if(typeof unitStyle==="function" && unitStyle()==="nato"){ this._clear(); return; }
    const gl=this.gl;
    if(this.w!==view.cssW||this.h!==view.cssH) this.resize();
    gl.viewport(0,0,this.canv.width,this.canv.height);
    gl.clearColor(0,0,0,0);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    const groups={};
    const add=(typ,x,y,z,col,scl,rot,bob)=>{
      typ=typ||"rifle";
      if(!this.meshes[typ]) typ="rifle";
      if(!groups[typ]) groups[typ]=[];
      groups[typ].push(x,y,z,col[0],col[1],col[2],scl,rot,bob);
    };
    const figs=typeof collectUnitFigures==="function"?collectUnitFigures(now):[];
    for(const f of figs) add(f.typ,f.x,f.y,0,this._hex(f.col),f.scl,f.rot,f.bob);
    gl.useProgram(this.prog);
    gl.uniform2f(this.loc.uRes, view.cssW, view.cssH);
    const va=this.is2
      ?(loc,sz,st,off,div)=>{ gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc,sz,gl.FLOAT,false,st,off); gl.vertexAttribDivisor(loc,div); }
      :(loc,sz,st,off,div)=>{ gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc,sz,gl.FLOAT,false,st,off); this.ext.vertexAttribDivisorANGLE(loc,div); };
    for(const typ of Object.keys(groups)){
      const arr=groups[typ];
      const n=arr.length/9; if(!n)continue;
      const mesh=this.meshes[typ]; if(!mesh)continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
      va(this.loc.aPos, 3, 24, 0, 0);
      va(this.loc.aNrm, 3, 24, 12, 0);
      const instN=Math.min(n,this.maxInst);
      const f=this.data;
      for(let i=0;i<instN*9;i++) f[i]=arr[i];
      gl.bindBuffer(gl.ARRAY_BUFFER, this.ibuf);
      gl.bufferData(gl.ARRAY_BUFFER, f.subarray(0, instN*9), gl.DYNAMIC_DRAW);
      const S=36;
      va(this.loc.iPos, 3, S, 0, 1);
      va(this.loc.iCol, 3, S, 12, 1);
      va(this.loc.iScl, 1, S, 24, 1);
      va(this.loc.iRot, 1, S, 28, 1);
      va(this.loc.iBob, 1, S, 32, 1);
      if(this.is2) gl.drawArraysInstanced(gl.TRIANGLES, 0, mesh.n, instN);
      else this.ext.drawArraysInstancedANGLE(gl.TRIANGLES, 0, mesh.n, instN);
    }
  },
  _clear(){
    if(!this.gl)return;
    const gl=this.gl;
    gl.viewport(0,0,this.canv.width,this.canv.height);
    gl.clearColor(0,0,0,0); gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  }
};

function collectUnitFigures(now){
  const out=[];
  const t=(now||performance.now())/1000;
  const figS=(typeof figureScale==="function"?figureScale():1)*1.3;
  const close=typeof combatZoomedIn==="function"?combatZoomedIn(): (view&&view.scale>=0.4);
  const colOf=nat=>(typeof displayColor==="function"?displayColor(nat):nat&&nat.color)||"#888";
  // every unit is drawn on its own — never a single shared token for a stack
  // v1.7: units parked in a province fan out in an arc beside their base (or below the
  // province name) instead of piling onto the name label.
  const fan={};
  {
    const groups={};
    for(const u of (state.units||[])){
      if(!u||u.str<=0) continue;
      const p=provinces[u.pid]; if(!p) continue;
      const moving=u.dest>=0&&u.dest!==u.pid&&!(u._hold);
      if(moving||u.ax==null) continue;
      if(Math.hypot(u.ax-p.cx,u.ay-p.cy)>3) continue;
      const k=u.pid+":"+u.owner; (groups[k]=groups[k]||[]).push(u);
    }
    for(const k in groups){
      const g=groups[k].sort((a,b)=>(a.id||0)-(b.id||0));
      const p=provinces[g[0].pid], owner=g[0].owner;
      const c=scrOf(p.cx,p.cy); if(!c||!c.vis) continue;
      let ax=c.x, ay=c.y+4, dx=0, dy=1;
      if(typeof hqLabelDodge==="function"){ const d=hqLabelDodge(ax,ay); ay=d.y; }
      const b=(state.bases||[]).find(x=>x.pid===p.id&&x.owner===owner);
      if(b && typeof baseWorldPos==="function"){
        const w=baseWorldPos(b), bs=scrOf(w.x,w.y);
        if(bs&&bs.vis){ if(typeof hqLabelDodge==="function"){ const d=hqLabelDodge(bs.x,bs.y); bs.x=d.x; bs.y=d.y; } ax=bs.x; ay=bs.y; dx=bs.x-c.x; dy=bs.y-c.y; const L=Math.hypot(dx,dy); if(L>2){dx/=L;dy/=L;} else {dx=0;dy=1;} }
      }
      const step=Math.max(34*figS, 12);           // spacing between units, in screen pixels
      let i=0, row=0;
      while(i<g.length){
        const n=3+row*2, R=step*(1.15+row*0.9), spread=Math.min(1.3, 0.36*(n-1));
        for(let j=0;j<n&&i<g.length;j++,i++){
          const ang=Math.atan2(dy,dx)+(n>1?(j/(n-1)-0.5)*2*spread:0);
          fan[g[i].id]={x:ax+Math.cos(ang)*R, y:ay+Math.sin(ang)*R*0.8+10};
        }
        row++;
      }
    }
  }
  for(const u of (state.units||[])){
    if(!u||u.str<=0)continue;
    const nat=nations[u.owner]; if(!nat)continue;
    let p=scrOf(u.ax,u.ay); if(!p||!p.vis)continue;
    if(fan[u.id]) p={x:fan[u.id].x, y:fan[u.id].y, vis:true};
    if(p.x<-60||p.y<-60||p.x>view.cssW+60||p.y>view.cssH+60)continue;
    if(u._down>0.85 && (u.str||0)<=0) continue;
    const typ=typeof normType==="function"?normType(u.type):(u.type||"rifle");
    const col=colOf(nat);
    const loco=u.loco|| (typeof unitLocomotion==="function"?unitLocomotion(typ):"walk");
    const moving=u.dest>=0&&u.dest!==u.pid && !(u._hold) && !u._firing;
    const face=u.facing!=null?u.facing:0;
    // map facing (world) to model yaw: screen is already projected, use a stable yaw
    const rot=loco==="fly"?(moving?face*0.15:Math.sin(t*2+u.id)*0.08)
      : loco==="sail"?(moving?0.05:Math.sin(t*1.2+u.id)*0.08)
      : loco==="drive"?(moving?Math.sin(t*10+u.id)*0.04:0)
      : (moving?Math.sin(t*8+u.id)*0.22:0);
    const showStr=u.visStr!=null?Math.min(u.str,u.visStr):u.str;
    const nFigs=close?Math.min(5, Math.max(u.str>0?1:0, Math.round(Math.sqrt((showStr||800)/900)))):Math.min(3, Math.max(u.str>0?1:0, Math.round((showStr||800)/2500)));
    const baseScl=10.2*figS*(typ==="arm"||typ==="art"?1.25: typ==="aa"?1.15: typ==="air"||typ==="bomb"||typ==="transport"?1.35: typ==="bb"||typ==="cv"?1.4: typ==="sniper"?1.05:1);
    const recoil=(u.recoil||0), flinch=(u.flinch||0);
    const kickX= -Math.cos(face)*recoil*5 + ((u.id||0)%3-1)*flinch*1.4;
    const kickY= -Math.sin(face)*recoil*3;
    for(let i=0;i<nFigs;i++){
      const ox=(i-(nFigs-1)/2)*(fan[u.id]?6.5:12)*figS + kickX;
      const oy=(i%2)*4*figS + kickY + flinch*2;
      let bob=0, fly=0, yaw=rot;
      if(u._firing||u.aimId!=null) yaw=face*0.25 + (recoil?-0.2:0);
      if(loco==="walk"){
        bob=moving?Math.abs(Math.sin(t*9+i+u.id))*2.1:Math.sin(t*1.4+i)*0.3;
        yaw=moving?Math.sin(t*8+i)*0.22:0;
      } else if(loco==="drive"){
        bob=moving?Math.sin(t*14+i)*0.35:0;
      } else if(loco==="fly"){
        fly=12+Math.sin(t*3+i+u.id)*3;
        bob=Math.sin(t*2.2+i)*0.8;
        yaw=moving?Math.sin(t*2+i)*0.12:Math.sin(t*1.4+i)*0.1;
      } else if(loco==="sail"){
        bob=Math.sin(t*1.6+i+u.id)*0.7;
        yaw=Math.sin(t*1.3+i)*0.1;
      }
      const typDraw=(typ==="sniper"&&!moving)?"sniper":typ;
      out.push({typ:typDraw,x:p.x+ox,y:p.y-10-fly+oy,col,scl:baseScl,rot:yaw,bob,uid:u.id,owner:u.owner,loco});
      if(typ==="medic"){
        out.push({typ:"cross",x:p.x+ox,y:p.y-10-fly+oy-baseScl*0.95,col:"#f4f4f4",scl:baseScl*0.55,rot:0,bob:0,uid:u.id,mark:true});
      }
    }
  }
  if(state.bases){
    for(const b of state.bases){
      const pr=provinces[b.pid]; if(!pr)continue;
      const _sh=baseShift(b); const c=scrOf(pr.cx+_sh.dx,pr.cy+_sh.dy); if(!c||!c.vis)continue;
      const nat=nations[b.owner]; if(!nat)continue;
      const tier=typeof baseVisualTier==="function"?baseVisualTier(b):1;
      const x=c.x+(b.kind==="nav"?12:-14), y=c.y+(b.kind==="nav"?8:-20);
      out.push({typ:b.kind==="nav"?"dd":"tent",x,y,col:colOf(nat),scl:7.2*figS*(1+tier*0.12),rot:0,bob:0,base:true,bid:b.id});
    }
  }
  for(const n of (nations||[])){
    if(!n||!n.trainQ)continue;
    for(const q of n.trainQ){
      if(q.ship)continue;
      const pr=provinces[q.pid]; if(!pr)continue;
      const c=scrOf(pr.cx,pr.cy); if(!c||!c.vis)continue;
      const typ=typeof normType==="function"?normType(q.type):q.type;
      out.push({typ:typ||"rifle",x:c.x+8,y:c.y-16,col:colOf(n),scl:8.8*figS,rot:0,bob:Math.sin(t*3)*0.4,ghost:true,train:true,owner:n.id});
      if((typ||"")==="medic") out.push({typ:"cross",x:c.x+8,y:c.y-16-8,col:"#f4f4f4",scl:5*figS,rot:0,bob:0,ghost:true});
    }
  }
  return out;
}

var Unit3D={
  light:[0.35,0.85,0.45],
  _hex(c){
    const s=String(c||"#888").replace("#","");
    const n=s.length===3?s[0]+s[0]+s[1]+s[1]+s[2]+s[2]:s;
    return [parseInt(n.slice(0,2),16)/255, parseInt(n.slice(2,4),16)/255, parseInt(n.slice(4,6),16)/255];
  },
  _shade(rgb, k){
    const c=r=>Math.max(0,Math.min(255,Math.round(r*255*k)));
    return "rgb("+c(rgb[0])+","+c(rgb[1])+","+c(rgb[2])+")";
  },
  drawMesh(ctx, typ, px, py, scl, rot, bob, col, alpha){
    UnitMesh.init();
    const mesh=UnitMesh.meshes[typ]||UnitMesh.meshes.rifle;
    if(!mesh)return;
    const rgb=this._hex(col);
    const cr=Math.cos(rot||0), sr=Math.sin(rot||0);
    const L=this.light, llen=Math.hypot(L[0],L[1],L[2])||1;
    const lx=L[0]/llen, ly=L[1]/llen, lz=L[2]/llen;
    const faces=[];
    for(let i=0;i<mesh.length;i+=18){
      const pts=[];
      let depth=0;
      for(let k=0;k<3;k++){
        let x=mesh[i+k*6], y=mesh[i+k*6+1]+(bob||0), z=mesh[i+k*6+2];
        const rx=cr*x+sr*z, rz=-sr*x+cr*z;
        const sx=px+rx*scl, sy=py+(-y - rz*0.35)*scl;
        depth+=sy+rz*scl;
        pts.push(sx,sy);
      }
      let nx=mesh[i+3], ny=mesh[i+4], nz=mesh[i+5];
      const rnx=cr*nx+sr*nz, rnz=-sr*nx+cr*nz;
      const nd=Math.hypot(rnx,ny,rnz)||1;
      const lit=0.38+0.62*Math.max(0, (rnx*lx+ny*ly+rnz*lz)/nd);
      faces.push({pts, depth:depth/3, col:this._shade(rgb, lit), back: (rnx*0 + ny*0.35 + rnz*1)< -0.05});
    }
    faces.sort((a,b)=>a.depth-b.depth);
    ctx.save();
    ctx.globalAlpha=alpha==null?1:alpha;
    ctx.lineJoin="round";
    ctx.lineWidth=Math.max(0.4, scl*0.03);
    for(const f of faces){
      if(f.back) continue;
      ctx.beginPath();
      ctx.moveTo(f.pts[0],f.pts[1]);
      ctx.lineTo(f.pts[2],f.pts[3]);
      ctx.lineTo(f.pts[4],f.pts[5]);
      ctx.closePath();
      ctx.fillStyle=f.col;
      ctx.strokeStyle="rgba(10,12,16,0.35)";
      ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  },
  drawShadow(ctx,x,y,s){
    ctx.save();
    ctx.fillStyle="rgba(0,0,0,0.32)";
    ctx.beginPath(); ctx.ellipse(x, y+2, 7*s, 2.2*s, 0, 0, Math.PI*2); ctx.fill();
    ctx.restore();
  },
  drawRing(ctx,x,y,r,col,pulse){
    ctx.save();
    ctx.strokeStyle=col||"#f3e2a8";
    ctx.lineWidth=2.6;
    ctx.globalAlpha=0.95;
    ctx.beginPath(); ctx.ellipse(x, y+3, r, r*0.38, 0, 0, Math.PI*2); ctx.stroke();
    if(pulse){
      const k=0.7+0.3*Math.sin((performance.now()/180));
      ctx.globalAlpha=0.55*k;
      ctx.lineWidth=3.4;
      ctx.beginPath(); ctx.ellipse(x, y+3, r*1.25*k, r*0.48*k, 0, 0, Math.PI*2); ctx.stroke();
    }
    ctx.restore();
  },
  drawAndHit(ctx, now){
    const nato=typeof unitStyle==="function" && unitStyle()==="nato";
    const useGL=UnitGL.ok && !nato;
    const figs=collectUnitFigures(now);
    const hits=[];
    // always paint rings, shadows, ghosts, and (if no WebGL) the 3D models in Canvas2D
    for(const f of figs){
      const s=Math.max(0.8,(f.scl||8)/9);
      if(!useGL || f.ghost){
        this.drawShadow(ctx,f.x,f.y,s);
        this.drawMesh(ctx, f.typ||"rifle", f.x, f.y, f.scl||9, f.rot||0, f.bob||0, f.col, f.ghost?0.55:1);
      }
    }
    // selection / spawn rings + hit boxes from live units (not ghosts)
    const byU=new Map();
    for(const u of (state.units||[])){
      if(!u||u.str<=0)continue;
      const p=scrOf(u.ax,u.ay); if(!p||!p.vis)continue;
      if(p.x<-60||p.y<-50||p.x>view.cssW+60||p.y>view.cssH+50)continue;
      const selected=(state.selectedUnits||[]).includes(u.id);
      const born=u.bornAt && (now-(u.bornAt))<5000;
      const typ=typeof normType==="function"?normType(u.type):u.type;
      const figS=(typeof figureScale==="function"?figureScale():1)*1.25;
      const rad=16*figS*(typ==="arm"||typ==="art"||typ==="air"?1.2:1);
      if(selected) this.drawRing(ctx, p.x, p.y-6, rad+4, "#f3e2a8", true);
      else if(born) this.drawRing(ctx, p.x, p.y-6, rad+6, "#7dce7a", true);
      if(selected || born){
        const maxHp=u.maxStr||u.str;
        const hp=Math.max(0,Math.min(1,u.str/(maxHp||u.str||1)));
        ctx.save();
        ctx.fillStyle="rgba(12,16,20,0.75)";
        ctx.fillRect(p.x-12, p.y-28, 24, 4);
        ctx.fillStyle=hp<0.35?"#e25b4a":hp<0.7?"#e2b14a":"#7dce7a";
        ctx.fillRect(p.x-12, p.y-28, 24*hp, 4);
        ctx.restore();
      }
      hits.push({uid:u.id,x:p.x-rad-4,y:p.y-rad*1.6-8,w:rad*2+8,h:rad*2.2+14});
      byU.set(u.id,p);
    }
    state._unitHits=hits;
  }
};

function toggleGlDebug(force){
  state.glDebug=force==null?!state.glDebug:!!force;
  const el=ensureGlDebug();
  el.style.display=state.glDebug?"block":"none";
  if(state.glDebug) refreshGlDebug();
}
function ensureGlDebug(){
  let el=$("dbgGL");
  if(!el){
    el=document.createElement("div");
    el.id="dbgGL";
    el.style.display="none";
    const wrap=$("mapwrap"); if(wrap) wrap.appendChild(el);
  }
  return el;
}
function refreshGlDebug(){
  if(!state.glDebug)return;
  const el=ensureGlDebug();
  const why=UnitGL.ok?("WebGL OK — "+(UnitGL.info||"context ready")):(UnitGL.fail||"WebGL not started");
  const rend=UnitGL.ok&&unitStyle()!=="nato"?"WebGL 3D models":(unitStyle()==="nato"?"NATO 2D icons":"Canvas 3D fallback (shaded low-poly)");
  const n=(state.units||[]).filter(u=>u&&u.str>0).length;
  const mine=(state.units||[]).filter(u=>u&&u.owner===state.player&&u.str>0).length;
  const sel=(state.selectedUnits||[]).length;
  const scale=state.globeOn?("globe r="+Math.round(globe&&globe.r||0)):"flat scale="+(view&&view.scale?view.scale.toFixed(3):"?");
  el.innerHTML=`<b>F3 debug</b><br>${why}<br>Drawing with: ${rend}<br>Units: ${n} (yours: ${mine}) · selected: ${sel}<br>${scale}<br>Hits: ${(state._unitHits||[]).length}`;
}


/* ===== Build-up start, RTS orders, drag-to-place bases, modules, shooting ===== */
var PEACE_MONTHS=12;
function inPeacePeriod(){ return (state.tick||0)<PEACE_MONTHS; }
function startTreasury(n){
  const gdp=Math.max(1,(n&& (n.gdp||n.baseGdp))||1);
  const need=(typeof baseFoundCost==="function"?baseFoundCost("mil"):220)+140*3+250;
  return Math.max(need, Math.sqrt(gdp)*18+400);
}
function startNavy(n){ return 0; }
function seedAllUnits(){ if(!state.units)state.units=[]; initTerrain&&initTerrain(); }
function seedAllBases(){ if(!state.bases)state.bases=[]; }

var BASE_MODULES={
  mil:[
    {id:"barracks",name:"Barracks",cost:360,time:3,desc:"Two extra infantry slots and 25% faster infantry training.",fx:"+2 slots, infantry trains 25% faster"},
    {id:"depot",name:"Vehicle Depot",cost:520,time:4,desc:"Unlocks tanks, artillery, anti-tank and anti-air training at this base.",fx:"Unlock tanks, artillery, AT, AA"},
    {id:"airfield",name:"Airfield",cost:680,time:5,desc:"Unlocks fighters, bombers and paratroopers, and adds an air training slot.",fx:"Unlock planes & paratroops, +1 slot"},
    {id:"hospital",name:"Field Hospital",cost:400,time:3,desc:"Train medics. Nearby friendly units slowly recover strength.",fx:"Medic training, nearby healing"},
    {id:"defenses",name:"Walls & AA",cost:400,time:3,desc:"Much more hit points and strong protection against bombing and missiles.",fx:"+80 HP, 45% bomb resistance, AA cover"},
    {id:"supply",name:"Supply Depot",cost:340,time:3,desc:"Extends supply and cuts attrition for nearby units.",fx:"Wider supply, less attrition"},
    {id:"radar",name:"Radar Station",cost:460,time:4,desc:"Pings enemy units and incoming strikes in a wide radius around the base.",fx:"Reveal nearby enemies"}
  ],
  nav:[
    {id:"drydock",name:"Dry Dock",cost:620,time:5,desc:"Build battleships and carriers once you have the technology.",fx:"Unlock capital ships, +1 slot"},
    {id:"marines",name:"Marine Barracks",cost:400,time:3,desc:"Train Marines here, with an extra slot and faster marine training.",fx:"Marines, +1 slot, faster training"},
    {id:"coastal",name:"Coastal Guns",cost:440,time:4,desc:"Heavier armor and fire on nearby invasion fleets.",fx:"+70 HP, fires on invasions"},
    {id:"subpens",name:"Submarine Pens",cost:480,time:4,desc:"Build submarines at this port; some protection from air strikes.",fx:"Unlock subs, 25% air resist"}
  ]
};
function baseModuleList(kind){ return BASE_MODULES[kind==="nav"?"nav":"mil"]||[]; }
function baseModuleDef(kind,id){ return baseModuleList(kind).find(m=>m.id===id); }
function ensureBaseMods(b){
  if(!b)return b;
  if(!b.modules)b.modules={};
  if(b.maxHp==null)b.maxHp=baseMaxHp(b);
  if(b.hp==null)b.hp=b.maxHp;
  return b;
}
function baseHasMod(b,id){ return !!(b&&b.modules&&b.modules[id]); }
function baseModCount(b){ return b&&b.modules?Object.keys(b.modules).filter(k=>b.modules[k]).length:0; }
function baseMaxHp(b){
  let hp=100;
  if(baseHasMod(b,"defenses")) hp+=80;
  if(baseHasMod(b,"coastal")) hp+=70;
  hp+=20*baseModCount(b);
  return hp;
}
function baseVisualTier(b){ return 1+baseModCount(b); }
function baseSlots(b){
  if(!b)return 0;
  const building=(b.buildLeft||0)>0 && !b.pendingModule && !b.pendingLevel;
  if(building) return 1;
  let s=2;
  if(baseHasMod(b,"barracks")) s+=2;
  if(baseHasMod(b,"airfield")) s+=1;
  if(baseHasMod(b,"marines")) s+=1;
  if(baseHasMod(b,"drydock")) s+=1;
  if((b.level||1)>1) s+=(b.level-1);
  return s;
}
function baseSpeed(b,type){
  if(!b)return 1;
  let sp=1+Math.max(0,(b.level||1)-1)*0.15;
  const t=typeof normType==="function"?normType(type||"rifle"):(type||"rifle");
  if(baseHasMod(b,"barracks") && ["rifle","mg","eng","sniper","sf"].includes(t)) sp+=0.25;
  if(baseHasMod(b,"marines") && t==="marine") sp+=0.25;
  if(baseHasMod(b,"hospital") && t==="medic") sp+=0.2;
  return sp;
}
function baseCanTrain(b,type){
  if(!b)return false;
  const t=typeof normType==="function"?normType(type):type;
  if(typeof SHIP_TYPES!=="undefined" && SHIP_TYPES[t] || t==="marine"){
    if(b.kind!=="nav")return false;
    if(t==="marine") return baseHasMod(b,"marines");
    if(t==="dd"||t==="cl") return true;
    if(t==="bb"||t==="cv") return baseHasMod(b,"drydock");
    if(t==="ss") return baseHasMod(b,"subpens");
    return true;
  }
  if(b.kind!=="mil")return false;
  if(["rifle","eng","mg","sniper"].includes(t)) return true;
  if(t==="medic") return baseHasMod(b,"hospital");
  if(["art","arm","at","aa"].includes(t)) return baseHasMod(b,"depot");
  if(["air","bomb","para"].includes(t)) return baseHasMod(b,"airfield");
  if(t==="sf") return baseHasMod(b,"barracks");
  return true;
}
function baseTrainHint(type){
  const t=typeof normType==="function"?normType(type):type;
  if(["art","arm","at","aa"].includes(t)) return "Build a Vehicle Depot at a Military Base to train this unit.";
  if(["air","bomb","para"].includes(t)) return "Build an Airfield at a Military Base to train this unit.";
  if(t==="medic") return "Build a Field Hospital at a Military Base to train Medics.";
  if(t==="sf") return "Build Barracks at a Military Base to train Special Forces.";
  if(t==="marine") return "Build a Marine Barracks at a Naval Base to train Marines.";
  if(t==="bb"||t==="cv") return "Build a Dry Dock at a Naval Base to lay down capital ships.";
  if(t==="ss") return "Build Submarine Pens at a Naval Base to construct submarines.";
  return null;
}
function pickBaseFor(n,type,preferredPid){
  const kind=(typeof isNavalRecruit==="function"?isNavalRecruit(type): (type==="marine"|| (typeof SHIP_TYPES!=="undefined"&&SHIP_TYPES[type])))?"nav":"mil";
  const list=basesOf(n.id,kind,true).slice().filter(b=>baseCanTrain(b,type) && !(((b.buildLeft||0)>0)&&!b.pendingModule&&!b.pendingLevel&&baseSlots(b)<=0));
  if(!list.length)return null;
  list.sort((a,b)=>{
    const fa=baseSlots(a)-trainingAt(a.id), fb=baseSlots(b)-trainingAt(b.id);
    if(preferredPid!=null){
      if(a.pid===preferredPid&&fa>0)return -1;
      if(b.pid===preferredPid&&fb>0)return 1;
    }
    return (fb-fa)||(baseVisualTier(b)-baseVisualTier(a));
  });
  return list.find(b=>baseSlots(b)>trainingAt(b.id))||null;
}
function canInstallModule(b,mid){
  if(!b)return "No base.";
  ensureBaseMods(b);
  if(baseHasMod(b,mid)) return "Already installed.";
  if((b.buildLeft||0)>0) return "This base is still under construction.";
  const def=baseModuleDef(b.kind,mid);
  if(!def) return "Unknown module.";
  const n=nations[b.owner];
  if(!n)return "No owner.";
  if((n.money||0)<def.cost) return "Need "+fmt(def.cost)+" cr.";
  return null;
}
function installModule(bid,mid,silent){
  const b=baseById(bid); if(!b)return false;
  const err=canInstallModule(b,mid);
  if(err){ if(!silent&&b.owner===state.player) feedback(err,"war",true); return false; }
  const def=baseModuleDef(b.kind,mid);
  const n=nations[b.owner];
  n.money-=def.cost;
  if(!n.ledger)n.ledger={};
  n.ledger.recruit=(n.ledger.recruit||0)+def.cost;
  b.pendingModule=mid;
  b.buildLeft=def.time;
  if(!silent){
    const pname=provinces[b.pid]?provinces[b.pid].name:"the base";
    log("sys",n.name+" began installing a "+def.name+" in "+pname+".");
    if(n.id===state.player) feedback(def.name+" — "+fmt(def.cost)+" cr, "+def.time+" months.","good",false);
  }
  if(typeof mpSendCmd==="function") mpSendCmd({t:"mod",bid,mid});
  return true;
}
function finishBaseModule(b){
  if(!b||!b.pendingModule)return;
  const mid=b.pendingModule;
  if(!b.modules)b.modules={};
  b.modules[mid]=1;
  b.pendingModule=0;
  b.maxHp=baseMaxHp(b);
  b.hp=Math.min(b.maxHp,(b.hp||b.maxHp)+20);
  const n=nations[b.owner], p=provinces[b.pid], def=baseModuleDef(b.kind,mid);
  if(n&&n.id===state.player&&p) notify((def?def.name:"Module")+" finished at the base in "+p.name+".","good","info");
}

function zoomToNation(id){
  if(state.globeOn){
    const cap=nProvs(id).find(p=>p.capital)||nProvs(id)[0];
    if(cap){
      if(typeof globeLookAt==="function") globeLookAt(cap.cx,cap.cy,false);
      globe.tr=Math.min(view.cssW,view.cssH)*0.82;
      globe.r=globe.tr;
      globe.dirty=true;
    }
    return;
  }
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9,ok=false;
  for(const p of provinces)if(p.owner===id){ok=true;x0=Math.min(x0,p.bb.x0);y0=Math.min(y0,p.bb.y0);x1=Math.max(x1,p.bb.x1);y1=Math.max(y1,p.bb.y1);}
  if(!ok)return;
  const r=$("mapwrap").getBoundingClientRect(), pad=40;
  const s=clamp(Math.min((r.width-pad*2)/Math.max(40,x1-x0),(r.height-pad*2)/Math.max(40,y1-y0))*0.85,view.minS,view.maxS*0.6);
  view.ts=s; view.tox=r.width/2-((x0+x1)/2)*s; view.toy=r.height/2-((y0+y1)/2)*s;
  view.scale=s; view.ox=view.tox; view.oy=view.toy;
  if(typeof applyTx==="function") applyTx();
}
function combatShowUnits(){
  if(state.player>=0 && (state.units||[]).some(u=>u.owner===state.player&&u.str>0)){
    if(state.globeOn) return globe.r>Math.min(view.cssW,view.cssH)*0.32;
    return view.scale>=0.14;
  }
  if(state.globeOn) return globe.r>Math.min(view.cssW,view.cssH)*0.42;
  return view.scale>=0.18;
}

function fullUnitPath(u,dest){
  if(!u||dest==null||dest<0)return null;
  if(u.pid===dest)return [u.pid];
  const q=[u.pid], prev={}; prev[u.pid]=-2;
  let qi=0, found=false;
  while(qi<q.length && qi<500){
    const id=q[qi++];
    if(id===dest){found=true;break;}
    const p=provinces[id]; if(!p)continue;
    const adj=typeof moveAdj==="function"?moveAdj(p,u.owner):(p.neighbors||[]);
    for(const j of adj){
      if(prev[j]!=null)continue;
      if(typeof canEnterProv==="function" && !canEnterProv(u.owner,j) && j!==dest)continue;
      prev[j]=id; q.push(j);
    }
  }
  if(!found)return null;
  const path=[];
  let cur=dest;
  while(cur!=null && cur!==-2){ path.push(cur); if(cur===u.pid)break; cur=prev[cur]; }
  path.reverse();
  if(path[0]!==u.pid) path.unshift(u.pid);
  return path;
}
function pathEtaMonths(u,dest){
  const path=fullUnitPath(u,dest);
  if(!path)return null;
  const hops=Math.max(0,path.length-1);
  const steps=u.type==="air"?3:(hops<=8?2:1);
  return Math.max(1,Math.ceil(hops/Math.max(1,steps)));
}
function drawMarchPath(ctx, path, style, eta, fromU){
  if(!path||path.length<2)return;
  const pts=[];
  if(fromU&&fromU.ax!=null){ const a=scrOf(fromU.ax,fromU.ay); if(a.vis) pts.push(a); }
  for(const id of path){
    const p=provinces[id]; if(!p)continue;
    const s=scrOf(p.cx,p.cy); if(s.vis) pts.push(s);
  }
  if(pts.length<2)return;
  ctx.save();
  ctx.lineCap="round"; ctx.lineJoin="round";
  ctx.strokeStyle=style||"rgba(250,220,120,0.95)";
  ctx.lineWidth=2.4;
  ctx.setLineDash([7,5]);
  ctx.beginPath(); ctx.moveTo(pts[0].x,pts[0].y);
  for(let i=1;i<pts.length;i++) ctx.lineTo(pts[i].x,pts[i].y);
  ctx.stroke();
  ctx.setLineDash([]);
  const last=pts[pts.length-1];
  ctx.fillStyle="rgba(250,220,120,0.95)";
  ctx.beginPath(); ctx.arc(last.x,last.y,4,0,Math.PI*2); ctx.fill();
  if(eta!=null){
    ctx.font="600 11px Georgia,serif";
    ctx.fillStyle="rgba(14,18,28,0.85)";
    const lab=eta+" mo";
    const w=ctx.measureText(lab).width+8;
    ctx.fillRect(last.x+6,last.y-16,w,16);
    ctx.fillStyle="#f3e2a8";
    ctx.textAlign="left"; ctx.textBaseline="middle";
    ctx.fillText(lab,last.x+10,last.y-8);
  }
  ctx.restore();
}
function hitBase(sx,sy){
  const hits=state._baseHits||[];
  for(let i=hits.length-1;i>=0;i--){
    const h=hits[i];
    if(sx>=h.x&&sx<=h.x+h.w&&sy>=h.y&&sy<=h.y+h.h) return h.bid;
  }
  return -1;
}
function unitsInBox(x0,y0,x1,y1){
  const xa=Math.min(x0,x1), xb=Math.max(x0,x1), ya=Math.min(y0,y1), yb=Math.max(y0,y1);
  const ids=[];
  for(const h of (state._unitHits||[])){
    const u=unitById(h.uid);
    if(!u||u.owner!==state.player||u.str<=0)continue;
    const cx=h.x+h.w/2, cy=h.y+h.h/2;
    if(cx>=xa&&cx<=xb&&cy>=ya&&cy<=yb) ids.push(h.uid);
  }
  return [...new Set(ids)];
}
function hitUnit(sx,sy){
  const hits=state._unitHits||[];
  const pad=6;
  for(let i=hits.length-1;i>=0;i--){
    const h=hits[i];
    if(sx>=h.x-pad&&sx<=h.x+h.w+pad&&sy>=h.y-pad&&sy<=h.y+h.h+pad) return h.uid;
  }
  return -1;
}

function orderAttackBase(ids,bid,silent){
  const b=baseById(bid); if(!b)return false;
  const p=provinces[b.pid]; if(!p)return false;
  if(b.owner===state.player){ if(!silent) feedback("That is your own base.","sys",false); return false; }
  if(!atWar(state.player,b.owner)){
    if(!declareWar(state.player,b.owner)) return false;
  }
  let ok=false;
  for(const id of ids){
    const u=unitById(id); if(!u||u.owner!==state.player)continue;
    u.baseTarget=bid;
    u.assault=b.pid;
    if(orderMove([id], b.pid, true)) ok=true;
    else { u.dest=b.pid; u.manual=state.tick; ok=true; }
  }
  state.baseTarget=bid;
  if(ok&&!silent){
    const kind=b.kind==="nav"?"naval":"military";
    feedback("Targeting the "+kind+" base in "+p.name+".","war",false);
  }
  if(ok && typeof mpSendCmd==="function") mpSendCmd({t:"atkbase",ids,bid});
  return ok;
}

function baseBombResist(b){
  let r=0;
  if(baseHasMod(b,"defenses")) r+=0.45;
  if(baseHasMod(b,"subpens")) r+=0.25;
  if(baseHasMod(b,"coastal")) r+=0.1;
  return Math.min(0.75,r);
}
function damageBase(b,amt,reason,silent){
  if(!b)return false;
  ensureBaseMods(b);
  const resist=baseBombResist(b);
  const dmg=Math.max(1, amt*(1-resist));
  b.hp=(b.hp||b.maxHp||100)-dmg;
  if(typeof spawnBaseHitFX==="function") spawnBaseHitFX(b,dmg);
  if(b.hp<=0){
    const occ=(state.units||[]).some(u=>u.pid===b.pid && u.owner!==b.owner && u.str>0 && atWar(u.owner,b.owner) && u.type!=="air");
    if(occ){
      const taker=(state.units||[]).filter(u=>u.pid===b.pid&&u.owner!==b.owner&&u.str>0&&atWar(u.owner,b.owner)).sort((a,c)=>c.str-a.str)[0];
      captureOneBase(b, taker?taker.owner:state.player, silent);
    } else {
      destroyBase(b, reason||"destroyed", silent);
    }
    return true;
  }
  return false;
}
function captureOneBase(b,newOwner,silent){
  if(!b)return;
  const old=nations[b.owner], neu=nations[newOwner], p=provinces[b.pid];
  b.owner=newOwner;
  b.hp=Math.max(20,Math.round((b.maxHp||100)*0.35));
  b.buildLeft=0; b.pendingModule=0; b.pendingLevel=0;
  if(!silent){
    log("cap",(neu?neu.name:"A nation")+" captured "+(old?old.name+"'s ":"")+(b.kind==="nav"?"naval":"military")+" base"+(p?" in "+p.name:"")+".");
    if(neu&&neu.id===state.player) notify("You captured an enemy base"+(p?" in "+p.name:"")+".","cap","important");
    else if(old&&old.id===state.player) notify("Your base"+(p?" in "+p.name:"")+" was captured.","war","important");
  }
}
function damageBasesAt(pid, amt){
  ensureBases();
  for(const b of state.bases.slice()){
    if(b.pid!==pid)continue;
    damageBase(b, amt, "bombed out", false);
  }
}

function tickBaseCombat(){
  if(!state.bases||!state.units)return;
  for(const b of state.bases) ensureBaseMods(b);
  // repair
  for(const b of state.bases){
    b.maxHp=baseMaxHp(b);
    if((b.buildLeft||0)>0)continue;
    if(b.hp<b.maxHp){
      const atPeace=!nations[b.owner]||!(nations[b.owner].wars||[]).length;
      b.hp=Math.min(b.maxHp, b.hp+(atPeace?3:1));
    }
  }
  // unit assaults and bombardment
  for(const u of state.units){
    if(!u||u.str<=0)continue;
    const bid=u.baseTarget;
    if(bid==null)continue;
    const b=baseById(bid);
    if(!b||b.owner===u.owner||!atWar(u.owner,b.owner)){ u.baseTarget=null; continue; }
    const same=u.pid===b.pid;
    const adj=provinces[u.pid]&& (moveAdj(provinces[u.pid],u.owner)||[]).includes(b.pid);
    const typ=normType(u.type);
    const ranged=["art","arm","bomb","air","mg"].includes(typ);
    if(!same && !(ranged&&adj)) continue;
    let dmg=u.str*0.004;
    if(typ==="art") dmg*=2.2;
    if(typ==="bomb") dmg*=2.6;
    if(typ==="arm") dmg*=1.6;
    if(typ==="sf"||typ==="eng") dmg*=1.5;
    if(typ==="air") dmg*=1.3;
    dmg=Math.max(2, Math.min(18, dmg));
    if(typeof spawnShotToward==="function") spawnShotToward(u,b,typ);
    damageBase(b, dmg, "assaulted", false);
  }
  // coastal guns vs invasions
  if(state.invasions){
    for(const inv of state.invasions){
      for(const b of state.bases){
        if(!baseHasMod(b,"coastal"))continue;
        if(b.pid!==inv.to && !(provinces[b.pid]&& (provinces[b.pid].sea||[]).includes(inv.to))) continue;
        if(b.owner===inv.att)continue;
        inv.prog=Math.max(0,(inv.prog||0)-0.08);
        if(typeof spawnShotToward==="function"){
          const bp=provinces[b.pid], tp=provinces[inv.to];
          if(bp&&tp) spawnMapShot(bp.cx,bp.cy,tp.cx,tp.cy,"art");
        }
      }
    }
  }
  // hospitals heal nearby
  for(const b of state.bases){
    if(!baseHasMod(b,"hospital")||(b.buildLeft||0)>0)continue;
    const near=new Set([b.pid, ...((provinces[b.pid]&&provinces[b.pid].neighbors)||[])]);
    for(const u of state.units){
      if(u.owner!==b.owner||u.str<=0||!near.has(u.pid))continue;
      const cap=typeof idealDivSize==="function"?idealDivSize(nations[u.owner])*1.15:u.str+400;
      if(u.str<cap) u.str=Math.min(cap,u.str+u.str*0.02+40);
    }
  }
}

function combinedArmsMul(atts,defs){
  const types=s=>{
    const t={};
    for(const u of (s||[])) t[normType(u.type)]=(t[normType(u.type)]||0)+u.str;
    return t;
  };
  const A=types(atts), D=types(defs);
  let atk=1, def=1;
  const has=(o,...ids)=>ids.some(i=>(o[i]||0)>0);
  // attacker combined arms: infantry + armor + artillery
  if(has(A,"rifle","mg","eng","inf") && has(A,"arm") && has(A,"art")) atk*=1.22;
  else if(has(A,"rifle","mg","inf") && has(A,"arm")) atk*=1.12;
  else if(has(A,"rifle","mg","inf") && has(A,"art")) atk*=1.1;
  if(has(A,"arm") && !has(A,"rifle","mg","inf","eng")) atk*=0.88; // tanks without infantry
  if(has(A,"air","bomb") && has(D,"aa")) atk*=0.9;
  if(has(A,"arm") && has(D,"at")) atk*=0.9;
  if(has(A,"medic")) atk*=1.04;
  if(has(D,"rifle","mg","inf") && has(D,"art") && has(D,"aa")) def*=1.14;
  if(has(D,"medic")) def*=1.06;
  if(has(D,"mg") && has(A,"rifle","inf")) def*=1.08;
  return {atk,def};
}
function typeMod(a,d){
  a=typeof normType==="function"?normType(a):a;
  d=typeof normType==="function"?normType(d):d;
  const T={
    "arm|rifle":1.28,"arm|inf":1.28,"arm|mg":1.1,"arm|art":0.82,"arm|at":0.7,"arm|eng":1.05,
    "art|arm":1.28,"art|rifle":1.12,"art|inf":1.12,"art|mg":1.05,"art|fort":1.2,
    "rifle|arm":0.86,"inf|arm":0.86,"mg|rifle":1.18,"mg|inf":1.18,"mg|arm":0.8,
    "at|arm":1.4,"aa|air":1.45,"aa|bomb":1.35,
    "sniper|rifle":1.2,"sniper|inf":1.2,"sniper|mg":1.1,"sniper|medic":1.15,
    "medic|rifle":0.55,"sf|rifle":1.2,"sf|inf":1.2,"sf|art":1.1,
    "para|rifle":1.1,"marine|rifle":1.15,"eng|art":1.1
  };
  return T[a+"|"+d]||1;
}

function spawnMapShot(x0,y0,x1,y1,typ){
  const fx=typeof ensureCombatFX==="function"?ensureCombatFX():(state.combatFX||(state.combatFX={flashes:[],tracers:[],shells:[],smokes:[],craters:[],sparks:[],floats:[],booms:[]}));
  if(!fx.sparks)fx.sparks=[]; if(!fx.floats)fx.floats=[]; if(!fx.booms)fx.booms=[];
  const col=typ==="sniper"?"#f0f0c8":typ==="mg"?"#ffe08a":typ==="art"?"#ffb35a":typ==="arm"?"#ffdf8a":typ==="bomb"?"#ff7a3a":"#ffe9a8";
  if(typ==="art"||typ==="arm"||typ==="bomb"){
    fxPush(fx.shells,{x0,y0,x1,y1,t:0,life:1,col,typ},24);
  } else {
    fxPush(fx.tracers,{x1:x0,y1:y0,x2:x1,y2:y1,life:1,col,typ},60);
    fxPush(fx.flashes,{x:x0,y:y0,life:1,g:1,typ},40);
  }
}
function spawnShotToward(u,b,typ){
  const p=provinces[u.pid], q=provinces[b.pid]; if(!p||!q)return;
  spawnMapShot(u.ax!=null?u.ax:p.cx, u.ay!=null?u.ay:p.cy, q.cx+(b.kind==="nav"?8:-10), q.cy+(b.kind==="nav"?8:-20), typ);
}
function spawnBaseHitFX(b,dmg){
  const p=provinces[b.pid]; if(!p)return;
  const fx=ensureCombatFX();
  if(!fx.floats)fx.floats=[]; if(!fx.sparks)fx.sparks=[]; if(!fx.booms)fx.booms=[];
  const x=p.cx+(b.kind==="nav"?8:-10), y=p.cy+(b.kind==="nav"?8:-20);
  fxPush(fx.flashes,{x,y,life:1,g:1.2},40);
  fxPush(fx.sparks,{x,y,life:1,n:6},40);
  fxPush(fx.floats,{x,y,txt:"-"+Math.round(dmg),life:1,vy:-18},30);
  if(dmg>8) fxPush(fx.booms,{x,y,life:1,r:8},20);
}
function spawnBattleShots(b){
  const p=provinces[b.pid]; if(!p)return;
  const atts=(state.units||[]).filter(u=>u.str>0&&(u.pid===b.pid||u.dest===b.pid||u.assault===b.pid)&&atWar(u.owner,b.def));
  const defs=(state.units||[]).filter(u=>u.str>0&&u.pid===b.pid&&(u.owner===b.def||allied(u.owner,b.def)));
  const src=atts[0]||null, dst=defs[0]||null;
  const ax=src?(src.ax!=null?src.ax:provinces[src.pid].cx):(p.cx-30);
  const ay=src?(src.ay!=null?src.ay:provinces[src.pid].cy):p.cy;
  const dx=dst?(dst.ax!=null?dst.ax:p.cx):p.cx;
  const dy=dst?(dst.ay!=null?dst.ay:p.cy):p.cy;
  const typ=src?normType(src.type):"rifle";
  spawnMapShot(ax,ay,dx+randJ(10),dy+randJ(10),typ);
  if((b.casA||0)+(b.casD||0)>30){
    const fx=ensureCombatFX();
    if(!fx.floats)fx.floats=[];
    fxPush(fx.floats,{x:(ax+dx)/2,y:(ay+dy)/2,txt:fmt(Math.round((b.casA||0)+(b.casD||0))),life:1,vy:-14},24);
  }
  playWeaponSfx(typ);
}
function playWeaponSfx(typ){
  if(typeof muted!=="undefined"&&muted)return;
  const now=performance.now();
  if(!state._sfxAt)state._sfxAt=0;
  if(now-state._sfxAt<90)return;
  state._sfxAt=now;
  const S=typeof SFX!=="undefined"?SFX:null; if(!S)return;
  if(typ==="sniper"&&S.sniper)S.sniper();
  else if(typ==="mg"&&S.mg)S.mg();
  else if(typ==="art"&&S.art)S.art();
  else if(typ==="arm"&&S.tank)S.tank();
  else if(S.rifle)S.rifle();
  else if(S.battle)S.battle();
}

function renderUpgradePanel(box,b){
  if(!box||!b)return;
  ensureBaseMods(b);
  const n=nations[b.owner];
  const p=provinces[b.pid];
  const mine=n&&n.id===state.player;
  let html=`<div class="st">${b.kind==="nav"?"⚓ Naval":"★ Military"} Base — ${p?p.name:"?"}</div>`;
  html+=`<div class="small">HP ${Math.max(0,Math.round(b.hp))}/${Math.round(b.maxHp||100)} · ${baseSlots(b)} training slots · ${baseModCount(b)} modules</div>`;
  if((b.buildLeft||0)>0){
    const what=b.pendingModule?(baseModuleDef(b.kind,b.pendingModule)||{name:b.pendingModule}).name:((b.pendingLevel)?"Upgrade":"Construction");
    html+=`<div class="small">${what} in progress — ${b.buildLeft} month${b.buildLeft===1?"":"s"} left.</div>`;
  }
  const mods=baseModuleList(b.kind);
  html+=`<div class="modgrid">`;
  for(const m of mods){
    const have=baseHasMod(b,m.id);
    const err=mine?canInstallModule(b,m.id):"Not yours.";
    const cls=have?"modcard have":(err?"modcard lock":"modcard");
    html+=`<div class="${cls}" data-mod="${m.id}">
      <b>${m.name}</b>
      <div class="meta">${have?"Installed":fmt(m.cost)+" cr · "+m.time+" mo"}</div>
      <div class="fx">${m.fx}</div>
      <div class="desc">${m.desc}</div>
      ${!have&&mine&&!err?`<button class="btn gold" data-inst="${b.id}" data-mid="${m.id}">Install</button>`:""}
      ${!have&&mine&&err?`<div class="small">${err}</div>`:""}
    </div>`;
  }
  html+=`</div>`;
  box.insertAdjacentHTML("beforeend", html);
  box.querySelectorAll("[data-inst]").forEach(btn=>{
    btn.onclick=()=>{ installModule(+btn.dataset.inst, btn.dataset.mid); if(typeof renderShop==="function") renderShop(box); else renderPanel(true); };
  });
}

function shopDragCard(kind,label,cost,emoji){
  return `<button class="shopcard shopdrag" data-dragbuild="${kind}" title="Drag onto one of your provinces to found this">
    <div class="ic">${emoji}</div><b>${label}</b>
    <div class="meta go">${fmt(cost)} cr · drag onto the map</div>
  </button>`;
}

function hookShopDrag(box){
  if(!box)return;
  box.querySelectorAll("[data-dragbuild]").forEach(el=>{
    const start=(e)=>{
      e.preventDefault(); e.stopPropagation();
      const kind=el.dataset.dragbuild;
      const cost=kind==="nav"?baseFoundCost("nav"):kind==="mil"?baseFoundCost("mil"):(typeof buildingCost==="function"?buildingCost(kind):0);
      state.buildDrag={kind,cost,label:el.querySelector("b")?el.querySelector("b").textContent:kind,x:e.clientX,y:e.clientY};
      showBuildGhost(e.clientX,e.clientY,true);
      document.addEventListener("pointermove", dragBuildMove);
      document.addEventListener("pointerup", dragBuildEnd, {once:true});
    };
    el.addEventListener("pointerdown", start);
  });
}
function showBuildGhost(cx,cy,on){
  let g=$("buildGhost");
  if(!g){
    g=document.createElement("div"); g.id="buildGhost";
    $("mapwrap").appendChild(g);
  }
  g.style.display=on?"block":"none";
  if(on){ g.style.left=(cx+12)+"px"; g.style.top=(cy+12)+"px";
    const d=state.buildDrag||{};
    g.innerHTML=`${d.label||d.kind}<span>${fmt(d.cost||0)} cr</span>`;
    g.className=d.valid?"ok":"bad";
  }
}
function dragBuildMove(e){
  if(!state.buildDrag)return;
  const r=canvas.getBoundingClientRect();
  const sx=e.clientX-r.left, sy=e.clientY-r.top;
  const pid=typeof hitProv==="function"?hitProv(sx,sy):-1;
  let valid=false, why="";
  if(pid>=0){
    const kind=state.buildDrag.kind;
    if(kind==="mil"||kind==="nav"){
      const err=canPlaceBase(state.player,pid,kind);
      valid=!err; why=err||("Drop to found — "+fmt(state.buildDrag.cost)+" cr");
    } else if(typeof canPlaceBuilding==="function"){
      const err=canPlaceBuilding(state.player,pid,kind);
      valid=!err; why=err||("Drop to build — "+fmt(state.buildDrag.cost)+" cr");
    }
  } else why="Drop on a province you own";
  state.buildDrag.pid=pid; state.buildDrag.valid=valid; state.buildDrag.why=why;
  showBuildGhost(e.clientX,e.clientY,true);
  $("buildGhost").className=valid?"ok":"bad";
  if($("buildGhost").querySelector("span")) $("buildGhost").querySelector("span").textContent=why;
  state._buildHL=pid;
}
function dragBuildEnd(e){
  document.removeEventListener("pointermove", dragBuildMove);
  const d=state.buildDrag; state.buildDrag=null; state._buildHL=-1;
  showBuildGhost(0,0,false);
  if(!d||!d.valid||d.pid==null||d.pid<0)return;
  let dropW=null;
  if(!state.globeOn && typeof toWorld==="function"){
    const r=canvas.getBoundingClientRect();
    dropW=toWorld(e.clientX-r.left, e.clientY-r.top);
  }
  const setSpot=(o)=>{ if(o&&dropW){ o.wx=dropW.x; o.wy=dropW.y; } };
  if(d.kind==="mil"||d.kind==="nav"){
    const b=placeBase(state.player,d.pid,d.kind,false,false);
    setSpot(b);
    if(b&&typeof mpSendCmd==="function") mpSendCmd({t:"base",kind:d.kind,pid:d.pid});
  } else if(typeof placeBuilding==="function"){
    setSpot(placeBuilding(state.player,d.pid,d.kind));
  }
  if(typeof bumpMap==="function") bumpMap();
  renderPanel(true); renderActionBar();
}

function drawBuildHighlights(){
  if(!state.buildDrag||state.buildDrag.pid==null)return;
  const pid=state.buildDrag.pid, p=provinces[pid]; if(!p||!p.path)return;
  const ok=!!state.buildDrag.valid;
  ctx.save();
  if(!state.globeOn){
    ctx.setTransform(view.dpr,0,0,view.dpr,0,0);
    ctx.translate(view.ox,view.oy); ctx.scale(view.scale,view.scale);
    ctx.fillStyle=ok?"rgba(80,200,110,0.35)":"rgba(200,60,50,0.35)";
    ctx.strokeStyle=ok?"#7dff9a":"#ff6d62";
    ctx.lineWidth=2/view.scale;
    ctx.fill(p.path); ctx.stroke(p.path);
  } else {
    const c=scrOf(p.cx,p.cy);
    if(c.vis){
      ctx.setTransform(view.dpr,0,0,view.dpr,0,0);
      ctx.fillStyle=ok?"rgba(80,200,110,0.35)":"rgba(200,60,50,0.35)";
      ctx.beginPath(); ctx.arc(c.x,c.y,18,0,Math.PI*2); ctx.fill();
    }
  }
  ctx.restore();
}

function showBoxSel(on,x0,y0,x1,y1){
  let el=$("boxsel");
  if(!el){ el=document.createElement("div"); el.id="boxsel"; $("mapwrap").appendChild(el); }
  if(!on){ el.style.display="none"; return; }
  const r=canvas.getBoundingClientRect(), wr=$("mapwrap").getBoundingClientRect();
  const a=Math.min(x0,x1), b=Math.min(y0,y1), w=Math.abs(x1-x0), h=Math.abs(y1-y0);
  el.style.display="block";
  el.style.left=(r.left-wr.left+a)+"px";
  el.style.top=(r.top-wr.top+b)+"px";
  el.style.width=w+"px";
  el.style.height=h+"px";
}

function playerCanOrder(){
  if(state.phase!=="play"||state.player<0)return false;
  if(typeof mpIsClient==="function" && mpIsClient() && !mpIsMyTurn()) return false;
  return true;
}

function issueWalk(ids, dest, bid){
  if(bid!=null && bid>=0) return orderAttackBase(ids,bid,false);
  const ok=orderMove(ids,dest,true);
  if(ok && typeof SFX!=="undefined"&&SFX.move) SFX.move();
  if(ok && typeof mpSendCmd==="function") mpSendCmd({t:"move",ids,dest});
  return ok;
}

function drawBaseFigs(){
  const show=combatShowUnits()|| (state.player>=0 && (state.bases||[]).some(b=>b.owner===state.player));
  state._baseHits=[];
  if(!state.bases)return;
  for(const b of state.bases){
    ensureBaseMods(b);
    const p=provinces[b.pid]; if(!p)continue;
    const _sh=baseShift(b); const c=typeof scrOf==="function"?scrOf(p.cx+_sh.dx,p.cy+_sh.dy):{x:p.cx*view.scale+view.ox,y:p.cy*view.scale+view.oy,vis:true};
    if(!c.vis)continue;
    if(c.x<-40||c.y<-40||c.x>view.cssW+40||c.y>view.cssH+40)continue;
    if(!show && b.owner!==state.player) continue;
    const nat=nations[b.owner];
    const col=nat?displayColor(nat):"#888";
    const x=c.x+(b.kind==="nav"?10:-12), y=c.y+(b.kind==="nav"?8:-18);
    const tier=baseVisualTier(b);
    const s=Math.max(0.75,(typeof figureScale==="function"?figureScale():1)*0.9);
    const damaged=(b.hp||100)/(b.maxHp||100);
    ctx.save();
    ctx.globalAlpha=(b.buildLeft||0)>0&&!b.pendingModule&&!b.pendingLevel?0.55:0.96;
    // compound grows with modules
    const w=10*s+tier*2.2, h=8*s+tier*1.6;
    ctx.fillStyle=col;
    ctx.strokeStyle="rgba(8,12,16,0.85)";
    ctx.lineWidth=1;
    if(b.kind==="nav"){
      ctx.fillRect(x-w,y-3*s,w*2,4*s);
      ctx.strokeRect(x-w,y-3*s,w*2,4*s);
      ctx.beginPath(); ctx.arc(x,y-6*s,4*s,0,Math.PI*2); ctx.fill(); ctx.stroke();
    } else {
      ctx.fillRect(x-w/2,y-h,w,h);
      ctx.strokeRect(x-w/2,y-h,w,h);
      // roof
      ctx.beginPath(); ctx.moveTo(x-w/2-1,y-h); ctx.lineTo(x,y-h-5*s); ctx.lineTo(x+w/2+1,y-h); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    // extra buildings for modules
    const mods=Object.keys(b.modules||{}).filter(k=>b.modules[k]);
    mods.forEach((m,i)=>{
      const ox=(i%3-1)*6*s, oy=4*s+Math.floor(i/3)*5*s;
      ctx.fillStyle=m==="hospital"?"#dfe7df":m==="airfield"?"#9aa8b5":m==="defenses"?"#6a6258":m==="radar"?"#c9d6e2":col;
      ctx.fillRect(x+ox-2.2*s,y+oy-2.2*s,4.4*s,4.4*s);
    });
    if(baseHasMod(b,"radar")){
      ctx.strokeStyle="rgba(180,220,255,0.5)"; ctx.beginPath(); ctx.arc(x,y-h,16*s,0,Math.PI*2); ctx.stroke();
    }
    if(damaged<1){
      ctx.fillStyle="rgba(20,16,12,0.7)";
      ctx.fillRect(x-w/2, y+ (b.kind==="nav"?4*s:2*s), w, 3);
      ctx.fillStyle=damaged<0.35?"#e25b4a":damaged<0.7?"#e2b14a":"#7dce7a";
      ctx.fillRect(x-w/2, y+ (b.kind==="nav"?4*s:2*s), w*Math.max(0,damaged), 3);
    }
    if(damaged<0.7){
      ctx.strokeStyle="rgba(30,20,16,0.7)";
      ctx.beginPath(); ctx.moveTo(x-w/3,y-h*0.6); ctx.lineTo(x+w/4,y-h*0.1); ctx.stroke();
    }
    if(state.baseTarget===b.id || (state.selectedBase===b.id)){
      ctx.strokeStyle="#f3e2a8"; ctx.lineWidth=1.6;
      ctx.strokeRect(x-w/2-3,y-h-6*s,w+6,h+10*s);
    }
    ctx.restore();
    state._baseHits.push({bid:b.id,x:x-w/2-6,y:y-h-8*s,w:w+12,h:h+16*s});
  }
}

function installWeaponSfx(){
  if(typeof SFX==="undefined")return;
  const beep=(f,d,t,v,f2)=>{ if(typeof tone==="function") tone(f,d,t,v,f2); };
  SFX.rifle=function(){ beep(420+Math.random()*80,.05,"square",.035); if(typeof noise==="function") noise(.04,.03,1800); };
  SFX.sniper=function(){ beep(220,.08,"sawtooth",.04,140); beep(880,.04,"triangle",.03); };
  SFX.mg=function(){ for(let i=0;i<3;i++) setTimeout(()=>beep(500+Math.random()*60,.03,"square",.028), i*40); };
  SFX.art=function(){ beep(90,.18,"sawtooth",.06,50); if(typeof noise==="function") noise(.16,.07,400); };
  SFX.tank=function(){ beep(70,.14,"square",.05,40); beep(240,.08,"sawtooth",.03); };
  if(!SFX.move) SFX.move=function(){ beep(340+Math.random()*80,.07,"triangle",.03); };
}

function aiBuildBases(n){
  if(!n||!n.alive||n.id===state.player)return;
  if((typeof mpIsHuman==="function") && mpIsHuman(n.id)) return;
  const mil=basesOf(n.id,"mil",true);
  if(!mil.length){
    if((n.money||0)<baseFoundCost("mil"))return;
    const cap=nProvs(n.id).find(p=>p.capital)||nProvs(n.id)[0];
    if(cap) placeBase(n.id,cap.id,"mil",true,false);
    return;
  }
  const base=mil[0];
  ensureBaseMods(base);
  if((base.buildLeft||0)>0)return;
  // first barracks, then units, then other modules
  if(!baseHasMod(base,"barracks") && !canInstallModule(base,"barracks")){
    /* money short */
  } else if(!baseHasMod(base,"barracks") && (n.money||0)>=360){
    installModule(base.id,"barracks",true);
    return;
  }
  const coasts=nProvs(n.id).filter(p=>p.coastal);
  if(coasts.length && !basesOf(n.id,"nav",true).length && (n.money||0)>=baseFoundCost("nav")+80){
    placeBase(n.id,coasts[0].id,"nav",true,false);
    return;
  }
  if(!inPeacePeriod() && n.wars && n.wars.length){
    if(!baseHasMod(base,"defenses") && (n.money||0)>700) installModule(base.id,"defenses",true);
  }
}

function installPlayOps(){
  installWeaponSfx();
  const _tickBases=tickBases;
  tickBases=function(){
    _tickBases();
    for(const b of (state.bases||[])){
      if((b.buildLeft||0)<=0 && b.pendingModule) finishBaseModule(b);
    }
    tickBaseCombat();
  };
  const _gameTick=gameTick;
  gameTick=function(){
    _gameTick();
  };
  const _tickAI=tickAI;
  tickAI=function(n){
    if(typeof mpIsHuman==="function" && mpIsHuman(n.id)) return;
    if(inPeacePeriod()){
      n.aiTimer--; if(n.aiTimer>0)return;
      n.aiTimer=3+Math.floor(Math.random()*5);
      if(typeof aiManageAccess==="function") aiManageAccess(n);
      if(typeof aiBuildBases==="function") aiBuildBases(n);
      if(typeof aiRecruit==="function") aiRecruit(n);
      return;
    }
    if(!(n.army>400 || (unitsOf(n.id)||[]).length>0) && (basesOf(n.id,null,true)||[]).length){
      n.aiTimer--; if(n.aiTimer>0)return;
      n.aiTimer=3;
      if(typeof aiBuildBases==="function") aiBuildBases(n);
      if(typeof aiRecruit==="function") aiRecruit(n);
      return;
    }
    const r=_tickAI(n);
    _aiMaybeWar(n);
    return r;
  };
  if(typeof aiConsiderInvasion==="function"){
    const _inv=aiConsiderInvasion;
    aiConsiderInvasion=function(n){ if(inPeacePeriod())return; return _inv(n); };
  }
  if(typeof aiMaybeDistantStrike==="function"){
    const _st=aiMaybeDistantStrike;
    aiMaybeDistantStrike=function(n){ if(inPeacePeriod())return; return _st(n); };
  }
  const _aiR=typeof aiRecruit==="function"?aiRecruit:null;
  if(_aiR){
    aiRecruit=function(n){
      if(!n||!n.alive||n.id===state.player)return;
      const have=typeof unitsOf==="function"?unitsOf(n.id).length:0;
      const pop=Math.max(1,n.pop||1);
      const cap=Math.min(n.wars&&n.wars.length?7:4, 1+Math.floor(Math.sqrt(pop)/900)+(n.wars&&n.wars.length?3:0));
      if(have>=cap)return;
      return _aiR(n);
    };
  }
  const _aiMaybeWar=function(n){
    if(!n||!n.alive||n.id===state.player)return;
    if(typeof mpIsHuman==="function"&&mpIsHuman(n.id))return;
    if(inPeacePeriod()||(n.wars||[]).length)return;
    if((state.tick||0)<24)return;
    if((unitsOf(n.id)||[]).length<1)return;
    if((n.money||0)<100)return;
    const cd=n.personality==="peaceful"?40:n.personality==="expansionist"?16:24;
    if(state.tick-(n.lastOffensive||-48)<cd)return;
    if(Math.random()>(n.personality==="expansionist"?0.06:n.personality==="peaceful"?0.012:0.03))return;
    const neigh=typeof neighNats==="function"?neighNats(n.id):[];
    let best=null,bestR=0;
    const my=typeof warPower==="function"?warPower(n):(n.army||0);
    for(const oid of neigh){
      const o=nations[oid]; if(!o||!o.alive)continue;
      if(atWar(n.id,oid)||allied(n.id,oid)||(n.truce&&n.truce[oid]>0))continue;
      if(oid===state.player && state.tick<36)continue;
      if(typeof nCount==="function" && nCount(oid)<=1 && (state.tick||0)<72) continue;
      const their=typeof defensePower==="function"?defensePower(o,n.id):(o.army||0);
      const r=my/(their+1);
      if(r>bestR){bestR=r;best=oid;}
    }
    if(best!=null && bestR>1.12){ n.lastOffensive=state.tick; declareWar(n.id,best); }
  };
  const _buyUnit=buyUnit;
  buyUnit=function(n,type,pid,silent){
    type=normType(type);
    if(SHIP_TYPES[type]) return buyShip(n,type,silent);
    const hint=baseTrainHint(type);
    const base=pickBaseFor(n,type,pid);
    if(!base && hint && n.id===state.player && !silent){
      const any=basesOf(n.id, isNavalRecruit(type)?"nav":"mil", true);
      if(any.length){ feedback(hint,"war",true); return false; }
    }
    const ok=_buyUnit(n,type,pid,silent);
    if(ok && typeof mpSendCmd==="function" && n.id===state.player) mpSendCmd({t:"buy",type,pid});
    return ok;
  };
  const _tickFX=typeof tickBattleFX==="function"?tickBattleFX:null;
  if(_tickFX){
    tickBattleFX=function(dt){
      _tickFX(dt);
      const fx=ensureCombatFX();
      if(!fx.sparks)fx.sparks=[]; if(!fx.floats)fx.floats=[]; if(!fx.booms)fx.booms=[];
      const k=Math.min(3,(dt||16)/16);
      if((state.battles||[]).length && Math.random()<0.45*k){
        const b=state.battles[Math.floor(Math.random()*state.battles.length)];
        spawnBattleShots(b);
      }
      for(const s of fx.sparks){ s.life-=0.1*k; }
      for(const f of fx.floats){ f.life-=0.04*k; f.y=(f.y||0)+(f.vy|| -16)*0.016*k; }
      for(const o of fx.booms){ o.life-=0.07*k; }
      fx.sparks=fx.sparks.filter(s=>s.life>0);
      fx.floats=fx.floats.filter(s=>s.life>0);
      fx.booms=fx.booms.filter(s=>s.life>0);
    };
  }
  const _drawFX=typeof drawCombatFX==="function"?drawCombatFX:null;
  if(_drawFX){
    drawCombatFX=function(now){
      _drawFX(now);
      const fx=state.combatFX; if(!fx)return;
      ctx.save();
      for(const s of (fx.sparks||[])){
        const p=scrOf(s.x,s.y); if(!p.vis)continue;
        ctx.globalAlpha=Math.max(0,s.life);
        ctx.fillStyle="#ffe9a0";
        for(let i=0;i<(s.n||5);i++){
          const a=i/((s.n||5))*Math.PI*2, r=6*(1-s.life);
          ctx.fillRect(p.x+Math.cos(a)*r, p.y+Math.sin(a)*r, 2, 2);
        }
      }
      for(const o of (fx.booms||[])){
        const p=scrOf(o.x,o.y); if(!p.vis)continue;
        ctx.globalAlpha=Math.max(0,o.life)*0.8;
        ctx.strokeStyle="#ffb35a"; ctx.lineWidth=2;
        ctx.beginPath(); ctx.arc(p.x,p.y,(o.r||8)*(1.2-o.life),0,Math.PI*2); ctx.stroke();
      }
      ctx.font="700 11px sans-serif"; ctx.textAlign="center"; ctx.textBaseline="middle";
      for(const f of (fx.floats||[])){
        const p=scrOf(f.x,f.y); if(!p.vis)continue;
        ctx.globalAlpha=Math.max(0,f.life);
        ctx.fillStyle="#f4e2a4";
        ctx.fillText(String(f.txt||""), p.x, p.y);
      }
      ctx.restore();
    };
  }
  const _drawCL=drawCombatLayer;
  drawCombatLayer=function(now){
    _drawCL(now);
    // always keep player unit hits if any slipped through
    if((!state._unitHits||!state._unitHits.length) && (state.units||[]).some(u=>u.owner===state.player&&u.str>0)){
      if(typeof drawUnitFormations==="function") drawUnitFormations(now||performance.now());
    }
    // path preview
    const sel=(state.selectedUnits||[]).map(unitById).filter(u=>u&&u.str>0);
    const hoverPid=state._hoverDest, hoverBase=state._hoverBase;
    if(sel.length && (hoverPid>=0 || hoverBase>=0)){
      const dest=hoverBase>=0&&baseById(hoverBase)?baseById(hoverBase).pid:hoverPid;
      const u=sel[0];
      const path=fullUnitPath(u,dest);
      drawMarchPath(ctx,path,"rgba(250,220,120,0.95)", pathEtaMonths(u,dest), u);
    }
    for(const u of sel){
      if(u.dest>=0 && u.dest!==u.pid){
        const path=fullUnitPath(u,u.dest);
        drawMarchPath(ctx,path, displayColor(nations[u.owner])||"#eee", pathEtaMonths(u,u.dest), u);
      }
    }
    drawBuildHighlights();
    if(typeof UnitGL!=="undefined" && UnitGL.ok && unitStyle()!=="nato") UnitGL.draw(now);
  };
  const _dUF=drawUnitFormations;
  drawUnitFormations=function(now){
    _dUF(now);
    // enlarge hit boxes
    if(state._unitHits){
      for(const h of state._unitHits){ h.x-=6; h.y-=6; h.w+=12; h.h+=12; }
    }
  };
  // walk bob is handled in 2D drawFormation via dest; wrap if possible later
  const _renderShop=typeof renderShop==="function"?renderShop:null;
  if(_renderShop){
    renderShop=function(box){
      _renderShop(box);
      if(!box||state.player<0)return;
      const n=nations[state.player];
      const tray=document.createElement("div");
      tray.innerHTML=`<div class="st">Found a base — drag onto the map</div>
        <div class="shopgrid">
          ${shopDragCard("mil","Military Base",baseFoundCost("mil"),"★")}
          ${shopDragCard("nav","Naval Base",baseFoundCost("nav"),"⚓")}
        </div>
        <div class="small">Drag a card onto a province you own. Camps can train Riflemen immediately. Install modules (Barracks, Vehicle Depot, Airfield…) for bigger capabilities.</div>`;
      const head=box.querySelector(".head");
      if(head&&head.nextSibling) box.insertBefore(tray, head.nextSibling);
      else box.insertBefore(tray, box.firstChild);
      // upgrade panel for selected base
      const sel=state.selectedProv>=0?provinces[state.selectedProv]:null;
      const here=sel? (state.bases||[]).find(b=>b.pid===sel.id&&b.owner===n.id):null;
      const chosen=state.selectedBase!=null?baseById(state.selectedBase):here;
      if(chosen&&chosen.owner===n.id){
        const pane=document.createElement("div");
        pane.id="upgradeMount";
        box.appendChild(pane);
        renderUpgradePanel(pane,chosen);
      }
      hookShopDrag(box);
    };
  }
  const _rAB=renderActionBar;
  renderActionBar=function(){
    if(typeof renderUnitBar==="function"&&renderUnitBar()) return;
    _rAB();
    const bar=$("actionBar");
    if(!bar||state.phase!=="play"||state.player<0) return;
    if((state.selectedUnits||[]).length) return;
    const tray=`<button class="btn shopdrag" data-dragbuild="mil">★ Base (${fmt(baseFoundCost("mil"))})</button>
      <button class="btn shopdrag" data-dragbuild="nav">⚓ Naval (${fmt(baseFoundCost("nav"))})</button>`;
    if(!bar.innerHTML || bar.style.display==="none"){
      bar.style.display="flex";
      bar.innerHTML=`<span class="who">Build</span>${tray}<span class="who" style="font-weight:500;color:var(--muted)">Drag a base onto your land. Click a unit, then right-click to make them walk there.</span>`;
    } else if(!bar.querySelector("[data-dragbuild]")){
      bar.insertAdjacentHTML("afterbegin", tray);
    }
    hookShopDrag(bar);
    const mu=$("abMilU"); if(mu) mu.onclick=()=>{ const p=provinces[state.selectedProv]; const b=p&&baseAt(p.id,"mil"); if(b){ state.selectedBase=b.id; state.tab="shop"; document.querySelectorAll("#tabs button").forEach(x=>x.classList.toggle("on",x.dataset.t==="shop")); renderPanel(true);} };
    const nu=$("abNavU"); if(nu) nu.onclick=()=>{ const p=provinces[state.selectedProv]; const b=p&&baseAt(p.id,"nav"); if(b){ state.selectedBase=b.id; state.tab="shop"; document.querySelectorAll("#tabs button").forEach(x=>x.classList.toggle("on",x.dataset.t==="shop")); renderPanel(true);} };
  };
  const _place=placeBase;
  placeBase=function(nid,pid,kind,silent,instant){
    const b=_place(nid,pid,kind,silent,instant);
    if(b){ b.modules=b.modules||{}; b.maxHp=baseMaxHp(b); if(b.hp==null||b.hp===100)b.hp=b.maxHp; }
    return b;
  };
}

installPlayOps();

function installPlayLate(){
  zoomToNation=function(id){
    if(state.globeOn){
      const cap=nProvs(id).find(p=>p.capital)||nProvs(id)[0];
      if(cap){
        if(typeof globeLookAt==="function") globeLookAt(cap.cx,cap.cy,false);
        globe.tr=Math.min(view.cssW,view.cssH)*0.82;
        globe.r=globe.tr;
        globe.dirty=true;
      }
      return;
    }
    let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9,ok=false;
    for(const p of provinces)if(p.owner===id){ok=true;x0=Math.min(x0,p.bb.x0);y0=Math.min(y0,p.bb.y0);x1=Math.max(x1,p.bb.x1);y1=Math.max(y1,p.bb.y1);}
    if(!ok)return;
    const r=$("mapwrap").getBoundingClientRect(), pad=40;
    const s=clamp(Math.min((r.width-pad*2)/Math.max(40,x1-x0),(r.height-pad*2)/Math.max(40,y1-y0))*0.85,view.minS,view.maxS*0.6);
    view.ts=s; view.tox=r.width/2-((x0+x1)/2)*s; view.toy=r.height/2-((y0+y1)/2)*s;
    view.scale=s; view.ox=view.tox; view.oy=view.toy;
    if(typeof applyTx==="function") applyTx();
  };
  const _rs=resize;
  resize=function(){ _rs(); if(typeof UnitGL!=="undefined") UnitGL.resize(); };
  if(typeof UnitGL!=="undefined") UnitGL.init();
  refreshCExports();
}

function refreshCExports(){
  const C=window.CROWNFALL; if(!C)return;
  C.BASE_MODULES=BASE_MODULES;
  C.queueResearch=queueResearch;
  C.researchSlots=researchSlots;
  C.researchSpeed=researchSpeed;
  C.installModule=installModule;
  C.canInstallModule=canInstallModule;
  C.placeBase=placeBase;
  C.buyUnit=buyUnit;
  C.zoomToNation=zoomToNation;
  C.hitUnit=hitUnit;
  C.hitBase=hitBase;
  C.unitsInBox=unitsInBox;
  C.orderAttackBase=orderAttackBase;
  C.startTreasury=startTreasury;
  C.inPeacePeriod=inPeacePeriod;
  C.PEACE_MONTHS=PEACE_MONTHS;
  C.fullUnitPath=fullUnitPath;
  C.pathEtaMonths=pathEtaMonths;
  C.damageBase=damageBase;
  C.buildingsOf=buildingsOf;
  C.placeBuilding=placeBuilding;
  C.BUILDINGS=typeof BUILDINGS!=="undefined"?BUILDINGS:C.BUILDINGS;
  C.UnitGL=typeof UnitGL!=="undefined"?UnitGL:C.UnitGL;
  C.MP=typeof MP!=="undefined"?MP:C.MP;
  if(typeof mpHost==="function"){ C.mpHost=mpHost; C.mpJoin=mpJoin; C.mpSendCmd=mpSendCmd; C.mpIsHuman=mpIsHuman; C.mpPickIso=mpPickIso; C.mpPackSnap=mpPackSnap; C.mpApplySnap=mpApplySnap; C.mpManualHost=mpManualHost; C.mpManualJoin=mpManualJoin; }
  C.techLockedXor=typeof techLockedXor==="function"?techLockedXor:C.techLockedXor;
  C.baseCanTrain=baseCanTrain;
  C.baseHasMod=baseHasMod;
  C.baseSlots=baseSlots;
  C.baseSpeed=baseSpeed;
  C.issueWalk=issueWalk;
  if(typeof finishBaseModule==="function") C.finishBaseModule=finishBaseModule;
  C.TECHS=typeof TECHS!=="undefined"?TECHS:C.TECHS;
  C.view=view;
  C.applyTx=typeof applyTx==="function"?applyTx:C.applyTx;
  if(typeof tickUnitTravel==="function"){ C.tickUnitTravel=tickUnitTravel; C.unitSpeed=unitSpeed; C.buildTravel=buildTravel; }
  if(typeof toggleGlDebug==="function") C.toggleGlDebug=toggleGlDebug;
  if(typeof Unit3D!=="undefined") C.Unit3D=Unit3D;
  if(typeof UnitMesh!=="undefined") C.UnitMesh=UnitMesh;
  if(typeof scrOf==="function") C.scrOf=scrOf;
  if(typeof draw==="function") C.draw=draw;
  C.getUnitHits=()=>state._unitHits||[];
  C.getSelected=()=>(state.selectedUnits||[]).slice();
  C.setPaused=v=>{state.paused=!!v;};
  C.selectUnits=ids=>{state.selectedUnits=ids||[];};
  if(typeof spawnUnit==="function") C.spawnUnit=spawnUnit;
  if(typeof declareWar==="function") C.declareWar=declareWar;


  if(typeof UnitGL!=="undefined") C.UnitGL=UnitGL;
  if(typeof collectUnitFigures==="function") C.collectUnitFigures=collectUnitFigures;
}


/* ===== Weightier, slower, paid tech tree with labs and doctrines ===== */
var TECHS3=[
  // Economy — unique, not tiny % stacks
  {id:"book",name:"Bookkeeping",branch:"eco",tier:1,cost:40,gold:180,time:5,req:[],desc:"A professional treasury. +12% income and unlocks the National Bank path.",fx:{income:1.12}},
  {id:"bank",name:"National Bank",branch:"eco",tier:2,cost:70,gold:320,time:8,req:["book"],desc:"State credit and bonds. +15% income; wars no longer freeze civilian trade quite as hard.",fx:{income:1.15,warIncome:1.08}},
  {id:"ftrade",name:"Free Trade",branch:"eco",tier:3,cost:90,gold:400,time:12,req:["bank"],xor:"tradepol",desc:"Open ports. Tariffs fall; income and foreign relations improve.",fx:{income:1.1,tariff:0.6,rel:1},policy:"free_trade"},
  {id:"warecon",name:"War Economy",branch:"eco",tier:3,cost:90,gold:420,time:12,req:["bank"],xor:"tradepol",desc:"Factories on a war footing. +recruit speed, +upkeep, milder income hit in wars.",fx:{recruit:0.85,upkeep:1.12,warIncome:1.12},policy:"war_economy"},
  {id:"markets",name:"World Markets",branch:"eco",tier:4,cost:120,gold:700,time:18,req:["ftrade"],desc:"A global clearing house. Large income bonus and cheaper trade pacts.",fx:{income:1.18}},
  // Industry
  {id:"industry",name:"Industrialization",branch:"ind",tier:1,cost:50,gold:240,time:6,req:[],desc:"Foundries and rail. Unlock engineers; factories may be built.",fx:{income:1.06},unlock:"factory"},
  {id:"infra",name:"National Infrastructure",branch:"ind",tier:2,cost:80,gold:380,time:10,req:["industry"],desc:"Highways and ports. Faster land movement and slightly more income.",fx:{income:1.08,move:1.15}},
  {id:"steel",name:"Steel Works",branch:"ind",tier:3,cost:100,gold:520,time:14,req:["infra"],desc:"Armor plate and guns. Tanks and artillery cost 15% less and build faster.",fx:{recruit:0.9,armorCost:0.85}},
  {id:"computers",name:"Computing Machines",branch:"ind",tier:4,cost:140,gold:800,time:22,req:["steel"],desc:"An extra research slot and faster labs.",fx:{},slots:1},
  // Doctrine (mutually exclusive per branch)
  {id:"staff",name:"General Staff",branch:"doc",tier:1,cost:45,gold:200,time:6,req:[],desc:"Professional officers. +10% attack and capture pace; unlocks further doctrines.",fx:{atk:1.1,cap:1.1}},
  {id:"maneuver",name:"Maneuver Doctrine",branch:"doc",tier:2,cost:85,gold:400,time:12,req:["staff"],xor:"landdoc",desc:"Strike hard and move. Armor and motorized fight 20% better; infantry slightly worse in sieges.",fx:{atk:1.12,armorAtk:1.2,cap:0.95}},
  {id:"grandstrat",name:"Grand Battleplan",branch:"doc",tier:2,cost:85,gold:400,time:12,req:["staff"],xor:"landdoc",desc:"Prepared offensives. +20% capture pace and better defense; slower field movement.",fx:{cap:1.22,def:1.1,move:0.9}},
  {id:"combined",name:"Combined Arms",branch:"doc",tier:3,cost:110,gold:600,time:16,req:["maneuver"],desc:"Infantry, armor and guns fight as one. Large bonus when a mixed force is present.",fx:{combined:1.15}},
  // Infantry
  {id:"mgtech",name:"Machine Guns",branch:"inft",tier:1,cost:40,gold:160,time:5,req:[],desc:"Unlock Machine Gunners — devastating on defense.",fx:{},unlockUnit:"mg"},
  {id:"snipertech",name:"Marksman School",branch:"inft",tier:2,cost:70,gold:280,time:8,req:["mgtech"],desc:"Unlock Snipers, deadly against infantry and officers.",fx:{},unlockUnit:"sniper"},
  {id:"specialforcestech",name:"Special Forces",branch:"inft",tier:3,cost:110,gold:520,time:14,req:["snipertech","staff"],desc:"Unlock Special Forces. They need Barracks at the training base.",fx:{},unlockUnit:"sf"},
  // Armor
  {id:"mech",name:"Mechanization",branch:"arm",tier:1,cost:55,gold:280,time:8,req:["industry"],desc:"Unlock Tanks (trained at a Vehicle Depot).",fx:{},unlockUnit:"arm"},
  {id:"atguns",name:"Anti-Tank Guns",branch:"arm",tier:2,cost:80,gold:340,time:10,req:["mech"],desc:"Unlock Anti-Tank units — the answer to enemy armor.",fx:{},unlockUnit:"at"},
  {id:"artillery",name:"Field Artillery",branch:"arm",tier:2,cost:80,gold:340,time:10,req:["industry","staff"],desc:"Unlock Artillery batteries (Vehicle Depot).",fx:{},unlockUnit:"art"},
  // Air
  {id:"airforce",name:"Air Force",branch:"air",tier:1,cost:60,gold:300,time:8,req:["industry"],desc:"Unlock Fighters. Requires an Airfield module.",fx:{},unlockUnit:"air"},
  {id:"fighters",name:"Fighter Tactics",branch:"air",tier:2,cost:80,gold:360,time:10,req:["airforce"],desc:"Your fighters scramble faster and do more in support.",fx:{airAtk:1.2}},
  {id:"bombers",name:"Strategic Bombing",branch:"air",tier:2,cost:90,gold:420,time:12,req:["airforce"],desc:"Unlock Bombers and the strategic bombing action.",fx:{},unlockUnit:"bomb"},
  {id:"radar",name:"Radar",branch:"air",tier:3,cost:110,gold:500,time:14,req:["fighters"],desc:"Unlock Anti-Air guns and Radar Stations at bases. Incoming air is spotted sooner.",fx:{},unlockUnit:"aa",unlock:"radar"},
  {id:"airborne",name:"Airborne Forces",branch:"air",tier:3,cost:120,gold:560,time:16,req:["airforce","staff"],desc:"Unlock Paratroopers and paradrops from an Airfield.",fx:{},unlockUnit:"para"},
  {id:"jet",name:"Jet Engines",branch:"air",tier:4,cost:150,gold:900,time:24,req:["fighters","steel"],desc:"Jet aircraft. Fighters and bombers gain a large combat edge.",fx:{airAtk:1.35}},
  {id:"missiles",name:"Guided Missiles",branch:"air",tier:4,cost:150,gold:900,time:24,req:["radar","bombers"],desc:"Unlock missile strikes against distant provinces and bases.",fx:{}},
  // Navy
  {id:"yards",name:"Naval Yards",branch:"nav",tier:1,cost:50,gold:240,time:6,req:[],desc:"Unlock Destroyers at any Naval Base.",fx:{},unlockShip:"dd"},
  {id:"merchant",name:"Merchant Marine",branch:"nav",tier:2,cost:70,gold:320,time:8,req:["yards"],desc:"Unlock Cruisers and stronger sea supply.",fx:{},unlockShip:"cl"},
  {id:"dread",name:"Dreadnoughts",branch:"nav",tier:3,cost:120,gold:700,time:16,req:["merchant"],desc:"Unlock Battleships — needs a Dry Dock module.",fx:{},unlockShip:"bb"},
  {id:"subs",name:"Submarine Warfare",branch:"nav",tier:3,cost:110,gold:560,time:14,req:["yards"],desc:"Unlock Submarines — needs Submarine Pens.",fx:{},unlockShip:"ss"},
  {id:"navalair",name:"Naval Aviation",branch:"nav",tier:3,cost:120,gold:700,time:16,req:["merchant","airforce"],desc:"Carriers (Dry Dock) and better sea-air cooperation.",fx:{},unlockShip:"cv"},
  {id:"bluewater",name:"Blue-Water Navy",branch:"nav",tier:4,cost:150,gold:900,time:22,req:["dread"],desc:"Global reach. Invasions are cheaper and more likely to land.",fx:{invade:1.25}},
  // Medicine / civic
  {id:"fieldmed",name:"Field Medicine",branch:"civ",tier:1,cost:45,gold:200,time:6,req:[],desc:"Unlock Medics (Field Hospital module) and fewer battle deaths.",fx:{casualty:0.85},unlockUnit:"medic"},
  {id:"hegemony",name:"Hegemony",branch:"civ",tier:4,cost:160,gold:1000,time:24,req:["bank","staff"],desc:"Diplomatic weight. Easier puppets, more Congress influence.",fx:{diplo:1.25}},
  // Late unique
  {id:"nukeprog",name:"Nuclear Program",branch:"sec",tier:5,cost:200,gold:1600,time:36,req:["computers","missiles"],desc:"Opens a long, dangerous path to nuclear weapons.",fx:{}},
  {id:"delivery",name:"Delivery Vehicles",branch:"sec",tier:5,cost:180,gold:1400,time:30,req:["nukeprog","jet"],desc:"Warheads can reach distant capitals.",fx:{}},
  // Abilities / policies as techs
  {id:"intel",name:"Secret Service",branch:"sec",tier:2,cost:80,gold:360,time:10,req:["staff"],desc:"Unlock spy missions: recon, sabotage, and propaganda.",fx:{},ability:"spies"},
  {id:"codes",name:"Signals Intelligence",branch:"sec",tier:3,cost:110,gold:520,time:14,req:["intel","radar"],desc:"Better recon and a chance to foil enemy surprises.",fx:{intel:1.3}}
];
var TECH_BRANCH3={eco:"Economy",ind:"Industry",doc:"Doctrine",inft:"Infantry",arm:"Armor",air:"Air",nav:"Navy",civ:"Civic",sec:"Security"};

var BUILDINGS={
  lab:{name:"Research Lab",cost:420,time:4,desc:"+40% research speed and +1 research slot. Required to research at a decent pace.",emoji:"🔬"},
  uni:{name:"University",cost:780,time:6,desc:"+60% research speed and +1 slot. A heavier investment in science.",emoji:"🎓",need:"lab"},
  factory:{name:"Factory",cost:480,time:4,desc:"+8% income and 10% cheaper unit recruitment in this nation.",emoji:"🏭",needTech:"industry"},
  hospitalb:{name:"Hospital",cost:400,time:4,desc:"Nationwide medical care: slightly faster manpower recovery and medic bonuses.",emoji:"🏥"},
  bunker:{name:"Bunker Network",cost:360,time:3,desc:"Capital and this province gain extra fortification.",emoji:"▣"},
  silo:{name:"Missile Silo",cost:900,time:8,desc:"Missile strikes cost less and refresh sooner. Needs Guided Missiles.",emoji:"▲",needTech:"missiles"}
};
function buildingCost(kind){ return (BUILDINGS[kind]&&BUILDINGS[kind].cost)||400; }
function ensureBuildings(){ if(!state.buildings)state.buildings=[]; if(!state.nextBldId)state.nextBldId=1; return state.buildings; }
function buildingsOf(nid,kind){ ensureBuildings(); return state.buildings.filter(b=>b.owner===nid&&(!kind||b.kind===kind)&&(b.buildLeft||0)<=0); }
function canPlaceBuilding(nid,pid,kind){
  const p=provinces[pid], n=nations[nid], d=BUILDINGS[kind];
  if(!d) return "Unknown building.";
  if(!p||!n||p.owner!==nid) return "You can only build on land you own.";
  if(d.needTech && !hasTech(n,d.needTech)) return "Requires "+(techById(d.needTech)||{name:d.needTech}).name+".";
  if(d.need && !buildingsOf(nid,d.need).length && kind!==d.need){
    // allow first lab without prior
    if(!(kind==="lab")) return "Build a "+(BUILDINGS[d.need]||{name:d.need}).name+" first.";
  }
  if((state.buildings||[]).some(b=>b.pid===pid&&b.kind===kind&&b.owner===nid)) return "Already present here.";
  if((n.money||0)<d.cost) return "Need "+fmt(d.cost)+" cr.";
  return null;
}
function placeBuilding(nid,pid,kind,silent){
  const err=canPlaceBuilding(nid,pid,kind);
  if(err){ if(!silent&&nid===state.player) feedback(err,"war",true); return null; }
  const n=nations[nid], d=BUILDINGS[kind];
  n.money-=d.cost;
  ensureBuildings();
  const b={id:state.nextBldId++, owner:nid, pid, kind, buildLeft:d.time};
  state.buildings.push(b);
  if(!silent){
    log("sys",n.name+" began a "+d.name+" in "+provinces[pid].name+".");
    if(nid===state.player) feedback(d.name+" — "+fmt(d.cost)+" cr, "+d.time+" months.","good",false);
  }
  return b;
}

function researchSlots(n){
  let s=1;
  if(hasTech(n,"computers")) s+=1;
  s+=buildingsOf(n.id,"lab").length;
  s+=buildingsOf(n.id,"uni").length;
  return Math.min(4,s);
}
function researchSpeed(n){
  const res=(n.budget&&n.budget.res||0)/100;
  let sp=(0.45+res*0.85)*techMul(n,"research",1);
  const labs=buildingsOf(n.id,"lab").length, uni=buildingsOf(n.id,"uni").length;
  sp*=(1+labs*0.4+uni*0.6);
  if(!labs && !uni) sp*=0.75; // labs matter
  return sp;
}
function techById(id){ return (typeof TECHS!=="undefined"?TECHS:TECHS3).find(t=>t.id===id); }
function techLockedXor(n,t){
  if(!t||!t.xor)return false;
  return (typeof TECHS!=="undefined"?TECHS:TECHS3).some(o=>o.xor===t.xor&&o.id!==t.id&&hasTech(n,o.id));
}
function techNear(n,t){
  if(!t)return false;
  if(hasTech(n,t.id))return true;
  const req=t.req||[];
  if(!req.length)return true;
  if(req.every(r=>hasTech(n,r))) return true;
  // one step away: every req is itself available or done
  return req.every(r=>{
    if(hasTech(n,r))return true;
    const p=techById(r);
    return p&&(p.req||[]).every(rr=>hasTech(n,rr));
  });
}

function installTechRework(){
  if(typeof TECHS!=="undefined"){
    TECHS.length=0;
    for(const t of TECHS3) TECHS.push(t);
  }
  if(typeof TECH_BRANCH!=="undefined"){
    for(const k of Object.keys(TECH_BRANCH3)) TECH_BRANCH[k]=TECH_BRANCH3[k];
    for(const k of Object.keys(TECH_BRANCH)) if(!TECH_BRANCH3[k] && k!=="eco") { /* keep extras */ }
  }
  const _queue=queueResearch;
  queueResearch=function(n,id,silent){
    const t=techById(id);
    if(!t||!n||hasTech(n,id))return false;
    if(techLockedXor(n,t)){ if(n.id===state.player&&!silent) feedback("You already chose a rival doctrine in this branch.","war",true); return false; }
    const gold=t.gold||0;
    if(gold && (n.money||0)<gold){ if(n.id===state.player&&!silent) feedback("Need "+fmt(gold)+" cr in the treasury to fund this project.","war",true); return false; }
    const ok=_queue(n,id,true);
    if(ok && gold){ n.money-=gold; }
    if(ok && n.id===state.player && !silent){
      feedback((t.name)+" funded — "+(gold?fmt(gold)+" cr, ":"")+(t.time||"?")+" months at current labs.","good",false);
    }
    return ok;
  };
  const _avail=typeof techAvail==="function"?techAvail:null;
  techAvail=function(n,t){
    if(!t)return false;
    if(techLockedXor(n,t))return false;
    if(_avail) return _avail(n,t);
    return (t.req||[]).every(r=>hasTech(n,r));
  };
  const _render=typeof renderTechTree==="function"?renderTechTree:null;
  if(_render){
    const __rt=_render;
    renderTechTree=function(box){
      __rt(box);
      if(!box)return;
      // hide far tiers
      const n=state.player>=0?nations[state.player]:null;
      if(!n)return;
      box.querySelectorAll("[data-tech], .tcard, .tech").forEach(el=>{
        const id=el.dataset.tech||el.dataset.id||el.getAttribute("data-id");
        if(!id)return;
        const t=techById(id);
        if(t && !techNear(n,t) && !hasTech(n,t.id)){
          el.style.opacity="0.28";
          el.style.filter="grayscale(0.8)";
          el.title="Locked — research closer prerequisites first";
        }
        if(t&&t.xor&&techLockedXor(n,t)){
          el.style.opacity="0.35";
          el.title="Locked — a rival doctrine was already chosen";
        }
      });
      const note=document.createElement("div");
      note.className="small";
      note.style.marginTop="8px";
      note.innerHTML="Research needs a <b>Research Lab</b> (drag from the Shop) to run at full speed. You start with one project slot. Doctrines in the same branch are mutually exclusive. Projects cost treasury money as well as time.";
      box.appendChild(note);
      // building cards
      const build=document.createElement("div");
      build.innerHTML=`<div class="st">Science & civic buildings — drag onto the map</div>
        <div class="shopgrid">
          ${Object.entries(BUILDINGS).map(([id,d])=>`<button class="shopcard shopdrag" data-dragbuild="${id}"><div class="ic">${d.emoji}</div><b>${d.name}</b><div class="meta go">${fmt(d.cost)} cr · ${d.time} mo<br>${d.desc}</div></button>`).join("")}
        </div>`;
      box.appendChild(build);
      if(typeof hookShopDrag==="function") hookShopDrag(box);
    };
  }
  const _tickB=typeof tickBases==="function"?tickBases:null;
  // buildings tick with gameTick wrap
  const _gt=gameTick;
  gameTick=function(){
    _gt();
    ensureBuildings();
    for(const b of state.buildings){
      if((b.buildLeft||0)>0){
        b.buildLeft--;
        if(b.buildLeft<=0 && nations[b.owner]&&nations[b.owner].id===state.player){
          const d=BUILDINGS[b.kind];
          const p=provinces[b.pid];
          notify((d?d.name:"Building")+" completed"+(p?" in "+p.name:"")+".","good","info");
        }
      }
    }
    // factory income is handled via techMul hook if present — apply a light money drip? handled in ledger if we wrap previewLedger
  };
  if(typeof techMul==="function"){
    const _tm=techMul;
    techMul=function(n,key,base){
      let v=_tm(n,key,base);
      if(key==="income"||key==="recruit"){
        const fac=buildingsOf(n.id,"factory").length;
        if(key==="income") v*=(1+0.08*fac);
        if(key==="recruit") v*=(1-0.05*Math.min(3,fac));
      }
      if(key==="combined" && hasTech(n,"combined")) v*=1.15;
      return v;
    };
  }
}
installTechRework();

/* ===== Dead-simple army control: click to select, right-click to move ===== */
function installArmyControls(){
  const cv=typeof canvas!=="undefined"?canvas:$("c");
  if(!cv || cv._armyCtrl) return;
  cv._armyCtrl=true;
  state.moveMode=false;
  state.keysDown=state.keysDown||{};
  state._edge=null;

  const _spawn=typeof spawnUnit==="function"?spawnUnit:null;
  if(_spawn){
    spawnUnit=function(nid,pid,str,type,opts){
      const u=_spawn(nid,pid,str,type,opts);
      if(u){
        u.maxStr=u.maxStr||u.str;
        u.bornAt=performance.now();
        if(nid===state.player && state.phase==="play"){
          state.selectedUnits=[u.id];
          state.selected=nid;
          if(typeof feedback==="function") feedback((typeof unitKind==="function"&&unitKind(type)?unitKind(type).name:(type||"Unit"))+" is ready at your base. Click them, then right-click where they should go.","good",false);
          renderArmyUI();
        }
      }
      return u;
    };
  }

  const _bar=typeof renderUnitBar==="function"?renderUnitBar:null;
  if(_bar){
    renderUnitBar=function(){
      const ok=_bar();
      const bar=$("actionBar");
      if(!bar||state.phase!=="play"||!(state.selectedUnits||[]).length){ renderArmyUI(); return ok; }
      if(!$("uMove")){
        const b=document.createElement("button");
        b.className="btn gold"; b.id="uMove"; b.textContent=state.moveMode?"Click the map…":"Move";
        b.title="Then click where they should go (handy if you have no right-click)";
        b.onclick=()=>{ state.moveMode=!state.moveMode; b.textContent=state.moveMode?"Click the map…":"Move"; renderArmyUI(); };
        bar.appendChild(b);
      } else {
        $("uMove").textContent=state.moveMode?"Click the map…":"Move";
        $("uMove").classList.toggle("on", !!state.moveMode);
      }
      renderArmyUI();
      return true;
    };
  }

  function pt(e){
    const r=cv.getBoundingClientRect();
    return {sx:e.clientX-r.left, sy:e.clientY-r.top, r};
  }
  function ownUnitAt(sx,sy){
    const id=typeof hitUnit==="function"?hitUnit(sx,sy):-1;
    if(id<0)return null;
    const u=unitById(id);
    return (u&&u.owner===state.player&&u.str>0)?u:null;
  }
  function enemyAt(sx,sy){
    const uid=typeof hitUnit==="function"?hitUnit(sx,sy):-1;
    if(uid>=0){
      const u=unitById(uid);
      if(u&&u.owner!==state.player&&u.str>0) return {kind:"unit",uid,nid:u.owner,pid:u.pid};
    }
    const bid=typeof hitBase==="function"?hitBase(sx,sy):-1;
    if(bid>=0){
      const b=typeof baseById==="function"?baseById(bid):null;
      if(b&&b.owner!==state.player) return {kind:"base",bid,nid:b.owner,pid:b.pid};
    }
    return null;
  }
  function selectUnit(uid, add){
    if(!state.selectedUnits) state.selectedUnits=[];
    if(add){
      if(state.selectedUnits.includes(uid)) state.selectedUnits=state.selectedUnits.filter(id=>id!==uid);
      else state.selectedUnits.push(uid);
    } else state.selectedUnits=[uid];
    if(typeof renderActionBar==="function") renderActionBar();
    renderArmyUI();
  }
  function orderTo(sx,sy){
    if(!playerCanOrder || !playerCanOrder()) return false;
    const ids=(state.selectedUnits||[]).filter(id=>{const u=unitById(id);return u&&u.owner===state.player&&u.str>0;});
    if(!ids.length) return false;
    const en=enemyAt(sx,sy);
    if(en){
      if(en.kind==="base" && typeof issueWalk==="function"){ issueWalk(ids, en.pid, en.bid); renderArmyUI(); return true; }
      if(typeof issueWalk==="function"){ issueWalk(ids, en.pid, -1); renderArmyUI(); return true; }
    }
    const dest=typeof hitProv==="function"?hitProv(sx,sy):-1;
    if(dest<0) return false;
    if(typeof issueWalk==="function") issueWalk(ids, dest, -1);
    else if(typeof orderMove==="function") orderMove(ids, dest, true);
    state.moveMode=false;
    if(typeof renderActionBar==="function") renderActionBar();
    renderArmyUI();
    return true;
  }

  // Click target may be the map canvas or the 3D overlay sitting on top of it
  const isMapEvt=e=>!e.target||e.target===cv||e.target===document.getElementById("c3d")||e.target===document.getElementById("mapwrap")||e.target.id==="c"||e.target.id==="c3d";
  const isTyping=e=>{
    const t=e.target;
    if(!t)return false;
    const tag=(t.tagName||"").toUpperCase();
    if(tag==="INPUT"||tag==="TEXTAREA"||tag==="SELECT")return true;
    if(t.isContentEditable)return true;
    return false;
  };
  const nearOwnUnit=(sx,sy)=>{
    if(typeof ownUnitAt==="function" && ownUnitAt(sx,sy)) return true;
    const hits=state._unitHits||[];
    const pad=36;
    for(const h of hits){
      const u=typeof unitById==="function"?unitById(h.uid):null;
      if(!u||u.owner!==state.player||u.str<=0)continue;
      if(sx>=h.x-pad&&sx<=h.x+h.w+pad&&sy>=h.y-pad&&sy<=h.y+h.h+pad) return true;
    }
    return false;
  };
  const beginPan=(e,sx,sy)=>{
    state._apan={sx,sy,from:e.button};
    state._armyMoved=0;
    state._armyLast={x:e.clientX,y:e.clientY};
    dragging=true; moved=0; lastX=e.clientX; lastY=e.clientY;
    cv.classList.add("drag");
    try{cv.focus();}catch(err){}
  };
  const applyDragPan=(e)=>{
    const lx=state._armyLast?state._armyLast.x:e.clientX;
    const ly=state._armyLast?state._armyLast.y:e.clientY;
    const dx=e.clientX-lx, dy=e.clientY-ly;
    state._armyLast={x:e.clientX,y:e.clientY};
    state._armyMoved=(state._armyMoved||0)+Math.abs(dx)+Math.abs(dy);
    moved=state._armyMoved;
    if(typeof panBy==="function") panBy(dx,dy);
  };

  if(!cv.hasAttribute("tabindex")) cv.setAttribute("tabindex","0");
  cv.style.outline="none";

  cv.addEventListener("mousedown", e=>{
    if(state.phase!=="play"||state.player<0) return;
    if(!isMapEvt(e) && e.target!==cv) return;
    if(state.buildDrag) return;
    const {sx,sy}=pt(e);
    state._armyMoved=0;
    state._armyLast={x:e.clientX,y:e.clientY};
    // Middle or Alt: always pan
    if(e.button===1 || e.altKey){
      beginPan(e,sx,sy);
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if(e.button===2){
      // Right: click = move order; drag more than 6px = pan
      state._rmb={sx,sy,x:e.clientX,y:e.clientY};
      state._armyMoved=0;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if(e.button===0){
      const wantBox=!!(e.shiftKey||state.boxSelMode||nearOwnUnit(sx,sy));
      if(wantBox){
        state.boxSel={x:sx,y:sy,sx,sy,shifted:!!e.shiftKey};
        dragging=false; moved=0;
      } else {
        beginPan(e,sx,sy);
      }
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);

  window.addEventListener("mousemove", e=>{
    if(state._rmb && !state._apan){
      const dx=e.clientX-(state._armyLast?state._armyLast.x:e.clientX);
      const dy=e.clientY-(state._armyLast?state._armyLast.y:e.clientY);
      state._armyLast={x:e.clientX,y:e.clientY};
      state._armyMoved=(state._armyMoved||0)+Math.abs(dx)+Math.abs(dy);
      moved=state._armyMoved;
      if(state._armyMoved>6){
        // convert the right-drag into a pan
        if(!state._rmb.panning){
          state._rmb.panning=true;
          cv.classList.add("drag");
        }
        if(typeof panBy==="function") panBy(dx,dy);
      }
      return;
    }
    if(state._apan && (e.buttons || e.altKey)){
      applyDragPan(e);
      return;
    }
    if(state.boxSel && state.phase==="play"){
      const {sx,sy}=pt(e);
      const dx=Math.abs(e.clientX-(state._armyLast?state._armyLast.x:e.clientX));
      const dy=Math.abs(e.clientY-(state._armyLast?state._armyLast.y:e.clientY));
      state._armyMoved=(state._armyMoved||0)+dx+dy;
      moved=state._armyMoved;
      state._armyLast={x:e.clientX,y:e.clientY};
      state.boxSel.sx=sx; state.boxSel.sy=sy;
      if(state._armyMoved>4 && typeof showBoxSel==="function") showBoxSel(true,state.boxSel.x,state.boxSel.y,sx,sy);
      const dest=typeof hitProv==="function"?hitProv(sx,sy):-1; state._hoverDest=dest; state._hoverBase=typeof hitBase==="function"?hitBase(sx,sy):-1;
    }
  }, true);

  window.addEventListener("mouseup", e=>{
    if(state._apan){ state._apan=null; cv.classList.remove("drag"); }
    if(state._rmb){
      const start=state._rmb; state._rmb=null;
      cv.classList.remove("drag");
      if(state.phase==="play" && (state._armyMoved||0)<=6 && !start.panning){
        orderTo(start.sx, start.sy);
      }
    }
    if(state.boxSel && e.button===0 && state.phase==="play"){
      const box=state.boxSel; state.boxSel=null;
      if(typeof showBoxSel==="function") showBoxSel(false);
      const {sx,sy}=pt(e);
      if((state._armyMoved||moved)>6){
        const ids=typeof unitsInBox==="function"?unitsInBox(box.x,box.y,sx,sy):[];
        if(box.shifted){
          const set=new Set(state.selectedUnits||[]);
          ids.forEach(id=>set.add(id));
          state.selectedUnits=[...set];
        } else state.selectedUnits=ids;
        if(typeof renderActionBar==="function") renderActionBar();
        renderArmyUI();
        state._handledClick=true;
      } else {
        state._pendingArmyClick={sx:box.x,sy:box.y,shifted:box.shifted};
      }
    }
  }, true);

  cv.addEventListener("click", e=>{
    if(state.phase!=="play"||state.player<0) return;
    if(e.target!==cv && e.target!==$("c3d")) return;
    if(state._handledClick){ state._handledClick=false; e.stopImmediatePropagation(); return; }
    if((moved||0)>6 && !(state._pendingArmyClick)) return;
    const p=state._pendingArmyClick||pt(e);
    state._pendingArmyClick=null;
    const sx=p.sx, sy=p.sy, shifted=!!(e.shiftKey||p.shifted);
    if(state.moveMode){
      if(orderTo(sx,sy)){ e.stopImmediatePropagation(); return; }
    }
    const mine=ownUnitAt(sx,sy);
    if(mine){
      selectUnit(mine.id, shifted);
      e.stopImmediatePropagation();
      return;
    }
    const ids=(state.selectedUnits||[]).filter(id=>{const u=unitById(id);return u&&u.owner===state.player;});
    if(ids.length){
      const en=enemyAt(sx,sy);
      if(en){ orderTo(sx,sy); e.stopImmediatePropagation(); return; }
      // left click on empty ground or own land: deselect, do NOT move
      state.selectedUnits=[];
      state.moveMode=false;
      if(typeof renderActionBar==="function") renderActionBar();
      renderArmyUI();
      // let the click also select the province (don't stop)
      return;
    }
  }, true);

  cv.addEventListener("contextmenu", e=>{
    e.preventDefault();
    if(state.phase!=="play"||state.player<0) return;
    // A real right-CLICK (no drag) already issued a move on mouseup.
    // Don't issue a second order from contextmenu.
    if((state._armyMoved||0)>6) e.stopImmediatePropagation();
  }, true);

  cv.addEventListener("wheel", e=>{
    if(state.phase==="title") return;
    if(state._camLock) return;
    e.preventDefault();
    e.stopPropagation();
    const {sx,sy}=pt(e);
    if(typeof cameraWheel==="function") cameraWheel(e,sx,sy);
    else if(typeof zoomAt==="function" && !state.globeOn) zoomAt(sx,sy,e.deltaY<0?1.12:1/1.12);
  }, {passive:false, capture:true});
  const wrap=$("mapwrap");
  if(wrap && !wrap._camWheel){
    wrap._camWheel=true;
    wrap.addEventListener("wheel", e=>{
      if(state.phase==="title") return;
      if(state._camLock) return;
      e.preventDefault();
      e.stopPropagation();
      const r=cv.getBoundingClientRect();
      const sx=e.clientX-r.left, sy=e.clientY-r.top;
      if(typeof cameraWheel==="function") cameraWheel(e,sx,sy);
    }, {passive:false, capture:true});
  }

  window.addEventListener("keydown", e=>{
    if(isTyping(e)) return;
    if(e.key==="F3"){ e.preventDefault(); if(typeof toggleGlDebug==="function") toggleGlDebug(); return; }
    const code=e.code||"";
    const k=e.key||"";
    const isWASD=code==="KeyW"||code==="KeyA"||code==="KeyS"||code==="KeyD"||k==="w"||k==="a"||k==="s"||k==="d"||k==="W"||k==="A"||k==="S"||k==="D";
    const isArrow=code.startsWith("Arrow")||k.startsWith("Arrow");
    if(isWASD||isArrow){
      if((k==="s"||k==="S"||code==="KeyS") && (e.ctrlKey||e.metaKey)){
        e.preventDefault();
        if(state.phase==="play" && typeof saveManual==="function") saveManual();
        return;
      }
      if(!state.keysDown) state.keysDown={};
      if(isArrow) state.keysDown[k.toLowerCase()]=true;
      if(code==="KeyW"||k==="w"||k==="W") state.keysDown.w=true;
      if(code==="KeyA"||k==="a"||k==="A") state.keysDown.a=true;
      if(code==="KeyS"||k==="s"||k==="S") state.keysDown.s=true;
      if(code==="KeyD"||k==="d"||k==="D") state.keysDown.d=true;
      if(k.toLowerCase()==="arrowleft") state.keysDown.arrowleft=true;
      if(k.toLowerCase()==="arrowright") state.keysDown.arrowright=true;
      if(k.toLowerCase()==="arrowup") state.keysDown.arrowup=true;
      if(k.toLowerCase()==="arrowdown") state.keysDown.arrowdown=true;
      e.preventDefault();
      return;
    }
    if((k==="Home"||code==="Home") && state.phase==="play"){
      e.preventDefault();
      if(typeof centerOnCountry==="function") centerOnCountry();
      return;
    }
    if(k==="Escape"){ state.moveMode=false; renderArmyUI(); }
  }, true);
  window.addEventListener("keyup", e=>{
    if(!state.keysDown) state.keysDown={};
    const code=e.code||"";
    const k=(e.key||"").toLowerCase();
    state.keysDown[k]=false;
    if(code==="KeyW") state.keysDown.w=false;
    if(code==="KeyA") state.keysDown.a=false;
    if(code==="KeyS") state.keysDown.s=false;
    if(code==="KeyD") state.keysDown.d=false;
    if(k.startsWith("arrow")) state.keysDown[k]=false;
  }, true);

    const _frame=typeof frame==="function"?null:null;
  // hook the existing rAF loop via tickCam wrap
  const _tickCam=typeof tickCam==="function"?tickCam:null;
  if(_tickCam){
    tickCam=function(dt){
      _tickCam(dt);
      armyPanTick(dt);
      if(state.glDebug) refreshGlDebug();
    };
  }
}

function panBy(dx,dy){
  if(state.globeOn){
    globe.tlon=globe.lon=globe.lon-dx*0.35;
    globe.tlat=globe.lat=clamp(globe.lat+dy*0.25,-80,80);
    if(globe.lon>180)globe.lon-=360; if(globe.lon<-180)globe.lon+=360;
    globe.tlon=globe.lon; globe.dirty=true;
  } else {
    view.ox+=dx; view.oy+=dy; view.tox=view.ox; view.toy=view.oy;
    if(typeof applyTx==="function") applyTx();
  }
}

function armyPanTick(dt){
  if(state._camLock) return;
  if(state.phase==="title") return;
  const kd=state.keysDown||{};
  let dx=0, dy=0;
  const sp=0.55*(dt||16);
  if(kd.arrowleft||kd.a) dx+=sp;
  if(kd.arrowright||kd.d) dx-=sp;
  if(kd.arrowup||kd.w) dy+=sp;
  if(kd.arrowdown||kd.s) dy-=sp;
  // edge scroll (off by default; Settings → Edge scroll)
  if(state.edgeScroll && state.phase==="play" && !state.boxSel && !state.buildDrag){
    const wrap=$("mapwrap");
    if(wrap && state._mouseCss){
      const r=wrap.getBoundingClientRect();
      const m=18, x=state._mouseCss.x, y=state._mouseCss.y;
      const es=0.45*(dt||16);
      if(x<m) dx+=es*(1-x/m);
      if(x>r.width-m) dx-=es*(1-(r.width-x)/m);
      if(y<m) dy+=es*(1-y/m);
      if(y>r.height-m) dy-=es*(1-(r.height-y)/m);
    }
  }
  if(dx||dy) panBy(dx,dy);
}

function trackMouseCss(e){
  const wrap=$("mapwrap"); if(!wrap)return;
  const r=wrap.getBoundingClientRect();
  state._mouseCss={x:e.clientX-r.left,y:e.clientY-r.top};
}
window.addEventListener("mousemove", trackMouseCss, {passive:true});

function renderArmyUI(){
  renderMoveHint();
  renderSelPanel();
  if(typeof renderPickHint==="function") renderPickHint();
  if(state.glDebug) refreshGlDebug();
}

function renderMoveHint(){
  let el=$("moveHint");
  if(!el){
    el=document.createElement("div");
    el.id="moveHint";
    const wrap=$("mapwrap"); if(!wrap)return;
    wrap.appendChild(el);
  }
  const n=(state.selectedUnits||[]).filter(id=>{const u=unitById(id);return u&&u.owner===state.player&&u.str>0;}).length;
  if(state.phase==="play" && n>0){
    el.style.display="block";
    el.textContent=state.moveMode?"Click the map to move":"Right-click to move";
  } else if(state.phase==="play" && (state.units||[]).some(u=>u.owner===state.player&&u.str>0)){
    el.style.display="block";
    el.textContent="Click a unit to select it, then right-click to move";
  } else {
    el.style.display="none";
  }
}

function renderSelPanel(){
  let el=$("selPanel");
  if(!el){
    el=document.createElement("div");
    el.id="selPanel";
    const wrap=$("mapwrap"); if(!wrap)return;
    wrap.appendChild(el);
  }
  const ids=(state.selectedUnits||[]).map(unitById).filter(u=>u&&u.owner===state.player&&u.str>0);
  if(state.phase!=="play" || !ids.length){ el.style.display="none"; return; }
  el.style.display="block";
  const rows=ids.slice(0,12).map(u=>{
    const typ=typeof unitKind==="function"?unitKind(u.type):null;
    const name=typ&&typ.name?typ.name:(u.type||"Unit");
    const max=u.maxStr||u.str;
    const hp=Math.max(0,Math.min(1,u.str/(max||1)));
    const hpTxt=Math.round(hp*100)+"%";
    return `<div class="selrow"><b>${escArmy(name)}</b>
      <div class="selhp"><i style="width:${hp*100}%"></i></div>
      <span class="selhpt">${hpTxt}</span></div>`;
  }).join("");
  el.innerHTML=`<div class="st">${ids.length} selected</div>${rows}
    <button class="btn gold" id="selMove">${state.moveMode?"Click the map…":"Move"}</button>
    <div class="small">Right-click the map to move. Click an enemy to attack.</div>`;
  const b=$("selMove"); if(b) b.onclick=()=>{ state.moveMode=!state.moveMode; if(typeof renderActionBar==="function") renderActionBar(); renderArmyUI(); };
}

function escArmy(s){ return String(s||"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;"}[c])); }

function alwaysShowPlayerUnits(){
  const _csu=typeof combatShowUnits==="function"?combatShowUnits:null;
  combatShowUnits=function(){
    if(state.player>=0 && (state.units||[]).some(u=>u.owner===state.player&&u.str>0)) return true;
    if((state.trainQWait)|| (nations[state.player]&&(nations[state.player].trainQ||[]).length)) return true;
    return _csu?_csu():true;
  };
}

function hookArmyDraw(){
  const _drawCL=typeof drawCombatLayer==="function"?drawCombatLayer:null;
  if(_drawCL && !drawCombatLayer._army){
    const prev=drawCombatLayer;
    drawCombatLayer=function(now){
      if(typeof drawUnitFormations!=="undefined") drawUnitFormations._drew=false;
      prev(now);
      if(typeof unitStyle==="function" && unitStyle()==="nato") return;
      if(typeof Unit3D!=="undefined" && !(drawUnitFormations&&drawUnitFormations._drew)){
        Unit3D.drawAndHit(ctx, now||performance.now());
      }
    };
    drawCombatLayer._army=true;
  }
  const _dUF=typeof drawUnitFormations==="function"?drawUnitFormations:null;
  if(_dUF && !drawUnitFormations._army){
    drawUnitFormations=function(now){
      if(typeof unitStyle==="function" && unitStyle()!=="nato"){
        if(typeof Unit3D!=="undefined") Unit3D.drawAndHit(ctx, now||performance.now());
        else _dUF(now);
        drawUnitFormations._drew=true;
        return;
      }
      _dUF(now);
    };
    drawUnitFormations._army=true;
  }
}

alwaysShowPlayerUnits();
hookArmyDraw();
if(typeof document!=="undefined"){
  if(document.readyState==="loading") document.addEventListener("DOMContentLoaded", installArmyControls);
  else installArmyControls();
}

/* ===== Continuous map travel: walk/drive/fly/sail along the path, never teleport ===== */
function unitLocomotion(type){
  const t=typeof normType==="function"?normType(type):type;
  if(t==="air"||t==="bomb"||t==="transport") return "fly";
  if(t==="dd"||t==="cl"||t==="bb"||t==="cv"||t==="ss") return "sail";
  if(t==="arm"||t==="art"||t==="aa") return "drive";
  return "walk";
}
function unitSpeed(u, terrain){
  const typ=typeof normType==="function"?normType(u&&u.type): (u&&u.type)||"rifle";
  const monthSec=(typeof TICK==="number"?TICK:700)/1000;
  const mul={
    rifle:1, inf:1, sniper:0.88, medic:0.9, eng:0.85, mg:0.8, at:0.86, aa:0.72,
    sf:1.22, para:1.05, marine:1.0, arm:1.45, art:0.7,
    air:3.3, bomb:2.6, transport:2.4,
    dd:1.65, cl:1.45, bb:1.15, cv:1.3, ss:1.4
  };
  let dist=120*(mul[typ]||1); // world units per month at 1x
  const loco=unitLocomotion(typ);
  const terr=String(terrain||"");
  if(loco!=="fly"){
    if(/mountain|mount/.test(terr)) dist*=(typ==="arm"||typ==="art"?0.45:0.58);
    else if(/forest|wood/.test(terr)) dist*=(typ==="arm"?0.62:0.8);
    else if(/desert/.test(terr)) dist*=0.88;
    else if(/swamp|marsh/.test(terr)) dist*=(typ==="arm"||typ==="art"?0.4:0.62);
    else if(/urban|city/.test(terr)) dist*=0.9;
    else if(/sea|ocean|water/.test(terr)) dist*=(loco==="sail"?1:0.35);
  }
  const spd=(state&&state.speed)||1;
  return (dist/Math.max(0.2,monthSec))*spd;
}
function borderMid(a,b){
  if(!a||!b)return null;
  let x=(a.cx+b.cx)/2, y=(a.cy+b.cy)/2;
  if(Math.abs(b.cx-a.cx)>3600){ // wrap
    const bw=b.cx>a.cx?b.cx-7200:b.cx+7200;
    x=(a.cx+bw)/2;
  }
  return {x,y};
}
function buildTravel(u, dest){
  if(!u||dest==null||dest<0)return false;
  if(dest===u.pid && (!u.route||u.route.length<=1)){
    u.dest=-1; u.route=null; u.wps=null; u.wpI=0;
    if(u.ax!=null){ u.tx=u.ax; u.ty=u.ay; }
    return true;
  }
  const path=typeof fullUnitPath==="function"?fullUnitPath(u,dest):null;
  if(!path||path.length<1){
    if(dest===u.pid){ u.dest=-1; return true; }
    return false;
  }
  u.dest=dest;
  u.route=path.slice();
  const wps=[];
  const sx=u.ax!=null?u.ax:(provinces[u.pid]?provinces[u.pid].cx:0);
  const sy=u.ay!=null?u.ay:(provinces[u.pid]?provinces[u.pid].cy:0);
  wps.push({x:sx,y:sy,pid:u.pid});
  for(let i=1;i<path.length;i++){
    const A=provinces[path[i-1]], B=provinces[path[i]]; if(!B)continue;
    const mid=borderMid(A,B)||{x:B.cx,y:B.cy};
    wps.push({x:mid.x,y:mid.y,pid:path[i],border:true});
    wps.push({x:B.cx,y:B.cy,pid:path[i]});
  }
  if(wps.length<2){ u.dest=-1; u.wps=null; return dest===u.pid; }
  u.wps=wps; u.wpI=1;
  u.tx=wps[1].x; u.ty=wps[1].y;
  u._hold=false;
  return true;
}
function stopTravel(u, snap){
  if(!u)return;
  u.dest=-1; u.route=null; u.wps=null; u.wpI=0; u._hold=false;
  if(u.ax==null||u.ay==null){
    const p=provinces[u.pid];
    if(p){ u.ax=p.cx; u.ay=p.cy; }
  }
  u.tx=u.ax; u.ty=u.ay;

}
function enemiesAt(pid, nid, skipId){
  const out=[];
  for(const o of (state.units||[])){
    if(!o||o.str<=0||o.id===skipId||o.pid!==pid)continue;
    if(typeof atWar==="function" ? atWar(nid,o.owner) : false) out.push(o);
  }
  return out;
}
function tryEnterProvince(u, pid){
  if(!u||pid==null||pid<0)return false;
  if(u.pid===pid)return true;
  if(typeof canEnterProv==="function" && !canEnterProv(u.owner,pid) && pid!==u.dest){
    if(u.owner===state.player && typeof feedback==="function") feedback("The way is blocked.","war",true);
    stopTravel(u,false);
    return false;
  }
  u.pid=pid;
  const p=provinces[pid];
  if(p && p.owner!==u.owner && typeof atWar==="function" && atWar(u.owner,p.owner)) u.assault=pid;
  if(enemiesAt(pid,u.owner,u.id).length){
    u._hold=true; // intercepted — fight here
    if(u.owner===state.player && typeof feedback==="function") feedback("Your "+((typeof unitKind==="function"&&unitKind(u.type))?unitKind(u.type).name:"unit")+" was intercepted!","war",false);
  }
  return true;
}
function tickUnitTravel(dt){
  if(!state||!state.units)return;
  const paused=!!state.paused && !state._forceTravel;
  if(state.phase!=="play" && !state._forceTravel) return;
  if(paused) return;
  const sec=Math.max(0, Math.min(0.1, (dt||16)/1000));
  if(sec<=0)return;
  for(const u of state.units){
    if(!u||u.str<=0)continue;
    if(u.ax==null||u.ay==null){
      const p=provinces[u.pid]; if(p){u.ax=p.cx;u.ay=p.cy;u.tx=p.cx;u.ty=p.cy;}
    }
    if(u.dest==null||u.dest<0||u.dest===u.pid && (!u.wps||u.wpI>=(u.wps.length||0))){
      if(u.dest===u.pid) u.dest=-1;
      const p=provinces[u.pid];
      if(p && u.ax==null){ u.ax=p.cx; u.ay=p.cy; u.tx=p.cx; u.ty=p.cy; }
      continue;
    }
    if(typeof unitInShotRange==="function" && unitInShotRange(u)){
      u._firing=true;
      const tgt=unitInShotRange(u);
      if(tgt&&tgt.u){
        u.aimId=tgt.u.id; u.aimX=tgt.u.ax; u.aimY=tgt.u.ay;
        u.facing=Math.atan2(tgt.u.ay-u.ay, tgt.u.ax-u.ax);
      }
      continue; // stop moving to shoot when in range
    }
    if(u._hold){
      if(!enemiesAt(u.pid,u.owner,u.id).length) u._hold=false;
      else continue;
    }
    if(!u.wps||!u.wps.length||u.wpI==null){
      if(!buildTravel(u,u.dest)) { u.dest=-1; continue; }
    }
    const wp=u.wps[u.wpI];
    if(!wp){ stopTravel(u,true); continue; }
    const pNow=provinces[u.pid];
    const spd=unitSpeed(u, pNow&&pNow.terrain);
    let dx=wp.x-u.ax, dy=wp.y-u.ay;
    if(dx>3600)dx-=7200; if(dx<-3600)dx+=7200;
    const dist=Math.hypot(dx,dy);
    const step=spd*sec;
    if(dist>0.001){
      const ang=Math.atan2(dy,dx);
      u.facing=ang;
      u.loco=unitLocomotion(u.type);
    }
    if(dist<=step || dist<0.8){
      u.ax=wp.x; u.ay=wp.y;
      if(wp.pid!=null) tryEnterProvince(u, wp.pid);
      u.wpI++;
      if(!u.wps||u.wpI>=u.wps.length){
        if(u.pid===u.dest || u.dest<0) stopTravel(u,false);
        else if(!buildTravel(u,u.dest)) stopTravel(u,false);
      } else {
        const nwp=u.wps[u.wpI];
        u.tx=nwp.x; u.ty=nwp.y;
      }
    } else {
      u.ax+=dx/dist*step;
      u.ay+=dy/dist*step;
      u.tx=wp.x; u.ty=wp.y;
    }
  }
}

function installUnitMotion(){
  if(installUnitMotion._ok)return;
  installUnitMotion._ok=true;
  const _om=typeof orderMove==="function"?orderMove:null;
  if(_om){
    orderMove=function(ids,dest,manual){
      const ok=_om(ids,dest,manual);
      if(ok){
        for(const id of ids){
          const u=unitById(id);
          if(u&&u.dest>=0) buildTravel(u,u.dest);
        }
      }
      return ok;
    };
  }
  // Replace teleporting tick with path refresh only
  tickUnitMoves=function(){
    for(const u of (state.units||[])){
      if(!u||u.str<=0)continue;
      if(u.dest>=0 && u.dest!==u.pid){
        if(!u.wps||!u.wps.length) buildTravel(u,u.dest);
        if(u._hold && !enemiesAt(u.pid,u.owner,u.id).length) u._hold=false;
      }
    }
  };
  const _tc=typeof tickCam==="function"?tickCam:null;
  if(_tc){
    tickCam=function(dt){
      _tc(dt);
      tickUnitTravel(dt);
    };
  }
  // keep getUnits useful for tests
  if(window.CROWNFALL && window.CROWNFALL.getUnits){
    const prev=window.CROWNFALL.getUnits;
    window.CROWNFALL.getUnits=function(){
      return (state.units||[]).map(u=>({
        id:u.id,owner:u.owner,pid:u.pid,name:provinces[u.pid]&&provinces[u.pid].name,
        str:u.str,type:u.type,dest:u.dest,supplied:u.supplied!==false,
        ax:u.ax,ay:u.ay,tx:u.tx,ty:u.ty,facing:u.facing,loco:u.loco,hold:!!u._hold
      }));
    };
  }
}

installUnitMotion();

/* ===== Individual 3D firefights: aim, recoil, traveling shots, hits, falls ===== */
var WEAPON={
  rifle:{range:52, cd:420, acc:0.64, typ:"tracer", speed:380, dmg:7, vol:0.05, freq:380},
  inf:{range:52, cd:420, acc:0.64, typ:"tracer", speed:380, dmg:7, vol:0.05, freq:380},
  sniper:{range:160, cd:1500, acc:0.88, typ:"streak", speed:720, dmg:20, vol:0.06, freq:220},
  medic:{range:28, cd:900, acc:0.4, typ:"tracer", speed:360, dmg:3, vol:0.03, freq:420},
  eng:{range:44, cd:520, acc:0.58, typ:"tracer", speed:360, dmg:6, vol:0.05, freq:360},
  mg:{range:78, cd:90, acc:0.5, typ:"burst", speed:420, dmg:5, vol:0.045, freq:500},
  at:{range:100, cd:1100, acc:0.72, typ:"rocket", speed:240, dmg:22, vol:0.07, freq:140},
  aa:{range:180, cd:700, acc:0.55, typ:"flak", speed:320, dmg:14, vol:0.06, freq:260},
  sf:{range:58, cd:280, acc:0.7, typ:"tracer", speed:400, dmg:9, vol:0.05, freq:440},
  para:{range:48, cd:400, acc:0.62, typ:"tracer", speed:380, dmg:7, vol:0.05, freq:400},
  marine:{range:50, cd:380, acc:0.66, typ:"tracer", speed:400, dmg:8, vol:0.05, freq:390},
  arm:{range:120, cd:900, acc:0.74, typ:"shell", speed:260, dmg:28, vol:0.08, freq:80},
  art:{range:300, cd:1800, acc:0.6, typ:"arc", speed:160, dmg:32, vol:0.09, freq:70},
  air:{range:110, cd:220, acc:0.58, typ:"tracer", speed:500, dmg:8, vol:0.05, freq:600},
  bomb:{range:80, cd:1600, acc:0.55, typ:"bomb", speed:140, dmg:36, vol:0.09, freq:90},
  transport:{range:40, cd:800, acc:0.4, typ:"tracer", speed:360, dmg:4, vol:0.03, freq:400},
  dd:{range:160, cd:600, acc:0.65, typ:"shell", speed:250, dmg:18, vol:0.07, freq:100},
  cl:{range:200, cd:700, acc:0.66, typ:"shell", speed:240, dmg:22, vol:0.075, freq:90},
  bb:{range:280, cd:1100, acc:0.68, typ:"arc", speed:170, dmg:40, vol:0.1, freq:60},
  cv:{range:140, cd:500, acc:0.55, typ:"tracer", speed:420, dmg:10, vol:0.05, freq:500},
  ss:{range:150, cd:1200, acc:0.7, typ:"rocket", speed:220, dmg:24, vol:0.07, freq:110}
};
function weaponOf(u){
  const t=typeof normType==="function"?normType(u&&u.type):(u&&u.type)||"rifle";
  return WEAPON[t]||WEAPON.rifle;
}
function ensureFireFX(){
  const fx=typeof ensureCombatFX==="function"?ensureCombatFX():(state.combatFX||(state.combatFX={}));
  if(!fx.shots)fx.shots=[];
  if(!fx.muzzles)fx.muzzles=[];
  if(!fx.impacts)fx.impacts=[];
  if(!fx.bodies)fx.bodies=[];
  if(!fx.flashes)fx.flashes=[];
  if(!fx.smokes)fx.smokes=[];
  if(!fx.sparks)fx.sparks=[];
  if(!fx.booms)fx.booms=[];
  if(!fx.floats)fx.floats=[];
  if(!fx.tracers)fx.tracers=[];
  return fx;
}
function hostileUnits(u){
  const out=[];
  if(!u||u.str<=0)return out;
  for(const o of (state.units||[])){
    if(!o||o.str<=0||o.id===u.id||o.owner===u.owner)continue;
    if(typeof atWar==="function" ? atWar(u.owner,o.owner) : false) out.push(o);
  }
  return out;
}
function pickAimTarget(u){
  const w=weaponOf(u);
  const typ=typeof normType==="function"?normType(u.type):u.type;
  let best=null, bestD=1e12;
  for(const o of hostileUnits(u)){
    const dx=(o.ax||0)-(u.ax||0), dy=(o.ay||0)-(u.ay||0);
    const d=Math.hypot(dx,dy);
    const range=w.range * ((typ==="aa" && (o.type==="air"||o.type==="bomb"))?1.4:1);
    // allow a little slack so nearby battles still engage
    if(d>range*1.35) continue;
    if(d<bestD){ bestD=d; best=o; }
  }
  return best?{u:best, d:bestD}:null;
}
function unitInShotRange(u){
  const t=pickAimTarget(u);
  if(!t)return null;
  const w=weaponOf(u);
  if(t.d<=w.range) return t;
  return null;
}

function fireSfx(typ, dist){
  if(typeof muted!=="undefined"&&muted)return;
  if(typeof actx==="undefined"||!actx)return;
  const w=WEAPON[typ]||WEAPON.rifle;
  const now=performance.now();
  if(!state._sfxAt)state._sfxAt=0;
  // allow slightly overlapping shots, cap rate
  if(now-state._sfxAt<40)return;
  state._sfxAt=now;
  const fall=clamp(1-Math.max(0,(dist||0)-40)/260, 0.12, 1);
  const jitter=0.85+Math.random()*0.3;
  const vol=(w.vol||0.05)*fall*jitter;
  const f=(w.freq||400)*(0.92+Math.random()*0.16);
  if(typ==="sniper"){
    if(typeof tone==="function"){ tone(f,.09,"sawtooth",vol,f*0.55); tone(f*3.2,.04,"triangle",vol*0.5); }
    if(typeof noise==="function") noise(.05,vol*0.6,2200);
  } else if(typ==="mg"){
    if(typeof tone==="function") tone(f+Math.random()*40,.03,"square",vol*0.9);
    if(typeof noise==="function") noise(.025,vol*0.5,1800);
  } else if(typ==="arm"||typ==="art"||typ==="bb"||typ==="cl"||typ==="dd"){
    if(typeof tone==="function"){ tone(f,.16,"sawtooth",vol*1.1,f*0.45); tone(f*0.5,.12,"square",vol*0.6); }
    if(typeof noise==="function") noise(.14,vol*0.8,400);
  } else if(typ==="at"||typ==="ss"){
    if(typeof tone==="function") tone(f,.12,"sawtooth",vol,f*0.4);
    if(typeof noise==="function") noise(.1,vol*0.7,600);
  } else if(typ==="aa"){
    if(typeof tone==="function") tone(f,.07,"square",vol,f*1.4);
    if(typeof noise==="function") noise(.06,vol*0.6,1200);
  } else if(typ==="bomb"){
    if(typeof tone==="function") tone(90,.2,"sine",vol*0.7,50);
    if(typeof noise==="function") noise(.18,vol*0.9,300);
  } else {
    if(typeof tone==="function") tone(f+Math.random()*80,.045,"square",vol);
    if(typeof noise==="function") noise(.035,vol*0.45,2000);
  }
}

function spawnProjectile(from, to, kind, opts){
  const fx=ensureFireFX();
  const w=weaponOf(from);
  const typ=kind||w.typ;
  const ax=from.ax, ay=from.ay, bx=to.ax, by=to.ay;
  const dx=bx-ax, dy=by-ay, dist=Math.hypot(dx,dy)||1;
  const miss=opts&&opts.miss;
  const j=(miss?18:4)+Math.random()*6;
  const ang=Math.atan2(dy,dx)+(miss?(Math.random()-.5)*0.25: (Math.random()-.5)*0.03);
  const len=dist+(miss?20+Math.random()*24:0);
  const tx=ax+Math.cos(ang)*len, ty=ay+Math.sin(ang)*len;
  const speed=w.speed*(0.9+Math.random()*0.2);
  const shot={
    typ, fromId:from.id, toId:to.id,
    x:ax, y:ay, x0:ax, y0:ay, x1:tx, y1:ty,
    vx:Math.cos(ang)*speed, vy:Math.sin(ang)*speed,
    life:1, t:0, dur:Math.max(0.05, len/speed),
    miss:!!miss, hit:false, col: shotColor(typ, from),
    scale: typ==="arc"||typ==="shell"||typ==="bomb"?1.6: typ==="rocket"?1.3: typ==="streak"?1.4:1,
    trail: typ==="rocket"||typ==="arc"||typ==="bomb"
  };
  const cap=combatZoomedIn()|| (view&&view.scale>=0.5)? 90: 28;
  fxPush(fx.shots, shot, cap);
  fxPush(fx.muzzles, {x:ax, y:ay, ang, life:1, typ, col:shot.col}, 40);
  from.recoil=1;
  from.facing=ang;
  from.aimId=to.id;
  from.aimX=bx; from.aimY=by;
  from._lastShot=performance.now();
  return shot;
}
function shotColor(typ, from){
  if(typ==="streak") return "#f6f0c4";
  if(typ==="burst") return "#ffe08a";
  if(typ==="shell"||typ==="arc") return "#ffbf6a";
  if(typ==="rocket") return "#ff8a4a";
  if(typ==="flak") return "#e8e0a8";
  if(typ==="bomb") return "#ff7a3a";
  const nat=from&&nations[from.owner];
  return "#ffe9a8";
}

function tryShoot(u, now, zoomed, budget){
  if(budget.left<=0)return;
  if(u.str<=0||(u._down>0.8))return;
  const typ=typeof normType==="function"?normType(u.type):u.type;
  if(typ==="medic") return; // medics don't fire
  const w=weaponOf(u);
  const tgt=unitInShotRange(u);
  if(!tgt){
    const far=pickAimTarget(u);
    if(far){ u.aimId=far.u.id; u.aimX=far.u.ax; u.aimY=far.u.ay; u.facing=Math.atan2(far.u.ay-u.ay, far.u.ax-u.ax); }
    return;
  }
  const o=tgt.u;
  u.aimId=o.id; u.aimX=o.ax; u.aimY=o.ay;
  u.facing=Math.atan2(o.ay-u.ay, o.ax-u.ax);
  u._firing=true;
  if(now-(u._lastShot||0)<w.cd*(zoomed?1:1.6)) return;
  const acc=clamp(w.acc - Math.max(0, tgt.d/w.range-0.4)*0.35, 0.18, 0.95);
  const miss=Math.random()>acc;
  const n = w.typ==="burst" ? (zoomed?3:2) : 1;
  for(let i=0;i<n && budget.left>0;i++){
    setTimeout(()=>{},0); // keep sync for headless determinism
    spawnProjectile(u, {ax:o.ax+(Math.random()-0.5)*6, ay:o.ay+(Math.random()-0.5)*6, id:o.id}, w.typ, {miss});
    budget.left--;
  }
  const dist=camDist(u.ax,u.ay);
  fireSfx(typ, dist);
}

function camDist(x,y){
  if(typeof scrOf!=="function"||!view) return 80;
  const p=scrOf(x,y);
  if(!p||!p.vis) return 240;
  const cx=(view.cssW||800)/2, cy=(view.cssH||500)/2;
  return Math.hypot(p.x-cx,p.y-cy);
}

function applyShotHit(shot){
  const fx=ensureFireFX();
  const typ=shot.typ||"tracer";
  const x=shot.x, y=shot.y;
  if(shot.miss){
    fxPush(fx.impacts,{x,y,life:1,kind:"dust",r:3+Math.random()*3}, 50);
    fxPush(fx.smokes,{x,y,r:3+Math.random()*3,life:0.8,vx:(Math.random()-0.5)*0.2,vy:-0.15,g:0.3}, 40);
    return;
  }
  const tgt=shot.toId!=null?unitById(shot.toId):null;
  if(tgt&&tgt.str>0){
    tgt.flinch=1;
    tgt.facing=(tgt.facing||0)+(Math.random()-0.5)*0.4;
    const w=WEAPON[typ==="streak"?"sniper":typ==="shell"||typ==="arc"?"arm":typ==="rocket"?"at":"rifle"]||WEAPON.rifle;
    // visual wound only — sim casualties still come from tickFieldBattles; drop visStr for falling figures
    if(tgt.visStr==null) tgt.visStr=tgt.str;
    tgt.visStr=Math.max(0, tgt.visStr - (w.dmg||6)* (0.6+Math.random()*0.8) * 8);
    maybeFall(tgt, x, y);
  }
  if(typ==="shell"||typ==="arc"||typ==="bomb"||typ==="rocket"){
    fxPush(fx.booms,{x,y,life:1,r: typ==="bomb"||typ==="arc"?16:10}, 24);
    fxPush(fx.impacts,{x,y,life:1,kind:"boom",r: typ==="arc"?14:9}, 40);
    fxPush(fx.smokes,{x,y,r:8,life:1,vx:0.1,vy:-0.2,g:0.45}, 36);
    for(let i=0;i<5;i++) fxPush(fx.sparks,{x:x+(Math.random()-0.5)*8,y:y+(Math.random()-0.5)*8,life:1,vx:(Math.random()-0.5)*40,vy:(Math.random()-0.5)*40}, 40);
  } else if(typ==="flak"){
    fxPush(fx.impacts,{x,y,life:1,kind:"flak",r:12}, 30);
    fxPush(fx.smokes,{x,y,r:6,life:0.9,vx:0,vy:-0.1,g:0.4}, 30);
  } else {
    fxPush(fx.impacts,{x,y,life:1,kind:"spark",r:3}, 50);
    fxPush(fx.sparks,{x,y,life:1,n:4}, 40);
    fxPush(fx.impacts,{x,y,life:0.7,kind:"dust",r:2.5}, 50);
  }
}

function maybeFall(u, x, y){
  const fx=ensureFireFX();
  const figs=figsForStr(u.visStr!=null?u.visStr:u.str);
  const alive=figsForStr(u.str);
  const prev=u._figCount!=null?u._figCount:alive;
  const now=Math.max(figs, 0);
  if(now<prev){
    const n=Math.min(3, prev-now);
    const nat=nations[u.owner];
    const col=nat&&typeof displayColor==="function"?displayColor(nat):(nat&&nat.color)||"#888";
    for(let i=0;i<n;i++){
      fxPush(fx.bodies,{
        x:(x!=null?x:u.ax)+(Math.random()-0.5)*8,
        y:(y!=null?y:u.ay)+(Math.random()-0.5)*6,
        ang:u.facing||0, typ:normType(u.type), col,
        life:1, pose:0
      }, 40);
    }
  }
  u._figCount=now;
  if((u.visStr!=null && u.visStr<=40) || u.str<=0){
    u._down=1;
  }
}
function figsForStr(str){
  return Math.max(0, Math.min(5, Math.round(Math.sqrt(Math.max(0,str||0)/900))));
}

function tickFirefight(dt){
  if(!state||state.phase!=="play") return;
  const fx=ensureFireFX();
  const sec=Math.max(0.008, Math.min(0.08,(dt||16)/1000));
  const now=performance.now();
  const zoomed=typeof combatZoomedIn==="function"?combatZoomedIn():(view&&view.scale>=0.45);
  const agg=!zoomed && !(view&&view.scale>=0.32);
  // decay pose
  for(const u of (state.units||[])){
    if(!u)continue;
    if(u.recoil) u.recoil=Math.max(0, u.recoil-sec*6);
    if(u.flinch) u.flinch=Math.max(0, u.flinch-sec*5);
    if(u._down) u._down=Math.max(0, u._down-sec*0.25);
    if(u.visStr!=null && u.str>u.visStr) u.visStr=Math.min(u.str, u.visStr+sec*40);
    if(u.visStr!=null && u.str<u.visStr-80) maybeFall(u, u.ax, u.ay);
    u._firing=false;
  }
  // shooting
  const budget={left: agg?6: (zoomed?18:10)};
  const shooters=(state.units||[]).filter(u=>u&&u.str>0);
  // prioritize on-screen / player
  shooters.sort((a,b)=>{
    const pa=a.owner===state.player?-1:0, pb=b.owner===state.player?-1:0;
    return pa-pb;
  });
  for(const u of shooters){
    if(budget.left<=0)break;
    tryShoot(u, now, zoomed, budget);
  }
  // fly shots
  const keep=[];
  for(const s of fx.shots){
    s.t += sec/s.dur;
    if(s.typ==="arc"||s.typ==="bomb"){
      const t=clamp(s.t,0,1);
      s.x=s.x0+(s.x1-s.x0)*t;
      s.y=s.y0+(s.y1-s.y0)*t;
    } else {
      s.x+=s.vx*sec; s.y+=s.vy*sec;
      s.t = Math.hypot(s.x-s.x0,s.y-s.y0)/Math.max(1,Math.hypot(s.x1-s.x0,s.y1-s.y0));
    }
    if(s.trail && Math.random()<0.6){
      fxPush(fx.smokes,{x:s.x,y:s.y,r:2+Math.random()*2,life:0.6,vx:0,vy:-0.12,g:0.3}, 50);
    }
    if(s.t>=1){
      s.x=s.x1; s.y=s.y1;
      applyShotHit(s);
    } else keep.push(s);
  }
  fx.shots=keep;
  const decay=(arr,k)=>{
    if(!arr)return;
    for(const it of arr){ it.life-=sec*k; if(it.pose!=null) it.pose=Math.min(1, (it.pose||0)+sec*3); }
    for(let i=arr.length-1;i>=0;i--) if(arr[i].life<=0) arr.splice(i,1);
  };
  decay(fx.muzzles, 8);
  decay(fx.impacts, 3.2);
  decay(fx.bodies, 0.35);
  decay(fx.flashes, 5);
  decay(fx.sparks, 4);
  decay(fx.booms, 2.4);
}

function drawFirefight(ctx, now){
  const fx=state.combatFX; if(!fx||!ctx)return;
  const zoomed=typeof combatZoomedIn==="function"?combatZoomedIn():true;
  ctx.save();
  // falling / dead figures
  if(fx.bodies){
    for(const b of fx.bodies){
      const p=scrOf(b.x,b.y); if(!p||!p.vis)continue;
      const fall=clamp(b.pose||0,0,1);
      ctx.save();
      ctx.translate(p.x,p.y);
      ctx.rotate((b.ang||0)+fall*1.35);
      ctx.globalAlpha=Math.max(0,b.life)*0.9;
      const scl=(typeof figureScale==="function"?figureScale():1)*8;
      if(typeof Unit3D!=="undefined" && Unit3D.drawMesh){
        Unit3D.drawShadow(ctx,0,0,scl/9);
        Unit3D.drawMesh(ctx, b.typ||"rifle", 0, fall*6, scl*(1-fall*0.15), fall*1.2, 0, b.col, Math.max(0,b.life));
      } else {
        ctx.fillStyle=b.col||"#888";
        ctx.fillRect(-4, -2-fall*2, 8, 4);
      }
      ctx.restore();
    }
  }
  // in-flight projectiles (world → screen)
  if(fx.shots){
    for(const s of fx.shots){
      const a=scrOf(s.x0,s.y0), b=scrOf(s.x,s.y), c=scrOf(s.x1,s.y1);
      if((!a||!a.vis)&&(!b||!b.vis))continue;
      const px=b?b.x:(a&&a.x), py=b?b.y:(a&&a.y);
      ctx.globalAlpha=0.95;
      ctx.strokeStyle=s.col||"#ffe9a8";
      ctx.lineCap="round";
      if(s.typ==="arc"||s.typ==="bomb"){
        const t=clamp(s.t,0,1);
        const midX=((a&&a.x)||px)+(((c&&c.x)||px)-((a&&a.x)||px))*0.5;
        const midY=Math.min((a&&a.y)||py,(c&&c.y)||py)-Math.hypot(((c&&c.x)||px)-((a&&a.x)||px),((c&&c.y)||py)-((a&&a.y)||py))*0.28;
        ctx.lineWidth=1.6;
        ctx.beginPath();
        if(a&&c){ ctx.moveTo(a.x,a.y); ctx.quadraticCurveTo(midX,midY,px,py); ctx.stroke(); }
        ctx.fillStyle="#2a241c"; ctx.beginPath(); ctx.arc(px,py,2.4,0,Math.PI*2); ctx.fill();
      } else if(s.typ==="streak"){
        ctx.lineWidth=2.2;
        ctx.shadowColor="#fff6c8"; ctx.shadowBlur=6;
        const tail=scrOf(s.x-s.vx*0.05, s.y-s.vy*0.05);
        ctx.beginPath();
        if(tail&&tail.vis) ctx.moveTo(tail.x,tail.y); else if(a) ctx.moveTo(a.x,a.y);
        ctx.lineTo(px,py); ctx.stroke();
        ctx.shadowBlur=0;
      } else if(s.typ==="shell"||s.typ==="rocket"){
        ctx.lineWidth=2;
        const tail=scrOf(s.x-s.vx*0.06, s.y-s.vy*0.06);
        ctx.beginPath(); if(tail) ctx.moveTo(tail.x,tail.y); ctx.lineTo(px,py); ctx.stroke();
        ctx.fillStyle=s.col; ctx.beginPath(); ctx.arc(px,py,2.2,0,Math.PI*2); ctx.fill();
      } else {
        ctx.lineWidth=s.typ==="burst"?1.5:1.35;
        const tail=scrOf(s.x-s.vx*0.04, s.y-s.vy*0.04);
        ctx.beginPath(); if(tail) ctx.moveTo(tail.x,tail.y); ctx.lineTo(px,py); ctx.stroke();
      }
    }
  }
  // muzzles
  if(fx.muzzles){
    for(const m of fx.muzzles){
      const p=scrOf(m.x,m.y); if(!p||!p.vis)continue;
      ctx.globalAlpha=Math.max(0,m.life);
      const L=8+m.life*6;
      ctx.strokeStyle="#fff4c0"; ctx.lineWidth=2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x+Math.cos(m.ang||0)*L, p.y+Math.sin(m.ang||0)*L*0.7);
      ctx.stroke();
      ctx.fillStyle="#ffe9a0";
      ctx.beginPath(); ctx.arc(p.x,p.y,2.2+m.life*2,0,Math.PI*2); ctx.fill();
    }
  }
  // impacts
  if(fx.impacts){
    for(const im of fx.impacts){
      const p=scrOf(im.x,im.y); if(!p||!p.vis)continue;
      ctx.globalAlpha=Math.max(0,im.life);
      if(im.kind==="boom"||im.kind==="flak"){
        ctx.strokeStyle=im.kind==="flak"?"#e8e0a8":"#ffb45a";
        ctx.lineWidth=2;
        const r=(im.r||8)*(1.2-im.life*0.4);
        ctx.beginPath(); ctx.arc(p.x,p.y,r,0,Math.PI*2); ctx.stroke();
        if(im.kind==="boom"){
          ctx.fillStyle="rgba(255,180,60,0.35)";
          ctx.beginPath(); ctx.arc(p.x,p.y,r*0.55,0,Math.PI*2); ctx.fill();
        }
      } else if(im.kind==="spark"){
        ctx.strokeStyle="#ffe9a0"; ctx.lineWidth=1.2;
        for(let i=0;i<4;i++){
          const a=i*1.6; ctx.beginPath(); ctx.moveTo(p.x,p.y); ctx.lineTo(p.x+Math.cos(a)*6*im.life,p.y+Math.sin(a)*4*im.life); ctx.stroke();
        }
      } else {
        ctx.fillStyle="rgba(160,140,100,0.45)";
        ctx.beginPath(); ctx.ellipse(p.x,p.y,(im.r||3)*1.4,(im.r||3)*0.6,0,0,Math.PI*2); ctx.fill();
      }
    }
  }
  ctx.globalAlpha=1;
  ctx.restore();
}

function installFirefight(){
  if(installFirefight._ok)return;
  installFirefight._ok=true;
  const _tc=typeof tickCam==="function"?tickCam:null;
  if(_tc){
    tickCam=function(dt){
      if(state._camLock){
        const L=state._camLock;
        view.scale=view.ts=L.s;
        view.ox=view.tox=L.ox;
        view.oy=view.toy=L.oy;
        if(typeof applyTx==="function") applyTx();
      }
      _tc(dt);
      if(state._camLock){
        const L=state._camLock;
        view.scale=view.ts=L.s;
        view.ox=view.tox=L.ox;
        view.oy=view.toy=L.oy;
        if(typeof applyTx==="function") applyTx();
      }
      tickFirefight(dt);
    };
  }
  const _dcl=typeof drawCombatLayer==="function"?drawCombatLayer:null;
  if(_dcl){
    drawCombatLayer=function(now){
      _dcl(now);
      drawFirefight(ctx, now||performance.now());
    };
  }
  // when zoomed in, skip the old random province-center tracers — individual shots carry the scene
  const _tbf=typeof tickBattleFX==="function"?tickBattleFX:null;
  if(_tbf){
    tickBattleFX=function(dt){
      const close=typeof combatZoomedIn==="function"?combatZoomedIn():false;
      if(close && (state.units||[]).some(u=>u&&u._firing)){
        // still tick existing fx lifetimes via a light pass: call original only if no live firefight
        const fx=ensureCombatFX();
        const k=Math.min(3,(dt||16)/16);
        for(const arr of [fx.flashes,fx.tracers,fx.shells,fx.smokes,fx.craters,fx.floats,fx.sparks,fx.booms]){
          if(!arr)continue;
          for(const it of arr){
            if(it.life!=null) it.life-=0.045*k;
            if(it.t!=null){ it.t+=0.05*k; if(it.t>=1) it.hit=true; }
            if(it.x!=null&&it.vx) it.x+=it.vx; if(it.y!=null&&it.vy) it.y+=it.vy;
          }
        }
        return;
      }
      _tbf(dt);
    };
  }
  const _draw=typeof draw==="function"?draw:null;
  if(_draw && !draw._ffLock){
    draw=function(){
      if(state._camLock){
        const L=state._camLock;
        view.scale=view.ts=L.s; view.ox=view.tox=L.ox; view.oy=view.toy=L.oy;
        if(typeof applyTx==="function") applyTx();
      }
      _draw();
    };
    draw._ffLock=true;
  }
  if(window.CROWNFALL){

    const C=window.CROWNFALL;
    C.tickFirefight=tickFirefight;
    C.weaponOf=weaponOf;
    C.drawFirefight=drawFirefight;
    C.pickAimTarget=pickAimTarget;
    if(typeof spawnUnit==="function") C.spawnUnit=spawnUnit;
    if(typeof declareWar==="function") C.declareWar=declareWar;
    C.getFireFX=()=>{const fx=state.combatFX||{}; return {shots:(fx.shots||[]).length,muzzles:(fx.muzzles||[]).length,impacts:(fx.impacts||[]).length,bodies:(fx.bodies||[]).length};};
    if(typeof draw==="function") C.draw=draw;
    C.lockCam=(s,x,y)=>{
      const wrap=$("mapwrap"); const r=wrap.getBoundingClientRect();
      view.cssW=r.width; view.cssH=r.height;
      const ox=r.width/2-x*s, oy=r.height/2-y*s;
      state._camLock={s,ox,oy};
      view.scale=view.ts=s; view.ox=view.tox=ox; view.oy=view.toy=oy;
      if(typeof applyTx==="function") applyTx();
      if(typeof _landCache!=="undefined") _landCache.ok=false;
    };
    C.forceVolley=()=>{
      const list=(state.units||[]).filter(u=>u&&u.str>0);
      let n=0;
      for(const u of list){
        const t=pickAimTarget(u);
        if(!t) continue;
        spawnProjectile(u,t.u,weaponOf(u).typ,{miss:false});
        n++;
      }
      return {n, shots:(state.combatFX&&state.combatFX.shots||[]).length, aims:list.map(u=>({id:u.id,aim:pickAimTarget(u)&&pickAimTarget(u).d, owner:u.owner, typ:u.type}))};
    };

  }
}
installFirefight();

/* ===== Multiplayer: simple host/join UX, reliable brokers, no duplicate players ===== */
var MP={
  mode:null, peer:null, conns:[], room:null, chat:[], players:{},
  name:"Player", myNid:-1, ready:false, hostNid:-1,
  pc:null, channel:null, lastSnapAt:0, seenTick:-1,
  hotseat:[], hotI:0, status:"",
  broker:"0.peerjs.com", connState:"idle", retries:0
};
var MP_ICE={iceServers:[
  {urls:"stun:stun.l.google.com:19302"},
  {urls:"stun:stun1.l.google.com:19302"},
  {urls:"stun:stun2.l.google.com:19302"},
  {urls:"stun:stun.cloudflare.com:3478"},
  {urls:["turn:openrelay.metered.ca:80","turn:openrelay.metered.ca:443","turn:openrelay.metered.ca:443?transport=tcp","turns:openrelay.metered.ca:443"],
    username:"openrelayproject", credential:"openrelayproject"}
]};
var MP_BROKERS=[
  {host:"0.peerjs.com", port:443, path:"/", secure:true, key:"peerjs"},
  {host:"peerjs.com", port:443, path:"/peerjs", secure:true, key:"peerjs"}
];
function mpIsClient(){ return MP.mode==="client"; }
function mpIsHost(){ return MP.mode==="host"; }
function mpActive(){ return !!MP.mode; }
function mpIsHuman(nid){
  if(!MP.mode) return nid===state.player;
  if(MP.mode==="hotseat") return (MP.hotseat||[]).includes(nid);
  return Object.values(MP.players).some(p=>p.nid===nid && p.live!==false);
}
function mpIsMyTurn(){ return true; }
function roomCode(){
  const a="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s=""; for(let i=0;i<5;i++) s+=a[Math.floor(Math.random()*a.length)];
  return s;
}
function mpPeerId(code){ return "cf"+String(code||"").toLowerCase().replace(/[^a-z0-9]/g,""); }
function mpSendCmd(cmd){
  if(!cmd)return;
  if(MP.mode==="client"){ mpSend({t:"cmd", cmd, nid:state.player}); }
}
function mpSend(msg, conn){
  const raw=JSON.stringify(msg);
  const list=conn?[conn]:MP.conns;
  for(const c of list){
    try{
      const ch=c.channel||c;
      if(ch&&ch.readyState==="open") ch.send(raw);
      else if(c.open) c.send(raw);
    }catch(e){}
  }
}
function mpChat(text, from){
  const line={from:from||MP.name, text:String(text||"").slice(0,240), at:Date.now()};
  MP.chat.push(line); if(MP.chat.length>80) MP.chat.shift();
  renderMpChat();
}
function mpFriendlyError(err){
  const t=String((err&&err.type)||err||"");
  if(/peer-unavailable|peerunavailable/i.test(t)) return "Couldn't find that room. Check the code and try again.";
  if(/unavailable-id/i.test(t)) return "That code is busy. Trying a new one…";
  if(/network|socket|server-error|disconnected|ssl/i.test(t)) return "Couldn't reach the game service. Trying again…";
  if(/webrtc|browser/i.test(t)) return "This browser couldn't start a live game. Try Chrome or Edge, or play on the same computer.";
  return "Something went wrong. Trying again…";
}
function mpStatus(s, kind){
  MP.status=s;
  if(kind) MP.connState=kind;
  const el=$("mpStatus"); if(el) el.textContent=s;
  const pill=$("mpConnPill");
  if(pill){
    const st=MP.connState||"idle";
    pill.className="mppill "+st;
    pill.textContent=st==="connected"?"Connected":st==="connecting"||st==="retrying"?"Connecting…":st==="error"?"Having trouble":"Ready";
  }
  renderMpRoster();
}
function escMp(s){ return String(s||"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;"}[c])); }

function ensureMpUi(){
  if($("mpModal")) return;
  const d=document.createElement("div");
  d.id="mpModal";
  d.className="menu";
  d.innerHTML=`<div class="mpcard">
    <button class="mpx" id="mpClose" aria-label="Close">×</button>
    <div class="mphead">
      <h2 id="mpTitle">Multiplayer</h2>
      <div id="mpConnPill" class="mppill idle">Ready</div>
    </div>
    <div class="mpstatus" id="mpStatus"></div>
    <div id="mpBody"></div>
    <div id="mpChatWrap" style="display:none">
      <div id="mpChatLog"></div>
      <form id="mpChatForm"><input id="mpChatIn" maxlength="240" placeholder="Type a message…"><button class="btn" type="submit">Send</button></form>
    </div>
  </div>`;
  document.body.appendChild(d);
  $("mpClose").onclick=()=>{
    if(state.phase==="play"){ closeMpModal(); return; }
    if(MP.mode&&(MP.mode==="host"||MP.mode==="client")&&state.phase==="pick"){
      // keep the lobby docked; just don't leave
      return;
    }
    mpLeaveMenu();
  };
  $("mpChatForm").onsubmit=(e)=>{ e.preventDefault(); const v=$("mpChatIn").value.trim(); if(!v)return; $("mpChatIn").value=""; mpBroadcastChat(v); };
}
function mpLeaveMenu(){
  if(state.phase!=="play"){
    if(MP.peer){ try{MP.peer.destroy();}catch(e){} }
    MP.mode=null; MP.conns=[]; MP.players={}; MP.peer=null; MP.room=null;
  }
  closeMpModal();
  if(state.phase==="pick"&&!MP.mode){ /* stay on map */ }
  renderPickHint();
}
function openMpModal(mode){
  ensureMpUi();
  const m=$("mpModal");
  m.style.display="flex";
  m.className=mode==="docked"?"docked":"menu";
}
function closeMpModal(){ const m=$("mpModal"); if(m)m.style.display="none"; }
function renderMpChat(){
  const log=$("mpChatLog"); if(!log)return;
  const wrap=$("mpChatWrap");
  if(wrap) wrap.style.display=(MP.mode&&MP.mode!=="hotseat"&&($("mpModal")&&$("mpModal").style.display!=="none"))?"block":"none";
  log.innerHTML=MP.chat.slice(-40).map(l=>`<div><b>${escMp(l.from)}:</b> ${escMp(l.text)}</div>`).join("");
  log.scrollTop=log.scrollHeight;
}
function mpBroadcastChat(text){
  mpChat(text, MP.name);
  mpSend({t:"chat", from:MP.name, text});
}

function titleMpButtons(){
  if($("tMulti"))return;
  const row=$("tNew") && $("tNew").parentElement;
  if(!row)return;
  const wrap=document.createElement("div");
  wrap.className="row mprow";
  wrap.innerHTML=`<button class="btn gold" id="tMulti">Multiplayer</button>
    <button class="btn" id="tHost" hidden></button>
    <button class="btn" id="tJoin" hidden></button>
    <button class="btn" id="tHot" hidden></button>`;
  row.parentElement.insertBefore(wrap, row.nextSibling);
  $("tMulti").onclick=()=>{ ensureAudio(); if(typeof SFX!=="undefined")SFX.click(); mpShowMenu(); };
  $("tHost").onclick=()=>{ ensureAudio(); mpShowMenu(); mpDoHost(); };
  $("tJoin").onclick=()=>{ ensureAudio(); mpShowJoin(); };
  $("tHot").onclick=()=>{ ensureAudio(); mpShowHotseat(); };
}

function mpShowMenu(){
  openMpModal("menu");
  $("mpTitle").textContent="Play with friends";
  $("mpChatWrap").style.display="none";
  $("mpStatus").textContent="";
  MP.connState="idle"; mpStatus("", "idle");
  $("mpBody").innerHTML=`
    <div class="small" style="margin-bottom:10px">One of you hosts. The other joins with a short code.</div>
    <label class="small">Your name</label>
    <input id="mpName" maxlength="20" value="${escMp(MP.name||"Player")}">
    <button class="btn gold mphuge" id="mpDoHost">Host Game</button>
    <button class="btn mphuge" id="mpDoJoin">Join Game</button>
    <button class="mplink" id="mpDoHot">Same computer (hot-seat)</button>
    <button class="mplink" id="mpHow">How to play with friends</button>`;
  $("mpDoHost").onclick=()=>{ MP.name=($("mpName").value||"Player").slice(0,20); mpDoHost(); };
  $("mpDoJoin").onclick=()=>{ MP.name=($("mpName").value||"Player").slice(0,20); mpShowJoin(); };
  $("mpDoHot").onclick=()=>mpShowHotseat();
  $("mpHow").onclick=()=>mpShowHow();
}
function mpShowHow(){
  openMpModal("menu");
  $("mpTitle").textContent="How to play with friends";
  $("mpBody").innerHTML=`
    <ol class="mphow">
      <li>One of you taps <b>Host Game</b>. A short code appears. Copy it and send it to your friend.</li>
      <li>Your friend taps <b>Join Game</b>, types that code, and taps <b>Join</b>.</li>
      <li>You both click your country on the map. Your name shows up next to it.</li>
      <li>The host taps the big <b>Start Game</b> button. Countries nobody picked are run by the computer.</li>
    </ol>
    <div class="small">If Join says it can't find the room, check the code and try again. If it still fails, open <b>Advanced / having trouble?</b> in the lobby.</div>
    <div class="small">Want to pass one computer back and forth? Use <b>Same computer (hot-seat)</b>.</div>
    <button class="btn gold" id="mpHowBack">Back</button>`;
  $("mpHowBack").onclick=()=>mpShowMenu();
}
function mpShowJoin(){
  openMpModal("menu");
  $("mpTitle").textContent="Join Game";
  $("mpChatWrap").style.display="none";
  $("mpBody").innerHTML=`
    <label class="small">Your name</label>
    <input id="mpName" maxlength="20" value="${escMp(MP.name||"Player")}">
    <label class="small">Room code</label>
    <input id="mpCode" maxlength="8" placeholder="Example: 7K3PQ" style="text-transform:uppercase;font-size:22px;letter-spacing:.16em;text-align:center">
    <button class="btn gold mphuge" id="mpDoJoinGo">Join</button>
    <button class="mplink" id="mpJoinBack">Back</button>`;
  $("mpDoJoinGo").onclick=()=>{
    MP.name=($("mpName").value||"Player").slice(0,20);
    const code=($("mpCode").value||"").trim().toUpperCase();
    if(!code||code.length<4){ mpStatus("Type the room code your friend sent you.", "error"); return; }
    mpJoin(code);
  };
  $("mpJoinBack").onclick=()=>mpShowMenu();
  setTimeout(()=>{ const el=$("mpCode"); if(el)el.focus(); }, 50);
}
function mpDoHost(){
  mpHost();
}
function mpShowHotseat(){
  openMpModal("menu");
  $("mpTitle").textContent="Same computer";
  $("mpBody").innerHTML=`
    <div class="small">You'll take turns on this computer. Each person picks a country, then you pass the keyboard when it's their turn.</div>
    <label class="small">How many people? (2–8)</label>
    <input id="mpHotN" type="number" min="2" max="8" value="2">
    <button class="btn gold mphuge" id="mpDoHot">Let's go</button>
    <button class="mplink" id="mpHotBack">Back</button>`;
  $("mpDoHot").onclick=()=>{
    const n=clamp(parseInt($("mpHotN").value,10)||2,2,8);
    MP.mode="hotseat"; MP.hotseat=[]; MP.hotN=n; MP.hotI=0;
    newCampaign();
    state.phase="pick"; state.paused=true;
    state._hotNeed=n;
    renderHotLobby();
    renderPickHint();
  };
  $("mpHotBack").onclick=()=>mpShowMenu();
}
function renderHotLobby(){
  if(!$("mpTitle")||!$("mpBody"))return;
  openMpModal("docked");
  $("mpTitle").textContent="Hot-seat";
  $("mpChatWrap").style.display="none";
  const claimed=MP.hotseat.map((id,i)=>{
    const n=nations[id];
    const col=n&&typeof displayColor==="function"?displayColor(n):"#888";
    return `<div class="mpline"><span class="mpdot" style="background:${col}"></span><b>Player ${i+1}</b> — ${n?escMp(n.name):"?"}</div>`;
  }).join("")||`<div class="small">No one has picked a country yet.</div>`;
  $("mpBody").innerHTML=`
    <div class="mphint">Click the map to pick your country</div>
    <div class="st">Players</div>
    ${claimed}
    <div class="small">Player ${Math.min(MP.hotseat.length+1,MP.hotN)} of ${MP.hotN}, click your country.</div>
    <button class="btn gold mphuge" id="mpHotGo" ${MP.hotseat.length<2?"disabled":""}>Start Game</button>`;
  const b=$("mpHotGo"); if(b) b.onclick=()=>mpStartHotseat();
  renderPickHint();
}
function mpStartHotseat(){
  if(MP.hotseat.length<2){ mpStatus("Each person needs to pick a country first.", "error"); return; }
  closeMpModal();
  MP.hotI=0;
  const id=MP.hotseat[0];
  state.phase="pick";
  startAs(id);
  feedback("You're playing as "+nations[id].name+". When you're done giving orders, tap Pass control.","good",false);
  addPassButton();
  renderPickHint();
}
function addPassButton(){
  if($("bPassSeat"))return;
  const tr=$("tr"); if(!tr)return;
  const b=document.createElement("button");
  b.className="btn"; b.id="bPassSeat"; b.textContent="Pass control";
  b.onclick=mpPassControl;
  tr.appendChild(b);
}
function mpPassControl(){
  if(MP.mode!=="hotseat"||!MP.hotseat.length)return;
  MP.hotI=(MP.hotI+1)%MP.hotseat.length;
  const id=MP.hotseat[MP.hotI];
  state.player=id; state.selected=id; state.selectedUnits=[]; state.paused=true;
  zoomToNation(id);
  updateSpeed(); refreshHUD(); renderPanel(true); renderActionBar();
  const n=nations[id];
  feedback("Pass the computer to Player "+(MP.hotI+1)+" — "+(n?n.name:"")+". The game is paused.","good",false);
}

function mpDedupePlayers(){
  if(!MP.players) MP.players={};
  const list=Object.values(MP.players);
  // Host must appear once: merge placeholder "host" with the real peer id
  const hosts=list.filter(p=>p&&p.host);
  if(hosts.length>1){
    const prefer=hosts.find(p=>p.id&&p.id===MP.selfId)
      || hosts.find(p=>MP.peer&&p.id===MP.peer.id)
      || hosts.find(p=>p.nid>=0)
      || hosts[hosts.length-1];
    for(const p of hosts){
      if(p===prefer)continue;
      if((prefer.nid==null||prefer.nid<0)&&p.nid>=0) prefer.nid=p.nid;
      if(!prefer.name&&p.name) prefer.name=p.name;
      delete MP.players[p.id];
    }
  }
  // Drop leftover placeholder if we now have a peer id
  if(MP.selfId && MP.selfId!=="host" && MP.players.host && MP.players[MP.selfId]){
    const ph=MP.players.host;
    const real=MP.players[MP.selfId];
    if((real.nid==null||real.nid<0)&&ph.nid>=0) real.nid=ph.nid;
    delete MP.players.host;
  }
  // Same name + same country (or both still picking) and not both live peers
  const seen=new Map();
  for(const p of Object.values(MP.players)){
    const k=String(p.name||"").toLowerCase()+"|"+(p.nid??-1)+"|"+(p.host?"H":"");
    if(seen.has(k)){
      const a=seen.get(k);
      if(p.id===MP.selfId){ delete MP.players[a.id]; seen.set(k,p); }
      else if(a.id!==MP.selfId) delete MP.players[p.id];
    } else seen.set(k,p);
  }
}
function mpRememberMe(){
  const id=(MP.peer&&MP.peer.id)||MP.selfId||"host";
  if(MP.selfId && MP.selfId!==id && MP.players[MP.selfId]){
    const old=MP.players[MP.selfId];
    delete MP.players[MP.selfId];
    MP.players[id]=Object.assign({},old,{id,name:MP.name,live:true,host:mpIsHost()});
    if(MP.myNid>=0) MP.players[id].nid=MP.myNid;
  }
  MP.selfId=id;
  if(!MP.players[id]) MP.players[id]={id,name:MP.name,nid:MP.myNid,ready:false,live:true,host:mpIsHost()};
  else {
    MP.players[id].name=MP.name;
    MP.players[id].live=true;
    MP.players[id].host=mpIsHost();
    if(MP.myNid>=0) MP.players[id].nid=MP.myNid;
  }
  mpDedupePlayers();
}
function mpPlayerRows(){
  mpDedupePlayers();
  const rows=Object.values(MP.players);
  if(!rows.length) return `<div class="small">Waiting for friends to join…</div>`;
  return rows.map(p=>{
    const n=p.nid>=0&&nations[p.nid]?nations[p.nid]:null;
    const col=n&&typeof displayColor==="function"?displayColor(n):"#6a7380";
    const country=n?n.name:"click the map to pick";
    const you=p.id===MP.selfId?" (you)":"";
    const left=p.live===false?" · left — the computer is playing":"";
    const host=p.host?" · host":"";
    return `<div class="mpline"><span class="mpdot" style="background:${col}"></span><b>${escMp(p.name)}${you}</b> — ${escMp(country)}${host}${left}</div>`;
  }).join("");
}
function lobbyHtml(){
  const canStart=mpIsHost() && Object.values(MP.players).some(p=>p.id===MP.selfId && p.nid>=0);
  return `
    <div class="small">Tell your friend this code</div>
    <div class="mpcode" id="mpCodeShow">${escMp(MP.room||"…")}</div>
    <button class="btn gold" id="mpCopy">Copy</button>
    <div class="mphint">Click the map to pick your country</div>
    <div class="st">Players</div>
    <div id="mpPlayerList">${mpPlayerRows()}</div>
    <div class="small">Countries nobody picks are run by the computer.</div>
    ${mpIsHost()
      ? `<button class="btn gold mphuge" id="mpStart" ${canStart?"":"disabled"}>${canStart?"Start Game":"Pick your country first"}</button>`
      : `<div class="small">Waiting for the host to start the game…</div>`}
    <button class="mplink" id="mpAdvanced">Advanced / having trouble?</button>
    <button class="mplink" id="mpHow2">How to play with friends</button>`;
}
function renderLobby(){
  if(typeof document==="undefined")return;
  ensureMpUi();
  openMpModal("docked");
  $("mpTitle").textContent=mpIsHost()?"Your game":"You're in!";
  $("mpBody").innerHTML=lobbyHtml();
  $("mpChatWrap").style.display="block";
  renderMpChat();
  const c=$("mpCopy"); if(c) c.onclick=()=>{
    const code=MP.room||"";
    try{navigator.clipboard.writeText(code);}catch(e){}
    c.textContent="Copied!";
    setTimeout(()=>{ if(c)c.textContent="Copy"; }, 1500);
    if(typeof feedback==="function") feedback("Code copied. Send it to your friend.","good",false);
  };
  const s=$("mpStart"); if(s) s.onclick=()=>mpHostStart();
  const adv=$("mpAdvanced"); if(adv) adv.onclick=()=>mpShowAdvanced();
  const how=$("mpHow2"); if(how) how.onclick=()=>mpShowHow();
  renderPickHint();
  renderMpRoster();
}

function mpShowAdvanced(){
  openMpModal("menu");
  $("mpTitle").textContent="Having trouble joining?";
  $("mpBody").innerHTML=`
    <ol class="mphow">
      <li>Make sure you both have the same room code. It's 5 letters and numbers, like <b>7K3PQ</b>.</li>
      <li>The host should keep this game open. The friend taps Join, types the code, and taps Join again.</li>
      <li>Some school or home networks block this kind of game. Try a different network (or a phone hotspot), or play on the same computer.</li>
      <li>If a helper asked you to use a manual invite: the host copies an invite, the friend pastes it and copies an answer back. This is only needed when the usual code does not work.</li>
    </ol>
    <button class="btn" id="mpManHostBtn">I am the host — make a manual invite</button>
    <button class="btn" id="mpManJoinBtn">I am joining — paste an invite</button>
    <button class="btn gold" id="mpAdvBack">Back to the lobby</button>`;
  $("mpManHostBtn").onclick=()=>mpManualHost();
  $("mpManJoinBtn").onclick=()=>mpManualJoin();
  $("mpAdvBack").onclick=()=>renderLobby();
}

function mpPeerOptions(broker){
  const b=broker||MP_BROKERS[0];
  return {
    host:b.host, port:b.port, path:b.path, secure:b.secure!==false, key:b.key||"peerjs",
    debug:0,
    config:MP_ICE,
    pingInterval:5000
  };
}
function mpDestroyPeer(){
  if(!MP.peer)return;
  try{ MP.peer.destroy(); }catch(e){}
  MP.peer=null;
}
function mpConnectBroker({asHost, code, attempt}){
  attempt=attempt||0;
  const brokers=MP_BROKERS;
  const bi=Math.min(Math.floor(attempt/3), brokers.length-1);
  const broker=brokers[bi];
  MP.broker=broker.host;
  mpStatus(attempt?"Trying again to get you connected…":"Connecting…", attempt?"retrying":"connecting");
  if(typeof Peer==="undefined"){
    mpStatus("This copy of the game is missing the live-play helper. Try opening it in Chrome, or play on the same computer.", "error");
    return;
  }
  mpDestroyPeer();
  let opened=false;
  try{
    const opts=mpPeerOptions(broker);
    const peer=asHost? new Peer(mpPeerId(code||MP.room), opts) : new Peer(opts);
    MP.peer=peer;
    const timeout=setTimeout(()=>{
      if(opened||MP.peer!==peer)return;
      if(attempt<7){
        mpStatus("Couldn't reach the game service. Trying again…", "retrying");
        mpConnectBroker({asHost, code, attempt:attempt+1});
      } else {
        mpStatus("Couldn't reach the game service. Check your internet, or open Advanced / having trouble?", "error");
      }
    }, 6000+attempt*400);
    peer.on("open", id=>{
      opened=true; clearTimeout(timeout);
      MP.retries=0;
      mpRememberMe();
      if(asHost){
        mpStatus("Room is ready. Tell your friend the code.", "connected");
        renderLobby();
      } else {
        const conn=peer.connect(mpPeerId(code||MP.room), {reliable:true});
        conn.on("open", ()=>{ mpWire(conn, true); mpStatus("You're in! Click the map to pick your country.", "connected"); });
        conn.on("error", ()=> mpStatus("Couldn't find that room. Check the code and try again.", "error"));
        setTimeout(()=>{
          if(!(MP.conns||[]).some(c=>c.open||(c.channel&&c.channel.readyState==="open"))){
            if(attempt<7 && MP.connState!=="connected"){
              mpConnectBroker({asHost:false, code, attempt:attempt+1});
            } else if(MP.connState!=="connected"){
              mpStatus("Couldn't find that room. Check the code and try again.", "error");
            }
          }
        }, 5000);
      }
    });
    peer.on("error", err=>{
      const msg=mpFriendlyError(err);
      const typ=err&&err.type;
      if(typ==="unavailable-id" && asHost){
        MP.room=roomCode();
        mpStatus("That code was busy. Here's a new one. Connecting…", "retrying");
        renderLobby();
        mpConnectBroker({asHost:true, code:MP.room, attempt:attempt+1});
        return;
      }
      if(typ==="peer-unavailable"){
        clearTimeout(timeout);
        mpStatus("Couldn't find that room. Check the code and try again.", "error");
        return;
      }
      if(attempt<7){
        mpStatus(msg, "retrying");
        setTimeout(()=>mpConnectBroker({asHost, code, attempt:attempt+1}), 800+attempt*400);
      } else {
        clearTimeout(timeout);
        mpStatus(msg.replace("Trying again…","You can also try Advanced / having trouble?").replace("Trying a new one…","You can also try Advanced / having trouble?"), "error");
      }
    });
    if(asHost) peer.on("connection", conn=> mpAccept(conn));
  }catch(e){
    if(attempt<7) setTimeout(()=>mpConnectBroker({asHost, code, attempt:attempt+1}), 1000);
    else mpStatus("Couldn't reach the game service. Try again in a moment, or play on the same computer.", "error");
  }
}

async function mpHost(){
  MP.mode="host"; MP.room=roomCode(); MP.conns=[]; MP.players={}; MP.myNid=-1; MP.ready=false;
  mpRememberMe();
  newCampaign();
  state.phase="pick"; state.paused=true;
  renderLobby();
  mpConnectBroker({asHost:true, code:MP.room, attempt:0});
}
function mpJoin(code){
  if(!code||code.length<4){ mpStatus("Type the room code your friend sent you.", "error"); return; }
  MP.mode="client"; MP.room=String(code).trim().toUpperCase(); MP.conns=[]; MP.players={}; MP.myNid=-1;
  renderLobby();
  mpStatus("Looking for that room…", "connecting");
  mpConnectBroker({asHost:false, code:MP.room, attempt:0});
}
function mpAccept(conn){
  conn.on("open", ()=> mpWire(conn, false));
}
function mpWire(conn, asClient){
  if(!MP.conns.includes(conn)) MP.conns.push(conn);
  conn.on("data", raw=> mpOnMsg(raw, conn));
  conn.on("close", ()=> mpOnDrop(conn));
  conn.on("error", ()=> mpOnDrop(conn));
  if(mpIsHost()){
    mpSend({t:"hello-ack", room:MP.room, players:MP.players, scenario:state.scenario, diff:state.diff}, conn);
  } else {
    mpSend({t:"hello", name:MP.name});
    mpStatus("You're in! Click the map to pick your country.", "connected");
  }
  renderLobby();
}
function mpOnDrop(conn){
  MP.conns=MP.conns.filter(c=>c!==conn);
  const pid=conn.peer||conn._pid;
  if(pid && MP.players[pid]){
    MP.players[pid].live=false;
    const nid=MP.players[pid].nid;
    const n=nid>=0?nations[nid]:null;
    if(n) log("sys", (MP.players[pid].name||n.name)+" left. The computer now plays "+n.name+".");
    mpChat((MP.players[pid].name||"A player")+" left — the computer takes over.", "System");
  }
  if(mpIsClient() && MP.conns.length===0){
    mpStatus("Lost the connection to the host. You can keep watching, or go back to the menu.", "error");
  }
  mpDedupePlayers();
  if($("mpModal")&&$("mpModal").style.display!=="none") renderLobby();
  renderMpRoster();
}
function mpOnMsg(raw, conn){
  let msg=raw;
  if(typeof raw==="string"){ try{msg=JSON.parse(raw);}catch(e){return;} }
  if(!msg||!msg.t)return;
  if(msg.t==="hello" && mpIsHost()){
    const id=conn.peer||("p"+Math.random().toString(16).slice(2,8));
    conn._pid=id;
    if(!MP.players[id]) MP.players[id]={id,name:msg.name||"Player",nid:-1,ready:false,live:true,host:false};
    else { MP.players[id].name=msg.name||MP.players[id].name; MP.players[id].live=true; }
    mpDedupePlayers();
    mpSend({t:"lobby", players:MP.players, scenario:state.scenario, diff:state.diff, room:MP.room});
    mpChat((msg.name||"Player")+" joined.", "System");
    renderLobby();
  } else if(msg.t==="hello-ack"||msg.t==="lobby"){
    if(msg.players) MP.players=msg.players;
    if(msg.room) MP.room=msg.room;
    if(msg.scenario) state.scenario=msg.scenario;
    if(msg.diff) state.diff=msg.diff;
    mpRememberMe();
    mpDedupePlayers();
    mpStatus("You're in! Click the map to pick your country.", "connected");
    renderLobby();
  } else if(msg.t==="chat"){
    mpChat(msg.text, msg.from);
  } else if(msg.t==="pick" && mpIsHost()){
    mpHostAssign(conn, msg.iso);
  } else if(msg.t==="ready" && mpIsHost()){
    const id=conn.peer||conn._pid;
    if(MP.players[id]) MP.players[id].ready=!!msg.ready;
    mpSend({t:"lobby", players:MP.players, room:MP.room, scenario:state.scenario, diff:state.diff});
    renderLobby();
  } else if(msg.t==="start"){
    mpClientStart(msg);
  } else if(msg.t==="cmd" && mpIsHost()){
    mpApplyCmd(msg.cmd, msg.nid);
  } else if(msg.t==="snap" && mpIsClient()){
    mpApplySnap(msg.snap, msg.you);
  } else if(msg.t==="answer" && MP._waitAnswer){
    MP._waitAnswer(msg.sdp);
  }
}

function mpHostAssign(conn, iso){
  const n=nations.find(x=>x.iso===iso);
  if(!n||!n.alive)return;
  if(Object.values(MP.players).some(p=>p.nid===n.id && p.live!==false && p.id!==(conn?(conn.peer||conn._pid):MP.selfId))) {
    if(!conn && mpIsHost()) mpStatus(n.name+" is already taken. Click a different country.", "error");
    return;
  }
  const id=conn? (conn.peer||conn._pid) : MP.selfId;
  if(!MP.players[id]) mpRememberMe();
  if(!MP.players[id]) return;
  MP.players[id].nid=n.id;
  if(id===MP.selfId || !conn){ MP.myNid=n.id; state.selected=n.id; }
  mpDedupePlayers();
  mpSend({t:"lobby", players:MP.players, room:MP.room, scenario:state.scenario, diff:state.diff});
  renderLobby();
}
function mpPickIso(iso){
  if(MP.mode==="hotseat"){
    const n=nations.find(x=>x.iso===iso);
    if(!n)return;
    if(MP.hotseat.includes(n.id)) return true;
    if(MP.hotseat.length>=MP.hotN) return true;
    MP.hotseat.push(n.id);
    state.selected=n.id;
    renderHotLobby();
    renderPickHint();
    return true;
  }
  if(MP.mode==="host"){
    mpHostAssign(null, iso);
    return true;
  }
  if(MP.mode==="client"){
    mpSend({t:"pick", iso});
    const n=nations.find(x=>x.iso===iso);
    if(n) state.selected=n.id;
    renderPickHint();
    return true;
  }
  return false;
}
function mpHostStart(){
  mpDedupePlayers();
  const hostP=MP.players[MP.selfId]||Object.values(MP.players).find(p=>p.host);
  if(!hostP||hostP.nid<0){ mpStatus("Click the map to pick your country first.", "error"); renderLobby(); return; }
  MP.myNid=hostP.nid;
  closeMpModal();
  if(state.phase!=="play"){ state.phase="pick"; startAs(MP.myNid); }
  state.paused=false;
  mpSend({t:"start", snap:mpPackSnap(), youMap: Object.fromEntries(Object.values(MP.players).map(p=>[p.id,p.nid])), players:MP.players});
  feedback("The game is on! You are "+nations[MP.myNid].name+".","good",false);
  ensureMpDock();
  renderPickHint();
  renderMpRoster();
}
function mpClientStart(msg){
  if(msg.players) MP.players=msg.players;
  mpDedupePlayers();
  const mine=MP.players[MP.selfId] || (MP.peer&&MP.players[MP.peer.id]) || Object.values(MP.players).find(p=>p.name===MP.name && p.nid>=0);
  MP.myNid=mine?mine.nid:-1;
  if(msg.snap) mpApplySnap(msg.snap, MP.myNid);
  if(MP.myNid>=0){
    state.player=MP.myNid; state.selected=MP.myNid; state.phase="play";
    zoomToNation(MP.myNid);
  }
  closeMpModal();
  ensureMpDock();
  feedback("The game is on! You are "+(nations[MP.myNid]?nations[MP.myNid].name:"watching")+".","good",false);
  renderPickHint();
  renderMpRoster();
}
function mpPackSnap(){
  const s=snapshot();
  s.v=6;
  s.buildings=(state.buildings||[]).map(b=>({...b}));
  s.nextBldId=state.nextBldId||1;
  s.mpPlayers=MP.players;
  return s;
}
function mpApplySnap(s, you){
  if(!s)return;
  const keep=you!=null?you:MP.myNid;
  try{ applySnap(s); }catch(e){ console.warn(e); return; }
  if(s.buildings){ state.buildings=s.buildings; state.nextBldId=s.nextBldId||1; }
  if(s.mpPlayers){ MP.players=s.mpPlayers; mpDedupePlayers(); }
  if(keep!=null && keep>=0){ state.player=keep; state.selected=keep; }
  state.paused=!!s.paused;
  MP.seenTick=s.tick;
  refreshHUD(); renderPanel(); renderActionBar();
  renderMpRoster();
}
function mpBroadcastSnap(){
  if(!mpIsHost())return;
  const now=performance.now();
  if(now-MP.lastSnapAt<200)return;
  MP.lastSnapAt=now;
  mpSend({t:"snap", snap:mpPackSnap()});
}
function mpApplyCmd(cmd, nid){
  if(!cmd||nid==null||nid<0)return;
  const old=state.player;
  state.player=nid;
  try{
    if(cmd.t==="move" && cmd.ids && cmd.dest!=null) orderMove(cmd.ids, cmd.dest, true);
    else if(cmd.t==="atkbase") orderAttackBase(cmd.ids, cmd.bid, true);
    else if(cmd.t==="base") placeBase(nid, cmd.pid, cmd.kind, true, false);
    else if(cmd.t==="buy") buyUnit(nations[nid], cmd.type, cmd.pid, true);
    else if(cmd.t==="mod") installModule(cmd.bid, cmd.mid, true);
    else if(cmd.t==="war") declareWar(nid, cmd.oid);
    else if(cmd.t==="ally") formAlliance(nid, cmd.oid);
    else if(cmd.t==="building") placeBuilding(nid, cmd.pid, cmd.kind, true);
  }catch(e){}
  state.player=old;
  mpBroadcastSnap();
}

/* Manual SDP fallback (hidden behind Advanced) */
function iceDone(pc){
  if(pc.iceGatheringState==="complete") return Promise.resolve();
  return new Promise(res=>{
    const t=setTimeout(res, 6000);
    pc.addEventListener("icegatheringstatechange", ()=>{
      if(pc.iceGatheringState==="complete"){ clearTimeout(t); res(); }
    });
  });
}
function bindRawChannel(ch){
  ch.onopen=()=>{
    const fake={channel:ch, peer:"manual", open:true, send:d=>ch.send(d)};
    MP.conns.push(fake);
    mpStatus("You're connected with a manual invite.", "connected");
    if(mpIsHost()) mpSend({t:"hello-ack", room:MP.room||"MANUAL", players:MP.players, scenario:state.scenario, diff:state.diff}, fake);
    else mpSend({t:"hello", name:MP.name});
    renderLobby();
  };
  ch.onmessage=ev=> mpOnMsg(ev.data, {channel:ch, peer:"manual"});
  ch.onclose=()=> mpOnDrop({channel:ch, peer:"manual"});
}
async function mpManualHost(){
  MP.mode="host"; MP.room=MP.room||roomCode(); MP.conns=[]; if(!Object.keys(MP.players||{}).length){ MP.players={}; mpRememberMe(); }
  newCampaign(); state.phase="pick"; state.paused=true;
  openMpModal("menu");
  $("mpTitle").textContent="Manual invite";
  mpStatus("Making an invite…", "connecting");
  $("mpBody").innerHTML=`<div class="small">Send the invite to your friend. When they send an answer back, paste it below.</div>
    <textarea id="mpOffer" rows="5" readonly></textarea>
    <div class="row"><button class="btn" id="mpCopyOff">Copy invite</button></div>
    <textarea id="mpAnswer" rows="5" placeholder="Paste their answer here"></textarea>
    <div class="row"><button class="btn gold" id="mpUseAns">Use this answer</button></div>
    <button class="mplink" id="mpManBack">Back</button>`;
  $("mpManBack").onclick=()=>renderLobby();
  try{
    const pc=new RTCPeerConnection(MP_ICE);
    MP.pc=pc;
    const ch=pc.createDataChannel("crownfall",{ordered:true});
    bindRawChannel(ch);
    const offer=await pc.createOffer();
    await pc.setLocalDescription(offer);
    await iceDone(pc);
    const blob=JSON.stringify(pc.localDescription);
    $("mpOffer").value=blob;
    $("mpCopyOff").onclick=()=>{ try{navigator.clipboard.writeText(blob);}catch(e){} };
    $("mpUseAns").onclick=async()=>{
      try{
        const desc=JSON.parse($("mpAnswer").value);
        await MP.pc.setRemoteDescription(desc);
        mpStatus("Answer saved. Waiting to connect…", "connecting");
      }catch(e){ mpStatus("That answer didn't look right. Ask your friend to copy it again.", "error"); }
    };
  }catch(e){ mpStatus("Couldn't make an invite in this browser. Try Chrome or Edge, or play on the same computer.", "error"); }
}
async function mpManualJoin(){
  MP.mode="client"; if(!MP.conns) MP.conns=[]; if(!MP.players) MP.players={};
  openMpModal("menu"); $("mpTitle").textContent="Paste invite";
  $("mpBody").innerHTML=`<div class="small">Paste the host's invite, then send them the answer.</div>
    <textarea id="mpOffer" rows="5" placeholder="Paste invite"></textarea>
    <div class="row"><button class="btn gold" id="mpMakeAns">Create answer</button></div>
    <textarea id="mpAnswer" rows="5" placeholder="Your answer appears here"></textarea>
    <div class="row"><button class="btn" id="mpCopyAns">Copy answer</button></div>
    <button class="mplink" id="mpManBack">Back</button>`;
  $("mpManBack").onclick=()=>mpShowJoin();
  $("mpMakeAns").onclick=async()=>{
    try{
      const desc=JSON.parse($("mpOffer").value);
      const pc=new RTCPeerConnection(MP_ICE);
      MP.pc=pc;
      pc.ondatachannel=ev=> bindRawChannel(ev.channel);
      await pc.setRemoteDescription(desc);
      const ans=await pc.createAnswer();
      await pc.setLocalDescription(ans);
      await iceDone(pc);
      $("mpAnswer").value=JSON.stringify(pc.localDescription);
      mpStatus("Copy this answer and send it back to the host.", "connecting");
    }catch(e){ mpStatus("That invite didn't look right. Ask the host to copy it again.", "error"); }
  };
  $("mpCopyAns").onclick=()=>{ try{navigator.clipboard.writeText($("mpAnswer").value);}catch(e){} };
}

function renderMpRoster(){
  if(!MP.mode||MP.mode==="hotseat"||state.phase!=="play"){
    const r=$("mpRoster"); if(r) r.style.display="none";
    return;
  }
  mpDedupePlayers();
  let el=$("mpRoster");
  if(!el){
    el=document.createElement("div");
    el.id="mpRoster";
    const wrap=$("mapwrap"); if(!wrap)return;
    wrap.appendChild(el);
  }
  el.style.display="block";
  const rows=Object.values(MP.players).map(p=>{
    const n=p.nid>=0&&nations[p.nid]?nations[p.nid]:null;
    const col=n&&typeof displayColor==="function"?displayColor(n):"#6a7380";
    const on=p.live!==false;
    return `<div class="mprowline"><span class="mpdot" style="background:${col}"></span>${escMp(p.name)}${p.id===MP.selfId?" (you)":""}${on?"":" · offline"}</div>`;
  }).join("");
  el.innerHTML=`<div class="mproster"><div class="st">Players ${MP.room?("· "+escMp(MP.room)):""}</div>${rows}
    <button class="mplink" id="mpRosterHow">How to play with friends</button></div>`;
  const h=$("mpRosterHow"); if(h) h.onclick=()=>{ openMpModal("menu"); mpShowHow(); };
}
function ensureMpDock(){
  renderMpRoster();
  if(MP.mode==="hotseat") addPassButton();
  if($("mpDock")||!MP.mode||MP.mode==="hotseat") return;
  const d=document.createElement("div");
  d.id="mpDock";
  d.innerHTML=`<div class="mpdock"><b>${mpIsHost()?"Host":"Joined"}</b> ${escMp(MP.room||"")} · <button class="btn" id="mpOpenChat">Chat</button></div>`;
  $("mapwrap").appendChild(d);
  $("mpOpenChat").onclick=()=>{ renderLobby(); };
}

function renderPickHint(){
  let el=$("pickHint");
  if(!el){
    el=document.createElement("div");
    el.id="pickHint";
    const wrap=$("mapwrap"); if(!wrap)return;
    wrap.appendChild(el);
  }
  if(state.phase==="pick" && MP.mode && MP.mode!=="hotseat"){
    const mine=MP.players[MP.selfId];
    const n=mine&&mine.nid>=0?nations[mine.nid]: (state.selected>=0?nations[state.selected]:null);
    el.style.display="block";
    el.innerHTML=n?`You picked <b>${escMp(n.name)}</b>. ${mpIsHost()?"Press Start Game when everyone is ready.":"Waiting for the host to start."}`:"Click the map to pick your country";
  } else if(state.phase==="pick" && MP.mode==="hotseat"){
    el.style.display="block";
    el.textContent="Click the map to pick your country";
  } else if(state.phase==="pick"){
    const n=state.selected>=0?nations[state.selected]:null;
    el.style.display="block";
    el.innerHTML=n?`Click a country, then press <b>Play as ${escMp(n.name)}</b>`:"Click a country, then press Play as that country";
  } else {
    el.style.display="none";
  }
}

function installMp(){
  titleMpButtons();
  const _startAs=startAs;
  startAs=function(id){
    if(MP.mode==="hotseat" && state._hotNeed && state.phase==="pick"){
      const n=nations[id]; if(n) mpPickIso(n.iso);
      return;
    }
    if((MP.mode==="host"||MP.mode==="client") && state.phase==="pick"){
      const n=nations[id]; if(n) mpPickIso(n.iso);
      return;
    }
    const r=_startAs(id);
    renderPickHint();
    return r;
  };
  const _gt=gameTick;
  gameTick=function(){
    if(mpIsClient()) return;
    _gt();
    if(mpIsHost()) mpBroadcastSnap();
  };
  const _decl=declareWar;
  declareWar=function(a,b,silent){
    const ok=_decl(a,b,silent);
    if(ok && mpActive() && a===state.player && typeof mpSendCmd==="function") mpSendCmd({t:"war",oid:b});
    return ok;
  };
  const _rp=typeof renderPanel==="function"?renderPanel:null;
  if(_rp){
    renderPanel=function(force){
      _rp(force);
      renderPickHint();
    };
  }
  const _nc=typeof newCampaign==="function"?newCampaign:null;
  if(_nc){
    newCampaign=function(){
      _nc();
      setTimeout(renderPickHint, 0);
    };
  }
}

installMp();
if(typeof installPlayLate==="function") installPlayLate();

/* ===== Crownfall v1.3 — expanded buildings, resources, 3D models ===== */
var BUILDINGS={
  factory:{name:"Factory",cost:420,time:4,upkeep:8,hp:110,emoji:"🏭",desc:"Income and faster training. Power plants boost output.",prod:"income",cap:6},
  mine:{name:"Mine",cost:300,time:3,upkeep:5,hp:90,emoji:"⛏",desc:"Produces steel each month. Richer in mountains.",prod:"steel",cap:6},
  oilwell:{name:"Oil Well",cost:340,time:3,upkeep:6,hp:90,emoji:"🛢",desc:"Produces oil each month. Richer in deserts and on the coast.",prod:"oil",cap:6},
  power:{name:"Power Plant",cost:400,time:4,upkeep:8,hp:100,emoji:"⚡",desc:"Boosts factories, mines, and oil wells nationwide.",cap:4},
  farm:{name:"Farm",cost:220,time:3,upkeep:3,hp:70,emoji:"🌾",desc:"Feeds population and refills manpower faster. Best on plains.",cap:8},
  bank:{name:"Bank",cost:380,time:4,upkeep:6,hp:80,emoji:"🏦",desc:"Raises income and makes taxes more efficient.",cap:3},
  market:{name:"Market",cost:260,time:3,upkeep:4,hp:70,emoji:"🏪",desc:"Trade income; works with your tariff policy.",cap:4},
  lab:{name:"Research Lab",cost:420,time:4,upkeep:6,hp:80,emoji:"🔬",desc:"+40% research speed and +1 research slot.",cap:3},
  uni:{name:"University",cost:780,time:6,upkeep:8,hp:90,emoji:"🎓",desc:"+60% research speed and +1 slot. Build a lab first.",need:"lab",cap:3},
  hospitalb:{name:"Hospital",cost:320,time:4,upkeep:6,hp:90,emoji:"🏥",desc:"Heals nearby units and supports population.",cap:4},
  bunker:{name:"Bunker",cost:260,time:3,upkeep:4,hp:160,emoji:"🪖",desc:"Fortifies the province against assaults.",cap:6},
  aa_bat:{name:"Anti-Air Battery",cost:280,time:3,upkeep:5,hp:90,emoji:" ⎇",desc:"Cuts bombing and missile damage in this province.",cap:5},
  coastal:{name:"Coastal Gun",cost:360,time:4,upkeep:6,hp:130,emoji:"大炮",desc:"Defends the coast against invasions. Coastal provinces only.",coastal:true,cap:4},
  radar_stn:{name:"Radar Station",cost:300,time:3,upkeep:5,hp:70,emoji:"📡",desc:"Extends bomber and missile reach, and spots incoming raids.",cap:3},
  silo:{name:"Missile Silo",cost:700,time:6,upkeep:12,hp:100,emoji:"🚀",desc:"Cheaper, faster strategic missiles.",cap:2},
  airfieldb:{name:"Airfield",cost:450,time:5,upkeep:8,hp:100,emoji:"🛩",desc:"Speeds fighter and bomber training.",cap:3},
  spyhq:{name:"Spy HQ",cost:320,time:4,upkeep:6,hp:70,emoji:"🕵",desc:"Run spy missions: siphon treasury or shake a rival's stability.",cap:2},
  propaganda:{name:"Propaganda Office",cost:200,time:3,upkeep:4,hp:70,emoji:"📢",desc:"Raises national stability each month.",cap:3},
  wonder:{name:"Monument",cost:2400,time:10,upkeep:18,hp:200,emoji:"🏛",desc:"A unique wonder: prestige, income, and stability. One per nation.",unique:true,cap:1}
};
// Coastal gun emoji fallback if the CJK glyph is missing in some fonts — use a cannon-like mark
BUILDINGS.coastal.emoji="🎯";

const UNIT_RES={
  rifle:{steel:0,oil:0}, sniper:{steel:0,oil:0}, medic:{steel:0,oil:0},
  eng:{steel:1,oil:0}, mg:{steel:1,oil:0}, art:{steel:2,oil:0},
  arm:{steel:8,oil:3}, at:{steel:2,oil:0}, aa:{steel:2,oil:1},
  air:{steel:4,oil:6}, bomb:{steel:5,oil:8}, transport:{steel:3,oil:5},
  sf:{steel:0,oil:0}, para:{steel:0,oil:0}, marine:{steel:0,oil:1},
  dd:{steel:6,oil:4}, cl:{steel:8,oil:6}, bb:{steel:14,oil:8},
  cv:{steel:12,oil:10}, ss:{steel:6,oil:5}
};

function unitResCost(type){
  type=typeof normType==="function"?normType(type):type;
  return UNIT_RES[type]||{steel:0,oil:0};
}
function ensureRes(n){
  if(!n)return;
  if(n.steel==null||!Number.isFinite(n.steel)) n.steel=16;
  if(n.oil==null||!Number.isFinite(n.oil)) n.oil=12;
  if(n.prestige==null||!Number.isFinite(n.prestige)) n.prestige=0;
  if(n._spyCD==null) n._spyCD=0;
}
function ensureBldg(b){
  if(!b)return b;
  const d=BUILDINGS[b.kind]||{};
  if(!b.level) b.level=1;
  if(b.on==null) b.on=true;
  if(!b.maxHp) b.maxHp=Math.round((d.hp||80)*(1+0.2*((b.level||1)-1)));
  if(b.hp==null) b.hp=b.maxHp;
  if(b.pendingLevel==null) b.pendingLevel=0;
  if(b.buildLeft==null) b.buildLeft=0;
  return b;
}
function buildingCost(kind,level){
  const d=BUILDINGS[kind];
  if(!d)return 400;
  if(!level||level<=1)return d.cost;
  return Math.round(d.cost*0.7*level);
}
function buildingById(id){
  ensureBuildings();
  return state.buildings.find(b=>b.id===id)||null;
}
function bldgReady(b){
  if(!b)return false;
  ensureBldg(b);
  return (b.buildLeft||0)<=0 && b.on!==false && (b.hp||0)>0;
}
function bldgMul(b){
  if(!bldgReady(b))return 0;
  const lv=b.level||1;
  const hp=Math.max(0.35,(b.hp||1)/(b.maxHp||1));
  return (1+0.4*(lv-1))*hp;
}
function readyKind(n,kind){
  if(!n)return 0;
  ensureBuildings();
  let s=0;
  for(const b of state.buildings){
    if(b.owner!==n.id||b.kind!==kind)continue;
    s+=bldgMul(b);
  }
  return s;
}
function buildingsAt(pid,kind){
  ensureBuildings();
  return state.buildings.filter(b=>b.pid===pid && (!kind||b.kind===kind));
}
function bldgEffectText(kind,level){
  const lv=level||1;
  const m=(1+0.4*(lv-1));
  const fmtN=x=>((x*m).toFixed(x*m%1?1:0));
  switch(kind){
    case "factory": return "+"+Math.round(8*m)+"% income, faster training";
    case "mine": return "+"+fmtN(4)+" steel / month";
    case "oilwell": return "+"+fmtN(3.5)+" oil / month";
    case "power": return "+"+Math.round(15*m)+"% mine, well, and factory output";
    case "farm": return "+"+Math.round(12*m)+"% manpower refill";
    case "bank": return "+"+Math.round(4*m)+"% income, better taxes";
    case "market": return "+"+Math.round(5*m)+"% trade and tariff income";
    case "lab": return "+"+Math.round(40*m)+"% research, +1 slot";
    case "uni": return "+"+Math.round(60*m)+"% research, +1 slot";
    case "hospitalb": return "Heals units here, supports population";
    case "bunker": return "+"+Math.round(18*m)+"% province defense";
    case "aa_bat": return "-"+Math.round(28*m)+"% bomb and missile damage here";
    case "coastal": return "Harder enemy naval invasions";
    case "radar_stn": return "Longer bomber and missile reach";
    case "silo": return "Missiles cost less and reload faster";
    case "airfieldb": return "Fighter and bomber training is faster";
    case "spyhq": return "Enables spy missions from this panel";
    case "propaganda": return "+"+((0.4*m).toFixed(1))+" stability / month";
    case "wonder": return "Prestige, +"+Math.round(6*m)+"% income, +stability";
    default: return (BUILDINGS[kind]&&BUILDINGS[kind].desc)||"";
  }
}

function canPlaceBuilding(nid,pid,kind){
  const p=provinces[pid], n=nations[nid], d=BUILDINGS[kind];
  if(!d) return "Unknown building.";
  if(!p||!n||p.owner!==nid) return "You can only build on land you own.";
  if(d.needTech && typeof hasTech==="function" && !hasTech(n,d.needTech))
    return "Requires "+((typeof techById==="function"&&techById(d.needTech)||{name:d.needTech}).name)+".";
  if(d.need && !buildingsOf(nid,d.need).length && kind!==d.need){
    if(kind!=="lab") return "Build a "+(BUILDINGS[d.need]||{name:d.need}).name+" first.";
  }
  if(d.coastal && !p.coastal) return "Coastal guns must be built on the coast.";
  if(d.unique && (state.buildings||[]).some(b=>b.owner===nid&&b.kind===kind))
    return "Each nation may raise only one Monument.";
  if((state.buildings||[]).some(b=>b.pid===pid&&b.kind===kind&&b.owner===nid))
    return "Already present here.";
  const cap=d.cap||8;
  const have=(state.buildings||[]).filter(b=>b.owner===nid&&b.kind===kind).length;
  if(have>=cap) return "You already have the maximum number of "+d.name+"s.";
  const cost=buildingCost(kind,1);
  if((n.money||0)<cost) return "Need "+fmt(cost)+" cr.";
  return null;
}
function placeBuilding(nid,pid,kind,silent){
  const err=canPlaceBuilding(nid,pid,kind);
  if(err){ if(!silent&&nid===state.player) feedback(err,"war",true); return null; }
  const n=nations[nid], d=BUILDINGS[kind];
  const cost=buildingCost(kind,1);
  n.money-=cost;
  ensureBuildings();
  const b={id:state.nextBldId++, owner:nid, pid, kind, level:1, buildLeft:d.time, on:true, hp:d.hp, maxHp:d.hp, pendingLevel:0};
  state.buildings.push(b);
  if(!silent){
    log("sys",n.name+" began a "+d.name+" in "+provinces[pid].name+".");
    if(nid===state.player) feedback(d.name+" — "+fmt(cost)+" cr, "+d.time+" months to finish.","good",false);
  }
  if(typeof bumpMap==="function") bumpMap();
  return b;
}
function upgradeBuilding(id,silent){
  const b=buildingById(id); if(!b)return false;
  ensureBldg(b);
  const n=nations[b.owner], d=BUILDINGS[b.kind];
  if(!n||!d)return false;
  if((b.buildLeft||0)>0){ if(!silent&&n.id===state.player) feedback("Finish the current work first.","war",true); return false; }
  if((b.level||1)>=3){ if(!silent&&n.id===state.player) feedback("Already at the highest level.","war",true); return false; }
  if((b.hp||0)<=0){ if(!silent&&n.id===state.player) feedback("Repair it before upgrading.","war",true); return false; }
  const next=(b.level||1)+1;
  const cost=buildingCost(b.kind,next);
  if((n.money||0)<cost){ if(!silent&&n.id===state.player) feedback("Need "+fmt(cost)+" cr to upgrade.","war",true); return false; }
  n.money-=cost;
  b.pendingLevel=next;
  b.buildLeft=2+next;
  if(!silent&&n.id===state.player) feedback("Upgrading "+d.name+" to level "+next+" ("+b.buildLeft+" mo, "+fmt(cost)+" cr).","good",false);
  renderBldPanel();
  return true;
}
function repairBuilding(id,silent){
  const b=buildingById(id); if(!b)return false;
  ensureBldg(b);
  const n=nations[b.owner], d=BUILDINGS[b.kind];
  if(!n||!d)return false;
  const miss=Math.max(0,(b.maxHp||1)-(b.hp||0));
  if(miss<=0){ if(!silent&&n.id===state.player) feedback("No damage to repair.","war",true); return false; }
  const cost=Math.max(8,Math.round(d.cost*0.4*(miss/(b.maxHp||1))));
  if((n.money||0)<cost){ if(!silent&&n.id===state.player) feedback("Need "+fmt(cost)+" cr to repair.","war",true); return false; }
  n.money-=cost;
  b.hp=b.maxHp;
  if(!silent&&n.id===state.player) feedback(d.name+" repaired for "+fmt(cost)+" cr.","good",false);
  renderBldPanel();
  return true;
}
function demolishBuilding(id,silent){
  const b=buildingById(id); if(!b)return false;
  ensureBldg(b);
  const n=nations[b.owner], d=BUILDINGS[b.kind];
  if(!n||!d)return false;
  const hpFrac=Math.max(0,(b.hp||0)/(b.maxHp||1));
  const refund=Math.round(d.cost*0.4*(b.level||1)*hpFrac);
  n.money+=refund;
  state.buildings=state.buildings.filter(x=>x.id!==b.id);
  if(state.selectedBld===id) state.selectedBld=null;
  if(!silent){
    log("sys",n.name+" demolished a "+d.name+(refund?(" (refund "+fmt(refund)+" cr)"):"")+".");
    if(n.id===state.player) feedback("Demolished "+d.name+". Refund "+fmt(refund)+" cr.","war",false);
  }
  renderBldPanel();
  if(typeof bumpMap==="function") bumpMap();
  return true;
}
function toggleBuilding(id,silent){
  const b=buildingById(id); if(!b)return false;
  ensureBldg(b);
  b.on=!b.on;
  if(!silent&&b.owner===state.player){
    feedback((BUILDINGS[b.kind]||{}).name+" is now "+(b.on?"running":"offline")+".","sys",false);
  }
  renderBldPanel();
  return true;
}

function bldgUpkeepOf(b){
  ensureBldg(b);
  const d=BUILDINGS[b.kind]; if(!d)return 0;
  let u=(d.upkeep||4)*(0.7+0.3*(b.level||1));
  if((b.buildLeft||0)>0) u*=0.5;
  if(b.on===false) u*=0.3;
  if((b.hp||0)<=0) u=0;
  return u;
}
function nationBldgUpkeep(nid){
  ensureBuildings();
  let s=0;
  for(const b of state.buildings) if(b.owner===nid) s+=bldgUpkeepOf(b);
  return s;
}
function terrainResBonus(kind,p){
  if(!p)return 1;
  const t=p.terrain||"plains";
  if(kind==="mine") return t==="mountain"?1.35:t==="urban"?0.85:1;
  if(kind==="oilwell") return (t==="desert"||p.coastal)?1.3:0.95;
  if(kind==="farm") return t==="plains"?1.25:t==="forest"?1.1:t==="desert"||t==="mountain"?0.7:1;
  if(kind==="factory") return t==="urban"?1.15:1;
  return 1;
}
function tickResources(){
  ensureBuildings();
  for(const n of nations){
    if(!n||!n.alive)continue;
    ensureRes(n);
    let steel=0, oil=0;
    const pwr=readyKind(n,"power");
    const pMul=1+0.15*pwr;
    for(const b of state.buildings){
      if(b.owner!==n.id)continue;
      const m=bldgMul(b);
      if(!m)continue;
      const p=provinces[b.pid];
      const tb=terrainResBonus(b.kind,p);
      if(b.kind==="mine") steel+=4*m*tb*pMul;
      else if(b.kind==="oilwell") oil+=3.5*m*tb*pMul;
    }
    n.steel=Math.min(9999,(n.steel||0)+steel);
    n.oil=Math.min(9999,(n.oil||0)+oil);
    if((n._spyCD||0)>0) n._spyCD--;
    const prop=readyKind(n,"propaganda");
    const wonder=readyKind(n,"wonder");
    if(prop||wonder){
      n.stability=Math.max(15,Math.min(100,(n.stability||70)+0.35*prop+0.25*wonder));
    }
    if(wonder) n.prestige=(n.prestige||0)+0.4*wonder;
  }
}
function tickBuildingCare(){
  ensureBuildings();
  for(const b of state.buildings){
    ensureBldg(b);
    if((b.buildLeft||0)<=0 && b.pendingLevel){
      b.level=b.pendingLevel;
      b.pendingLevel=0;
      b.maxHp=Math.round(((BUILDINGS[b.kind]||{}).hp||80)*(1+0.2*(b.level-1)));
      b.hp=Math.min(b.maxHp,(b.hp||0)+Math.round(b.maxHp*0.2));
      if(b.owner===state.player){
        const d=BUILDINGS[b.kind];
        if(typeof notify==="function") notify((d&&d.name||"Building")+" is now level "+b.level+".","sys","info");
      }
    }
    if((b.buildLeft||0)>0)continue;
    if(b.hp>0 && b.hp<b.maxHp){
      const atPeace=!nations[b.owner]||!(nations[b.owner].wars||[]).length;
      b.hp=Math.min(b.maxHp,b.hp+(atPeace?2:0.6));
    }
  }
  // hospitals heal units in the same province
  if(state.units){
    const hosp=new Map();
    for(const b of state.buildings){
      if(b.kind!=="hospitalb"||!bldgReady(b))continue;
      hosp.set(b.pid,(hosp.get(b.pid)||0)+bldgMul(b));
    }
    for(const u of state.units){
      if(!u||u.str<=0)continue;
      const h=hosp.get(u.pid)||0;
      if(!h)continue;
      if(u.owner!== (state.buildings.find(b=>b.pid===u.pid&&b.kind==="hospitalb"&&bldgReady(b))||{}).owner){
        const ownerB=state.buildings.find(b=>b.pid===u.pid&&b.kind==="hospitalb"&&bldgReady(b)&&b.owner===u.owner);
        if(!ownerB)continue;
      }
      const max=u.maxStr||u.str;
      if(u.str<max) u.str=Math.min(max,u.str+max*0.04*h);
    }
  }
}
function tickBuildingCapture(){ /* owner follows province; handled in capture hook */ }

function damageBuildingsAt(pid, amt, reason){
  ensureBuildings();
  // AA cuts incoming bomb damage in this province
  let aa=0;
  for(const b of state.buildings){
    if(b.pid===pid&&b.kind==="aa_bat"&&bldgReady(b)) aa+=bldgMul(b);
  }
  const cut=1/(1+0.45*aa);
  const hit=amt*cut;
  for(const b of state.buildings.slice()){
    if(b.pid!==pid)continue;
    ensureBldg(b);
    b.hp=Math.max(0,b.hp-hit);
    if(b.hp<=0){
      b.on=false;
      b.hp=0;
      const n=nations[b.owner], d=BUILDINGS[b.kind], p=provinces[pid];
      if(n&&p&&d) log("war",(d.name||"Building")+" in "+p.name+" was "+(reason||"destroyed")+".");
    }
  }
}
function captureBuildingsAt(pid, newOwner, oldOwner){
  ensureBuildings();
  for(const b of state.buildings.slice()){
    if(b.pid!==pid)continue;
    if(Math.random()<0.2){
      // wrecked in the fighting
      b.hp=0; b.on=false;
      continue;
    }
    b.owner=newOwner;
    if((b.level||1)>1 && Math.random()<0.4) b.level=b.level-1;
    b.hp=Math.max(12,Math.round((b.hp||80)*0.7));
    b.buildLeft=0; b.pendingLevel=0;
    if(b.kind==="wonder"){
      // wonder may be claimed
      const already=(state.buildings||[]).some(x=>x!==b&&x.owner===newOwner&&x.kind==="wonder");
      if(already){ b.kind="propaganda"; b.level=1; } // demote a second wonder
    }
    const p=provinces[pid], A=nations[newOwner], d=BUILDINGS[b.kind];
    if(A&&p&&d) log("cap",A.name+" captured a "+d.name+" in "+p.name+".");
  }
}

function runSpyMission(nid,silent){
  const n=nations[nid];
  if(!n)return false;
  ensureRes(n);
  if(readyKind(n,"spyhq")<=0){ if(!silent&&nid===state.player) feedback("You need a finished Spy HQ.","war",true); return false; }
  if((n._spyCD||0)>0){ if(!silent&&nid===state.player) feedback("Agents need "+n._spyCD+" more month(s).","war",true); return false; }
  if((n.money||0)<80){ if(!silent&&nid===state.player) feedback("Need 80 cr to fund a mission.","war",true); return false; }
  const foes=nations.filter(o=>o&&o.alive&&o.id!==nid && (atWar(nid,o.id)||((n.wars||[]).length?true:o.id!==state.player)));
  // prefer a neighbor at war, else the richest living rival
  let t=null, best=-1;
  for(const o of nations){
    if(!o||!o.alive||o.id===nid)continue;
    const war=typeof atWar==="function"&&atWar(nid,o.id);
    const score=(o.money||0)+(war?4000:0);
    if(score>best){best=score;t=o;}
  }
  if(!t){ if(!silent&&nid===state.player) feedback("No useful target.","war",true); return false; }
  n.money-=80;
  n._spyCD=3;
  const steal=Math.round(20+Math.random()*30+8*readyKind(n,"spyhq"));
  const took=Math.min(t.money||0,steal);
  t.money=(t.money||0)-took;
  n.money+=took;
  t.stability=Math.max(15,(t.stability||70)-3-readyKind(n,"spyhq"));
  if(!silent){
    log("war",n.name+" ran a spy mission against "+t.name+".");
    if(nid===state.player) feedback("Mission complete: took "+fmt(took)+" cr from "+t.name+".","good",false);
  }
  renderBldPanel();
  return true;
}

function aiBuildCivics(n){
  if(!n||!n.alive||n.id===state.player)return;
  if(typeof mpIsHuman==="function"&&mpIsHuman(n.id))return;
  if((n.money||0)<280)return;
  ensureBuildings();
  const owned=nProvs(n.id);
  if(!owned.length)return;
  const have=(kind)=> (state.buildings||[]).filter(b=>b.owner===n.id&&b.kind===kind).length;
  const total=(state.buildings||[]).filter(b=>b.owner===n.id).length;
  const cap=Math.min(14, 2+Math.ceil(owned.length*0.5));
  if(total>=cap) return;
  const reserve=260;
  const tryKind=(kind,minMoney)=>{
    if((n.money||0)<(minMoney||buildingCost(kind))+reserve)return false;
    if(have(kind)>=(BUILDINGS[kind].cap||4))return false;
    const spots=owned.filter(p=>!canPlaceBuilding(n.id,p.id,kind));
    // canPlace returns null if OK — filter inverted
    const ok=owned.filter(p=>!canPlaceBuilding(n.id,p.id,kind));
    if(!ok.length)return false;
    // prefer capital, then terrain bonus
    ok.sort((a,b)=>{
      const ca=a.capital?2:0, cb=b.capital?2:0;
      return (cb+terrainResBonus(kind,b))-(ca+terrainResBonus(kind,a));
    });
    return !!placeBuilding(n.id,ok[0].id,kind,true);
  };
  // sensible order
  if(!have("farm") && tryKind("farm",220)) return;
  if(!have("mine") && tryKind("mine",300)) return;
  if(!have("oilwell") && tryKind("oilwell",340)) return;
  if(!have("factory") && tryKind("factory",420)) return;
  if(!have("lab") && tryKind("lab",420)) return;
  if((have("factory")+have("mine")+have("oilwell"))>=2 && !have("power") && tryKind("power",400)) return;
  if(!have("hospitalb") && (n.money||0)>700 && tryKind("hospitalb",320)) return;
  if(!have("bank") && (n.money||0)>900 && tryKind("bank",380)) return;
  if((n.wars||[]).length){
    if(!have("bunker") && tryKind("bunker",260)) return;
    const coasts=owned.filter(p=>p.coastal);
    if(coasts.length && !have("coastal") && tryKind("coastal",360)) return;
    if(!have("aa_bat") && tryKind("aa_bat",280)) return;
  }
  if(!have("propaganda") && (n.stability||70)<55 && tryKind("propaganda",200)) return;
  if(!have("wonder") && (n.money||0)>4200 && (state.tick||0)>24 && tryKind("wonder",2400)) return;
  // second copies later
  if((n.money||0)>1100){
    if(have("mine")<2 && tryKind("mine",300)) return;
    if(have("factory")<2 && tryKind("factory",420)) return;
    if(have("farm")<2 && tryKind("farm",220)) return;
  }
}

/* ----- 3D meshes ----- */
function addBuildingMeshes(){
  if(typeof UnitMesh==="undefined"||!UnitMesh._box)return;
  if(UnitMesh.meshes && UnitMesh.meshes.bld_factory) return;
  if(!UnitMesh.meshes) UnitMesh.meshes={};
  const box=UnitMesh._box.bind(UnitMesh);
  const make=UnitMesh._make.bind(UnitMesh);
  const add=(k,fn)=>{ UnitMesh.meshes[k]=make(fn); };
  add("bld_factory",t=>{
    box(-0.9,0,-0.5,0.9,0.55,0.5,t);
    box(-0.7,0.55,-0.35,0.2,0.85,0.35,t);
    box(0.45,0.55,0.05,0.65,1.55,0.25,t);
    box(0.42,1.55,0.08,0.68,1.7,0.22,t);
  });
  add("bld_mine",t=>{
    box(-0.7,0,-0.45,0.7,0.28,0.45,t);
    box(-0.08,0.28,-0.08,0.08,1.45,0.08,t);
    box(-0.55,1.15,-0.08,0.55,1.32,0.08,t);
    box(-0.5,0,-0.7,-0.1,0.35,-0.25,t);
    box(0.15,0,0.2,0.55,0.22,0.55,t);
  });
  add("bld_oilwell",t=>{
    box(-0.35,0,-0.35,0.35,0.2,0.35,t);
    box(-0.06,0.2,-0.06,0.06,1.7,0.06,t);
    box(-0.45,0.2,-0.06,-0.06,1.35,0.06,t);
    box(0.06,0.2,-0.06,0.45,1.35,0.06,t);
    box(-0.5,1.2,-0.5,0.5,1.32,0.5,t);
  });
  add("bld_power",t=>{
    box(-0.85,0,-0.4,0.2,0.5,0.4,t);
    box(0.15,0,-0.35,0.7,0.85,0.35,t);
    box(0.22,0.85,-0.28,0.63,1.35,0.28,t);
    box(-0.75,0.5,-0.15,-0.45,1.15,0.15,t);
  });
  add("bld_farm",t=>{
    box(-0.7,0,-0.4,0.4,0.5,0.4,t);
    box(-0.8,0.5,-0.45,0.5,0.85,0.45,t);
    box(0.5,0,-0.2,0.75,0.95,0.2,t);
    box(-0.2,0,0.45,0.25,0.22,0.75,t);
  });
  add("bld_bank",t=>{
    box(-0.7,0,-0.4,0.7,0.7,0.4,t);
    box(-0.8,0.7,-0.45,0.8,0.85,0.45,t);
    box(-0.6,0,-0.48,-0.48,0.7,-0.4,t);
    box(-0.1,0,-0.48,0.1,0.7,-0.4,t);
    box(0.48,0,-0.48,0.6,0.7,-0.4,t);
  });
  add("bld_market",t=>{
    box(-0.8,0,-0.35,0.8,0.35,0.35,t);
    box(-0.85,0.35,-0.4,0.0,0.55,0.4,t);
    box(0.05,0.35,-0.4,0.85,0.6,0.4,t);
    box(-0.5,0,0.35,-0.15,0.4,0.55,t);
  });
  add("bld_lab",t=>{
    box(-0.65,0,-0.45,0.65,0.5,0.45,t);
    box(0.15,0.5,-0.15,0.55,0.85,0.25,t);
    box(-0.15,0.55,-0.15,0.15,0.7,0.15,t);
    box(-0.55,0.5,0.1,-0.25,0.95,0.35,t);
  });
  add("bld_uni",t=>{
    box(-0.75,0,-0.5,0.75,0.55,0.5,t);
    box(-0.2,0.55,-0.2,0.2,1.45,0.2,t);
    box(-0.28,1.45,-0.28,0.28,1.6,0.28,t);
    box(-0.7,0.55,-0.15,-0.4,0.95,0.15,t);
  });
  add("bld_hospitalb",t=>{
    box(-0.7,0,-0.5,0.7,0.6,0.5,t);
    box(-0.15,0.6,-0.08,0.15,0.85,0.08,t);
    box(-0.08,0.6,-0.22,0.08,0.85,0.22,t);
    box(0.35,0.2,0.5,0.6,0.45,0.7,t);
  });
  add("bld_bunker",t=>{
    box(-0.85,0,-0.55,0.85,0.28,0.55,t);
    box(-0.55,0.28,-0.3,0.55,0.48,0.3,t);
    box(-0.2,0.48,-0.15,0.2,0.62,0.15,t);
  });
  add("bld_aa_bat",t=>{
    box(-0.55,0,-0.45,0.55,0.16,0.45,t);
    box(-0.12,0.16,-0.12,0.12,0.4,0.12,t);
    box(-0.08,0.3,-0.08,0.08,1.15,0.08,t);
    box(-0.45,0.05,-0.15,-0.2,0.28,0.15,t);
  });
  add("bld_coastal",t=>{
    box(-0.6,0,-0.4,0.6,0.28,0.4,t);
    box(-0.2,0.28,-0.18,0.35,0.55,0.18,t);
    box(0.2,0.4,-0.1,1.35,0.55,0.1,t);
  });
  add("bld_radar_stn",t=>{
    box(-0.45,0,-0.35,0.45,0.25,0.35,t);
    box(-0.07,0.25,-0.07,0.07,1.05,0.07,t);
    box(-0.45,0.85,-0.08,0.45,0.95,0.55,t);
    box(-0.4,0.7,0.35,0.4,1.1,0.5,t);
  });
  add("bld_silo",t=>{
    box(-0.35,0,-0.35,0.35,1.35,0.35,t);
    box(-0.22,1.35,-0.22,0.22,1.55,0.22,t);
    box(-0.7,0,-0.25,-0.4,0.45,0.25,t);
  });
  add("bld_airfieldb",t=>{
    box(-1.2,0,-0.15,1.2,0.08,0.15,t);
    box(-0.7,0,0.25,0.1,0.45,0.7,t);
    box(-0.6,0.45,0.3,0.0,0.65,0.65,t);
    box(0.4,0,-0.55,0.85,0.28,-0.2,t);
  });
  add("bld_spyhq",t=>{
    box(-0.5,0,-0.4,0.5,0.6,0.4,t);
    box(-0.15,0.6,-0.15,0.15,0.95,0.15,t);
    box(0.2,0.35,0.4,0.4,0.7,0.55,t);
  });
  add("bld_propaganda",t=>{
    box(-0.45,0,-0.35,0.45,0.4,0.35,t);
    box(-0.08,0.4,-0.08,0.08,1.5,0.08,t);
    box(-0.35,1.15,-0.05,0.35,1.28,0.05,t);
    box(-0.05,1.5,-0.2,0.05,1.7,0.2,t);
  });
  add("bld_wonder",t=>{
    box(-0.85,0,-0.85,0.85,0.2,0.85,t);
    box(-0.55,0.2,-0.55,0.55,0.45,0.55,t);
    box(-0.28,0.45,-0.28,0.28,1.55,0.28,t);
    box(-0.12,1.55,-0.12,0.12,1.85,0.12,t);
    box(-0.2,1.85,-0.2,0.2,1.95,0.2,t);
  });
}
function uploadBldgMeshesToGL(){
  if(typeof UnitGL==="undefined"||!UnitGL.ok||!UnitGL.gl||!UnitMesh||!UnitMesh.meshes)return;
  const gl=UnitGL.gl;
  if(!UnitGL.meshes) UnitGL.meshes={};
  for(const k of Object.keys(UnitMesh.meshes)){
    if(UnitGL.meshes[k])continue;
    const src=UnitMesh.meshes[k];
    const ab=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,ab);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(src),gl.STATIC_DRAW);
    UnitGL.meshes[k]={buf:ab,n:src.length/6,stride:24};
  }
}
function bldgMeshOf(kind){ return "bld_"+(kind||"factory"); }
function baseWorldPos(b){
  if(b&&b.wx!=null&&b.wy!=null) return {x:b.wx,y:b.wy};
  const p=provinces[b.pid]; if(!p)return {x:0,y:0};
  return {x:p.cx+(b.kind==="nav"?14:-16), y:p.cy+(b.kind==="nav"?10:-16)};
}
function baseShift(b){
  const p=b&&provinces[b.pid]; if(!p||b.wx==null) return {dx:0,dy:0};
  return {dx:b.wx-(p.cx+(b.kind==="nav"?14:-16)), dy:b.wy-(p.cy+(b.kind==="nav"?10:-16))};
}
function bldgWorldPos(b){
  if(b&&b.wx!=null&&b.wy!=null) return {x:b.wx,y:b.wy};
  const p=provinces[b.pid]; if(!p)return {x:0,y:0};
  const slot=(b.id*17+((b.kind||"").length*9))%8;
  const ang=slot*(Math.PI/4)+0.3;
  const r=22+((b.id||0)%3)*10;
  return {x:p.cx+Math.cos(ang)*r, y:p.cy+Math.sin(ang)*r};
}
function collectBuildingFigures(now){
  const out=[];
  state._bldHits=[];
  if(!state.buildings)return out;
  const figS=(typeof figureScale==="function"?figureScale():1)*1.35;
  const showAll=typeof combatShowUnits==="function"?combatShowUnits():true;
  const t=(now||performance.now())/1000;
  for(const b of state.buildings){
    ensureBldg(b);
    const p=provinces[b.pid]; if(!p)continue;
    if(!showAll && b.owner!==state.player) continue;
    const w=bldgWorldPos(b);
    const scr=typeof scrOf==="function"?scrOf(w.x,w.y):{x:w.x,y:w.y,vis:true};
    if(!scr||!scr.vis)continue;
    if(scr.x<-50||scr.y<-50||scr.x>view.cssW+50||scr.y>view.cssH+50)continue;
    const nat=nations[b.owner];
    const col=nat?(typeof displayColor==="function"?displayColor(nat):nat.color):"#888";
    const typ=bldgMeshOf(b.kind);
    const scl=16.5*figS*(b.kind==="wonder"?1.35:b.kind==="silo"||b.kind==="uni"?1.15:1);
    const ghost=(b.buildLeft||0)>0 || b.on===false || (b.hp||0)<=0;
    const bob=b.kind==="radar_stn"?Math.sin(t*1.6+b.id)*0.08:0;
    const rot=b.kind==="radar_stn"?t*0.4:(b.kind==="oilwell"?0.05:0);
    out.push({typ,x:scr.x,y:scr.y,z:0,scl,rot,bob,col,ghost,bld:b.id});
    const rad=18*figS;
    state._bldHits.push({bid:b.id,x:scr.x-rad,y:scr.y-rad*1.6,w:rad*2,h:rad*2.2});
  }
  return out;
}
function hitBuilding(sx,sy){
  const hits=state._bldHits||[];
  for(let i=hits.length-1;i>=0;i--){
    const h=hits[i];
    if(sx>=h.x&&sx<=h.x+h.w&&sy>=h.y&&sy<=h.y+h.h) return h.bid;
  }
  return -1;
}

function selectBuilding(id){
  state.selectedBld=id;
  state.selectedUnits=[];
  state.moveMode=false;
  renderBldPanel();
  if(typeof renderActionBar==="function") renderActionBar();
  if(typeof renderArmyUI==="function") renderArmyUI();
}

function renderBldPanel(){
  let el=$("bldPanel");
  if(!el){
    el=document.createElement("div");
    el.id="bldPanel";
    const wrap=$("mapwrap"); if(!wrap)return;
    wrap.appendChild(el);
  }
  const b=state.selectedBld!=null?buildingById(state.selectedBld):null;
  if(state.phase!=="play"||!b){ el.style.display="none"; return; }
  const d=BUILDINGS[b.kind]||{name:b.kind,emoji:"🏠"};
  const p=provinces[b.pid];
  const mine=b.owner===state.player;
  const hp=Math.max(0,Math.min(1,(b.hp||0)/(b.maxHp||1)));
  const busy=(b.buildLeft||0)>0?(b.pendingLevel?("Upgrading to L"+b.pendingLevel+" — "+b.buildLeft+" mo"):("Building — "+b.buildLeft+" mo left")):(b.on===false||b.hp<=0?"Offline":"Operating");
  const up=Math.round(bldgUpkeepOf(b));
  const next=Math.min(3,(b.level||1)+1);
  const upCost=buildingCost(b.kind,next);
  const miss=Math.max(0,(b.maxHp||1)-(b.hp||0));
  const fixCost=Math.max(8,Math.round((d.cost||200)*0.4*(miss/(b.maxHp||1))));
  const acts=mine?`<div class="bldacts">
      <button class="btn" id="bldUp" ${(b.level>=3||(b.buildLeft||0)>0||!b.hp)?"disabled":""}>Upgrade L${next} · ${fmt(upCost)}</button>
      <button class="btn" id="bldFix" ${miss<=0?"disabled":""}>Repair · ${fmt(fixCost)}</button>
      <button class="btn" id="bldOn">${b.on===false?"Turn on":"Turn off"}</button>
      <button class="btn danger" id="bldRaz">${state._razAsk===b.id?"Confirm raze":"Demolish"}</button>
      ${b.kind==="spyhq"&&bldgReady(b)?`<button class="btn gold" id="bldSpy">Spy mission · 80 cr</button>`:""}
    </div>`:`<div class="small">Owned by ${(nations[b.owner]&&nations[b.owner].name)||"another nation"}.</div>`;
  el.style.display="block";
  el.innerHTML=`<div class="selrow"><span style="font-size:18px">${d.emoji||""}</span><b>${d.name}</b><span class="selhpt">L${b.level||1}</span></div>
    <div class="small">${p?p.name:""} · ${busy}</div>
    <div class="selrow"><div class="selhp"><i style="width:${hp*100}%;background:${hp<0.35?"#e25b4a":hp<0.7?"#e2b14a":"#7dce7a"}"></i></div><span class="selhpt">${Math.round(hp*100)}%</span></div>
    <div class="small">${bldgEffectText(b.kind,b.level)} · upkeep ${fmt(up)} cr / mo</div>
    ${acts}`;
  const $=id=>document.getElementById(id); // local shadow? NO - don't shadow $
}
// The $ shadow above would break the rest of the IIFE if it leaked — renderBldPanel ends
// before any inner function named $. Bind buttons after innerHTML without redefining $.
function bindBldPanel(){
  const up=document.getElementById("bldUp");
  if(up) up.onclick=()=>upgradeBuilding(state.selectedBld);
  const fx=document.getElementById("bldFix");
  if(fx) fx.onclick=()=>repairBuilding(state.selectedBld);
  const on=document.getElementById("bldOn");
  if(on) on.onclick=()=>toggleBuilding(state.selectedBld);
  const raz=document.getElementById("bldRaz");
  if(raz) raz.onclick=()=>{
    if(state._razAsk===state.selectedBld){ state._razAsk=null; demolishBuilding(state.selectedBld); }
    else { state._razAsk=state.selectedBld; renderBldPanel(); }
  };
  const spy=document.getElementById("bldSpy");
  if(spy) spy.onclick=()=>runSpyMission(state.player);
}

/* rewrite renderBldPanel cleanly without $ shadow — the first function already wrote HTML;
   hook bind at the end by replacing it now. */
renderBldPanel=function(){
  let el=document.getElementById("bldPanel");
  if(!el){
    el=document.createElement("div");
    el.id="bldPanel";
    const wrap=document.getElementById("mapwrap"); if(!wrap)return;
    wrap.appendChild(el);
  }
  const b=state.selectedBld!=null?buildingById(state.selectedBld):null;
  if(state.phase!=="play"||!b){ el.style.display="none"; return; }
  const d=BUILDINGS[b.kind]||{name:b.kind,emoji:"🏠"};
  const p=provinces[b.pid];
  const mine=b.owner===state.player;
  const hp=Math.max(0,Math.min(1,(b.hp||0)/(b.maxHp||1)));
  const busy=(b.buildLeft||0)>0?(b.pendingLevel?("Upgrading to L"+b.pendingLevel+" — "+b.buildLeft+" mo"):("Building — "+b.buildLeft+" mo left")):(b.on===false||(b.hp||0)<=0?"Offline":"Operating");
  const up=Math.round(bldgUpkeepOf(b));
  const next=Math.min(3,(b.level||1)+1);
  const upCost=buildingCost(b.kind,next);
  const miss=Math.max(0,(b.maxHp||1)-(b.hp||0));
  const fixCost=Math.max(8,Math.round((d.cost||200)*0.4*(miss/(b.maxHp||1))));
  const acts=mine?`<div class="bldacts">
      <button class="btn" id="bldUp" ${(b.level>=3||(b.buildLeft||0)>0||!b.hp)?"disabled":""}>Upgrade L${next} · ${fmt(upCost)}</button>
      <button class="btn" id="bldFix" ${miss<=0?"disabled":""}>Repair · ${fmt(fixCost)}</button>
      <button class="btn" id="bldOn">${b.on===false?"Turn on":"Turn off"}</button>
      <button class="btn danger" id="bldRaz">${state._razAsk===b.id?"Confirm raze":"Demolish"}</button>
      ${b.kind==="spyhq"&&bldgReady(b)?`<button class="btn gold" id="bldSpy">Spy mission · 80 cr</button>`:""}
    </div>`:`<div class="small">Owned by ${(nations[b.owner]&&nations[b.owner].name)||"another nation"}.</div>`;
  el.style.display="block";
  el.innerHTML=`<div class="selrow"><span style="font-size:18px">${d.emoji||""}</span><b>${escBld(d.name)}</b><span class="selhpt">L${b.level||1}</span></div>
    <div class="small">${p?escBld(p.name):""} · ${busy}</div>
    <div class="selrow"><div class="selhp"><i style="width:${hp*100}%;background:${hp<0.35?"#e25b4a":hp<0.7?"#e2b14a":"#7dce7a"}"></i></div><span class="selhpt">${Math.round(hp*100)}%</span></div>
    <div class="small">${escBld(bldgEffectText(b.kind,b.level))} · upkeep ${fmt(up)} cr / mo</div>
    ${acts}`;
  bindBldPanel();
};
function escBld(s){ return String(s||"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;"}[c])); }

function buildingShopHTML(n){
  ensureRes(n);
  const cards=Object.entries(BUILDINGS).map(([id,d])=>{
    const err=n?null: "—";
    return `<button class="shopcard shopdrag" data-dragbuild="${id}" title="${escBld(d.desc)}">
      <div class="ic">${d.emoji}</div><b>${escBld(d.name)}</b>
      <div class="meta go">${fmt(d.cost)} cr · ${d.time} mo<br>${escBld(d.desc)}</div>
    </button>`;
  }).join("");
  const owned=(state.buildings||[]).filter(b=>n&&b.owner===n.id);
  const list=owned.length?owned.map(b=>{
    const d=BUILDINGS[b.kind]||{};
    const p=provinces[b.pid];
    const st=(b.buildLeft||0)>0?("building "+b.buildLeft+" mo"):((b.hp||0)<=0||b.on===false?"offline":("L"+(b.level||1)));
    return `<div class="item"><span>${d.emoji||""} ${escBld(d.name)} · ${p?escBld(p.name):"?"}</span><span class="small">${st} · upkeep ${fmt(Math.round(bldgUpkeepOf(b)))}/mo</span></div>`;
  }).join(""):`<div class="empty">No civic buildings yet. Drag a card onto land you own.</div>`;
  return `<div class="st">Buildings — drag onto your land</div>
    <div class="small" style="margin-bottom:6px">Paid for with treasury money and a few months of work. Mines and oil wells supply steel and oil; tanks, planes, and ships spend those resources. Click a finished building on the map to upgrade, repair, shut it down, or demolish it.</div>
    <div class="shopgrid">${cards}</div>
    <div class="st">Your buildings</div>${list}`;
}

function installBuildingHUD(){
  if(!$("resHud")){
    const wrap=$("treasuryWrap");
    const chip=document.createElement("div");
    chip.className="chip";
    chip.id="resHud";
    chip.title="Steel and oil. Tanks, planes, and ships need both. Build mines and oil wells to produce more.";
    chip.textContent="Steel — · Oil —";
    if(wrap&&wrap.parentNode) wrap.parentNode.insertBefore(chip, wrap.nextSibling);
    else {
      const tl=$("tl"); if(tl) tl.appendChild(chip);
    }
  }
  if(!document.getElementById("bldStyle")){
    const st=document.createElement("style");
    st.id="bldStyle";
    st.textContent=`
#resHud{border-color:#6a5a38;color:#f0e2b8}
#resHud.warn{border-color:#a35a3a;color:#ffd0b0}
#bldPanel{position:absolute;right:12px;bottom:86px;z-index:8;width:min(260px,44vw);background:rgba(12,18,30,.95);border:1px solid var(--line);border-radius:12px;padding:10px;font-size:13px;box-shadow:0 8px 24px rgba(0,0,0,.4)}
#bldPanel .selrow{display:flex;align-items:center;gap:6px;margin:4px 0}
#bldPanel .selhp{flex:1;height:7px;background:rgba(0,0,0,.4);border-radius:4px;overflow:hidden}
#bldPanel .selhp i{display:block;height:100%;background:#7dce7a}
#bldPanel .selhpt{width:40px;text-align:right;color:#c9d6e8;font-size:11px}
#bldPanel .bldacts{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
#bldPanel .bldacts button{flex:1 1 110px;min-width:0;font-size:12px}
#bldPanel .btn.danger{border-color:#8a3a32;color:#ffd0c8}
`;
    document.head.appendChild(st);
  }
}

function installBuildingClicks(){
  const cv=typeof canvas!=="undefined"?canvas:document.getElementById("c");
  if(!cv||cv._bldCtrl)return;
  cv._bldCtrl=true;
  const pt=e=>{
    const r=cv.getBoundingClientRect();
    return {sx:e.clientX-r.left, sy:e.clientY-r.top};
  };
  cv.addEventListener("mousedown", e=>{
    if(state.phase!=="play"||state.player<0||e.button!==0)return;
    const {sx,sy}=pt(e);
    const bid=hitBuilding(sx,sy);
    if(bid>=0){
      state.boxSel=null;
      state._bldClick=bid;
    } else {
      state._bldClick=-1;
      if(state.selectedBld!=null && !(state.selectedUnits||[]).length){
        /* leave selected until click handler clears */
      }
    }
  }, true);
  cv.addEventListener("click", e=>{
    if(state.phase!=="play"||state.player<0)return;
    const {sx,sy}=pt(e);
    const bid=state._bldClick>=0?state._bldClick:hitBuilding(sx,sy);
    state._bldClick=-1;
    if(bid>=0){
      const b=buildingById(bid);
      if(!b)return;
      if((state.selectedUnits||[]).length && b.owner!==state.player){
        // units already attack via province order; still show the panel
      }
      selectBuilding(bid);
      e.stopPropagation();
      return;
    }
    if(state.selectedBld!=null && !e.shiftKey){
      state.selectedBld=null;
      renderBldPanel();
    }
  }, true);
}

function installBuildings(){
  addBuildingMeshes();
  if(typeof UnitMesh!=="undefined"){
    const _init=UnitMesh.init.bind(UnitMesh);
    UnitMesh.init=function(){
      _init();
      addBuildingMeshes();
    };
  }
  uploadBldgMeshesToGL();
  if(typeof collectUnitFigures==="function"){
    const _cuf=collectUnitFigures;
    collectUnitFigures=function(now){
      const figs=_cuf(now)||[];
      return figs.concat(collectBuildingFigures(now));
    };
  } else {
    collectUnitFigures=function(now){ return collectBuildingFigures(now); };
  }
  // draw HP / selection ring for selected building
  if(typeof Unit3D!=="undefined" && Unit3D.drawAndHit){
    const _dh=Unit3D.drawAndHit.bind(Unit3D);
    Unit3D.drawAndHit=function(ctx,now){
      const hits=_dh(ctx,now);
      const b=state.selectedBld!=null?buildingById(state.selectedBld):null;
      if(b&&Unit3D.drawRing){
        const w=bldgWorldPos(b);
        const scr=typeof scrOf==="function"?scrOf(w.x,w.y):null;
        if(scr&&scr.vis){
          Unit3D.drawRing(ctx,scr.x,scr.y-8,20,"#f3e2a8",true);
          const hp=Math.max(0,Math.min(1,(b.hp||0)/(b.maxHp||1)));
          ctx.save();
          ctx.fillStyle="rgba(12,16,20,0.75)";
          ctx.fillRect(scr.x-14,scr.y-30,28,4);
          ctx.fillStyle=hp<0.35?"#e25b4a":hp<0.7?"#e2b14a":"#7dce7a";
          ctx.fillRect(scr.x-14,scr.y-30,28*hp,4);
          ctx.restore();
        }
      }
      return hits;
    };
  }

  const _gt=typeof gameTick==="function"?gameTick:null;
  if(_gt){
    gameTick=function(){
      _gt();
      tickResources();
      tickBuildingCare();
    };
  }
  const _ai=typeof tickAI==="function"?tickAI:null;
  if(_ai){
    tickAI=function(n){
      _ai(n);
      aiBuildCivics(n);
    };
  }

  const _buy=typeof buyUnit==="function"?buyUnit:null;
  if(_buy){
    buyUnit=function(n,type,pid,silent){
      if(n) ensureRes(n);
      const need=unitResCost(type);
      if(need.steel||need.oil){
        if((n.steel||0)<need.steel || (n.oil||0)<need.oil){
          if(n.id===state.player&&!silent){
            const def=typeof unitKind==="function"?unitKind(type):{name:type};
            feedback("Need "+need.steel+" steel and "+need.oil+" oil to raise "+(def&&def.name||type)+". Build mines and oil wells.","war",true);
          }
          return false;
        }
      }
      const ok=_buy(n,type,pid,silent);
      if(ok){
        n.steel=Math.max(0,(n.steel||0)-need.steel);
        n.oil=Math.max(0,(n.oil||0)-need.oil);
      }
      return ok;
    };
  }
  const _ship=typeof buyShip==="function"?buyShip:null;
  if(_ship){
    buyShip=function(n,type,silent){
      if(n) ensureRes(n);
      const need=unitResCost(type);
      if((n.steel||0)<need.steel || (n.oil||0)<need.oil){
        if(n.id===state.player&&!silent){
          const def=(typeof SHIP_TYPES!=="undefined"&&SHIP_TYPES[type])||{name:type};
          feedback("Need "+need.steel+" steel and "+need.oil+" oil to launch "+def.name+".","war",true);
        }
        return false;
      }
      const ok=_ship(n,type,silent);
      if(ok){
        n.steel=Math.max(0,(n.steel||0)-need.steel);
        n.oil=Math.max(0,(n.oil||0)-need.oil);
      }
      return ok;
    };
  }

  if(typeof baseSpeed==="function"){
    const _bs=baseSpeed;
    baseSpeed=function(b){
      let s=_bs(b);
      const n=b&&nations[b.owner];
      if(n){
        s*=(1+0.08*readyKind(n,"factory")+0.04*readyKind(n,"power"));
        if(b.kind!=="nav") s*=(1+0.12*readyKind(n,"airfieldb"));
      }
      return s;
    };
  }

  if(typeof tickManpower==="function"){
    const _tm=tickManpower;
    tickManpower=function(n,income){
      _tm(n,income);
      if(!n)return;
      const farm=readyKind(n,"farm");
      const hosp=readyKind(n,"hospitalb");
      if(farm||hosp){
        const extra=(n.pop||0)*0.00011*0.12*farm + (n.pop||0)*0.00003*hosp;
        const cap=(n.mpCap||n.manpower||0)*(1+0.06*farm+0.02*hosp);
        n.mpCap=cap;
        n.manpower=Math.min(cap,(n.manpower||0)+extra);
      }
    };
  }

  if(typeof taxIncomeMul==="function"){
    const _tax=taxIncomeMul;
    taxIncomeMul=function(n){
      let v=_tax(n);
      if(n) v*=(1+0.03*readyKind(n,"bank"));
      return v;
    };
  }
  if(typeof techMul==="function"){
    const _mul=techMul;
    techMul=function(n,key,def){
      let v=_mul(n,key,def);
      if(n&&key==="income"){
        const pwr=readyKind(n,"power");
        v*=(1+0.025*readyKind(n,"bank")+0.03*readyKind(n,"market")+0.05*readyKind(n,"wonder")+0.015*pwr);
        // factories already applied in the previous wrap; power slightly lifts them via this
      }
      if(n&&key==="trade"){
        v*=(1+0.06*readyKind(n,"market"));
      }
      return v;
    };
  }
  if(typeof previewLedger==="function"){
    const _pl=previewLedger;
    previewLedger=function(n){
      _pl(n);
      if(!n||!n.ledger)return;
      const up=nationBldgUpkeep(n.id);
      n.ledger.bldgUp=up;
      n.ledger.upkeep=(n.ledger.upkeep||0)+up;
      n.ledger.net=(n.ledger.net||0)-up;
    };
  }
  if(typeof refreshHUD==="function"){
    const _rh=refreshHUD;
    refreshHUD=function(){
      _rh();
      const el=$("resHud");
      const p=state.player>=0?nations[state.player]:null;
      if(!el)return;
      if(!p){ el.textContent="Steel — · Oil —"; return; }
      ensureRes(p);
      el.textContent="Steel "+Math.floor(p.steel||0)+" · Oil "+Math.floor(p.oil||0);
      el.classList.toggle("warn",(p.steel||0)<8||(p.oil||0)<6);
      const tip=$("econTip");
      if(tip&&p.ledger&&!tip.innerHTML.includes("Building upkeep")&&(p.ledger.bldgUp||0)){
        tip.innerHTML+=`<div class="r"><span>Building upkeep</span><span>−${fmt(Math.round(p.ledger.bldgUp))} cr</span></div>`;
      }
    };
  }
  if(typeof renderShop==="function"){
    const _rs=renderShop;
    renderShop=function(box){
      _rs(box);
      if(!box||state.player<0)return;
      const n=nations[state.player];
      if(!n)return;
      const head=box.querySelector(".head .sub");
      if(head && !/Steel/.test(head.textContent||"")){
        ensureRes(n);
        head.textContent+=" · Steel "+Math.floor(n.steel)+" · Oil "+Math.floor(n.oil);
      }
      const hold=document.createElement("div");
      hold.innerHTML=buildingShopHTML(n);
      box.appendChild(hold);
      if(typeof hookShopDrag==="function") hookShopDrag(box);
      // annotate unit cards with resource costs
      box.querySelectorAll("[data-buy], [data-type], .shopcard").forEach(el=>{
        const typ=el.dataset.buy||el.dataset.type||el.dataset.unit;
        if(!typ||BUILDINGS[typ])return;
        const need=unitResCost(typ);
        if(!need.steel&&!need.oil)return;
        const meta=el.querySelector(".meta")||el;
        if(meta && !/steel/.test(meta.textContent||"")){
          const span=document.createElement("div");
          span.className="meta";
          span.textContent=`${need.steel?need.steel+" steel":""}${need.steel&&need.oil?" · ":""}${need.oil?need.oil+" oil":""}`;
          meta.appendChild(span);
        }
      });
    };
  }

  if(typeof defModOf==="function"){
    const _df=defModOf;
    defModOf=function(p,sea){
      let m=_df(p,sea);
      if(p){
        let bunk=0;
        for(const b of (state.buildings||[])){
          if(b.pid===p.id&&b.kind==="bunker"&&bldgReady(b)) bunk+=bldgMul(b);
        }
        if(bunk) m*=1+0.18*bunk;
      }
      return m;
    };
  }
  if(typeof invasionOdds==="function"){
    const _io=invasionOdds;
    invasionOdds=function(att,def,pid){
      const r=_io(att,def,pid);
      let guns=0;
      for(const b of (state.buildings||[])){
        if(b.pid===pid&&b.kind==="coastal"&&bldgReady(b)) guns+=bldgMul(b);
      }
      if(guns&&r){
        r.score=(r.score||1)/(1+0.28*guns);
        r.pct=Math.max(5,Math.min(92,Math.round((r.pct||30)/(1+0.2*guns))));
        if(r.score<0.7)r.label="Desperate";
        else if(r.score<1.15)r.label="Poor";
      }
      return r;
    };
  }
  if(typeof damageBasesAt==="function"){
    const _db=damageBasesAt;
    damageBasesAt=function(pid,amt){
      _db(pid,amt);
      damageBuildingsAt(pid,amt,"bombed");
    };
  }
  if(typeof captureBasesAt==="function"){
    const _cb=captureBasesAt;
    captureBasesAt=function(pid,newOwner,oldOwner){
      _cb(pid,newOwner,oldOwner);
      captureBuildingsAt(pid,newOwner,oldOwner);
    };
  }
  if(typeof canBomb==="function"){
    const _cbm=canBomb;
    canBomb=function(attId,pid){
      const err=_cbm(attId,pid);
      // radar extends reach: if the only error is range, retry conceptually by allowing slightly farther
      if(err&&/range|far|reach|distance/i.test(err)){
        const n=nations[attId];
        if(n&&readyKind(n,"radar_stn")>=1) return null;
      }
      return err;
    };
  }
  if(typeof launchMissile==="function"){
    const _lm=launchMissile;
    launchMissile=function(attId,pid,silent){
      const n=nations[attId];
      const silos=n?readyKind(n,"silo"):0;
      const oldM=n&&n.money, oldCD=n&&n.missileCD;
      const ok=_lm(attId,pid,silent);
      if(ok&&silos&&n){
        // rebate part of the 90 cr cost and trim cooldown
        n.money=Math.min(oldM, (n.money||0)+Math.round(20*Math.min(2,silos)));
        if((n.missileCD||0)>0) n.missileCD=Math.max(1,(n.missileCD||3)-1);
      }
      return ok;
    };
  }

  const _snap=typeof snapshot==="function"?snapshot:null;
  if(_snap){
    snapshot=function(){
      const s=_snap();
      s.buildings=(state.buildings||[]).map(b=>({...b}));
      s.nextBldId=state.nextBldId||1;
      if(s.nations){
        s.nations.forEach((sn,i)=>{
          const n=nations[i];
          if(n){ sn.steel=n.steel||0; sn.oil=n.oil||0; sn.prestige=n.prestige||0; }
        });
      }
      return s;
    };
  }
  const _ap=typeof applySnap==="function"?applySnap:null;
  if(_ap){
    applySnap=function(s){
      const r=_ap(s);
      if(s&&s.nations){
        s.nations.forEach((sn,i)=>{
          if(!nations[i])return;
          if(sn.steel!=null) nations[i].steel=sn.steel;
          else ensureRes(nations[i]);
          if(sn.oil!=null) nations[i].oil=sn.oil;
          if(sn.prestige!=null) nations[i].prestige=sn.prestige;
        });
      } else {
        nations.forEach(ensureRes);
      }
      ensureBuildings();
      (state.buildings||[]).forEach(ensureBldg);
      return r;
    };
  }
  if(typeof newCampaign==="function"){
    const _nc=newCampaign;
    newCampaign=function(){
      const r=_nc.apply(this,arguments);
      nations.forEach(ensureRes);
      return r;
    };
  }

  installBuildingHUD();
  if(document.readyState==="loading") document.addEventListener("DOMContentLoaded",()=>{ installBuildingHUD(); installBuildingClicks(); });
  else installBuildingClicks();

  if(typeof refreshCExports==="function"){
    const _r=refreshCExports;
    refreshCExports=function(){
      _r();
      const C=window.CROWNFALL||(window.CROWNFALL={});
      C.placeBuilding=placeBuilding;
      C.canPlaceBuilding=canPlaceBuilding;
      C.upgradeBuilding=upgradeBuilding;
      C.repairBuilding=repairBuilding;
      C.demolishBuilding=demolishBuilding;
      C.toggleBuilding=toggleBuilding;
      C.hitBuilding=hitBuilding;
      C.buildingById=buildingById;
      C.BUILDINGS=BUILDINGS;
      C.unitResCost=unitResCost;
      C.ensureRes=ensureRes;
      C.runSpyMission=runSpyMission;
      C.selectBuilding=selectBuilding;
      C.collectBuildingFigures=collectBuildingFigures;
    };
    refreshCExports();
  }

  if(typeof TIPS!=="undefined"&&TIPS.push){
    TIPS.push("Drag factories, farms, mines, and oil wells from the Shop onto your land. Tanks, planes, and ships spend steel and oil — watch the meters next to the treasury.");
  }
}

installBuildings();

/* ===== Crownfall v1.3 — camera helpers + decluttered HUD ===== */
const HINTSEENKEY="crownfall-hints-v13";
const MINIKEY="crownfall-minimap";
const CLEANKEY="crownfall-cleanui";

function isTypingTarget(el){
  if(!el)return false;
  const tag=(el.tagName||"").toUpperCase();
  return tag==="INPUT"||tag==="TEXTAREA"||tag==="SELECT"||!!el.isContentEditable;
}
function screenToGlobeLonLat(sx,sy){
  if(typeof globe==="undefined"||!globe)return null;
  const {lon:l0,lat:b0,r}=globe;
  const {cssW:w,cssH:h}=view;
  if(!r)return null;
  const cx=w/2, cy=h/2+4;
  const x=(sx-cx)/r, y=(cy-sy)/r;
  const rho2=x*x+y*y;
  if(rho2>1.001)return null;
  const z=Math.sqrt(Math.max(0,1-rho2));
  const lam0=l0*Math.PI/180, phi0=b0*Math.PI/180;
  const sinp=Math.sin(phi0), cosp=Math.cos(phi0);
  const lat=Math.asin(Math.max(-1,Math.min(1, sinp*z + cosp*y)));
  const dlon=Math.atan2(x, z*cosp - y*sinp);
  return {lon:(lam0+dlon)*180/Math.PI, lat:lat*180/Math.PI};
}
function cameraWheel(e,sx,sy){
  if(state._camLock)return;
  const absX=Math.abs(e.deltaX||0), absY=Math.abs(e.deltaY||0);
  const pinch=!!(e.ctrlKey||e.metaKey);
  const trackPan=!pinch && (absX>absY*0.4 && absX>0.5 || (e.deltaMode===0 && absY<80 && absX<1 && absY>0 && !wheelLooksLikeMouse(e)));
  // mouse-wheel notches and ctrl-pinch zoom; pixel two-finger pans
  if(!pinch && wheelIsPan(e)){
    const k=1;
    if(typeof panBy==="function") panBy(-e.deltaX*k, -e.deltaY*k);
    return;
  }
  let factor;
  if(pinch && e.deltaMode===0){
    factor=Math.pow(1.0035, -e.deltaY);
    factor=Math.max(0.85, Math.min(1.18, factor));
  } else {
    factor=e.deltaY<0?1.12:1/1.12;
  }
  zoomToward(sx,sy,factor);
}
function wheelLooksLikeMouse(e){
  if(e.deltaMode!==0)return true;
  const y=Math.abs(e.deltaY||0);
  return y>=80 && Math.abs(e.deltaX||0)<1;
}
function wheelIsPan(e){
  if(e.ctrlKey||e.metaKey)return false;
  const absX=Math.abs(e.deltaX||0), absY=Math.abs(e.deltaY||0);
  if(absX>0.5 && absX>absY*0.35) return true;
  if(e.deltaMode===0 && !wheelLooksLikeMouse(e)) return true;
  return false;
}
function zoomToward(sx,sy,factor){
  if(state.globeOn && typeof globe!=="undefined"){
    const {cssW:w,cssH:h}=view;
    const minR=Math.min(w,h)*0.22, maxR=Math.min(w,h)*1.85;
    const stay=screenToGlobeLonLat(sx,sy);
    globe.tr=globe.r=Math.max(minR, Math.min(maxR, (globe.r||globeFit()||globe.r)*factor));
    if(stay && typeof globeLookAt==="function"){
      // ease the look-at toward the point under the cursor so zoom feels anchored
      const pull=factor>1?0.28:0.18;
      globe.lon=globe.tlon=globe.lon+(stay.lon-globe.lon)*pull;
      globe.lat=globe.tlat=Math.max(-80,Math.min(80, globe.lat+(stay.lat-globe.lat)*pull));
    }
    globe.dirty=true;
    return;
  }
  if(typeof zoomAt==="function") zoomAt(sx,sy,factor);
}
function centerOnCountry(nid){
  const id=nid!=null?nid:state.player;
  if(id==null||id<0)return;
  const cap=(typeof nProvs==="function"?nProvs(id):provinces.filter(p=>p.owner===id)).find(p=>p.capital)
    || (typeof nProvs==="function"?nProvs(id)[0]:provinces.find(p=>p.owner===id));
  if(!cap)return;
  if(state.globeOn && typeof globeLookAt==="function"){
    globeLookAt(cap.cx, cap.cy, false);
    const {cssW:w,cssH:h}=view;
    globe.tr=globe.r=Math.min(w,h)*0.82;
    globe.dirty=true;
    return;
  }
  if(typeof zoomToNation==="function") zoomToNation(id);
}

function loadUxPrefs(){
  try{
    const m=localStorage.getItem(MINIKEY);
    state.minimapOn=m==null?false:m!=="0";
    const c=localStorage.getItem(CLEANKEY);
    state.cleanUI=c==="1";
  }catch(e){ state.minimapOn=false; state.cleanUI=false; }
}
function saveUxPrefs(){
  try{
    localStorage.setItem(MINIKEY, state.minimapOn?"1":"0");
    localStorage.setItem(CLEANKEY, state.cleanUI?"1":"0");
  }catch(e){}
}
function hintSeen(id){
  try{
    const raw=JSON.parse(localStorage.getItem(HINTSEENKEY)||"{}");
    return !!raw[id];
  }catch(e){return false;}
}
function markHintSeen(id){
  try{
    const raw=JSON.parse(localStorage.getItem(HINTSEENKEY)||"{}");
    raw[id]=1;
    localStorage.setItem(HINTSEENKEY, JSON.stringify(raw));
  }catch(e){}
}

function applyCleanUI(){
  const on=!!state.cleanUI;
  const root=document.getElementById("app")||document.body;
  root.classList.toggle("cleanUI", on);
  const dock=document.getElementById("dock");
  if(dock) dock.style.display=on?"none":"";
  const mini=document.getElementById("mini");
  if(mini){
    const show=!on && !!state.minimapOn && (state.phase==="play"||state.phase==="pick");
    mini.style.display=show?"block":"none";
    mini.style.pointerEvents=show?"auto":"none";
  }
  ["tr","panel","actionBar","minimapHint","tutor","unBanner","moveHint","pickHint","selPanel","bldPanel"].forEach(id=>{
    const el=document.getElementById(id);
    if(!el)return;
    if(on){
      if(id==="actionBar"||id==="selPanel"||id==="bldPanel"||id==="moveHint"||id==="pickHint"||id==="tutor"||id==="unBanner"||id==="minimapHint"){
        el.dataset._cleanWas=el.style.display||"";
        el.style.display="none";
      }
    }
  });
  if(on){
    const panel=document.getElementById("panel");
    if(panel){ panel.dataset._cleanWas=panel.style.display||""; panel.style.display="none"; }
    const tr=document.getElementById("tr");
    if(tr){ tr.dataset._cleanWas=tr.style.display||""; tr.style.display="none"; }
  } else {
    const panel=document.getElementById("panel");
    if(panel && panel.dataset._cleanWas!=null){ panel.style.display=panel.dataset._cleanWas||""; delete panel.dataset._cleanWas; }
    const tr=document.getElementById("tr");
    if(tr && tr.dataset._cleanWas!=null){ tr.style.display=tr.dataset._cleanWas||""; delete tr.dataset._cleanWas; }
    if(typeof renderActionBar==="function") renderActionBar();
    if(typeof renderArmyUI==="function") renderArmyUI();
    syncMinimap();
  }
  const btn=document.getElementById("dockClean");
  if(btn) btn.classList.toggle("on", on);
  const top=document.getElementById("bClean");
  if(top) top.classList.toggle("on", on);
}
function toggleCleanUI(force){
  state.cleanUI=force==null?!state.cleanUI:!!force;
  saveUxPrefs();
  applyCleanUI();
}
function syncMinimap(){
  const mini=document.getElementById("mini");
  if(!mini)return;
  const show=!state.cleanUI && !!state.minimapOn && state.phase!=="title";
  mini.style.display=show?"block":"none";
  mini.style.pointerEvents=show?"auto":"none";
  const b=document.getElementById("dockMini");
  if(b) b.classList.toggle("on", !!state.minimapOn);
}
function toggleMinimap(force){
  state.minimapOn=force==null?!state.minimapOn:!!force;
  saveUxPrefs();
  syncMinimap();
}

function installDock(){
  if(document.getElementById("dock")) return;
  const wrap=document.getElementById("mapwrap"); if(!wrap)return;
  const dock=document.createElement("div");
  dock.id="dock";
  dock.className="collapsed";
  dock.innerHTML=`
    <div class="dockicons" role="toolbar" aria-label="Map tools">
      <button type="button" id="dockToggle" title="Show or hide the tool tray">☰</button>
      <button type="button" id="dockBuild" title="Build">★</button>
      <button type="button" id="dockMini" title="Minimap (M)">▣</button>
      <button type="button" id="dockCenter" title="Center on your country (Home)">⌂</button>
      <button type="button" id="dockClean" title="Clean screen (U or Tab)">⛶</button>
    </div>
    <div class="dockbody" id="dockBody"></div>`;
  wrap.appendChild(dock);
  const fillBuild=()=>{
    const body=document.getElementById("dockBody"); if(!body)return;
    const mil=typeof baseFoundCost==="function"?baseFoundCost("mil"):400;
    const nav=typeof baseFoundCost==="function"?baseFoundCost("nav"):550;
    const bld=typeof BUILDINGS!=="undefined"?Object.entries(BUILDINGS).slice(0,8):[];
    const more=typeof BUILDINGS!=="undefined"&&Object.keys(BUILDINGS).length>8
      ?`<div class="small" style="margin:4px 0 0">More buildings are in the Shop tab.</div>`:"";
    const cards=[
      `<button class="shopcard shopdrag" data-dragbuild="mil"><div class="ic">★</div><b>Military Base</b><div class="meta go">${typeof fmt==="function"?fmt(mil):mil} cr · drag onto the map</div></button>`,
      `<button class="shopcard shopdrag" data-dragbuild="nav"><div class="ic">⚓</div><b>Naval Base</b><div class="meta go">${typeof fmt==="function"?fmt(nav):nav} cr · coastal only</div></button>`
    ].concat(bld.map(([id,d])=>`<button class="shopcard shopdrag" data-dragbuild="${id}"><div class="ic">${d.emoji||""}</div><b>${d.name}</b><div class="meta go">${typeof fmt==="function"?fmt(d.cost):d.cost} cr · ${d.time} mo</div></button>`));
    body.innerHTML=`<div class="small">Drag a card onto land you own. Hover or click ☰ to keep this tray open.</div><div class="shopgrid dockgrid">${cards.join("")}</div>${more}`;
    if(typeof hookShopDrag==="function") hookShopDrag(body);
  };
  const setOpen=on=>{
    dock.classList.toggle("collapsed", !on);
    dock.classList.toggle("open", !!on);
    state._dockOpen=!!on;
    if(on) fillBuild();
  };
  document.getElementById("dockToggle").onclick=e=>{ e.stopPropagation(); setOpen(!dock.classList.contains("open")); };
  document.getElementById("dockBuild").onclick=e=>{ e.stopPropagation(); setOpen(true); fillBuild(); };
  document.getElementById("dockMini").onclick=e=>{ e.stopPropagation(); toggleMinimap(); };
  document.getElementById("dockCenter").onclick=e=>{ e.stopPropagation(); centerOnCountry(); };
  document.getElementById("dockClean").onclick=e=>{ e.stopPropagation(); toggleCleanUI(); };
  dock.addEventListener("mouseenter", ()=>{ if(!state._dockPinned) setOpen(true); });
  dock.addEventListener("mouseleave", ()=>{ if(!state._dockPinned && !state.buildDrag) setOpen(false); });
  // clicking ☰ twice pins? first click opens; we'll treat open class as enough
  fillBuild();
  // Home / Clean live in the bottom dock and on the keyboard so the top bar stays compact.
}

function installUxStyle(){
  if(document.getElementById("uxStyle"))return;
  const st=document.createElement("style");
  st.id="uxStyle";
  st.textContent=`
#toast{top:118px;left:50%;right:auto;bottom:auto;transform:translateX(-50%);align-items:center;max-width:min(380px,60%);max-height:none;z-index:9;pointer-events:none}
#toast .toast{pointer-events:auto;padding:6px 10px;font-size:12px;max-width:100%}
#mini{width:140px;height:72px;left:auto;right:10px;bottom:10px;z-index:5}
#minimapHint, #tutor{pointer-events:none}
#minimapHint{left:auto;right:10px;bottom:86px;max-width:200px;text-align:right}
#actionBar{bottom:10px;padding:6px 8px;gap:6px;max-width:min(560px,90%);border-radius:10px}
#actionBar .who{font-size:12px}
#actionBar button, #actionBar .btn{font-size:12px;padding:4px 8px}
#moveHint,#pickHint{padding:6px 12px;font:600 13px/1.3 system-ui;bottom:auto;top:58px;max-width:min(420px,80vw)}
#moveHint{top:auto;bottom:58px}
#dock{position:absolute;left:10px;bottom:10px;z-index:6;pointer-events:none;display:flex;flex-direction:column-reverse;align-items:flex-start;gap:6px;max-width:min(420px,56vw)}
#dock .dockicons, #dock .dockbody{pointer-events:auto}
#dock .dockicons{display:flex;gap:4px;background:rgba(10,16,28,.92);border:1px solid var(--line);border-radius:12px;padding:4px;box-shadow:var(--shadow)}
#dock .dockicons button{width:32px;height:28px;border:0;border-radius:8px;background:transparent;color:var(--text);cursor:pointer;font-size:14px}
#dock .dockicons button:hover, #dock .dockicons button.on{background:rgba(255,255,255,.1)}
#dock .dockbody{display:none;background:rgba(10,16,28,.95);border:1px solid var(--line);border-radius:12px;padding:8px;box-shadow:var(--shadow);max-height:min(280px,46vh);overflow:auto}
#dock.open .dockbody, #dock:hover .dockbody{display:block}
#dock .dockgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:6px;margin-top:6px}
#dock .shopcard{padding:6px;font-size:11px}
#app.cleanUI #tr, #app.cleanUI #panel, #app.cleanUI #dock, #app.cleanUI #mini,
#app.cleanUI #actionBar, #app.cleanUI #minimapHint, #app.cleanUI #tutor,
#app.cleanUI #unBanner, #app.cleanUI #moveHint, #app.cleanUI #pickHint,
#app.cleanUI #selPanel, #app.cleanUI #bldPanel, #app.cleanUI #toast {display:none !important}
#app.cleanUI #mapwrap{cursor:grab}
.camHint{position:absolute;left:50%;top:52px;transform:translateX(-50%);z-index:7;background:rgba(12,18,30,.94);border:1px solid #d8c07a;color:#f3e2a8;border-radius:10px;padding:6px 12px;font:600 12px/1.35 system-ui;text-align:center;pointer-events:none;max-width:min(520px,80vw);box-shadow:0 8px 20px rgba(0,0,0,.35)}
`;
  document.head.appendChild(st);
}

function showOnceHint(id, text, ms){
  if(hintSeen(id)) return;
  const wrap=document.getElementById("mapwrap"); if(!wrap)return;
  let el=document.getElementById("camHint");
  if(!el){ el=document.createElement("div"); el.id="camHint"; el.className="camHint"; wrap.appendChild(el); }
  el.textContent=text;
  el.style.display="block";
  markHintSeen(id);
  setTimeout(()=>{ if(el&&el.parentNode) el.remove(); }, ms||6000);
}

function installUx(){
  loadUxPrefs();
  installUxStyle();
  installDock();
  applyCleanUI();
  syncMinimap();

  // Toasts: top-center, max 2, 3 seconds, still respect notify/feedback filters
  if(typeof toast==="function"){
    const _toast=toast;
    toast=function(text,kind){
      const b=document.getElementById("toast");
      if(b){ while(b.children.length>=2) b.firstChild.remove(); }
      _toast(text,kind);
      if(b){
        const last=b.lastElementChild;
        if(last){
          // shorten the original 4.5s timer by removing and adding a 3s one
          const gone=()=>{ if(last.parentNode) last.remove(); };
          setTimeout(gone, 3000);
        }
        while(b.children.length>2) b.firstChild.remove();
      }
    };
  }

  // Action bar only when units (or a building) are selected, and compact
  if(typeof renderActionBar==="function"){
    const _rab=renderActionBar;
    renderActionBar=function(){
      if(state.cleanUI){
        const bar=document.getElementById("actionBar");
        if(bar){ bar.style.display="none"; bar.innerHTML=""; }
        return;
      }
      const hasUnits=(state.selectedUnits||[]).length>0;
      const hasBld=state.selectedBld!=null;
      if(state.phase==="play" && !hasUnits && !hasBld){
        const bar=document.getElementById("actionBar");
        if(bar){ bar.style.display="none"; bar.innerHTML=""; }
        return;
      }
      _rab();
      const bar=document.getElementById("actionBar");
      if(bar && !hasUnits && !hasBld){ bar.style.display="none"; bar.innerHTML=""; }
    };
  }

  // Hints: show once, then gone
  if(typeof renderMoveHint==="function"){
    const _rm=renderMoveHint;
    renderMoveHint=function(){
      if(hintSeen("move") || state.cleanUI){
        const el=document.getElementById("moveHint");
        if(el) el.style.display="none";
        return;
      }
      _rm();
      const el=document.getElementById("moveHint");
      if(el && el.style.display!=="none"){
        // after the first time it actually appears, remember it and fade later
        setTimeout(()=>{ markHintSeen("move"); if(el) el.style.display="none"; }, 7000);
      }
    };
  }
  const mh=document.getElementById("minimapHint");
  if(mh){
    mh.style.pointerEvents="none";
    if(hintSeen("minihelp")) mh.style.display="none";
    else setTimeout(()=>{ markHintSeen("minihelp"); mh.style.display="none"; }, 8000);
  }

  // Center-on-country also works on the globe
  if(typeof zoomToNation==="function"){
    const _zn=zoomToNation;
    zoomToNation=function(id){
      if(state.globeOn){ centerOnCountry(id); return; }
      _zn(id);
    };
  }

  // Help keys
  if(typeof HELP_KEYS!=="undefined" && Array.isArray(HELP_KEYS)){
    const upd={
      "S":"Pan down (Ctrl+S saves)",
      "M":"Toggle minimap",
      "Drag a box":"Shift-drag, or drag starting on your troops, to select",
      "Middle-drag, WASD, arrows":"Pan: left-drag empty ground, WASD/arrows, middle-drag, or right-drag",
      "Edge of the screen":"Edge scroll (off by default — turn on in Settings / Help)",
      "Ctrl+S":"Save"
    };
    for(const row of HELP_KEYS){ if(upd[row[0]]) row[1]=upd[row[0]]; }
    const extras=[
      ["Home","Center on your country"],
      ["U or Tab","Clean screen (hide UI)"],
      ["M","Minimap on/off"],
      ["Scroll wheel","Zoom toward the cursor"],
      ["Two-finger trackpad","Pan the map"]
    ];
    extras.forEach(x=>{ if(!HELP_KEYS.some(k=>k[0]===x[0])) HELP_KEYS.push(x); });
  }

  window.addEventListener("keydown", e=>{
    if(isTypingTarget(e.target)) return;
    const k=e.key, code=e.code||"";
    if((k==="Tab"||k==="u"||k==="U") && state.phase!=="title"){
      e.preventDefault();
      toggleCleanUI();
      return;
    }
    if((k==="m"||k==="M") && !e.ctrlKey && !e.metaKey){
      e.preventDefault();
      e.stopPropagation();
      toggleMinimap();
      return;
    }
    if(k==="Home"||code==="Home"){
      e.preventDefault();
      centerOnCountry();
    }
  }, true);

  // First-play camera hint, once
  const bootHint=()=>{
    if(state.phase==="play" && !hintSeen("camera")){
      showOnceHint("camera","Drag empty ground to pan · Shift-drag to box-select · WASD or arrows · scroll to zoom · Home centers on you", 7000);
    }
  };
  if(typeof startAs==="function"){
    const _sa=startAs;
    startAs=function(id){
      const r=_sa(id);
      setTimeout(bootHint, 500);
      syncMinimap();
      return r;
    };
  }

  if(typeof refreshCExports==="function"){
    const _r=refreshCExports;
    refreshCExports=function(){
      _r();
      const C=window.CROWNFALL||(window.CROWNFALL={});
      C.centerOnCountry=centerOnCountry;
      C.toggleCleanUI=toggleCleanUI;
      C.toggleMinimap=toggleMinimap;
      C.zoomToward=zoomToward;
      C.cameraWheel=cameraWheel;
      C.panBy=typeof panBy==="function"?panBy:C.panBy;
      if(typeof globe!=="undefined") C.globe=globe;
    };
    refreshCExports();
  }
}

if(typeof document!=="undefined"){
  if(document.readyState==="loading") document.addEventListener("DOMContentLoaded", installUx);
  else installUx();
}


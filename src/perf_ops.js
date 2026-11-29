/* ===== perf_ops (logic): cache enemy lists and port checks ===== */
(function(){
  let hc={t:-1,n:-1,arr:null,by:new Map()};
  hostileUnits=function(u){
    if(!u||u.str<=0)return [];
    const units=state.units||[];
    const now=performance.now();
    if(hc.arr!==units||hc.n!==units.length||now-hc.t>15){
      hc={t:now,n:units.length,arr:units,by:new Map()};
    }
    let list=hc.by.get(u.owner);
    if(!list){
      list=[];
      for(const o of units){
        if(!o||o.str<=0||o.owner===u.owner)continue;
        if(typeof atWar==="function"&&atWar(u.owner,o.owner))list.push(o);
      }
      hc.by.set(u.owner,list);
    }
    const out=[];
    for(const o of list)if(o.str>0&&o.id!==u.id)out.push(o);
    return out;
  };
  const _hasPort=hasPort; let pc={k:null,m:new Map()};
  hasPort=function(n){
    if(!n||!n.alive)return false;
    const k=state.tick+":"+(state.phase||"");
    if(pc.k!==k)pc={k,m:new Map()};
    if(pc.m.has(n.id))return pc.m.get(n.id);
    const r=_hasPort(n); pc.m.set(n.id,r); return r;
  };
})();


/* ===== Crownfall v1.3 — high-quality procedural 3D models ===== */
const HQ_STRIDE=12;

function hqC(c){
  if(Array.isArray(c)) return c;
  const s=String(c||"#888").replace("#","");
  const n=s.length===3?s[0]+s[0]+s[1]+s[1]+s[2]+s[2]:s;
  return [parseInt(n.slice(0,2),16)/255||0, parseInt(n.slice(2,4),16)/255||0, parseInt(n.slice(4,6),16)/255||0];
}
function HQMesh(){ this.t=[]; }
HQMesh.prototype.tri=function(ax,ay,az,bx,by,bz,cx,cy,cz,nx,ny,nz,col,acc,bone){
  const c=hqC(col), a=acc||0, b=bone||0;
  const nlen=Math.hypot(nx,ny,nz)||1; nx/=nlen; ny/=nlen; nz/=nlen;
  this.t.push(ax,ay,az,nx,ny,nz,c[0],c[1],c[2],a,b,0,
              bx,by,bz,nx,ny,nz,c[0],c[1],c[2],a,b,0,
              cx,cy,cz,nx,ny,nz,c[0],c[1],c[2],a,b,0);
  return this;
};
HQMesh.prototype.box=function(x0,y0,z0,x1,y1,z1,col,acc,bone){
  const f=[
    [x0,y0,z1, x1,y0,z1, x1,y1,z1, x0,y1,z1, 0,0,1],
    [x1,y0,z0, x0,y0,z0, x0,y1,z0, x1,y1,z0, 0,0,-1],
    [x0,y1,z1, x1,y1,z1, x1,y1,z0, x0,y1,z0, 0,1,0],
    [x0,y0,z0, x1,y0,z0, x1,y0,z1, x0,y0,z1, 0,-1,0],
    [x1,y0,z1, x1,y0,z0, x1,y1,z0, x1,y1,z1, 1,0,0],
    [x0,y0,z0, x0,y0,z1, x0,y1,z1, x0,y1,z0, -1,0,0]
  ];
  for(const q of f){
    const v=[[q[0],q[1],q[2]],[q[3],q[4],q[5]],[q[6],q[7],q[8]],[q[9],q[10],q[11]]];
    for(const idx of [0,1,2,0,2,3]){
      const p=v[idx];
      this.t.push(p[0],p[1],p[2], q[12],q[13],q[14], 0,0,0,0,0,0);
      const n=this.t.length;
      const c=hqC(col);
      this.t[n-6]=c[0]; this.t[n-5]=c[1]; this.t[n-4]=c[2];
      this.t[n-3]=acc||0; this.t[n-2]=bone||0; this.t[n-1]=0;
    }
  }
  return this;
};
HQMesh.prototype.cyl=function(x,y0,y1,z,r,segs,col,acc,bone,caps){
  segs=segs||8; if(caps==null) caps=true;
  for(let i=0;i<segs;i++){
    const a0=i/segs*Math.PI*2, a1=(i+1)/segs*Math.PI*2;
    const c0=Math.cos(a0), s0=Math.sin(a0), c1=Math.cos(a1), s1=Math.sin(a1);
    const x0=x+c0*r, z0=z+s0*r, x1=x+c1*r, z1=z+s1*r;
    const nx=c0+c1, nz=s0+s1;
    this.tri(x0,y0,z0, x1,y0,z1, x1,y1,z1, nx,0,nz, col,acc,bone);
    this.tri(x0,y0,z0, x1,y1,z1, x0,y1,z0, nx,0,nz, col,acc,bone);
    if(caps){
      this.tri(x,y1,z, x0,y1,z0, x1,y1,z1, 0,1,0, col,acc,bone);
      this.tri(x,y0,z, x1,y0,z1, x0,y0,z0, 0,-1,0, col,acc,bone);
    }
  }
  return this;
};
HQMesh.prototype.cone=function(x,y0,y1,z,r0,r1,segs,col,acc,bone){
  segs=segs||8;
  for(let i=0;i<segs;i++){
    const a0=i/segs*Math.PI*2, a1=(i+1)/segs*Math.PI*2;
    const c0=Math.cos(a0), s0=Math.sin(a0), c1=Math.cos(a1), s1=Math.sin(a1);
    this.tri(x+c0*r0,y0,z+s0*r0, x+c1*r0,y0,z+s1*r0, x+c1*r1,y1,z+s1*r1, c0+c1,0.2,s0+s1, col,acc,bone);
    this.tri(x+c0*r0,y0,z+s0*r0, x+c1*r1,y1,z+s1*r1, x+c0*r1,y1,z+s0*r1, c0+c1,0.2,s0+s1, col,acc,bone);
  }
  return this;
};
HQMesh.prototype.cylZ=function(x,y,z0,z1,r,segs,col,acc,bone){
  segs=segs||8;
  for(let i=0;i<segs;i++){
    const a0=i/segs*Math.PI*2, a1=(i+1)/segs*Math.PI*2;
    const c0=Math.cos(a0), s0=Math.sin(a0), c1=Math.cos(a1), s1=Math.sin(a1);
    const x0=x+c0*r, y0=y+s0*r, x1=x+c1*r, y1=y+s1*r;
    this.tri(x0,y0,z0, x1,y1,z0, x1,y1,z1, c0+c1,s0+s1,0, col,acc,bone);
    this.tri(x0,y0,z0, x1,y1,z1, x0,y0,z1, c0+c1,s0+s1,0, col,acc,bone);
  }
  return this;
};
HQMesh.prototype.cylX=function(x0,x1,y,z,r,segs,col,acc,bone){
  segs=segs||8;
  for(let i=0;i<segs;i++){
    const a0=i/segs*Math.PI*2, a1=(i+1)/segs*Math.PI*2;
    const c0=Math.cos(a0), s0=Math.sin(a0), c1=Math.cos(a1), s1=Math.sin(a1);
    const y0=y+c0*r, z0=z+s0*r, y1=y+c1*r, z1=z+s1*r;
    this.tri(x0,y0,z0, x0,y1,z1, x1,y1,z1, 0,c0+c1,s0+s1, col,acc,bone);
    this.tri(x0,y0,z0, x1,y1,z1, x1,y0,z0, 0,c0+c1,s0+s1, col,acc,bone);
  }
  return this;
};
HQMesh.prototype.data=function(){ return this.t; };

const PAL={
  skin:"#c4a07a", skinD:"#a88462",
  cloth:"#4f5840", clothD:"#3a4230", clothL:"#6a7354",
  khaki:"#6b6348", web:"#4a4030",
  helmet:"#2c3228", boot:"#1c1814",
  metal:"#6a6e72", metalD:"#2c3034", metalL:"#9aa0a6",
  gun:"#2a2e32", wood:"#5a3a22",
  glass:"#8ec0d4", white:"#ececec", red:"#c43a32",
  gold:"#d4b45a", concrete:"#8a8680", concreteD:"#5c5854",
  brick:"#8a4a3a", roof:"#5a2e28", earth:"#5a4a32",
  grass:"#4a6a38", sand:"#c2b289",
  sea:"#3a4a58", rust:"#8a5a3a"
};

function meshHuman(kind){
  const m=new HQMesh();
  const cloth=(kind==="medic")?PAL.white:(kind==="sf")?"#2a2e2a":(kind==="marine")?"#3d4a40":(kind==="para")?PAL.khaki:PAL.cloth;
  const prone=kind==="sniper";
  const B={legL:1,legR:2,armL:3,armR:4,head:5,wep:6,root:0};
  if(prone){
    // lying along -Z, head toward -Z
    m.box(-0.16,0.02,-0.55, 0.16,0.20,0.35, cloth,0.12,0);
    m.box(-0.12,0.16,0.28, 0.12,0.36,0.62, PAL.skin,0, B.head);
    m.cyl(0,0.18,0.42,0.55, 0.11,8, PAL.helmet,0.92, B.head);
    m.box(-0.05,0.10,-1.25, 0.05,0.18,0.50, PAL.gun,0, B.wep);
    m.box(-0.06,0.14,-0.10, 0.06,0.24,0.08, PAL.wood,0, B.wep);
    m.box(-0.22,0.00,0.20, -0.14,0.10,0.55, cloth,0.1, B.armL);
    m.box(0.14,0.00,0.05, 0.22,0.12,0.50, cloth,0.1, B.armR);
    return m.data();
  }
  // boots
  m.box(-0.16,0.00,-0.08, -0.04,0.10,0.12, PAL.boot,0,B.legL);
  m.box( 0.04,0.00,-0.08,  0.16,0.10,0.12, PAL.boot,0,B.legR);
  // lower / upper legs
  m.box(-0.155,0.10,-0.07, -0.045,0.50,0.08, cloth,0.08,B.legL);
  m.box( 0.045,0.10,-0.07,  0.155,0.50,0.08, cloth,0.08,B.legR);
  m.box(-0.16,0.50,-0.08, -0.04,0.90,0.09, cloth,0.10,B.legL);
  m.box( 0.04,0.50,-0.08,  0.16,0.90,0.09, cloth,0.10,B.legR);
  // pelvis + torso
  m.box(-0.18,0.86,-0.10, 0.18,1.08,0.12, cloth,0.15,0);
  m.box(-0.20,1.08,-0.11, 0.20,1.40,0.13, cloth,0.18,0);
  // webbing / nation chest tab
  m.box(-0.21,1.18,-0.12, -0.06,1.28,0.14, cloth,0.75,0);
  m.box( 0.06,1.18,-0.12,  0.21,1.28,0.14, cloth,0.75,0);
  if(kind==="medic"){
    m.box(-0.06,1.20,0.13, 0.06,1.36,0.16, PAL.red,0,0);
    m.box(-0.10,1.25,0.13, 0.10,1.31,0.16, PAL.red,0,0);
  }
  // neck + head
  m.cyl(0,1.40,1.50,0, 0.06,6, PAL.skin,0,B.head);
  m.cyl(0,1.50,1.72,0, 0.12,8, PAL.skin,0,B.head);
  // helmet (or beret for SF, cap for some)
  if(kind==="sf"){
    m.cyl(0,1.66,1.74,0, 0.13,8, "#1a2218",0.95,B.head);
    m.box(-0.14,1.66,-0.04, 0.02,1.76,0.14, "#1a2218",0.8,B.head);
  } else {
    m.cyl(0,1.62,1.76,0, 0.135,8, PAL.helmet,0.92,B.head);
    m.box(-0.14,1.62,-0.04, 0.14,1.68,0.16, PAL.helmet,0.55,B.head); // brim
    m.box(-0.04,1.64,0.12, 0.04,1.70,0.17, cloth,0.9,B.head); // nation flash
  }
  // upper arms
  m.box(-0.34,1.14,-0.07, -0.20,1.40,0.07, cloth,0.12,B.armL);
  m.box( 0.20,1.14,-0.07,  0.34,1.40,0.07, cloth,0.12,B.armR);
  // lower arms / hands
  m.box(-0.33,0.88,-0.06, -0.21,1.14,0.06, PAL.skin,0,B.armL);
  m.box( 0.21,0.88,-0.06,  0.33,1.14,0.06, PAL.skin,0,B.armR);
  m.box(-0.34,0.80,-0.05, -0.20,0.90,0.06, PAL.skin,0,B.armL);
  m.box( 0.20,0.80,-0.05,  0.34,0.90,0.06, PAL.skin,0,B.armR);
  // backpack
  if(kind==="para"){
    m.box(-0.16,1.10,-0.28, 0.16,1.42,-0.12, PAL.khaki,0.2,0);
    m.box(-0.28,1.20,-0.22, -0.16,1.55,-0.08, PAL.white,0,0); // packed chute
    m.box( 0.16,1.20,-0.22,  0.28,1.55,-0.08, PAL.white,0,0);
  } else if(kind==="eng"){
    m.box(-0.14,1.12,-0.26, 0.14,1.36,-0.12, PAL.web,0.1,0);
  } else if(kind!=="medic"){
    m.box(-0.14,1.14,-0.24, 0.14,1.38,-0.12, PAL.web,0.15,0);
  } else {
    m.box(-0.12,1.16,0.13, 0.12,1.34,0.26, PAL.white,0,0);
  }
  // weapon in right hand (around y=0.95, x=0.28)
  const wx=0.30, wy=0.98, wz=0.02;
  if(kind==="mg"){
    m.box(wx-0.04, wy-0.04, wz-0.55, wx+0.08, wy+0.08, wz+0.28, PAL.gun,0,B.wep);
    m.box(wx-0.06, wy-0.08, wz-0.10, wx+0.16, wy-0.02, wz+0.10, PAL.metalD,0,B.wep);
  } else if(kind==="at"){
    m.box(wx-0.06, wy-0.02, wz-0.15, wx+0.70, wy+0.10, wz+0.08, PAL.metalD,0,B.wep);
    m.cylX(wx+0.55, wx+0.85, wy+0.04, wz, 0.06, 6, PAL.metal,0,B.wep);
  } else if(kind==="eng"){
    m.box(wx-0.04, wy-0.08, wz-0.04, wx+0.22, wy+0.04, wz+0.04, PAL.metal,0,B.wep);
    m.box(wx+0.16, wy-0.10, wz-0.10, wx+0.22, wy+0.10, wz+0.10, PAL.metalL,0,B.wep);
  } else if(kind==="medic"){
    // nothing heavy; small satchel already
  } else {
    // rifle / carbine held across the body, barrel forward -Z a bit and +X
    m.box(wx-0.03, wy-0.03, wz-0.55, wx+0.04, wy+0.04, wz+0.22, PAL.gun,0,B.wep);
    m.box(wx-0.035, wy-0.02, wz-0.05, wx+0.045, wy+0.07, wz+0.12, PAL.wood,0,B.wep);
    m.box(wx-0.02, wy-0.01, wz-0.70, wx+0.03, wy+0.03, wz-0.55, PAL.metalD,0,B.wep);
  }
  if(kind==="marine"){
    m.box(-0.18,1.00,-0.12, 0.18,1.08,0.14, "#2a3a48",0.3,0);
  }
  return m.data();
}

/* v1.7 graphics: distinct land and air silhouettes, with clear nation-colored markings (acc=1 takes the nation color). */
const NATC="#888888";
function hqBeam(m,x0,y0,z0,x1,y1,z1,r,col,acc,bone){
  // square-section prism between two points, for angled barrels and struts
  const d=[x1-x0,y1-y0,z1-z0]; const L=Math.hypot(d[0],d[1],d[2])||1; d[0]/=L;d[1]/=L;d[2]/=L;
  let u=Math.abs(d[1])<0.9?[0,1,0]:[1,0,0];
  let a=[d[1]*u[2]-d[2]*u[1], d[2]*u[0]-d[0]*u[2], d[0]*u[1]-d[1]*u[0]]; let al=Math.hypot(...a); a=a.map(v=>v/al*r);
  let b=[d[1]*a[2]-d[2]*a[1], d[2]*a[0]-d[0]*a[2], d[0]*a[1]-d[1]*a[0]]; let bl=Math.hypot(...b); b=b.map(v=>v/bl*r);
  const P=(o,sa,sb)=>[o[0]+a[0]*sa+b[0]*sb,o[1]+a[1]*sa+b[1]*sb,o[2]+a[2]*sa+b[2]*sb];
  const s=[x0,y0,z0], e=[x1,y1,z1];
  const corners=[[1,1],[-1,1],[-1,-1],[1,-1]];
  for(let i=0;i<4;i++){
    const c0=corners[i], c1=corners[(i+1)%4];
    const p0=P(s,...c0), p1=P(s,...c1), p2=P(e,...c1), p3=P(e,...c0);
    const n=[a[0]*(c0[0]+c1[0])+b[0]*(c0[1]+c1[1]), a[1]*(c0[0]+c1[0])+b[1]*(c0[1]+c1[1]), a[2]*(c0[0]+c1[0])+b[2]*(c0[1]+c1[1])];
    m.tri(...p0,...p1,...p2,...n,col,acc,bone); m.tri(...p0,...p2,...p3,...n,col,acc,bone);
  }
  const ec=corners.map(c=>P(e,...c)); m.tri(...ec[0],...ec[1],...ec[2],...d,col,acc,bone); m.tri(...ec[0],...ec[2],...ec[3],...d,col,acc,bone);
  return m;
}
function hqWing(m,pts,y,col,acc){
  // flat polygon (fan) at height y, both faces
  for(let i=1;i<pts.length-1;i++){
    const A=pts[0],B=pts[i],C=pts[i+1];
    m.tri(A[0],y,A[1], B[0],y,B[1], C[0],y,C[1], 0,1,0, col,acc,0);
    m.tri(A[0],y-0.02,A[1], C[0],y-0.02,C[1], B[0],y-0.02,B[1], 0,-1,0, col,acc,0);
  }
  return m;
}
function hqTracks(m,hw,len,col){
  m.box(-hw-0.30,0.00,-len, -hw,0.40,len, PAL.metalD,0,0);
  m.box( hw,0.00,-len,  hw+0.30,0.40,len, PAL.metalD,0,0);
  for(let i=-3;i<=3;i++){ const z=i*len/3.6;
    m.cylX(-hw-0.31,-hw+0.01, 0.17, z, 0.13, 8, PAL.metal,0,0);
    m.cylX( hw-0.01, hw+0.31, 0.17, z, 0.13, 8, PAL.metal,0,0); }
  m.box(-hw-0.32,0.30,-len, -hw-0.02,0.42,len, col,1.0,0);   // nation-colored side skirt
  m.box( hw+0.02,0.30,-len,  hw+0.32,0.42,len, col,1.0,0);
}

function meshTank(){
  // main battle tank: low hull, sloped glacis, angular turret with bustle, long gun
  const m=new HQMesh(); const body="#4a5338", bodyD="#3a4230";
  hqTracks(m,0.55,1.10,NATC);
  m.box(-0.58,0.30,-1.05, 0.58,0.66,0.80, body,0.15,0);
  m.box(-0.56,0.30,0.80, 0.56,0.56,1.12, body,0.15,0);           // glacis step
  m.box(-0.50,0.56,0.80, 0.50,0.62,0.98, bodyD,0.1,0);
  // turret
  m.box(-0.44,0.66,-0.55, 0.44,0.98,0.45, bodyD,0.2,0);
  m.box(-0.36,0.66,0.45, 0.36,0.92,0.70, bodyD,0.2,0);             // wedge front
  m.box(-0.38,0.68,-0.85, 0.38,0.94,-0.55, body,0.15,0);          // bustle
  m.box(-0.45,0.86,-0.30, 0.45,1.00,0.20, NATC,1.0,0);             // nation stripe on turret
  // gun
  m.cylZ(0,0.84,0.70,2.05, 0.06, 8, PAL.metalD,0,0);
  m.cylZ(0,0.84,1.30,1.50, 0.085, 8, PAL.metalD,0,0);             // fume extractor
  m.cylZ(0,0.84,2.00,2.12, 0.075, 8, PAL.metal,0,0);
  // hatches + antenna pennant
  m.cyl(0.18,0.98,1.06,-0.10, 0.10, 6, PAL.metal,0,0);
  m.cyl(-0.30,0.98,1.55,-0.70, 0.012, 4, PAL.metal,0,0);
  m.box(-0.30,1.38,-0.70, -0.30+0.012,1.55,-0.92, NATC,1.0,0);
  return m.data();
}
function meshArt(){
  // towed howitzer: split trails, two big wheels, gun shield, long barrel raised to fire
  const m=new HQMesh();
  m.cylX(-0.62,-0.42,0.30,0.10, 0.30, 10, PAL.boot,0,0);
  m.cylX( 0.42, 0.62,0.30,0.10, 0.30, 10, PAL.boot,0,0);
  m.cylX(-0.43,-0.41,0.30,0.10, 0.14, 8, PAL.metal,0,0);
  m.cylX( 0.41, 0.43,0.30,0.10, 0.14, 8, PAL.metal,0,0);
  m.box(-0.42,0.24,-0.05, 0.42,0.38,0.25, "#4a5338",0.15,0);          // axle housing
  hqBeam(m,-0.18,0.30,0.00, -0.55,0.04,-1.30, 0.06, "#4a5338",0.1,0); // trails
  hqBeam(m, 0.18,0.30,0.00,  0.55,0.04,-1.30, 0.06, "#4a5338",0.1,0);
  m.box(-0.62,0.00,-1.40, -0.44,0.10,-1.20, PAL.metalD,0,0);
  m.box( 0.44,0.00,-1.40,  0.62,0.10,-1.20, PAL.metalD,0,0);
  m.box(-0.45,0.38,0.22, 0.45,0.86,0.30, "#55603f",0.2,0);             // shield
  m.box(-0.46,0.74,0.21, 0.46,0.86,0.31, NATC,1.0,0);                  // nation band on shield
  m.box(-0.14,0.40,-0.30, 0.14,0.66,0.30, "#3a4230",0.1,0);            // cradle
  hqBeam(m,0,0.56,-0.35, 0,1.30,1.75, 0.06, PAL.metalD,0,0);           // barrel, elevated
  hqBeam(m,0,1.25,1.62, 0,1.36,1.92, 0.085, PAL.metal,0,0);            // muzzle brake
  hqBeam(m,0,0.52,-0.20, 0,0.86,0.75, 0.09, "#3a4230",0.1,0);          // recoil sleeve
  m.cyl(0.40,0.38,1.20,0.24, 0.012, 4, PAL.metal,0,0);
  m.box(0.40,1.04,0.24, 0.412,1.20,0.02, NATC,1.0,0);   // nation flag, like the ships
  return m.data();
}
function meshAAUnit(){
  // tracked anti-air: tank chassis, boxy turret, twin cannons angled up, spinning radar
  const m=new HQMesh(); const body="#4f5a42";
  hqTracks(m,0.50,0.95,NATC);
  m.box(-0.52,0.30,-0.95, 0.52,0.62,0.95, body,0.15,0);
  m.box(-0.40,0.62,-0.50, 0.40,1.02,0.40, "#56614a",0.2,0);
  m.box(-0.41,0.86,-0.51, 0.41,1.04,0.41, NATC,1.0,0);
  hqBeam(m,-0.48,0.84,0.10, -0.48,1.55,0.95, 0.045, PAL.metalD,0,0);
  hqBeam(m, 0.48,0.84,0.10,  0.48,1.55,0.95, 0.045, PAL.metalD,0,0);
  m.box(-0.56,0.70,-0.05, -0.40,0.98,0.30, PAL.metalD,0,0);
  m.box( 0.40,0.70,-0.05,  0.56,0.98,0.30, PAL.metalD,0,0);
  m.cyl(0,1.02,1.14,0, 0.04, 5, PAL.metal,0,0);
  m.box(-0.30,1.12,-0.04, 0.30,1.34,0.02, PAL.metalL,0,8);           // radar panel (bone 8 spins)
  m.cyl(0.30,0.62,1.40,-0.80, 0.012, 4, PAL.metal,0,0);
  m.box(0.30,1.24,-0.80, 0.312,1.40,-1.02, NATC,1.0,0);   // nation flag, like the ships
  return m.data();
}
function meshPlane(kind){
  const m=new HQMesh();
  if(kind==="air"){
    // jet fighter: slim fuselage, pointed nose, delta wings, twin canted tails, roundels
    const g="#9aa3ab";
    m.cylZ(0,0.22,-1.00,0.75, 0.13, 8, g,0.05,0);
        hqBeam(m,0,0.22,0.75, 0,0.22,1.05, 0.09, g,0.05,0); hqBeam(m,0,0.22,1.05, 0,0.22,1.30, 0.045, "#7c858c",0,0); // nose
    m.box(-0.08,0.30,0.25, 0.08,0.42,0.70, "#3c5a6c",0,0);              // canopy
    hqWing(m,[[0,0.45],[-1.05,-0.55],[-0.95,-0.85],[0,-0.80],[0.95,-0.85],[1.05,-0.55]],0.22,g,0.05);
    m.box(-0.98,0.21,-0.75, -0.72,0.25,-0.55, NATC,1.0,0);              // wing roundels
    m.box( 0.72,0.21,-0.75,  0.98,0.25,-0.55, NATC,1.0,0);
    hqBeam(m,-0.18,0.28,-0.95, -0.32,0.72,-1.10, 0.05, g,0.05,0);      // twin tails
    hqBeam(m, 0.18,0.28,-0.95,  0.32,0.72,-1.10, 0.05, g,0.05,0);
    hqBeam(m,-0.30,0.62,-1.08, -0.33,0.74,-1.12, 0.06, NATC,1.0,0);
    hqBeam(m, 0.30,0.62,-1.08,  0.33,0.74,-1.12, 0.06, NATC,1.0,0);
    hqWing(m,[[0,-0.90],[-0.55,-1.15],[0,-1.10],[0.55,-1.15]],0.22,g,0.05); // tailplanes
    m.cylZ(0,0.22,-1.12,-1.00, 0.10, 8, PAL.metalD,0,0);                // exhaust
    return m.data();
  }
  if(kind==="bomb"){
    // heavy bomber: long fuselage, big swept wings, four engine pods, tall single fin
    const g="#6d757c";
    m.cylZ(0,0.25,-1.40,1.20, 0.17, 8, g,0.05,0);
    m.cylZ(0,0.25,1.20,1.40, 0.11, 8, g,0.05,0);
    m.box(-0.10,0.36,0.85, 0.10,0.46,1.15, "#3c5a6c",0,0);
    hqWing(m,[[0,0.45],[-1.80,-0.55],[-1.80,-0.80],[0,-0.10],[1.80,-0.80],[1.80,-0.55]],0.30,g,0.05);
    for(const ex of [-1.20,-0.60,0.60,1.20]){
      const ez=0.45-Math.abs(ex)*0.55;
      m.cylZ(ex,0.20,ez-0.45,ez+0.15, 0.09, 6, "#4e555b",0,0);
    }
    m.box(-1.80,0.29,-0.80, -1.45,0.33,-0.48, NATC,1.0,0);
    m.box( 1.45,0.29,-0.80,  1.80,0.33,-0.48, NATC,1.0,0);
    hqBeam(m,0,0.30,-1.15, 0,1.05,-1.55, 0.05, g,0.05,0);              // fin
    hqBeam(m,0,0.30,-1.05, 0,0.90,-1.40, 0.05, g,0.05,0);
    hqBeam(m,0,0.82,-1.40, 0,1.02,-1.53, 0.07, NATC,1.0,0);            // fin flash
    hqWing(m,[[0,-1.20],[-0.75,-1.55],[-0.70,-1.70],[0,-1.50],[0.70,-1.70],[0.75,-1.55]],0.28,g,0.05);
    return m.data();
  }
  // transport: fat fuselage, high straight wing on top, four turboprops, T-tail, nation stripe
  const g="#8a8f78";
  m.cylZ(0,0.30,-1.10,1.00, 0.24, 10, g,0.05,0);
  m.cylZ(0,0.30,1.00,1.20, 0.17, 10, g,0.05,0);
  hqBeam(m,0,0.30,-1.10, 0,0.55,-1.65, 0.12, g,0.05,0);                // upswept tail
  m.box(-0.12,0.44,0.95, 0.12,0.52,1.12, "#3c5a6c",0,0);
  m.box(-0.25,0.30,-0.40, 0.25,0.36,0.60, NATC,1.0,0);                  // fuselage stripe
  hqWing(m,[[-1.75,0.30],[1.75,0.30],[1.75,-0.10],[-1.75,-0.10]],0.56,g,0.05);
  for(const ex of [-1.15,-0.55,0.55,1.15]){
    m.cylZ(ex,0.50,-0.05,0.55, 0.08, 6, "#5c6152",0,0);
    m.cylZ(ex,0.50,0.55,0.58, 0.22, 8, "#2a2e32",0,0);                  // prop disc
  }
  m.box(-1.75,0.55,-0.10, -1.45,0.59,0.30, NATC,1.0,0);
  m.box( 1.45,0.55,-0.10,  1.75,0.59,0.30, NATC,1.0,0);
  hqBeam(m,0,0.62,-1.55, 0,1.10,-1.70, 0.05, g,0.05,0);                 // fin
  hqWing(m,[[-0.65,-1.62],[0.65,-1.62],[0.65,-1.85],[-0.65,-1.85]],1.10,g,0.05); // T-tail
  return m.data();
}

function meshShip(kind){
  /* v1.6 graphics: every ship class has its own silhouette, with a nation-colored waterline band and flag. */
  const m=new HQMesh();
  const NAT="#888888";               // replaced by nation color through the accent channel (acc=1)
  const grey="#6f767c", greyD="#555b60", deck="#5d6366", light="#9aa0a4";
  function hull(L,W,H,col){
    m.box(-W,0.00,-L*0.42, W,H,L*0.30, col,0.08,0);           // midship
    m.box(-W*0.72,0.00,L*0.30, W*0.72,H*1.04,L*0.42, col,0.08,0); // fore taper
    m.box(-W*0.40,0.02,L*0.42, W*0.40,H*1.08,L*0.52, col,0.08,0); // bow
    m.box(-W*0.70,0.00,-L*0.52, W*0.70,H*0.96,-L*0.42, col,0.08,0); // stern
    m.box(-W*1.02,0.02,-L*0.40, W*1.02,0.10,L*0.30, NAT,1.0,0);    // nation band at waterline
  }
  function turret(z,r,len,twin,y){
    y=y||0.40;
    m.box(-r,y-0.06,z-r, r,y+0.08,z+r, greyD,0.1,0);
    const dir=z>=0?1:-1;
    if(twin){ m.cylZ(-r*0.35,y+0.02,z,z+dir*len, 0.03, 5, PAL.metalD,0,0); m.cylZ(r*0.35,y+0.02,z,z+dir*len, 0.03, 5, PAL.metalD,0,0); }
    else m.cylZ(0,y+0.02,z,z+dir*len, 0.035, 5, PAL.metalD,0,0);
  }
  function flag(x,y,z){
    m.cyl(x,y,y+0.32,z, 0.012, 4, PAL.metal,0,0);
    m.box(x,y+0.20,z-0.12, x+0.012,y+0.32,z, NAT,1.0,0);
  }
  if(kind==="ss"){
    // low cigar hull riding at the waterline, tall sail with dive planes
    const L=1.7;
    m.cylZ(0,0.10,-L*0.45,L*0.40, 0.17, 10, "#1d2622",0.05,0);
    m.box(-0.10,0.02,L*0.40, 0.10,0.18,L*0.50, "#1d2622",0.05,0);
    m.box(-0.07,0.02,-L*0.52, 0.07,0.16,-L*0.45, "#1d2622",0.05,0);
    m.box(-0.07,0.22,-0.05, 0.07,0.58,0.30, "#202a26",0.1,0);    // sail
    m.box(-0.22,0.46,0.10, 0.22,0.50,0.20, "#202a26",0.1,0);     // sail planes
    m.box(-0.075,0.50,-0.05, 0.075,0.56,0.30, NAT,1.0,0);         // nation band on sail
    m.cyl(0.03,0.58,0.80,0.15, 0.015, 4, PAL.metal,0,0);           // periscope
    m.box(-0.28,0.05,-L*0.50, 0.28,0.09,-L*0.44, "#1d2622",0.05,0); // stern planes
    return m.data();
  }
  if(kind==="cv"){
    // carrier: flat, full-length overhanging flight deck, island on the starboard side
    const L=2.7, W=0.36;
    hull(L,W,0.30,grey);
    m.box(-W*1.35,0.30,-L*0.50, W*1.20,0.37,L*0.54, "#3f4440",0.05,0);           // flight deck
    m.box(-0.015,0.371,-L*0.46, 0.015,0.375,L*0.50, "#d8dccf",0,0);              // centerline
    m.box(-W*1.25,0.371,L*0.10, -W*0.95,0.375,L*0.48, "#d8dccf",0,0);            // angled stripe
    m.box(W*0.82,0.37,-0.35, W*1.15,0.92,0.20, "#59626a",0.2,0);                 // island
    m.box(W*0.84,0.92,-0.25, W*1.13,1.04,0.12, NAT,1.0,0);                        // island band
    m.cyl(W*0.98,1.04,1.30,-0.05, 0.02, 4, PAL.metal,0,0);                        // mast
    // parked jets
    for(const pz of [-0.85,-0.45,0.55]){ m.box(-0.20,0.37,pz-0.12, -0.12,0.41,pz+0.12, light,0,0); m.box(-0.30,0.37,pz-0.02, -0.02,0.39,pz+0.05, light,0,0); }
    return m.data();
  }
  if(kind==="bb"){
    // battleship: long and wide, big twin turrets (2 fore, 1 aft), tall pagoda tower, two stacks
    const L=2.5, W=0.40;
    hull(L,W,0.32,greyD);
    m.box(-W*0.92,0.32,-L*0.42, W*0.92,0.36,L*0.36, deck,0.05,0);
    turret(L*0.30,0.15,0.42,true,0.42);
    turret(L*0.14,0.14,0.38,true,0.56);   // superfiring
    turret(-L*0.30,0.15,0.42,true,0.42);
    m.box(-0.18,0.36,-0.25, 0.18,0.70,0.20, "#7c8286",0.15,0);
    m.box(-0.13,0.70,-0.15, 0.13,1.00,0.12, "#868b8f",0.15,0);
    m.box(-0.09,1.00,-0.10, 0.09,1.22,0.06, "#8e9397",0.2,0);
    m.box(-0.095,1.15,-0.105, 0.095,1.22,0.065, NAT,1.0,0);
    m.cyl(0,0.70,0.98,-0.38, 0.07, 7, "#4a4f52",0,0);
    m.cyl(0,0.70,0.92,-0.58, 0.065, 7, "#4a4f52",0,0);
    flag(0,1.22,-0.02);
    return m.data();
  }
  if(kind==="cl"){
    // cruiser: medium hull, single turrets fore and aft, two raked stacks, boxy bridge
    const L=2.0, W=0.30;
    hull(L,W,0.28,grey);
    m.box(-W*0.9,0.28,-L*0.40, W*0.9,0.32,L*0.32, deck,0.05,0);
    turret(L*0.27,0.11,0.32,true,0.38);
    turret(-L*0.28,0.11,0.32,true,0.38);
    m.box(-0.14,0.32,0.00, 0.14,0.66,0.30, "#858a8e",0.15,0);
    m.box(-0.10,0.66,0.05, 0.10,0.84,0.24, "#8e9397",0.2,0);
    m.box(-0.105,0.78,0.045, 0.105,0.84,0.245, NAT,1.0,0);
    m.cyl(0,0.32,0.70,-0.12, 0.055, 6, "#4a4f52",0,0);
    m.cyl(0,0.32,0.66,-0.34, 0.055, 6, "#4a4f52",0,0);
    flag(0,0.84,0.12);
    return m.data();
  }
  // destroyer: small, slim and fast-looking, one forward gun, low bridge, single stack, sharp bow
  const L=1.45, W=0.22;
  hull(L,W,0.24,light);
  m.box(-W*0.9,0.24,-L*0.40, W*0.9,0.27,L*0.30, deck,0.05,0);
  turret(L*0.26,0.08,0.24,false,0.32);
  m.box(-0.10,0.27,0.02, 0.10,0.52,0.22, "#8e9397",0.15,0);
  m.box(-0.105,0.46,0.015, 0.105,0.52,0.225, NAT,1.0,0);
  m.cyl(0,0.27,0.55,-0.14, 0.05, 6, "#4a4f52",0,0);
  m.box(-0.06,0.27,-L*0.36, 0.06,0.34,-L*0.24, greyD,0.1,0);   // depth-charge rack
  flag(0,0.52,0.10);
  return m.data();
}

function buildAllUnitMeshes(){
  const out={};
  const types=["rifle","sniper","medic","eng","mg","at","sf","para","marine"];
  for(const t of types) out[t]=meshHuman(t);
  out.inf=out.rifle.slice();
  out.aa=meshAAUnit();
  out.arm=meshTank();
  out.art=meshArt();
  out.air=meshPlane("air");
  out.bomb=meshPlane("bomb");
  out.transport=meshPlane("transport");
  out.dd=meshShip("dd");
  out.cl=meshShip("cl");
  out.bb=meshShip("bb");
  out.cv=meshShip("cv");
  out.ss=meshShip("ss");
  // medic cross leftover typ still used as overlay — keep a small 3D cross
  const cr=new HQMesh();
  cr.box(-0.08,0.00,-0.28, 0.08,0.08,0.28, PAL.red,0,0);
  cr.box(-0.28,0.00,-0.08, 0.28,0.08,0.08, PAL.red,0,0);
  out.cross=cr.data();
  out.tent=meshMilBase(1);
  return out;
}

function meshMilBase(level){
  const m=new HQMesh();
  const lv=level||1;
  // packed earth pad
  m.box(-1.2,0.00,-1.0, 1.2,0.08,1.0, PAL.earth,0,0);
  if(lv<=1){
    // canvas tent
    m.box(-0.7,0.08,-0.55, 0.7,0.08,0.55, "#6a6248",0.15,0);
    m.box(-0.7,0.08,-0.55, 0.0,0.70,0.00, "#7a7358",0.2,0);
    m.box( 0.0,0.70,-0.00, 0.7,0.08,0.55, "#7a7358",0.2,0);
    m.box(-0.7,0.08,0.00, 0.0,0.70,0.55, "#6a6248",0.15,0);
    m.box( 0.0,0.70,0.00, 0.7,0.08,-0.55, "#6a6248",0.15,0);
    m.box(-0.04,0.08,-0.04, 0.04,0.82,0.04, PAL.wood,0,0);
  } else {
    m.box(-0.9,0.08,-0.6, 0.9,0.55,0.6, "#5a624c",0.25,0);
    m.box(-0.95,0.55,-0.65, 0.95,0.70,0.65, "#4a523e",0.2,0);
    m.box(-0.15,0.20,0.60, 0.15,0.48,0.72, PAL.wood,0.1,0);
    if(lv>=3){
      m.box(0.5,0.08,-0.4, 1.3,0.45,0.4, "#4a5244",0.2,0);
      m.cyl(0.9,0.45,0.95,0.0, 0.06, 6, PAL.metalD,0,0);
    }
  }
  m.box(-0.2,0.08,0.7, 0.2,0.16,1.1, clothNation(),0.8,0); // flag/marker
  return m.data();
  function clothNation(){ return "#3a4a30"; }
}
function meshNavBase(level){
  const m=new HQMesh();
  const lv=level||1;
  m.box(-1.4,0.00,-0.4, 1.4,0.12,0.5, PAL.sea,0,0);
  m.box(-1.3,0.12,-0.22, 1.3,0.22,0.22, PAL.concreteD,0.1,0); // pier
  m.box(-0.5,0.22,-0.18, 0.4,0.70,0.18, "#6a6e68",0.25,0);
  m.box(-0.55,0.70,-0.22, 0.45,0.82,0.22, "#5a5e58",0.2,0);
  if(lv>=2) m.box(0.5,0.22,-0.15, 1.1,0.55,0.15, PAL.metal,0.15,0);
  if(lv>=3){ m.box(-1.1,0.22,-0.15, -0.55,0.85,0.15, PAL.metalD,0.2,0); }
  m.cyl(0.9,0.22,1.1,0.0, 0.05, 6, PAL.metalD,0,0); // crane/mast
  return m.data();
}


function meshFactory(lv){
  const m=new HQMesh();
  lv=lv||1;
  m.box(-1.2,0.00,-0.7, 1.2,0.08,0.7, PAL.concreteD,0,0);
  m.box(-1.1,0.08,-0.6, 0.4,0.70,0.6, "#6a6e70",0.15,0);
  // sawtooth roof
  for(let i=0;i<3;i++){
    const x=-1.0+i*0.48;
    m.box(x,0.70,-0.62, x+0.24,1.05,0.62, "#8a8e90",0.1,0);
    m.box(x+0.24,1.05,-0.62, x+0.46,0.70,0.62, PAL.glass,0,0);
  }
  // smokestacks
  const stacks=lv>=3?3:lv>=2?2:1;
  for(let i=0;i<stacks;i++){
    const x=0.55+i*0.28;
    m.cyl(x,0.08,1.55,0.15, 0.11, 8, "#4a4e52",0.1,0);
    m.cyl(x,1.55,1.68,0.15, 0.13, 8, "#3a3e42",0,0);
  }
  m.box(0.45,0.08,-0.5, 1.15,0.45,0.2, "#5a5e60",0.15,0);
  if(lv>=2) m.box(-1.1,0.08,0.6, 0.2,0.50,1.05, "#5a5e62",0.15,0);
  if(lv>=3) m.cyl(-0.8,0.50,1.15,0.85, 0.18, 8, PAL.metal,0.1,0);
  return m.data();
}
function meshMine(lv){
  const m=new HQMesh();
  lv=lv||1;
  m.box(-0.9,0.00,-0.7, 0.9,0.12,0.7, PAL.earth,0,0);
  m.box(-0.35,0.12,-0.25, 0.35,0.45,0.25, PAL.concreteD,0.1,0);
  // headframe A
  m.box(-0.08,0.12,-0.08, 0.08,1.70,0.08, PAL.metal,0,0);
  m.box(-0.65,0.12,-0.07, -0.08,1.45,0.07, PAL.metalD,0,0);
  m.box( 0.08,0.12,-0.07,  0.65,1.45,0.07, PAL.metalD,0,0);
  m.box(-0.55,1.35,-0.12, 0.55,1.52,0.12, PAL.metal,0,0);
  m.cylX(-0.2,0.2, 1.52,0, 0.16, 8, PAL.metalL,0,0); // wheel
  m.box(-0.7,0.12,0.3, -0.2,0.40,0.75, PAL.earth,0,0); // spoil pile
  if(lv>=2) m.box(0.3,0.12,-0.6, 0.85,0.55,0.1, "#5a4a38",0.15,0);
  if(lv>=3) m.box(-0.9,0.12,-0.7, -0.4,0.70,-0.2, PAL.metalD,0.1,0);
  return m.data();
}
function meshOilwell(lv){
  const m=new HQMesh();
  lv=lv||1;
  m.box(-0.55,0.00,-0.4, 0.55,0.12,0.4, PAL.earth,0,0);
  m.box(-0.25,0.12,-0.18, 0.25,0.32,0.18, PAL.metalD,0.15,0);
  // Samson post
  m.box(-0.06,0.32,-0.06, 0.06,1.15,0.06, PAL.metal,0,0);
  // walking beam — fulcrum at y=1.05, bone 7 rotX
  m.box(-0.08,0.98,-0.85, 0.08,1.12,0.75, PAL.metalL,0,7);
  m.box(-0.10,0.70,0.55, 0.10,1.05,0.72, PAL.metal,0,7); // horse head
  m.box(-0.05,0.20,-0.80, 0.05,1.00,-0.68, PAL.metalD,0,7); // pitman
  m.cyl(0,0.12,0.35,-0.05, 0.08, 6, PAL.rust,0,0);
  if(lv>=2) m.box(0.3,0.12,-0.2, 0.7,0.45,0.25, PAL.metal,0.15,0);
  if(lv>=3) m.cyl(0.5,0.45,0.95,0.0, 0.12, 8, PAL.metalD,0.1,0);
  return m.data();
}
function meshPower(lv){
  const m=new HQMesh();
  lv=lv||1;
  m.box(-0.9,0.00,-0.5, 0.2,0.08,0.5, PAL.concrete,0,0);
  m.box(-0.8,0.08,-0.4, 0.1,0.55,0.4, "#6a7074",0.15,0);
  // cooling towers (hyperboloid approx)
  const towers=lv>=2?2:1;
  for(let i=0;i<towers;i++){
    const x=0.45+i*0.55;
    m.cone(x,0.08,0.55,0, 0.32,0.22, 10, PAL.concrete,0,0);
    m.cone(x,0.55,1.15,0, 0.22,0.30, 10, PAL.concrete,0,0);
    m.cyl(x,1.15,1.22,0, 0.30, 10, PAL.concreteD,0,0);
  }
  if(lv>=3) m.box(-0.8,0.55,-0.2, -0.4,0.95,0.2, PAL.metal,0.15,0);
  return m.data();
}
function meshFarm(lv){
  const m=new HQMesh();
  lv=lv||1;
  m.box(-1.1,0.00,-0.8, 1.1,0.04,0.8, PAL.grass,0,0);
  // barn
  m.box(-0.7,0.04,-0.4, 0.25,0.55,0.4, PAL.brick,0.05,0);
  m.box(-0.78,0.55,-0.45, 0.33,0.92,0.45, PAL.roof,0.05,0);
  m.box(-0.15,0.08,0.40, 0.05,0.40,0.50, PAL.wood,0,0);
  // silo
  m.cyl(0.55,0.04,1.05,0.0, 0.20, 8, PAL.concrete,0.1,0);
  m.cone(0.55,1.05,1.28,0, 0.22,0.02, 8, PAL.metalD,0,0);
  if(lv>=2) m.cyl(0.90,0.04,0.85,0.15, 0.16, 8, PAL.concrete,0.1,0);
  if(lv>=3){
    m.box(0.3,0.04,0.4, 0.9,0.28,0.75, PAL.wood,0,0);
  }
  // paddock
  m.box(-1.05,0.04,0.45, -0.3,0.10,0.78, "#3a5a2c",0,0);
  return m.data();
}
function meshBank(lv){
  const m=new HQMesh();
  lv=lv||1;
  m.box(-0.9,0.00,-0.55, 0.9,0.12,0.55, PAL.concrete,0,0);
  m.box(-0.75,0.12,-0.40, 0.75,0.85,0.40, "#e8e2d4",0.05,0);
  // columns
  const cols=lv>=3?6:4;
  for(let i=0;i<cols;i++){
    const x=-0.55+(i/(cols-1))*1.10;
    m.cyl(x,0.12,0.85,-0.42, 0.06, 8, "#f0ece0",0,0);
  }
  // pediment
  m.box(-0.85,0.85,-0.50, 0.85,0.98,0.50, "#e0d8c8",0.05,0);
  m.box(-0.40,0.98,-0.20, 0.40,1.18,0.20, "#e8e2d4",0,0);
  m.box(-0.12,0.20,-0.50, 0.12,0.55,-0.40, PAL.gold,0.4,0);
  if(lv>=2) m.box(-0.95,0.12,0.15, -0.75,0.70,0.55, "#e8e2d4",0.05,0);
  if(lv>=3) m.cyl(0,1.18,1.35,0, 0.08, 6, PAL.gold,0.6,0);
  return m.data();
}
function meshMarket(lv){
  const m=new HQMesh();
  lv=lv||1;
  m.box(-1.0,0.00,-0.5, 1.0,0.06,0.5, PAL.earth,0,0);
  m.box(-0.9,0.06,-0.35, 0.0,0.40,0.35, "#c45a3a",0.1,0);
  m.box(-0.95,0.40,-0.40, 0.05,0.55,0.40, "#d4a04a",0.1,0);
  m.box(0.1,0.06,-0.35, 0.95,0.38,0.35, "#3a6a8a",0.15,0);
  m.box(0.05,0.38,-0.40, 1.00,0.52,0.40, "#e8d8a8",0.1,0);
  m.box(-0.5,0.06,0.35, -0.15,0.28,0.55, PAL.wood,0,0);
  if(lv>=2) m.box(-0.9,0.06,0.55, 0.9,0.20,0.85, "#c4a070",0.1,0);
  if(lv>=3) m.box(0.4,0.06,-0.7, 0.9,0.45,-0.4, "#5a3a28",0.1,0);
  return m.data();
}
function meshLab(lv){
  const m=new HQMesh();
  lv=lv||1;
  m.box(-0.9,0.00,-0.55, 0.9,0.08,0.55, PAL.concrete,0,0);
  m.box(-0.8,0.08,-0.45, 0.8,0.70,0.45, "#c8d0d4",0.08,0);
  // glass strips
  for(let i=0;i<4;i++){
    const y=0.18+i*0.12;
    m.box(-0.82,y,-0.46, 0.82,y+0.07, -0.42, PAL.glass,0,0);
    m.box(-0.82,y, 0.42, 0.82,y+0.07,  0.46, PAL.glass,0,0);
  }
  m.box(-0.15,0.08,-0.55, 0.15,0.45,-0.45, "#8a969c",0.1,0);
  // roof dish + mast
  m.cyl(0.35,0.70,0.95,0.15, 0.04, 6, PAL.metal,0,8);
  m.cyl(0.35,0.95,1.05,0.15, 0.28, 10, PAL.metalL,0,8);
  m.box(-0.2,0.70,-0.2, 0.15,0.85,0.15, "#a8b0b4",0,0);
  if(lv>=2) m.box(0.4,0.08,-0.45, 1.15,0.55,0.20, "#b8c0c4",0.08,0);
  if(lv>=3) m.cyl(-0.5,0.70,1.25,-0.2, 0.05, 6, PAL.metalD,0,0);
  return m.data();
}
function meshUni(lv){
  const m=new HQMesh();
  lv=lv||1;
  m.box(-1.15,0.00,-0.85, 1.15,0.10,0.95, PAL.concrete,0,0);
  // front steps (+Z, reads in 3/4 view)
  m.box(-0.65,0.04,0.70, 0.65,0.10,0.95, PAL.concreteD,0,0);
  m.box(-0.55,0.10,0.82, 0.55,0.16,1.08, PAL.concrete,0,0);
  // main hall
  m.box(-0.72,0.10,-0.45, 0.72,0.72,0.62, "#e6dfd0",0.05,0);
  // portico columns along the front
  for(let i=0;i<4;i++){
    const x=-0.48+i*0.32;
    m.cyl(x,0.16,0.80,0.70, 0.075, 8, "#f4eee2",0,0);
    m.box(x-0.10,0.16,0.60, x+0.10,0.22,0.80, "#f4eee2",0,0);
    m.box(x-0.10,0.80,0.60, x+0.10,0.86,0.80, "#f4eee2",0,0);
  }
  m.box(-0.75,0.80,0.52, 0.75,0.92,0.82, "#e8e0d0",0.05,0);
  m.box(-0.40,0.92,0.56, 0.40,1.08,0.80, "#e8e0d0",0,0);
  // large dome
  m.cyl(0,0.72,0.95,0.05, 0.42, 10, "#e2d8c4",0,0);
  m.cone(0,0.95,1.32,0.05, 0.42,0.08, 10, "#d4b45a",0.28,0);
  m.cyl(0,1.32,1.44,0.05, 0.06, 6, PAL.gold,0.55,0);
  // clock tower
  const tx=0.88;
  m.box(tx-0.22,0.10,-0.22, tx+0.22,1.35,0.22, "#e0d8c6",0.05,0);
  m.cylZ(tx,1.12,0.22,0.27, 0.14, 10, PAL.white,0,0);
  m.box(tx-0.02,1.12,0.27, tx+0.02,1.22,0.29, PAL.metalD,0,0);
  m.box(tx-0.10,1.12,0.27, tx+0.00,1.14,0.29, PAL.metalD,0,0);
  m.box(tx-0.22,1.35,-0.22, tx+0.22,1.50,0.22, "#c4b898",0,0);
  m.cyl(tx,1.50,1.68,0, 0.09, 6, PAL.gold,0.45,0);
  if(lv>=2) m.box(-1.20,0.10,-0.35, -0.72,0.62,0.50, "#e6dfd0",0.05,0);
  if(lv>=3){
    m.box(0.72,0.10,-0.35, 1.25,0.62,0.20, "#e6dfd0",0.05,0);
    m.cyl(0,1.44,1.62,0.05, 0.05, 6, PAL.gold,0.65,0);
  }
  return m.data();
}
function meshHospital(lv){
  const m=new HQMesh();
  lv=lv||1;
  m.box(-1.0,0.00,-0.55, 1.0,0.08,0.55, PAL.concrete,0,0);
  m.box(-0.9,0.08,-0.45, 0.9,0.70,0.45, PAL.white,0.05,0);
  // red cross roof + facade
  m.box(-0.12,0.70,-0.08, 0.12,0.86,0.08, PAL.red,0,0);
  m.box(-0.08,0.70,-0.22, 0.08,0.86,0.22, PAL.red,0,0);
  m.box(-0.18,0.30,0.45, 0.18,0.58,0.50, PAL.red,0,0);
  m.box(-0.08,0.22,0.45, 0.08,0.66,0.50, PAL.red,0,0);
  m.box(-0.15,0.08,-0.55, 0.15,0.40,-0.45, PAL.glass,0,0);
  if(lv>=2) m.box(-1.2,0.08,-0.30, -0.9,0.55,0.30, PAL.white,0.05,0);
  if(lv>=3) m.box(0.9,0.08,-0.30, 1.25,0.55,0.30, PAL.white,0.05,0);
  return m.data();
}
function meshBunker(lv){
  const m=new HQMesh();
  lv=lv||1;
  m.box(-1.0,0.00,-0.7, 1.0,0.18,0.7, PAL.earth,0,0);
  m.box(-0.75,0.10,-0.45, 0.75,0.38,0.45, PAL.concreteD,0.1,0);
  m.box(-0.50,0.38,-0.28, 0.50,0.52,0.28, PAL.concrete,0.1,0);
  m.box(-0.16,0.28,0.45, 0.16,0.40,0.62, PAL.metalD,0,0); // embrasure
  if(lv>=2) m.box(-1.0,0.10,-0.2, -0.75,0.42,0.2, PAL.concreteD,0.1,0);
  if(lv>=3) m.cyl(0,0.52,0.72,0, 0.10, 6, PAL.metalD,0,0);
  return m.data();
}
function meshAABat(lv){
  const m=new HQMesh();
  lv=lv||1;
  m.cyl(0,0.00,0.10,0, 0.7, 10, PAL.earth,0,0);
  m.box(-0.55,0.08,-0.40, 0.55,0.20,0.40, PAL.sand,0,0);
  m.box(-0.18,0.20,-0.18, 0.18,0.40,0.18, PAL.metalD,0.15,0);
  m.cyl(0,0.40,1.25,0, 0.06, 8, PAL.metalL,0.15,7);
  m.box(-0.45,0.10,-0.15, -0.22,0.28,0.15, PAL.metal,0,0);
  if(lv>=2) m.box(0.25,0.10,-0.15, 0.50,0.28,0.15, PAL.metal,0,0);
  if(lv>=3) m.cyl(0.0,0.40,1.45,0, 0.05, 6, PAL.metal,0,7);
  return m.data();
}
function meshCoastal(lv){
  const m=new HQMesh();
  lv=lv||1;
  m.box(-0.8,0.00,-0.5, 0.8,0.22,0.5, PAL.concreteD,0.1,0);
  m.box(-0.55,0.22,-0.32, 0.35,0.55,0.32, PAL.concrete,0.1,0);
  m.cylZ(0.2,0.42,0.20,1.45, 0.09, 8, PAL.metalD,0,0);
  m.cylZ(0.2,0.42,1.45,1.65, 0.12, 8, PAL.metal,0,0);
  if(lv>=2) m.box(-0.8,0.22,-0.15, -0.55,0.70,0.15, PAL.concrete,0.1,0);
  if(lv>=3) m.cylZ(0.2,0.28,0.20,1.20, 0.07, 8, PAL.metalD,0,0);
  return m.data();
}
function meshRadar(lv){
  const m=new HQMesh();
  lv=lv||1;
  m.box(-0.45,0.00,-0.35, 0.45,0.22,0.35, PAL.concrete,0.1,0);
  m.cyl(0,0.22,1.05,0, 0.06, 6, PAL.metal,0,0);
  // dish, fulcrum ~ y=1.15, bone 8 rotY
  m.cyl(0,1.00,1.15,0, 0.08, 6, PAL.metalL,0,8);
  m.cone(0,1.05,1.15,0.35, 0.55,0.08, 10, PAL.metalL,0.15,8);
  m.box(-0.25,0.22,-0.25, 0.25,0.50,0.25, "#4a5258",0.2,0);
  if(lv>=2) m.cyl(0,1.05,1.15,-0.35, 0.40, 10, PAL.metal,0.1,8);
  if(lv>=3) m.cyl(0,0.22,1.35,0, 0.05, 6, PAL.metalD,0,0);
  return m.data();
}
function meshSilo(lv){
  const m=new HQMesh();
  lv=lv||1;
  m.box(-0.8,0.00,-0.8, 0.8,0.10,0.8, PAL.earth,0,0);
  m.cyl(0,0.10,1.45,0, 0.38, 10, PAL.concrete,0.1,0);
  m.cone(0,1.45,1.62,0, 0.38,0.12, 10, PAL.concreteD,0,0);
  m.box(-0.18,1.50,-0.18, 0.18,1.58,0.18, PAL.metalD,0,0); // hatch
  m.box(-0.9,0.10,-0.15, -0.45,0.45,0.15, PAL.concreteD,0.1,0);
  if(lv>=2) m.box(0.45,0.10,-0.2, 0.85,0.55,0.2, PAL.metal,0.15,0);
  if(lv>=3) m.cyl(0,0.10,1.75,0, 0.32, 10, PAL.concrete,0.1,0);
  return m.data();
}
function meshAirfield(lv){
  const m=new HQMesh();
  lv=lv||1;
  m.box(-1.6,0.00,-0.18, 1.6,0.05,0.18, "#4a4e50",0,0); // runway
  m.box(-0.08,0.05,-0.20, 0.08,0.06,0.20, PAL.white,0,0);
  m.box(-0.8,0.00,0.30, 0.15,0.42,0.85, "#8a9094",0.15,0); // hangar
  m.box(-0.85,0.42,0.28, 0.20,0.58,0.88, "#6a7074",0.1,0);
  m.box(0.5,0.00,-0.15, 0.8,0.55,0.15, PAL.concrete,0.1,0); // tower
  m.box(0.48,0.55,-0.18, 0.82,0.72,0.18, PAL.glass,0,0);
  if(lv>=2) m.box(0.2,0.00,0.30, 0.9,0.32,0.75, "#7a8084",0.15,0);
  if(lv>=3) m.box(-1.6,0.00,0.22, 1.6,0.04,0.28, PAL.white,0,0);
  return m.data();
}
function meshSpy(lv){
  const m=new HQMesh();
  lv=lv||1;
  m.box(-0.7,0.00,-0.5, 0.7,0.08,0.5, PAL.concreteD,0,0);
  m.box(-0.6,0.08,-0.4, 0.6,0.70,0.4, "#2a2e32",0.15,0);
  m.box(-0.65,0.70,-0.45, 0.65,0.82,0.45, "#1a1e22",0.1,0);
  m.box(-0.12,0.08,-0.50, 0.12,0.40,-0.40, "#111418",0,0);
  m.cyl(0.25,0.82,1.15,0.15, 0.03, 6, PAL.metalD,0,0);
  m.box(-0.35,0.35,0.40, -0.15,0.50,0.42, PAL.glass,0,0);
  if(lv>=2) m.box(0.6,0.08,-0.2, 1.0,0.55,0.2, "#2a2e32",0.15,0);
  if(lv>=3) m.cyl(-0.3,0.82,1.35,-0.1, 0.03, 6, PAL.metal,0,0);
  return m.data();
}
function meshProp(lv){
  const m=new HQMesh();
  lv=lv||1;
  m.box(-0.5,0.00,-0.4, 0.5,0.40,0.4, "#6a3a32",0.15,0);
  m.cyl(0,0.40,1.65,0, 0.05, 6, PAL.metal,0,0);
  m.box(-0.35,1.15,-0.04, 0.35,1.28,0.04, PAL.metalL,0,0);
  m.box(-0.08,1.45,-0.08, 0.08,1.70,0.08, PAL.metal,0,0);
  m.box(-0.45,0.20,0.40, 0.45,0.50,0.46, clothNation(),0.85,0);
  if(lv>=2) m.cyl(0.25,0.40,1.25,0.2, 0.04, 6, PAL.metalD,0,0);
  if(lv>=3) m.box(-0.8,0.00,-0.2, -0.5,0.55,0.2, "#5a3230",0.15,0);
  return m.data();
  function clothNation(){ return "#dce6f0"; }
}
function meshWonder(lv){
  const m=new HQMesh();
  lv=lv||1;
  m.box(-1.2,0.00,-1.2, 1.2,0.10,1.2, PAL.concrete,0,0);
  m.box(-0.95,0.10,-0.95, 0.95,0.32,0.95, "#c2b49a",0.1,0);
  m.box(-0.70,0.32,-0.70, 0.70,0.58,0.70, "#d0c4a8",0.1,0);
  m.box(-0.42,0.58,-0.42, 0.42,1.15,0.42, "#ddd2b8",0.1,0);
  m.box(-0.18,1.15,-0.18, 0.18,1.65,0.18, "#e8dcc0",0.1,0);
  m.box(-0.10,1.65,-0.10, 0.10,1.85,0.10, PAL.gold,0.55,0);
  m.box(-0.16,1.85,-0.16, 0.16,1.92,0.16, PAL.gold,0.7,0);
  m.box(-1.15,0.10,-0.06, -0.95,0.55,0.06, clothNation(),0.8,0);
  m.box( 0.95,0.10,-0.06,  1.15,0.55,0.06, clothNation(),0.8,0);
  if(lv>=2) m.box(-0.55,0.58,-0.85, 0.55,0.78,-0.55, "#d0c4a8",0.1,0);
  if(lv>=3) m.cyl(0,1.92,2.15,0, 0.05, 6, PAL.gold,0.8,0);
  return m.data();
  function clothNation(){ return "#e8eef4"; }
}

function meshMod(id){
  const m=new HQMesh();
  if(id==="barracks"){
    m.box(-0.6,0.00,-0.3, 0.6,0.40,0.3, "#6a6248",0.2,0);
    m.box(-0.65,0.40,-0.35, 0.65,0.55,0.35, PAL.roof,0,0);
    for(let i=-2;i<=2;i++) m.box(i*0.18-0.06,0.16,0.30, i*0.18+0.06,0.28,0.34, PAL.glass,0,0);
  } else if(id==="depot"){
    m.box(-0.6,0.00,-0.4, 0.6,0.45,0.4, PAL.metal,0.2,0);
    m.box(-0.20,0.08,0.40, 0.20,0.38,0.46, PAL.metalD,0,0);
    m.box(-0.35,0.10,-0.15, 0.35,0.22,0.25, "#3d4536",0.3,0);
  } else if(id==="airfield"){
    m.box(-0.8,0.00,-0.12, 0.8,0.04,0.12, "#4a4e50",0,0);
    m.box(-0.45,0.00,0.18, 0.15,0.32,0.50, "#8a9094",0.15,0);
  } else if(id==="hospital"){
    m.box(-0.45,0.00,-0.3, 0.45,0.35,0.3, PAL.white,0.1,0);
    m.box(-0.08,0.35,-0.05, 0.08,0.50,0.05, PAL.red,0,0);
    m.box(-0.05,0.35,-0.12, 0.05,0.50,0.12, PAL.red,0,0);
  } else if(id==="defenses"){
    m.box(-0.7,0.00,-0.15, 0.7,0.32,0.15, PAL.concreteD,0.1,0);
    m.cyl(0,0.32,0.85,0, 0.05, 6, PAL.metal,0,0);
  } else if(id==="supply"){
    m.box(-0.4,0.00,-0.3, 0.4,0.40,0.3, PAL.wood,0.1,0);
    m.box(-0.55,0.00,0.15, -0.25,0.22,0.40, PAL.web,0,0);
    m.box(0.20,0.00,0.10, 0.50,0.20,0.38, PAL.web,0,0);
  } else if(id==="radar"){
    m.box(-0.25,0.00,-0.2, 0.25,0.18,0.2, PAL.concrete,0,0);
    m.cyl(0,0.18,0.65,0, 0.04, 6, PAL.metal,0,0);
    m.cone(0,0.60,0.68,0.15, 0.32,0.05, 8, PAL.metalL,0.15,8);
  } else if(id==="drydock"){
    m.box(-0.8,0.00,-0.35, 0.8,0.12,0.35, PAL.sea,0,0);
    m.box(-0.85,0.00,-0.40, -0.65,0.45,0.40, PAL.concrete,0,0);
    m.box( 0.65,0.00,-0.40,  0.85,0.45,0.40, PAL.concrete,0,0);
  } else if(id==="marines"){
    m.box(-0.5,0.00,-0.3, 0.5,0.38,0.3, "#3d4a40",0.25,0);
    m.box(-0.55,0.38,-0.35, 0.55,0.50,0.35, PAL.roof,0,0);
  } else if(id==="coastal"){
    m.box(-0.4,0.00,-0.25, 0.4,0.22,0.25, PAL.concreteD,0,0);
    m.cylZ(0.1,0.28,0.15,0.85, 0.06, 6, PAL.metalD,0,0);
  } else if(id==="subpens"){
    m.box(-0.7,0.00,-0.4, 0.7,0.08,0.4, PAL.sea,0,0);
    m.box(-0.7,0.08,-0.4, 0.7,0.50,0.05, PAL.concreteD,0.1,0);
    m.box(-0.7,0.08,0.25, -0.15,0.45,0.40, PAL.concrete,0,0);
    m.box(0.15,0.08,0.25, 0.7,0.45,0.40, PAL.concrete,0,0);
  } else {
    m.box(-0.3,0.00,-0.3, 0.3,0.35,0.3, PAL.concrete,0.1,0);
  }
  return m.data();
}

function buildingModelId(kind, level){
  const lv=Math.max(1, Math.min(3, level||1));
  return "bld_"+kind+(lv>1?("_L"+lv):"");
}
function allBuildingModelKinds(){
  const civic=typeof BUILDINGS!=="undefined"?Object.keys(BUILDINGS):[
    "factory","mine","oilwell","power","farm","bank","market","lab","uni","hospitalb",
    "bunker","aa_bat","coastal","radar_stn","silo","airfieldb","spyhq","propaganda","wonder"];
  const mods=["barracks","depot","airfield","hospital","defenses","supply","radar","drydock","marines","coastal","subpens"];
  return {civic, bases:["mil","nav"], mods};
}

/* v1.7 graphics: every building gets a nation-colored trim around its footprint and a flag on a pole. */
function hqNationize(arr, opts){
  // v1.7.1: buildings are built like the ships: the building is toned to naval grey and sits on a
  // layered grey "hull" plinth with a thick nation-color band (like a waterline stripe), a deck rail and a flag.
  opts=opts||{};
  let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9,z0=1e9,z1=-1e9;
  for(let i=0;i<arr.length;i+=HQ_STRIDE){ const x=arr[i],y=arr[i+1],z=arr[i+2];
    if(x<x0)x0=x; if(x>x1)x1=x; if(y<y0)y0=y; if(y>y1)y1=y; if(z<z0)z0=z; if(z>z1)z1=z; }
  if(!(x1>x0)) return arr;
  const span=Math.max(x1-x0,z1-z0);
  const ph=span*0.16;                       // plinth height
  const out=arr.slice();
  const GREY=[0.56,0.60,0.64];
  for(let i=0;i<out.length;i+=HQ_STRIDE){
    out[i+1]+=ph;                           // lift the building onto its hull
    if(out[i+9]<0.5){                       // tone colors toward naval grey, keep some identity
      for(let j=0;j<3;j++){ const c=out[i+6+j]; out[i+6+j]=c*0.45+GREY[j]*0.55; }
    }
  }
  const m=new HQMesh(); const N="#888888";
  const t=span*0.05;
  // lower hull: wider, dark grey, with the thick nation band
  m.box(x0-t*1.6,y0,z0-t*1.6, x1+t*1.6,y0+ph*0.55,z1+t*1.6, PAL.metalD,0,0);
  m.box(x0-t*1.75,y0+ph*0.08,z0-t*1.75, x1+t*1.75,y0+ph*0.52,z1+t*1.75, N,1.0,0);
  // upper deck: lighter grey step
  m.box(x0-t*0.8,y0+ph*0.55,z0-t*0.8, x1+t*0.8,y0+ph,z1+t*0.8, PAL.metal,0,0);
  // deck rail posts along the front and back edges
  const rh=ph*0.35, rr=Math.max(0.015,span*0.008);
  for(let k=0;k<=6;k++){ const x=x0-t*0.6+(x1-x0+t*1.2)*k/6;
    m.box(x-rr,y0+ph,z1+t*0.5-rr, x+rr,y0+ph+rh,z1+t*0.5+rr, PAL.metalL,0,0);
    m.box(x-rr,y0+ph,z0-t*0.5-rr, x+rr,y0+ph+rh,z0-t*0.5+rr, PAL.metalL,0,0); }
  m.box(x0-t*0.6,y0+ph+rh-rr,z1+t*0.5-rr, x1+t*0.6,y0+ph+rh+rr,z1+t*0.5+rr, PAL.metalL,0,0);
  m.box(x0-t*0.6,y0+ph+rh-rr,z0-t*0.5-rr, x1+t*0.6,y0+ph+rh+rr,z0-t*0.5+rr, PAL.metalL,0,0);
  if(opts.flag!==false){
    const px=x0+t, pz=z0+t, top=Math.max(y1+ph+span*0.2, y0+span*0.7);
    const r=Math.max(0.025, span*0.012), fw=span*0.28, fh=span*0.16;
    m.cyl(px,y0+ph,top,pz, r, 5, "#c8c8c8",0,0);
    m.box(px+r,top-fh,pz-r*0.6, px+r+fw,top,pz+r*0.6, N,1.0,0);
    m.box(px-r*1.6,top,pz-r*1.6, px+r*1.6,top+r*3,pz+r*1.6, "#d8b43c",0,0);
  }
  return out.concat(m.data());
}
function buildAllBuildingMeshes(){
  const out={};
  const makers={
    factory:meshFactory, mine:meshMine, oilwell:meshOilwell, power:meshPower, farm:meshFarm,
    bank:meshBank, market:meshMarket, lab:meshLab, uni:meshUni, hospitalb:meshHospital,
    bunker:meshBunker, aa_bat:meshAABat, coastal:meshCoastal, radar_stn:meshRadar, silo:meshSilo,
    airfieldb:meshAirfield, spyhq:meshSpy, propaganda:meshProp, wonder:meshWonder
  };
  for(const k of Object.keys(makers)){
    for(const lv of [1,2,3]){
      out[buildingModelId(k,lv)] = makers[k](lv);
    }
  }
  out.bld_mil = meshMilBase(1);
  out.bld_mil_L2 = meshMilBase(2);
  out.bld_mil_L3 = meshMilBase(3);
  out.bld_nav = meshNavBase(1);
  out.bld_nav_L2 = meshNavBase(2);
  out.bld_nav_L3 = meshNavBase(3);
  const mods=["barracks","depot","airfield","hospital","defenses","supply","radar","drydock","marines","coastal","subpens"];
  for(const id of mods) out["bld_mod_"+id]=meshMod(id);
  for(const k of Object.keys(out)){
    try{ out[k]=hqNationize(out[k], k.indexOf("bld_mod_")===0?{flag:false}:{}); }catch(e){}
  }
  return out;
}

function hqInstallMeshes(){
  if(typeof UnitMesh==="undefined") return;
  const units=buildAllUnitMeshes();
  const blds=buildAllBuildingMeshes();
  UnitMesh.meshes = UnitMesh.meshes||{};
  for(const k of Object.keys(units)) UnitMesh.meshes[k]=units[k];
  for(const k of Object.keys(blds)) UnitMesh.meshes[k]=blds[k];
  UnitMesh.stride=HQ_STRIDE;
  UnitMesh.hq=true;
  UnitMesh.ready=true;
}

function hqCompileGL(){
  if(typeof UnitGL==="undefined"||!UnitGL.gl) return false;
  const gl=UnitGL.gl;
  const vs=`
attribute vec3 aPos; attribute vec3 aNrm; attribute vec3 aCol; attribute float aAcc; attribute float aBone;
attribute vec3 iPos; attribute vec3 iCol; attribute float iScl; attribute float iRot; attribute float iBob;
attribute float iPhase; attribute float iAnim;
uniform vec2 uRes; uniform float uOutline;
varying vec3 vCol;
vec3 rotX(vec3 p, float ang){ float c=cos(ang), s=sin(ang); return vec3(p.x, c*p.y-s*p.z, s*p.y+c*p.z); }
vec3 rotY(vec3 p, float ang){ float c=cos(ang), s=sin(ang); return vec3(c*p.x+s*p.z, p.y, -s*p.x+c*p.z); }
vec3 rotZ(vec3 p, float ang){ float c=cos(ang), s=sin(ang); return vec3(c*p.x-s*p.y, s*p.x+c*p.y, p.z); }
vec3 skin(vec3 p, float bone, float phase, float anim){
  float sw=sin(phase);
  vec3 j; float ang;
  if(bone>0.5 && bone<1.5){ j=vec3(-0.11,0.90,0.0); p=j+rotX(p-j, 0.55*sw); }
  else if(bone<2.5 && bone>1.5){ j=vec3(0.11,0.90,0.0); p=j+rotX(p-j, -0.55*sw); }
  else if(bone<3.5 && bone>2.5){ j=vec3(-0.28,1.36,0.0); p=j+rotX(p-j, -0.45*sw); }
  else if(bone<4.5 && bone>3.5){
    j=vec3(0.28,1.36,0.0);
    ang = anim>0.05 ? (-1.05+anim*0.35) : 0.45*sw;
    p=j+rotX(p-j, ang);
  }
  else if(bone<5.5 && bone>4.5){ j=vec3(0.0,1.50,0.0); p=j+rotX(p-j, 0.08*sw); }
  else if(bone<6.5 && bone>5.5){
    j=vec3(0.28,1.36,0.0);
    ang = anim>0.05 ? (-1.05+anim*0.35) : 0.45*sw;
    p=j+rotX(p-j, ang);
  }
  else if(bone<7.5 && bone>6.5){ j=vec3(0.0,1.05,0.0); p=j+rotX(p-j, phase); }
  else if(bone<8.5 && bone>7.5){ j=vec3(0.0,1.10,0.0); p=j+rotY(p-j, phase); }
  else if(bone<9.5 && bone>8.5){ p=rotZ(p, phase); }
  return p;
}
void main(){
  vec3 p=skin(aPos, aBone, iPhase, iAnim);
  vec3 n=skin(aPos+aNrm*0.05, aBone, iPhase, iAnim)-p;
  float c=cos(iRot), s=sin(iRot);
  p=vec3(c*p.x+s*p.z, p.y, -s*p.x+c*p.z);
  n=vec3(c*n.x+s*n.z, n.y, -s*n.x+c*n.z);
  p.y+=iBob;
  if(uOutline>0.5) p+=normalize(n+vec3(0.001))*0.075;
  p*=iScl;
  vec3 base=mix(aCol, iCol, clamp(aAcc,0.0,1.0));
  n=normalize(n);
  float amb=0.36;
  float diff=0.72*max(0.0, dot(n, normalize(vec3(0.40,0.88,0.32))));
  float fill=0.14*max(0.0, dot(n, normalize(vec3(-0.3,0.2,-0.4))));
  float top=0.10*pow(max(0.0,n.y),3.0);
  vCol = uOutline>0.5 ? vec3(0.05,0.06,0.08) : min(base*(amb+diff+fill)+vec3(top), vec3(1.0));
  vec2 scr=iPos.xy + vec2(p.x, -p.y - p.z*0.35);
  vec2 clip=(scr/uRes)*2.0-1.0;
  gl_Position=vec4(clip.x, -clip.y, (iPos.z+p.z)*0.001 + (uOutline>0.5?-0.0004:0.0), 1.0);
}`;
  const fs=`precision mediump float; varying vec3 vCol; void main(){ gl_FragColor=vec4(vCol,1.0); }`;
  const vsO=gl.createShader(gl.VERTEX_SHADER); gl.shaderSource(vsO,vs); gl.compileShader(vsO);
  if(!gl.getShaderParameter(vsO,gl.COMPILE_STATUS)){ UnitGL.shaderLog=gl.getShaderInfoLog(vsO)||"hq vs"; return false; }
  const fsO=gl.createShader(gl.FRAGMENT_SHADER); gl.shaderSource(fsO,fs); gl.compileShader(fsO);
  if(!gl.getShaderParameter(fsO,gl.COMPILE_STATUS)){ UnitGL.shaderLog=gl.getShaderInfoLog(fsO)||"hq fs"; return false; }
  const p=gl.createProgram(); gl.attachShader(p,vsO); gl.attachShader(p,fsO); gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS)){ UnitGL.shaderLog=gl.getProgramInfoLog(p)||"hq link"; return false; }
  UnitGL.prog=p;
  UnitGL.loc={
    aPos:gl.getAttribLocation(p,"aPos"), aNrm:gl.getAttribLocation(p,"aNrm"),
    aCol:gl.getAttribLocation(p,"aCol"), aAcc:gl.getAttribLocation(p,"aAcc"), aBone:gl.getAttribLocation(p,"aBone"),
    iPos:gl.getAttribLocation(p,"iPos"), iCol:gl.getAttribLocation(p,"iCol"),
    iScl:gl.getAttribLocation(p,"iScl"), iRot:gl.getAttribLocation(p,"iRot"), iBob:gl.getAttribLocation(p,"iBob"),
    iPhase:gl.getAttribLocation(p,"iPhase"), iAnim:gl.getAttribLocation(p,"iAnim"),
    uRes:gl.getUniformLocation(p,"uRes"), uOutline:gl.getUniformLocation(p,"uOutline")
  };
  return true;
}
function hqUploadMeshes(){
  if(typeof UnitGL==="undefined"||!UnitGL.gl||!UnitMesh||!UnitMesh.meshes)return;
  const gl=UnitGL.gl;
  UnitGL.meshes={};
  const S=HQ_STRIDE*4;
  for(const k of Object.keys(UnitMesh.meshes)){
    const src=UnitMesh.meshes[k];
    const ab=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,ab);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(src), gl.STATIC_DRAW);
    UnitGL.meshes[k]={buf:ab, n:src.length/HQ_STRIDE, stride:S};
  }
  UnitGL.ibuf=gl.createBuffer();
  UnitGL.maxInst=UnitGL.maxInst||256;
  UnitGL.data=new Float32Array(UnitGL.maxInst*12);
}

function hqSkinCPU(x,y,z, bone, phase, anim){
  const rotX=(p,ang)=>{const c=Math.cos(ang),s=Math.sin(ang); return [p[0], c*p[1]-s*p[2], s*p[1]+c*p[2]];};
  const rotY=(p,ang)=>{const c=Math.cos(ang),s=Math.sin(ang); return [c*p[0]+s*p[2], p[1], -s*p[0]+c*p[2]];};
  const rotZ=(p,ang)=>{const c=Math.cos(ang),s=Math.sin(ang); return [c*p[0]-s*p[1], s*p[0]+c*p[1], p[2]];};
  const add=(j,p)=>[j[0]+p[0], j[1]+p[1], j[2]+p[2]];
  const sub=(p,j)=>[p[0]-j[0], p[1]-j[1], p[2]-j[2]];
  let p=[x,y,z];
  const sw=Math.sin(phase||0);
  if(bone>0.5&&bone<1.5){ const j=[-0.11,0.90,0]; p=add(j,rotX(sub(p,j),0.55*sw)); }
  else if(bone<2.5&&bone>1.5){ const j=[0.11,0.90,0]; p=add(j,rotX(sub(p,j),-0.55*sw)); }
  else if(bone<3.5&&bone>2.5){ const j=[-0.28,1.36,0]; p=add(j,rotX(sub(p,j),-0.45*sw)); }
  else if(bone<4.5&&bone>3.5){ const j=[0.28,1.36,0]; const ang=(anim>0.05)?(-1.05+anim*0.35):0.45*sw; p=add(j,rotX(sub(p,j),ang)); }
  else if(bone<5.5&&bone>4.5){ const j=[0,1.50,0]; p=add(j,rotX(sub(p,j),0.08*sw)); }
  else if(bone<6.5&&bone>5.5){ const j=[0.28,1.36,0]; const ang=(anim>0.05)?(-1.05+anim*0.35):0.45*sw; p=add(j,rotX(sub(p,j),ang)); }
  else if(bone<7.5&&bone>6.5){ const j=[0,1.05,0]; p=add(j,rotX(sub(p,j),phase||0)); }
  else if(bone<8.5&&bone>7.5){ const j=[0,1.10,0]; p=add(j,rotY(sub(p,j),phase||0)); }
  else if(bone<9.5&&bone>8.5){ p=rotZ(p,phase||0); }
  return p;
}

function installHQDraw(){
  if(typeof Unit3D==="undefined") return;
  /* v2.10: the soft ground shadow was a new radial gradient per figure per frame (hundreds a frame late
     in a war). Now each size (1/8 steps) is drawn once into a small picture and copied: same gradient. */
  const _shC=new Map();
  Unit3D.drawShadow=function(ctx,x,y,s){
    if(!window.__gfx10off) try{
      const dpr=Math.min(2,(typeof view!=="undefined"&&view.dpr)||1);
      const sq=Math.max(0.125,Math.round(s*8)/8), key=sq+"|"+dpr;
      let e=_shC.get(key);
      if(!e){ const rx=10*sq, W=Math.ceil(2*rx*dpr)+4, H=Math.ceil(2*rx*dpr)+4;
        const cv=document.createElement("canvas"); cv.width=W; cv.height=H; const c=cv.getContext("2d");
        c.setTransform(dpr,0,0,dpr,W/2,H/2);
        const g=c.createRadialGradient(0,0,0,0,0,10*sq); g.addColorStop(0,"rgba(0,0,0,0.38)"); g.addColorStop(1,"rgba(0,0,0,0)");
        c.fillStyle=g; c.beginPath(); c.ellipse(0,0,8.5*sq,2.8*sq,0,0,Math.PI*2); c.fill();
        e={cv,w:W/dpr,h:H/dpr}; if(_shC.size>400) _shC.clear(); _shC.set(key,e); }
      const k=s/sq; ctx.drawImage(e.cv, x-e.w/2*k, y+3-e.h/2*k, e.w*k, e.h*k); return;
    }catch(err){}
    ctx.save();
    const g=ctx.createRadialGradient(x, y+3, 0, x, y+3, 10*s);
    g.addColorStop(0,"rgba(0,0,0,0.38)");
    g.addColorStop(1,"rgba(0,0,0,0)");
    ctx.fillStyle=g;
    ctx.beginPath(); ctx.ellipse(x, y+3, 8.5*s, 2.8*s, 0, 0, Math.PI*2); ctx.fill();
    ctx.restore();
  };
  Unit3D.drawMesh=function(ctx, typ, px, py, scl, rot, bob, col, alpha, phase, anim){
    if(typeof UnitMesh!=="undefined") UnitMesh.init();
    const mesh=(UnitMesh.meshes&&(UnitMesh.meshes[typ]||UnitMesh.meshes.rifle));
    if(!mesh||!mesh.length)return;
    const stride=(UnitMesh.stride||HQ_STRIDE);
    const rgb=this._hex?this._hex(col):[0.4,0.45,0.5];
    const cr=Math.cos(rot||0), sr=Math.sin(rot||0);
    const L=[0.40,0.88,0.32], llen=Math.hypot(L[0],L[1],L[2])||1;
    const lx=L[0]/llen, ly=L[1]/llen, lz=L[2]/llen;
    const faces=[];
    for(let i=0;i<mesh.length;i+=stride*3){
      const pts=[]; let depth=0; let r=0,g=0,b=0, acc=0;
      let nx=0,ny=0,nz=0;
      for(let k=0;k<3;k++){
        const o=i+k*stride;
        let x=mesh[o], y=mesh[o+1], z=mesh[o+2];
        const sk=hqSkinCPU(x,y,z, mesh[o+10]||0, phase||0, anim||0);
        x=sk[0]; y=sk[1]+(bob||0); z=sk[2];
        const rx=cr*x+sr*z, rz=-sr*x+cr*z;
        const sx=px+rx*scl, sy=py+(-y - rz*0.35)*scl;
        depth+=sy+rz*scl;
        pts.push(sx,sy);
        r+=mesh[o+6]; g+=mesh[o+7]; b+=mesh[o+8]; acc+=mesh[o+9]||0;
        nx+=mesh[o+3]; ny+=mesh[o+4]; nz+=mesh[o+5];
      }
      const rnx=cr*nx+sr*nz, rnz=-sr*nx+cr*nz;
      const nd=Math.hypot(rnx,ny,rnz)||1;
      const lit=0.36+0.72*Math.max(0,(rnx*lx+ny*ly+rnz*lz)/nd)+0.14*Math.max(0,(-0.3*rnx+0.2*ny-0.4*rnz)/nd/0.54)+0.04;
      const a=acc/3;
      const col3=[
        (r/3)*(1-a)+rgb[0]*a,
        (g/3)*(1-a)+rgb[1]*a,
        (b/3)*(1-a)+rgb[2]*a
      ];
      faces.push({pts, depth:depth/3, col:this._shade(col3, lit), back:(rnx*0+ny*0.35+rnz*1)< -0.08});
    }
    faces.sort((a,b)=>a.depth-b.depth);
    ctx.save();
    ctx.globalAlpha=alpha==null?1:alpha;
    ctx.lineJoin="round";
    if(Unit3D._spriteMode){
      // sprite-cache render (no-WebGL fallback): fill only, seams closed with the face's own colour;
      // the cache adds one clean silhouette outline afterwards (per-face dark strokes turned tiny models into blobs)
      ctx.lineWidth=Math.max(0.6, scl*0.012);
      for(const f of faces){ if(f.back) continue;
        ctx.beginPath(); ctx.moveTo(f.pts[0],f.pts[1]); ctx.lineTo(f.pts[2],f.pts[3]); ctx.lineTo(f.pts[4],f.pts[5]); ctx.closePath();
        ctx.fillStyle=f.col; ctx.strokeStyle=f.col; ctx.fill(); ctx.stroke(); }
      ctx.restore(); return;
    }
    // subtle outline
    ctx.lineWidth=Math.max(0.9, scl*0.055);
    ctx.strokeStyle="rgba(8,10,14,0.55)";
    for(const f of faces){
      if(f.back) continue;
      ctx.beginPath();
      ctx.moveTo(f.pts[0],f.pts[1]); ctx.lineTo(f.pts[2],f.pts[3]); ctx.lineTo(f.pts[4],f.pts[5]);
      ctx.closePath(); ctx.stroke();
    }
    ctx.lineWidth=Math.max(0.35, scl*0.025);
    for(const f of faces){
      if(f.back) continue;
      ctx.beginPath();
      ctx.moveTo(f.pts[0],f.pts[1]); ctx.lineTo(f.pts[2],f.pts[3]); ctx.lineTo(f.pts[4],f.pts[5]);
      ctx.closePath();
      ctx.fillStyle=f.col;
      ctx.strokeStyle="rgba(10,12,16,0.22)";
      ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  };

  if(typeof UnitGL!=="undefined"){
    const _draw=UnitGL.draw.bind(UnitGL);
    UnitGL.draw=function(now){
      if(!this.ok||!this.gl||!this.prog||this.loc.aCol==null){ _draw(now); return; }
      if(typeof unitStyle==="function" && unitStyle()==="nato"){ this._clear(); return; }
      const gl=this.gl;
      if(this.w!==view.cssW||this.h!==view.cssH){ this.resize(); this._blank=false; }
      if(this._blank&&typeof collectUnitFigures==="function"&&!hqAnyBig(now)) return;   // v2.6: canvas already empty
      gl.viewport(0,0,this.canv.width,this.canv.height);
      gl.clearColor(0,0,0,0);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
      gl.disable(gl.CULL_FACE);
      const groups={};
      const add=(typ,x,y,z,col,scl,rot,bob,phase,anim)=>{
        typ=typ||"rifle";
        if(!this.meshes[typ]) typ="rifle";
        if(!groups[typ]) groups[typ]=[];
        groups[typ].push(x,y,z,col[0],col[1],col[2],scl,rot,bob,phase||0,anim||0,0);
      };
      const figs=typeof collectUnitFigures==="function"?collectUnitFigures(now):[];
      let nGL=0;
      for(const f of figs){
        if(f.ghost) continue;
        if(f.scl<HQ_TINY||hqUnderLabel(f)) continue;     // v2.6: tiny figures are cached 2D sprites (drawAndHit), not 3D draws; v2.7: so are figures under a country name
        add(f.typ,f.x,f.y,0,this._hex(f.col),f.scl,f.rot,f.bob,f.phase,f.anim); nGL++;
      }
      gl.useProgram(this.prog);
      gl.uniform2f(this.loc.uRes, view.cssW, view.cssH);
      const va=this.is2
        ?(loc,sz,st,off,div)=>{ if(loc<0)return; gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc,sz,gl.FLOAT,false,st,off); gl.vertexAttribDivisor(loc,div); }
        :(loc,sz,st,off,div)=>{ if(loc<0)return; gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc,sz,gl.FLOAT,false,st,off); this.ext.vertexAttribDivisorANGLE(loc,div); };
      const VS=HQ_STRIDE*4, IS=48;
      for(const typ of Object.keys(groups)){
        const arr=groups[typ];
        const n=arr.length/12; if(!n)continue;
        const mesh=this.meshes[typ]; if(!mesh)continue;
        gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
        va(this.loc.aPos, 3, VS, 0, 0);
        va(this.loc.aNrm, 3, VS, 12, 0);
        va(this.loc.aCol, 3, VS, 24, 0);
        va(this.loc.aAcc, 1, VS, 36, 0);
        va(this.loc.aBone, 1, VS, 40, 0);
        const instN=Math.min(n,this.maxInst);
        const f=this.data;
        for(let i=0;i<instN*12;i++) f[i]=arr[i];
        gl.bindBuffer(gl.ARRAY_BUFFER, this.ibuf);
        gl.bufferData(gl.ARRAY_BUFFER, f.subarray(0, instN*12), gl.DYNAMIC_DRAW);
        va(this.loc.iPos, 3, IS, 0, 1);
        va(this.loc.iCol, 3, IS, 12, 1);
        va(this.loc.iScl, 1, IS, 24, 1);
        va(this.loc.iRot, 1, IS, 28, 1);
        va(this.loc.iBob, 1, IS, 32, 1);
        va(this.loc.iPhase, 1, IS, 36, 1);
        va(this.loc.iAnim, 1, IS, 40, 1);
        // outline pass
        gl.uniform1f(this.loc.uOutline, 1);
        gl.depthMask(false);
        if(this.is2) gl.drawArraysInstanced(gl.TRIANGLES, 0, mesh.n, instN);
        else this.ext.drawArraysInstancedANGLE(gl.TRIANGLES, 0, mesh.n, instN);
        gl.depthMask(true);
        gl.uniform1f(this.loc.uOutline, 0);
        if(this.is2) gl.drawArraysInstanced(gl.TRIANGLES, 0, mesh.n, instN);
        else this.ext.drawArraysInstancedANGLE(gl.TRIANGLES, 0, mesh.n, instN);
      }
      this._blank=nGL===0;
    };
  }
}
/* v2.6: figures smaller than this (globe / zoomed-out map) are drawn from the 2D sprite cache:
   they are a few pixels tall, and hundreds of them cost the software-WebGL path ~90 ms a frame. */
var HQ_TINY=3.4;
var _hqBigT=-1, _hqBig=false;
function hqAnyBig(now){
  if(now-_hqBigT<250) return _hqBig; _hqBigT=now;
  const figs=collectUnitFigures(now); _hqBig=figs.some(f=>!f.ghost&&f.scl>=HQ_TINY); return _hqBig;
}

/* v2.7: is a figure (model standing at x,y, ~2.3 x its scale tall) under a country name? Names are
   painted on the 2D map after the troops, but the WebGL layer sits above the 2D map, so such figures
   are drawn from the 2D sprite cache instead (same look) and the name stays readable on top. */
function hqUnderLabel(f){
  const R=state._natLabelRects; if(!R||!R.length) return false;
  const s=f.scl||9, x0=f.x-s*1.1, x1=f.x+s*1.1, y0=f.y-s*2.4, y1=f.y+s*0.5;
  for(let i=0;i<R.length;i++){ const r=R[i]; if(x1>r.x-3&&x0<r.x+r.w+3&&y1>r.y-3&&y0<r.y+r.h+3) return true; }
  return false;
}
/* v1.7.1: keep bases (and the troops parked by them) off the big country-name labels. */
function hqLabelDodge(x,y,pad){
  pad=pad||10;
  for(const r of (state._natLabelRects||[])){
    if(x>r.x-pad && x<r.x+r.w+pad && y>r.y-pad*1.5 && y<r.y+r.h+pad*2.2) return {x, y:r.y+r.h+pad*2.2};
  }
  return {x,y};
}
/* v1.8 declutter: other countries' buildings only when zoomed well in (or that country is selected);
   enemy bases show whenever units do. Your own are always shown. */
function gfxShowForeignBldg(owner, isBase){
  if(owner===state.player) return true;
  if(owner===state.selected && state.selected!==state.player) return true;
  const deep=state.globeOn ? (typeof globe!=="undefined"&&globe.r>Math.min(view.cssW,view.cssH)*1.6) : view.scale>=4;
  if(deep) return true;
  if(isBase && state.player>=0 && typeof atWar==="function" && atWar(state.player,owner)) return typeof combatShowUnits==="function"?combatShowUnits():true;
  return false;
}
function collectBaseFigures(now){
  const out=[];
  if(!state.bases)return out;
  const figS=(typeof figureScale==="function"?figureScale():1)*1.35;
  const showAll=typeof combatShowUnits==="function"?combatShowUnits():true;
  const colOf=nat=>(typeof displayColor==="function"?displayColor(nat):nat&&nat.color)||"#888";
  const t=(now||performance.now())/1000;
  state._baseHits=[];   // v2.8: rebuilt every frame (it used to grow by one box per visible base per frame, forever)
  for(const b of state.bases){
    if(typeof ensureBaseMods==="function") ensureBaseMods(b);
    const p=provinces[b.pid]; if(!p)continue;
    if(!showAll && b.owner!==state.player) continue;
    if(!gfxShowForeignBldg(b.owner,true)) continue;
    const offX=b.kind==="nav"?10:-12, offY=b.kind==="nav"?8:-18;
    // place in world, not screen — use province + small offset in world units
    const _bw=baseWorldPos(b), wx=_bw.x, wy=_bw.y;
    const scr=typeof scrOf==="function"?scrOf(wx,wy):{x:wx,y:wy,vis:true};
    if(!scr||!scr.vis)continue;
    { const d=hqLabelDodge(scr.x,scr.y); scr.x=d.x; scr.y=d.y; }
    if(scr.x<-50||scr.y<-50||scr.x>view.cssW+50||scr.y>view.cssH+50)continue;
    const nat=nations[b.owner];
    const col=nat?colOf(nat):"#888";
    const lv=b.level||1;
    const typ=b.kind==="nav" ? (lv>=3?"bld_nav_L3":lv>=2?"bld_nav_L2":"bld_nav")
                             : (lv>=3?"bld_mil_L3":lv>=2?"bld_mil_L2":"bld_mil");
    const scl=11*figS*(1+(lv-1)*0.08); // v1.7: smaller bases
    const ghost=(b.buildLeft||0)>0 && !b.pendingModule && !b.pendingLevel;
    out.push({typ,x:scr.x,y:scr.y,scl,rot:0,bob:0,col,ghost,base:true,bid:b.id,phase:0,anim:0});
    const rad=14*figS;
    state._baseHits.push({bid:b.id,x:scr.x-rad,y:scr.y-rad*1.5,w:rad*2,h:rad*2.2});
    // modules around the compound
    const mods=Object.keys(b.modules||{}).filter(k=>b.modules[k]);
    mods.forEach((mid,i)=>{
      const mul=(typeof modelSizeMul==="function"?modelSizeMul():0.275);
      const ang=i*0.9, rr=(16+i*1.5)*mul;
      const sx=scr.x+Math.cos(ang)*rr, sy=scr.y+8+Math.sin(ang)*rr*0.6;
      const mtyp="bld_mod_"+mid;
      out.push({typ:mtyp,x:sx,y:sy,scl:scl*0.55,rot:0,bob:0,col,ghost:false,base:true,bid:b.id,phase:t*(mid==="radar"?1.5:0),anim:0});
    });
  }
  return out;
}

/* v1.8 perf + declutter: when zoomed out, a parked stack of the same unit type in one province
   is drawn as one model with a "×N" badge (zoom in and every unit is drawn on its own again). */
function gfxMergeStacks(figs){
  state._stackBadges=[];
  const close=typeof combatZoomedIn==="function"?combatZoomedIn():true;
  if(close) return figs;
  const groups=new Map(), out=[];
  for(const f of figs){
    if(f.uid==null||f.base||f.mark){ out.push(f); continue; }
    const u=typeof unitById==="function"?unitById(f.uid):null;
    if(!u){ out.push(f); continue; }
    const parked=!(u.dest>=0&&u.dest!==u.pid)&&!u._firing&&u.aimId==null;
    if(!parked){ out.push(f); continue; }
    const k=u.owner+"|"+u.pid+"|"+f.typ;
    let g=groups.get(k); if(!g){ g={f,uids:new Set(),n:0}; groups.set(k,g); out.push(f); }
    if(!g.uids.has(f.uid)){ g.uids.add(f.uid); }
  }
  const me=state.player;
  for(const g of groups.values()){ const n=g.uids.size; if(n<2) continue;
    const o=g.f.owner; if(o!==me && !(me>=0&&typeof atWar==="function"&&atWar(me,o))) continue;   // badges only for you and your enemies
    state._stackBadges.push({x:g.f.x,y:g.f.y,n,col:g.f.col,scl:g.f.scl}); }
  return out;
}
function installHQCollectors(){
  // richer civic buildings with level variants
  collectBuildingFigures=function(now){
    const out=[];
    state._bldHits=[];
    if(!state.buildings)return out;
    const figS=(typeof figureScale==="function"?figureScale():1)*1.35;
    const showAll=typeof combatShowUnits==="function"?combatShowUnits():true;
    const t=(now||performance.now())/1000;
    for(const b of state.buildings){
      if(typeof ensureBldg==="function") ensureBldg(b);
      const p=provinces[b.pid]; if(!p)continue;
      if(!showAll && b.owner!==state.player) continue;
      if(!gfxShowForeignBldg(b.owner,false)) continue;
      const w=typeof bldgWorldPos==="function"?bldgWorldPos(b):{x:p.cx,y:p.cy};
      const scr=typeof scrOf==="function"?scrOf(w.x,w.y):{x:w.x,y:w.y,vis:true};
      if(!scr||!scr.vis)continue;
      if(scr.x<-50||scr.y<-50||scr.x>view.cssW+50||scr.y>view.cssH+50)continue;
      const nat=nations[b.owner];
      const col=nat?(typeof displayColor==="function"?displayColor(nat):nat.color):"#888";
      const typ=buildingModelId(b.kind, b.level||1);
      const scl=11.5*figS*(b.kind==="wonder"?1.3:b.kind==="silo"||b.kind==="uni"?1.12:1); // v1.7: smaller buildings
      const ghost=(b.buildLeft||0)>0 || b.on===false || (b.hp||0)<=0;
      let phase=0;
      if(b.kind==="oilwell") phase=t*2.4;
      else if(b.kind==="radar_stn") phase=t*1.5;
      else if(b.kind==="factory") phase=t;
      out.push({typ,x:scr.x,y:scr.y,z:0,scl,rot:0,bob:0,col,ghost,bld:b.id,phase,anim:0});
      const rad=13*figS;
      state._bldHits.push({bid:b.id,x:scr.x-rad,y:scr.y-rad*1.6,w:rad*2,h:rad*2.2});
    }
    return out;
  };

  const _cuf=typeof collectUnitFigures==="function"?collectUnitFigures:null;
  collectUnitFigures=function(now){
    let figs=_cuf?(_cuf(now)||[]):[];
    figs=figs.filter(f=>!(f.base && (f.typ==="tent"||f.typ==="dd")));
    figs=figs.concat(collectBaseFigures(now));
    const t=(now||performance.now())/1000;
    for(const f of figs){
      if(f.phase==null){
        const u=(f.uid!=null && typeof unitById==="function")?unitById(f.uid):null;
        if(u){
          const typ=typeof normType==="function"?normType(u.type):(u.type||"rifle");
          const loco=u.loco||(typeof unitLocomotion==="function"?unitLocomotion(typ):"walk");
          const moving=u.dest>=0&&u.dest!==u.pid&&!(u._hold)&&!u._firing;
          if(loco==="walk") f.phase=moving?(t*8+(u.id||0)):0;
          else if(loco==="drive") f.phase=moving?(t*10):0;
          else if(loco==="fly") f.phase=t*14;
          else if(loco==="sail") f.phase=t*1.5;
          else f.phase=0;
          f.anim=(u.recoil||0)+(u._firing||u.aimId!=null?0.7:0);
          // slightly taller, better-proportioned figures
          if(loco==="walk"||!loco) f.scl=(f.scl||10)*0.78;
        } else {
          f.phase=f.phase||0; f.anim=f.anim||0;
        }
      }
    }
    // v2.2: a small readability bump at normal zoom (still Tiny); bases/marks keep their size
    if(typeof combatZoomedIn!=="function"||combatZoomedIn()) for(const f of figs) if(f.uid!=null&&!f.base&&!f.mark&&f.scl) f.scl*=1.15;
    return gfxMergeStacks(figs);
  };

  if(typeof Unit3D!=="undefined"){
    Unit3D.drawAndHit=function(ctx, now){
      const nato=typeof unitStyle==="function" && unitStyle()==="nato";
      const useGL=typeof UnitGL!=="undefined" && UnitGL.ok && !nato;
      const figs=typeof collectUnitFigures==="function"?collectUnitFigures(now):[];
      const hits=[];
      if(!nato && figs.length<900 && (typeof combatZoomedIn==="function"?combatZoomedIn():true)){
        const rings=new Map();
        for(const f of figs){ if(f.uid==null||f.base||f.mark||f.loco==="fly") continue;
          let r=rings.get(f.uid); if(!r){ r={x0:f.x,x1:f.x,y:f.y,col:f.col,s:Math.max(0.7,(f.scl||8)/10)}; rings.set(f.uid,r); }
          r.x0=Math.min(r.x0,f.x); r.x1=Math.max(r.x1,f.x); r.y=Math.max(r.y,f.y); }
        // batched: one path per nation colour plus one dark rim path
        const byCol=new Map(), rim=new Path2D();
        for(const r of rings.values()){ const cx=(r.x0+r.x1)/2, rx=Math.max(7.5*r.s,(r.x1-r.x0)/2+5.5*r.s), ry=Math.max(2.6*r.s,rx*0.32);
          const k=r.col||"#888"; let P=byCol.get(k); if(!P){ P=new Path2D(); byCol.set(k,P); }
          P.moveTo(cx+rx,r.y+2.5); P.ellipse(cx,r.y+2.5,rx,ry,0,0,Math.PI*2);
          rim.moveTo(cx+rx+1.1,r.y+2.5); rim.ellipse(cx,r.y+2.5,rx+1.1,ry+1.1,0,0,Math.PI*2); }
        ctx.save(); ctx.globalAlpha=0.55; ctx.lineWidth=0.8; ctx.strokeStyle="rgba(0,0,0,0.8)"; ctx.stroke(rim); ctx.lineWidth=1.3;
        for(const [k,P] of byCol){ ctx.fillStyle=k; ctx.strokeStyle=k; ctx.globalAlpha=0.30; ctx.fill(P); ctx.globalAlpha=0.95; ctx.stroke(P); }
        ctx.restore();
      }
      if(!nato){
        for(const f of figs){
          const s=Math.max(0.7,(f.scl||8)/10);
          const yb=f.typ&&String(f.typ).indexOf("bld_")==0?4:2;
          this.drawShadow(ctx, f.x, f.y+yb, s*(String(f.typ||"").indexOf("bld_")==0?1.35:1));
          if(!useGL || f.ghost || (f.scl||9)<HQ_TINY || hqUnderLabel(f)){
            const spr=useGL&&(!f.ghost||!window.__gfx10off); if(spr) this._forceSprite=true;   // v2.10: ghosts (buildings going up) use the sprite cache too, not a full CPU re-pose every frame
            try{ this.drawMesh(ctx, f.typ||"rifle", f.x, f.y, f.scl||9, f.rot||0, f.bob||0, f.col, f.ghost?0.55:1, f.phase, f.anim); } finally{ if(spr) this._forceSprite=false; }
          }
        }
      }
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
      }
      state._unitHits=hits;
      if(state._stackBadges&&state._stackBadges.length){
        ctx.save(); ctx.font="700 9.5px 'Segoe UI',sans-serif"; ctx.textAlign="center"; ctx.textBaseline="middle";
        for(const g of state._stackBadges){
          const t="×"+g.n, w=ctx.measureText(t).width+7, x=g.x+(g.scl||9)*0.75, y=g.y-(g.scl||9)*1.1;
          ctx.fillStyle="rgba(10,14,20,0.82)"; ctx.beginPath(); if(ctx.roundRect) ctx.roundRect(x-w/2,y-6.5,w,13,6.5); else ctx.rect(x-w/2,y-6.5,w,13); ctx.fill();
          ctx.lineWidth=1.2; ctx.strokeStyle=g.col||"#ccc"; ctx.stroke();
          ctx.fillStyle="#f3ead2"; ctx.fillText(t,x,y+0.5);
        }
        ctx.restore();
      }
      const b=state.selectedBld!=null&&typeof buildingById==="function"?buildingById(state.selectedBld):null;
      if(b&&this.drawRing){
        const w=typeof bldgWorldPos==="function"?bldgWorldPos(b):null;
        const scr=w&&typeof scrOf==="function"?scrOf(w.x,w.y):null;
        if(scr&&scr.vis){
          this.drawRing(ctx,scr.x,scr.y-8,20,"#f3e2a8",true);
          const hp=Math.max(0,Math.min(1,(b.hp||0)/(b.maxHp||1)));
          ctx.save();
          ctx.fillStyle="rgba(12,16,20,0.75)";
          ctx.fillRect(scr.x-14,scr.y-30,28,4);
          ctx.fillStyle=hp<0.35?"#e25b4a":hp<0.7?"#e2b14a":"#7dce7a";
          ctx.fillRect(scr.x-14,scr.y-30,28*hp,4);
          ctx.restore();
        }
      }
    };
  }

  if(typeof drawBaseFigs==="function"){
    const _db=drawBaseFigs;
    drawBaseFigs=function(){
      // 3D models come from collectBaseFigures; keep hit boxes + HP bars only
      const show=typeof combatShowUnits==="function"?combatShowUnits():true;
      if(!state._baseHits) state._baseHits=[];
      // If collect hasn't run this frame yet, still record hits
      if(!state.bases)return;
      for(const b of state.bases){
        if(typeof ensureBaseMods==="function") ensureBaseMods(b);
        const p=provinces[b.pid]; if(!p)continue;
        if(!gfxShowForeignBldg(b.owner,true)) continue;
        const _bw=baseWorldPos(b), wx=_bw.x, wy=_bw.y;
        const c=typeof scrOf==="function"?scrOf(wx,wy):null;
        if(!c||!c.vis)continue;
        const damaged=(b.hp||100)/(b.maxHp||100);
        if(damaged<1 || state.baseTarget===b.id || state.selectedBase===b.id){
          const ctx2=typeof ctx!=="undefined"?ctx:null;
          if(!ctx2)continue;
          ctx2.save();
          const w=22, y=c.y+10;
          ctx2.fillStyle="rgba(20,16,12,0.7)";
          ctx2.fillRect(c.x-w/2,y,w,3);
          ctx2.fillStyle=damaged<0.35?"#e25b4a":damaged<0.7?"#e2b14a":"#7dce7a";
          ctx2.fillRect(c.x-w/2,y,w*Math.max(0,damaged),3);
          ctx2.restore();
        }
      }
    };
  }
}

/* v2.10 (graphics): on a software WebGL renderer (SwiftShader, llvmpipe, "Microsoft Basic Render"),
   the WebGL troops layer is drawn by the CPU over the whole screen every frame; late in a war that halved
   the frame rate (30 vs 60 fps). There the troops come from the 2D sprite cache instead (the same path as
   with WebGL off). Real GPUs keep the WebGL layer. localStorage "crownfall-unitgl" = "force" | "off". */
function hqSoftGL(G){
  try{
    if(!G||!G.ok) return;
    let pref=""; try{ pref=localStorage.getItem("crownfall-unitgl")||""; }catch(e){}
    if(pref==="force") return;
    const soft=/swiftshader|llvmpipe|softpipe|software|basic render|mesa offscreen/i.test(G.info||"");
    if(!soft&&pref!=="off") return;
    G.ok=false; G.soft=true; G.fail=(soft?"software renderer":"turned off")+": troops drawn from the 2D sprite cache";
    try{ if(G.gl){ G.gl.clearColor(0,0,0,0); G.gl.clear(G.gl.COLOR_BUFFER_BIT); } }catch(e){}
    if(G.canv) G.canv.style.display="none";
  }catch(e){}
}
function installModelsHQ(){
  // Always rebuild meshes (even if UnitMesh.init already ran)
  const _init=typeof UnitMesh!=="undefined"?UnitMesh.init.bind(UnitMesh):null;
  if(typeof UnitMesh!=="undefined"){
    UnitMesh.init=function(){
      if(this.hq && this.ready) return;
      if(_init && !this.hq){ /* skip old low-poly bake or run then replace */ }
      hqInstallMeshes();
    };
  }
  hqInstallMeshes();

  if(typeof UnitGL!=="undefined"){
    const _glInit=UnitGL.init.bind(UnitGL);
    UnitGL.init=function(){
      _glInit();
      hqSoftGL(this);
      if(this.ok){
        if(!hqCompileGL()){ this.fail=(this.fail||"")+" HQ shader failed: "+(this.shaderLog||""); this.ok=this.ok && !!this.prog; }
        else hqUploadMeshes();
      }
    };
    hqSoftGL(UnitGL);
    if(UnitGL.ok){
      if(hqCompileGL()) hqUploadMeshes();
    }
  }
  installHQDraw();
  installHQCollectors();

  if(typeof refreshCExports==="function"){
    const _r=refreshCExports;
    refreshCExports=function(){
      _r();
      const C=window.CROWNFALL||(window.CROWNFALL={});
      C.UnitMesh=typeof UnitMesh!=="undefined"?UnitMesh:C.UnitMesh;
      C.UnitGL=typeof UnitGL!=="undefined"?UnitGL:C.UnitGL;
      C.Unit3D=typeof Unit3D!=="undefined"?Unit3D:C.Unit3D;
      C.buildingModelId=buildingModelId;
      C.allBuildingModelKinds=allBuildingModelKinds;
      C.hqInstallMeshes=hqInstallMeshes;
    };
    refreshCExports();
  }
}

installModelsHQ();


import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const CELL = 1.25, ARW = ['→','↓','←','↑'];


const SAVE_PREFIX = 'game_build_base_aic_3d_vn_v1_';
let mapId='valley', cat='all', tool='belt', dir=0, angleLocked=false, map={};
let done=0, oreStock=0, coalStock=0, crystalStock=0, waterStock=0;
let powered=new Set(), powerLinks=[], powerUsed=0, powerCap=24, lowPower=false, drones=[];

const curMap = () => MAPS[mapId];
const isCore = (x,y) => { const c=curMap().core; return x>=c.x0&&x<=c.x1&&y>=c.y0&&y<=c.y1; };
const isWall = (x,y) => Boolean(curMap().walls && curMap().walls.includes(x+','+y));
const isRiver = (x,y) => curMap().river.includes(x+','+y);
const oreAt = (x,y) => curMap().ores[x+','+y] || null;

function footprint(t,x,y,d){
  const cfg=TOOLS[t]||{w:1,h:1}, swap=(t==='refiner')&&(d%2===1), w=swap?cfg.h:cfg.w, h=swap?cfg.w:cfg.h, cells=[];
  for(let dx=0;dx<w;dx++)for(let dy=0;dy<h;dy++)cells.push([x+dx,y+dy]);
  return {w,h,cells};
}
function anchorAt(x,y){ const m=map[x+','+y]; return m?(m.ref?{key:m.ref,m:map[m.ref]}:{key:x+','+y,m}):null; }
function clearAnchor(key){ const m=map[key]; if(!m||m.t==='depot')return; const [x,y]=key.split(',').map(Number); for(const [cx,cy] of footprint(m.t,x,y,m.d||0).cells) delete map[cx+','+cy]; }

function calcPower(){
  const mcfg=curMap(), src=[[mcfg.core.cx,mcfg.core.cy]];
  const poles=Object.keys(map).filter(k=>!map[k].ref&&map[k].t==='pole').map(k=>k.split(',').map(Number));
  const used=new Set(); powered=new Set(); powerLinks=[];
  for(let i=0;i<src.length;i++){
    const [x,y]=src[i];
    for(let a=-5;a<=5;a++)for(let b=-5;b<=5;b++){const nx=x+a,ny=y+b;if(nx>=0&&ny>=0&&nx<mcfg.w&&ny<mcfg.h)powered.add(nx+','+ny)}
    for(const p of poles){const pk=p.join(',');if(!used.has(pk)&&Math.max(Math.abs(p[0]-x),Math.abs(p[1]-y))<=6){used.add(pk);powerLinks.push([x,y,p[0],p[1]]);src.push(p)}}
  }
  powerCap=24; powerUsed=0;
  for(const k in map){const m=map[k];if(m.ref||!powered.has(k))continue;if(m.t==='solar')powerCap+=14*(m.lv||1);powerUsed+=TOOLS[m.t]?.pwr||0}
  lowPower=powerUsed>powerCap;
}

function saveMap(){ try{localStorage.setItem(SAVE_PREFIX+mapId,JSON.stringify({map,done,oreStock,coalStock,crystalStock,waterStock}))}catch(_){} }
function initMap(clearSave=false){
  const mcfg=curMap(); map={};
  for(let x=mcfg.core.x0;x<=mcfg.core.x1;x++)for(let y=mcfg.core.y0;y<=mcfg.core.y1;y++)map[x+','+y]={t:'depot'};
  done=oreStock=coalStock=crystalStock=waterStock=0; drones=[];
  if(clearSave)localStorage.removeItem(SAVE_PREFIX+mapId);
  else{
    try{
      const d=JSON.parse(localStorage.getItem(SAVE_PREFIX+mapId)||'null');
      if(d&&d.map){map=d.map;done=d.done||0;oreStock=d.oreStock||0;coalStock=d.coalStock||0;crystalStock=d.crystalStock||0;waterStock=d.waterStock||0;
        for(let x=mcfg.core.x0;x<=mcfg.core.x1;x++)for(let y=mcfg.core.y0;y<=mcfg.core.y1;y++)map[x+','+y]={t:'depot'}}
    }catch(_){}
  }
  calcPower(); rebuildSceneMap(); rebuildMachines(); rebuildPowerLines(); centerCamera(); updateHud();
}

const texCache={};
function getMachineTex(type,label,icon){
  const key=type+'|'+label+'|'+icon; if(texCache[key])return texCache[key];
  const c=document.createElement('canvas'); c.width=c.height=256; const ctx=c.getContext('2d');
  ctx.fillStyle='#0f172a'; ctx.fillRect(0,0,256,256);
  ctx.strokeStyle='#38bdf8'; ctx.lineWidth=10; ctx.strokeRect(10,10,236,236);
  ctx.fillStyle='#e0f2fe'; ctx.font='bold 76px system-ui'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText(icon,128,108);
  ctx.fillStyle='#7dd3fc'; ctx.font='bold 28px system-ui'; ctx.fillText(label,128,196);
  return (texCache[key]=new THREE.CanvasTexture(c));
}

const scene=new THREE.Scene(); scene.background=new THREE.Color('#090d12');
const camera=new THREE.PerspectiveCamera(44,innerWidth/innerHeight,0.2,400);
const renderer=new THREE.WebGLRenderer({antialias:true}); renderer.setSize(innerWidth,innerHeight); renderer.setPixelRatio(Math.min(devicePixelRatio,2));
document.body.appendChild(renderer.domElement);
const controls=new OrbitControls(camera,renderer.domElement); controls.enableDamping=true; controls.maxPolarAngle=Math.PI*0.46;
scene.add(new THREE.AmbientLight(0xdbeafe,0.85)); const sun=new THREE.DirectionalLight(0xffffff,1.45); sun.position.set(26,44,24); scene.add(sun);

const terrainGroup=new THREE.Group(), machineGroup=new THREE.Group(), wireGroup=new THREE.Group(), droneGroup=new THREE.Group();
scene.add(terrainGroup,machineGroup,wireGroup,droneGroup);
const previewMesh=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial({color:0x38bdf8,wireframe:true,transparent:true,opacity:0.85}));
previewMesh.visible=false; scene.add(previewMesh);

function centerCamera(){
  const m=curMap(), tx=(m.w*CELL)/2, tz=(m.h*CELL)/2;
  controls.target.set(tx,1.2,tz); camera.position.set(tx,Math.max(m.w,m.h)*1.05,tz+m.h*CELL*1.15); controls.update();
}
const datTex=new THREE.CanvasTexture(taoNenDat()); datTex.colorSpace=THREE.SRGBColorSpace;
function rebuildSceneMap(){
  terrainGroup.clear(); const m=curMap(), tileGeo=new THREE.BoxGeometry(CELL*0.95,0.18,CELL*0.95), oreGeo=new THREE.DodecahedronGeometry(CELL*0.30,0);
  for(let x=0;x<m.w;x++)for(let y=0;y<m.h;y++){
    const k=x+','+y; let col=m.baseCol, hTile=0.18, yTile=-0.09;
    if(isRiver(x,y)){col=m.riverCol;hTile=0.12;yTile=-0.20} else if(isWall(x,y)){col='#57534e';hTile=1.65;yTile=0.82}
    const tile=new THREE.Mesh(tileGeo,new THREE.MeshStandardMaterial(isRiver(x,y)||isWall(x,y)?{color:col,roughness:0.75}:{map:datTex,roughness:1}));
    tile.scale.y=hTile/0.18; tile.position.set((x+0.5)*CELL,yTile,(y+0.5)*CELL); terrainGroup.add(tile);
    const ore=oreAt(x,y);
    if(ore){const oreCol=ore==='coal'?'#475569':ore==='crystal'?'#a855f7':'#0284c7';
      const node=new THREE.Mesh(oreGeo,new THREE.MeshStandardMaterial({color:oreCol,emissive:oreCol,emissiveIntensity:0.25}));
      node.position.set((x+0.5)*CELL,0.28,(y+0.5)*CELL); terrainGroup.add(node)}
  }
  const c=m.core, coreGroup=new THREE.Group();
  coreGroup.position.set((c.x0+c.x1+1)*CELL/2,0,(c.y0+c.y1+1)*CELL/2);
  const podium=new THREE.Mesh(new THREE.BoxGeometry((c.x1-c.x0+1)*CELL*0.98,1.2,(c.y1-c.y0+1)*CELL*0.98),new THREE.MeshStandardMaterial({color:'#1e293b',metalness:0.5})); podium.position.y=0.6;
  const tower=new THREE.Mesh(new THREE.BoxGeometry((c.x1-c.x0+1)*CELL*0.44,6.2,(c.y1-c.y0+1)*CELL*0.44),new THREE.MeshStandardMaterial({color:'#0f172a',emissive:'#0369a1',emissiveIntensity:0.35})); tower.position.y=4.2;
  const crown=new THREE.Mesh(new THREE.OctahedronGeometry(1.15,0),new THREE.MeshStandardMaterial({color:'#38bdf8',emissive:'#22d3ee',emissiveIntensity:0.85})); crown.position.y=8.3;
  coreGroup.add(podium,tower,crown); terrainGroup.add(coreGroup);
}
function rebuildMachines(){
  machineGroup.clear();
  for(const k in map){
    const m=map[k]; if(m.ref||m.t==='depot')continue;
    const [x,y]=k.split(',').map(Number), cfg=TOOLS[m.t]; if(!cfg)continue;
    const {w,h}=footprint(m.t,x,y,m.d||0), h3=cfg.h3*((m.lv||1)>1?1.22:1), gMesh=new THREE.Group();
    gMesh.position.set((x+w/2)*CELL,0,(y+h/2)*CELL);
    if(m.t==='pole'){
      const spire=new THREE.Mesh(new THREE.CylinderGeometry(0.18,0.42,h3,6),new THREE.MeshStandardMaterial({color:'#38bdf8',emissive:'#0284c7',emissiveIntensity:0.7}));
      spire.position.y=h3/2; gMesh.add(spire);
    }else{
      const topMat=new THREE.MeshStandardMaterial({map:getMachineTex(m.t,cfg.name.split(' ')[0],cfg.icon)});
      const sideMat=new THREE.MeshStandardMaterial({color:lowPower&&cfg.pwr>0?'#7f1d1d':cfg.col});
      const box=new THREE.Mesh(new THREE.BoxGeometry(w*CELL*0.92,h3,h*CELL*0.92),[sideMat,sideMat,topMat,sideMat,sideMat,sideMat]);
      box.position.y=h3/2; box.rotation.y=-(m.d||0)*Math.PI/2; gMesh.add(box);
    }
    machineGroup.add(gMesh);
  }
}
function rebuildPowerLines(){
  wireGroup.clear(); const mcfg=curMap(), mat=new THREE.LineBasicMaterial({color:lowPower?0xf43f5e:0x38bdf8});
  for(const [x1,y1,x2,y2] of powerLinks){
    const pts=[new THREE.Vector3((x1+0.5)*CELL,x1===mcfg.core.cx&&y1===mcfg.core.cy?7.4:3.85,(y1+0.5)*CELL),new THREE.Vector3((x2+0.5)*CELL,3.85,(y2+0.5)*CELL)];
    wireGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),mat));
  }
}
function setAngleLock(val){ angleLocked=val; controls.enableRotate=!angleLocked; lockBtn.textContent='Khoá góc: '+(angleLocked?'Bật':'Tắt'); lockBtn.dataset.warn=angleLocked?'1':'0'; }

const raycaster=new THREE.Raycaster(), plane=new THREE.Plane(new THREE.Vector3(0,1,0),0), pointer=new THREE.Vector2(), hit=new THREE.Vector3();
let downPos=null, autoDir=true, aimPt=null, lastCell=null;
const arrow=new THREE.ArrowHelper(new THREE.Vector3(1,0,0),new THREE.Vector3(),2,0xfef08a,0.7,0.5); arrow.visible=false; scene.add(arrow);
function aim(){
  if(!aimPt){aimPt=hit.clone();return}
  const dx=hit.x-aimPt.x, dz=hit.z-aimPt.z;
  if(!autoDir||Math.hypot(dx,dz)<CELL*0.5)return;
  const d=Math.abs(dx)>Math.abs(dz)?(dx>0?0:2):(dz>0?1:3);
  aimPt=hit.clone(); if(d!==dir){dir=d;renderTools()}
}
function pickCell(e){
  const r=renderer.domElement.getBoundingClientRect();
  pointer.x=((e.clientX-r.left)/r.width)*2-1; pointer.y=-((e.clientY-r.top)/r.height)*2+1;
  raycaster.setFromCamera(pointer,camera); if(!raycaster.ray.intersectPlane(plane,hit))return null;
  const x=Math.floor(hit.x/CELL), y=Math.floor(hit.z/CELL), m=curMap();
  return (x>=0&&y>=0&&x<m.w&&y<m.h)?[x,y]:null;
}
function setHint(msg){ document.getElementById('hint').textContent=msg; }
function applyTool(x,y){
  if(isCore(x,y)||isWall(x,y))return;
  const k=x+','+y, found=anchorAt(x,y);
  if(tool==='del'){if(found)clearAnchor(found.key)}
  else if(tool==='upgrade'){if(found&&!['belt','port','splitter','depot'].includes(found.m.t))found.m.lv=2}
  else if(tool==='miner'&&!oreAt(x,y)){setHint('Khoan AIC chỉ đặt trên mỏ.');return}
  else if(tool==='pump'&&!isRiver(x,y)){setHint('Bơm nước chỉ đặt trên sông.');return}
  else{
    const {cells}=footprint(tool,x,y,dir), m=curMap();
    for(const [cx,cy] of cells){
      if(cx<0||cy<0||cx>=m.w||cy>=m.h||isCore(cx,cy)||isWall(cx,cy))return;
      }
    let d=dir;
    if(tool==='port'){d=portDir(x,y);if(d===null){setHint('Cổng xuất phải đặt sát Trụ chính.');return}}
    for(const [cx,cy] of cells){const ex=anchorAt(cx,cy); if(ex)clearAnchor(ex.key);}
    map[k]={t:tool,d,p:0,lv:1};
    for(const [cx,cy] of cells)if(cx+','+cy!==k)map[cx+','+cy]={ref:k};
  }
  calcPower(); rebuildMachines(); rebuildPowerLines(); saveMap(); updateHud();
}
renderer.domElement.addEventListener('pointerdown',e=>{if(e.button===0){downPos=[e.clientX,e.clientY];if(pickCell(e))aimPt=hit.clone()}});
renderer.domElement.addEventListener('pointermove',e=>{
  const c=pickCell(e); if(!c){previewMesh.visible=arrow.visible=false;return}
  if(!downPos||angleLocked)aim();
  if(downPos&&angleLocked&&tool==='belt'&&lastCell){const m=map[lastCell];if(m&&m.t==='belt')m.d=dir}
  const [x,y]=c, {w,h}=(tool==='del'||tool==='upgrade')?{w:1,h:1}:footprint(tool,x,y,dir);
  previewMesh.scale.set(w*CELL*0.96,0.55,h*CELL*0.96); previewMesh.position.set((x+w/2)*CELL,0.35,(y+h/2)*CELL); previewMesh.visible=true;
  arrow.setDirection(new THREE.Vector3([1,0,-1,0][dir],0,[0,1,0,-1][dir])); arrow.position.set((x+w/2)*CELL,0.9,(y+h/2)*CELL); arrow.visible=!['del','upgrade','pole','solar'].includes(tool);
  if(downPos&&angleLocked&&(tool==='belt'||tool==='del')){applyTool(x,y);lastCell=c.join(',')}
});
renderer.domElement.addEventListener('pointerup',e=>{
  if(e.button!==0||!downPos)return;
  lastCell=null; const moved=Math.hypot(e.clientX-downPos[0],e.clientY-downPos[1]); downPos=null;
  if(moved>6&&!angleLocked)return;
  const c=pickCell(e); if(c)applyTool(c[0],c[1]);
});

const mapSel=document.getElementById('mapSel');
for(const [id,cfg] of Object.entries(MAPS)){const o=document.createElement('option');o.value=id;o.textContent=cfg.name;mapSel.append(o)}
mapSel.onchange=()=>{mapId=mapSel.value;initMap(false)};
const lockBtn=document.getElementById('lockBtn'); lockBtn.onclick=()=>setAngleLock(!angleLocked);
document.getElementById('resetBtn').onclick=()=>{initMap(true);setHint('Đã làm lại map.')};

const catsEl=document.getElementById('cats'), toolsEl=document.getElementById('tools');
function renderCats(){catsEl.innerHTML='';for(const [id,label] of CATS){const b=document.createElement('button');b.textContent=label;b.dataset.active=id===cat?'1':'0';b.onclick=()=>{
    cat=id;renderCats();renderTools()};catsEl.append(b)}}
function renderTools(){
  toolsEl.innerHTML='';
  const add=(t,on,f)=>{const b=document.createElement('button');b.textContent=t;b.dataset.active=on?'1':'0';b.onclick=f;toolsEl.append(b)};
  for(const [id,c] of Object.entries(TOOLS))if(cat==='all'||c.cat===cat)add(c.icon+' '+c.name,id===tool,()=>{tool=id;renderTools()});
  add('Xoay '+ARW[dir],false,rotate);
}
function rotate(){dir=(dir+1)%4;renderTools()}
addEventListener('keydown',e=>{const k=e.key.toLowerCase();if(k==='r')rotate();if(k==='t'){autoDir=!autoDir;setHint('Tự xoay theo chuột: '+(autoDir?'Bật':'Tắt'))}if(k==='l')setAngleLock(!angleLocked)});

function portDir(x,y){
  const c=curMap().core, inY=y>=c.y0&&y<=c.y1, inX=x>=c.x0&&x<=c.x1;
  if(inY&&x===c.x0-1)return 2; if(inY&&x===c.x1+1)return 0;
  if(inX&&y===c.y0-1)return 3; if(inX&&y===c.y1+1)return 1;
  return null;
}
function updateHud(){
  document.getElementById('hud').textContent=(done>=GOAL?'Hoàn thành! ':'Giao: ')+done+' / '+GOAL+' | Điện: '+powerUsed+' / '+powerCap+(lowPower?' (QUÁ TẢI)':'')+' | Quặng: '+oreStock+' | Than: '+coalStock+' | Tinh thể: '+crystalStock+' | Nước: '+waterStock;
}
const DIR=[[1,0],[0,1],[-1,0],[0,-1]];
let tick=0;
function give(to,item){
  if(!to||to.ref)return false;
  if(to.t==='belt'||to.t==='splitter'){if(to.item)return false;to.item=item;to.moved=tick;return true}
  if(to.t==='depot'){done+=(item==='crystal'||item==='water')?2:1;return true}
  return false;
}
function takeStock(){
  if(oreStock>0){oreStock--;return 'ore'} if(coalStock>0){coalStock--;return 'coal'}
  if(crystalStock>0){crystalStock--;return 'crystal'} if(waterStock>0){waterStock--;return 'water'}
  return null;
}
function step(){
  if(done>=GOAL)return;
  tick++; const now=Date.now();
  for(const k in map){
    const m=map[k]; if(m.ref||m.t==='depot')continue;
    const [x,y]=k.split(',').map(Number), d=m.d||0, lv=m.lv||1, {w,h}=footprint(m.t,x,y,d);
    const to=map[(d===0?x+w:d===2?x-1:x+Math.floor(w/2))+','+(d===1?y+h:d===3?y-1:y+Math.floor(h/2))];
    if(m.t==='belt'){if(m.item&&m.moved!==tick&&give(to,m.item))m.item=null;continue}
    if(m.t==='splitter'){
      if(m.item&&m.moved!==tick){const ds=[d,(d+1)%4,(d+3)%4], st=m.sp||0;
        for(let i=0;i<3;i++){const nd=ds[(st+i)%3];if(give(map[(x+DIR[nd][0])+','+(y+DIR[nd][1])],m.item)){m.item=null;m.sp=(st+i+1)%3;break}}}
      continue;
    }
    if(m.t==='port'){if(!m.out)m.out=takeStock();if(m.out&&give(to,m.out))m.out=null;continue}
    if(!powered.has(k)||lowPower)continue;
    const need=Math.max(2,5-(lv-1)*2), ready=()=>{if(++m.p<need)return false;m.p=0;return true};
    if(m.t==='miner'&&oreAt(x,y)){if(ready())drones.push({x,y,kind:oreAt(x,y),s:now})}
    else if(m.t==='pump'&&isRiver(x,y)){if(ready())drones.push({x,y,kind:'water',s:now})}
    else if(m.t==='smelter'&&oreStock>=1){if(ready()){oreStock--;done+=lv}}
    else if(m.t==='refiner'&&oreStock>=2&&coalStock>=1){if(ready()){oreStock-=2;coalStock--;done+=2*lv}}
    else if(m.t==='asm'&&crystalStock>=1&&oreStock>=1){if(ready()){crystalStock--;oreStock--;done+=3*lv}}
    else if(m.t==='battery'&&crystalStock>=1&&waterStock>=1){if(ready()){crystalStock--;waterStock--;done+=4*lv}}
  }
  drones=drones.filter(d=>{
    if(now-d.s<1800)return true;
    if(d.kind==='coal')coalStock++; else if(d.kind==='crystal')crystalStock++; else if(d.kind==='water')waterStock++; else oreStock++;
    return false;
  });
  updateHud(); if(tick%20===0)saveMap();
}
const dotGeo=new THREE.SphereGeometry(0.22,8,8), dotMats={};
for(const [n,c] of Object.entries({ore:'#38bdf8',coal:'#94a3b8',crystal:'#c084fc',water:'#22d3ee'}))dotMats[n]=new THREE.MeshBasicMaterial({color:c});
function dot(kind,x,y,z){const s=new THREE.Mesh(dotGeo,dotMats[kind]);s.position.set(x,y,z);droneGroup.add(s)}
function animate(){
  droneGroup.clear(); const c=curMap().core, now=Date.now(), tx=(c.x0+c.x1+1)*CELL/2, tz=(c.y0+c.y1+1)*CELL/2;
  for(const d of drones){const q=Math.min(1,(now-d.s)/1800), sx=(d.x+0.5)*CELL, sz=(d.y+0.5)*CELL;
    dot(d.kind,sx+(tx-sx)*q,2+Math.sin(q*Math.PI)*4,sz+(tz-sz)*q)}
  for(const k in map){const m=map[k];if(m.item){const [x,y]=k.split(',').map(Number);dot(m.item,(x+0.5)*CELL,m.t==='splitter'?1.1:0.5,(y+0.5)*CELL)}}
  controls.update(); renderer.render(scene,camera); requestAnimationFrame(animate);
}
addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight)});
renderCats(); renderTools(); initMap(false); setInterval(step,300); animate();

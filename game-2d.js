window.addEventListener('error', e => {
  const h = document.getElementById('hint');
  if (h) h.textContent = 'Lỗi JS: ' + e.message + ' (dòng ' + e.lineno + ')';
});

const SAVE_PREFIX = 'game_build_base_aic_2d_vn_v1_';
const cv = document.getElementById('c'), g = cv.getContext('2d');
const DIR = [[1,0],[0,1],[-1,0],[0,-1]], ARW = ['→','↓','←','↑'];



const ITEMS = ['any','ore','coal','crystal','water'];
const ITEM_LABEL = { any:'Tất cả', ore:'Quặng', coal:'Than', crystal:'Tinh thể', water:'Nước' };


let mapId = 'valley', cat = 'all', tool = 'belt', itemFilter = 'any', dir = 0;
let map = {}, done = 0, oreStock = 0, coalStock = 0, crystalStock = 0, waterStock = 0;
let drones = [], popups = [], tick = 0, simTicks = 0, portCycle = 0;
let last = null, down = false, hover = null, paused = false, speed = 1, soundOn = true;
let powered = new Set(), powerLinks = [], powerUsed = 0, powerCap = 24, lowPower = false;
let timer = null, audioCtx = null, cellSize = 36;

const curMap = () => MAPS[mapId];
const isCore = (x,y) => { const c = curMap().core; return x>=c.x0&&x<=c.x1&&y>=c.y0&&y<=c.y1; };
const isRiver = (x,y) => curMap().river.includes(x+','+y);
const isWall = (x,y) => (curMap().walls || []).includes(x+','+y);
const oreAt = (x,y) => curMap().ores[x+','+y] || null;

function setHint(msg){ document.getElementById('hint').textContent = msg; }
function beep(freq=520,dur=0.06,type='sine',gain=0.035){
  if(!soundOn)return;
  try{
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if(!Ctx)return;
    if(!audioCtx)audioCtx = new Ctx();
    if(audioCtx.state==='suspended')audioCtx.resume();
    const o = audioCtx.createOscillator(), gn = audioCtx.createGain();
    o.type = type; o.frequency.value = freq; gn.gain.value = gain;
    o.connect(gn); gn.connect(audioCtx.destination);
    o.start(); o.stop(audioCtx.currentTime+dur);
  }catch(_){}
}
function addPopup(x,y,txt,color='#7dd3fc'){ popups.push({x:x*cellSize+cellSize/2,y:y*cellSize+14,txt,color,t:Date.now()}); }

function footprint(t,x,y,d){
  const cfg = TOOLS[t] || {w:1,h:1};
  const swap = (t==='refiner') && (d%2===1);
  const w = swap ? cfg.h : cfg.w, h = swap ? cfg.w : cfg.h;
  const cells = [];
  for(let dx=0;dx<w;dx++)for(let dy=0;dy<h;dy++)cells.push([x+dx,y+dy]);
  return {w,h,cells};
}
function anchorAt(x,y){ const m = map[x+','+y]; return m ? (m.ref ? {key:m.ref,m:map[m.ref]} : {key:x+','+y,m}) : null; }
function clearAnchor(key){
  const m = map[key]; if(!m||m.t==='depot')return;
  const [x,y] = key.split(',').map(Number);
  for(const [cx,cy] of footprint(m.t,x,y,m.d||0).cells) delete map[cx+','+cy];
}
function portDir(x,y){
  const c = curMap().core;
  if(isCore(x,y))return null;
  if(y>=c.y0&&y<=c.y1&&x===c.x0-1)return 2;
  if(y>=c.y0&&y<=c.y1&&x===c.x1+1)return 0;
  if(x>=c.x0&&x<=c.x1&&y===c.y0-1)return 3;
  if(x>=c.x0&&x<=c.x1&&y===c.y1+1)return 1;
  return null;
}

function power(){
  const mcfg = curMap(), src = [[mcfg.core.cx, mcfg.core.cy]];
  const poles = Object.keys(map).filter(k=>!map[k].ref&&map[k].t==='pole').map(k=>k.split(',').map(Number));
  const used = new Set(); powered = new Set(); powerLinks = [];
  for(let i=0;i<src.length;i++){
    const [x,y] = src[i];
    for(let a=-5;a<=5;a++)for(let b=-5;b<=5;b++){
      const nx=x+a, ny=y+b; if(nx>=0&&ny>=0&&nx<mcfg.w&&ny<mcfg.h)powered.add(nx+','+ny);
    }
    for(const p of poles){
      const pk = p.join(',');
      if(!used.has(pk)&&Math.max(Math.abs(p[0]-x),Math.abs(p[1]-y))<=6){
        used.add(pk); powerLinks.push([x,y,p[0],p[1]]); src.push(p);
      }
    }
  }
  powerCap = 24; powerUsed = 0;
  for(const k in map){
    const m = map[k]; if(m.ref||!powered.has(k))continue;
    if(m.t==='solar')powerCap += 14*(m.lv||1);
    powerUsed += TOOLS[m.t]?.pwr || 0;
  }
  lowPower = powerUsed > powerCap;
}

function save(){ try{ localStorage.setItem(SAVE_PREFIX+mapId,JSON.stringify({map,done,oreStock,coalStock,crystalStock,waterStock,simTicks})); }catch(_){} }
function reset(clearSave=false){
  const mcfg = curMap(); map = {};
  for(let x=mcfg.core.x0;x<=mcfg.core.x1;x++)for(let y=mcfg.core.y0;y<=mcfg.core.y1;y++)map[x+','+y]={t:'depot'};
  done=oreStock=coalStock=crystalStock=waterStock=tick=simTicks=0; drones=[]; popups=[]; paused=false;
  if(clearSave)localStorage.removeItem(SAVE_PREFIX+mapId);
  power(); updateControls(); save(); resizeCanvas();
}
function load(){
  const mcfg = curMap();
  try{
    const d = JSON.parse(localStorage.getItem(SAVE_PREFIX+mapId)||'null');
    if(!d||!d.map)return false;
    map=d.map; done=d.done||0; oreStock=d.oreStock||0; coalStock=d.coalStock||0;
    crystalStock=d.crystalStock||0; waterStock=d.waterStock||0; simTicks=d.simTicks||0;
    drones=[]; popups=[];
    for(let x=mcfg.core.x0;x<=mcfg.core.x1;x++)for(let y=mcfg.core.y0;y<=mcfg.core.y1;y++)map[x+','+y]={t:'depot'};
    power(); resizeCanvas(); return true;
  }catch(_){return false}
}

const matchFilter = (f,item) => !f||f==='any'||f===item;
function give(to,item){
  if(!to||to.ref)return false;
  if(to.t==='belt'){if(to.item)return false;to.item=item;to.moved=tick;return true}
  if(to.t==='splitter'){if(to.item||!matchFilter(to.filter,item))return false;to.item=item;to.moved=tick;return true}
  if(to.t==='depot'){
    if(item==='ore'||item==='coal'){done+=1;addPopup(curMap().core.cx,curMap().core.cy,'+1','#7dd3fc')}
    if(item==='crystal'||item==='water'){done+=2;addPopup(curMap().core.cx,curMap().core.cy,'+2','#5eead4')}
    return true;
  }
  return false;
}
function takeStock(filter){
  const order=['ore','coal','crystal','water'];
  for(let i=0;i<4;i++){
    const k = order[(portCycle+i)%4];
    if(!matchFilter(filter,k))continue;
    if(k==='ore'&&oreStock>0){oreStock--;portCycle=(portCycle+1)%4;return'ore'}
    if(k==='coal'&&coalStock>0){coalStock--;portCycle=(portCycle+1)%4;return'coal'}
    if(k==='crystal'&&crystalStock>0){crystalStock--;portCycle=(portCycle+1)%4;return'crystal'}
    if(k==='water'&&waterStock>0){waterStock--;portCycle=(portCycle+1)%4;return'water'}
  }
  return null;
}

function step(){
  if(paused||done>=GOAL)return;
  tick++; simTicks++;
  const mcfg = curMap(), now = Date.now(), canRun = !lowPower;
  for(const k in map){
    const m = map[k]; if(m.ref)continue;
    const [x,y] = k.split(',').map(Number), lv = m.lv||1, d = m.d||0;
    const {w,h} = footprint(m.t,x,y,d);
    const ox = d===0?x+w:d===2?x-1:x+Math.floor(w/2);
    const oy = d===1?y+h:d===3?y-1:y+Math.floor(h/2);
    const to = map[ox+','+oy];
    if(m.t==='belt'){if(m.item&&m.moved!==tick&&give(to,m.item))m.item=null;continue}
    if(m.t==='splitter'){
      if(m.item&&m.moved!==tick){
        const dirs=[d,(d+1)%4,(d+3)%4], st=m.sp||0;
        for(let i=0;i<3;i++){const nd=dirs[(st+i)%3];if(give(map[(x+DIR[nd][0])+','+(y+DIR[nd][1])],m.item)){m.item=null;m.sp=(st+i+1)%3;break}}
      }continue;
    }
    if(m.t==='port'){if(!m.out)m.out=takeStock(m.filter);if(m.out&&give(to,m.out))m.out=null;continue}
    if(!powered.has(k)||!canRun)continue;
    const need = Math.max(2,5-(lv-1)*2);
    if(m.t==='miner'&&oreAt(x,y)&&++m.p>=need){m.p=0;drones.push({x:(x+0.5)*cellSize,y:(y+0.5)*cellSize,kind:oreAt(x,y),s:now})}
    else if(m.t==='pump'&&isRiver(x,y)&&++m.p>=need){m.p=0;drones.push({x:(x+0.5)*cellSize,y:(y+0.5)*cellSize,kind:'water',s:now})}
    else if(m.t==='smelter'&&oreStock>=1&&++m.p>=need){m.p=0;oreStock--;done+=1*lv;beep(660,0.05,'triangle',0.03)}
    else if(m.t==='refiner'&&oreStock>=2&&coalStock>=1&&++m.p>=need){m.p=0;oreStock-=2;coalStock-=1;done+=2*lv}
    else if(m.t==='asm'&&crystalStock>=1&&oreStock>=1&&++m.p>=need){m.p=0;crystalStock-=1;oreStock-=1;done+=3*lv}
    else if(m.t==='battery'&&crystalStock>=1&&waterStock>=1&&++m.p>=need){m.p=0;crystalStock-=1;waterStock-=1;done+=4*lv}
  }
  const dur = 1800/speed;
  drones = drones.filter(d=>{
    if(now-d.s<dur)return true;
    if(d.kind==='coal')coalStock++; else if(d.kind==='crystal')crystalStock++; else if(d.kind==='water')waterStock++; else oreStock++;
    return false;
  });
  if(tick%20===0)save();
}

const nenDat=taoNenDat();
function text(s,x,y,c,z){ g.fillStyle=c; g.font='bold '+z+'px system-ui'; g.textAlign='center'; g.textBaseline='middle'; g.fillText(s,x,y); }

function draw(){
  const mcfg = curMap(), now = Date.now(), S = cellSize;
  g.clearRect(0,0,cv.width,cv.height);
  for(let x=0;x<mcfg.w;x++)for(let y=0;y<mcfg.h;y++){
    const k=x+','+y, px=x*S, py=y*S, cx=px+S/2, cy=py+S/2;
    g.drawImage(nenDat,(x%4)*32,(y%4)*32,32,32,px,py,S,S);
    if(!powered.has(k)){g.fillStyle='rgba(0,0,0,0.45)';g.fillRect(px,py,S,S)}
    g.strokeStyle='rgba(0,0,0,0.25)';g.lineWidth=1;g.strokeRect(px,py,S,S);
    if(isRiver(x,y)){ g.fillStyle=mcfg.riverCol; g.fillRect(px+1,py+1,S-2,S-2); text('H2O',cx,cy,'#e0f2fe',Math.max(8,S*0.24)); }
    if(isWall(x,y)){ g.fillStyle='#57534e'; g.fillRect(px+1,py+1,S-2,S-2); text('ĐÁ',cx,cy,'#e7e5e4',Math.max(8,S*0.24)); }
    const ore = oreAt(x,y);
    if(ore){
      const col = ore==='coal'?'#475569':ore==='crystal'?'#a855f7':'#0284c7';
      g.fillStyle=col; g.fillRect(px+S*0.2,py+S*0.2,S*0.6,S*0.6);
      text(ore==='coal'?'T':ore==='crystal'?'★':'Q',cx,cy,'#fff',Math.max(9,S*0.26));
    }
  }
  for(const k in map){
    const m = map[k]; if(m.ref||m.t==='depot')continue;
    const [x,y] = k.split(',').map(Number), cfg = TOOLS[m.t]||{col:'#334155',name:m.t,icon:''};
    const {w,h} = footprint(m.t,x,y,m.d||0);
    const px=x*S+2, py=y*S+2, pw=w*S-4, ph=h*S-4;
    g.fillStyle = lowPower && cfg.pwr>0 ? '#7f1d1d' : cfg.col;
    g.fillRect(px,py,pw,ph);
    g.strokeStyle = (m.lv||1)>1 ? '#facc15' : 'rgba(226,232,240,.45)';
    g.lineWidth = (m.lv||1)>1 ? 2.5 : 1.5;
    g.strokeRect(px,py,pw,ph);
    if(m.lv>1)text('L2',px+13,py+10,'#fef08a',9);
    if(m.t==='belt'||m.t==='splitter')text(ARW[m.d||0],px+pw/2,py+ph/2,'#fff',15);
    else if(m.t==='port')text('XUẤT '+ARW[m.d||0],px+pw/2,py+ph/2,'#090d12',9);
    else text(cfg.icon+' '+cfg.name.split(' ')[0],px+pw/2,py+ph/2-4,'#fff',Math.max(9,Math.min(13,S*0.28)));
    if(w>1||h>1)text(w+'×'+h+' '+ARW[m.d||0],px+pw/2,py+ph-10,'#bae6fd',9);
    if(m.item)text('•',px+pw-10,py+10,'#fef08a',13);
  }
  g.strokeStyle = lowPower ? '#f43f5e' : '#38bdf8';
  g.lineWidth=2; g.setLineDash([4,4]);
  for(const [x1,y1,x2,y2] of powerLinks){ g.beginPath(); g.moveTo((x1+0.5)*S,(y1+0.5)*S); g.lineTo((x2+0.5)*S,(y2+0.5)*S); g.stroke(); }
  g.setLineDash([]);
  const c = mcfg.core;
  g.strokeStyle='#38bdf8'; g.lineWidth=3;
  g.strokeRect(c.x0*S+1.5,c.y0*S+1.5,(c.x1-c.x0+1)*S-3,(c.y1-c.y0+1)*S-3);
  const ccx=(c.x0+c.x1+1)*S/2, ccy=(c.y0+c.y1+1)*S/2;
  text('TRỤ CHÍNH AIC',ccx,ccy-10,'#fff',14);
  text('Q:'+oreStock+' T:'+coalStock+' ★:'+crystalStock+' N:'+waterStock,ccx,ccy+12,'#bae6fd',9);
  const dur = 1800/speed;
  for(const d of drones){
    const q = Math.min(1,(now-d.s)/dur);
    g.fillStyle = d.kind==='crystal'?'#c084fc':d.kind==='water'?'#22d3ee':'#38bdf8';
    g.fillRect(d.x+(ccx-d.x)*q-4,d.y+(ccy-d.y)*q-4,8,8);
  }
  popups = popups.filter(p=>{ const age=(now-p.t)/1000; if(age>1)return false; g.save(); g.globalAlpha=1-age; text(p.txt,p.x,p.y-age*20,p.color,12); g.restore(); return true; });
  if(hover&&hover[0]>=0&&hover[1]>=0&&hover[0]<mcfg.w&&hover[1]<mcfg.h){
    const [hx,hy] = hover;
    const {w,h} = (tool==='del'||tool==='upgrade') ? {w:1,h:1} : footprint(tool,hx,hy,dir);
    g.strokeStyle = tool==='del'?'#f43f5e':'#38bdf8';
    g.lineWidth=2; g.strokeRect(hx*S+2,hy*S+2,w*S-4,h*S-4);
    if(tool!=='del'&&tool!=='upgrade'&&tool!=='pole'&&tool!=='solar')text(ARW[dir],hx*S+w*S/2,hy*S+h*S/2,'#fef08a',22);
  }
  const mins = Math.max(1/60,(simTicks*0.3)/60);
  document.getElementById('st').textContent = done>=GOAL?'Hoàn thành! '+done+' / '+GOAL:'Giao: '+done+' / '+GOAL+(paused?' (Dừng)':'');
  const pwEl = document.getElementById('pw');
  pwEl.textContent = 'Điện: '+powerUsed+' / '+powerCap+(lowPower?' (QUÁ TẢI!)':'');
  pwEl.style.color = lowPower?'#f43f5e':'#bae6fd';
  document.getElementById('stStock').textContent = 'Quặng: '+oreStock+' | Than: '+coalStock+' | Tinh thể: '+crystalStock+' | Nước: '+waterStock;
  document.getElementById('rate').textContent = 'Tốc độ: '+Math.round(done/mins)+'/phút';
}

function place(x,y){
  const mcfg = curMap();
  if(x<0||y<0||x>=mcfg.w||y>=mcfg.h||isCore(x,y)||isWall(x,y))return;
  const k = x+','+y, found = anchorAt(x,y);
  if(tool==='del'){if(found)clearAnchor(found.key);power();save();beep(260,0.05,'sawtooth',0.03);return}
  if(tool==='upgrade'){if(found&&!['belt','port','splitter','depot'].includes(found.m.t)){found.m.lv=2;addPopup(x,y,'Lv.2','#fde047');}power();save();return}
  if(tool==='miner'&&!oreAt(x,y)){setHint('Khoan AIC chỉ đặt trên ô Quặng / Than / Tinh thể.');return}
  if(tool==='pump'&&!isRiver(x,y)){setHint('Bơm nước chỉ đặt trên vùng sông.');return}
  if(tool==='port'){const pd=portDir(x,y);if(pd===null){setHint('Cổng xuất phải đặt sát viền Trụ chính AIC.');return}if(found)clearAnchor(found.key);map[k]={t:'port',d:pd,filter:itemFilter,p:0,lv:1};power();save();return}
  const {cells} = footprint(tool,x,y,dir);
  for(const [cx,cy] of cells){
    if(cx<0||cy<0||cx>=mcfg.w||cy>=mcfg.h||isCore(cx,cy)||isWall(cx,cy)){setHint('Thiết bị vượt biên map hoặc chạm Trụ chính / đá.');return}
    }
  for(const [cx,cy] of cells){const ex = anchorAt(cx,cy); if(ex)clearAnchor(ex.key);}
  map[k]={t:tool,d:dir,filter:itemFilter,n:0,c:0,cr:0,w:0,p:0,sp:0,lv:1};
  for(const [cx,cy] of cells)if(cx+','+cy!==k)map[cx+','+cy]={ref:k};
  beep(480,0.05,'sine',0.03);
  setHint(lowPower?'Thiếu điện! Đặt thêm Pin MT AIC hoặc bớt máy.':'Đã đặt '+TOOLS[tool].name+'.');
  power();save();
}

let autoDir=true, aimPt=null;
function aim(e){
  if(!aimPt){aimPt=[e.clientX,e.clientY];return false}
  const dx=e.clientX-aimPt[0], dy=e.clientY-aimPt[1];
  if(!autoDir||Math.hypot(dx,dy)<18)return false;
  dir=Math.abs(dx)>Math.abs(dy)?(dx>0?0:2):(dy>0?1:3);
  aimPt=[e.clientX,e.clientY]; updateLabels(); return true;
}
const cell = e=>{ const r=cv.getBoundingClientRect(), mcfg=curMap(); return [Math.floor((e.clientX-r.left)/r.width*mcfg.w), Math.floor((e.clientY-r.top)/r.height*mcfg.h)]; };
cv.onpointerdown = e=>{down=true;aimPt=[e.clientX,e.clientY];cv.setPointerCapture(e.pointerId);last=cell(e);hover=last;place(...last)};
cv.onpointerup = cv.onpointercancel = ()=>down=false;
cv.onpointerleave = ()=>{hover=null};
cv.onpointermove = e=>{
  const c = cell(e); hover=c;
  const turned = aim(e);
  if(down&&turned&&tool!=='belt'&&tool!=='refiner'&&tool!=='port'){const m=map[last+''];if(m&&m.t===tool){m.d=dir;save()}}
  if(!down||(tool!=='belt'&&tool!=='del'))return;
  while(c[0]!==last[0]||c[1]!==last[1]){
    const i = c[0]!==last[0]?0:1, n=[...last]; n[i]+=Math.sign(c[i]-last[i]);
    const d = i===0?(n[0]>last[0]?0:2):(n[1]>last[1]?1:3), p=map[last+''];
    if(tool==='belt'){dir=d;if(p&&p.t==='belt')p.d=d}
    last=n; if(!(tool==='belt'&&map[n+'']&&map[n+''].t!=='belt'))place(...n);
  }
  updateLabels();
};

const mapSel = document.getElementById('mapSel');
for(const [id,cfg] of Object.entries(MAPS)){const o=document.createElement('option');o.value=id;o.textContent=cfg.name;mapSel.append(o)}
mapSel.onchange = ()=>{mapId=mapSel.value;if(!load())reset(false);else{updateControls();resizeCanvas()}setHint('Đã chuyển sang '+curMap().name+'.')};

const catsEl = document.getElementById('cats'), barEl = document.getElementById('bar');
const filterSel = document.createElement('select');
ITEMS.forEach(v=>{const o=document.createElement('option');o.value=v;o.textContent='Lọc: '+ITEM_LABEL[v];filterSel.append(o)});
filterSel.onchange = ()=>{itemFilter=filterSel.value};

function btn(parent,t,f){const b=document.createElement('button');b.textContent=t;b.onclick=f;parent.append(b);return b}
const catBtns = CATS.map(([k,lbl])=>[k,btn(catsEl,lbl,()=>{cat=k;renderBar()})]);
let toolBtns=[], rotBtn, pauseBtn, speedBtn, soundBtn;

function renderBar(){
  barEl.innerHTML=''; barEl.append(filterSel);
  toolBtns = Object.entries(TOOLS).filter(([,cfg])=>cat==='all'||cfg.cat===cat).map(([k,cfg])=>[k,btn(barEl,cfg.icon+' '+cfg.name,()=>{tool=k;setHint('');updateLabels()})]);
  rotBtn = btn(barEl,'',()=>{dir=(dir+1)%4;updateLabels()});
  pauseBtn = btn(barEl,'',()=>{paused=!paused;updateControls()});
  speedBtn = btn(barEl,'',()=>{speed=speed===1?2:1;restartTimer();updateControls()});
  soundBtn = btn(barEl,'',()=>{soundOn=!soundOn;updateControls()});
  btn(barEl,'Làm lại',()=>{reset(true);setHint('Đã đặt lại bản đồ.')});
  updateControls(); updateLabels();
}
function updateControls(){
  catBtns.forEach(([k,b])=>b.setAttribute('aria-pressed',k===cat));
  if(pauseBtn){pauseBtn.textContent=paused?'Tiếp tục':'Tạm dừng';pauseBtn.setAttribute('aria-pressed',paused)}
  if(speedBtn){speedBtn.textContent='Tốc độ '+speed+'x';speedBtn.setAttribute('aria-pressed',speed===2)}
  if(soundBtn){soundBtn.textContent=soundOn?'Âm: Bật':'Âm: Tắt';soundBtn.setAttribute('aria-pressed',soundOn)}
}
function updateLabels(){
  toolBtns.forEach(([k,b])=>b.setAttribute('aria-pressed',k===tool));
  if(rotBtn)rotBtn.textContent='Xoay '+ARW[dir];
}
function resizeCanvas(){
  const mcfg = curMap();
  cellSize = Math.max(24, Math.floor(Math.min(1216, window.innerWidth - 24) / mcfg.w));
  cv.width = mcfg.w * cellSize; cv.height = mcfg.h * cellSize;
}
function restartTimer(){clearInterval(timer);timer=setInterval(step,300/speed)}
onkeydown = e=>{ if(e.key.toLowerCase()==='t'){autoDir=!autoDir;setHint('Tự xoay theo chuột: '+(autoDir?'Bật':'Tắt'))} if(e.key.toLowerCase()==='r'&&rotBtn)rotBtn.click(); if(e.code==='Space'){e.preventDefault();if(pauseBtn)pauseBtn.click()} };

resizeCanvas();
if(!load())reset(false);
renderBar(); restartTimer();
addEventListener('resize',resizeCanvas);
(function loop(){draw();requestAnimationFrame(loop)})();

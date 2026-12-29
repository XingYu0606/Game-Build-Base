// Dữ liệu dùng chung: mục tiêu, công cụ, bản đồ
const GOAL = 50;

const CATS = [
  ['all','Tất cả'],['logistics','Hậu cần'],['extraction','Khai thác'],
  ['production','Sản xuất AIC'],['power','Điện năng'],['tools','Công cụ']
];

const TOOLS = {
  belt:     { h3:0.28, name:'Băng chuyền',    cat:'logistics',  w:1,h:1,pwr:0,col:'#1e3a5f',icon:'⟶' },
  splitter: { h3:0.85, name:'Bộ chia',        cat:'logistics',  w:1,h:1,pwr:0,col:'#475569',icon:'⑂' },
  port:     { h3:0.75, name:'Cổng xuất',      cat:'logistics',  w:1,h:1,pwr:0,col:'#22d3ee',icon:'⏏' },
  miner:    { h3:1.45, name:'Khoan AIC',      cat:'extraction', w:1,h:1,pwr:1,col:'#0284c7',icon:'⛏' },
  pump:     { h3:1.25, name:'Bơm nước',       cat:'extraction', w:1,h:1,pwr:1,col:'#0369a1',icon:'💧' },
  smelter:  { h3:2.10, name:'Lò luyện AIC',   cat:'production', w:2,h:2,pwr:2,col:'#334155',icon:'🔥' },
  refiner:  { h3:2.40, name:'Tinh luyện 2x4', cat:'production', w:2,h:4,pwr:3,col:'#1d4ed8',icon:'⚗' },
  asm:      { h3:3.00, name:'Lắp ráp 4x4',    cat:'production', w:4,h:4,pwr:4,col:'#0369a1',icon:'⚙' },
  battery:  { h3:2.80, name:'Đóng pin 4x4',   cat:'production', w:4,h:4,pwr:4,col:'#0891b2',icon:'🔋' },
  pole:     { h3:3.60, name:'Cột điện AIC',   cat:'power',      w:1,h:1,pwr:0,col:'#38bdf8',icon:'⚡' },
  solar:    { h3:0.75, name:'Pin MT AIC',     cat:'power',      w:2,h:2,pwr:0,col:'#0f766e',icon:'☀' },
  upgrade:  { h3:0.30, name:'Nâng cấp',       cat:'tools',      w:1,h:1,pwr:0,col:'#eab308',icon:'▲' },
  del:      { h3:0.30, name:'Xoá',            cat:'tools',      w:1,h:1,pwr:0,col:'#f43f5e',icon:'✕' }
};

const MAPS = {
  valley: {
    name: 'Map 1 · Thung lũng AIC (Mở rộng)', w: 32, h: 20,
    core: { x0:14, y0:8, x1:17, y1:11, cx:15, cy:9 },
    baseCol: '#131d29', riverCol: '#0c4a6e',
    river: ['0,7','0,8','0,9','0,10','0,11','0,12','1,9','1,10'], walls: [],
    ores: {
      '3,2':'ore','4,2':'ore','3,3':'ore','4,3':'ore','3,16':'ore','4,16':'ore','3,17':'ore','4,17':'ore',
      '15,1':'ore','16,1':'ore','15,18':'ore','16,18':'ore',
      '26,2':'coal','27,2':'coal','26,3':'coal','27,3':'coal','26,16':'coal','27,16':'coal','26,17':'coal','27,17':'coal',
      '23,9':'crystal','24,9':'crystal','23,10':'crystal','24,10':'crystal'
    }
  },
  canyon: {
    name: 'Map 2 · Hẻm núi Originium (Địa hình đá)', w: 34, h: 22,
    core: { x0:15, y0:9, x1:18, y1:12, cx:16, cy:10 },
    baseCol: '#1c1917', riverCol: '#0369a1',
    river: ['16,0','17,0','16,1','17,1','16,2','17,2','16,19','17,20','17,21'],
    walls: ['10,6','10,7','10,8','10,9','10,10','10,11','10,12','10,13','22,8','22,9','22,10','22,11','22,12','22,13','22,14'],
    ores: {
      '4,3':'crystal','5,3':'crystal','4,4':'crystal','5,4':'crystal','4,17':'ore','5,17':'ore','4,18':'ore','5,18':'ore',
      '27,3':'coal','28,3':'coal','27,4':'coal','28,4':'coal','27,17':'crystal','28,17':'crystal','27,18':'crystal','28,18':'crystal',
      '13,15':'ore','14,15':'ore','20,6':'coal','21,6':'coal'
    }
  },
  archipelago: {
    name: 'Map 3 · Quần đảo Thuỷ điện (Nhiều sông)', w: 32, h: 20,
    core: { x0:14, y0:8, x1:17, y1:11, cx:15, cy:9 },
    baseCol: '#0f232c', riverCol: '#0284c7',
    river: [
      '0,4','0,5','0,6','0,7','0,8','0,9','0,10','0,11','0,12','0,13','0,14','0,15',
      '31,4','31,5','31,6','31,7','31,8','31,9','31,10','31,11','31,12','31,13','31,14','31,15',
      '8,19','9,19','10,19','21,0','22,0','23,0'
    ],
    walls: [],
    ores: {
      '4,2':'ore','5,2':'ore','4,17':'crystal','5,17':'crystal',
      '26,2':'crystal','27,2':'crystal','26,17':'coal','27,17':'coal',
      '11,3':'ore','12,3':'ore','19,16':'coal','20,16':'coal'
    }
  }
};

// Hoạ tiết nền đất, tự vẽ nên không cần file ảnh
function taoNenDat(){
  const c=document.createElement('canvas'); c.width=c.height=128;
  const g=c.getContext('2d'); g.fillStyle='#7a5536'; g.fillRect(0,0,128,128);
  const mau=['#6a472c','#8b6440','#5c3d26','#9a744c','#73502f'];
  for(let i=0;i<520;i++){g.fillStyle=mau[i%5]; const r=1+Math.random()*3; g.fillRect(Math.random()*125,Math.random()*125,r,r*0.7)}
  return c;
}

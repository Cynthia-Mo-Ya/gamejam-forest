import {frameWindow} from './performance.js';
// High preserves the original device limits. Lower levels never raise them.
/** @param {boolean} mobile */
export function qualityLevels(mobile){
  return {
    high:{pixels:mobile?1180000:8400000,shadow:mobile?1024:4096,grass:1,mirrorFrames:1},
    medium:{pixels:mobile?900000:2100000,shadow:mobile?1024:2048,grass:.7,mirrorFrames:2},
    low:{pixels:mobile?600000:1200000,shadow:mobile?512:1024,grass:.4,mirrorFrames:3}
  };
}

/** @typedef {'low'|'medium'|'high'} Quality */
/** @type {Quality[]} */
const levels=['low','medium','high'];
const labels={low:'流畅',medium:'均衡',high:'高清'};
const storageKey='tv_display_v1';

export function adaptiveQuality(){
  let level=2, slow=0, fast=0;
  return {
    get current(){return levels[level]},
    reset(){slow=fast=0},
    /** @param {number} fps */
    sample(fps){
      // One sample per second. A single shader compilation or pause shouldn't
      // change the picture. Recovery takes longer to avoid rapid toggling.
      slow=fps<45?slow+1:0;
      fast=fps>=57?fast+1:0;
      if(slow>=3&&level>0)level--;
      else if(fast>=12&&level<2)level++;
      else return;
      slow=fast=0;
      return levels[level];
    }
  };
}

/**
 * @param {{monitor:boolean,engine:string,gpuMs?:number,calls:number,setQuality:(level:Quality)=>void}} draw
 * @param {{connected:boolean,traffic?:{enabled:boolean,sent:number,received:number}}} net
 * @param {HTMLCanvasElement} canvas
 * @param {boolean} devServer
 */
export function setupDisplay(draw,net,canvas,devServer){
  const panel=/** @type {HTMLElement} */(document.querySelector('.rg-settings'));
  const overlay=/** @type {HTMLElement} */(document.querySelector('.rg-performance'));
  const toggle=/** @type {HTMLInputElement|null} */(panel.querySelector('#show-performance'));
  const options=/** @type {NodeListOf<HTMLInputElement>} */(panel.querySelectorAll('input[name=quality]'));
  /** @type {{mode?:Quality|"auto",monitor?:boolean,devMonitor?:boolean}} */
  let saved={};
  try{saved=JSON.parse(localStorage.getItem(storageKey)??'null')??{}}catch{}
  /** @type {Quality|'auto'} */
  let mode=levels.find(level=>level===saved.mode)??'auto';
  const auto=adaptiveQuality();
  const samples=frameWindow();
  /** @type {number|null} */
  let start=null;
  let previous=0,frames=0,sent=0,received=0;
  const current=()=>mode==='auto'?auto.current:mode;
  function reset(){
    start=null;
    auto.reset();
    overlay.hidden=true;
  }
  function apply(){
    draw.setQuality(current());
    draw.monitor=toggle?.checked??false;
    if(net.traffic)net.traffic.enabled=draw.monitor;
    reset();
  }
  // Ordinary and development servers can share the same origin and storage.
  const monitorKey=devServer?'devMonitor':'monitor';
  if(toggle)toggle.checked=typeof saved[monitorKey]==='boolean'?saved[monitorKey]:devServer;
  for(const input of options)input.checked=input.value===mode;
  apply();
  panel.addEventListener('change',event=>{
    const input=event.target;
    if(!(input instanceof HTMLInputElement))return;
    if(input.name==='quality')mode=levels.find(level=>level===input.value)??'auto';
    else if(input!==toggle)return;
    apply();
    try{localStorage.setItem(storageKey,JSON.stringify({...saved,mode,[monitorKey]:draw.monitor}))}catch{}
  });
  /** @param {number} now @param {number} simMs @param {number} cpuMs */
  function frame(now,simMs,cpuMs){
    if(!draw.monitor&&mode!=='auto')return;
    const traffic=net.traffic;
    if(start===null){
      frames=0;
      previous=now;
      samples.reset();
      start=now;
      sent=traffic?.sent??0;
      received=traffic?.received??0;
      return;
    }
    if(draw.monitor)samples.add(now-previous,simMs,cpuMs);
    previous=now;
    frames++;
    const seconds=(now-start)/1000;
    if(seconds<1)return;
    const fps=frames/seconds;
    if(draw.monitor){
      const rate=/** @param {number} bytes */bytes=>(bytes/seconds/1000).toFixed(1);
      const network=traffic&&net.connected?
        '↑ '+rate(traffic.sent-sent)+'  ↓ '+rate(traffic.received-received)+' KB/s':'单机';
      const {p95,cpu,sim}=samples.read();
      const gpu=draw.gpuMs&&draw.gpuMs>0?' · GPU '+draw.gpuMs.toFixed(1):'';
      overlay.textContent=Math.round(fps)+' FPS · P95 '+p95.toFixed(1)+' ms · '+labels[current()]+
        '\nCPU '+cpu.toFixed(1)+' · 模拟 '+sim.toFixed(1)+gpu+' ms'+
        '\nAPI '+canvas.dataset.renderer+' · '+draw.engine+
        '\n物理 '+canvas.dataset.physics+' · '+canvas.width+'×'+canvas.height+' · '+draw.calls+' 次绘制'+
        (net.connected?'\n'+network:'');
      samples.reset();
      overlay.hidden=false;
    }
    if(mode==='auto'){
      const next=auto.sample(fps);
      if(next)draw.setQuality(next);
    }
    start=now;
    frames=0;
    sent=traffic?.sent??0;
    received=traffic?.received??0;
  }
  return {frame,reset};
}

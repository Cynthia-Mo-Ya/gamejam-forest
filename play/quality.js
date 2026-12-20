// High preserves the original device limits. Lower levels never raise them.
export function qualityLevels(mobile){
  return {
    high:{pixels:mobile?1180000:8400000,shadow:mobile?1024:4096,grass:1,mirrorFrames:1},
    medium:{pixels:mobile?900000:2100000,shadow:mobile?1024:2048,grass:.7,mirrorFrames:2},
    low:{pixels:mobile?600000:1200000,shadow:mobile?512:1024,grass:.4,mirrorFrames:3}
  };
}

const levels=['low','medium','high'];
const labels={low:'流畅',medium:'均衡',high:'高清'};
const storageKey='tv_display_v1';

export function adaptiveQuality(){
  let level=2, slow=0, fast=0;
  return {
    get current(){return levels[level]},
    reset(){slow=fast=0},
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

export function setupDisplay(draw,net){
  const panel=document.querySelector('#guide-display');
  const overlay=document.querySelector('.rg-performance');
  const toggle=panel.querySelector('#show-performance');
  const options=panel.querySelectorAll('input[name=quality]');
  let saved;
  try{saved=JSON.parse(localStorage.getItem(storageKey))}catch{}
  let mode=levels.includes(saved?.mode)?saved.mode:'auto';
  const auto=adaptiveQuality();
  let start,frames,sent,received;
  const current=()=>mode==='auto'?auto.current:mode;
  function reset(){
    start=null;
    auto.reset();
    overlay.hidden=true;
  }
  function apply(){
    draw.setQuality(current());
    draw.monitor=toggle.checked;
    if(net.traffic)net.traffic.enabled=draw.monitor;
    reset();
  }
  toggle.checked=saved?.monitor===true;
  for(const input of options)input.checked=input.value===mode;
  apply();
  panel.addEventListener('change',()=>{
    mode=panel.querySelector('input[name=quality]:checked').value;
    apply();
    try{localStorage.setItem(storageKey,JSON.stringify({mode,monitor:draw.monitor}))}catch{}
  });
  function frame(now){
    if(!draw.monitor&&mode!=='auto')return;
    const traffic=net.traffic;
    if(start===null){
      frames=0;
      start=now;
      sent=traffic?.sent;
      received=traffic?.received;
      return;
    }
    frames++;
    const seconds=(now-start)/1000;
    if(seconds<1)return;
    const fps=frames/seconds;
    if(draw.monitor){
      const rate=bytes=>(bytes/seconds/1000).toFixed(1);
      const network=net.connected?
        '↑ '+rate(traffic.sent-sent)+'  ↓ '+rate(traffic.received-received)+' KB/s':'单机';
      overlay.textContent=Math.round(fps)+' FPS · '+draw.calls+' 次绘制 · '+labels[current()]+'\n'+network;
      overlay.hidden=false;
    }
    if(mode==='auto'){
      const next=auto.sample(fps);
      if(next)draw.setQuality(next);
    }
    start=now;
    frames=0;
    sent=traffic?.sent;
    received=traffic?.received;
  }
  return {frame,reset};
}

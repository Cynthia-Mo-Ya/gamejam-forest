import {loadAssets} from './assets.js';
import {makeWorld} from './world.js';
import {riverStones} from './riverbed.js';
import {createSim} from './sim.js';
import {createHud} from './hud.js';
import {createAudio} from './audio.js';
import {loadFaceArt} from './face-art.js';
import {faceAssets} from './face-assets.mjs';
import {prepareFaceRoom} from './face-room.js';
import {createLanNet} from './net.js';
import {createLanUi} from './lan-ui.js';
const canvas=document.querySelector('#view');
async function start(){
  const paper=new Image();
  paper.src=typeof __PAPER_URL__==='undefined'?'./assets/paper-map.png':__PAPER_URL__;
  const [{layout,model,vehicles,bear,doudou,pets,tools,studio},art]=await Promise.all([loadAssets(),loadFaceArt(faceAssets),paper.decode()]);
  layout.paperArt=paper;
  layout.fullProgress=location.protocol==='file:'&&location.hash==='#full-progress';
  layout.stones=riverStones(model.getObjectByName("River_Water"),layout);
  const sim=createSim(layout,(...args)=>audio.cue(...args)),s=sim.state;
  const audio=createAudio(sim.layout),hud=createHud(canvas,audio.enable);
  const enterBtn=document.querySelector('.rg-enter');
  let lanUi;
  const net=createLanNet(sim,info=>{
    s.remotePeers=info.connected?net.peers:null;
    lanUi?.update(info);
  });
  lanUi=createLanUi(net,{onEnter:()=>enterBtn.click()});
  const draw=makeWorld(canvas,sim.layout,model,s,vehicles,bear,doudou,pets,tools,art);
  if(location.hostname==='127.0.0.1'&&location.search==='?test')window.testRun=sim;
  const enterStudio=prepareFaceRoom(studio,art,doudou.scene,s,draw);
  const reticle={x:0,y:0};
  let last,paused=false;
  canvas.addEventListener('webglcontextlost',()=>audio.pause(true));
  canvas.addEventListener('webglcontextrestored',()=>audio.pause(false));
  function animate(now){
    const dt=Math.min(.06,(now-last)/1000);last=now;
    const c=hud.read();
    if(c.paused!==paused){paused=c.paused;audio.pause(paused)}
    if(net.connected)net.tick(dt);
    if(!c.paused&&!document.hidden&&warning.hidden){
      const x=s.x,y=s.y,driving=s.driving,skating=s.skating;
      const wasReading=s.mapOpen;
      if(!wasReading&&!c.map&&!s.driving&&!s.carrying){
        const center=draw.aim();
        c.lock=center?.index??-1;
        c.aimPoint=center?.point;
        if(c.strike||c.holding){
          c.hit=c.aim?draw.aim(c.aim):center;
          if(s.axe&&(c.aim||c.mouseLook)){
            const index=draw.bearAt(c.aim||reticle);
            if(index>=0){c.bearIndex=index;c.hit=null}
          }
        }
      }else c.lock=-1;
      sim.step(dt,c);
      if(s.openMirror){
        // Hand the sole animation loop and the mouse to the handheld. Resume
        // in place without resetting the run or advancing it by the edit time.
        hud.suspend();
        audio.pause(true);
        enterStudio(()=>{
          hud.start();
          audio.pause(false);
          last=performance.now();
          requestAnimationFrame(animate);
        },true);
        return;
      }
      if(wasReading!==s.mapOpen)audio.pause(s.mapOpen);
      const distance=Math.hypot(s.x-x,s.y-y);
      // Ignore entering/exiting the vehicle, respawns and other teleports.
      const movement=driving===s.driving&&skating===s.skating&&!c.reset&&distance<=dt*(driving?16:s.skating?12:8.1)+.01?distance:0;
      if(!s.mapOpen)audio.update(s,c,dt,s.air>0&&!s.onRock&&!s.onBed?0:movement);
      draw(dt,c,now/1000);hud.update(s,draw.heading);
    }
    requestAnimationFrame(animate);
  }
  const cover=()=>draw(0,{},0,'cover');
  window.addEventListener('resize',cover);
  cover();hud.update(s);
  hud.ready(()=>{
    window.removeEventListener('resize',cover);
    enterStudio(()=>{
      hud.start();
      audio.start();
      last=performance.now();
      requestAnimationFrame(animate);
    });
  });
  lanUi.ready();
  if(layout.fullProgress){
    document.querySelector('.rg-enter').textContent='开始捏脸 · 100% 进度测试';
    document.querySelector('.rg-loadcopy').textContent='全装备已解锁 · 在商店免费切换 · 不影响普通开局';
  }
}
const warning=document.querySelector('.rg-error');
const warn=text=>{
  warning.querySelector('p').textContent=text;
  warning.hidden=false;
};
window.addEventListener('error',()=>warn('画面遇到了问题，请重新打开响木谷。'));
canvas.addEventListener('webglcontextlost',event=>{
  event.preventDefault();
  warn('画面恢复中，请稍候。');
});
canvas.addEventListener('webglcontextrestored',()=>{warning.hidden=true;window.dispatchEvent(new Event('resize'))});
start().catch(error=>{
  console.error(error);
  warn('林场载入失败，请重新打开，或换用支持三维图形的浏览器。');
});

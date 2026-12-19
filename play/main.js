import {glove} from './snap.js';
import {loadAssets} from './assets.js';
import {makeWorld} from './world.js';
import {riverStones} from './riverbed.js';
import {createSim} from './sim.js';
import {createHud} from './hud.js';
import {createMarket} from './market.js';
import {createAudio} from './audio.js';
const canvas=document.querySelector('#view');
async function start(){
  const {layout,model,vehicles,bear,doudou,pets,tools}=await loadAssets();
  layout.stones=riverStones(model.getObjectByName("River_Water"),layout);
  const audio=createAudio(layout);
  const hud=createHud(canvas,audio.enable),sim=createSim(layout,audio.cue),s=sim.state;
  const draw=makeWorld(canvas,layout,model,s,vehicles,bear,doudou,pets,tools);
  const openMarket=createMarket(s,layout,audio.cue,draw.photo);
  if(location.hostname==='127.0.0.1'&&location.search==='?test')window.testRun=sim;
  let last=performance.now(),started=false,paused=false;
  document.querySelector('.rg-enter').addEventListener('click',()=>{
    started=true;
    audio.start();
  });
  canvas.addEventListener('webglcontextlost',()=>audio.pause(true));
  canvas.addEventListener('webglcontextrestored',()=>audio.pause(false));
  function animate(now){
    const dt=Math.min(.06,(now-last)/1000);last=now;
    const c=hud.read();
    if(c.paused!==paused){paused=c.paused;audio.pause(paused)}
    if(started&&!c.paused&&!openMarket()&&!document.hidden&&warning.hidden){
      const x=s.x,y=s.y,driving=s.driving,skating=s.skating;
      const wasReading=s.mapOpen;
      if(!wasReading&&!c.map&&!s.driving&&!s.carrying&&s.axe!==glove.level){
        const center=draw.aim();
        c.lock=center?.index??-1;
        c.aimPoint=center?.point;
        if(c.strike||c.holding)c.hit=c.aim?draw.aim(c.aim):center;
      }else c.lock=-1;
      sim.step(dt,c);
      if(wasReading!==s.mapOpen)audio.pause(s.mapOpen);
      const distance=Math.hypot(s.x-x,s.y-y);
      // Ignore entering/exiting the vehicle, respawns and other teleports.
      const movement=driving===s.driving&&skating===s.skating&&!c.reset&&distance<=dt*(driving?16:s.skating?12:8.1)+.01?distance:0;
      if(!s.mapOpen)audio.update(s,c,dt,s.air>0&&!s.onBed?0:movement);
      openMarket();hud.update(s);draw(dt,c,now/1000);
    }
    requestAnimationFrame(animate);
  }
  window.addEventListener('resize',()=>{if(!started||s.shop)draw(0,{},0,!started)});
  draw(0,{},0,true);hud.update(s);hud.ready();requestAnimationFrame(animate);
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

import {loadAssets} from './assets.js';
import {makeWorld} from './world.js';
import {riverStones} from './riverbed.js';
import {createSim} from './sim.js';
import {createHud} from './hud.js';
import {needsIntro,rememberIntro} from './guidance.js';
import {createAudio} from './audio.js';
import {loadFaceArt} from './face-art.js';
import {faceAssets} from './face-assets.mjs';
import {cabinMirror,mirrorEntrance} from './cabin-mirror.js';
import {prepareFaceRoom} from './face-room.js';
import {createLanNet} from './net.js';
import {createLanUi} from './lan-ui.js';
import {readPlaytest,switchMode,followEditor} from './editor/session.js';
import {playtestLayout} from './editor/layout.js';
import {setupDisplay} from './quality.js';
const canvas=document.querySelector('#view');
// Source builds expose the editor on loopback or a development host only.
const packaged=typeof __DEV_EDITOR__!=='undefined';
const development=packaged ? __DEV_EDITOR__ :
  ['localhost','127.0.0.1','[::1]'].includes(location.hostname) || document.documentElement.hasAttribute('data-development');
async function start(){
  // Desktop shortcuts select an in-memory profile only.  Nothing is written
  // here, so a replay starts fresh while the face room can retain its own
  // saved preference.
  const offline=location.protocol==='file:';
  const snapshot=JSON.parse(document.querySelector('#snapshot').textContent);
  if(development && !snapshot?.play && (location.hash==='#scene-editor'||(snapshot&&!location.hash))){
    const source=offline?'<!doctype html>\n'+document.documentElement.outerHTML:'';
    const [{openEditor},assets]=await Promise.all([import('./editor/editor.js'),loadAssets()]);
    return openEditor(assets,snapshot,source);
  }
  const draft=snapshot?.play ? snapshot.data : (development ? readPlaytest() : null);
  const profile=offline?location.hash:'';
  const fullProgress=profile==='#full-progress';
  const newGame=profile==='#new-game';
  if(fullProgress)document.title='豆豆谷 · 全通关 100%';
  else if(newGame)document.title='豆豆谷 · 每次重新玩';
  const paper=new Image();
  paper.src=typeof __PAPER_URL__==='undefined'?'./assets/paper-map.png':__PAPER_URL__;
  const [{layout,model,vehicles,bear,doudou,pets,tools,studio},art]=await Promise.all([loadAssets(),loadFaceArt(faceAssets),paper.decode()]);
  layout.paperArt=paper;
  layout.fullProgress=fullProgress;
  layout.tutorial=needsIntro(profile,draft);
  layout.stones=riverStones(model.getObjectByName("River_Water"),layout);
  const sim=createSim(playtestLayout(layout,draft),(...args)=>audio.cue(...args)),s=sim.state;
  const audio=createAudio(sim.layout),hud=createHud(canvas,audio,art,!!draft);
  const enterBtn=document.querySelector('.rg-enter');
  let lanUi;
  const net=draft?{connected:false}:createLanNet(sim,info=>lanUi?.update(info));
  if(!draft)lanUi=createLanUi(net,{onEnter:()=>enterBtn.click()});
  const openEditor=()=>switchMode('#scene-editor');
  if(development && !draft){
    const edit=document.createElement('button');
    edit.type='button';
    edit.className='rg-editor';
    edit.title='开发工具';
    edit.textContent='场景编辑器';
    edit.onclick=openEditor;
    document.querySelector('.rg-load').append(edit);
  }
  const draw=makeWorld(canvas,sim.layout,model,s,vehicles,bear,doudou,pets,tools,audio.cue,sim.canWalk,art);
  const lighting=document.querySelector('.rg-settings select');
  lighting.onchange=()=>draw.selectLighting(lighting.value==='base'?'base':Number(lighting.value));
  followEditor(draft,live=>{
    lighting.value='-1';
    draw.selectLighting(-1,live);
  });
  const display=setupDisplay(draw,net);
  document.addEventListener('visibilitychange',display.reset);
  if(location.hostname==='127.0.0.1'&&location.search==='?test')window.testRun=sim;
  const enterStudio=prepareFaceRoom(studio,art,doudou.scene,s,draw);
  const reticle={x:0,y:0};
  let last,paused=false;
  canvas.addEventListener('webglcontextlost',()=>audio.pause(true));
  canvas.addEventListener('webglcontextrestored',()=>audio.pause(false));
  function animate(now){
    const dt=Math.max(0,Math.min(.06,(now-last)/1000));last=now;
    const c=hud.read();
    if(c.paused!==paused){paused=c.paused;audio.manual(paused,c.reset);display.reset()}
    if(!c.paused&&!document.hidden&&warning.hidden){
      const x=s.x,y=s.y,driving=s.driving,skating=s.skating;
      if(!s.defeat&&!s.rescue&&!s.mapOpen&&!c.map&&!s.driving&&!s.passenger&&!s.carrying){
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
      if(net.connected)net.tick(dt);
      if(s.openMirror){
        // Hand the sole animation loop and the mouse to the handheld. Resume
        // in place without resetting the run or advancing it by the edit time.
        hud.suspend();
        display.reset();
        audio.pause(true);
        enterStudio(()=>{
          hud.start();
          audio.pause(false);
          last=performance.now();
          requestAnimationFrame(animate);
        },true);
        return;
      }
      const distance=Math.hypot(s.x-x,s.y-y);
      // Ignore entering/exiting the vehicle, respawns and other teleports.
      const movement=s.passenger?Math.abs(s.passengerTruck.speed)*dt:driving===s.driving&&skating===s.skating&&!c.reset&&distance<=dt*(driving?16:s.skating?12:8.1)+.01?distance:0;
      audio.update(s,c,dt,s.air>0&&!s.onRock&&!s.onBed?0:movement);
      draw(dt,c,now/1000);hud.update(s,draw.heading);
      display.frame(now);
    }else if(net.connected)net.tick(dt);
    requestAnimationFrame(animate);
  }
  const cover=()=>draw(0,{},0,'cover');
  window.addEventListener('resize',cover);
  cover();hud.update(s);
  hud.ready(()=>{
    window.removeEventListener('resize',cover);
    const mirror=cabinMirror(sim.layout);
    if(mirror){
      Object.assign(s,mirrorEntrance(mirror));
      sim.step(0);
    }
    enterStudio(()=>{
      hud.update(s,draw.heading);
      if(s.tutorial)draw(0,{},0);
      hud.start(s,net.connected);
      if(s.tutorial&&!newGame)rememberIntro();
      audio.start();
      last=performance.now();
      requestAnimationFrame(animate);
    });
  });
  if(draft){
    if(development && !snapshot?.play){
      const back=document.createElement('button');
      back.type='button';back.textContent='返回编辑器';back.className='rg-home rg-back-edit';
      back.onclick=openEditor;
      document.querySelector('.rg-manual footer').append(back);
    }
    window.removeEventListener('resize',cover);
    hud.start();
    audio.start();
    last=performance.now();
    requestAnimationFrame(animate);
  }else lanUi.ready();
  if(packaged)document.querySelector('.rg-loadcopy').textContent='先给豆豆选个表情和肤色';
  if(layout.fullProgress){
    document.querySelector('.rg-loadcopy').textContent='9999 金币 · 全装备与招式已解锁 · 不影响普通开局';
  }else if(newGame){
    document.querySelector('.rg-loadcopy').textContent='零金币新局 · 从新手引导开始 · 保留你的捏脸偏好';
  }
}
const warning=document.querySelector('.rg-error');
const warn=text=>{
  warning.querySelector('p').textContent=text;
  warning.hidden=false;
};
window.addEventListener('error',()=>warn('画面遇到了问题，请重新打开豆豆谷。'));
canvas.addEventListener('webglcontextlost',event=>{
  event.preventDefault();
  warn('画面恢复中，请稍候。');
});
canvas.addEventListener('webglcontextrestored',()=>{warning.hidden=true;window.dispatchEvent(new Event('resize'))});
start().catch(error=>{
  console.error(error);
  if(document.querySelector('#loading')){
    document.querySelector('#loading').textContent='编辑器载入失败，请重新打开或检查 WebGL 支持。';
  }else if(development && (location.hash==='#scene-play'||document.querySelector('#snapshot')?.textContent!=='null')){
    warn('试玩载入失败，请检查场景坐标和参数。');
    const back=document.createElement('button');
    back.textContent='返回编辑器';
    back.onclick=()=>switchMode('#scene-editor');
    warning.append(back);
  }else warn('林场载入失败，请重新打开，或换用支持三维图形的浏览器。');
});

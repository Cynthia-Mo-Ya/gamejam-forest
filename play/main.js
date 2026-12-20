import {engineOptions,engineControls,initPhysics} from './engines.js';
import {initRenderer} from './renderer.js';
import {gameClock,tickSeconds} from './game-clock.js';
import {frameQueue} from './frame-queue.js';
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
import {playOpening} from './opening.js';
import {createLanNet} from './net.js';
import {readPlaytest,switchMode,followEditor} from './editor/session.js';
import {gameLayout} from './game-layout.js';
import {setupDisplay} from './quality.js';
const params=new URLSearchParams(location.search);
export async function launch({development, editor, profile}, snapshot, lanUi){
  if(editor){
    const source=location.protocol==='file:'?'<!doctype html>\n'+document.documentElement.outerHTML:'';
    const [{openEditor},assets]=await Promise.all([import('./editor/editor.js'),loadAssets()]);
    return openEditor(assets,snapshot,source);
  }
  const draft=snapshot?.play ? snapshot.data : (development ? readPlaytest() : null);
  const fullProgress=profile==='#full-progress';
  const newGame=profile==='#new-game';
  if(fullProgress)document.title='豆豆谷 · 全通关 100%';
  else if(newGame)document.title='豆豆谷 · 每次重新玩';
  const paper=new Image();
  paper.src=typeof __PAPER_URL__==='undefined'?'./assets/paper-map.png':__PAPER_URL__;
  const options=engineOptions(params);
  const [{layout,model,vehicles,bear,doudou,pets,tools,studio},art,renderer,PhysicsWorld]=await Promise.all([
    loadAssets(),loadFaceArt(faceAssets),
    initRenderer(document.querySelector('#view'),options.renderer),initPhysics(options.physics),paper.decode()
  ]);
  const canvas=renderer.domElement;
  canvas.dataset.physics=PhysicsWorld?'Rapier':'Cannon';
  layout.paperArt=paper;
  layout.fullProgress=fullProgress;
  layout.tutorial=needsIntro(profile,draft);
  layout.stones=riverStones(model.getObjectByName("River_Water"),layout);
  const sim=createSim(gameLayout(layout,draft),(...args)=>audio.cue(...args),Math.random,PhysicsWorld),s=sim.state;
  const audio=createAudio(sim.layout),hud=createHud(canvas,audio,art,!!draft);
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
  const draw=makeWorld(renderer,sim.layout,model,s,vehicles,bear,doudou,pets,tools,audio.cue,sim.canWalk,art);
  const lighting=document.querySelector('.rg-settings select');
  let appliedLighting='base';
  const net=lanUi?createLanNet(sim,info=>{
    lanUi.update(info);
    lighting.disabled=info.connected&&!info.isHost;
    if(!info.connected||info.lighting===appliedLighting)return;
    appliedLighting=info.lighting;
    lighting.value=String(appliedLighting);
    draw.selectLighting(appliedLighting);
  },audio.peerTreeHit):{connected:false};
  // The dev server marks LAN clients too. Editor access alone is local-only.
  const devServer=typeof __DEV_EDITOR__==='undefined'&&document.documentElement.hasAttribute('data-dev-tools');
  const devTools=devServer&&!draft
    ? (await import('./dev-tools.js')).installDevTools(sim,net,hud) : null;
  lighting.onchange=()=>{
    const value=lighting.value==='base'?'base':Number(lighting.value);
    if(net.connected){
      // Only the room's reply changes the scene, including on the host.
      if(!net.setLighting(value))lighting.value=String(appliedLighting);
      return;
    }
    draw.selectLighting(value);
  };
  followEditor(draft,live=>{
    lighting.value='-1';
    draw.selectLighting(-1,live);
  });
  const display=setupDisplay(draw,net,canvas,devServer);
  engineControls(options,canvas);

  if(location.hostname==='127.0.0.1'&&params.has('test')){
    window.testRun=sim;
    window.testMetrics=()=>({calls:draw.calls,triangles:draw.triangles,gpu:draw.gpuMs});
    window.frameProbe?.track(animate);
  }
  const enterStudio=prepareFaceRoom(studio,art,doudou.scene,s,draw);
  const reticle={x:0,y:0};
  let last,paused=false,controls={},resetView=false,zoomDelta=0;
  const clock=gameClock(tick);
  const queue=frameQueue(renderer);
  let drawDt=0;
  function resetClock(){
    last=performance.now();
    drawDt=0;
    zoomDelta=0;
    resetView=false;
    clock.reset();
    draw.motion.reset();
    display.reset();
  }
  document.addEventListener('visibilitychange',resetClock);
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();
    audio.pause(true);
    warn('画面恢复中，请稍候。',false);
  });
  canvas.addEventListener('webglcontextrestored',()=>{
    warning.hidden=true;
    resetClock();
    audio.pause(paused);
    window.dispatchEvent(new Event('resize'));
  });
  if(renderer.isWebGPURenderer)renderer.onDeviceLost=()=>{
    audio.pause(true);
    warn('图形设备已断开，请重新打开豆豆谷。');
  };
  function tick(dt){
    const c=controls=hud.read();
    const x=s.x,y=s.y,driving=s.driving,skating=s.skating;
    resetView ||= !!c.reset;
    // Deliver each wheel event once, even if this frame has several ticks.
    zoomDelta+=c.zoom||0;
    draw.motion.capture();
    if(!s.defeat&&!s.rescue&&!s.mapOpen&&!c.map&&!s.driving&&!s.passenger&&!s.carrying){
      const center=draw.aim();
      c.lock=center?.index??-1;
      c.aimPoint=center?.point;
      if(c.strike||c.holding){
        c.hit=c.aim?draw.aim(c.aim):center;
        if(c.aim||c.mouseLook){
          const index=draw.bearAt(c.aim||reticle);
          if(index>=0){c.bearIndex=index;c.hit=null}
        }
      }
    }else c.lock=-1;
    sim.step(dt,c);
    if(s.openMirror)return false;
    // Ignore entering/exiting the vehicle, respawns and other teleports.
    const distance=Math.hypot(s.x-x,s.y-y);
    const movement=s.passenger?Math.abs(s.passengerTruck.speed)*dt:driving===s.driving&&skating===s.skating&&!c.reset&&distance<=dt*(driving?16:s.skating?12:8.1)+.01?distance:0;
    audio.update(s,c,dt,s.air>0&&!s.onRock&&!s.onBed?0:movement);
  }
  function resume(){
    hud.start();
    audio.pause(false);
    resetClock();
    requestAnimationFrame(animate);
  }
  function animate(now){
    let dt=Math.max(0,Math.min(.1,(now-last)/1000));
    last=now;
    const suspended=hud.paused||!!devTools?.open;
    if(suspended!==paused){
      paused=suspended;
      audio.manual(paused,hud.resetPending);
      resetClock();
      dt=0;
    }
    if(!paused&&!document.hidden&&warning.hidden){
      const before=draw.monitor?performance.now():0;
      const steps=clock.advance(dt);
      if(net.connected&&steps)net.tick(steps*tickSeconds);
      if(s.openMirror){
        s.openMirror=false;
        hud.suspend();
        audio.pause(true);
        enterStudio(resume,true);
        return;
      }
      // Input, simulation and LAN stay live under GPU pressure. Retain
      // elapsed animation time, reset and wheel input until the next draw.
      drawDt=Math.min(.1,drawDt+dt);
      if(!resetView&&!controls.photo&&queue?.busy(now)){
        requestAnimationFrame(animate);
        return false;
      }
      const simMs=draw.monitor?performance.now()-before:0;
      controls.reset=resetView;
      controls.zoom=zoomDelta;
      draw(drawDt,controls,now/1000,'game',clock.alpha);
      queue?.submitted(now);
      drawDt=0;
      zoomDelta=0;
      resetView=false;
      hud.update(s,draw.heading);
      display.frame(now,simMs,draw.monitor?performance.now()-before:0);
    }else if(net.connected)net.tick(dt,true);
    requestAnimationFrame(animate);
  }
  const cover=()=>draw(0,{},0,'cover');
  window.addEventListener('resize',cover);
  cover();hud.update(s);
  const enter=()=>{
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
      if(s.tutorial)rememberIntro();
      audio.start();
      resetClock();
      requestAnimationFrame(animate);
    });
  };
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
    resetClock();
    requestAnimationFrame(animate);
  }else{
    const detail=fullProgress?'9999 金币 · 全装备与招式已解锁 · 不影响普通开局':
      newGame?'零金币新局 · 保留你的捏脸偏好':
      lanUi?'选好模式，出发去林场':'先给豆豆选个表情和肤色';
    hud.ready(()=>playOpening(enter),detail);
    lanUi?.ready(net,enter);
  }
}
const warning=document.querySelector('.rg-error');
const retry=warning.querySelector('button');
const warn=(text,allowRetry=true)=>{
  retry.hidden=!allowRetry;
  warning.querySelector('p').textContent=text;
  warning.hidden=false;
};
window.addEventListener('error',()=>warn('画面遇到了问题，请重新打开豆豆谷。'));

import {engineOptions,engineControls,initPhysics} from './engines.js';
import {initRenderer,watchRenderer} from './renderer.js';
import {gameClock,tickSeconds} from './game-clock.js';
import {frameQueue} from './frame-queue.js';
import {makeWorld} from './world.js';
import {backgroundJob,yieldForLoading} from './loading-steps.js';
import {createSim} from './sim.js';
import {createHud} from './hud.js';
import {needsIntro} from './guidance.js';
import {createAudio} from './audio.js';
import {loadFaceArt} from './face-art.js';
import {faceAssets} from './face-assets.mjs';
import {cabinMirror,mirrorEntrance} from './cabin-mirror.js';
import {prepareFaceRoom} from './face-room.js';
import {bindCover,finishLoadingTrip} from './cover.js';
import {playOpening,preloadOpening} from './opening.js';
import {soloSave} from './solo-save.js';
import {switchMode,followEditor} from './editor/session.js';
import {gameLayout} from './game-layout.js';
import {prepareRockObstacles} from './rock-collision.js';
import {setupDisplay} from './quality.js';
const params=new URLSearchParams(location.search);
export async function launch({canEdit,devServer,profile},
  {draft,embedded,loadAssets,lobby,paperUrl,installDevTools,opening:loadOpening}){
  const fullProgress=profile==='#full-progress';
  const newGame=profile==='#new-game';
  if(fullProgress)document.title='豆豆谷 · 全通关 100%';
  else if(newGame)document.title='豆豆谷 · 每次重新玩';
  const paper=document.querySelector('.rg-map-paper');
  const options=engineOptions(params);
  const poster=backgroundJob('poster');
  // The device can be ready before the assets. Install its loss handler
  // immediately, including while the scene is being built between tasks.
  let cover,initialized=false;
  const watch=renderer=>watchRenderer(renderer,{
    failed(){
      warn('图形设备已断开，请重新打开豆豆谷。');
      if(initialized){
        audio.pause(true);
        hud.loseFocus();
        enterStudio.abort();
      }
      cover?.suspend();
    },
    interrupted(){
      if(initialized){
        audio.pause(true);
        hud.loseFocus();
      }
      if(warning.hidden)warn('画面恢复中，请稍候。',false);
    },
    restored(){
      if(!retry.hidden)return;
      warning.close();
      warning.hidden=true;
      if(!initialized)return;
      resetClock();
      audio.pause(paused);
      window.dispatchEvent(new Event('resize'));
    }
  });
  async function loadValley(){
    const assets=await loadAssets();
    const terrain=gameLayout({...assets.layout,paperArt:paper,fullProgress,tutorial:needsIntro(profile,draft)},draft);
    await prepareRockObstacles(terrain);
    return {assets,terrain};
  }
  const [{terrain,assets},art,graphics,PhysicsWorld]=await Promise.all([
    loadValley(),loadFaceArt(faceAssets),
    initRenderer(document.querySelector('#view'),options.renderer).then(watch),initPhysics(options.physics)
  ]);
  if(graphics.restoring)await graphics.restoring;
  if(graphics.failed)return;
  const {renderer}=graphics;
  const canvas=renderer.domElement;
  canvas.dataset.physics=PhysicsWorld?'Rapier':'Cannon';
  const sim=createSim(terrain,(...args)=>audio.cue(...args),Math.random,PhysicsWorld),s=sim.state;
  const audio=createAudio(sim.layout),hud=createHud(canvas,audio,art,lobby?.createTeamHud);
  const openEditor=()=>switchMode('#scene-editor');
  if(canEdit && !draft){
    const edit=document.createElement('button');
    edit.type='button';edit.className='rg-editor';edit.textContent='场景编辑器';
    edit.onclick=openEditor;
    document.querySelector('#guide-advanced').append(edit);
  }
  // Keep the map and the shared sample bank off the scene's download
  // path. Settle both while building the world, but surface failures
  // before enabling the first button or entering a direct playtest.
  paper.src=paperUrl;
  const media=Promise.allSettled([audio.ready,paper.decode()]);
  async function waitForMedia(){
    for(const result of await media)if(result.status==='rejected')throw result.reason;
  }
  const draw=await makeWorld(renderer,sim,assets,{
    cue:audio.cue,faceArt:art,poster,createRemotePlayers:lobby?.createRemotePlayers,
  });
  const lanUi=lobby?.ui;
  const net=lobby?.connect(sim,audio.peerTreeHit)??{connected:false};
  const devTools=installDevTools?.(sim,net,hud);
  if(graphics.restoring)await graphics.restoring;
  if(graphics.failed)return;
  followEditor(draft,live=>draw.previewScene(live));
  const display=setupDisplay(draw,net,canvas,devServer);
  engineControls(options,canvas);

  if(location.hostname==='127.0.0.1'&&params.has('test')){
    window.testRun=sim;
    window.testRender={draw,renderer};
    window.testMetrics=()=>({calls:draw.calls,triangles:draw.triangles,gpu:draw.gpuMs});
    window.frameProbe?.track(animate);
  }
  const enterStudio=prepareFaceRoom(assets.studio,art,assets.doudou.scene,s,draw);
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
  initialized=true;
  document.addEventListener('visibilitychange',resetClock);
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
    if(graphics.failed)return;
    if(graphics.restoring){graphics.restoring.then(resume);return}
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
      draw.paused=paused;
      audio.manual(paused,hud.resetPending);
      resetClock();
      dt=0;
    }
    if(!paused&&!document.hidden&&warning.hidden){
      const before=draw.monitor?performance.now():0;
      const steps=clock.advance(dt);
      // Interpolate peers even on a high-refresh frame between physics ticks.
      if(net.connected)net.tick(steps*tickSeconds,false,dt);
      if(s.openMirror){
        s.openMirror=false;
        hud.suspend();
        audio.pause(true);
        enterStudio(resume,true);
        return;
      }
      // Input, simulation and LAN stay live under GPU pressure. Retain
      // elapsed animation time, reset and wheel input until the next draw.
      drawDt+=dt;
      if(!resetView&&!controls.photo&&queue?.busy(now)){
        requestAnimationFrame(animate);
        return false;
      }
      const simMs=draw.monitor?performance.now()-before:0;
      controls.reset=resetView;
      controls.zoom=zoomDelta;
      // Bound the 3D animation step, but let the HUD catch up across skips.
      draw(Math.min(.1,drawDt),controls,now/1000,clock.alpha);
      queue?.submitted(now);
      hud.update(s,draw.heading,drawDt);
      drawDt=0;
      zoomDelta=0;
      resetView=false;
      display.frame(now,simMs,draw.monitor?performance.now()-before:0);
    }else if(net.connected)net.tick(dt,true);
    requestAnimationFrame(animate);
  }
  hud.update(s);
  // Prepare one resource per idle slot. A live harvest can still win the race.
  const kinds=[...new Set(s.trees.map(tree=>tree.kind))];
  const idle=window.requestIdleCallback?.bind(window)??(task=>setTimeout(task,16));
  idle(()=>{
    sim.physics.prepare();
    function prepareNext(){
      if(graphics.failed||graphics.restoring)return;
      draw.prepareLog(kinds.shift());
      if(kinds.length)idle(prepareNext);
    }
    if(kinds.length)idle(prepareNext);
  });
  if(draft){
    if(canEdit && !embedded){
      const back=document.createElement('button');
      back.type='button';back.textContent='返回编辑器';back.className='rg-home rg-back-edit';
      back.onclick=openEditor;
      document.querySelector('.rg-manual footer').append(back);
    }
    await waitForMedia();
    hud.start();
    audio.start();
    resetClock();
    requestAnimationFrame(animate);
  }else{
    await Promise.all([...document.querySelectorAll('.rg-inscriptions,.rg-maple')].map(image=>image.decode()));
    const save=fullProgress||newGame?null:soloSave(sim);
    function begin(slot){
      if(graphics.failed)return;
      if(graphics.restoring){graphics.restoring.then(()=>begin(slot));return}
      draw.paused=false;
      hud.update(s,draw.heading);
      hud.start(s,net.connected);
      slot?.start();
      const back=document.querySelector('.rg-return-title');
      back.hidden=false;
      back.onclick=()=>{
        // A disconnected LAN game still belongs to the room, never the solo slot.
        if(slot&&!slot.flush()&&!confirm('本次进度未能保存，仍要返回主界面吗？'))return;
        if(net.connected)net.disconnect();
        // The original cover was disposed after the opening. Rebuild it with
        // the same launch options and no live input or world from this session.
        location.reload();
      };
      audio.start();
      resetClock();
      requestAnimationFrame(animate);
    }
    function continueSolo(){
      if(!save?.restore())return false;
      enter({slot:save,showStudio:false});
      return true;
    }
    function newSolo(){
      enter({slot:save,showStudio:!save?.available});
    }
    let opening,preparedFilm;
    function enter({slot,showStudio}){
      if(graphics.failed)return;
      // The live opening needs the gameplay scene and drawing buffer.
      closeCover();
      cover.dispose();
      cover=null;
      // Another tab may have saved a game since this tab warmed the mirror.
      if(!showStudio)enterStudio.discardPrepared();
      let room;
      // Stage only the picture. Keep input, simulation and the solo slot
      // untouched until handoff. A LAN player can have a solo save and
      // therefore have skipped the handheld warm-up on the loading screen.
      const preparation=[];
      if(showStudio){
        preparation.push(draw.prepareCabin,()=>{room=draw.openStudio(false)},enterStudio.prepare);
      }else{
        preparation.push(()=>{
          draw(0,{reset:true},0);
          draw.paused=true;
        });
      }
      playOpening(()=>{
        // A terminal error may have opened a retry dialog during playback.
        if(!warning.hidden&&!retry.hidden)return;
        // A saved appearance skips the mirror, never the film. Keep the
        // restored position (or the fresh cabin spawn) and start saving now.
        if(!showStudio)return begin(slot);
        const mirror=cabinMirror(sim.layout);
        if(mirror){
          Object.assign(s,mirrorEntrance(mirror));
          sim.step(0);
        }
        enterStudio(()=>begin(slot),false,room);
      },preparation,graphics,opening,preparedFilm);
      preparedFilm=opening=undefined;
    }
    cover=bindCover({resume:continueSolo,begin:newSolo,lanUi,save,sound:audio.cover(),
      preload(){if(opening)preparedFilm=preloadOpening()}
    });
    // Keep the loading paper opaque while the three first renders upload
    // their textures and shaders. Give the browser a turn between batches.
    async function nextBatch(){
      await yieldForLoading();
      if(graphics.restoring)await graphics.restoring;
      return !graphics.failed;
    }
    if(!await nextBatch())return;
    await draw.prepareCabin();
    // Compile the first camera marks with gameplay lighting, before the
    // menu temporarily adds its own key light to the same scene.
    if(loadOpening){
      try{
        const {prepareOpening}=await loadOpening();
        opening=await prepareOpening(draw,sim.layout,art,enterStudio.previewFace);
      }catch(error){
        console.warn('开场资源载入失败，跳过动画',error);
      }
    }
    if(!save?.available){
      if(!await nextBatch())return;
      await enterStudio.preload();
    }
    if(renderer.backend?.isWebGPUBackend)await renderer.backend.device.queue.onSubmittedWorkDone();
    if(!await nextBatch())return;
    const closeCover=await draw.openCover(cover);
    await waitForMedia();
    if(graphics.restoring)await graphics.restoring;
    if(graphics.failed){cover.suspend();return}
    opening?.warm();
    await finishLoadingTrip(cover);
    if(graphics.failed)return;
    lanUi?.ready(net,()=>enter({showStudio:true}));
    const detail=fullProgress?'9999 金币 · 全装备与招式已解锁 · 不影响普通开局':
      newGame?'零金币新局 · 保留你的捏脸偏好':'';
    hud.ready(detail);
  }
}
const warning=document.querySelector('.rg-error');
const retry=warning.querySelector('button');
const warn=(text,allowRetry=true)=>{
  retry.hidden=!allowRetry;
  warning.querySelector('p').textContent=text;
  warning.hidden=false;
  // The film, studio and pause menu can already be in the top layer.
  if(!warning.open)warning.showModal();
};
window.addEventListener('error',()=>warn('画面遇到了问题，请重新打开豆豆谷。'));

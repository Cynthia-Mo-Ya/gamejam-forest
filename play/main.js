import {initPhysics} from './runtime/engines.ts';
import {initRenderer} from './runtime/renderer.js';
import {makeWorld} from './world.js';
import {backgroundJob,buildInBatches} from './runtime/loading-steps.js';
import {createSim} from '../packages/simulation/sim.js';
import {createHud} from './ui/hud.js';
import {needsIntro} from '../packages/gameplay/guidance.js';
import {createAudio} from './audio/audio.js';
import {loadFaceArt} from './studio/face-art.js';
import {prepareFaceRoom} from './studio/face-room.js';
import {gameLayout} from '../packages/world/game-layout.js';
import {prepareRockObstacles} from '../packages/world/rock-collision.js';
import {setupDisplay} from './runtime/quality.js';
import {faceAssets} from './data/face-assets.mjs';
import {createGameLoop} from './runtime/game-loop.js';
import {showTitle} from './runtime/title-session.js';
import {gameErrors,monitorGraphics} from './runtime/game-errors.js';

export async function launch({canEdit,devServer,profile},
  {platform,draft,embedded,loadAssets,lobby,panels,paperUrl,installDevTools,opening:loadOpening}){
  const fullProgress=profile==='#full-progress';
  const newGame=profile==='#new-game';
  if(fullProgress)document.title='豆豆谷 · 全通关 100%';
  else if(newGame)document.title='豆豆谷 · 每次重新玩';
  const paper=document.querySelector('.rg-map-paper');
  const {engines:options,openEditor,onEnd}=platform;
  const title={cover:null};
  const errors=gameErrors(platform);
  onEnd?.(()=>title.cover?.dispose());
  const poster=backgroundJob('poster');
  async function loadValley(){
    const assets=await loadAssets();
    const terrain=gameLayout({...assets.layout,paperArt:paper,fullProgress,tutorial:needsIntro(profile,draft)},draft);
    await prepareRockObstacles(terrain,buildInBatches);
    return {assets,terrain};
  }
  const [{terrain,assets},art,graphics,PhysicsWorld]=await Promise.all([
    loadValley(),loadFaceArt(faceAssets),
    initRenderer(document.querySelector('#view'),options.renderer).then(renderer=>monitorGraphics(renderer,errors,title,onEnd)),initPhysics()
  ]);
  if(graphics.restoring)await graphics.restoring;
  if(graphics.failed)return;
  const {renderer}=graphics;
  const canvas=renderer.domElement;
  canvas.dataset.physics='Rapier';
  const sim=createSim(terrain,(...args)=>audio.cue(...args),Math.random,PhysicsWorld),s=sim.state;
  const audio=createAudio(sim.layout),hud=createHud(canvas,audio,art,lobby?.createTeamHud,panels?.mountGuide);
  onEnd?.(()=>{hud.suspend();sim.physics.reset()});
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
  onEnd?.(draw.dispose);
  const net=lobby?.connect(sim,audio.peerTreeHit)??{connected:false};
  const devTools=installDevTools?.(sim,net,hud);
  if(graphics.restoring)await graphics.restoring;
  if(graphics.failed)return;
  platform.followEditor?.(draft,live=>draw.previewScene(live));
  const display=setupDisplay(draw,net,canvas,devServer);
  platform.engineControls?.(options,canvas);

  const enterStudio=prepareFaceRoom(assets.studio,art,assets.doudou.scene,s,draw);
  const loop=createGameLoop({sim,hud,draw,graphics,audio,net,display,devTools,enterStudio,warning:errors.warning});
  graphics.attach({audio,hud,enterStudio,loop});
  document.addEventListener('visibilitychange',loop.resetClock);
  onEnd?.(()=>{
    loop.stop();
    document.removeEventListener('visibilitychange',loop.resetClock);
    enterStudio.abort();
  });
  if(platform.exposeTest){
    window.testRun=sim;
    window.testRender={draw,renderer};
    window.testMetrics=()=>({calls:draw.calls,triangles:draw.triangles,gpu:draw.gpuMs});
    window.frameProbe?.track(loop.animate);
  }
  hud.update(s);
  // Prepare one resource per idle slot. A live harvest can still win the race.
  const kinds=[...new Set(s.trees.map(tree=>tree.kind))];
  const idle=window.requestIdleCallback?.bind(window)??(task=>setTimeout(task,16));
  idle(()=>{
    if(graphics.failed)return;
    if(!loop.threaded)sim.physics.prepare();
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
    return loop.start();
  }
  await Promise.all([...document.querySelectorAll('.rg-inscriptions,.rg-maple')].map(image=>image.decode()));
  return showTitle({sim,hud,draw,graphics,audio,net,lanUi:lobby?.ui,enterStudio,art,loop,
    loadOpening,waitForMedia,profile,platform,errors,title});
}

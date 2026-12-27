import {initPhysics} from './runtime/engines.ts';
import {initRenderer} from './runtime/renderer.ts';
import {makeWorld} from './world.ts';
import {backgroundJob,buildInBatches} from './runtime/loading-steps.ts';
import {createSim} from '../packages/simulation/sim.ts';
import {createHud} from './ui/hud.ts';
import {needsIntro} from '../packages/gameplay/guidance.ts';
import {createAudio} from './audio/audio.ts';
import {loadFaceArt} from './studio/face-art.ts';
import {prepareFaceRoom} from './studio/face-room.js';
import {gameLayout} from '../packages/world/game-layout.ts';
import {prepareRockObstacles} from '../packages/world/rock-collision.ts';
import {setupDisplay} from './runtime/quality.ts';
import {faceAssets} from './data/face-assets.ts';
import {createGameLoop} from './runtime/game-loop.ts';
import {showTitle,type Platform,type TitleSession} from './runtime/title-session.ts';
import {gameErrors,monitorGraphics} from './runtime/game-errors.ts';

type Panels=typeof import('../packages/ui/browser.tsx');
interface Services {
  platform:Platform;
  loadAssets:typeof import('./assets.ts').loadAssets;
  loadPanels?:()=>Promise<Panels>;
  openLobby?:typeof import('./lan/multiplayer.ts').openLobby;
  paperUrl:string;
  installDevTools?:typeof import('./dev-tools.ts').installDevTools;
  opening?:TitleSession['loadOpening'];
}
interface Mode {devServer:boolean;profile:string}
export async function launch({devServer,profile}:Mode,
  {platform,loadAssets,openLobby,loadPanels,paperUrl,installDevTools,opening:loadOpening}:Services){
  const fullProgress=profile==='#full-progress';
  const newGame=profile==='#new-game';
  if(fullProgress)document.title='豆豆谷 · 全通关 100%';
  else if(newGame)document.title='豆豆谷 · 每次重新玩';
  const paper=document.querySelector<HTMLImageElement>('.rg-map-paper')!;
  const {engines:options,onEnd}=platform;
  const title:TitleSession['title']={cover:null};
  const errors=gameErrors(platform);
  onEnd?.(()=>title.cover?.dispose());
  const poster=backgroundJob('poster');
  async function loadValley(){
    const assets=await loadAssets();
    const terrain=gameLayout({...assets.layout,fullProgress,tutorial:needsIntro(profile)});
    await prepareRockObstacles(terrain,buildInBatches);
    return {assets,terrain};
  }
  const [{terrain,assets},art,graphics,PhysicsWorld,panels]=await Promise.all([
    loadValley(),loadFaceArt(faceAssets),
    initRenderer(document.querySelector<HTMLCanvasElement>('#view')!,options.renderer).then(renderer=>monitorGraphics(renderer,errors,title,onEnd)),initPhysics(),loadPanels?.()
  ]);
  if(graphics.restoring)await graphics.restoring;
  if(graphics.failed)return;
  const {renderer}=graphics;
  const canvas=renderer.domElement;
  canvas.dataset.physics='Rapier';
  const sim=createSim(terrain,(...args)=>audio.cue(...args),Math.random,PhysicsWorld),s=sim.state;
  const audio=createAudio(sim.layout);
  const lobby=panels&&openLobby?.(panels,sim,audio.peerTreeHit);
  const hud=createHud(canvas,audio,art,lobby?.createTeamHud,panels?.mountGuide);
  onEnd?.(()=>{hud.suspend();sim.physics.reset()});
  // Keep the map and the shared sample bank off the scene's download
  // path. Settle both while building the world, but surface failures
  // before enabling the first button.
  paper.src=paperUrl;
  const media=Promise.allSettled([audio.ready,paper.decode()]);
  async function waitForMedia(){
    for(const result of await media)if(result.status==='rejected')throw result.reason;
  }
  const draw=await makeWorld(renderer,sim,assets,{
    markers:hud.markers,cue:audio.cue,faceArt:art,paperArt:paper,poster,createRemotePlayers:lobby?.createRemotePlayers,
  });
  onEnd?.(draw.dispose);
  const net=lobby?.net??{connected:false,disconnect(){},tick(){},devChange(){}};
  const devTools=installDevTools?.(sim,net,hud);
  if(graphics.restoring)await graphics.restoring;
  if(graphics.failed)return;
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
    const host=Object.assign(window,{testRun:sim,testRender:{draw,renderer,preparePeers:lobby?.prepareViews},
      testMetrics:()=>({calls:draw.calls,triangles:draw.triangles,gpu:draw.gpuMs})});
    if('frameProbe' in host)(host.frameProbe as {track(callback:FrameRequestCallback):void})?.track(loop.animate);
  }
  hud.update(s);
  // Prepare one resource per idle slot. A live harvest can still win the race.
  const kinds=[...new Set(s.trees.map((tree:{kind:string})=>tree.kind))];
  const idle=window.requestIdleCallback?.bind(window)??((task:()=>void)=>setTimeout(task,16));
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
  await Promise.all([...document.querySelectorAll<HTMLImageElement>('.rg-inscriptions,.rg-maple')].map(image=>image.decode()));
  return showTitle({sim,hud,draw,graphics,audio,net,lanUi:lobby?.ui,enterStudio,art,loop,
    loadOpening,waitForMedia,profile,platform,errors,title});
}

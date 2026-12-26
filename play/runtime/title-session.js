import {cabinMirror,mirrorEntrance} from '../../packages/gameplay/cabin-mirror.ts';
import {bindCover,finishLoadingTrip} from '../ui/cover.js';
import {activateOpening,playOpening,preloadOpening} from '../ui/opening.js';
import {soloSave} from '../../packages/persistence/solo-save.ts';
import {yieldForLoading} from './loading-steps.js';

// Capture the selected mode at admission. Losing the socket during the
// film or during play must never turn a LAN session into a solo save.
export async function showTitle({sim,hud,draw,graphics,audio,net,lanUi,enterStudio,art,loop,
  loadOpening,waitForMedia,profile,platform,errors,title}){
  const {warning,retry,warn}=errors;
  const {state:s}=sim;
  const {renderer}=graphics;
  const fullProgress=profile==='#full-progress',newGame=profile==='#new-game';
  const save=fullProgress||newGame?null:soloSave(sim,platform.saveHost??window);
  platform.onEnd?.(()=>save?.dispose());
  let startSimulation;
  function begin(slot){
    if(graphics.failed)return;
    if(graphics.restoring){graphics.restoring.then(()=>begin(slot)).catch(entryFailed);return}
    const simulation=startSimulation?.();
    renderer.domElement.dataset.simulation=simulation?'worker':'inline';
    draw.paused=false;
    hud.update(s,draw.heading);
    hud.start(s,net.connected);
    slot?.start();
    const back=document.querySelector('.rg-return-title');
    back.hidden=false;
    platform.bindMenu(back,slot,net);
    audio.start();
    draw.warmBackground?.();
    loop.start(simulation);
  }
  function continueSolo(){
    if(!save?.restore())return false;
    enter({mode:'solo',slot:save,showStudio:false});
    return true;
  }
  function newSolo(){
    enter({mode:'solo',slot:save,showStudio:!save?.available});
  }
  let opening,openingModule,preparedFilm,entering=false;
  function entryFailed(error){
    console.error('进入游戏失败',error);
    warn('进入林场时遇到了问题，请重试。');
    enterStudio.abort();
  }
  function enter(options){
    if(entering||graphics.failed)return;
    entering=true;
    startEntry(options).catch(entryFailed);
  }
  async function startEntry({mode,slot,showStudio}){
    if(mode==='solo')activateOpening(preparedFilm);
    const preparing=mode==='solo'&&platform.prepareSolo?.(sim,showStudio,message=>{
      console.error('模拟线程已停止',message);
      slot?.flush();
      const url=new URL(location.href);
      url.searchParams.set('simulation','inline');
      history.replaceState(history.state,'',url);
      warn('模拟线程已停止，请用单线程模式重新进入游戏。');
    });
    hud.entering();
    // The live opening needs the gameplay scene and drawing buffer.
    closeCover();
    title.cover.dispose();
    title.cover=null;
    // Another tab may have saved a game since this tab warmed the mirror.
    if(!showStudio)enterStudio.discardPrepared();
    // Compile the opening film after gameplay lighting is restored,
    // keeping the initial title menu free of film/cabin/studio shaders.
    if(loadOpening){
      try{
        const module=await (openingModule??loadOpening());
        if(graphics.restoring)await graphics.restoring;
        if(graphics.failed)return;
        if(module)opening=await module.prepareOpening(draw,sim.layout,art,enterStudio.previewFace);
      }catch(error){
        console.warn('开场资源载入失败，跳过动画',error);
      }
    }
    if(graphics.restoring)await graphics.restoring;
    if(graphics.failed)return;
    let room;
    // Stage only the picture. Keep input, simulation and the solo slot
    // untouched until handoff. Only the handheld can compile during the
    // wipe. The cabin must wait until the director releases the scene.
    const preparation=[];
    if(showStudio){
      preparation.push(draw.prepareCabin,()=>{room=draw.openStudio(false)},enterStudio.preload);
    }else{
      preparation.push(async()=>{
        await draw.prepareGameplay();
        draw.paused=true;
      });
    }
    if(preparing)preparation.push(async()=>{startSimulation=await preparing});
    await playOpening(()=>{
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
      enterStudio(()=>{
        // Everyone sees the same centred preview. Take the room's assigned
        // place only after the face studio closes, before the first input frame.
        if(mode==='multiplayer'&&mirror&&s.playerSlot){
          Object.assign(s,mirrorEntrance(mirror,s.playerSlot));
          sim.step(0);
        }
        begin(slot);
      },false,room);
    },preparation,graphics,opening,preparedFilm,showStudio?enterStudio.compile:undefined);
    preparedFilm=opening=openingModule=undefined;
  }
  const cover=title.cover=bindCover({resume:continueSolo,begin:newSolo,lanUi,save,sound:audio.cover(),
    openHelp:hud.openHelp,confirmNew:platform.confirmNew,
    preload(){
      if(loadOpening){
        preparedFilm=preloadOpening();
        openingModule??=loadOpening().catch(error=>{
          console.warn('开场模块预加载失败，跳过动画',error);
          return null;
        });
      }
    }
  });
  // Keep the loading paper opaque while the cover uploads its textures
  // and shaders. Defer film, cabin and studio compilation until entry.
  async function nextBatch(){
    await yieldForLoading();
    if(graphics.restoring)await graphics.restoring;
    return !graphics.failed;
  }
  if(!await nextBatch())return;
  const closeCover=await draw.openCover(cover);
  if(renderer.backend?.isWebGPUBackend)await renderer.backend.device.queue.onSubmittedWorkDone();
  await waitForMedia();
  if(graphics.restoring)await graphics.restoring;
  if(graphics.failed){cover.suspend();return}
  await finishLoadingTrip(cover);
  if(graphics.failed)return;
  lanUi?.ready(net,()=>enter({mode:'multiplayer',showStudio:true}),()=>activateOpening(preparedFilm));
  const detail=fullProgress?'9999 金币 · 全装备与招式已解锁 · 不影响普通开局':
    newGame?'零金币新局 · 保留你的捏脸偏好':'';
  hud.ready(detail);
  if(platform.restart)newSolo();
}

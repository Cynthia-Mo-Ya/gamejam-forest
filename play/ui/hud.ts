import {ScreenMarkers} from '../runtime/screen-markers.ts';
import type {GameState} from '../../packages/simulation/state.ts';
import type {createTeamHud as TeamHud} from '../lan/team-hud.ts';
import type {mountGuide as Guide} from '../../packages/ui/guide.tsx';
import {showDialog} from '../runtime/dialog.ts';
import {touchScreen} from '../runtime/viewport.ts';
import {criticalHealth} from '../../packages/gameplay/health.ts';
import {setupManual} from './manual.ts';
import {heartOverlays} from './combat-icons.ts';
import {guidance} from './guidance.ts';
import {setupPhoto} from './photo.ts';
import {createCaption,element,setHidden} from './hud-elements.ts';
import {createNoiseMeter,createOffer,createRescueView,createWallet} from './hud-readouts.ts';
import {createPrompts} from './hud-prompts.ts';
import {createInput,type PlayMode} from './hud-input.ts';
import {createSettings} from './hud-settings.ts';

interface Sounds {
  enable(active:boolean):void;
  hover():void;
  page(index:number):void;
}
declare const __DOUYIN__:boolean;

export function createHud(canvas:HTMLCanvasElement, audio:Sounds, faceArt:Parameters<typeof TeamHud>[1],
  createTeamHud?:typeof TeamHud, mountGuide?:typeof Guide) {
  const root = element(document,".rg-hud");
  // Projected log prices live beside the canvas, outside the main HUD.
  const touch = touchScreen();
  const rotate=document.querySelector<HTMLDialogElement>(".rg-rotate");
  const load = element(root,".rg-load");
  const ride=element(root,".rg-ride");
  const mapToggle=element<HTMLButtonElement>(root,".rg-map-toggle");
  const quick=element(root,".rg-quick");
  const toggle=element<HTMLButtonElement>(quick,".rg-quick-toggle");
  const center = element(root,".rg-center");
  const cross=element(center,".rg-cross");
  const loadcopy=element(load,'.rg-loadcopy');
  const rescue=createRescueView(root,touch);
  const caption=createCaption(touch);
  const prompts=createPrompts(root,touch,caption);
  const readNoise=createNoiseMeter(root);
  const wallet=createWallet(root);
  const offer=createOffer(root,touch,caption);
  const markers=new ScreenMarkers();
  const guide=guidance(root,touch,caption,markers);
  const hearts=heartOverlays(root,markers);
  const manual=element<HTMLDialogElement>(root,".rg-manual");
  const welcome=element<HTMLDialogElement>(root,'.rg-welcome');
  const {openManual,openSettings}=setupManual(manual,touch,caption,audio.page,mountGuide);
  let deliveryStep:number|undefined,unlocked=0;
  const mode:PlayMode={live:false,reading:false,walkingMap:false,defeated:false,rescuing:false};
  const settings=createSettings(manual,audio);
  const photo=typeof __DOUYIN__!=='undefined'&&__DOUYIN__
    ? null
    : setupPhoto(root,canvas,()=>mode.live&&!mode.defeated&&!mode.reading&&!welcome.open&&!mode.rescuing&&!!ride.hidden,
    ()=>{if(manual.open)resume();loseFocus()},
    ()=>{stopInput();captureMouse()});
  const input=createInput(mode,{
    canvas,root,touch,welcome,manual,rotate,quick,ride,mapToggle,returnButton:rescue.returnButton,toggle,settings,photo,
  });
  const {captureMouse,releaseMouse,stopInput,loseFocus,pulse}=input;

  welcome.addEventListener('close',()=>{
    root.classList.remove('is-welcoming');
    stopInput();
    captureMouse();
  });
  toggle.onclick=()=>{
    if(!mode.live||welcome.open||mode.reading||mode.defeated||mode.rescuing||!ride.hidden)return;
    if(manual.open){resume();return}
    releaseMouse();stopInput();openManual(deliveryStep,unlocked);
  };
  function resume(){manual.close()}
  element<HTMLButtonElement>(manual,".rg-resume").onclick=resume;
  element<HTMLButtonElement>(manual,".rg-home").onclick=()=>{
    if(!manual.open)return;
    resume();pulse("reset");
  };
  manual.addEventListener("close",()=>{if(mode.live){toggle.blur();captureMouse()}});
  // Bind to the buttons themselves so crossing their lettering or SVG paths
  // can't retrigger the hover sound. Touch gets only the activation cue.
  for(const button of root.querySelectorAll<HTMLButtonElement>(".rg-top button,.rg-quick button,.rg-map-toggle,.rg-manual button,.rg-welcome button")){
    button.addEventListener("pointerenter",event=>{
      if(mode.live&&event.pointerType==="mouse"&&!event.buttons&&!document.pointerLockElement)audio.hover();
    });
  }
  return {
    markers,
    openHelp:()=>openSettings(true),
    ready(detail:string) {
      const options=element<HTMLButtonElement>(load,'.rg-options');
      options.onclick=()=>openSettings();
      options.disabled=false;
      loadcopy.textContent = detail;
      load.classList.add("ready");
    },
    entering() {
      // Reuse the opaque loading paper until a modal or gameplay covers it.
      element<HTMLButtonElement>(load,'.rg-options').disabled=true;
      element(load,'.rg-back').hidden=true;
      loadcopy.textContent='正在进入林场';
      load.classList.remove('ready');
    },
    start(initial?:GameState,online=false) {
      if(online&&createTeamHud&&!mode.team)mode.team=createTeamHud(root,faceArt,audio.page);
      mode.live = true;
      root.classList.remove("is-loading");
      root.classList.add("is-live");
      if(initial?.tutorial){
        loseFocus();
        element(welcome,'small').hidden=!online;
        element<HTMLButtonElement>(welcome,'.rg-welcome-skip').onclick=()=>{initial.tutorial=false;welcome.close()};
        element<HTMLButtonElement>(welcome,'.rg-welcome-start').onclick=()=>welcome.close();
        root.classList.add('is-welcoming');
        showDialog(welcome);
        return;
      }
      // The studio just moved the canvas out of its modal dialog. Let the
      // document settle before requesting pointer lock on that canvas.
      requestAnimationFrame(()=>{if(document.hasFocus())captureMouse()});
    },
    loseFocus,
    suspend(){
      mode.live=false;
      stopInput();
      releaseMouse();
    },
    get canDebug(){return mode.live&&!photo?.active&&!welcome.open&&!mode.reading&&!!ride.hidden},
    get paused(){return manual.open||welcome.open||!!rotate?.open},
    get resetPending(){return input.resetPending},
    read:input.read,
    update(state:GameState,heading=state.yaw+(state.viewYaw||0),dt=0) {
      root.classList.toggle("is-critical",criticalHealth(state.hp));
      input.updateWood(state);
      readNoise(state,dt);
      photo?.afterFrame(state);
      mode.team?.(state);
      const seated=!!(state.driving||state.passenger);
      if(mode.rescuing!==!!state.rescue){
        mode.rescuing=!!state.rescue;
        root.classList.toggle('is-rescuing',mode.rescuing);
        stopInput();
      }
      if(ride.hidden===!!state.rideHome){
        ride.hidden=!state.rideHome;
        root.classList.toggle("is-riding",!ride.hidden);
        stopInput();
      }
      hearts(state.bears,mode.live&&!state.defeat&&!state.rideHome&&!state.mapOpen&&!state.shop);
      if(state.rideHome)return;
      if(mode.reading!==state.mapOpen){
        mode.reading=state.mapOpen;
        const mapLabel=mode.reading?'收起地图':'打开地图';
        mapToggle.setAttribute('aria-label',mapLabel);
        mapToggle.setAttribute('aria-pressed',String(mode.reading));
        mapToggle.title=mapLabel+' (M)';
        const movable=!seated;
        mode.walkingMap=mode.reading&&movable;
        root.classList.toggle("is-reading",mode.reading);
        root.classList.toggle("is-map-walk",mode.walkingMap);
        // Switching the prop must not release a held key or a captured thumb.
        stopInput(movable);
        if(mode.reading)releaseMouse();else captureMouse();
      }
      if(mode.defeated!==!!state.defeat){
        mode.defeated=!!state.defeat;
        // Movement held during the wake animation takes effect on landing.
        stopInput(!mode.defeated);
        root.classList.toggle("is-defeated",mode.defeated);
        if(!mode.defeated){
          root.classList.remove("is-falling");
          root.style.removeProperty("--blackout");
          root.style.removeProperty("--out-press");
        }
      }
      rescue.update(state);
      settings.showView(state.thirdPerson);
      setHidden(cross,!!state.atMirror||mode.rescuing||!!state.throwAim);
      if(mode.reading)return;
      const shopping=offer(state);
      const teaching=mode.live&&guide(state,heading);
      wallet(state);
      unlocked=input.updateActions(state,seated);
      deliveryStep=state.trips?undefined:state.target?.stage;
      prompts(state,unlocked,teaching,shopping);
    },
  };
}

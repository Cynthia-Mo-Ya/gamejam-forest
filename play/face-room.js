import {yieldForLoading} from './loading-steps.js';
import {createFaceStudio,createStudioView} from './face-studio.js';
import {faceAssets} from './face-assets.mjs';
import {loadFace,normalizeFace,saveFace} from './face-config.js';
import {bindFace} from './portrait.js';

// Keep the cover and the rigged game character on the same saved configuration.
// The handheld renders the original Godot preview mesh with WebGL.
export function prepareFaceRoom(studio,art,actor,state,draw){
  let current=loadFace();
  const paint=bindFace(actor.getObjectByName('DoudouBody'),document.createElement('canvas'));
  state.characterFace=normalizeFace(current);
  state.characterColor=paint(current,art);
  const assets={...studio,...faceAssets,caseImage:art.caseImage,coinImage:art.coinImage};
  const createView=()=>createStudioView(draw.studioRenderer(),assets,art);
  let prepared,abort,primed=false;
  function invalidate(){primed=false}
  function takePrepared(){
    const view=prepared;
    prepared=null;
    primed=false;
    view?.renderer.domElement.removeEventListener('webglcontextlost',invalidate);
    return view;
  }
  function enter(resume,fromMirror=false,room=draw.openStudio(fromMirror)){
    const {backdrop,refresh,restore}=room;
    if(refresh&&(room.width!==innerWidth||room.height!==innerHeight))refresh();
    const ready=primed;
    const view=takePrepared()??createView();
    abort=createFaceStudio({
      view,primed:ready,backdrop,assets,fromMirror,initial:normalizeFace(current),
      // Preview on the actual actor. Only confirmation changes the saved
      // appearance or the configuration broadcast to other players.
      onPreview:refresh&&((config)=>{paint(config,art);refresh()}),
      onConfirm(config){
        current=normalizeFace(config);
        state.characterFace=current;
        state.characterColor=paint(current,art);
        return saveFace(current);
      },
      onLower:restore,onFinish(){abort=null;resume()}
    });
  }
  // Cinematic expressions borrow the local face texture without changing preferences.
  enter.previewFace=(config,ink)=>paint(config??current,ink??art);
  // Prime the actual WebGL materials without opening a dialog or starting
  // the handheld's clock, input listeners or sound.
  enter.preload=async()=>{
    prepared??=createView();
    const view=prepared;
    if(view.renderer.getContext().isContextLost())return;
    await Promise.all([view.bean.prepare(),view.screen.prepare()]);
    await yieldForLoading();
    if(prepared===view)enter.prepare();
  };
  enter.prepare=()=>{
    if(primed)return;
    prepared??=createView();
    // Before the dialog opens there is no resize listener to repaint a
    // lost preview texture. On WebGPU and TSL this is a separate canvas.
    if(prepared.renderer.getContext().isContextLost())return;
    prepared.renderer.domElement.addEventListener('webglcontextlost',invalidate);
    prepared.layers.paint({face:current});
    prepared.bean.render(current,0,0,0);
    prepared.screen.render(0,true,0);
    primed=true;
  };
  enter.discardPrepared=()=>takePrepared()?.destroy();
  enter.abort=()=>{
    enter.discardPrepared();
    abort?.();
    abort=null;
  };
  return enter;
}

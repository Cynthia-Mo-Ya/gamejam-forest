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
  let prepared;
  function enter(resume,fromMirror=false,room=draw.openStudio(fromMirror)){
    const {backdrop,refresh,restore}=room;
    if(refresh&&(room.width!==innerWidth||room.height!==innerHeight))refresh();
    const primed=!!prepared;
    const view=prepared??createView();
    prepared=null;
    createFaceStudio({
      view,primed,backdrop,assets,fromMirror,initial:normalizeFace(current),
      // Preview on the actual actor. Only confirmation changes the saved
      // appearance or the configuration broadcast to other players.
      onPreview:refresh&&((config)=>{paint(config,art);refresh()}),
      onConfirm(config){
        current=normalizeFace(config);
        state.characterFace=current;
        state.characterColor=paint(current,art);
        return saveFace(current);
      },
      onLower:restore,onFinish:resume
    });
  }
  // Prime the actual WebGL materials without opening a dialog or starting
  // the handheld's clock, input listeners or sound.
  enter.prepare=()=>{
    if(prepared)return;
    prepared=createView();
    prepared.layers.paint({face:current});
    prepared.bean.render(current,0,0,0);
    prepared.screen.render(0,true,0);
  };
  enter.discardPrepared=()=>{
    prepared?.destroy();
    prepared=null;
  };
  return enter;
}

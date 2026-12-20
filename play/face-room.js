import {createFaceStudio} from './face-studio.js';
import {faceAssets} from './face-assets.mjs';
import {loadFace,normalizeFace,saveFace} from './face-config.js';
import {bindFace} from './portrait.js';

// Keep the cover and the rigged game character on the same saved configuration.
// The handheld renders the original Godot preview mesh in the same WebGL context.
export function prepareFaceRoom(studio,art,actor,state,draw){
  let current=loadFace();
  const paint=bindFace(actor.getObjectByName('DoudouBody'),document.createElement('canvas'));
  state.characterFace=normalizeFace(current);
  state.characterColor=paint(current,art);
  return (resume,fromMirror=false)=>{
    const {renderer,backdrop,refresh,restore}=draw.openStudio(fromMirror);
    createFaceStudio({
      renderer,backdrop,art,fromMirror,initial:normalizeFace(current),
      assets:{...studio,...faceAssets,caseImage:art.caseImage},
      // Preview on the actual actor. Only confirmation changes the saved
      // appearance or the configuration broadcast to other players.
      onPreview:refresh&&((config)=>{paint(config,art);refresh()}),
      onConfirm(config){
        current=normalizeFace(config);
        state.characterFace=current;
        state.characterColor=paint(current,art);
        return saveFace(current);
      },
      onFinish(done){restore(()=>{done();resume()})}
    });
  };
}

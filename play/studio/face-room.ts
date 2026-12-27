import type {Face} from '../../packages/gameplay/face-config.ts';
import type {GameState} from '../../packages/simulation/state.ts';
import type {Studio} from '../data/scene-types.ts';
import type {FaceArt,FacePainter} from './face-art.ts';
import type {makeWorld} from '../world.ts';
import {studioState} from './studio-state.ts';
import {createFaceStudio,createStudioView} from './face-studio.ts';
import {faceAssets} from '../data/face-assets.ts';
import {loadFace,saveFace} from '../../packages/persistence/face.ts';
import {normalizeFace} from '../../packages/gameplay/face-config.ts';
import {bindFace} from '../render/actors/portrait.ts';

// Keep the cover and the rigged game character on the same saved configuration.
// The handheld renders the original Godot preview mesh with WebGL.
export function prepareFaceRoom(studio:Studio,art:FaceArt,state:Pick<GameState,'characterFace'|'characterColor'>,
  draw:Pick<Awaited<ReturnType<typeof makeWorld>>,'playerBody'|'openStudio'|'studioRenderer'>){
  let current=loadFace();
  const paint=bindFace(draw.playerBody,document.createElement('canvas'));
  state.characterFace=normalizeFace(current);
  state.characterColor=paint(current,art);
  const assets={...studio,...faceAssets,caseImage:art.caseImage,coinImage:art.coinImage};
  const createView=()=>createStudioView(draw.studioRenderer(),assets,art);
  const preview=studioPreview(createView,()=>current);
  let abort:(()=>void)|null=null;
  function enter(resume:()=>void,fromMirror=false,room=draw.openStudio(fromMirror)){
    const {backdrop,refresh,restore}=room;
    if(refresh&&(room.width!==innerWidth||room.height!==innerHeight))refresh();
    const {view,primed}=preview.take();
    abort=createFaceStudio({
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
      onLower:restore,onFinish(){abort=null;resume()}
    });
  }
  // Cinematic expressions borrow the local face texture without changing preferences.
  enter.previewFace=(config?:Face|null,ink?:FacePainter|null)=>paint(config??current,ink??art);
  enter.compile=preview.compile;
  enter.preload=preview.preload;
  enter.discardPrepared=preview.discard;
  enter.abort=()=>{
    preview.discard();
    abort?.();
    abort=null;
  };
  return enter;
}

// One promise per context generation, including after successful linking.
// Taking or discarding the view cancels any continuation waiting to paint.
export function studioPreview(createView:()=>ReturnType<typeof createStudioView>,face:()=>Face){
  let view:ReturnType<typeof createStudioView>|null=null,compiled:Promise<[void,void]>|null=null;
  let primed=false,generation=0;
  function invalidate(){
    generation++;
    compiled=null;
    primed=false;
  }
  function detach(){
    view?.renderer.domElement.removeEventListener('webglcontextlost',invalidate);
    const previous=view;
    view=null;
    invalidate();
    return previous;
  }
  function compile(){
    if(primed)return;
    if(!view){
      view=createView();
      view.renderer.domElement.addEventListener('webglcontextlost',invalidate);
    }
    if(view.renderer.getContext().isContextLost())return;
    if(!compiled){
      const id=generation;
      compiled=Promise.all([view.bean.prepare(),view.screen.prepare()]).catch(error=>{
        if(id===generation)compiled=null;
        throw error;
      });
    }
    return compiled;
  }
  async function preload(){
    const id=generation;
    try{
      await compile();
    }catch(error){
      if(id!==generation)return;
      if(!view)throw error;
      // A speculative link can fail while preload is already waiting on it.
      // The real draw below is authoritative and may still fail entry.
      console.warn('捏脸预编译失败，改为直接绘制',error);
    }
    if(id!==generation||primed||!view||view.renderer.getContext().isContextLost())return;
    const current=face();
    view.layers.paint(studioState(current));
    view.bean.render(current,0,0,0);
    view.screen.render(0,true,0);
    primed=true;
  }
  return {compile,preload,
    take(){
      const ready=primed;
      return {view:detach()??createView(),primed:ready};
    },
    discard:()=>detach()?.destroy()
  };
}

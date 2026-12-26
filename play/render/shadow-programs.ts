import * as T from '../vendor/three.module.min.js';
import {preparePrograms} from './compile-programs.ts';

type ShadowSource=T.Material & {
  map?:T.Texture|null;
  alphaMap?:T.Texture|null;
  displacementMap?:T.Texture|null;
};

// WebGLRenderer.compile only projects colour materials. The first actual
// sun pass links its depth variants synchronously. Match the PCF shadow
// pass (r187 WebGLShadowMap.getDepthMaterial) without moving any live
// meshes or setting their public customDepthMaterial. Hold the programs
// until the real shadow pass has taken its own references.
const shadowSide:T.Side[]=[T.BackSide,T.FrontSide,T.DoubleSide];
export function lightsOf(scene:T.Scene,camera:T.Camera){
  const lights=new T.Scene();
  scene.traverseVisible(o=>{
    if(o instanceof T.Light&&o.layers.test(camera.layers))lights.children.push(o);
  });
  return lights;
}
export function shadowPrograms(renderer:T.WebGLRenderer,scene:T.Scene,camera:T.Camera,casters:T.Mesh[]){
  const sources=new T.Group(),materials=new Map<ShadowSource,T.MeshDepthMaterial>();
  function stage(mesh:T.Mesh,m:ShadowSource|undefined){
    if(!m?.visible||m.displacementMap)return;
    let depth=materials.get(m);
    if(!depth){
      depth=new T.MeshDepthMaterial({
        side:m.shadowSide??shadowSide[m.side],map:m.map??null,alphaMap:m.alphaMap??null,
        alphaTest:m.alphaToCoverage ? .5 : m.alphaTest
      });
      materials.set(m,depth);
    }
    // The renderer reads the skeleton, morph targets and instance colours
    // directly from the mesh. A leaf view avoids copying model hierarchies.
    const leaf:T.Mesh=Object.create(mesh);
    leaf.material=depth;
    leaf.children=[];
    sources.children.push(leaf);
  }
  for(const mesh of casters){
    if(!mesh.castShadow||mesh.customDepthMaterial)continue;
    // The menu planks have a textured front and a separate bevel. The
    // shadow pass renders each material referenced by a geometry group.
    if(Array.isArray(mesh.material)){
      const indices=new Set(mesh.geometry.groups.map(group=>group.materialIndex));
      for(const index of indices)stage(mesh,mesh.material[index??0]);
    }else stage(mesh,mesh.material);
  }
  const scratch=renderer.getRenderTarget()?null:new T.WebGLRenderTarget(1,1,{depthBuffer:false});
  // The shadow renderer keeps light counts but supplies no scene fog.
  const ready=preparePrograms(renderer,sources,camera,lightsOf(scene,camera),scratch);
  scratch?.dispose();
  return {ready,dispose(){for(const m of materials.values())m.dispose()}};
}

// WebGLRenderer.compileAsync traverses even hidden geometry. Restrict it
// to the draw list and the first turn, without reparenting live objects.
// WebGPU already projects and culls the scene in its own compile path.

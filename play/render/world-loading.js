import * as T from '../vendor/three.module.min.js';
import {scarredBark} from './forest/timber.js';
import {releaseClone} from './release-view.js';
import {preparePrograms,linkPrograms} from './compile-programs.ts';
import {buildNow,yieldForLoading} from '../runtime/loading-steps.js';

function keep(owner,resource){
  function dispose(){
    owner.removeEventListener('dispose',dispose);
    resource.dispose();
  }
  owner.addEventListener('dispose',dispose);
  return resource;
}

// r187 prepares node materials, bindings and pipelines before testing the
// instance count. A count of zero skips the draw on both TSL backends.
function warmHarvest(scene,bark,render){
  const chips=scene.getObjectByName('BarkChips');
  const warmChips=chips?.isInstancedMesh&&!chips.visible&&!chips.frustumCulled;
  const count=chips?.count;
  let cut;
  try{
    if(bark){
      // Keep one render record for the shared shader until forest disposal.
      // Releasing the last mesh would also evict its compiled node graph.
      const material=keep(bark.material,scarredBark(bark.material).material);
      cut=keep(bark.material,new T.Mesh(bark.geometry,material));
      cut.count=0;
      cut.castShadow=cut.receiveShadow=true;
      cut.frustumCulled=false;
      scene.add(cut);
    }
    if(warmChips){chips.count=0;chips.visible=true}
    return render();
  }finally{
    cut?.removeFromParent();
    if(warmChips){chips.visible=false;chips.count=count}
  }
}

// Slow mobile GL drivers can block the next draw even with KHR. When
// cabin compilation exceeds the board transition, keep the shops in
// renderCover's batch under the wipe instead of the first playable frames.
const displays=['Garage_Forecourt','Interior_garage','Interior_pets','Interior_denim','Interior_prize'];
export function backgroundDisplays(renderer,scene,camera,mobile=false,elapsed=0){
  if(mobile&&elapsed>=600)return;
  if(!renderer.isWebGLRenderer||!renderer.extensions?.has('KHR_parallel_shader_compile'))return;
  const daylight=lightsOf(scene,camera);
  daylight.fog=scene.fog;
  daylight.environment=scene.environment;
  return async()=>{
    for(const name of displays){
      await yieldForLoading();
      if(renderer.getContext().isContextLost())return;
      const room=scene.getObjectByName(name);
      if(room)await preparePrograms(renderer,room,camera,daylight);
    }
  };
}

// WebGL lazily queries uniforms on the first draw of each program. Warm the
// variants that stall a first harvest or a first trip up the mountain. The
// cover already renders both the colour and shadow passes with game lighting.
export function renderCover(renderer,scene,camera,render,loading=false,deferDisplays=false){
  const bark=scene.children.find(o=>/^Woodland_\w+_wood$/.test(o.name));
  if(renderer.isWebGPURenderer)return warmHarvest(scene,bark,render);
  if(!renderer.isWebGLRenderer)return render();
  const group=new T.Group(),geometry=new T.PlaneGeometry();
  geometry.setDrawRange(0,0);
  function stage(source,cast=source?.castShadow){
    if(!source)return;
    const mesh=new T.Mesh(geometry,source.material);
    mesh.frustumCulled=false;
    mesh.castShadow=cast;
    mesh.receiveShadow=source.receiveShadow;
    // Opaque casters share a depth material. Re-evaluate its map and side
    // for each mesh instead of inheriting the preceding caster.
    mesh.onBeforeShadow=(_renderer,_object,_eye,_sun,_geo,depth)=>{depth.needsUpdate=true};
    group.add(mesh);
    return mesh;
  }
  const find=name=>scene.getObjectByName(name);
  // A falling tree leaves the instanced batches. Its crown is double-sided
  // and fades in two passes. Keep the programs alive with the forest.
  const leaves=scene.children.find(o=>/^Woodland_\w+_leaves$/.test(o.name));
  for(const part of [bark,leaves]){
    if(!part)continue;
    stage(part,true);
    const fade=stage(part,false);
    fade.material=keep(part.material,part.material.clone());
    if(part===leaves){
      // Grove trees share the batch material on the first non-lethal
      // hit. Tinted and falling crowns use a copy of its shader hook.
      fade.material.onBeforeCompile=part.material.onBeforeCompile;
      const solid=stage(part,true);
      solid.material=keep(part.material,part.material.clone());
      solid.material.onBeforeCompile=part.material.onBeforeCompile;
    }
    fade.material.transparent=true;
    fade.material.depthWrite=false;
  }
  function dispose(){
    releaseClone(group);
    geometry.dispose();
  }
  async function precompile(sources){
    const list=new T.Group();
    list.children.push(...sources);
    try{
      await preparePrograms(renderer,list,camera,scene);
      return render();
    }finally{dispose()}
  }
  let deferred=false;
  try{
    // Apply height fog to the new crown materials only. Existing displays
    // and scars already have their final shader hooks.
    scene.add(group);
    stage(find('Event_FallenTree_StandingCrown'));
    stage(find('Cable_Deck')?.children.find(o=>o.isMesh));
    stage(scene.children.find(o=>o.name.startsWith('RollingStone_')));
    if(bark){
      const cut=stage(bark,false);
      cut.material=keep(bark.material,scarredBark(bark.material).material);
    }
    // The first droplets share the river's material, but WebGL needs a
    // separate instanced program. No rig or visible spray is required.
    const river=find('River_Current');
    if(river){
      const spray=new T.InstancedMesh(geometry,river.material,1);
      spray.count=0;
      spray.receiveShadow=true;
      group.add(spray);
    }
    // Compile against actual attributes (skinning, morphs, colours) but
    // leave the display textures and geometry on the CPU until needed.
    const sources=[group];
    const names=['BarkChips','GroundGuide','BearTracks','BearTelegraph','HitBurst','DenimSnap','Interior_tools'];
    if(!deferDisplays)names.push(...displays);
    for(const name of names){
      const source=find(name);
      if(source)sources.push(source);
    }
    if(loading&&renderer.compileAsync){
      deferred=true;
      return precompile(sources);
    }
    for(const source of sources)renderer.compile(source,camera,scene);
    buildNow(linkPrograms(renderer.info.programs));
    return render();
  }finally{
    if(!deferred)dispose();
  }
}

// The spawn camera faces the glass. A first turn also exposes the roads
// through the windows, the fridge behind the player and a different view
// in the glass. WebGL caches separate linear and display-space programs.
// Compile their actual geometry (instances, skinning, vertex colours)
// without drawing the rest of the valley or uploading its textures.
const outside=['MountainRail_WarmRails','MountainRail_ReflectorBoards','MountainRail_MetalCollars',
  'Roadside_Pennant','River_Current','GuardianCoat'];
const cabin=new Set([...outside,'CabinFridge','Cable_Idle_Cabin','Roadside_RackLogs','River_Cobbles',
  'Skateboard_Marker','Woodland_birch_leaves_far']);
const glass=new Set([...outside,'Skateboard_Shadow','Board','CabinRecruitPoster','Cable_Entrance',
  'Cable_Right_Rope','Event_FallenTree_StandingCrown','Canyon_HardFaces']);

function visitMeshes(scene,names,visit){
  // Several batches (the log rack in particular) share the same name.
  scene.traverse(root=>{
    if(names.has(root.name))root.traverse(o=>{if(o.isMesh)visit(o)});
  });
}

// The first pan and the mountain cut see these materials just outside the
// cabin frustum. Include them in the existing native pipeline compilation.
// A second compile with another camera would also rebuild lights and shadows.
const firstPan=new Set(['CabinFridge','SplitFirewood','River_Cobbles','Cable_Idle_Cabin',
  'MountainRail_MetalCollars','MountainRail_FacetedPosts','MountainRail_ReflectorBoards','MountainRail_WarmRails']);
export async function compileCabin(renderer,scene,camera){
  if(!renderer.backend?.isWebGPUBackend)return compileView(renderer,scene,camera);
  const culled=[];
  try{
    visitMeshes(scene,firstPan,mesh=>{
      if(mesh.frustumCulled){
        culled.push(mesh);
        mesh.frustumCulled=false;
      }
    });
    return await compileView(renderer,scene,camera);
  }finally{
    for(const mesh of culled)mesh.frustumCulled=true;
  }
}

// WebGLRenderer.compile only projects colour materials. The first actual
// sun pass links its depth variants synchronously. Match the PCF shadow
// pass (r187 WebGLShadowMap.getDepthMaterial) without moving any live
// meshes or setting their public customDepthMaterial. Hold the programs
// until the real shadow pass has taken its own references.
const shadowSide=[T.BackSide,T.FrontSide,T.DoubleSide];
function lightsOf(scene,camera){
  const lights=new T.Scene();
  scene.traverseVisible(o=>{
    if(o.isLight&&o.layers.test(camera.layers))lights.children.push(o);
  });
  return lights;
}
export function shadowPrograms(renderer,scene,camera,casters){
  const sources=new T.Group(),materials=new Map();
  function stage(mesh,m){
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
    const leaf=Object.create(mesh);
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
      for(const index of indices)stage(mesh,mesh.material[index]);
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
export async function compileView(renderer,scene,camera,target=null){
  const previous=renderer.getRenderTarget();
  let shadows;
  try{
    let pending;
    try{
      if(target)renderer.setRenderTarget(target);
      if(renderer.isWebGPURenderer){
        pending=renderer.compileAsync(scene,camera);
      }else{
        camera.updateMatrixWorld();
        scene.updateMatrixWorld();
        scene.onBeforeRender(renderer,scene,camera,target);
        const view=new T.Frustum().setFromProjectionMatrix(
          new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
        const visible=new T.Group(),items=new Set(),casters=[];
        const sun=!camera.userData.mirror&&renderer.isWebGLRenderer&&
          scene.children.find(o=>o.isDirectionalLight&&o.castShadow);
        const shade=sun&&sun.shadow.getFrustum();
        scene.traverseVisible(object=>{
          if(!object.isMesh||!object.layers.test(camera.layers))return;
          if(!object.frustumCulled||view.intersectsObject(object))items.add(object);
          if(shade&&object.castShadow&&(!object.frustumCulled||shade.intersectsObject(object)))casters.push(object);
        });
        const extra=camera.userData.mirror?glass:!target?cabin:null;
        if(extra)visitMeshes(scene,extra,o=>items.add(o));
        visible.children.push(...items);
        pending=preparePrograms(renderer,visible,camera,scene);
        if(casters.length)shadows=shadowPrograms(renderer,scene,camera,casters);
      }
    }finally{
      if(target)renderer.setRenderTarget(previous);
    }
    await pending;
    if(shadows)await shadows.ready;
  }catch(error){
    console.warn('预编译失败，将在首次绘制时编译',error);
  }finally{
    // r187 restores the *compile-time* target after every async work item.
    // Restore our caller's target too, before the pane or the cover lens
    // samples the texture. Otherwise the next pass reads its own output.
    if(target&&renderer.getRenderTarget()!==previous)renderer.setRenderTarget(previous);
  }
  return shadows?.dispose;
}

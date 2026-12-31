import {setTarget} from './render-target.ts';
import {glRenderer,nodeRenderer,nativeGPU,type Renderer} from '../runtime/renderer.ts';
import {isSurface,type Surface} from './model.ts';
import {lightsOf,shadowPrograms} from './shadow-programs.ts';
export {shadowPrograms};
import * as T from '../vendor/three.module.min.js';
import {scarredBark} from './forest/chop-effects.ts';
import {releaseClone} from './release-view.ts';
import {preparePrograms,linkPrograms} from './compile-programs.ts';
import {buildNow,yieldForLoading} from '../runtime/loading-steps.ts';

type CompilableScene=T.Scene & {
  onBeforeRender(renderer:T.WebGLRenderer,scene:T.Scene,camera:T.Camera,target:T.RenderTarget|null):void;
};

function keep<R extends {dispose():void}>(owner:T.Material,resource:R){
  function dispose(){
    owner.removeEventListener('dispose',dispose);
    resource.dispose();
  }
  owner.addEventListener('dispose',dispose);
  return resource;
}

// r187 prepares node materials, bindings and pipelines before testing the
// instance count. A count of zero skips the draw on both TSL backends.
function warmHarvest(scene:T.Scene,bark:Surface|undefined,render:()=>void){
  const source=scene.getObjectByName('BarkChips');
  const chips=source instanceof T.InstancedMesh&&!source.visible&&!source.frustumCulled?source:null;
  const count=chips?.count??0;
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
    if(chips){chips.count=0;chips.visible=true}
    return render();
  }finally{
    cut?.removeFromParent();
    if(chips){chips.visible=false;chips.count=count}
  }
}

// Slow mobile GL drivers can block the next draw even with KHR. When
// cabin compilation exceeds the board transition, keep the shops in
// renderCover's batch under the wipe instead of the first playable frames.
const displays=['Garage_Forecourt','Interior_garage','Interior_pets','Interior_denim','Interior_prize'];
export function backgroundDisplays(renderer:Renderer,scene:T.Scene,camera:T.Camera,mobile=false,elapsed=0){
  if(mobile&&elapsed>=600)return;
  if(!glRenderer(renderer)||!renderer.extensions?.has('KHR_parallel_shader_compile'))return;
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
export function renderCover(renderer:Renderer,scene:T.Scene,camera:T.Camera,render:()=>void,loading=false,deferDisplays=false){
  const bark=scene.children.find((o):o is Surface=>isSurface(o)&&/^Woodland_\w+_wood$/.test(o.name));
  if(nodeRenderer(renderer))return warmHarvest(scene,bark,render);
  if(!glRenderer(renderer))return render();
  const group=new T.Group(),geometry=new T.PlaneGeometry();
  geometry.setDrawRange(0,0);
  function stage(source:T.Object3D|undefined,cast=source?.castShadow){
    if(!source||!isSurface(source))return;
    const mesh=new T.Mesh(geometry,source.material);
    mesh.frustumCulled=false;
    mesh.castShadow=!!cast;
    mesh.receiveShadow=source.receiveShadow;
    // Opaque casters share a depth material. Re-evaluate its map and side
    // for each mesh instead of inheriting the preceding caster.
    mesh.onBeforeShadow=(_renderer,_object,_eye,_sun,_geo,depth)=>{depth.needsUpdate=true};
    group.add(mesh);
    return mesh;
  }
  const find=(name:string)=>scene.getObjectByName(name);
  // A falling tree leaves the instanced batches. Its crown is double-sided
  // and fades in two passes. Keep the programs alive with the forest.
  const leaves=scene.children.find((o):o is Surface=>isSurface(o)&&/^Woodland_\w+_leaves$/.test(o.name));
  for(const part of [bark,leaves]){
    if(!part)continue;
    stage(part,true);
    const fade=stage(part,false)!;
    fade.material=keep(part.material,part.material.clone());
    if(part===leaves){
      // Grove trees share the batch material on the first non-lethal
      // hit. Tinted and falling crowns use a copy of its shader hook.
      fade.material.onBeforeCompile=part.material.onBeforeCompile;
      const solid=stage(part,true)!;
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
  async function precompile(sources:T.Object3D[]){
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
    stage(find('Cable_Deck')?.children.find(o=>o instanceof T.Mesh));
    stage(scene.children.find(o=>o.name.startsWith('RollingStone_')));
    if(bark){
      const cut=stage(bark,false)!;
      cut.material=keep(bark.material,scarredBark(bark.material).material);
    }
    // The first droplets share the river's material, but WebGL needs a
    // separate instanced program. No rig or visible spray is required.
    const river=find('River_Current');
    if(river&&isSurface(river)){
      const spray=new T.InstancedMesh(geometry,river.material,1);
      spray.count=0;
      spray.receiveShadow=true;
      group.add(spray);
    }
    // Compile against actual attributes (skinning, morphs, colours) but
    // leave the display textures and geometry on the CPU until needed.
    const sources:T.Object3D[]=[group];
    const names=['BarkChips','GroundGuide','BearTracks','BearTelegraph','HitBurst','DenimSnap','Interior_tools'];
    if(!deferDisplays)names.push(...displays);
    for(const name of names){
      const source=find(name);
      if(source)sources.push(source);
    }
    if(loading&&typeof renderer.compileAsync==='function'){
      deferred=true;
      return precompile(sources);
    }
    for(const source of sources)renderer.compile(source,camera,scene);
    buildNow(linkPrograms(renderer.info.programs??[]));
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

function visitMeshes(scene:T.Scene,names:Set<string>,visit:(mesh:T.Mesh)=>void){
  // Several batches (the log rack in particular) share the same name.
  scene.traverse(root=>{
    if(names.has(root.name))root.traverse(o=>{if(o instanceof T.Mesh)visit(o)});
  });
}

// The mirror and the canvas need different WebGPU pipelines. Include the
// first turn in each existing compile pass while the opening wipe is opaque.
// The camera boom moves sideways, bringing the mountain rails into the glass.
const firstPan=new Set([...cabin,'SplitFirewood','MountainRail_FacetedPosts','CabinBed','Board',
  'Nameboard_summit','Event_FallenTree_StandingCrown']);
const firstReflection=new Set([...glass,'CabinBed']);
export async function compileCabin(renderer:Renderer,scene:T.Scene,camera:T.Camera,target:T.RenderTarget|null=null){
  if(!nativeGPU(renderer))return compileView(renderer,scene,camera,target);
  const prepare=scene.onBeforeRender;
  const meshes=new Set<T.Mesh>(),culled:T.Mesh[]=[],hidden:T.Mesh[]=[];
  try{
    visitMeshes(scene,target?firstReflection:firstPan,mesh=>meshes.add(mesh));
    for(const mesh of meshes){
      if(mesh.frustumCulled){
        culled.push(mesh);
        mesh.frustumCulled=false;
      }
    }
    // The cabin windows also cull rock and forest batches in the scene hook.
    // Include their materials after that hook, without changing instance counts.
    scene.onBeforeRender=function(...args){
      prepare.apply(this,args);
      if(args[2]!==camera)return;
      for(const mesh of meshes)if(!mesh.visible){
        hidden.push(mesh);
        mesh.visible=true;
      }
    };
    return await compileView(renderer,scene,camera,target);
  }finally{
    scene.onBeforeRender=prepare;
    for(const mesh of hidden)mesh.visible=false;
    for(const mesh of culled)mesh.frustumCulled=true;
  }
}

export async function compileView(renderer:Renderer,scene:T.Scene,camera:T.Camera,target:T.RenderTarget|null=null){
  const previous=renderer.getRenderTarget();
  let shadows;
  try{
    let pending;
    try{
      if(target)setTarget(renderer,target);
      if(nodeRenderer(renderer)){
        pending=renderer.compileAsync(scene,camera);
      }else{
        camera.updateMatrixWorld();
        scene.updateMatrixWorld();
        // The Scene callback receives a target in place of Object3D's
        // geometry/material/group triple. Invoke the same hook as render().
        (scene as CompilableScene).onBeforeRender(renderer,scene,camera,target);
        const view=new T.Frustum().setFromProjectionMatrix(
          new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
        const visible=new T.Group(),items=new Set<T.Mesh>(),casters:T.Mesh[]=[];
        const sun=!camera.userData.mirror&&glRenderer(renderer)&&
          scene.children.find((o):o is T.DirectionalLight=>o instanceof T.DirectionalLight&&o.castShadow);
        const shade=sun&&sun.shadow.getFrustum();
        scene.traverseVisible(object=>{
          if(!(object instanceof T.Mesh)||!object.layers.test(camera.layers))return;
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
      if(target)setTarget(renderer,previous);
    }
    await pending;
    if(shadows)await shadows.ready;
  }catch(error){
    console.warn('预编译失败，将在首次绘制时编译',error);
  }finally{
    // r187 restores the *compile-time* target after every async work item.
    // Restore our caller's target too, before the pane or the cover lens
    // samples the texture. Otherwise the next pass reads its own output.
    if(target&&renderer.getRenderTarget()!==previous)setTarget(renderer,previous);
  }
  return shadows?.dispose;
}

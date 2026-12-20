import * as T from './vendor/three.module.min.js';
import {scarredBark} from './timber.js';
import {releaseClone} from './release-view.js';

// WebGL lazily queries uniforms on the first draw of each program. Warm the
// variants that stall a first harvest or a first trip up the mountain. The
// cover already renders both the colour and shadow passes with game lighting.
export function renderCover(renderer,scene,camera,render){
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
  function keep(owner,material){
    function dispose(){
      owner.removeEventListener('dispose',dispose);
      material.dispose();
    }
    owner.addEventListener('dispose',dispose);
    return material;
  }
  // A falling tree leaves the instanced batches. Its crown is double-sided
  // and fades in two passes. Keep the programs alive with the forest.
  const bark=scene.children.find(o=>/^Woodland_\w+_wood$/.test(o.name));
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
    renderer.compile(group,camera,scene);
    // Compile against actual attributes (skinning, morphs, colours) but
    // leave the display textures and geometry on the CPU until needed.
    for(const name of ['BarkChips','GroundGuide','BearTelegraph','HitBurst','Garage_Forecourt','Interior_garage',
      'Interior_pets','Interior_denim','Interior_tools','Interior_prize']){
      const source=find(name);
      if(source)renderer.compile(source,camera,scene);
    }
    // r187 defers shader link checks and location queries until first use.
    // Older renderers without this hook can still use the compiled programs.
    for(const program of renderer.info.programs)program.getUniforms?.();
    return render();
  }finally{
    releaseClone(group);
    geometry.dispose();
  }
}

// Break up the CPU work so the loading illustration can paint between
// batches. Unlike an animation frame, a task can also run in a hidden tab.
export const yieldForLoading=()=>globalThis.scheduler?.yield?.()??new Promise(resolve=>setTimeout(resolve,0));

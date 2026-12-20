import * as T from './vendor/three.module.min.js';

// The first time an outdoor material casts a shadow, WebGL has to link a
// second program. A synchronous uniform lookup can then wait for the whole
// GPU backlog. Exercise both passes on the cover, with no visible triangles.
export function warmOutdoorMaterials(renderer,scene,camera){
  if(!renderer.isWebGLRenderer)return;
  const sources=[
    scene.getObjectByName('Event_FallenTree_StandingCrown'),
    scene.getObjectByName('Cable_Deck')?.children.find(o=>o.isMesh),
    scene.children.find(o=>o.name.startsWith('RollingStone_'))
  ];
  const group=new T.Group(),geometry=new T.PlaneGeometry();
  geometry.setDrawRange(0,0);
  for(const source of sources){
    if(!source)continue;
    const mesh=new T.Mesh(geometry,source.material);
    mesh.frustumCulled=false;
    mesh.castShadow=source.castShadow;
    mesh.receiveShadow=source.receiveShadow;
    // Opaque casters share a depth material. Re-evaluate its map and side
    // for each warm-up mesh instead of inheriting the preceding caster.
    mesh.onBeforeShadow=(_renderer,_object,_eye,_sun,_geo,depth)=>{depth.needsUpdate=true};
    group.add(mesh);
  }
  // Set up the scene lights before the first shadow pass. compile() alone
  // doesn't initialize the shadow variants or their uniform locations.
  renderer.compile(group,camera,scene);
  scene.add(group);
  return ()=>{
    scene.remove(group);
    geometry.dispose();
  };
}

// Break up the CPU work so the loading illustration can paint between
// batches. Unlike an animation frame, a task can also run in a hidden tab.
export const yieldForLoading=()=>globalThis.scheduler?.yield?.()??new Promise(resolve=>setTimeout(resolve,0));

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

// WebGLRenderer.compileAsync traverses even hidden geometry. Restrict it
// to the first camera's draw list, without reparenting any live objects.
// WebGPU already projects and culls the scene in its own compile path.
export async function compileView(renderer,scene,camera,target=null){
  const previous=renderer.getRenderTarget();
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
        const visible=new T.Group();
        scene.traverseVisible(object=>{
          if(!object.isMesh||!object.layers.test(camera.layers))return;
          if(!object.frustumCulled||view.intersectsObject(object))visible.children.push(object);
        });
        pending=renderer.compileAsync(visible,camera,scene);
      }
    }finally{
      if(target)renderer.setRenderTarget(previous);
    }
    await pending;
  }catch(error){
    console.warn('预编译失败，将在首次绘制时编译',error);
  }
}

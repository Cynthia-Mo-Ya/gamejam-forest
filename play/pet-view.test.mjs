import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from './vendor/three.module.min.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {petCatalog} from '../packages/gameplay/pet-catalog.ts';
import {createPetView} from './render/actors/stock-view.js';

test('联机宠物的活动范围覆盖展翅、转向和工作，主视图、镜面和投影可独立裁剪',async()=>{
  const loader=new GLTFLoader().register(()=>({name:'TestTexture',loadTexture:async()=>new T.Texture()}));
  const feet={height:()=>0,place(){},create:()=>new T.Mesh()};
  const scene=new T.Scene(),viewer={x:96,y:64};
  const eye=new T.PerspectiveCamera(70,16/9,.04,620);
  const sun=new T.OrthographicCamera(-26,26,26,-26,1,162);
  const projection=new T.Matrix4(),frustum=new T.Frustum(),point=new T.Vector3();
  function visible(camera,mesh){
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),
      camera.coordinateSystem);
    return !mesh.frustumCulled||mesh.intersectsFrustum(frustum);
  }
  for(const {id,hits} of petCatalog){
    const bytes=await readFile(new URL(`../assets/pets/${id}.glb`,import.meta.url));
    const asset=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
    const view=createPetView(scene,{[id]:asset},feet);
    const petPose={x:96,y:126,yaw:0,speed:0};
    const state={pet:id,petPose};
    view.update(state,0,viewer);
    scene.updateMatrixWorld();
    const skins=[];
    view.model.traverse(o=>{if(o.isSkinnedMesh)skins.push(o)});
    assert.ok(skins.length);
    for(const mesh of skins){
      assert.ok(mesh.boundingSphere&&mesh.castShadow,id);
      for(const system of [T.WebGLCoordinateSystem,T.WebGPUCoordinateSystem]){
        eye.coordinateSystem=sun.coordinateSystem=system;
        eye.position.set(0,2,0);
        eye.lookAt(0,0,-62);
        assert.equal(visible(eye,mesh),false,id+' 在身后');
        eye.lookAt(0,0,62);
        assert.equal(visible(eye,mesh),true,id+' 在反向视角');
        sun.position.set(0,60,10);
        sun.lookAt(0,0,0);
        assert.equal(visible(sun,mesh),false,id+' 在阴影范围外');
        sun.position.z+=62;
        sun.lookAt(0,0,62);
        assert.equal(visible(sun,mesh),true,id+' 可独立投影');
      }
    }
    // Check the actual skinned vertices, including the frog's separate eyes.
    function checkPose(){
      scene.updateMatrixWorld();
      for(const mesh of skins){
        const bounds=mesh.boundingSphere;
        for(let i=0;i<mesh.geometry.attributes.position.count;i++){
          mesh.getVertexPosition(i,point);
          if(!bounds.containsPoint(point))assert.fail(id+' '+mesh.name+' 动作越出包围球');
        }
      }
    }
    checkPose();
    for(let i=0;i<90;i++){
      petPose.speed=i<45?5:12;
      petPose.yaw+=.1;
      view.update(state,1/60,viewer);
      if(i%15===0)checkPose();
    }
    for(const [elapsed] of hits){
      state.petWork={id,index:4,elapsed};
      view.update(state,1/60,viewer);
      checkPose();
    }
    view.dispose();
    assert.equal(scene.children.length,0);
  }
});

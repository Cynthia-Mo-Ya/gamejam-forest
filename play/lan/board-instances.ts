import * as T from '../vendor/three.module.min.js';
import {roomCapacity} from '../../packages/protocol/rooms.ts';
import {releaseClone} from '../render/release-view.ts';

// Compare in the precision of the uploaded transform. A parked board keeps
// its place in the batch without uploading or recomputing bounds each frame.
function changed(batch:T.InstancedMesh,index:number,matrix:T.Matrix4){
  const offset=index*16,values=batch.instanceMatrix.array;
  for(let i=0;i<16;i++){
    if(values[offset+i]!==Math.fround(matrix.elements[i]))return true;
  }
  return false;
}

// The rig still owns the wheel spin, tricks and trails. Each cloned part
// shares its geometry and material with the corresponding draw batch.
export function boardInstances(scene:T.Scene){
  const batches:{mesh:T.InstancedMesh;dirty:boolean}[]=[];
  const parts=new WeakMap<T.Object3D,T.Mesh[]>();
  let count=0;
  return {
    add(model:T.Object3D){
      if(count>=roomCapacity)return; // Overflow uses the ordinary model.
      let meshes=parts.get(model);
      if(!meshes){
        const found:T.Mesh[]=[];
        model.traverse(o=>{if(o instanceof T.Mesh)found.push(o)});
        parts.set(model,meshes=found);
        if(!batches.length)for(const part of meshes){
          const mesh=new T.InstancedMesh(part.geometry,part.material,roomCapacity);
          mesh.castShadow=part.castShadow;
          mesh.receiveShadow=part.receiveShadow;
          // WebGPU uploads DynamicDrawUsage attributes even without a new version.
          mesh.instanceMatrix.setUsage(T.StreamDrawUsage);
          batches.push({mesh,dirty:false});
          scene.add(mesh);
        }
      }
      model.updateMatrixWorld(true);
      for(let i=0;i<meshes.length;i++){
        const batch=batches[i],matrix=meshes[i].matrixWorld;
        if(!changed(batch.mesh,count,matrix))continue;
        batch.mesh.setMatrixAt(count,matrix);
        batch.dirty=true;
      }
      model.visible=false;
      count++;
    },
    finish(){
      for(const batch of batches){
        const {mesh,dirty}=batch;
        const resize=mesh.count!==count;
        mesh.visible=count>0;
        mesh.count=count;
        if(dirty)mesh.instanceMatrix.needsUpdate=true;
        if(count&&(dirty||resize))mesh.computeBoundingSphere();
        batch.dirty=false;
      }
      count=0;
    },
    dispose(){
      for(const {mesh} of batches)releaseClone(mesh);
    }
  };
}

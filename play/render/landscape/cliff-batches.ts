import * as T from '../../vendor/three.module.min.js';
import {cliffGroups} from '../../../packages/world/cliff-geometry.ts';
import type {Terrain} from '../../../packages/world/layout.ts';

// Only a client with a renderer needs draw objects, normals and shadow flags.
export function cliffBatches(layout:Terrain,mobile:boolean,material:T.Material){
  return cliffGroups(layout,true).map(group=>{
    const {vertices,colors,index,count,matrices,tones,name,flat}=group;
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.BufferAttribute(vertices,3));
    geometry.setAttribute('color',new T.BufferAttribute(colors,3));
    geometry.setIndex(new T.BufferAttribute(index,1));
    geometry.computeVertexNormals();
    const mesh=new T.InstancedMesh(geometry,material,count);
    mesh.name=name;
    mesh.instanceMatrix.array.set(matrices);
    if(count)mesh.instanceColor=new T.InstancedBufferAttribute(tones,3);
    mesh.castShadow=!flat||!mobile;
    mesh.receiveShadow=true;
    mesh.computeBoundingSphere();
    return mesh;
  });
}

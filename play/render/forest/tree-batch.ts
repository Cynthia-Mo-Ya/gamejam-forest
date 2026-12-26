import * as T from '../../vendor/three.module.min.js';
import type {Dye} from '../scene/tree-colors.ts';

export type TreeBatch=T.InstancedMesh<T.BufferGeometry,T.MeshLambertMaterial>;
interface Resolution {view:TreeBatch;far:TreeBatch}
export interface TreePart extends Resolution{
  shadow:TreeBatch|null;center:T.Vector3;half:T.Vector3;
  painted?:Resolution;
  colors?:{sum:T.Color;count:number};
  baked?:Map<string,T.BufferGeometry>;
  preview?:Map<string,T.BufferGeometry>|null;
}

// Reuse the same poses and tints for both resolutions. Gameplay, the
// mirror and high-resolution shadows always use the detailed mesh.
export function treePart(scene:T.Scene,name:string,geometry:T.BufferGeometry,simple:T.BufferGeometry,
                         material:T.MeshLambertMaterial,capacity:number,shade?:T.DirectionalLight):TreePart {
  function batch(geo:T.BufferGeometry,suffix:string){
    const mesh=new T.InstancedMesh(geo,material,capacity);
    mesh.name=name+suffix; mesh.frustumCulled=false; mesh.receiveShadow=true;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    // setColorAt would otherwise add the attribute on the first distant
    // tree, changing the shader *after* the tree batch was precompiled.
    if(name.endsWith('_leaves'))mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3);
    scene.add(mesh);
    return mesh;
  }
  const view=batch(geometry,''),far=batch(simple,'_far');
  let shadow:TreeBatch|null=null;
  if(shade) {
    const caster=shadow=new T.InstancedMesh(geometry,material,capacity);
    shadow.name=name+'_shadow'; shadow.frustumCulled=false; shadow.castShadow=true;
    shadow.instanceMatrix.setUsage(T.DynamicDrawUsage);
    // The second instance buffer is submitted only in the shadow pass.
    shadow.onBeforeShadow=()=>{caster.count=caster.userData.casters};
    shadow.onAfterShadow=()=>{caster.count=0};
    scene.add(shadow);
  }
  if(!geometry.boundingBox)geometry.computeBoundingBox();
  if(!simple.boundingBox)simple.computeBoundingBox();
  const bounds=geometry.boundingBox!.clone().union(simple.boundingBox!);
  const center=bounds.getCenter(new T.Vector3());
  const half=bounds.getSize(new T.Vector3()).multiplyScalar(.5);
  return {view,far,shadow,center,half};
}

// An affine transform maps the centre exactly. The absolute row sums of its
// scaled axes give the same enclosing box as transforming all eight corners.
export function instanceBounds(box:T.Box3,{center,half}:TreePart,matrix:T.Matrix4){
  const m=matrix.elements,{x,y,z}=half;
  const dx=Math.abs(m[0])*x+Math.abs(m[4])*y+Math.abs(m[8])*z;
  const dy=Math.abs(m[1])*x+Math.abs(m[5])*y+Math.abs(m[9])*z;
  const dz=Math.abs(m[2])*x+Math.abs(m[6])*y+Math.abs(m[10])*z;
  const c=box.min.copy(center).applyMatrix4(matrix);
  box.max.set(c.x+dx,c.y+dy,c.z+dz);
  box.min.set(c.x-dx,c.y-dy,c.z-dz);
}

// These attributes are packed anew from slot zero. Capacity includes the
// entire valley, but only this pass's prefix is read by the GPU.
export function uploadInstances(input:T.BufferAttribute|T.InterleavedBufferAttribute,count:number){
  const attribute=input instanceof T.InterleavedBufferAttribute?input.data:input;
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0,count*input.itemSize);
  attribute.needsUpdate=true;
}

// Wind changes the transforms every frame, but the colours only move
// when the camera, LOD or a hit changes which tree occupies a slot.
export function setTreeColor(view:TreeBatch,index:number,tint:T.Color,dye?:Dye|null){
  const slot=view.count,slots=view.userData.colorSlots??=[];
  if(slots[slot]===index)return;
  slots[slot]=index;
  view.userData.colorsChanged=true;
  if(!dye)return view.setColorAt(slot,tint);
  const {treeTint,treeDye}=view.geometry.attributes,{original,pigment}=dye;
  treeTint.setXYZW(slot,original.r,original.g,original.b,dye.mean);
  treeDye.setXYZW(slot,pigment.r,pigment.g,pigment.b,dye.mix);
}

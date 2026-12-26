import * as T from '../../vendor/three.module.min.js';

import {isSurface,type Surface} from '../model.ts';

export const paint=(color:number,metalness=.04,roughness=.62)=>new T.MeshStandardMaterial({color,metalness,roughness});

export function group(parent:T.Group,name:string,x=0,y=0,z=0){
  const part=new T.Group();
  part.name=name;part.position.set(x,y,z);parent.add(part);
  return part;
}

export function mesh(parent:T.Group,shape:T.BufferGeometry,material:T.Material,x=0,y=0,z=0){
  const part=new T.Mesh(shape,material);
  part.position.set(x,y,z);
  part.castShadow=part.receiveShadow=true;
  parent.add(part);
  return part;
}

export function imported(parent:T.Group,models:T.Object3D|undefined,level:number){
  const source=models?.getObjectByName('Forestry'+level);
  if(!source||!isSurface(source)||!(source.material instanceof T.MeshStandardMaterial))
    throw Error('工具模型缺少标准材质 Forestry'+level);
  const part=source.clone() as Surface<T.MeshStandardMaterial>;
  part.castShadow=part.receiveShadow=true;
  parent.add(part);
  return part;
}

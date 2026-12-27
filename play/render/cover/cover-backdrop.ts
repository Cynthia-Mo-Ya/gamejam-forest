import * as T from '../../vendor/three.module.min.js';
import type {Ground} from '../../../packages/core/geography.ts';
import type {Spots} from './cover-beans.ts';

const {sin,cos}=Math;
// Borrow the game's trees without adding harvestable nodes to the simulation.
export function scenery(scene:T.Scene,stage:T.Group,ground:Ground){
  // Keep the foreground out of the sun pass. The static trees of each
  // species share a trunk batch and a crown batch, including their shadows.
  function grove(kind:string,cast:boolean,trees:number[][]){
    const matrices=trees.map(([x,z,width,height,lean,angle])=>{
      const tree=new T.Object3D();
      tree.scale.set(width,height,width);
      tree.rotation.set(0,angle,lean,'ZXY');
      tree.position.set(x,ground(x,z)-.08,z);
      tree.updateMatrix();
      return tree.matrix;
    });
    return ['wood','leaves'].map(part=>{
      const source=scene.getObjectByName('Woodland_'+kind+'_'+part);
      if(!(source instanceof T.Mesh))throw Error('缺少封面树木 '+kind+' '+part);
      const mesh=new T.InstancedMesh(source.geometry,source.material,trees.length);
      matrices.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix));
      mesh.receiveShadow=true;
      mesh.castShadow=cast;
      stage.add(mesh);
      return mesh;
    });
  }
  const maple=grove('maple',false,[[0,0,1.01,.77,-.16,1]]);
  grove('oak',false,[[-8,1.8,1.13,1.01,-.22,2],[7.8,1.5,1.14,1.06,.22,-1]]);
  grove('pine',true,[
    [-8,-4,1.05,.88,-.09,2],[1.8,-8,1.15,1.07,.04,3],
    [-2.1,-8.5,1,.96,-.03,2],[14.4,-10,1.4,.87,.13,2]
  ]);
  grove('oak',true,[[5.9,-4,1.05,.88,.12,1],[-12,-10,1.05,.85,-.11,2]]);
  grove('maple',true,[[9,-7,1.25,.98,.12,1.4],[19.8,-13,1.48,1.06,.16,1.4]]);
  return ({leftX,leftY,leftZ}:Spots)=>{
    for(const mesh of maple)mesh.position.set(leftX,leftY,leftZ);
  };
}

export function autumn(parent:T.Group){
  const texture=new T.Texture(document.querySelector<HTMLImageElement>('.rg-maple')??undefined);
  texture.colorSpace=T.SRGBColorSpace;
  texture.needsUpdate=true;
  const material=new T.MeshBasicMaterial({map:texture,side:T.DoubleSide,alphaTest:.35});
  const leaves=new T.InstancedMesh(new T.PlaneGeometry(.36,.32),material,32);
  leaves.frustumCulled=false;
  parent.add(leaves);
  const leaf=new T.Object3D();
  let last:number|undefined;
  return (time:number)=>{
    if(last===time)return;
    last=time;
    for(let i=0;i<leaves.count;i++){
      const phase=i*3.7+time, y=8-(i*5.16+time*(.49+i%5*.062))%8.5;
      const side=i%2?1:-1;
      leaf.position.set(side*(3.65+i*1.83%6)+.76*sin(phase),y,2.5-i*3.41%9);
      leaf.rotation.set(sin(phase*2),.9*cos(phase*1.7),phase*1.4);
      leaf.scale.setScalar(.56+i*.61%1);
      leaf.updateMatrix();
      leaves.setMatrixAt(i,leaf.matrix);
    }
    leaves.instanceMatrix.needsUpdate=true;
  };
}

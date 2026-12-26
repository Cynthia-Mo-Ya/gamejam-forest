import * as T from '../../vendor/three.module.min.js';
import {eastWindows,northWindows,southWindows,cabinDoor,windowHalfHeight} from '../../../packages/gameplay/cabin-layout.ts';

// For an eye inside the cabin, every ray reaching the landscape must
// cross the door or a window. Keep the full opening (including the trim)
// and a small margin. Never clip a shadow caster using the viewer's rays.
export function cabinVisibility([west,north,east,south]:readonly number[]){
  const x0=west-96,x1=east-96,z0=north-64,z1=south-64;
  const room=new T.Box3(new T.Vector3(x0,-2,z0),new T.Vector3(x1,6,z1));
  interface Portal {center:T.Vector3;w:number;half:number;rotation:T.Matrix4;box:T.Box3;cone:T.Frustum}
  const openings:Portal[]=[],active:T.Frustum[]=[];
  function wall(x:number,z:number,nx:number,nz:number,slots:number[][]){
    // Rotate the outward normal onto camera -Z. The horizontal axis is
    // reversed when looking out from inside.
    const rotation=new T.Matrix4().makeRotationY(Math.atan2(nx,-nz));
    for(const [u,width,y,h=windowHalfHeight] of slots){
      const center=new T.Vector3(x+nz*u,y,z-nx*u);
      const w=width/2+.04,half=h+.04;
      const box=new T.Box3().setFromCenterAndSize(center,new T.Vector3(2*w*Math.abs(nz),2*half,2*w*Math.abs(nx)));
      openings.push({center,w,half,rotation,box,cone:new T.Frustum()});
    }
  }
  wall(x1,(z0+z1)/2,1,0,[...eastWindows,cabinDoor]);
  wall((x0+x1)/2,z0,0,-1,northWindows);
  wall((x0+x1)/2,z1,0,1,southWindows);

  const eye=new T.Frustum(),view=new T.Matrix4(),projection=new T.Matrix4(),p=new T.Vector3();
  function visible(box:T.Box3){
    if(room.intersectsBox(box))return true;
    for(const cone of active)if(cone.intersectsBox(box))return true;
    return false;
  }
  return (camera:T.Camera)=>{
    const pos=camera.position;
    // The virtual eye is behind the north wall, but its near plane is
    // the glass inside. Ordinary views in a doorway can see around it.
    if(!camera.userData.mirror&&(pos.x<x0+.6||pos.x>x1-.6||
      pos.z<z0+.4||pos.z>z1-.4||pos.y<.3||pos.y>3.3))return null;
    eye.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),camera.coordinateSystem);
    active.length=0;
    for(const {center,w,half,rotation,box,cone} of openings){
      if(!eye.intersectsBox(box))continue;
      view.makeTranslation(-pos.x,-pos.y,-pos.z).premultiply(rotation);
      p.copy(center).applyMatrix4(view);
      if(p.z>=0)continue;
      projection.makePerspective(p.x-w,p.x+w,p.y+half,p.y-half,-p.z,1000);
      active.push(cone.setFromProjectionMatrix(projection.multiply(view)));
    }
    return visible;
  };
}

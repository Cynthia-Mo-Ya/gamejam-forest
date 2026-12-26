import type {GameState} from '../../../packages/simulation/state.ts';
import type {Point} from '../../../packages/core/math.ts';
import type {Hit} from '../../../packages/core/controls.ts';
import * as T from '../../vendor/three.module.min.js';
import {canFell,lockRange} from '../../../packages/gameplay/harvest.ts';

// Use the on-screen ray for both the reticle and direct taps. A narrow
// lateral miss may re-cast through the same stem at the original height.
export function createTreeAim(camera:T.PerspectiveCamera,trees:T.Object3D[],state:GameState){
  const ray=new T.Raycaster(),center=new T.Vector2(),side=new T.Vector3();
  const origin=new T.Vector3(),delta=new T.Vector3();
  return function pick(pointer?:Point):Hit|null{
    ray.setFromCamera(center.set(pointer?.x??0,pointer?.y??0),camera);
    const {direction}=ray.ray;
    origin.copy(ray.ray.origin);
    side.set(-direction.z,0,direction.x).normalize();
    let best=Infinity,hit=null;
    for(const tree of state.nearbyTrees?.()??state.trees){
      if(!canFell(tree)||Math.abs(tree.x-state.x)>lockRange||Math.abs(tree.y-state.y)>lockRange)continue;
      const range=Math.hypot(tree.x-state.x,tree.y-state.y);
      const obj=trees[tree.index];
      if(!obj?.visible||range>lockRange)continue;
      delta.subVectors(obj.position,origin);
      const offset=delta.dot(side);
      const radius=tree.wood.radius*(tree.scale||1);
      // Test in the ground plane so a high aim near the trunk doesn't
      // reject a visible tree just because its foot is below the camera.
      const forward=delta.x*side.z-delta.z*side.x;
      if(Math.abs(offset)>radius*1.7+.24||forward < -radius)continue;
      const stem:T.Object3D=obj.userData.near.children[0];
      stem.updateWorldMatrix(true,false);
      ray.ray.origin.copy(origin);
      let contact=ray.intersectObject(stem,false)[0],assisted=false;
      if(!contact&&Math.abs(offset)<radius+.08+.022*range){
        ray.ray.origin.addScaledVector(side,offset);
        contact=ray.intersectObject(stem,false)[0];
        assisted=true;
      }
      if(!contact)continue;
      const score=contact.distance+(assisted?2*lockRange:0);
      if(score>=best)continue;
      const point=contact.point;
      const {x,y,z}=stem.worldToLocal(point.clone());
      if(y<-.01)continue;
      best=score;
      hit={index:tree.index,x,y,z,point:{x:point.x,y:point.y,z:point.z}};
    }
    return hit;
  };
}

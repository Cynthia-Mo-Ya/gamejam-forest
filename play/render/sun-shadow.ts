import type {Renderer} from '../runtime/renderer.ts';
import * as T from '../vendor/three.module.min.js';

const turnLimit=Math.cos(Math.PI/180); // quaternions use half the 2° angle

// The world advances at 60 Hz, but the renderer can run several times
// between ticks. Only reuse the map WITH its original projection. Camera
// and light motion can change the culled caster list even within a tick.
export function sunlitView(renderer:Renderer,scene:T.Scene,sun:T.DirectionalLight){
  const shadow=sun.shadow;
  const target=new T.Vector3(),source=new T.Vector3();
  const eye=new T.Vector3(),rotation=new T.Quaternion(),projection=new T.Matrix4();
  let last=-Infinity;
  return (camera:T.Camera,time=0,reflected=false)=>{
    const age=time-last;
    const reuse=shadow.autoUpdate&&shadow.map&&!shadow.needsUpdate&&age>=0&&age<.016
      &&source.equals(sun.position)&&target.equals(sun.target.position)
      &&eye.distanceToSquared(camera.position)<.01
      &&Math.abs(rotation.dot(camera.quaternion))>turnLimit
      &&projection.equals(camera.projectionMatrix);
    // The mirror renderer just traversed the very same live graph. No
    // transform changes between these two synchronous exposures. The main
    // camera still rebuilds visibility and updates the sun independently.
    const update=scene.matrixWorldAutoUpdate;
    if(reflected)scene.matrixWorldAutoUpdate=false;
    if(reuse)shadow.autoUpdate=false;
    try{renderer.render(scene,camera)}
    finally{
      if(reuse)shadow.autoUpdate=true;
      if(reflected)scene.matrixWorldAutoUpdate=update;
    }
    if(reuse)return;
    last=shadow.autoUpdate&&time>0?time:-Infinity;
    source.copy(sun.position);
    target.copy(sun.target.position);
    eye.copy(camera.position);
    rotation.copy(camera.quaternion);
    projection.copy(camera.projectionMatrix);
  };
}

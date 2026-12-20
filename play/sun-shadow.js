import * as T from './vendor/three.module.min.js';

const turnLimit=Math.cos(Math.PI/180); // quaternions use half the 2° angle

// The world advances at 60 Hz, but the renderer can run several times
// between ticks. Only reuse the map WITH its original projection. Camera
// and light motion can change the culled caster list even within a tick.
export function sunlitView(renderer,scene,sun){
  const shadow=sun.shadow;
  const target=new T.Vector3(),source=new T.Vector3();
  const eye=new T.Vector3(),rotation=new T.Quaternion(),projection=new T.Matrix4();
  let last=-Infinity;
  return (camera,time)=>{
    const age=time-last;
    const reuse=shadow.autoUpdate&&shadow.map&&!shadow.needsUpdate&&age>=0&&age<.016
      &&source.equals(sun.position)&&target.equals(sun.target.position)
      &&eye.distanceToSquared(camera.position)<.01
      &&Math.abs(rotation.dot(camera.quaternion))>turnLimit
      &&projection.equals(camera.projectionMatrix);
    if(reuse){
      shadow.autoUpdate=false;
      try{renderer.render(scene,camera)}
      finally{shadow.autoUpdate=true}
      return;
    }
    renderer.render(scene,camera);
    last=shadow.autoUpdate&&time>0?time:-Infinity;
    source.copy(sun.position);
    target.copy(sun.target.position);
    eye.copy(camera.position);
    rotation.copy(camera.quaternion);
    projection.copy(camera.projectionMatrix);
  };
}

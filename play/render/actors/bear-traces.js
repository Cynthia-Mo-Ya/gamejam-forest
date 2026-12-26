import * as T from '../../vendor/three.module.min.js';
import {granite,rollingStone} from '../landscape/rolling-stone.js';

export function bearTraces(scene,s,g,log,grain,contact){
  const stone=granite(grain),tooth=new Map();
  const shadow=new T.MeshBasicMaterial({map:contact,color:0x241b0d,transparent:true,opacity:.96,depthWrite:false});
  const plane=new T.PlaneGeometry(1.85,1.85);
  const debris=s.bearBarriers.map(w=>{
    if(w.type==='rock'){
      const {mesh,place}=rollingStone(w,stone);
      const shade=new T.Mesh(plane,shadow);
      shade.rotation.x=-Math.PI/2;
      scene.add(mesh,shade);
      return {w,mesh,shade,place};
    }
    const mesh=log('oak');
    mesh.scale.set(w.length/2.4,w.radius/.205,w.radius/.205);
    scene.add(mesh);
    return {w,mesh};
  });
  // One draw for the whole trail. Each print has a heel pad and four toes.
  const shapes=[[0,-.074,.148,.122],[-.169,.055,.047,.068],[-.063,.144,.049,.072],[.063,.144,.049,.072],[.169,.055,.047,.068]]
    .map(([x,y,a,b])=>{const p=new T.Shape();p.absellipse(x,y,a,b,0,Math.PI*2);return p});
  const material=new T.MeshBasicMaterial({color:0x563017,opacity:.69,transparent:true,depthWrite:false,side:T.DoubleSide});
  material.forceSinglePass=true; // flat shapes have no overlapping front and back faces
  const marks=new T.InstancedMesh(new T.ShapeGeometry(shapes,5),material,96);
  marks.name='BearTracks';
  marks.frustumCulled=marks.visible=false;scene.add(marks);
  const stamp=new T.Object3D();
  function update(){
    for(const {w,mesh,shade,place} of debris){
      mesh.visible=Math.hypot(s.x-w.x,s.y-w.y)<90;
      if(shade)shade.visible=mesh.visible;
      if(!mesh.visible)continue;
      const ground=g(w.x,w.y);
      if(place){
        // The rendered bank is 5.5 cm below the navigation surface.
        const bed=ground-.055;
        tooth.set(w,place(bed));
        shade.position.set(w.x-96,bed+.016,w.y-64);
      }else{
        mesh.position.set(w.x-96,ground+w.radius*.94,w.y-64);
        mesh.rotation.y=-w.yaw;
        tooth.set(w,ground+.547);
      }
    }
    marks.count=0;
    const tracks=s.bearTracks;
    for(let i=Math.max(0,tracks.length-96);i<tracks.length;i++){
      const f=tracks[i];
      const {x,y,yaw,life}=f;
      if((s.x-x)**2+(s.y-y)**2>50**2)continue;
      stamp.position.set(x-96,g(x,y)+.044,y-64);
      stamp.rotation.set(-Math.PI/2,0,-yaw-Math.PI/2);
      stamp.scale.setScalar(Math.min(life,1)*(f.kind==='heavy'?1.42:1.16));
      stamp.updateMatrix();marks.setMatrixAt(marks.count++,stamp.matrix);
    }
    marks.visible=marks.count>0;
    if(marks.visible)marks.instanceMatrix.needsUpdate=true;
  }
  update();
  return {update,tooth};
}

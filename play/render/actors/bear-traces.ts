import type {Barrier} from '../../../packages/gameplay/forest-sync.ts';
import type {GameState} from '../../../packages/simulation/state.ts';
import type {Ground} from '../../../packages/core/geography.ts';
import * as T from '../../vendor/three.module.min.js';
import {granite,rollingStone} from '../landscape/rolling-stone.ts';

export function bearTraces(scene:T.Scene,s:Pick<GameState,'bearBarriers'|'bearTracks'|'x'|'y'>,g:Ground,
  log:(kind:string)=>T.Group,grain:T.Texture,contact:T.Texture){
  const stone=granite(grain),tooth=new Map<Barrier,number>();
  const shadow=new T.MeshBasicMaterial({map:contact??null,color:0x241b0d,transparent:true,opacity:.96,depthWrite:false});
  const plane=new T.PlaneGeometry(1.85,1.85);
  const debris=(s.bearBarriers??[]).map(w=>{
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
  const capacity=96;
  const marks=new T.InstancedMesh(new T.ShapeGeometry(shapes,5),material,capacity);
  // Compare visible slots, not track IDs. A nearby print may move to another
  // slot as the player moves. Most of its 16 s lifetime has a constant scale.
  const previous=new Float64Array(capacity*5).fill(NaN);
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
    let changed=false;
    const tracks=s.bearTracks;
    for(let i=Math.max(0,tracks.length-capacity);i<tracks.length;i++){
      const f=tracks[i];
      const {x,y,yaw,life}=f;
      if((s.x-x)**2+(s.y-y)**2>50**2)continue;
      const slot=marks.count++,offset=slot*5;
      const height=g(x,y)+.044,scale=Math.min(life,1)*(f.kind==='heavy'?1.42:1.16);
      if(previous[offset]===x&&previous[offset+1]===y&&previous[offset+2]===height&&
        previous[offset+3]===yaw&&previous[offset+4]===scale)continue;
      previous[offset]=x;previous[offset+1]=y;previous[offset+2]=height;
      previous[offset+3]=yaw;previous[offset+4]=scale;
      stamp.position.set(x-96,height,y-64);
      stamp.rotation.set(-Math.PI/2,0,-yaw-Math.PI/2);
      stamp.scale.setScalar(scale);
      stamp.updateMatrix();marks.setMatrixAt(slot,stamp.matrix);
      changed=true;
    }
    marks.visible=marks.count>0;
    if(changed)marks.instanceMatrix.needsUpdate=true;
  }
  update();
  return {update,tooth};
}

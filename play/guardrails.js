import * as T from './vendor/three.module.min.js';
import {railLayout} from './routes.js';

// The same authored rail segments are also used by collision.js.  This module
// only dresses them, so every parking-pullout gap remains an actual gap.
const up=new T.Vector3(0,1,0);
const object=new T.Object3D();
const wood=new T.Color(0xa96135), woodLight=new T.Color(0xe0a05b);

function material(color,rough=.72){
  return new T.MeshStandardMaterial({color,roughness:rough,metalness:0});
}

function world(x,y,h){ return new T.Vector3(x-96,h,y-64); }

function instanceBeam(mesh,index,a,b,rise=.0){
  const vector=b.clone().sub(a),length=vector.length();
  object.position.copy(a).add(b).multiplyScalar(.5);
  object.quaternion.setFromUnitVectors(up,vector.normalize());
  object.scale.set(1,length+rise,1);object.updateMatrix();
  mesh.setMatrixAt(index,object.matrix);
}

function finish(mesh,count,scene,name){
  mesh.count=count;mesh.instanceMatrix.needsUpdate=true;
  mesh.castShadow=true;mesh.receiveShadow=true;mesh.name=name;scene.add(mesh);
}

function arrowGeometry(){
  const g=new T.BufferGeometry();
  // local +X is the intended driving direction. A shallow raised triangle
  // stays readable from both the cockpit and oblique pursuit camera.
  g.setAttribute('position',new T.Float32BufferAttribute([
    -.38,-.19,.215, -.38,.19,.215, .43,0,.215,
    -.38,-.19,-.215, .43,0,-.215, -.38,.19,-.215,
  ],3));
  g.setIndex([0,1,2,3,4,5]);g.computeVertexNormals();return g;
}

/**
 * Hand-built mountain road rails. Instanced meshes keep the visual cost
 * flat while faceted posts, wood rails and hardware retain a crafted feel.
 */
export function guardrails(scene,layout,ground){
  const {posts,rails}=railLayout(layout);
  if(!posts.length)return;
  const postGeo=new T.CylinderGeometry(.145,.205,1,8,1,false);
  const capGeo=new T.CylinderGeometry(.143,.209,.16,8,1,false);
  const railGeo=new T.CylinderGeometry(.125,.155,1,7,1,false);
  const braceGeo=new T.CylinderGeometry(.07,.09,1,6,1,false);
  const collarGeo=new T.TorusGeometry(.173,.028,5,8);
  const boltGeo=new T.SphereGeometry(.055,6,4);
  const panels=new T.BoxGeometry(1.18,.66,.42);
  const arrow=arrowGeometry();

  const postMesh=new T.InstancedMesh(postGeo,material(wood,.81),posts.length);
  const capMesh=new T.InstancedMesh(capGeo,material(0xff682b,.67),posts.length);
  const collarMesh=new T.InstancedMesh(collarGeo,new T.MeshStandardMaterial({color:0x394549,roughness:.34,metalness:.82}),posts.length*2);
  const railMesh=new T.InstancedMesh(railGeo,material(woodLight,.63),rails.length*2);
  const braceMesh=new T.InstancedMesh(braceGeo,material(0x824227,.76),Math.ceil(rails.length/3));
  const boltMesh=new T.InstancedMesh(boltGeo,new T.MeshStandardMaterial({color:0xe5b14c,roughness:.28,metalness:.50}),posts.length*2);

  let n=0;
  for(const [x,y,turn] of posts){
    const h=ground(x,y),p=world(x,y,h+.86);
    object.position.copy(p);object.scale.set(1,1.72,1);object.rotation.set(0,0,0);object.updateMatrix();postMesh.setMatrixAt(n,object.matrix);
    object.position.copy(p);object.position.y+=.93;object.scale.set(1,1,1);object.updateMatrix();capMesh.setMatrixAt(n,object.matrix);
    for(const lift of [.74,1.39]){
      object.position.copy(p);object.position.y=h+lift;object.rotation.set(Math.PI/2,0,0);object.scale.set(1,1,1);object.updateMatrix();collarMesh.setMatrixAt(n*2+(lift>.8?1:0),object.matrix);
      const side=lift>.8?1:-1;
      object.position.set(p.x-side*.173*Math.sin(turn),h+1.39,p.z+side*.173*Math.cos(turn));
      object.updateMatrix();boltMesh.setMatrixAt(n*2+(side===1?1:0),object.matrix);
    }
    n++;
  }

  let beam=0,brace=0;
  const chevrons=[];
  for(const [index,[a,b]] of rails.entries()){
    const [x,y,turn=0]=a,[u,v,nextTurn=turn]=b;
    for(const lift of [.74,1.39]){
      const start=world(x,y,ground(x,y)+lift),end=world(u,v,ground(u,v)+lift);
      instanceBeam(railMesh,beam++,start,end);
    }
    if(index%3===1){
      const start=world(x,y,ground(x,y)+.18),end=world(u,v,ground(u,v)+1.48);
      instanceBeam(braceMesh,brace++,start,end);
    }
    const bend=Math.atan2(Math.sin(nextTurn-turn),Math.cos(nextTurn-turn));
    if(Math.abs(bend)>.09&&index%2===0)chevrons.push({x,y,turn:turn+bend*.5});
  }
  finish(postMesh,n,scene,'MountainRail_FacetedPosts');
  finish(capMesh,n,scene,'MountainRail_WoodCaps');
  finish(collarMesh,n*2,scene,'MountainRail_MetalCollars');
  finish(railMesh,beam,scene,'MountainRail_WarmRails');
  finish(braceMesh,brace,scene,'MountainRail_DiagonalBraces');
  finish(boltMesh,n*2,scene,'MountainRail_BrassBolts');

  // The signs sit on the fence line, outside the driveable surface. Orange
  // chevrons point forward along the sampled climb, never into a pullout.
  const panelMesh=new T.InstancedMesh(panels,material(0xf4ead2,.48),chevrons.length);
  const arrowMesh=new T.InstancedMesh(arrow,new T.MeshStandardMaterial({color:0xe45d2d,roughness:.52,side:T.DoubleSide}),chevrons.length);
  for(const [i,c] of chevrons.entries()){
    const p=world(c.x,c.y,ground(c.x,c.y)+1.73);
    object.position.copy(p);object.rotation.set(0,-c.turn,0);object.scale.set(1,1,1);object.updateMatrix();panelMesh.setMatrixAt(i,object.matrix);
    object.position.copy(p);object.position.y+=.02;object.rotation.set(0,-c.turn,0);object.scale.set(1,1,1);object.updateMatrix();arrowMesh.setMatrixAt(i,object.matrix);
  }
  finish(panelMesh,chevrons.length,scene,'MountainRail_ReflectorBoards');
  finish(arrowMesh,chevrons.length,scene,'MountainRail_OrangeChevrons');
}

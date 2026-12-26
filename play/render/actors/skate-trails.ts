interface Rider {thirdPerson?:boolean;flip?:number;air?:number;trick?:unknown;onRock?:boolean}
import * as T from '../../vendor/three.module.min.js';
import {releaseModel} from '../release-view.ts';

// One tapered stroke per tip, following the actual arc of the board. Store
// recent world positions so a spin reads even when the rider isn't moving.
const samples=24,lifetime=.15;
export function skateTrails(scene:T.Scene,camera:T.Camera,reduced:Pick<MediaQueryList,'matches'>){
  // Keep updates versioned. DynamicDrawUsage makes TSL resend the complete
  // buffers even when a paused rider hasn't recorded another sample.
  const vertices=new T.BufferAttribute(new Float32Array(samples*2*3*3),3).setUsage(T.StreamDrawUsage);
  const colors=new T.BufferAttribute(new Float32Array(samples*2*3*4),4).setUsage(T.StreamDrawUsage);
  const geometry=new T.BufferGeometry(),indices=[];
  for(let side=0;side<2;side++){
    const edge=new T.Color(side?0xff8c21:0x16ddce);
    const core=new T.Color(side?0xfff9ae:0xdeffff);
    for(let i=0;i<samples;i++){
      const n=(side*samples+i)*3;
      colors.setXYZW(n,edge.r,edge.g,edge.b,0);
      colors.setXYZW(n+1,core.r,core.g,core.b,1);
      colors.setXYZW(n+2,edge.r,edge.g,edge.b,0);
      if(i)for(const v of [n,n+1])indices.push(v-3,v-2,v,v,v-2,v+1);
    }
  }
  geometry.setAttribute('position',vertices);
  geometry.setAttribute('color',colors);
  geometry.setIndex(indices);
  const mesh=new T.Mesh(geometry,new T.MeshBasicMaterial({
    vertexColors:true,side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true,
  }));
  mesh.name='Skate_Trail';
  geometry.boundingSphere=new T.Sphere();
  mesh.visible=false;scene.add(mesh);
  const tips=[0,1].map(()=>Array.from({length:samples},()=>new T.Vector3()));
  const times=new Float64Array(samples),normal=new T.Vector3(),tangent=new T.Vector3();
  let clock=0,head=0,count=0;
  function upload(attribute:T.BufferAttribute,start:number){
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(start*3*attribute.itemSize,count*6*attribute.itemSize);
    attribute.needsUpdate=true;
  }

  // A few short, low sparks kick out along the axles on landing.
  const sparks=new T.InstancedMesh(new T.OctahedronGeometry(1),new T.MeshBasicMaterial(),10);
  sparks.name='Skate_Sparks';
  const spark=new T.Object3D(),origin=new T.Vector3(),direction=new T.Quaternion();
  // All sparks stay within 1.4 metres of the original landing point.
  sparks.boundingSphere=new T.Sphere(origin,1.4);
  sparks.visible=false;scene.add(sparks);
  for(let i=0;i<sparks.count;i++)sparks.setColorAt(i,new T.Color(i%3?0xffec91:0xff9830));
  let age=1,airborne=false;
  function update(s:Rider,board:T.Object3D|null|undefined,dt:number,thirdPerson=s.thirdPerson){
    if(!board||!thirdPerson||reduced.matches){
      mesh.visible=sparks.visible=airborne=false;
      count=0;age=1;return;
    }
    if(!dt)return;
    clock+=dt;
    const t=s.flip??0;
    if(t>0&&t<.95){
      const strength=T.MathUtils.smoothstep(t,.055,.23)*(1-T.MathUtils.smoothstep(t,.7,.95));
      head=(head+1)%samples;
      times[head]=clock;
      count=Math.min(count+1,samples);
      while(count>1&&clock-times[(head-count+1+samples)%samples]>lifetime)count--;
      // Align the live strips at the centre of the fixed index buffer.
      // One contiguous range keeps both tips in their original draw order.
      const start=samples-count;
      mesh.visible=count>1&&strength>0;
      let radiusSq=0;
      for(let side=0;side<2;side++){
        const history=tips[side],sign=side?1:-1;
        history[head].set(sign*.50,.20,sign*.073).applyQuaternion(board.quaternion).add(board.position);
        if(!mesh.visible)continue;
        for(let i=0;i<count;i++){
          const index=(head-i+samples)%samples,p=history[index];
          const fade=i<count-1?Math.max(0,1-(clock-times[index])/lifetime):0;
          const n=((side?samples:start)+i)*3;
          radiusSq=Math.max(radiusSq,board.position.distanceToSquared(p));
          if(!fade){
            for(let j=n;j<n+3;j++)vertices.setXYZ(j,p.x,p.y,p.z);
          }else{
            const prev=history[(index+1)%samples],next=history[(index+samples-1)%samples];
            tangent.subVectors(i?prev:p,i+1<count?next:p);
            normal.subVectors(camera.position,p).cross(tangent).normalize().multiplyScalar(.052*fade*strength);
            vertices.setXYZ(n,p.x-normal.x,p.y-normal.y,p.z-normal.z);
            vertices.setXYZ(n+1,p.x,p.y,p.z);
            vertices.setXYZ(n+2,p.x+normal.x,p.y+normal.y,p.z+normal.z);
          }
          colors.setW(n+1,fade*.95*strength);
        }
      }
      if(mesh.visible){
        geometry.boundingSphere!.set(board.position,Math.sqrt(radiusSq)+.06);
        geometry.setDrawRange(start*12,(count-1)*24);
        upload(vertices,start);
        upload(colors,start);
      }
    }else{count=0;mesh.visible=false}
    if(airborne&&!s.trick&&(!s.air||s.onRock)){
      origin.copy(board.position);direction.copy(board.quaternion);age=0;
    }
    airborne=!!s.trick;
    sparks.visible=age<.24;
    if(!sparks.visible)return;
    for(let i=0;i<sparks.count;i++){
      const u=age/.24,side=i%2?1:-1,end=i%4<2?1:-1;
      const lift=.09+.055*(i%4);
      spark.position.set(end*(.32+.23*u)-.37*u,.055+4*lift*u*(1-u),side*(.09+(.3+.095*(i%5))*u));
      spark.position.applyQuaternion(direction).add(origin);
      spark.rotation.set(side*(.85+1.7*u),i*1.71,u*3);
      spark.scale.set(.025,.09,.024).multiplyScalar(1-u);
      spark.updateMatrix();sparks.setMatrixAt(i,spark.matrix);
    }
    sparks.instanceMatrix.needsUpdate=true;age+=dt;
  }
  // Remote riders own their trail meshes. Explicit cleanup keeps repeated
  // joins from retaining WebGPU render records and the instanced sparks.
  update.dispose=()=>{
    releaseModel(mesh);
    releaseModel(sparks);
  };
  return update;
}

import * as T from '../../vendor/three.module.min.js';
import {effects} from '../../gpu/effects.ts';
import type {PoseState} from '../../../packages/core/state.js';
import {releaseModel} from '../release-view.ts';
import {gasCloud,ease,gasLife} from '../../../packages/gameplay/denim-action.ts';

const {sin,cos,PI}=Math;
type CloudPose=Pick<PoseState,'x'|'y'|'yaw'|'repelYaw'|'repelSkill'|'gasLeft'|'driving'>;

// Draw the connected plume in one call. A soft rim and a cooler underside
// keep the rolling lobes legible against both the trees and the dirt road.
function puffs(parent:T.Object3D,count:number){
  const geo=new T.SphereGeometry(1,22,16);
  const mat=effects?effects.smoke():new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{density:{value:1}},
    vertexShader:`varying vec3 n;
      void main(){
        n=normalMatrix*normal;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`varying vec3 n; uniform float density;
      void main(){
        vec3 v=normalize(n);
        float rim=smoothstep(.12,.86,v.z);
        vec3 tint=mix(vec3(.65,.77,.84),vec3(1.),smoothstep(-.81,.23,v.y));
        gl_FragColor=vec4(tint,density*rim*rim);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.InstancedMesh(geo,mat,count);
  mesh.frustumCulled=false;mesh.visible=false;parent.add(mesh);
  const matrix=new T.Matrix4();
  return (density:number,place:(index:number,matrix:T.Matrix4)=>void)=>{
    mesh.visible=density>.001;
    if(!mesh.visible)return;
    mat.uniforms.density.value=density;
    for(let i=0;i<count;i++){
      place(i,matrix);
      mesh.setMatrixAt(i,matrix);
    }
    mesh.instanceMatrix.needsUpdate=true;
  };
}

export function followCloud(scene:T.Object3D,root?:T.Object3D){
  const cloud=new T.Group();cloud.name='DenimCloud';scene.add(cloud);
  const vent=root?.getObjectByName('Denim_TornSeam');
  const source=new T.Vector3(),centre=new T.Vector3();
  const trail=16,lobes=20;
  const draw=puffs(cloud,trail+lobes);
  function update(s:CloudPose,x:number,y:number,z:number){
    const {gasLeft=0,repelSkill:skill=4}=s;
    const t=gasLife-gasLeft;
    cloud.visible=skill===4&&gasLeft>0&&t>.16&&!s.driving;
    if(!cloud.visible)return;
    cloud.position.set(x,y,z);
    const field=gasCloud({repelYaw:s.repelYaw,yaw:s.yaw,gasLeft}),r=field.radius;
    const angle=s.repelYaw??(s.yaw||0)+PI,dx=cos(angle),dz=sin(angle);
    // Sample the actual seam after the bend. Detach the trailing wisps
    // before the character straightens, then only follow translation.
    if(vent?.visible)vent.getWorldPosition(source).sub(cloud.position);
    else source.set(.4*dx,.83,.4*dz);
    const release=ease(t,.56,.98),spread=ease(t,.52,2.4);
    const push=ease(t,.16,.54),detach=ease(t,.52,.66);
    source.lerp(centre.set(.4*dx,.86,.4*dz),detach);
    const curl=push*(1-ease(t,.78,1.55));
    centre.set(field.dx,source.y+.23*spread+.18*curl,field.dy);
    centre.x+=(source.x-.4*dx)*(1-push);
    centre.z+=(source.z-.4*dz)*(1-push);
    const density=(.61-.43*ease(t,.49,1.36)-.09*spread)*ease(gasLeft,0,.82);
    draw(density,(i,m)=>{
      if(i<trail){
        const u=(i+.5)/trail,flow=u+(1-u)*release;
        const size=(.103+.29*u*u)*push*(1-release);
        m.makeScale(size*1.5,size,size*1.5);
        m.setPosition(source.x+(centre.x-source.x)*flow,
          source.y+(centre.y-source.y)*flow+.15*sin(PI*u)*sin(6*u-8*t)*curl,
          source.z+(centre.z-source.z)*flow);
        return;
      }
      // A stable core with billows rolling out from it. The same particles
      // grow and thin in place, with no second layer spawning at the feet.
      const k=i-trail,q=k/(lobes-1),a=k*2.4+.38*t+.68*curl;
      const lateral=Math.sqrt(q)*(.65+.19*spread+.11*cos(4*a+t));
      const rise=sin(k*1.83+.94*t+1.5*curl);
      const reach=r*lateral;
      const size=r*(.63-.35*q+.10*cos(3*k+t))*(1-.29*spread);
      const height=Math.min(.91,size)*(.94+.14*rise);
      m.makeScale(size,height,size);
      const axial=reach*cos(a)*(1.25-.25*spread),side=reach*sin(a);
      m.setPosition(centre.x+axial*dx-side*dz,centre.y+Math.min(r,1.35)*rise*(.12+.4*q),
        centre.z+axial*dz+side*dx);
    });
  }
  update.hide=()=>{cloud.visible=false};
  update.dispose=()=>releaseModel(cloud);
  return update;
}

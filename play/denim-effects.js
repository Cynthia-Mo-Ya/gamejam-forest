import * as T from './vendor/three.module.min.js';
import {denimDye} from './denim.js';
import {repelSkill,actionJeans,denimPose,gasCloud,ease,gasLife,spinEnd,spinStart} from './denim-action.js';

const {sin,cos,PI}=Math;

// Rings start inside the seat and follow the cloth out to a rounded end.
// The two paths can bow around a bear independently of the trouser legs.
function lobe(root,side){
  const rows=36,sides=24,geo=new T.BufferGeometry(),index=[];
  const p=new T.BufferAttribute(new Float32Array((rows+1)*sides*3),3);
  const shade=new T.BufferAttribute(new Float32Array(p.array.length),3);
  for(let i=0;i<=rows;i++)for(let j=0;j<sides;j++){
    const k=i*sides+j,next=i*sides+(j+1)%sides;
    if(i<rows)index.push(k,k+sides,next,next,k+sides,next+sides);
    // Stonewashed cloth with a dark double seam over the crown.
    const v=j===6||i===25?.62:j===5||j===7||i===26?1.55:1+.24*sin(i*.09);
    shade.setXYZ(k,v,v,v);
  }
  geo.setIndex(index);geo.setAttribute('position',p);geo.setAttribute('color',shade);
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.84});
  // The same gold thread as the cut jeans. Keep the spacing in cloth
  // coordinates, including the two rows of stitches on the outer seam.
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec2 stitch; varying vec2 seam;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nseam=stitch;');
    shader.fragmentShader='varying vec2 seam;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',`#include <color_fragment>
        float line=abs(abs(seam.y-.38)-.08);
        float aa=max(.008,fwidth(seam.y));
        float dash=1.-smoothstep(.2,.34,abs(fract(seam.x*30.)-.5));
        float edge=(1.-smoothstep(.01,.01+aa,line))*min(1.,.031/aa);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.82,.51,.23),edge*dash*.61);
      `);
  };
  const stitch=[];
  for(let i=0;i<=rows;i++)for(let j=0;j<sides;j++)stitch.push(i/rows,sin(2*PI*j/sides));
  geo.setAttribute('stitch',new T.Float32BufferAttribute(stitch,2));
  const mesh=new T.Mesh(geo,mat);
  mesh.name=side>0?'LeftSeat':'RightSeat';
  mesh.castShadow=mesh.receiveShadow=true;mesh.frustumCulled=false;mesh.visible=false;
  root.add(mesh);
  return (s,pose,hip)=>{
    mesh.visible=pose?.reach>.015;
    if(!mesh.visible)return;
    mat.color.setHex(denimDye(actionJeans(s)));
    const {reach,pinch,t}=pose,clamp=repelSkill(s)===2;
    const end=clamp?(s.clampReach??2.25)+.33:4.04;
    const spread=clamp?1.24-.56*pinch:.23;
    const lag=clamp?0:sin(PI*ease(t,spinStart,spinEnd))*.5;
    const swell=clamp?.095*pinch:.07;
    for(let i=0;i<=rows;i++){
      const cap=Math.max(0,(i-29)/7)*PI/2;
      const u=(Math.min(i,29)+7*sin(cap))/rows,bulge=ease(u,.42,.84),tip=ease(u,.73,1);
      const shape=cos(cap);
      const x=side*(.12+reach*((spread-.12)*ease(u,0,.64)+
        (clamp?.09*sin(PI*u)-.17*tip:.06*bulge)))-lag*u*u;
      const y=hip.y-.045+reach*(.18*u+.11*sin(u*PI)+.07*bulge);
      const z=hip.z+.1-(.09+reach*(end+hip.z+.01))*u;
      const radius=(.122+reach*(.047+(.145+swell)*bulge))*shape;
      for(let j=0;j<sides;j++){
        const a=j*2*PI/sides;
        p.setXYZ(i*sides+j,x+radius*cos(a),y+radius*1.15*sin(a),z);
      }
    }
    p.needsUpdate=true;
    geo.computeVertexNormals();
  };
}

function wind(root){
  const group=new T.Group();
  root.add(group);
  const mat=new T.MeshBasicMaterial({color:0xfff7cf,side:T.DoubleSide,transparent:true,depthWrite:false});
  for(let i=0;i<3;i++){
    const geo=new T.PlaneGeometry(1,1,30,1),p=geo.attributes.position;
    for(let k=0;k<p.count;k++){
      const u=k%31/30,a=.19+u*(1.65-.35*i)+i*.21;
      const r=3.81-.32*i-.58*u+(k<31?.07:-.07)*sin(PI*u);
      p.setXYZ(k,-r*sin(a),.87+i*.27+u*.14,-r*cos(a));
    }
    group.add(new T.Mesh(geo,mat));
  }
  return (s,pose)=>{
    group.visible=repelSkill(s)===3&&pose?.reach>.8;
    if(group.visible)mat.opacity=.8*ease(pose.t,.26,.47)*(1-ease(pose.t,1,1.09));
  };
}

// Draw the connected plume in one call. A soft rim and a cooler underside
// keep the rolling lobes legible against both the trees and the dirt road.
function puffs(parent,count){
  const geo=new T.SphereGeometry(1,22,16);
  const mat=new T.ShaderMaterial({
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
  return (density,place)=>{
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

export function followCloud(scene,root){
  const cloud=new T.Group();cloud.name='DenimCloud';scene.add(cloud);
  const vent=root?.getObjectByName('Denim_TornSeam');
  const source=new T.Vector3(),centre=new T.Vector3();
  const trail=11,lobes=20;
  const draw=puffs(cloud,trail+lobes);
  function update(s,x,y,z){
    const skill=s.repelSkill??(s.gasLeft>0?4:repelSkill(s));
    const t=gasLife-s.gasLeft;
    cloud.visible=skill===4&&s.gasLeft>0&&t>.16&&!s.driving;
    if(!cloud.visible)return;
    cloud.position.set(x,y,z);
    const field=gasCloud(s),r=field.radius;
    const angle=s.repelYaw??(s.yaw||0)+PI,dx=cos(angle),dz=sin(angle);
    // Sample the actual seam after the bend. Detach the trailing wisps
    // before the character straightens, then only follow translation.
    if(vent?.visible)vent.getWorldPosition(source).sub(cloud.position);
    else source.set(.4*dx,.83,.4*dz);
    const release=ease(t,.56,.98),spread=ease(t,.52,2.4);
    const push=ease(t,.16,.54),detach=ease(t,.52,.66);
    source.lerp(centre.set(.4*dx,.86,.4*dz),detach);
    centre.set(field.dx,source.y+.23*spread,field.dy);
    centre.x+=(source.x-.4*dx)*(1-push);
    centre.z+=(source.z-.4*dz)*(1-push);
    const density=(.61-.43*ease(t,.49,1.36)-.09*spread)*ease(s.gasLeft,0,.82);
    draw(density,(i,m)=>{
      if(i<trail){
        const u=(i+.5)/trail,flow=u+(1-u)*release;
        const size=(.085+.32*u*u)*push*(1-release);
        m.makeScale(size*1.42,size,size*1.42);
        m.setPosition(source.x+(centre.x-source.x)*flow,
          source.y+(centre.y-source.y)*flow+.09*sin(8*u-9*t)*push,
          source.z+(centre.z-source.z)*flow);
        return;
      }
      // A stable core with billows rolling out from it. The same particles
      // grow and thin in place, with no second layer spawning at the feet.
      const k=i-trail,q=k/(lobes-1),a=k*2.4+.38*t;
      const lateral=Math.sqrt(q)*(.65+.19*spread+.11*cos(4*a+t));
      const rise=sin(k*1.83+.94*t);
      const reach=r*lateral;
      const size=r*(.63-.35*q+.10*cos(3*k+t))*(1-.29*spread);
      const height=Math.min(.91,size)*(.94+.14*rise);
      m.makeScale(size,height,size);
      const axial=reach*cos(a)*(1.25-.25*spread),side=reach*sin(a);
      m.setPosition(centre.x+axial*dx-side*dz,centre.y+Math.min(r,1.35)*rise*(.12+.4*q),
        centre.z+axial*dz+side*dx);
    });
  }
  update.dispose=()=>{
    cloud.removeFromParent();
    const mesh=cloud.children[0];
    mesh.dispose();mesh.geometry.dispose();mesh.material.dispose();
  };
  return update;
}

export function denimEffects(root){
  const glutes=['LeftGlute','RightGlute'].map(n=>root.getObjectByName(n));
  const spine=root.getObjectByName('Spine'),head=root.getObjectByName('Head');
  const back=new T.Quaternion(),neck=new T.Quaternion();
  const left=lobe(root,1),right=lobe(root,-1),arc=wind(root);
  const vent=new T.Group();vent.name='Denim_TornSeam';root.add(vent);
  const hip=new T.Vector3(),other=new T.Vector3();
  let leaned=false;
  function restore(){
    if(leaned){spine.quaternion.copy(back);head.quaternion.copy(neck);leaned=false}
  }
  function pose(s){
    const skill=repelSkill(s);
    const move=skill>=2&&s.repelTime>0&&!s.flip?denimPose(s):null;
    if(move){
      back.copy(spine.quaternion);neck.copy(head.quaternion);leaned=true;
      // Local X on this rig points to the character's right. Hinge above
      // the hips so the feet keep the contact points of the authored clip.
      spine.rotateX(-(.58*move.bend+.12*move.kick));
      head.rotateX(.24*move.bend);
      glutes[0].getWorldPosition(hip);
      glutes[1].getWorldPosition(other);
      root.worldToLocal(hip.lerp(other,.5));
    }
    const squash=skill===1?sin(PI*sin(PI*(s.repelTime||0)/.72)):0;
    for(const bone of glutes)bone.scale.set(1+.14*squash,1-.11*squash,1+.08*squash);
    left(s,move,hip);right(s,move,hip);arc(s,move);
    vent.visible=!!move&&skill===4;
    if(!vent.visible)return;
    vent.position.copy(hip);vent.position.z-=.19;
  }
  return {restore,pose};
}

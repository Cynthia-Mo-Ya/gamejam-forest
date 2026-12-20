import * as T from './vendor/three.module.min.js';
import {denimDye} from './denim.js';
import {repelSkill,actionJeans,denimPose,cloudRadius,ease,gasLife,spinEnd,spinStart} from './denim-action.js';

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

// Soft-edged white puffs. Separate the short, directional burst at the
// waistband from the low drifting cloud, which moves without orbiting
// when the player changes heading.
function puffs(parent,count){
  const geo=new T.SphereGeometry(1,18,12);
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
        gl_FragColor=vec4(mix(vec3(.77,.86,.93),vec3(1.),smoothstep(-.83,.25,v.y)),density*smoothstep(.16,.97,v.z));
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

export function followCloud(scene){
  const cloud=new T.Group();cloud.name='DenimCloud';scene.add(cloud);
  const draw=puffs(cloud,88);
  function update(s,x,y,z){
    // A queued/late gas timer must not leak into another selected skill.
    // Legacy states have no repelSkill, so their lingering gas still maps to 4.
    const skill=s.repelSkill??(s.gasLeft>0?4:repelSkill(s));
    cloud.visible=skill===4&&s.gasLeft>0&&!s.driving;
    if(!cloud.visible)return;
    cloud.position.set(x,y,z);
    const t=gasLife-s.gasLeft,r=cloudRadius(s.gasLeft);
    draw(.41*ease(t,.38,.76)*ease(s.gasLeft,0,.51),(i,m)=>{
      const n=i>>2,a=2.4*n+.18*t;
      const wave=(t*.64+n*.618)%1;
      const ring=n<13?.85:.39;
      const radius=r*(ring+.11*sin(t*2+n)+.12*(wave-.5));
      const size=(.57+.21*cos(i*2))*(.44+.56*sin(wave*PI))*(i%4?.68:1);
      m.makeScale(size*1.37,size*.76,size*1.37);
      m.setPosition(radius*cos(a)+.45*cos(i*4),.29+.37*wave+.17*sin(i),radius*sin(a)+.45*sin(i*4));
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
  const burst=puffs(vent,16);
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
    burst(.84*ease(move.t,.16,.24)*(1-ease(move.t,.57,.86)),(i,m)=>{
      const u=ease(move.t,.15+i*.022,.52+i*.022);
      const size=(.09+.45*u)*sin(PI*u);
      m.makeScale(size,size,size*1.36);
      m.setPosition(.57*u*sin(i*2.4),u*(.37*cos(i*2.4)-.28),-2.7*u);
    });
  }
  return {restore,pose};
}

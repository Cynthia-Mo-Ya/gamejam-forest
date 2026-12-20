import {effects} from './gpu/effects.js';
import * as T from './vendor/three.module.min.js';
import {denimDye} from './denim.js';
import {repelSkill,actionJeans,denimPose,gasCloud,ease,gasLife,spinEnd,spinStart,duration,squeeze} from './denim-action.js';

const {sin,cos,PI}=Math;

function fabric(root,name,geometry,material){
  const mesh=new T.Mesh(geometry,material);
  mesh.name=name;
  mesh.castShadow=mesh.receiveShadow=true;
  root.add(mesh);
  return mesh;
}

// The clamp is a pair of flat, padded panels. The bevel and inset piping
// follow the same outline so the rim stays put as the panels compress.
function clampPanels(root){
  const shape=new T.Shape();
  shape.moveTo(-.32,-.46).lineTo(.32,-.46);
  shape.quadraticCurveTo(.45,-.46,.45,-.33).lineTo(.45,.17);
  shape.bezierCurveTo(.66,.34,.43,.57,0,.53);
  shape.bezierCurveTo(-.43,.57,-.66,.34,-.45,.17);
  shape.lineTo(-.45,-.33).quadraticCurveTo(-.45,-.46,-.32,-.46);
  const panel=new T.ExtrudeGeometry(shape,{depth:.09,bevelSegments:4,bevelThickness:.06,bevelSize:.052,curveSegments:10});
  panel.translate(0,0,-.045);
  const border=shape.getSpacedPoints(64).slice(0,-1).map(p=>new T.Vector3(p.x*.91,p.y*.91,.104));
  const piping=new T.TubeGeometry(new T.CatmullRomCurve3(border,true),72,.014,6,true);
  const denim=new T.MeshStandardMaterial({roughness:.86});
  const thread=new T.MeshStandardMaterial({color:0xffbc63,roughness:.68});
  // The wide end sits inside the belt, tapering only at the moving pad.
  const fold=new T.CylinderGeometry(1,.46,1,24).rotateX(PI/2);
  const pocket=new T.Shape();
  pocket.moveTo(-.21,.12).lineTo(.21,.12).lineTo(.2,-.14).lineTo(0,-.24).lineTo(-.2,-.14).closePath();
  const patch=new T.ShapeGeometry(pocket).translate(0,0,.106);
  const hem=new T.BoxGeometry(.42,.025,.018).translate(0,.11,.11);
  const faded=new T.MeshStandardMaterial({roughness:.88});
  const panels=[-1,1].map(side=>{
    const pad=fabric(root,side>0?'LeftClamp':'RightClamp',panel,denim);
    fabric(pad,'Piping',piping,thread);
    fabric(pad,'Pocket',patch,faded);
    fabric(pad,'Hem',hem,thread);
    const hinge=fabric(root,'ClampFold',fold,denim);
    return {side,pad,hinge};
  });
  const axis=new T.Vector3();
  return (s,pose,hip)=>{
    const active=repelSkill(s)===2&&pose?.reach>.015;
    for(const {pad,hinge} of panels)pad.visible=hinge.visible=active;
    if(!active)return;
    denim.color.setHex(denimDye(actionJeans(s)));
    faded.color.copy(denim.color).lerp(thread.color,.055);
    const {reach,pinch}=pose;
    // Meet the near cheek, even when the target is at the edge of range.
    const end=T.MathUtils.clamp((s.clampReach??2.25)-.6,1.02,2.05);
    const span=Math.min(1.16,end*.67),squash=sin(PI*pinch);
    const spread=.14+reach*(.75-.42*pinch);
    const z=hip.z+(span*.5-end-hip.z)*reach;
    for(const {side,pad,hinge} of panels){
      pad.position.set(side*spread,hip.y+reach*(.18+.055*squash),z);
      pad.rotation.set(0,side*(PI/2-.12+.05*pinch),side*(.17*pinch-.14));
      pad.scale.set(span*reach,reach*(1+.09*squash),reach*(1-.22*pinch));
      // Only the short folded base stretches, the contact faces stay flat.
      hinge.position.set(side*.082,hip.y+.048*reach,hip.z+.26);
      axis.copy(pad.position);
      axis.z+=span*.37*reach;
      axis.x-=side*span*.06*reach;
      axis.sub(hinge.position);
      hinge.position.addScaledVector(axis,.5);
      hinge.scale.set(.139*reach,.305*reach,axis.length()+.09*reach);
      hinge.rotation.set(-Math.atan2(axis.y,Math.hypot(axis.x,axis.z)),Math.atan2(axis.x,axis.z),0,'YXZ');
    }
  };
}

// A single broad-rooted baton with a tapered tip. The four bias-cut seams
// share its surface profile and rotate with it throughout the sweep.
function sweepBaton(root){
  // A continuous section through the waistband. Only the outer tip
  // tapers away, so the root has no secondary neck at full extension.
  const radius=u=>(.278+.078*u+.028*(1-ease(u,0,.24)))*Math.sqrt(1-u**10);
  const profile=Array.from({length:49},(_,i)=>{
    const u=(1-cos(PI*i/48))/2;
    return new T.Vector2(radius(u),u);
  });
  profile.unshift(new T.Vector2(0,-.012));
  const geo=new T.LatheGeometry(profile,32);
  geo.rotateX(-PI/2);
  const points=geo.attributes.position,colors=[];
  for(let k=0;k<points.count;k++){
    // Tuck the root under the waistband without shifting the outer tip.
    const join=1-ease(-points.getZ(k),0,.2);
    points.setY(k,points.getY(k)+.093*join);
    points.setZ(k,points.getZ(k)+.025*join);
    const fade=.76+.72*ease(points.getY(k),-.13,.3);
    colors.push(fade,fade,fade);
  }
  geo.computeVertexNormals();
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const denim=new T.MeshStandardMaterial({roughness:.83,vertexColors:true});
  const baton=fabric(root,'SweepBaton',geo,denim);
  const thread=new T.MeshStandardMaterial({color:0xffd786,side:T.DoubleSide});
  for(let i=0;i<4;i++){
    const strip=new T.PlaneGeometry(1,1,20,2),p=strip.attributes.position;
    for(let k=0;k<p.count;k++){
      const u=k%21/20,a=(u-.5)*2.24;
      const z=.206+.185*i+.12*u+.014*sin(PI*u)*p.getY(k)*2;
      const r=radius(z)+.004;
      p.setXYZ(k,r*sin(a),r*cos(a),-z);
    }
    strip.computeVertexNormals();
    fabric(baton,'BiasSeam',strip,thread);
  }
  return (s,pose,hip)=>{
    baton.visible=repelSkill(s)===3&&pose?.reach>.015;
    if(!baton.visible)return;
    denim.color.setHex(denimDye(actionJeans(s)));
    const {reach,t}=pose;
    const turn=PI*ease(t,spinStart,spinEnd),swing=sin(turn);
    baton.position.copy(hip);baton.position.z+=.16;
    baton.scale.set(reach,.70*reach,reach*(4.07+baton.position.z));
    baton.rotation.set(.055+.043*swing,.07*swing,.31*sin(2*turn));
  };
}

// A short burst on the contact frame, anchored to the end of the spring
// or to the point where the two panels close.
function snap(root){
  const group=new T.Group();
  group.name='DenimSnap';root.add(group);
  const rays=new T.InstancedMesh(new T.ConeGeometry(.063,.43,5),
    new T.MeshBasicMaterial({color:0xfff5ba,transparent:true,depthWrite:false}),10);
  const ray=new T.Object3D();
  for(let i=0;i<rays.count;i++){
    const a=2*PI*i/rays.count;
    ray.rotation.set(0,0,a);
    ray.position.set(-.48*sin(a),.48*cos(a),.1*cos(2*a));
    ray.scale.y=i%2?.6:1;
    ray.updateMatrix();
    rays.setMatrixAt(i,ray.matrix);
  }
  group.add(rays);
  return (s,skill,hip)=>{
    const age=duration[skill]-s.repelTime-(skill===1?.2:squeeze);
    group.visible=(skill===1||skill===2)&&!s.flip&&age>=-.015&&age<.16;
    if(!group.visible)return;
    const f=ease(age,-.015,.16);
    const distance=skill===1?(s.springReach??1.45)+.32:Math.min(s.clampReach??2.25,2.6)-.83;
    group.position.set(0,hip.y+(skill===1?0:.18),-distance);
    group.scale.setScalar((skill===1?.82:1.35)+f*.55);
    rays.material.opacity=1-f;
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
  const trail=16,lobes=20;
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
    const curl=push*(1-ease(t,.78,1.55));
    centre.set(field.dx,source.y+.23*spread+.18*curl,field.dy);
    centre.x+=(source.x-.4*dx)*(1-push);
    centre.z+=(source.z-.4*dz)*(1-push);
    const density=(.61-.43*ease(t,.49,1.36)-.09*spread)*ease(s.gasLeft,0,.82);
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
  const clamp=clampPanels(root),sweep=sweepBaton(root),arc=wind(root),burst=snap(root);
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
    }
    if(move||skill===1){
      glutes[0].getWorldPosition(hip);
      glutes[1].getWorldPosition(other);
      root.worldToLocal(hip.lerp(other,.5));
    }
    const squash=skill===1?sin(PI*sin(PI*(s.repelTime||0)/.72)):0;
    for(const bone of glutes)bone.scale.set(1+.14*squash,1-.11*squash,1+.08*squash);
    clamp(s,move,hip);sweep(s,move,hip);arc(s,move);burst(s,skill,hip);
    vent.visible=!!move&&skill===4;
    if(!vent.visible)return;
    vent.position.copy(hip);vent.position.z-=.19;
  }
  return {restore,pose};
}

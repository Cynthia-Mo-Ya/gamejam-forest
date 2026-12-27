import {effects} from '../../gpu/effects.ts';
import * as T from '../../vendor/three.module.min.js';
import {rescueImpact} from '../../../packages/gameplay/rescue.ts';

const {sin,cos,PI}=Math;
const smooth=T.MathUtils.smoothstep;

// Sculpt a droplet with a swept tail. Face the eyes toward each viewer,
// keeping the tail pointed back at the head on either side of the action.
function spirit(){
  const geo=new T.SphereGeometry(1,32,24);
  const p=geo.attributes.position;
  for(let i=0;i<p.count;i++){
    const y=p.getY(i),tip=Math.max(0,-y),width=1-.78*tip**2;
    p.setXYZ(i,p.getX(i)*width+1.32*tip**3,y-.54*tip,p.getZ(i)*width);
  }
  geo.computeVertexNormals();
  const mat=effects?effects.soul():new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{opacity:{value:0},tilt:{value:0}},
    vertexShader:`
      uniform float tilt;
      varying vec3 v, n;
      void main(){
        v=position; n=normal;
        vec3 eye=modelViewMatrix[3].xyz;
        vec3 size=vec3(length(modelViewMatrix[0].xyz),length(modelViewMatrix[1].xyz),length(modelViewMatrix[2].xyz));
        vec3 pos=position*size;
        float c=cos(tilt), s=sin(tilt);
        pos.xy=mat2(c,s,-s,c)*pos.xy;
        if(modelViewMatrix[2].x<0.) pos.xz=-pos.xz;
        gl_Position=projectionMatrix*vec4(eye+pos,1.);
      }`,
    fragmentShader:`
      uniform float opacity;
      varying vec3 v, n;
      void main(){
        float rim=smoothstep(.04,.46,abs(n.z));
        vec3 color=mix(vec3(.22,.85,.95),vec3(1.,1.,.91),smoothstep(-1.3,.46,v.y));
        color=mix(vec3(.016,.23,.32),color,rim);
        vec2 eye=vec2(abs(v.x+.12)-.34,v.y-.06);
        float d=length(eye*vec2(1.8,1.));
        color=mix(color,vec3(.012,.045,.08),1.-smoothstep(.21,.26,d));
        color=mix(color,vec3(1.),1.-smoothstep(.03,.068,length(eye-vec2(0.,.09))));
        float cheek=length((eye-vec2(.15,-.32))*vec2(.7,1.2));
        color=mix(color,vec3(1.,.41,.42),.72*(1.-smoothstep(.04,.16,cheek)));
        gl_FragColor=vec4(color,opacity*(.82+.18*rim));
        #include <colorspace_fragment>
      }`
  });
  return new T.Mesh(geo,mat);
}

export function rescueSoul(root:T.Object3D){
  const group=new T.Group(),ghost=spirit();
  group.name='RescueSoul';
  const glints=new T.InstancedMesh(new T.OctahedronGeometry(),
    new T.MeshBasicMaterial({color:0xfff8c1,transparent:true,depthWrite:false}),6);
  const matrix=new T.Matrix4();
  ghost.renderOrder=2;
  glints.frustumCulled=false;
  group.add(ghost,glints);
  root.add(group);
  return (elapsed?:number)=>{
    const t=(elapsed??0)-rescueImpact;
    group.visible=t>0&&t<.96;
    if(!group.visible)return;
    const pop=1-(1-Math.min(1,t/.32))**3;
    const fade=1-smooth(t,.66,.96);
    const size=.24*smooth(t,0,.105)*(1+.15*sin(t*28)*Math.exp(-4*t))*(.5+.5*fade);
    ghost.scale.set(size,size*(1+.19*sin(24*t)*Math.exp(-3*t)),size);
    ghost.material.uniforms.opacity.value=fade;
    ghost.material.uniforms.tilt.value=.16+.21*sin(13*t);
    ghost.position.set(.08*sin(15*t),.5+.52*pop+.65*t+.94*t*t,
      -1.52-.79*pop-.34*t-.09*sin(11*t));
    // Three short impact ticks by the feet and three drifting sparks
    // between the departing soul and the prone player's crown.
    for(let i=0;i<6;i++){
      if(i<3){
        const a=(i-1)*.62+.24,u=Math.min(1,t/.34),k=sin(PI*u);
        matrix.makeRotationX(-a).scale(scale.set(.018*k,.018*k,.13*k));
        matrix.setPosition(0,.56+(.22+.38*u)*sin(a),-.09+(.22+.38*u)*cos(a));
      }else{
        const j=i-3,u=((t+j*.14)%.48)/.48,k=sin(PI*u)*smooth(t,.06,.23);
        matrix.makeScale(.045*k,.10*k,.046*k);
        matrix.setPosition(.15*cos(7*j),.55+u*(.54+t),-1.76-u*(.38+j*.21));
      }
      glints.setMatrixAt(i,matrix);
    }
    glints.material.opacity=fade;
    glints.instanceMatrix.needsUpdate=true;
  };
}
const scale=new T.Vector3();

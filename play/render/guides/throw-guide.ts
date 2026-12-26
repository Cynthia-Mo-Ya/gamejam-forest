import type {GameState} from '../../../packages/simulation/state.ts';
import * as T from '../../vendor/three.module.min.js';
import {effects} from '../../gpu/effects.ts';

// Project only to space the dots. Their positions and depth stay in the
// scene, so foreshortening never turns the far part into a solid streak.
export function throwGuide(scene:T.Scene){
  // WebGPU points are limited to one pixel. Draw a quad per mark instead,
  // with the fourth component flagging the landing reticle.
  const quad=effects?new T.InstancedBufferGeometry():null;
  if(quad){
    const plane=new T.PlaneGeometry();
    quad.setIndex(plane.index);
    quad.setAttribute('position',plane.attributes.position);
    quad.setAttribute('uv',plane.attributes.uv);
  }
  const geometry=quad??new T.BufferGeometry();
  const positions=effects?new T.InstancedBufferAttribute(new Float32Array(128*4),4):
    new T.BufferAttribute(new Float32Array(128*3),3);
  geometry.setAttribute(effects?'guideCenter':'position',positions.setUsage(T.DynamicDrawUsage));
  const uniforms={size:{value:1},tint:{value:new T.Color()},last:{value:0}};
  const material=effects?effects.throwDots(uniforms):new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,
    vertexShader:`
      uniform float size,last;
      varying float endpoint;
      void main(){
        endpoint=step(last-.5,float(gl_VertexID));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        // Keep the landing reticle readable in tall grass. The trace
        // itself has already stopped at the first solid obstacle.
        if(endpoint>.5)gl_Position.z=0.;
        gl_PointSize=size*mix(8.,27.,endpoint);
      }`,
    fragmentShader:`
      uniform vec3 tint;
      varying float endpoint;
      void main(){
        float r=length(gl_PointCoord*2.-1.);
        float shape=endpoint>.5?min(abs(r-.72)-.12,r-.18):r-.62;
        float aa=max(fwidth(r),.04);
        float edge=1.-smoothstep(-aa,aa,shape-.19);
        vec3 color=mix(tint,vec3(.105,.044,.01),smoothstep(-aa,aa,shape));
        gl_FragColor=vec4(color,edge);
        #include <colorspace_fragment>
      }`
  });
  const dots=effects?new T.Mesh(geometry,material):new T.Points(geometry,material);
  dots.name='ThrowGuide';
  dots.frustumCulled=dots.visible=false;
  dots.renderOrder=5;
  scene.add(dots);
  const screen=new T.Vector3();
  return (aim:GameState['throwAim'],camera:T.PerspectiveCamera,pixels:number,height:number)=>{
    dots.visible=!!aim;
    if(!aim)return;
    const {points,count,target}=aim;
    camera.updateMatrixWorld();
    const scale=Math.min(1.25,Math.max(.85,height/680));
    let n=0,x=Infinity,y=Infinity;
    for(let i=1;i<count;i++){
      const p=points[i],end=i===count-1;
      screen.set(p.x-96,p.y,p.z-64).project(camera);
      if(!end){
        if(n===positions.count-1||screen.z>1||screen.z< -1)continue;
        if(Math.hypot((x-screen.x)*camera.aspect,y-screen.y)*height<26*scale)continue;
        x=screen.x;y=screen.y;
      }else if(n&&Math.hypot((x-screen.x)*camera.aspect,y-screen.y)*height<35*scale)n--;
      if(quad)positions.setW(n,end?1:0);
      positions.setXYZ(n++,p.x-96,p.y,p.z-64);
    }
    positions.needsUpdate=true;
    if(quad)quad.instanceCount=n;
    else geometry.setDrawRange(0,n);
    uniforms.last.value=n-1;
    uniforms.size.value=pixels*scale;
    uniforms.tint.value.setHex(target?0xff7941:0xffea73);
  };
}

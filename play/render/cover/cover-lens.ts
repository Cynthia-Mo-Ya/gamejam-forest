import {nodeRenderer,type Renderer} from '../../runtime/renderer.ts';
import {renderTarget,setTarget} from '../render-target.ts';
import * as T from '../../vendor/three.module.min.js';
import {effects} from '../../gpu/effects.ts';
import {releaseModel} from '../release-view.ts';
import {preparePrograms} from '../compile-programs.ts';

// The sign and nearby hands stay on the focal plane. Sample the colour
// pyramid progressively farther out of focus, especially in the foreground.
function lensMaterial(target:T.RenderTarget,params:T.Vector4,sun:T.Vector3){
  return new T.ShaderMaterial({
    depthWrite:false,depthTest:false,
    uniforms:{frame:{value:target.texture},depth:{value:target.depthTexture},params:{value:params},sun:{value:sun}},
    vertexShader:`varying vec2 vUv;
      void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`varying vec2 vUv;
      uniform sampler2D frame,depth;
      uniform vec4 params;
      uniform vec3 sun;
      void main(){
        float d=texture2D(depth,vUv).x;
        float z=params.x*params.y/(params.y-d*(params.y-params.x));
        float nearBlur=smoothstep(max(1.9,params.z*.26),max(5.,params.z*.55),params.z-z);
        float defocus=smoothstep(2.6,11.,z-params.z)+1.2*nearBlur;
        vec3 col=textureLod(frame,vUv,.10+defocus*params.w).rgb;
        vec3 glow=textureLod(frame,vUv,4.3).rgb;
        col+=max(glow-.54,vec3(0.))*.20;
        col=pow(max(col,vec3(0.)),vec3(1.18))*vec3(1.31,1.29,1.36)+vec3(.004,.007,.012);
        vec2 delta=(vUv-sun.xy)*vec2(sun.z,1.);
        col+=vec3(.34,.18,.062)*exp(-dot(delta,delta)*9.);
        vec3 high=max(col-.6,vec3(0.));
        col=min(col,vec3(.6))+.43*high/(high+.43);
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`
  });
}

// No second world or screenshot. One depth-aware pass on the live view.
// Lower quality and devices without the required buffers render directly.
export function coverLens(renderer:Renderer,camera:T.PerspectiveCamera){
  const full=effects||!nodeRenderer(renderer)&&renderer.extensions.has('EXT_color_buffer_float');
  if(!full)return null;
  const target=renderTarget(renderer,1,1,{
    type:T.HalfFloatType,depthTexture:new T.DepthTexture(1,1),
    minFilter:T.LinearMipmapLinearFilter,generateMipmaps:true,samples:0
  });
  const size=new T.Vector2(),params=new T.Vector4(camera.near,camera.far,8,1.8);
  const sun=new T.Vector3();
  const mat=effects?effects.coverLens(target,params,sun):lensMaterial(target,params,sun);
  const screen=new T.Scene(),ortho=new T.OrthographicCamera(-1,1,1,-1,0,1);
  const plane=new T.Mesh(new T.PlaneGeometry(2,2),mat);
  plane.frustumCulled=false;
  screen.add(plane);
  function prepare(){
    return preparePrograms(renderer,screen,ortho);
  }
  function resize(){
    renderer.getDrawingBufferSize(size);
    target.setSize(size.x,size.y);
    return target;
  }
  function render(scene:T.Scene,focus:number,key:T.Vector3){
    resize();
    params.z=focus;
    params.w=T.MathUtils.clamp(1.85+Math.log2(size.y/900),.95,2.5);
    sun.copy(camera.position).add(key).project(camera).multiplyScalar(.5).addScalar(.5);
    sun.z=camera.aspect;
    const previous=renderer.getRenderTarget();
    try{
      setTarget(renderer,target);
      renderer.render(scene,camera);
    }finally{
      setTarget(renderer,previous);
    }
    renderer.render(screen,ortho);
  }
  function dispose(){
    releaseModel(screen);
    ortho.dispose();
    target.dispose();
  }
  // Dropping to low quality bypasses the pass. Free the large attachments
  // but keep the shader available if the player changes their mind.
  return {render,dispose,resize,prepare,releaseTarget(){target.setSize(1,1)}};
}

import {renderTarget,setTarget} from '../render-target.ts';
import {glRenderer,nodeRenderer,type Renderer} from '../../runtime/renderer.ts';
import type {Ground} from '../../../packages/core/geography.ts';
import type {Valley} from '../../data/valley.ts';
import {compileCabin} from '../world-loading.ts';
import {effects} from '../../gpu/effects.ts';
import * as T from '../../vendor/three.module.min.js';
import {cabinMirror} from '../../../packages/gameplay/cabin-mirror.ts';
import {makeMirrorFrame} from './mirror-frame.ts';

const width=2.12,height=2.35;

// North-wall glass faces +Z. Reflect the viewer across it, then use the
// four glass edges as an off-axis near plane. Nothing behind the wall can
// get between the virtual eye and the reflected room.
export function aimReflection(camera:T.PerspectiveCamera,eye:T.Vector3,center:T.Vector3){
  const d=eye.z-center.z;
  if(d<.03)return false;
  const x=eye.x-center.x,y=center.y-eye.y;
  camera.position.set(eye.x,eye.y,center.z-d);
  camera.rotation.y=Math.PI;
  camera.near=d;
  camera.far=d+32;
  camera.projectionMatrix.makePerspective(x-width/2,x+width/2,y+height/2,y-height/2,d,camera.far,camera.coordinateSystem);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  return true;
}

export function dressingMirror(scene:T.Scene,layout:Valley,ground:Ground,renderer:Renderer,mobile:boolean){
  const site=cabinMirror(layout);
  if(!site)return ()=>{};
  const frame=makeMirrorFrame();
  frame.position.set(site.x-96,ground(site.x,site.y)-.035,site.y-64);
  scene.add(frame);
  const pixels=mobile?320:576;
  const target=renderTarget(renderer,pixels,Math.round(pixels*height/width));
  const material=effects?effects.mirror(target.texture):new T.ShaderMaterial({
    uniforms:{reflection:{value:target.texture}},
    vertexShader:`
      varying vec2 pane;
      void main(){
        pane=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform sampler2D reflection;
      varying vec2 pane;
      void main(){
        vec3 room=texture2D(reflection,vec2(1.-pane.x,pane.y)).rgb;
        vec2 edge=min(pane,1.-pane);
        float bevel=1.-smoothstep(.001,.013,min(edge.x,edge.y));
        float glint=abs(pane.x-.52*pane.y+.29);
        float streak=.045*(1.-smoothstep(.025,.037,glint));
        vec3 silver=vec3(.66,.86,.98);
        gl_FragColor=vec4(room*vec3(1.55,1.60,1.66)+silver*(.009+.16*bevel+streak),1.);
        #include <colorspace_fragment>
      }`
  });
  const glass=new T.Mesh(new T.PlaneGeometry(width,height),material);
  glass.name='Cabin_Mirror_Glass';
  glass.position.set(0,1.325,.085);
  frame.add(glass);
  const center=glass.getWorldPosition(new T.Vector3());
  const bounds=new T.Box3().setFromObject(glass);
  const reflected=new T.PerspectiveCamera(),frustum=new T.Frustum(),matrix=new T.Matrix4();
  reflected.userData.mirror=true;
  reflected.coordinateSystem=renderer.coordinateSystem;
  // Three r187 keys WebGL light state and draw lists by scene identity.
  // Share the live graph (including the day/night fog and visibility hook)
  // while isolating the reflected light list from the next sun pass.
  const view:T.Scene=glRenderer(renderer)?Object.create(scene):scene;
  // The menu lens and the mirror both render to linear textures. Match
  // the menu's three directional slots only in the reflected view so the
  // driver can reuse its lit programs without changing the room lighting.
  if(glRenderer(renderer)){
    const spare=new T.DirectionalLight(0xffffff,0);
    spare.layers.set(1);
    reflected.layers.enable(1);
    reflected.add(spare);
    scene.add(reflected);
  }
  const clear=new T.Color();
  // WebGPU updates shadows per light, WebGL per renderer. The reflection
  // and main camera can reuse the same sun map.
  let sunShadow:{autoUpdate:boolean;needsUpdate:boolean}|undefined;
  const previousEye=new T.Vector3();
  let skip=0,last=-Infinity;
  return (camera:T.PerspectiveCamera,interval=1,time?:number,prepare=false)=>{
    const distance=camera.position.distanceToSquared(center);
    if(distance>15*15){skip=0;last=-Infinity;return}
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),camera.coordinateSystem);
    if(!frustum.intersectsBox(bounds)||!aimReflection(reflected,camera.position,center)){
      skip=0;last=-Infinity;return;
    }
    // The off-axis view depends on eye position, not gaze direction.
    // Keep a small, distant reflection alive at ~30 Hz while stationary.
    // Up close, when moving and in the face studio preserve live parallax.
    if(time!==undefined){
      if(interval>1&&skip>0){skip--;return}
      if(distance>25&&time>=last&&time-last<.032&&previousEye.distanceToSquared(camera.position)<.0004)return;
    }
    last=time??-Infinity;
    previousEye.copy(camera.position);
    skip=interval-1;
    if(nodeRenderer(renderer))sunShadow??=scene.children.find((o):o is T.DirectionalLight=>o instanceof T.DirectionalLight&&o.castShadow)?.shadow;
    else sunShadow=renderer.shadowMap;
    const previous=renderer.getRenderTarget();
    const autoUpdate=!!sunShadow?.autoUpdate,needsUpdate=!!sunShadow?.needsUpdate;
    const alpha=renderer.getClearAlpha();
    renderer.getClearColor(clear);
    try{
      // A lighting change requests a pass even with autoUpdate off. Keep
      // that request for the main view, which has the full caster list.
      if(sunShadow)sunShadow.autoUpdate=sunShadow.needsUpdate=false;
      frame.visible=false;
      if(prepare)return compileCabin(renderer,view,reflected,target);
      setTarget(renderer,target);
      renderer.setClearColor(0xc4e6f1,1);
      renderer.render(view,reflected);
      return true;
    }finally{
      if(sunShadow){
        sunShadow.autoUpdate=autoUpdate;
        sunShadow.needsUpdate=needsUpdate;
      }
      frame.visible=true;
      setTarget(renderer,previous);
      renderer.setClearColor(clear,alpha);
    }
  };
}

import type {GameState} from '../../../packages/simulation/state.ts';
import type {Geography,Ground} from '../../../packages/core/geography.ts';
import type {Point} from '../../../packages/core/math.ts';
import * as T from '../../vendor/three.module.min.js';
import {effects} from '../../gpu/effects.ts';
import {groundRoute,type CanWalk} from './ground-route.ts';
import {inTutorial} from '../../../packages/gameplay/guidance.ts';

// One terrain-following ribbon. Its UVs are in metres so dashes keep the
// same length around bends and the animation never needs a new texture.
const steps=90,spacing=.32;
export function groundGuide(scene:T.Scene,layout:Geography,canWalk:CanWalk,ground:Ground,
                            reducedMotion:Pick<MediaQueryList,'matches'>){
  const find=groundRoute(layout,canWalk);
  const geometry=new T.BufferGeometry(),indices=[];
  const position=new T.BufferAttribute(new Float32Array((steps+1)*6),3);
  const uv=new T.BufferAttribute(new Float32Array((steps+1)*4),2);
  geometry.setAttribute('position',position.setUsage(T.StreamDrawUsage));
  geometry.setAttribute('uv',uv.setUsage(T.StreamDrawUsage));
  for(let i=0;i<steps*2;i+=2)indices.push(i,i+1,i+2,i+1,i+3,i+2);
  geometry.setIndex(indices);
  const uniforms={offset:{value:0},end:{value:0}};
  const material=effects?effects.guide(uniforms):new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,
    vertexShader:`
      varying vec2 path;
      void main(){
        path=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 path;
      uniform float offset,end;
      void main(){
        float d=path.y;
        float phase=(d-offset)/1.28;
        float y=(fract(phase)-.5)*1.28;
        float x=abs(path.x);
        bool arrow=mod(floor(phase),4.)==2.;
        float edge=length(vec2(x,max(0.,abs(y)-.275)))-.102;
        if(arrow){
          vec2 p=vec2(x,y-.18),v=vec2(.245,-.35);
          edge=length(p-v*clamp(dot(p,v)/dot(v,v),0.,1.))-.092;
        }
        float aa=clamp(fwidth(edge),.003,.075);
        float ink=1.-smoothstep(.027-aa,.027+aa,edge);
        float fade=smoothstep(.63,1.25,d)*(1.-smoothstep(end-.55,end,d));
        float glow=.5+.5*cos(phase*1.5708);
        vec3 fill=arrow?vec3(1.,.995,.84):mix(vec3(.22,.91,.85),vec3(.86,1.,.95),glow);
        vec3 color=mix(fill,vec3(.026,.28,.26),smoothstep(-aa,aa,edge));
        gl_FragColor=vec4(color,ink*fade*.95);
      }`
  });
  material.forceSinglePass=true;
  const mesh=new T.Mesh(geometry,material);
  mesh.name='GroundGuide';
  mesh.frustumCulled=false;
  mesh.visible=false;
  scene.add(mesh);
  let last:Point[]|undefined,x0:number,y0:number;
  return (s:GameState,dt:number,hidden=false)=>{
    mesh.visible=false;
    if(hidden||!inTutorial(s)||!s.target||s.mapOpen||s.rideHome||s.defeat||s.passenger||s.rescue||s.rescueTarget||
       s.shop||s.atMirror||s.onBed||s.tradeAction==='交货'||s.target.board&&s.boardAction==='上板'||
       s.target.stage===1&&s.canCut||s.target.stage===2&&s.woodAction==='抬起')return;
    const points=find(s);
    if(points.length<2)return;
    mesh.visible=true;
    if(!reducedMotion.matches)uniforms.offset.value=(uniforms.offset.value+dt*1.24)%5.12;
    if(last===points&&x0===s.x&&y0===s.y)return;
    last=points;x0=s.x;y0=s.y;
    let first=0,count=0;
    for(let i=1;i<points.length&&count<=steps;i++){
      const a=i===1?s:points[i-1],b=points[i];
      const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);
      if(length<.001)continue;
      const n=Math.ceil(length/spacing);
      for(let j=count?1:0;j<=n&&count<=steps;j++){
        const along=first+length*j/n;
        const width=.42+.011*along;
        for(let k=0;k<2;k++){
          const side=2*k-1;
          const x=a.x+dx*j/n-side*dy*width/length;
          const y=a.y+dy*j/n+side*dx*width/length;
          position.setXYZ(count*2+k,x-96,ground(x,y)+.062,y-64);
          uv.setXY(count*2+k,side*.42,along);
        }
        count++;
      }
      first+=length;
    }
    position.needsUpdate=uv.needsUpdate=true;
    geometry.setDrawRange(0,Math.max(0,count-1)*6);
    uniforms.end.value=Math.min(first,uv.getY(Math.max(0,count*2-1)));
  };
}

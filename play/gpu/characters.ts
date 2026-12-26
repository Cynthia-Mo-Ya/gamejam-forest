import type * as T from 'three';
import {toDisplay,toLinear,viewColumns,type Vec3} from './tsl.ts';
import {MeshBasicNodeMaterial} from '../vendor/three.webgpu.min.js';
import {vec2,vec3,vec4,attribute,varying,normalViewGeometry,texture,materialColor,
  diffuseColor,materialEmissive,step,mix,min,max,abs,smoothstep,uniform,
  sin,cos,modelScale,cameraProjectionMatrix,positionGeometry,
  normalGeometry,select,dot,clamp} from '../vendor/three.tsl.min.js';
import {live,node,type Value} from './materials.ts';

export function inset<M extends T.Material>(base:M,wearing:Value<boolean>){
  const mat=node(base);
  mat.maskNode=uniform(wearing.value).onRenderUpdate(()=>wearing.value).not().or(attribute('denimInset','float').lessThanEqual(0));
  return mat;
}

export function face<M extends T.Material>(base:M,height:number,ink:T.Texture,cabFill:Value){
  const mat=node(base);
  // Original, unmorphed bind coordinates keep the face in place during a rescue.
  const p=attribute('position','vec3'),n=attribute('normal','vec3');
  const uv=vec2(.5,1).add(p.xy.sub(vec2(0,height)).div(.64*height));
  const front=min(p.z.div(height).sub(.016),n.z.sub(.06));
  const projection=varying(vec3(uv,front));
  const paint=texture(ink,projection.xy);
  mat.colorNode=mix(materialColor.rgb,paint.rgb,paint.a.mul(step(0,projection.z)));
  mat.emissiveNode=materialEmissive.add(diffuseColor.rgb.mul(live(cabFill)));
  return mat;
}

export function coat<M extends T.Material>(base:M,ramp:number[][],stops:readonly number[],accent:number){
  const mat=node(base);
  const c=toDisplay(materialColor.rgb.max(0)).mul(255);
  const span=c.r.sub(c.b),h=c.g.sub(c.b).div(max(span,1));
  const w=smoothstep(11,25,span).mul(smoothstep(5,17,c.r.sub(c.g)),smoothstep(20,49,c.r),
    smoothstep(.21,.37,span.div(max(c.r,1))),smoothstep(-.11,.07,h),smoothstep(.311,.405,h).oneMinus());
  const amber=smoothstep(45,87,span).mul(smoothstep(.337,.416,h),smoothstep(53,83,c.g),accent);
  const t=dot(c,vec3(.5,.35,.15));
  const tone=(i:number)=>vec3(ramp[i][0],ramp[i][1],ramp[i][2]);
  let shade:Vec3=tone(0);
  for(let i=1;i<stops.length;i++){
    const fraction=clamp(t.sub(stops[i-1]).div(stops[i]-stops[i-1]),0,1);
    shade=shade.add(tone(i).sub(tone(i-1)).mul(fraction));
  }
  mat.colorNode=toLinear(mix(c,shade,w).add(amber.mul(vec3(53,54,37))).div(255).min(1));
  return mat;
}

export function smoke(){
  const mat=new MeshBasicNodeMaterial({transparent:true,depthWrite:false,fog:false});
  const density=uniform(1);
  const n=normalViewGeometry;
  const rim=smoothstep(.12,.86,n.z);
  mat.fragmentNode=vec4(mix(vec3(.65,.77,.84),vec3(1),smoothstep(-.81,.23,n.y)),density.mul(rim,rim));
  return Object.assign(mat,{uniforms:{density}});
}

export function soul(){
  const mat=new MeshBasicNodeMaterial({transparent:true,depthWrite:false,fog:false});
  const tilt=uniform(0),opacity=uniform(0);
  const p=positionGeometry.mul(modelScale),c=cos(tilt),s=sin(tilt);
  const side=select(viewColumns.element(2).x.lessThan(0),-1,1);
  const point=vec3(p.x.mul(c).sub(p.y.mul(s)).mul(side),p.x.mul(s).add(p.y.mul(c)),p.z.mul(side));
  mat.vertexNode=cameraProjectionMatrix.mul(vec4(viewColumns.element(3).xyz.add(point),1));
  const v=varying(positionGeometry);
  const rim=smoothstep(.04,.46,abs(varying(normalGeometry).z));
  let color=mix(vec3(.22,.85,.95),vec3(1,1,.91),smoothstep(-1.3,.46,v.y));
  color=mix(vec3(.016,.23,.32),color,rim);
  const eye=vec2(abs(v.x.add(.12)).sub(.34),v.y.sub(.06));
  color=mix(vec3(.012,.045,.08),color,smoothstep(.21,.26,eye.mul(vec2(1.8,1)).length()));
  color=mix(vec3(1),color,smoothstep(.03,.068,eye.sub(vec2(0,.09)).length()));
  const cheek=eye.sub(vec2(.15,-.32)).mul(vec2(.7,1.2)).length();
  color=mix(color,vec3(1,.41,.42),smoothstep(.04,.16,cheek).oneMinus().mul(.72));
  mat.fragmentNode=vec4(color,opacity.mul(rim.mul(.18).add(.82)));
  return Object.assign(mat,{uniforms:{tilt,opacity}});
}

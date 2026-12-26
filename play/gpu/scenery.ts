import type * as T from 'three';
import type {SkyUniforms} from '../render/scene/lighting.ts';
import type {Point} from '../../packages/core/math.ts';
import {toDisplay,toLinear,type Float} from './tsl.ts';
import {MeshBasicNodeMaterial,BackSide} from '../vendor/three.webgpu.min.js';
import {vec2,vec3,vec4,texture,uniform,float,densityFogFactor,uv,varying,positionGeometry,positionLocal,normalViewGeometry,
  min,max,abs,mix,atan,asin,sin,smoothstep,dot,output,diffuseColor,materialEmissive,materialColor,attribute,
  positionWorld,cameraPosition,exp,select,screenUV,perspectiveDepthToViewZ} from '../vendor/three.tsl.min.js';
import {live,node,type Value} from './materials.ts';

// The WebGL shader mixes the warm fog after its display transfer. Match
// the authored depth falloff when the TSL pipeline works in linear light.
export function atmosphere(fog:T.FogExp2){
  const amount=densityFogFactor(uniform(fog.density).onRenderUpdate(()=>fog.density));
  return blendFog(fog,amount);
}

function blendFog(fog:T.FogExp2,amount:Float){
  const haze=toDisplay(uniform(fog.color));
  const lit=toDisplay(output.rgb.max(0));
  return vec4(toLinear(mix(lit,haze,amount)),output.a);
}

// Share one fog graph across the day cycle and update its uniforms in place.
export function heightFog(fog:T.FogExp2,settings:Value<T.Vector2>){
  const ramp=uniform(settings.value);
  const start=cameraPosition.y.sub(ramp.x).mul(ramp.y);
  const end=positionWorld.y.sub(ramp.x).mul(ramp.y);
  const low=min(start,end),high=max(start,end),span=high.sub(low);
  const attenuate=(y:Float)=>exp(y.max(0).negate());
  const sum=high.min(0).sub(low.min(0)).add(attenuate(low)).sub(attenuate(high));
  const avg=select(span.greaterThan(.001),sum.div(span.max(.001)),attenuate(start));
  const density=uniform(fog.density).onRenderUpdate(()=>fog.density);
  const depth=positionWorld.sub(cameraPosition).length().mul(density,mix(.16,1,avg.clamp(0,1)));
  return blendFog(fog,exp(depth.mul(depth).negate()).oneMinus());
}

export function sky(clouds:T.Texture){
  const mat=new MeshBasicNodeMaterial({side:BackSide,depthWrite:false,fog:false});
  const d=varying(positionGeometry).normalize(),h=d.y.clamp(0,1);
  const light=max(dot(vec3(-41,49,32).normalize(),d),0);
  let col=mix(vec3(1,.845,.61),vec3(.21,.55,.795),smoothstep(-.08,.41,h));
  col=mix(col,vec3(.062,.284,.564),smoothstep(.25,1,h));
  const cloud=texture(clouds,vec2(atan(d.z,d.x).mul(.159154943).add(.5),asin(h).mul(.94)));
  col=mix(col,cloud.rgb,cloud.a.mul(smoothstep(.055,.22,h),smoothstep(.82,.98,h).oneMinus()));
  const flare=light.pow(5).mul(.28).add(light.pow(42).mul(.47),smoothstep(.994,.996,light).mul(1.4));
  mat.fragmentNode=vec4(col.add(vec3(1,.83,.52).mul(flare)),1);
  return Object.assign(mat,{uniforms:{clouds:{value:clouds}}});
}

export function presetSky(mat:T.Material,u:SkyUniforms,clouds:T.Texture){
  if(!(mat instanceof MeshBasicNodeMaterial))throw Error('天空材质与当前渲染器不匹配');
  const d=varying(positionGeometry).normalize(),h=d.y.clamp(0,1);
  const horizon=uniform(u.horizon.value).rgb,zenith=uniform(u.zenith.value).rgb;
  const sun=uniform(u.sunTint.value).rgb,facing=dot(uniform(u.sunDir.value),d).max(0);
  const night=smoothstep(.035,.28,dot(horizon,vec3(.21,.72,.07))).oneMinus();
  const mid=mix(zenith,horizon.mul(vec3(.38,.74,1)),.33);
  let col=mix(horizon,mid,smoothstep(-.045,.33,h));
  col=mix(col,zenith,smoothstep(.15,.91,h));
  const p=d.mul(91),seed=p.floor().mul(vec3(.1031,.1030,.0973)).fract();
  const cell=seed.add(dot(seed,seed.yxz.add(33.33)));
  const sparkle=cell.x.add(cell.y).mul(cell.z).fract();
  const stars=smoothstep(.855,1,sparkle).mul(smoothstep(.025,.15,p.fract().sub(.5).length()).oneMinus());
  col=col.add(vec3(.66,.79,1).mul(stars,night,smoothstep(.08,.53,h)));
  const cloud=texture(clouds,vec2(atan(d.z,d.x).mul(.159154943).add(.5),asin(h).mul(.94)));
  const weight=live(u.cloudOpacity).mul(cloud.a,smoothstep(.055,.22,h),smoothstep(.82,.98,h).oneMinus());
  const lit=mix(horizon,sun,.38).add(zenith.mul(.14));
  const tint=mix(lit,mix(horizon,zenith,.18).mul(1.6),night);
  col=mix(col,cloud.rgb.mul(tint),weight);
  const disc=smoothstep(.99875,.9991,facing).mul(night.add(1.6));
  const halo=facing.pow(6).mul(.24).add(facing.pow(50).mul(.58));
  const flare=sun.mul(halo.add(disc),live(u.sunlight),weight.mul(.76).oneMinus());
  mat.fragmentNode=vec4(col.add(flare),1);
}

export function mirror(reflection:T.Texture){
  const mat=new MeshBasicNodeMaterial({fog:false});
  const p=uv(),room=texture(reflection,p.oneMinus());
  const edge=min(p,p.oneMinus());
  const bevel=smoothstep(.001,.013,min(edge.x,edge.y)).oneMinus();
  const glint=abs(p.x.sub(p.y.mul(.52)).add(.29));
  const streak=smoothstep(.025,.037,glint).oneMinus().mul(.045);
  const silver=vec3(.66,.86,.98).mul(bevel.mul(.16).add(.009,streak));
  mat.fragmentNode=vec4(room.rgb.mul(vec3(1.55,1.60,1.66)).add(silver),1);
  return mat;
}

export function showroom<M extends T.Material>(base:M){
  const mat=node(base);
  mat.emissiveNode=materialEmissive.add(diffuseColor.rgb.mul(.24));
  return mat;
}

export function leaves<M extends T.Material>(base:M){
  const mat=node(base);
  mat.normalNode=normalViewGeometry;
  return mat;
}

export function paintedTree<M extends T.Material>(base:M){
  const mat=node(base),tint=attribute('treeTint','vec4'),dye=attribute('treeDye','vec4');
  const original=attribute('color','vec3').mul(tint.rgb);
  const tone=dot(original,vec3(.2126,.7152,.0722)).div(tint.a);
  const painted=dye.rgb.mul(tone.mul(.86).add(.14).clamp(.08,1.75));
  // Apply the clamp before interpolation, as in the baked vertex colours.
  mat.vertexColors=false;
  mat.colorNode=materialColor.mul(vec4(varying(mix(original,painted,dye.a)),1));
  return mat;
}

export function grass<M extends T.Material>(base:M,clock:Value){
  const mat=leaves(base);
  // positionLocal already includes the instance transform on the node path.
  const p=positionLocal.xz,t=live(clock);
  const wave=sin(dot(p,vec2(.54,.26)).sub(t.mul(1.65)));
  const gust=sin(p.x.mul(.93).sub(p.y.mul(.44),t.mul(1.13)));
  const wind=wave.mul(.33).add(.6,gust.mul(.25));
  const swing=vec3(.32,0,.13).mul(wind,max(0,positionGeometry.y).pow(2));
  mat.positionNode=positionLocal.add(swing);
  return mat;
}

// Keep the original cabin's hand-tuned window and lamplight bounce without
// extra local lights in the main sun/shadow pass.
export function cabin<M extends T.Material>(base:M,door:Point){
  const mat=node(base);
  const local=positionGeometry.sub(vec3(door.x-96,0,door.y-64));
  const p=vec3(local.x.negate(),local.y,abs(local.z));
  const room=smoothstep(0,.42,p.x).mul(smoothstep(13.43,14,p.x).oneMinus(),
    smoothstep(5.62,6,p.z).oneMinus(),smoothstep(3.15,4.72,p.y).oneMinus());
  const floor=smoothstep(.27,.88,p.y).oneMinus();
  const trim=smoothstep(.09,.6,min(abs(p.z.sub(5.64)),abs(abs(p.x.sub(7)).sub(6.45)))).oneMinus();
  const lamp=p.sub(vec3(.96,2.11,1.83));
  const flame=dot(lamp,lamp).mul(6).add(1).reciprocal();
  const opening=vec2(abs(local.z.add(p.x.mul(.26))),p.y.add(p.x.mul(.64)));
  const sky=smoothstep(.98,1.88,opening.x).oneMinus().mul(smoothstep(1.96,3.22,opening.y).oneMinus());
  const spill=smoothstep(.34,1.21,abs(opening.x.sub(3.25))).oneMinus()
    .mul(smoothstep(.49,1.01,abs(opening.y.sub(1.72))).oneMinus());
  const shade=vec3(.68,.62,.62).mul(trim.mul(floor,.56).oneMinus());
  const bounce=sky.add(spill).mul(vec3(1.85,1.42,.83)).add(flame.mul(vec3(2.87,1.41,.54)));
  const lit=output.rgb.mul(mix(vec3(1),shade.add(bounce),room)).add(room.mul(flame,flame,vec3(.18,.064,.013)));
  mat.outputNode=vec4(lit,output.a);
  return mat;
}

// Match the WebGL title lens in linear space, before the display transform.
export function coverLens(target:T.RenderTarget,params:T.Vector4,sun:T.Vector3){
  const mat=new MeshBasicNodeMaterial({depthTest:false,depthWrite:false,fog:false});
  const p=uniform(params);
  const z=perspectiveDepthToViewZ(texture(target.depthTexture!,screenUV).x,p.x,p.y).negate();
  const nearBlur=smoothstep(max(1.9,p.z.mul(.26)),max(5,p.z.mul(.55)),p.z.sub(z));
  const blur=smoothstep(2.6,11,z.sub(p.z)).add(nearBlur.mul(1.2));
  const light=uniform(sun);
  const delta=vec2(screenUV.x,screenUV.y.oneMinus()).sub(light.xy).mul(vec2(light.z,1));
  const color=texture(target.texture,screenUV).level(blur.mul(p.w).add(.10)).rgb;
  const glow=texture(target.texture,screenUV).level(float(4.3)).rgb;
  const film=color.add(glow.sub(.54).max(0).mul(.20)).max(0).pow(1.18)
    .mul(vec3(1.31,1.29,1.36)).add(vec3(.004,.007,.012))
    .add(vec3(.34,.18,.062).mul(exp(dot(delta,delta).mul(-9))));
  const high=film.sub(.6).max(0);
  mat.fragmentNode=vec4(film.min(.6).add(high.mul(.43).div(high.add(.43))),1);
  return mat;
}

import type * as T from 'three';
import type {SkyUniforms} from '../render/scene/lighting.ts';
import type {Float,Vec2,Vec3} from './tsl.ts';
// World-space coordinates match ground-mesh.ts and the collision bed. Keep the
// shore mask, level of the ford and the last three player wakes shared.
import {vec2,vec3,vec4,texture,uv,attribute,vertexColor,positionGeometry,
  positionWorld,cameraPosition,normalViewGeometry,normalWorldGeometry,normalFlat,uniform,
  max,step,abs,mix,sin,smoothstep,dot,output,reflect,exp,float,Fn,If} from '../vendor/three.tsl.min.js';
import {live,node,type Value} from './materials.ts';

interface Shore {
  grain:Value<T.Texture>;shore:Value<T.Texture>;shoreRect:Value<T.Vector3>;riverTime:Value;
}
export interface Water extends Shore {shallow:Value<T.Vector2>}
const smoothBand=(lo:number,hi:number,x:Float)=>smoothstep(lo,hi,x).oneMinus();
const noise=(tex:T.Texture,p:Vec2)=>texture(tex,p).rgb;

export function ground<M extends T.Material>(base:M,water:Shore){
  const mat=node(base);
  mat.vertexColors=false;
  const {grain,shore,shoreRect,riverTime}=water;
  const p=positionGeometry.xz,y=positionGeometry.y.negate();
  const a=noise(grain.value,p.mul(.084));
  const b=noise(grain.value,vec2(p.x.mul(.38).sub(p.y.mul(.12)),p.x.mul(.12).add(p.y.mul(.38))));
  const grit=noise(grain.value,p.mul(.83));
  const d=abs(attribute('trail','vec2').x.sub(.94,a.r.sub(.5).mul(.16),a.g.sub(.5).mul(.068)));
  const dust=smoothstep(.2,.59,a.r).mul(b.r.mul(.58).add(.6));
  const rut=smoothBand(.035,.265,d).mul(.19).add(smoothBand(0,.035,abs(d.sub(.107))).mul(.09)).mul(dust);
  const small=smoothstep(.61,.8,grit.g).mul(smoothstep(.46,.66,b.r));
  const light=dot(vec4(a.rg,b.g,grit.b).sub(.5),vec4(.44,.32,.32,.16)).add(1);
  const path=vertexColor().rgb.mul(light,small.mul(.39).add(rut).oneMinus())
    .add(vec3(.15,.1,.07).mul(smoothstep(.68,.74,b.b),smoothstep(.41,.64,a.g)));

  // Match the GLSL dry path. All three water contributions are exactly
  // neutral above the soak line. Keep their texture reads inside the branch.
  const rect=uniform(shoreRect.value),phase=vec2(.013,.028).mul(live(riverTime));
  mat.colorNode=Fn(()=>{
    const color=path.toVar();
    If(y.greaterThan(.35),()=>{
      const pool=smoothstep(.47,1.45,y.add(a.r.sub(.5).mul(.34),b.g.sub(.5).mul(.18)));
      const ao=texture(shore.value,p.add(vec2(96,64)).sub(vec2(rect.x,0)).div(rect.yz)).r;
      const u=texture(grain.value,p.mul(.195).add(phase)).g;
      const v=texture(grain.value,p.mul(.137).sub(phase.yx).add(vec2(u.mul(.064),0))).g;
      const focus=smoothBand(.018,.069,abs(u.add(v.mul(.8)).sub(.9)));
      const soak=smoothstep(.35,.69,y);
      const tint=mix(vec3(1),vec3(.147,.63,.8),pool).mul(v.sub(.5).mul(.31).add(.88));
      color.assign(color.mul(mix(vec3(1),tint,soak))
        .add(vec3(.063,.092,.075).mul(focus,smoothstep(.64,.84,y))).mul(ao.mul(.6,soak).oneMinus()));
    });
    return color;
  })();
  return mat;
}

export function cobbles<M extends T.Material>(base:M,grain:T.Texture){
  const mat=node(base);
  mat.vertexColors=false;
  const p=positionGeometry;
  const uv=vec2(p.x.add(p.z.mul(.46)),p.y.add(p.z.mul(.36)).sub(p.x.mul(.07)));
  const rock=noise(grain,uv.mul(vec2(.44,.82)));
  const fault=p.y.add(p.x.mul(.18),rock.r.mul(.103),rock.g.mul(.023)).sub(p.z.mul(.09));
  const vein=abs(fault.mul(3.3).fract().sub(.5));
  const strata=smoothBand(.009,.055,vein).mul(smoothstep(.43,.68,rock.r));
  const value=dot(rock.sub(.5),vec3(.45,.23,.12)).add(.996);
  const wet=smoothBand(-.69,-.61,p.y.add(rock.r.sub(.5).mul(.036)));
  const stone=vertexColor().rgb.mul(value).add(vec3(.17,.135,.09).mul(strata))
    .mul(mix(vec3(1),vec3(.5,.61,.69),wet));
  mat.colorNode=mix(stone,vec3(.043,.186,.174),smoothstep(.70,1.5,p.y.negate()).mul(.53));
  mat.normalNode=mix(normalViewGeometry,normalFlat,.19).add(rock.gbr.mul(vec3(.035,.045,.035))).normalize();
  return mat;
}

export function current<M extends T.Material>(base:M,water:Water,wakes:T.Vector3[],feet:Value<T.Vector2>){
  const mat=node(base);
  const t=live(water.riverTime),rect=uniform(water.shoreRect.value),shallow=uniform(water.shallow.value);
  const point=positionWorld.xz.add(vec2(96,64)),p=vec2(uv().x,point.y);
  const eye=cameraPosition.sub(positionWorld).normalize();
  const ford=smoothBand(0,4,abs(p.y.sub(shallow.x)).sub(shallow.y));
  const depth=max(0,ford.mul(-.74).add(1.56).mul(smoothBand(5.4,8,abs(p.x))).sub(.7));
  const coords=point.sub(vec2(rect.x,0)).div(rect.yz);
  const drift=vec2(p.x,p.y.sub(t.mul(.46)));
  const a=noise(water.grain.value,drift.mul(vec2(.098,.064)));
  const b=noise(water.grain.value,p.mul(vec2(.056,.145)).add(t.mul(vec2(.008,-.042)),a.rg.mul(.065)));
  let slope=a.rg.sub(.5).mul(.28).add(b.gr.sub(.5).mul(.23));
  const swash=texture(water.shore.value,coords.sub(slope.mul(.0016))).g;
  const wave=sin(dot(drift,vec2(5.2,1.4)).add(a.r.mul(5.7),b.r.mul(1.8)));
  slope=slope.add(vec2(wave.mul(.012),0));
  let foam:Float=float(0);
  const boots=uniform(feet.value);
  for(const source of wakes){
    const wake=uniform(source),age=t.sub(wake.z);
    const delta=point.sub(mix(wake.xy,boots,.82)),d=delta.length();
    const band=d.sub(.2,age.mul(2.2)).add(slope.x.mul(.14));
    const pulse=exp(abs(band).mul(-10)).mul(smoothBand(.33,1.1,age),step(0,age));
    slope=slope.add(delta.div(max(.1,d)).mul(pulse,.32,sin(band.mul(23))));
    foam=foam.add(pulse.mul(b.g.mul(.66).add(.27)));
  }
  const fresnel=dot(eye,normalWorldGeometry).clamp(0,1).oneMinus().pow(3);
  const deep=smoothstep(.015,.88,depth.add(a.r.sub(.5).mul(.23),b.g.sub(.5).mul(.14)));
  const travel=deep.mul(.71).add(.13,a.r.sub(.5).mul(.13)).sub(swash.mul(.22)).clamp(0,1);
  const light=dot(vec2(a.r,b.r).sub(.5),vec2(.27,.22)).add(.96,wave.mul(.029));
  mat.colorNode=mix(vec3(.086,.515,.606),vec3(.006,.239,.39),travel).mul(light);
  const alpha=deep.mul(.375).add(.305,fresnel.mul(.24)).sub(swash.mul(.115)).clamp(.17,.95);
  const refl=reflect(eye.negate(),normalWorldGeometry.add(vec3(slope.x,0,slope.y)).normalize());
  const cap=abs(slope.y.add(slope.x.mul(.37))).add(wave.mul(.021));
  const glitter=smoothstep(.096,.165,cap).mul(fresnel.mul(.59).add(.24))
    .add(smoothstep(.60,.71,b.g).mul(.18,smoothstep(.45,.59,a.g)));
  const contact=smoothBand(.008,.15,abs(swash.sub(.43).add(a.g.sub(.5).mul(.33))));
  const rim=smoothBand(.01,.075,depth.add(a.g.sub(.5).mul(.126))).mul(smoothstep(.3,.67,b.r));
  const flow=contact.mul(.29,smoothstep(.35,.65,b.g)).add(rim.mul(.24),foam.mul(.66),glitter).clamp(0,.86);
  mat.opacityNode=mix(alpha,.96,flow);
  function surface(sky:Vec3,dir:Vec3,sun:Vec3,foamColor:Vec3){
    const horizon=mix(vec3(.106,.178,.149),sky,smoothstep(.015,.52,refl.y));
    const shine=max(0,dot(refl,dir)).pow(128);
    const water=mix(output.rgb,horizon,fresnel.mul(.31).add(.045));
    return vec4(mix(water,foamColor,flow).add(sun.mul(shine,.61)),output.a);
  }
  const white=vec3(.76,.955,.935);
  mat.outputNode=surface(vec3(.44,.695,.836),vec3(-41,49,32).normalize(),vec3(1,.874,.621),white);
  const setLighting=(u:SkyUniforms)=>{
    const strength=live(u.sunlight),horizon=uniform(u.horizon.value);
    mat.outputNode=surface(mix(horizon,uniform(u.zenith.value),.58),uniform(u.sunDir.value),
      uniform(u.sunTint.value).mul(strength),mix(horizon,white,strength.min(1)));
    mat.needsUpdate=true;
  };
  return Object.assign(mat,{setLighting});
}

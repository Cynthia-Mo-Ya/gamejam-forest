import type * as T from 'three';
import type {Float,Vec3,Vec4} from './tsl.ts';
// All three rocks share the valley noise texture. Cliffs sample in world
// space. The rolling rock needs its own object-space seams to turn with it.
import {vec2,vec3,vec4,texture,positionWorld,positionView,positionGeometry,attribute,
  normalFlat,normalViewGeometry,modelPosition,vertexColor,materialColor,
  min,max,abs,sign,dot,mix,smoothstep,select} from '../vendor/three.tsl.min.js';
import {node} from './materials.ts';

const fade=(lo:number,hi:number|Float,x:Float)=>smoothstep(lo,hi,x).oneMinus();
const stain=(tex:Vec4,a:number,b:number,c:number)=>dot(tex.rgb.sub(.5),vec3(a,b,c));

export function sandstone<M extends T.Material>(base:M,grain:T.Texture){
  const mat=node(base),p=positionWorld;
  const plane=vec2(p.x.add(p.z.mul(.73)),p.y.add(p.x.mul(.22)).sub(p.z.mul(.13)));
  const swale=texture(grain,plane.mul(.041));
  const wash=texture(grain,plane.mul(vec2(.065,.193)).add(swale.rg.mul(.21)));
  const fleck=texture(grain,plane.mul(.36).add(p.xz.mul(.084)));
  const line=wash.r.add(swale.r.mul(.57),wash.g.mul(.06));
  const fault=fade(.001,.018,abs(line.sub(.78)));
  const scratch=smoothstep(.52,.72,swale.g).mul(fault);
  const value=dot(vec4(swale.r,wash.g,fleck.gb).sub(.5),vec4(.58,.38,.34,.12))
    .add(1,smoothstep(.79,.805,line).mul(.14)).sub(scratch.mul(.41));
  const tint=mix(vec3(.80,.64,.59),vec3(1.1,1.06,1),smoothstep(.28,.65,swale.g));
  mat.colorNode=materialColor.rgb.mul(tint,value,smoothstep(-.1,2.3,p.y).mul(.38).add(.62));
  const relief=vec3(wash.g,fleck.g,swale.b).sub(.5).mul(vec3(.024,.12,.03));
  mat.normalNode=mix(normalViewGeometry,normalFlat,.4).add(relief).normalize();
  return mat;
}

export function granite<M extends T.Material>(base:M,grain:T.Texture){
  const mat=node(base),p=positionGeometry,beds=attribute('geology','vec3');
  mat.vertexColors=false;
  const weight=p.mul(p).div(dot(p,p));
  const stone=texture(grain,p.zy.mul(.93)).mul(weight.x).add(
    texture(grain,p.xz.mul(.93)).mul(weight.y),texture(grain,p.xy.mul(.93)).mul(weight.z));
  const speck=texture(grain,p.xy.add(p.z.mul(vec2(-.74,.62))).mul(1.94));
  const strata=beds.x.add(stain(stone,.12,.072,0));
  const crack=beds.y.add(stain(stone,0,.13,.027));
  const edge=max(.002,strata.fwidth().mul(.75));
  const split=fade(.002,edge.add(.009),abs(crack)).mul(smoothstep(-.62,.06,strata));
  const groove=fade(.001,edge.add(.011),abs(strata.add(.17))).mul(smoothstep(.25,.6,stone.r));
  const vein=fade(.004,edge.add(.015),abs(strata.sub(.137).add(stone.r.sub(.5).mul(.065))))
    .add(fade(.001,edge.add(.006),abs(strata.sub(.085))).mul(.6)).mul(smoothstep(.34,.61,stone.g));
  const patch=beds.z.add(stain(stone,.59,.47,.14),speck.g.sub(.5).mul(.15));
  const blur=patch.fwidth().mul(.55).add(.048);
  const moss=smoothstep(blur.negate().add(.575),blur.add(.575),patch);
  const lichen=smoothstep(.65,.72,speck.r.add(stone.b.sub(.5).mul(.24))).mul(smoothstep(.37,.58,stone.g));
  const light=stain(stone,.71,.47,.24).add(.99,speck.b.sub(.5).mul(.15));
  let rgb=vertexColor().rgb.mul(light,mix(vec3(.71,.81,.94),vec3(1.14,1.025,.92),smoothstep(.29,.65,stone.r)));
  rgb=rgb.mul(smoothstep(-.19,-.15,strata).mul(.1).add(.9));
  rgb=mix(rgb,vec3(.69,.58,.43),vein.mul(.56)).mul(max(split,groove).mul(.52).oneMinus());
  rgb=mix(rgb,vec3(.48,.42,.19),lichen.mul(.76)).mul(smoothstep(.42,.57,patch).mul(.3).oneMinus());
  const cushion=mix(vec3(.043,.067,.022),vec3(.28,.37,.084),smoothstep(.39,.93,patch.add(stone.g.sub(.5).mul(.74))));
  const stoneY=positionWorld.y.sub(modelPosition.y);
  mat.colorNode=mix(rgb,cushion.mul(speck.b.mul(.68).add(.66)),moss)
    .mul(smoothstep(-.76,-.5,stoneY).mul(.54).add(.46));
  const relief=stone.g.mul(.004).add(speck.b.mul(.001),smoothstep(.44,.76,patch).mul(.004))
    .sub(smoothstep(0,.035,min(abs(crack),abs(strata.add(.17))).negate().add(.035)).mul(.002));
  const dx=positionView.dFdx(),dy=positionView.dFdy(),n=normalViewGeometry;
  const u=dy.cross(n),v=n.cross(dx),area=dot(dx,u);
  const slope=u.mul(relief.dFdx()).add(v.mul(relief.dFdy()));
  mat.normalNode=n.sub(slope.mul(sign(area)).div(max(abs(area),1e-8))).normalize();
  return mat;
}

export function cave<M extends T.Material>(base:M,grain:T.Texture){
  const mat=node(base),p=positionGeometry,kind=attribute('finish','float');
  mat.vertexColors=false;
  const plane=vec2(p.x.add(p.z.mul(.73)),p.y.add(p.x.mul(.16)).sub(p.z.mul(.09)));
  const worn=texture(grain,plane.mul(vec2(.13,.29)).add(p.xz.mul(.08)));
  const flake=texture(grain,plane.mul(.69).add(p.xz.mul(.26)));
  const bounce=fade(-2.4,4.9,p.z).mul(fade(2.9,4.68,abs(p.x)));
  const chamber=bounce.mul(smoothstep(-4.8,-2.7,p.z),fade(3,4.4,p.y));
  const depth=chamber.mul(worn.g.mul(.12).add(.94));
  const glow=(center:Vec3,power:number)=>{
    const ray=p.sub(center);
    return dot(ray,ray).mul(power).add(1).reciprocal();
  };
  const amber=glow(vec3(1.22,.37,-1.78),5).add(glow(vec3(-1.57,.27,-1.34),6));
  const wood=texture(grain,vec2(p.x.mul(.27),p.y.mul(2.8).add(worn.r.mul(.37)))).g;
  const layer=dot(p,vec3(.18,.84,-.068)).add(worn.r.mul(.77),flake.g.mul(.052)).fract();
  const seam=fade(.005,.042,abs(layer.sub(.42)));
  const tone=dot(vec4(worn.rg,flake.gb).sub(.5),vec4(.61,.37,.31,.1));
  const tint=mix(vec3(.91,.78,.7),vec3(1.05,1,.97),smoothstep(.34,.73,worn.g));
  const rock=tint.mul(tone.add(1,smoothstep(.48,.505,layer).mul(.12)).sub(seam.mul(.27)));
  const bark=vec3(wood.mul(.88).add(.55,flake.b.mul(.12)));
  const earth=vec3(flake.g.mul(.48).add(.76,worn.r.sub(.5).mul(.24)));
  const pigment=vertexColor().rgb.mul(select(kind.greaterThan(1.5),bark,
    select(kind.greaterThan(.5),rock,select(kind.greaterThan(.1),earth,vec3(1)))));
  const shade=pigment.mul(mix(vec3(1),vec3(.085,.19,.42),depth.mul(1.21).clamp(0,1)));
  const h=p.y.sub(1.48).mul(1.29);
  const u=p.x.sub(h.mul(.33),h.mul(h,.11)).add(flake.b.sub(.5).mul(.067));
  const scar=u.div(.304).add(.5).floor();
  const v=h.add(scar.mul(.18),worn.r.sub(.5).mul(.05));
  const inset=v.mul(v).add(abs(scar).mul(.14)).oneMinus().mul(.074).sub(abs(u.sub(scar.mul(.304))));
  const mark=kind.greaterThan(.5).and(p.z.lessThan(-1.95)).and(abs(p.x).lessThan(1.23))
    .and(abs(scar).lessThan(1.5)).and(inset.greaterThan(0));
  const gouge=mix(vec3(.011,.006,.004),vec3(.28,.13,.057).mul(flake.g.add(.47)),smoothstep(.008,.019,inset));
  const solid=kind.greaterThan(-.5);
  mat.colorNode=select(solid,select(mark,gouge,shade),pigment);
  const light=vec3(.004,.007,.013).mul(depth).add(pigment.mul(.019),vec3(.30,.084,.009).mul(amber,chamber));
  mat.emissiveNode=select(solid,light,pigment.mul(.66));
  return mat;
}

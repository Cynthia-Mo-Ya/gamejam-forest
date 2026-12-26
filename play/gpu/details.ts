import type * as T from 'three';
import {toLinear,materialScars,mappedColor} from './tsl.ts';
import {MeshBasicNodeMaterial,DoubleSide,AdditiveBlending} from '../vendor/three.webgpu.min.js';
import {vec2,vec3,vec4,attribute,positionGeometry,uv,texture,frontFacing,uniform,
  cos,modelViewMatrix,cameraProjectionMatrix,viewportSize,
  materialColor,normalView,positionViewDirection,output,diffuseColor,vertexColor,
  min,max,abs,mix,sin,dot,select,smoothstep,Fn,Loop,If,Break} from '../vendor/three.tsl.min.js';
import {node,live,type Value} from './materials.ts';

// One view-facing quad per lamp, matching the WebGL den's additive glow.
export function denGlow(){
  const mat=new MeshBasicNodeMaterial({transparent:true,blending:AdditiveBlending,depthWrite:false,fog:false});
  const offset=uv().mul(attribute('size','float'),.5);
  const center=modelViewMatrix.mul(vec4(positionGeometry,1));
  mat.vertexNode=cameraProjectionMatrix.mul(center.add(vec4(offset,.065,0)));
  const fade=uv().length().oneMinus().max(0).pow(3);
  mat.fragmentNode=vec4(toLinear(vec3(1,.53,.13)),fade.mul(.62));
  return mat;
}

// Keep the arc depth-tested but bring its endpoint in front of tall grass.
export function throwDots(uniforms:{size:Value;tint:Value<T.Color>}){
  const mat=new MeshBasicNodeMaterial({transparent:true,depthWrite:false,fog:false});
  const point=attribute('guideCenter','vec4'),end=point.w;
  const clip=cameraProjectionMatrix.mul(modelViewMatrix.mul(vec4(point.xyz,1)));
  const size=end.mul(19).add(8).mul(live(uniforms.size));
  const offset=positionGeometry.xy.mul(2,clip.w,size).div(viewportSize);
  mat.vertexNode=vec4(clip.xy.add(offset),clip.z.mul(end.oneMinus()),clip.w);
  const r=uv().mul(2).sub(1).length(),aa=r.fwidth().max(.04);
  const shape=select(end.greaterThan(.5),min(abs(r.sub(.72)).sub(.12),r.sub(.18)),r.sub(.62));
  const edge=smoothstep(aa.negate(),aa,shape.sub(.19)).oneMinus();
  const color=mix(uniform(uniforms.tint.value).onRenderUpdate(()=>uniforms.tint.value),vec3(.105,.044,.01),smoothstep(aa.negate(),aa,shape));
  mat.fragmentNode=vec4(color,edge);
  return mat;
}

export function contactShadow<M extends T.Material>(base:M){
  const mat=node(base);
  mat.maskNode=uv().sub(.5).length().lessThanEqual(.5);
  return mat;
}

// Match the WebGL route in metre-based ribbon coordinates. Every fourth
// dash is an arrow. Fade near the actor and where the computed route ends.
export function guide(uniforms:{offset:Value;end:Value}){
  const mat=new MeshBasicNodeMaterial({transparent:true,depthWrite:false,side:DoubleSide,fog:false});
  const path=uv(),d=path.y,end=live(uniforms.end);
  const phase=d.sub(live(uniforms.offset)).div(1.28);
  const x=abs(path.x),y=phase.fract().sub(.5).mul(1.28);
  const arrow=phase.div(4).fract().mul(4).floor().equal(2);
  const dash=vec2(x,abs(y).sub(.275).max(0)).length().sub(.102);
  const p=vec2(x,y.sub(.18)),v=vec2(.245,-.35);
  const tip=p.sub(v.mul(dot(p,v).div(dot(v,v)).clamp(0,1))).length().sub(.092);
  const edge=select(arrow,tip,dash),aa=edge.fwidth().clamp(.003,.075);
  const ink=smoothstep(aa.negate().add(.027),aa.add(.027),edge).oneMinus();
  const fade=smoothstep(.63,1.25,d).mul(smoothstep(end.sub(.55),end,d).oneMinus());
  const glow=cos(phase.mul(1.5708)).mul(.5).add(.5);
  const fill=select(arrow,vec3(1,.995,.84),mix(vec3(.22,.91,.85),vec3(.86,1,.95),glow));
  const tint=mix(fill,vec3(.026,.28,.26),smoothstep(aa.negate(),aa,edge));
  mat.fragmentNode=vec4(toLinear(tint),ink.mul(fade,.95));
  return mat;
}

export function paper(base:T.MeshStandardMaterial,grain:T.Texture,pointer:T.Texture<{width:number}>,pin:T.Vector4,width:number,height:number){
  const mat=node(base),p=uv(),mark=uniform(pin);
  const offset=vec2(p.x,p.y.oneMinus()).mul(vec2(width,height)).sub(mark.xy);
  const ink=vec2(dot(mark.zw,offset),mark.z.mul(offset.y).sub(mark.w.mul(offset.x)));
  const arrow=texture(pointer,ink.mul(vec2(1,-1)).div(pointer.image.width).add(.5));
  const page=select(frontFacing,mix(materialColor.rgb,arrow.rgb,arrow.a),vec3(.8,.52,.235));
  const pulp=texture(grain,p.mul(vec2(1.6,1))).rgb.sub(.5);
  if(!base.normalMap)throw Error('地图缺少纸纹贴图');
  const fibre=texture(base.normalMap,p.mul(vec2(base.normalMap.repeat))).a.sub(.5);
  mat.colorNode=vec4(page.mul(dot(pulp,vec3(.18,.32,.25)).add(1,fibre.mul(.52))),mappedColor.a);
  const facing=dot(normalView,positionViewDirection).clamp(0,1);
  const bounce=vec3(.5,.475,.435).mul(facing.mul(.35).add(.65));
  mat.outputNode=vec4(output.rgb.mul(.49).add(diffuseColor.rgb.mul(bounce)),output.a);
  return mat;
}

function cutNodes(){
  // In a shadow pass the renderer substitutes its depth material. The
  // marks still live on the trunk's own material in both passes.
  const scars=materialScars();
  const cut=Fn(()=>{
    const value=vec4(materialColor.rgb.mul(vertexColor().rgb),0).toVar();
    Loop(12,({i})=>{
      const scar=scars.element(i);
      If(scar.w.lessThanEqual(0),()=>{Break()});
      const d=positionGeometry.sub(scar.xyz);
      const across=dot(d.xz,vec2(scar.z,scar.x.negate()).add(.0001).normalize());
      const y=d.y.add(across.mul(.14),sin(across.mul(53)).mul(.005));
      const inset=scar.w.mul(.14).add(.155).sub(d.xz.length()).mul(scar.w.mul(.18).add(.23)).sub(abs(y));
      If(inset.greaterThan(-.012),()=>{
        const sap=mix(vec3(.54,.18,.042),vec3(1,.72,.26),smoothstep(0,.063,abs(y)))
          .mul(sin(y.mul(215).add(across.mul(31))).mul(.07).add(.91));
        value.assign(vec4(select(inset.lessThan(0),vec3(.165,.04,.01),sap),.09));
        Break();
      });
    });
    return value;
  })();
  return {colorNode:cut.rgb,emissiveNode:cut.rgb.mul(cut.a)};
}

// A reference node remembers its last mesh. Share the graph only within
// this renderer, resolving the twelve marks separately for each trunk.
export function createNotch(){
  let cuts:ReturnType<typeof cutNodes>|undefined;
  return (base:T.Material,marks:T.Vector4[])=>{
    const mat=node(base);
    mat.vertexColors=false;
    mat.userData.scars=marks;
    return Object.assign(mat,cuts??=cutNodes());
  };
}

// Keep fabric coordinates in the rest pose. The shader clips at the same
// waistband and cuff used by the three precomputed skin masks.
export function jeans<M extends T.Material>(base:M,id:number,{waist,cuff,edge,fade}:{waist:number;cuff:number;edge:number;fade:number}){
  const mat=node(base);
  const cloth=attribute('cutPoint','vec3'),u=abs(cloth.x),y=cloth.y;
  const top=cloth.z.mul(cloth.z,-.12).add(waist).sub(y),bottom=y.sub(cuff);
  mat.maskNode=min(top,bottom).greaterThanEqual(0);
  const grit=cloth.x.mul(.9).add(cloth.z.mul(.74)),twill=grit.mul(165).add(y.mul(223));
  const thread=sin(twill.mul(6.283)).mul(.105).add(sin(y.mul(1557)).mul(.05))
    .mul(smoothstep(.18,.79,twill.fwidth()).oneMinus());
  const aa=max(.001,y.fwidth().mul(.7)),dye=materialColor.rgb;
  const worn=smoothstep(.115,.365,cloth.z.negate()).mul(sin(u.mul(23).sub(1.5)).mul(.23)
    .add(.65,sin(grit.mul(127)).mul(.08)));
  let color=dye.mul(thread.add(.92,worn.mul(.49),sin(y.mul(421).add(sin(grit.mul(8)).mul(22))).mul(.035)));
  const band=id===2?.091:.057;
  color=select(top.lessThan(band),select(abs(u.sub(.18)).lessThan(.013),dye.mul(1.38),color.mul(.67)),color);
  color=select(bottom.lessThan(edge),dye.mul(fade,thread.add(1)),color);
  let seam=min(abs(bottom.sub(edge)),min(abs(top.sub(.009)),abs(top.sub(band))));
  const back=abs(top.sub(band,.048).add(u.mul(.16)));
  const rear=cloth.z.lessThan(-.19).and(y.greaterThan(.616)).and(top.greaterThan(band));
  let detail=color.mul(smoothstep(0,.018,min(u,back)).mul(.3).add(.7));
  let line=min(seam,min(back,abs(u.sub(.005))));
  if(id===2){
    const q=vec2(u.sub(.148),y.sub(.838));
    const pocket=max(abs(q.x).sub(.084),max(q.y.sub(.088),q.y.negate().sub(.083).add(abs(q.x).mul(.36))));
    detail=select(pocket.lessThan(0),dye.mul(thread.add(1.17)),detail);
    line=min(line,abs(pocket));
  }
  color=select(rear,detail,color);
  seam=select(rear,line,seam);
  const w=min(.0014,seam.fwidth().mul(.65)).max(.00001);
  const stitch=smoothstep(w,w.add(min(aa,w.add(.0001))),seam).oneMinus();
  mat.colorNode=mix(color,vec3(.58,.36,.14),stitch.mul(min(.77,aa.reciprocal().mul(.0035))));
  return mat;
}

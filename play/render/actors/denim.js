import {effects} from '../../gpu/effects.ts';
import {repelSkill,actionJeans,denimPose} from '../../../packages/gameplay/denim-action.ts';
import * as T from '../../vendor/three.module.min.js';
import {disableSkinCulling,copyBodyIndex} from './copy-skin.ts';

// Coordinates in Doudou's bind pose (metres). The same surface and original
// four skin weights per vertex are used for the wearer and the shop samples.
// Keep the saved IDs for workwear, flared jeans and gathered bloomers.
const cuts={
  2:{dye:0x172f50,hip:1.047,waist:1.118,cuff:.22,edge:.024,fade:1.38},
  3:{dye:0x5489ae,hip:1.019,waist:1.06,cuff:.111,edge:.017,fade:1.27},
  4:{dye:0x43415d,hip:1.036,waist:1.045,cuff:.326,edge:.037,fade:.67}
};
const levels=Object.keys(cuts).map(Number);
const smooth=T.MathUtils.smoothstep;

// One immutable pattern per source rig. Shop samples and every player
// share the computed vertex data, never a live BufferAttribute, material,
// draw range, skeleton or morph influence owned by another player.
const patterns=new WeakMap();
function pattern(geometry){
  let saved=patterns.get(geometry);
  if(!saved)patterns.set(geometry,saved={cuts:new Map()});
  return saved;
}

function view(attribute){
  const copy=new T.BufferAttribute(attribute.array,attribute.itemSize,attribute.normalized);
  copy.name=attribute.name;
  copy.gpuType=attribute.gpuType;
  return copy;
}

export function copyWearer(source){
  const geo=new T.BufferGeometry();
  // The hands reorder these triangles. The remaining bind-pose arrays
  // are read-only. denimRig supplies this actor's own masks and morphs.
  geo.setIndex(copyBodyIndex(source.index));
  for(const [name,attribute] of Object.entries(source.attributes)){
    if(name==='denimInset')continue;
    geo.setAttribute(name,attribute.isInterleavedBufferAttribute?attribute.clone():view(attribute));
  }
  geo.boundingBox=source.boundingBox?.clone()??null;
  geo.boundingSphere=source.boundingSphere?.clone()??null;
  patterns.set(geo,pattern(source));
  return geo;
}

function legCut(id,y,x,z){
  if(id===2)return .028+.025*smooth(Math.abs(x),.137,.194)*smooth(y,.34,.395)*(1-smooth(y,.508,.54));
  if(id===3)return .011+.08*(1-smooth(y,.086,.384));
  const gather=smooth(y,.351,.454)*(1-smooth(y,.49,.666));
  return .017+gather*(.064+.006*Math.sin(9*Math.atan2(z,Math.abs(x)-.11)));
}

// Fit the cutout to the worn waistband and cuff, even when the pose folds
// the legs. The face studio patches this same material after the rig is built.
function concealSeat(body){
  const {position:p,skinIndex}=body.geometry.attributes;
  const saved=pattern(body.geometry);
  const bare=view(saved.bare??=new T.BufferAttribute(new Float32Array(p.count),1));
  saved.masks??=levels.map(id=>{
    const {waist,cuff}=cuts[id],inset=new Float32Array(p.count);
    for(let i=0;i<p.count;i++){
      if(/Arm|Hand|Grip|Shoulder/.test(body.skeleton.bones[skinIndex.getX(i)].name))continue;
      const y=p.getY(i),z=p.getZ(i);
      inset[i]=Math.min(waist-.12*z*z-y,y-cuff);
    }
    return new T.BufferAttribute(inset,1);
  });
  const masks=saved.masks.map(view);
  body.geometry.setAttribute('denimInset',bare);
  const wearing={value:false};
  if(effects)body.material=effects.inset(body.material,wearing);
  else{
    body.material.customProgramCacheKey=()=> 'doudou-denim-inset';
    body.material.onBeforeCompile=shader=>{
      shader.uniforms.wearingDenim=wearing;
      shader.vertexShader='attribute float denimInset; varying float covered;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>','#include <begin_vertex>\ncovered=denimInset;');
      shader.fragmentShader='uniform bool wearingDenim; varying float covered;\n'+shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\nif(wearingDenim && covered>0.)discard;');
    };
  }
  return equipped=>{
    const mask=masks[equipped]??bare;
    wearing.value=mask!==bare;
    if(body.geometry.attributes.denimInset!==mask)body.geometry.setAttribute('denimInset',mask);
  };
}

function cutPattern(body,id){
  const {hip,waist,cuff}=cuts[id];
  const source=body.geometry,indices=source.index.array;
  const {position:p,normal:n,skinIndex}=source.attributes;
  const pos=p.clone(),keep=[],stencil=new Float32Array(p.count);
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    // The hand can rest at hip height. Exclude its triangles by bone.
    const bone=body.skeleton.bones[skinIndex.getX(i)].name;
    if(/Arm|Hand|Grip|Shoulder/.test(bone))continue;
    if(y<cuff-.075||y>waist+.10)continue;
    stencil[i]=1;
    const leg=1-T.MathUtils.smoothstep(y,.55,.7);
    const pad=.008+leg*legCut(id,y,x,z);
    // Keep the legs separate even at the widest hem.
    const width=n.getX(i)*Math.sign(x)<0?Math.min(pad,.042):pad;
    pos.setXYZ(i,x*(1+(hip-1)*(1-leg))+n.getX(i)*width,
      y+n.getY(i)*.006,z*(1+(hip-1)*(1-leg))+n.getZ(i)*pad);
  }
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i],b=indices[i+1],c=indices[i+2];
    if(stencil[a]&&stencil[b]&&stencil[c])keep.push(a,b,c);
  }
  const Index=p.count>65535?T.Uint32BufferAttribute:T.Uint16BufferAttribute;
  const index=new Index(keep,1);
  return {index,pos};
}

function tailor(body,id){
  const {dye,waist,cuff,edge,fade}=cuts[id];
  const {position:p,normal:n,skinIndex,skinWeight}=body.geometry.attributes;
  const sewn=pattern(body.geometry).cuts;
  if(!sewn.has(id))sewn.set(id,cutPattern(body,id));
  const {index,pos}=sewn.get(id);
  const geo=new T.BufferGeometry();
  geo.setIndex(view(index));
  geo.setAttribute('position',view(pos));
  geo.setAttribute('normal',n);
  geo.setAttribute('cutPoint',p);
  geo.setAttribute('skinIndex',skinIndex);
  geo.setAttribute('skinWeight',skinWeight);
  const mat=new T.MeshStandardMaterial({color:dye,roughness:.86,side:T.DoubleSide});
  if(effects)return {geo,mat:effects.jeans(mat,id,cuts[id])};
  // Bind-space twill, rubbed edges and double seams. Fade the weave
  // under minification so the fabric doesn't shimmer on the run.
  mat.customProgramCacheKey=()=> 'doudou-jeans-'+id;
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec3 cutPoint; varying vec3 cloth;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\ncloth=cutPoint;');
    shader.fragmentShader='varying vec3 cloth;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float u=abs(cloth.x), y=cloth.y;
      float belt=${waist.toFixed(3)}-.12*cloth.z*cloth.z;
      float hem=${cuff.toFixed(3)};
      float top=belt-y, bottom=y-hem;
      float edge=${edge.toFixed(3)};
      float grit=cloth.x*.9+cloth.z*.74;
      float twill=grit*165.+y*223.;
      float thread=(.105*sin(twill*6.283)+.05*sin(1557.*y))*(1.-smoothstep(.18,.79,fwidth(twill)));
      float aa=max(.001,fwidth(y)*.7);
      if(top<0. || bottom<0.)discard;
      vec3 base=diffuseColor.rgb;
      float worn=smoothstep(.115,.365,-cloth.z)*(.65+.23*sin(23.*u-1.5)+.08*sin(127.*grit));
      diffuseColor.rgb=base*(.92+thread+worn*.49+.035*sin(421.*y+22.*sin(8.*grit)));
      float band=${id===2?'.091':'.057'};
      if(top<band) diffuseColor.rgb*=.67;
      if(top<band && abs(u-.18)<.013) diffuseColor.rgb=base*1.38;
      if(bottom<edge) diffuseColor.rgb=base*${fade.toFixed(2)}*(1.+thread);
      float line=min(abs(bottom-edge),min(abs(top-.009),abs(top-band)));
      if(cloth.z<-.19 && y> .616 && top>band){
        float back=abs(top-band-.048+.16*u);
        line=min(line,min(back,abs(u-.005)));
        diffuseColor.rgb*=.7+.3*smoothstep(.0,.018,min(u,back));
        ${id===2?`vec2 q=vec2(u-.148,y-.838);
        float pocket=max(abs(q.x)-.084,max(q.y-.088,-q.y-.083+.36*abs(q.x)));
        if(pocket<.0)diffuseColor.rgb=base*(1.17+thread);
        line=min(line,abs(pocket));`:''}
      }
      // Stretched stitches should still be thread-width on screen.
      float width=min(.0014,fwidth(line)*.65);
      float stitch=1.-smoothstep(width,width+min(aa,width+.0001),line);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.58,.36,.14),stitch*min(.77,.0035/aa));
    `);
  };
  return {geo,mat};
}

// Folded shop stock can use the cut's dye even without a character model.
export const denimDye=level=>cuts[level].dye;

export function denimSample(level,body){
  const group=new T.Group();
  group.name='Denim_Level_'+level;
  if(!body)return group;
  const {geo,mat}=tailor(body,level);
  const sample=new T.Mesh(geo,mat);
  // Anchor the shop sample at its waistband, including higher-rise cuts.
  sample.position.y=-cuts[level].waist;
  sample.rotation.y=Math.PI;
  sample.receiveShadow=true;
  group.add(sample);
  return group;
}
// The default skin springs back while the waist and inner legs stay fixed.
export function springExtension(timeLeft,reach=1.45){
  if(!timeLeft)return 0;
  const t=.72-timeLeft;
  if(t<.075)return -.065*smooth(t,0,.075);
  if(t<.20)return -.065+(reach+.065)*smooth(t,.075,.20);
  if(t<.25)return reach;
  if(t<.425)return reach-(reach+.05)*smooth(t,.25,.425);
  const u=(t-.425)/.295;
  return -.05*Math.cos(3*Math.PI*u)*(1-u)**2;
}

function bodyShapes(body){
  const {position:p,skinIndex}=body.geometry.attributes;
  const tuck=new T.BufferAttribute(new Float32Array(p.count*3),3);
  const values=new Float32Array(p.count*3),dent=new T.BufferAttribute(new Float32Array(p.count*3),3);
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    // When lying down, bind-space +Z faces skyward. Dent the chest under
    // the seat, spread the sides and curl the ends up, keeping the back
    // on the ground. The same offsets fit all three cuts of jeans.
    const middle=smooth(y,.58,.83)*(1-smooth(y,.99,1.31))*(1-smooth(Math.abs(x),.31,.54));
    const head=smooth(y,1.05,1.54);
    dent.setXYZ(i,x*(.24*middle+.07*head),.27*head,
      -.235*middle*smooth(z,-.29,.3)+.13*head);
    if(z>0||y>1.02||y<.61||Math.abs(x)>.36)continue;
    if(/Arm|Hand|Shoulder/.test(body.skeleton.bones[skinIndex.getX(i)].name))continue;
    // Taper both the wearer and the cloth into the existing fabric pieces.
    // Keep the waistband, thighs and front of the body fixed.
    const rear=smooth(y,.61,.715)*(1-smooth(y,.928,1.02));
    const side=rear*smooth(-z,.015,.26);
    tuck.setXYZ(i,-.59*x*side,(.81-y)*.3*side,-.78*z*rear);
    const f=smooth(-z,.105,.294)*smooth(y,.61,.72)*(1-smooth(y,.865,.951));
    values[i*3+2]=-f;
  }
  const delta=new T.BufferAttribute(values,3);
  delta.name='SeatSpring';
  dent.name='RescueDent';
  tuck.name='SeatTuck';
  return [delta,dent,tuck];
}

export function denimRig(root){
  const body=root.getObjectByName('DoudouBody');
  if(!body?.skeleton)return ()=>{};
  // The garment needs the same rear-seat spring as its wearer.  Build this
  // before tailoring so each matching vertex keeps its original skin index.
  const shapes=pattern(body.geometry).shapes??=bodyShapes(body);
  body.geometry.morphTargetsRelative=true;
  body.geometry.morphAttributes.position=shapes.map(view);
  body.updateMorphTargets();
  const wardrobe=levels.map(id=>{
    const {geo,mat}=tailor(body,id);
    const mesh=new T.SkinnedMesh(geo,mat);
    mesh.name='Denim_Level_'+id;
    mesh.bind(body.skeleton,body.bindMatrix);
    mesh.position.copy(body.position);
    mesh.quaternion.copy(body.quaternion);
    mesh.scale.copy(body.scale);
    mesh.geometry.morphTargetsRelative=true;
    mesh.geometry.morphAttributes.position=shapes.map(view);
    mesh.updateMorphTargets();
    disableSkinCulling(mesh,body.boundingSphere);
    mesh.visible=false;mesh.receiveShadow=true;
    body.parent.add(mesh);
    return mesh;
  });
  const mask=concealSeat(body);
  return (s,squash=0)=>{
    const equipped=levels.indexOf(actionJeans(s));
    const skill=repelSkill(s);
    const spring=skill===1?springExtension(s.repelTime,s.springReach):0;
    const tuck=(skill===2||skill===3)&&s.repelTime>0&&!s.flip?smooth(denimPose(s).reach,0,.60):0;
    mask(equipped);
    wardrobe.forEach((mesh,i)=>{
      mesh.visible=i===equipped;
      mesh.morphTargetInfluences[0]=spring;
      mesh.morphTargetInfluences[1]=squash;
      mesh.morphTargetInfluences[2]=tuck;
    });
    body.morphTargetInfluences[0]=spring;
    body.morphTargetInfluences[1]=squash;
    body.morphTargetInfluences[2]=tuck;
  };
}

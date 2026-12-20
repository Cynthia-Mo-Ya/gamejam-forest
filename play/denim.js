import * as T from './vendor/three.module.min.js';

// Coordinates in Doudou's bind pose (metres). The same surface and original
// four skin weights per vertex are used for the wearer and the shop samples.
// High-rise workwear, flared jeans and gathered bloomers.
const cuts=[
  {dye:0x172f50,hip:1.047,waist:1.118,cuff:.22},
  {dye:0x5489ae,hip:1.019,waist:.953,cuff:.111},
  {dye:0x43415d,hip:1.036,waist:1.045,cuff:.326}
];
const smooth=T.MathUtils.smoothstep;
function legCut(id,y,x,z){
  if(id===2)return .028+.025*smooth(Math.abs(x),.137,.194)*smooth(y,.34,.395)*(1-smooth(y,.508,.54));
  if(id===3)return .011+.08*(1-smooth(y,.086,.384));
  const gather=smooth(y,.351,.454)*(1-smooth(y,.49,.666));
  return .017+gather*(.064+.006*Math.sin(9*Math.atan2(z,Math.abs(x)-.11)));
}

// Clip only the fabric-covered part of the skinned body. The bare
// spring action needs the entire original surface, including the seat.
function concealSeat(body){
  const {position:p,skinIndex}=body.geometry.attributes;
  const bare=new T.BufferAttribute(new Float32Array(p.count),1);
  const masks=cuts.map(({waist,cuff})=>{
    const inset=new Float32Array(p.count);
    for(let i=0;i<p.count;i++){
      if(/Arm|Hand|Grip|Shoulder/.test(body.skeleton.bones[skinIndex.getX(i)].name))continue;
      const z=p.getZ(i),y=p.getY(i);
      inset[i]=Math.min(waist-.12*z*z-y,y-cuff);
    }
    return new T.BufferAttribute(inset,1);
  });
  body.geometry.setAttribute('denimInset',bare);
  body.material.customProgramCacheKey=()=> 'doudou-denim-inset';
  body.material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute float denimInset; varying float covered; varying vec3 beanPos;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\ncovered=denimInset; beanPos=position;');
    shader.fragmentShader='varying float covered; varying vec3 beanPos;\n'+shader.fragmentShader.replace(
      '#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\nif(covered>0.)discard;')
      .replace('#include <color_fragment>',`#include <color_fragment>
        // Use the same dot eyes and curved smile as the map's corner doodle.
        if(beanPos.z>.175 && beanPos.y>1.13){
          vec2 q=vec2(abs(beanPos.x),beanPos.y-1.32);
          float edge=max(.002,fwidth(q.y));
          float eye=length((q-vec2(.101,0.))*vec2(1.,.64))-.025;
          float smile=length(q-vec2(0.,.006))-.106;
          float line=max(abs(smile)-.012,q.y+.057);
          float ink=1.-smoothstep(-edge,edge,min(eye,line));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.026,.014,.01),ink);
        }`);
  };
  return level=>{
    const mask=masks[level-2]??bare;
    if(body.geometry.attributes.denimInset!==mask)body.geometry.setAttribute('denimInset',mask);
  };
}

function tailor(body,id){
  const {dye,hip,waist,cuff}=cuts[id-2];
  const source=body.geometry,indices=source.index.array;
  const {position:p,normal:n,skinIndex,skinWeight}=source.attributes;
  const geo=new T.BufferGeometry();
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
  geo.setIndex(keep);
  geo.setAttribute('position',pos);
  geo.setAttribute('normal',n);
  geo.setAttribute('cutPoint',p);
  geo.setAttribute('skinIndex',skinIndex);
  geo.setAttribute('skinWeight',skinWeight);
  const mat=new T.MeshStandardMaterial({color:dye,roughness:.86,side:T.DoubleSide});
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
      float edge=${[.024,.017,.037][id-2].toFixed(3)};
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
      if(bottom<edge) diffuseColor.rgb=base*${[1.38,1.27,.67][id-2].toFixed(2)}*(1.+thread);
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
export const denimDye=level=>cuts[level-2].dye;

export function denimSample(level,body){
  const group=new T.Group();
  group.name='Denim_Level_'+level;
  if(!body)return group;
  const {geo,mat}=tailor(body,level);
  const sample=new T.Mesh(geo,mat);
  sample.position.y=-.81;
  sample.rotation.y=Math.PI;
  sample.receiveShadow=true;
  group.add(sample);
  return group;
}
// The original bind-space displacement drives the bare spring. The waist,
// crotch and inner legs stay fixed. Only the seat stretches towards the bear.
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

function seatShape(body){
  const {position:p,skinIndex}=body.geometry.attributes;
  const values=new Float32Array(p.count*3);
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    if(z>-.09||y>.95||y<.61||Math.abs(x)>.36)continue;
    if(/Arm|Hand|Shoulder/.test(body.skeleton.bones[skinIndex.getX(i)].name))continue;
    const f=smooth(-z,.105,.294)*smooth(y,.61,.72)*(1-smooth(y,.865,.951));
    values[i*3+2]=-f;
  }
  const delta=new T.BufferAttribute(values,3);
  delta.name='SeatSpring';
  body.geometry.morphTargetsRelative=true;
  body.geometry.morphAttributes.position=[delta];
  body.updateMorphTargets();
  return value=>{
    body.morphTargetInfluences[0]=value;
  };
}

export function denimRig(root){
  const body=root.getObjectByName('DoudouBody');
  if(!body?.skeleton)return ()=>{};
  const wardrobe=cuts.map((_,i)=>{
    const {geo,mat}=tailor(body,i+2);
    const mesh=new T.SkinnedMesh(geo,mat);
    mesh.name='Denim_Level_'+(i+2);
    mesh.bind(body.skeleton,body.bindMatrix);
    mesh.position.copy(body.position);
    mesh.quaternion.copy(body.quaternion);
    mesh.scale.copy(body.scale);
    mesh.frustumCulled=false;
    mesh.visible=false;mesh.receiveShadow=true;
    body.parent.add(mesh);
    return mesh;
  });
  const mask=concealSeat(body);
  const stretch=seatShape(body);
  return s=>{
    const level=s.jeans||1;
    mask(level);
    wardrobe.forEach((mesh,i)=>mesh.visible=i+2===level);
    stretch(level===1?springExtension(s.repelTime,s.springReach):0);
  };
}

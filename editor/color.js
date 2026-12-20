import * as T from '../play/vendor/three.module.min.js';
import {buildingLabels, buildingRegion} from './regions.js';
import {detailLabels, detailRegion} from './details.js';

const labels={all:'整体',leaves:'树冠',bark:'树干',...buildingLabels,...detailLabels};
const cache=new WeakMap();
const luma=c=>c.r*.2126+c.g*.7152+c.b*.0722;
const makeSlot=()=>({sum:new T.Color(0),count:0});
function collect(slot,c){
  slot.sum.add(c);
  slot.count++;
}

// The authored colors are linear RGB, sometimes multiplied by a material or
// instance tint. Record where each sample lives, never sample a painted mesh.
function inspect(item){
  if(cache.has(item))return cache.get(item);
  const near=item.object.userData.near;
  const model=item.sourceId?{...item,id:item.sourceId}:item;
  const proxy=item.sourceId?null:item.id.startsWith('rock-')?item.object.children[0]:near;
  const slots={all:makeSlot()},parts=[],c=new T.Color();
  item.object.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const {geometry,material}=mesh;
    if(!material?.color || (material.transparent&&!material.depthWrite&&material.opacity<.8))return;
    const source=material.vertexColors?geometry.getAttribute('color'):null;
    const tint=material.color.clone();
    const cliff=!item.sourceId&&!!mesh.userData.rockTint;
    if(cliff)tint.multiply(mesh.userData.rockTint);
    const batch=!!item.originalKeys&&!!source;
    const count=source?.count||1, regions=new Array(batch?1:count);
    for(let i=0;i<count;i++){
      if(source)c.fromBufferAttribute(source,i);
      else c.copy(tint);
      let key='';
      if(near)key=mesh===near.children[0]?'bark':'leaves';
      else if(item.category==='建筑')key=buildingRegion(model,mesh,i,c);
      else if(item.category==='载具'||item.category==='角色')key=detailRegion(model,mesh,i,c);
      if(source)c.multiply(tint);
      if(key&&Object.hasOwn(labels,key))collect(slots[key]??=makeSlot(),c);
      else key='all';
      collect(slots.all,c);
      regions[batch?0:i]=key;
    }
    parts.push({mesh,geometry,material,source,tint,regions,cliff,batch});
  });
  const options={};
  for(const [key,label] of Object.entries(labels)){
    const s=slots[key];if(!s?.count)continue;
    const avg=s.sum.multiplyScalar(1/s.count);
    options[key]={label,tint:'#'+avg.getHexString(),mean:Math.max(.001,luma(avg))};
  }
  const info={options,parts,proxy};
  cache.set(item,info);return info;
}

export const paintOptions=item=>inspect(item).options;

function restore(part){
  if(!part.copy)return;
  part.mesh.material=part.material;
  part.copy.dispose();part.copy=null;part.coat=null;part.dye=null;
  if(part.local){
    part.mesh.geometry=part.geometry;
    part.local.dispose();part.local=null;
  }
}
function isolate(part){
  if(part.copy)return;
  const {mesh,geometry,material,source}=part;
  const copy=material.clone();
  // Preserve the game's cutout normals and the editor's height fog.
  copy.onBeforeCompile=material.onBeforeCompile;
  copy.customProgramCacheKey=material.customProgramCacheKey;
  if(part.cliff){
    // The game's cliff grain is sampled in world space. The painted proxy
    // stands alone so its model matrix already includes the edited pivot.
    copy.customProgramCacheKey=()=>material.customProgramCacheKey()+'|individual-cliff';
    copy.onBeforeCompile=function(shader,renderer){
      material.onBeforeCompile.call(this,shader,renderer);
      shader.vertexShader=shader.vertexShader.replace('instanceMatrix*vec4(position','modelMatrix*vec4(position');
    };
  }
  if(mesh.isSkinnedMesh&&material.map&&!source){
    // Paint after the original fur palette. Preserve markings and texture
    // contrast even with colors very different from the brown source map.
    part.coat={value:new T.Vector4()};
    copy.customProgramCacheKey=()=>material.customProgramCacheKey()+'|coat-tint';
    copy.onBeforeCompile=function(shader,renderer){
      material.onBeforeCompile.call(this,shader,renderer);
      shader.uniforms.coatTint=part.coat;
      shader.fragmentShader='uniform vec4 coatTint;\n'+shader.fragmentShader.replace(
        '#include <color_fragment>',`
        #include <color_fragment>
        float valueY = dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
        vec3 tinted = coatTint.rgb * min(1.35, 2.1 * sqrt(max(0., valueY)));
        diffuseColor.rgb = mix(diffuseColor.rgb,tinted,coatTint.a);
        `);
    };
  }
  part.copy=mesh.material=copy;
  if(part.batch){
    // All vertices on a tree part or rock share one paint slot. Keep their
    // large geometry buffers shared, including during live slider drags.
    const compile=copy.onBeforeCompile,key=copy.customProgramCacheKey();
    const dye=part.dye={pigment:{value:new T.Vector4()},original:{value:part.tint},mean:{value:1}};
    copy.color.set(0xffffff);
    copy.customProgramCacheKey=()=>key+'|part-dye';
    copy.onBeforeCompile=function(shader,renderer){
      compile.call(this,shader,renderer);
      Object.assign(shader.uniforms,{partDye:dye.pigment,partOriginal:dye.original,partMean:dye.mean});
      shader.vertexShader='uniform vec4 partDye; uniform vec3 partOriginal; uniform float partMean;\n'+
        shader.vertexShader.replace('#include <color_vertex>',`
          #include <color_vertex>
          vec3 basePaint=vColor.rgb*partOriginal;
          float tone=dot(basePaint,vec3(.2126,.7152,.0722))/partMean;
          vColor.rgb=mix(basePaint,partDye.rgb*clamp(.14+.86*tone,.08,1.75),partDye.a);
        `);
    };
  }else if(source){
    copy.color.set(0xffffff);
    part.local=mesh.geometry=geometry.clone();
    if(source.itemSize===3 && !(source.array instanceof Float32Array))
      part.local.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(source.count*3),3));
  }
}

// The part override wins over the whole-object tint. Preserve the authored
// light/dark variation and interpolate from the immutable base on each edit.
export function paintItem(item,values){
  if(!values&&!cache.has(item))return;
  const {options,parts,proxy}=inspect(item);
  const colors=new Map();
  for(const [key,v] of Object.entries(values||{})){
    if(options[key]&&v.mix>0)colors.set(key,{rgb:new T.Color(v.tint),mix:v.mix/100,mean:options[key].mean});
  }
  if(proxy)proxy.visible=colors.size>0;
  const base=new T.Color(),dst=new T.Color();
  for(const part of parts){
    const {source,regions,tint}=part;
    if(!colors.has('all')&&!regions.some(k=>colors.has(k))){restore(part);continue}
    isolate(part);
    if(part.dye){
      const {rgb,mix,mean}=colors.get(regions[0])||colors.get('all');
      part.dye.pigment.value.set(rgb.r,rgb.g,rgb.b,mix);
      part.dye.mean.value=mean;
      continue;
    }
    if(part.coat){
      const {rgb,mix}=colors.get(regions[0])||colors.get('all');
      part.coat.value.set(rgb.r,rgb.g,rgb.b,mix);
      continue;
    }
    const output=part.local?.getAttribute('color');
    for(let i=0;i<regions.length;i++){
      if(source)base.fromBufferAttribute(source,i).multiply(tint);
      else base.copy(tint);
      const value=colors.get(regions[i])||colors.get('all');
      if(value){
        const factor=T.MathUtils.clamp(.14+.86*luma(base)/value.mean,.08,1.75);
        dst.copy(value.rgb).multiplyScalar(factor);
        base.lerp(dst,value.mix);
      }
      if(output)output.setXYZ(i,base.r,base.g,base.b);
      else part.copy.color.copy(base);
    }
    if(output)output.needsUpdate=true;
  }
}

// The normal loader resolves joint names, inverse bind order, transforms and
// animation interpolation at build time. Keep the JPEG compressed until display.
import {readFileSync} from 'node:fs';
import {ok} from 'node:assert/strict';

export function packBear(path,options){
  return packCoatedRig(path,options,(bytes,mimeType)=>{
    ok(mimeType==='image/jpeg','Expected one embedded bear JPEG');
    return bytes;
  });
}

// A single coat can share the rig with plain materials, e.g. Naiwa's eyes.
export async function packCoatedRig(path,options,encodeJPEG){
  const {GLTFLoader,Texture}=options;
  let image;
  const loader=new GLTFLoader().register(parser=>({
    name:'EmbeddedCoat',
    async loadTexture(index){
      const {textures,images,samplers}=parser.json;
      const {source,sampler}=textures[index];
      const {mimeType,bufferView,name}=images[source];
      ok(images.length===1&&bufferView!=null,'Expected one embedded coat: '+path);
      const bytes=await parser.getDependency('bufferView',bufferView);
      const jpeg=await encodeJPEG(Buffer.from(bytes),mimeType);
      image='data:image/jpeg;base64,'+jpeg.toString('base64');
      const texture=new Texture();
      texture.name=name||'';
      const spec=samplers?.[sampler]||{};
      ok((spec.wrapS??10497)===10497&&(spec.wrapT??10497)===10497,'Expected repeating coat: '+path);
      return texture;
    }
  }));
  const rig=await packRig(path,options,loader);
  ok(image,'Missing coat: '+path);
  return {...rig,image};
}

// All rigs share joint and track encoding, even those without a texture.
export async function packRig(path,{GLTFLoader,geometryID,store},coatLoader){
  const glb=readFileSync(path);
  const loader=coatLoader??new GLTFLoader();
  const {scene,animations}=await loader.parseAsync(
    glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.byteLength),'');
  const byNode=new Map();
  scene.traverse(o=>byNode.set(o,byNode.size));
  const ids=items=>items.map(o=>{
    ok(byNode.has(o),'Rig joint is outside the active scene: '+path);
    return byNode.get(o);
  });
  const nodes=[...byNode.keys()].map(o=>{
    const node={name:o.name,position:o.position.toArray(),quaternion:o.quaternion.toArray(),
      scale:o.scale.toArray(),children:ids(o.children),bone:o.isBone};
    if(o.isMesh){
      const m=o.material;
      ok(o.isSkinnedMesh&&m.isMeshStandardMaterial&&(!m.map||coatLoader)&&!o.morphTargetInfluences,
        'Unexpected skinned mesh or texture: '+path);
      const {name,side,roughness,metalness,vertexColors}=m;
      node.paint={name,side,roughness,metalness,vertexColors,color:m.color.toArray()};
      if(m.map)node.coat=true;
      if(m.isMeshPhysicalMaterial){
        node.paint.specularColor=m.specularColor.toArray();
        node.paint.specularIntensity=m.specularIntensity;
      }
      node.geometry=geometryID(o.geometry);
      node.joints=ids(o.skeleton.bones);
      node.inverses=o.skeleton.boneInverses.map(matrix=>matrix.toArray());
      node.bind=o.bindMatrix.toArray();
    }
    return node;
  });
  ok(nodes.some(o=>o.joints?.length)&&animations.length,'Missing skin or animation: '+path);
  const arrays=new Map();
  function samples(array){
    if(!arrays.has(array))arrays.set(array,store({array,itemSize:1,normalized:false}));
    return arrays.get(array);
  }
  const clips=animations.map(({name,duration,tracks})=>({
    name,duration,tracks:tracks.map(track=>{
      const type=track.ValueTypeName;
      ok((type==='quaternion'||type==='vector')&&!track.createInterpolant.isInterpolantFactoryMethodGLTFCubicSpline,
        'Unsupported rig track '+track.name);
      return [track.name,type,samples(track.times),samples(track.values),track.getInterpolation()];
    })
  }));
  return {nodes,clips};
}

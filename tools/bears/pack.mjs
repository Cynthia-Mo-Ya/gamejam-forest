// The normal loader resolves joint names, inverse bind order, transforms and
// animation interpolation at build time. Keep the JPEG compressed until display.
import {readFileSync} from 'node:fs';
import {ok} from 'node:assert/strict';

export async function packBear(path,{GLTFLoader,Texture,geometryID,store}){
  const glb=readFileSync(path);
  let image;
  const loader=new GLTFLoader().register(parser=>({
    name:'EmbeddedBearCoat',
    async loadTexture(index){
      const {textures,images,samplers}=parser.json;
      const {source,sampler}=textures[index];
      const {mimeType,bufferView,name}=images[source];
      ok(!image&&mimeType==='image/jpeg'&&bufferView!=null,'Expected one embedded bear JPEG');
      const bytes=await parser.getDependency('bufferView',bufferView);
      image='data:image/jpeg;base64,'+Buffer.from(bytes).toString('base64');
      const texture=new Texture();
      texture.name=name||'';
      const spec=samplers?.[sampler]||{};
      ok((spec.wrapS??10497)===10497&&(spec.wrapT??10497)===10497,'Expected repeating bear coat');
      return texture;
    }
  }));
  const {scene,animations}=await loader.parseAsync(
    glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.byteLength),'');
  const byNode=new Map();
  scene.traverse(o=>byNode.set(o,byNode.size));
  const ids=items=>items.map(o=>{
    ok(byNode.has(o),'Bear joint is outside the active scene');
    return byNode.get(o);
  });
  const nodes=[...byNode.keys()].map(o=>{
    const node={name:o.name,position:o.position.toArray(),quaternion:o.quaternion.toArray(),
      scale:o.scale.toArray(),children:ids(o.children),bone:o.isBone};
    if(o.isMesh){
      const m=o.material;
      ok(o.isSkinnedMesh&&m.isMeshStandardMaterial&&m.map&&!o.morphTargetInfluences,
        'Expected a textured skeletal bear mesh');
      const {name,side,roughness,metalness,vertexColors}=m;
      node.paint={name,side,roughness,metalness,vertexColors,color:m.color.toArray()};
      node.geometry=geometryID(o.geometry);
      node.joints=ids(o.skeleton.bones);
      node.inverses=o.skeleton.boneInverses.map(matrix=>matrix.toArray());
      node.bind=o.bindMatrix.toArray();
    }
    return node;
  });
  ok(image&&nodes.some(o=>o.joints?.length)&&animations.length,'Bear needs a coat, skin and animation');
  const arrays=new Map();
  function samples(array){
    if(!arrays.has(array))arrays.set(array,store({array,itemSize:1,normalized:false}));
    return arrays.get(array);
  }
  const clips=animations.map(({name,duration,tracks})=>({
    name,duration,tracks:tracks.map(track=>{
      const type=track.ValueTypeName;
      ok((type==='quaternion'||type==='vector')&&!track.createInterpolant.isInterpolantFactoryMethodGLTFCubicSpline,
        'Unsupported bear track '+track.name);
      return [track.name,type,samples(track.times),samples(track.values),track.getInterpolation()];
    })
  }));
  return {nodes,clips,image};
}

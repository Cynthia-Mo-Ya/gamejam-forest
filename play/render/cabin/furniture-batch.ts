import {fixtures} from '../../../packages/gameplay/cabin-layout.ts';
import * as T from '../../vendor/three.module.min.js';
import {group,mesh} from './cabin-kit.ts';

type Piece=T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
function isPiece(node:T.Object3D):node is Piece{
  if(!(node instanceof T.Mesh))return false;
  if(!(node.material instanceof T.MeshStandardMaterial))throw Error('木屋家具需要标准材质 '+node.name);
  return true;
}

// Bake only static furniture, one zone at a time for frustum culling. Keep
// the printed UVs and the warm bounce near both lamps in the same buffers.
// The poster and hinged fridge are assembled separately in cabin-props.js.
export function furnitureZone(parent:T.Object3D,name:string,build:(root:T.Group)=>void){
  const source=new T.Group(),batches=new Map<string,{parts:Piece[];count:number;size:number}>();
  build(source);
  source.updateMatrixWorld(true);
  source.traverse(part=>{
    if(!isPiece(part))return;
    const m=part.material,geo=part.geometry;
    const key=[m.type,m.map?.id,m.metalness,m.roughness,m.emissive.getHex(),m.emissiveIntensity,m.transparent,m.depthWrite,m.side,part.castShadow].join('/');
    if(!batches.has(key))batches.set(key,{parts:[],count:0,size:0});
    const b=batches.get(key)!;
    b.parts.push(part);
    b.count+=geo.attributes.position.count;
    b.size+=geo.index?.count??geo.attributes.position.count;
  });
  const zone=group(parent,name);
  const point=new T.Vector3(),n=new T.Vector3(),matrix=new T.Matrix3();
  for(const {parts,count,size} of batches.values()){
    const material=parts[0].material.clone();
    const pos=new Float32Array(count*3),normal=new Float32Array(count*3);
    const uv=material.map&&new Float32Array(count*2),stride=material.transparent?4:3;
    const tint=new Float32Array(count*stride);
    const indices=count>65535?new Uint32Array(size):new Uint16Array(size);
    let offset=0,next=0;
    for(const part of parts){
      const {attributes:a,index}=part.geometry,c=part.material.color;
      // Soften the dye before baking the lamp light, without changing shared materials.
      const grey=.2126*c.r+.7152*c.g+.0722*c.b;
      const dye=c.clone().lerp(new T.Color(grey,grey,grey),.22);
      matrix.getNormalMatrix(part.matrixWorld);
      for(let i=0;i<a.position.count;i++){
        const j=offset+i;
        point.fromBufferAttribute(a.position,i).applyMatrix4(part.matrixWorld).toArray(pos,3*j);
        n.fromBufferAttribute(a.normal,i).applyNormalMatrix(matrix).toArray(normal,3*j);
        if(uv){uv[2*j]=a.uv.getX(i);uv[2*j+1]=a.uv.getY(i)}
        // Gentle edge light on turned legs and bevels, occlusion at the floor.
        const {x,y,z}=point;
        const [lx,lz]=x<0?fixtures.Nightstand:fixtures.SideTable;
        const lamp=(x-lx)**2+(z-lz)**2+(y-(x<0?1.47:.81))**2;
        const warm=(x<0?.51:.17)/(.35+lamp);
        const light=(1.43+.27*n.y+.14*n.x-.11*n.z)*Math.min(1,.62+y*1.12);
        tint[stride*j]=dye.r*(light+warm);
        tint[stride*j+1]=dye.g*(light+.58*warm);
        tint[stride*j+2]=dye.b*(light+.26*warm);
        if(stride===4)tint[stride*j+3]=part.material.opacity;
      }
      for(let i=0;i<(index?.count??a.position.count);i++)indices[next++]=offset+(index?index.getX(i):i);
      offset+=a.position.count;
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.BufferAttribute(pos,3));
    geo.setAttribute('normal',new T.BufferAttribute(normal,3));
    geo.setAttribute('color',new T.BufferAttribute(tint,stride));
    if(uv)geo.setAttribute('uv',new T.BufferAttribute(uv,2));
    geo.setIndex(new T.BufferAttribute(indices,1));
    material.vertexColors=true;material.color.setScalar(1);material.opacity=1;
    mesh(zone,geo,material).castShadow=parts[0].castShadow;
  }
  return zone;
}

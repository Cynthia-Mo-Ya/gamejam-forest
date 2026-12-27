import type {Valley} from '../../data/valley.ts';
import type {Ground} from '../../../packages/core/geography.ts';
import type {gridGeometry} from './terrain-sample.ts';
import {foothillRise,caveWest,caveEast} from '../../../packages/gameplay/north-cave.ts';
import {effects} from '../../gpu/effects.ts';
import {cliffBatches} from './cliff-batches.ts';
import * as T from '../../vendor/three.module.min.js';

function rockMaterial(grain:T.Texture|null){
  const m=new T.MeshLambertMaterial({vertexColors:true});
  if(effects&&grain)return effects.sandstone(m,grain);
  m.customProgramCacheKey=()=> 'sandstone';
  m.onBeforeCompile=s=>{
    s.uniforms.grain={value:grain};
    const vary='varying vec3 cliff;\n';
    s.vertexShader=vary+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ncliff=(instanceMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader=vary+'uniform sampler2D grain;\n'+s.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 plane=vec2(cliff.x+.73*cliff.z,cliff.y+.22*cliff.x-.13*cliff.z);
        vec4 swale=texture2D(grain,plane*.041);
        vec4 wash=texture2D(grain,plane*vec2(.065,.193)+swale.rg*.21);
        vec4 fleck=texture2D(grain,plane*.36+cliff.xz*.084);
        float line=wash.r+.57*swale.r+.06*wash.g;
        float fault=1.-smoothstep(.001,.018,abs(line-.78));
        float scratch=smoothstep(.52,.72,swale.g)*fault;
        float value=1.+.58*(swale.r-.5)+.38*(wash.g-.5)+.34*(fleck.g-.5)
          +.12*(fleck.b-.5)-.41*scratch+.14*smoothstep(.79,.805,line);
        diffuseColor.rgb*=value*mix(vec3(.80,.64,.59),vec3(1.1,1.06,1.),smoothstep(.28,.65,swale.g));
        diffuseColor.rgb*=.62+.38*smoothstep(-.1,2.3,cliff.y);
      `).replace('#include <normal_fragment_maps>',`
        vec3 face=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
        normal=normalize(mix(normal,face,.4)+vec3(.024*(wash.g-.5),.12*(fleck.g-.5),.03*(swale.b-.5)));
      `);
  };
  return m;
}

// Verify the authored positions against the shared mesh. Never hide a
// harvest target to compensate for an intersection with the canyon.
export function buriedTrees(layout:Valley, ground:Ground) {
  const buried=new Set<number>();
  const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
  const box=new T.Box3(), local=new T.Matrix4(), hits:T.Intersection[]=[];
  const probe=new T.Mesh();
  const rocks=cliffBatches(layout,false,rockMaterial(null));
  for(const wall of rocks){
    probe.geometry=wall.geometry;
    probe.geometry.computeBoundingBox();
    for(let i=0;i<wall.count;i++){
      wall.getMatrixAt(i,local);
      probe.matrixWorld.copy(local);
      box.copy(probe.geometry.boundingBox!).applyMatrix4(local);
      layout.trees.forEach(({x,y,scale},id)=>{
        x-=96;y-=64;
        const r=scale*.41;
        if(x<box.min.x-r||x>box.max.x+r||y<box.min.z-r||y>box.max.z+r||buried.has(id))return;
        const base=ground(x+96,y+64);
        ray.far=50-.21;
        for(const [u,v] of [[0,0],[r,0],[-r,0],[0,r],[0,-r]]){
          ray.ray.origin.set(x+u,base+50,y+v);
          hits.length=0;
          probe.raycast(ray,hits);
          if(hits.length){buried.add(id);break}
        }
      });
    }
  }
  return buried;
}

// Continue the actual ground up to the offset cliff bases. Match the
// nonuniform boundary grid exactly, including the mobile riverbank. This
// skirt is entirely outside the walkable rectangle and has no collision.
type GroundMesh=T.Mesh<ReturnType<typeof gridGeometry>>;
function foothills(terrain:GroundMesh) {
  const {attributes,parameters}=terrain.geometry;
  const {position:p,color,normal}=attributes;
  const {width,height,widthSegments:w,heightSegments:h}=parameters;
  const row=w+1, edge=[];
  // The phone terrain has metre-wide cells here. Subdivide just the
  // flat north seam so the cave slope matches the shared physics mesh.
  for(let i=0;i<w;i++){
    edge.push(i);
    const x=p.getX(i)+96;
    if(x>=caveWest && x<caveEast && p.getX(i+1)-p.getX(i)>.5)edge.push(i+.5);
  }
  for(let j=0;j<h;j++)edge.push(j*row+w);
  for(let i=w;i>0;i--)edge.push(h*row+i);
  for(let j=h;j>0;j--)edge.push(j*row);
  const vertices=[],colors:number[]=[],indices=[],c=new T.Color(),soil=new T.Color('#9c5c3c');
  for(const [i,sample] of edge.entries()) {
    const k=Math.floor(sample);
    const x=p.getX(k)+(sample-k),y=p.getY(k),z=p.getZ(k);
    const dx=2*(x-p.getX(0))/width-1,dz=2*(z-p.getZ(0))/height-1;
    const rise=foothillRise(x,z);
    vertices.push(x,y,z, x+dx*4,y+.82*rise,z+dz*4, x+dx*22,y+7*rise,z+dz*22);
    c.fromBufferAttribute(color,k).toArray(colors,9*i);
    c.lerp(soil,.72).multiplyScalar(.78).toArray(colors,9*i+3);
    c.lerp(soil,.75).toArray(colors,9*i+6);
    const a=3*i,b=3*((i+1)%edge.length);
    indices.push(a,b,a+1,b,b+1,a+1,a+1,b+1,a+2,b+1,b+2,a+2);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setAttribute('trail',new T.BufferAttribute(new Float32Array(6*edge.length).fill(5),2));
  geo.setIndex(indices);geo.computeVertexNormals();
  const slope=geo.getAttribute('normal');
  edge.forEach((k,i)=>{
    const j=Math.floor(k);
    slope.setXYZ(3*i,normal.getX(j),normal.getY(j),normal.getZ(j));
  });
  const mesh=new T.Mesh(geo,terrain.material);
  mesh.name='Canyon_Foothills';
  mesh.receiveShadow=true;
  return mesh;
}

export function cliffs(scene:T.Object3D,grain:T.Texture|null,mobile:boolean,layout:Valley,terrain?:GroundMesh) {
  const batches=cliffBatches(layout,mobile,rockMaterial(grain));
  scene.add(...batches);
  if(terrain)scene.add(foothills(terrain));
  return batches;
}

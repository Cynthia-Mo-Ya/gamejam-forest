import type {BuildingGeometry} from './building-geometry.ts';
import * as T from '../../vendor/three.module.min.js';
import {random} from '../random.ts';
import {white,type Patch} from './building-atlas.ts';

type Vertex=[x:number,y:number,z:number];
export type Models=Record<string,T.Object3D>;
export type Batch=ReturnType<typeof batch>;
export type Facade=ReturnType<Batch['facade']>;
const {sin,cos}=Math;

// Map metres, with each facade drawn in its own right / up / outward frame.
// All siding, wood grain, shutters and window trim share one local atlas.
// Keep the original indexed geometry for landmarks. Bake
// embellishments into the same buffer once; distance changes only drawRange.
export function batch(scene:T.Scene,material:T.Material,name:string,seed:number,shop:boolean,buffer:BuildingGeometry){
  const r=random(seed);
  const c=new T.Color(),v=new T.Vector3();
  function include(mesh:T.Object3D|undefined,skip?:(color:T.Color)=>boolean){
    if(!(mesh instanceof T.Mesh))return;
    mesh.updateWorldMatrix(true,false);
    const geom:T.BufferGeometry=mesh.geometry,offset=buffer.vertices;
    const attrs=geom.attributes;
    for(let i=0;i<attrs.position.count;i++){
      v.fromBufferAttribute(attrs.position,i).applyMatrix4(mesh.matrixWorld);
      c.fromBufferAttribute(attrs.color,i);
      buffer.vertex(v.x,v.y,v.z,c,white[0]/1024,1-white[1]/1024);
    }
    const ids=geom.index?.array;
    for(let j=0;j<(ids?.length??attrs.position.count);j+=3){
      const a=ids?ids[j]:j,b=ids?ids[j+1]:j+1,d=ids?ids[j+2]:j+2;
      if(skip&&skip(c.fromBufferAttribute(attrs.color,a)))continue;
      buffer.triangle(offset+a,offset+b,offset+d);
    }
    mesh.visible=false;
  }
  function wood():Patch{
    const w=530+r()*474;
    return [9+r()*(1005-w),6+128*Math.floor(r()*4),w,116];
  }
  function quad(points:Vertex[],tint:T.ColorRepresentation,patch=white,light=1,vertical=false){
    const [x,y,w,h]=patch,offset=buffer.vertices;
    c.set(tint).multiplyScalar(light);
    for(let j=0;j<4;j++){
      const p=points[j];
      const k=vertical?(j+3)%4:j;
      buffer.vertex(p[0],p[1],p[2],c,(x+(k===1||k===2?w:0))/1024,1-(y+(k<2?h:0))/1024);
    }
    buffer.triangle(offset,offset+1,offset+2);
    buffer.triangle(offset,offset+2,offset+3);
  }
  function facade(x:number,z:number,nx=0,nz=1){
    // The pet lodge faces away from the sun. Bake a little reflected light
    // from the bright road into the north-facing porch without a new light.
    const fill=name==='PetShop'&&nz===-1?1.54:1;
    const point=(u:number,h:number,d:number):Vertex=>[x-96+nz*u+nx*d,h,z-64-nx*u+nz*d];
    function panel(u:number,h:number,d:number,w:number,height:number,col:T.ColorRepresentation,tex=white,light=1){
      const a=u-w/2,b=u+w/2,l=h-height/2,t=h+height/2;
      quad([point(a,l,d),point(b,l,d),point(b,t,d),point(a,t,d)],col,tex,light*fill);
    }
    function top(u:number,h:number,d:number,w:number,depth:number,col:T.ColorRepresentation,tex=white,light=1){
      const a=u-w/2,b=u+w/2,l=d-depth/2,t=d+depth/2;
      quad([point(a,h,t),point(b,h,t),point(b,h,l),point(a,h,l)],col,tex,light);
    }
    function box(u:number,h:number,d:number,w:number,height:number,depth:number,col:T.ColorRepresentation,tex=white,angle=0,light=1){
      const a=cos(angle)*w/2,b=sin(angle)*w/2,p=-sin(angle)*height/2,q=cos(angle)*height/2;
      function ring(k:number){
        return [point(u-a-p,h-b-q,k),point(u+a-p,h+b-q,k),point(u+a+p,h+b+q,k),point(u-a+p,h-b+q,k)];
      }
      const f=ring(d+depth/2),back=ring(d-depth/2);
      // Run the grain along the length of posts, truss ties and lintels,
      // including the faces that point down the side of the building.
      const grain=shop&&tex[1]<512;
      quad(f,col,tex,light*fill,grain&&height>w);
      quad([back[1],back[0],back[3],back[2]],col,tex,light,grain&&height>w);
      for(let j=0;j<4;j++){
        const next=(j+1)%4;
        quad([back[j],back[next],f[next],f[j]],col,j%2&&!grain?white:tex,light*(j%2?.78:.9),
          grain&&depth>(j%2?height:w));
      }
    }
    return {panel,top,box,point,fill};
  }
  function finish(farCount:number,foundation=0){
    const g=buffer.finish();
    const mesh=new T.Mesh(g,material);
    // The mountain shops are authored in local building coordinates.  Keep
    // the entire shell, threshold, interior and sign on one terrain pad.
    mesh.position.y=foundation;
    mesh.castShadow=name!=='Scale';mesh.receiveShadow=true;mesh.name='Carpentry_'+name;scene.add(mesh);
    return visibility(mesh,farCount);
  }
  return {include,facade,quad,finish,r,wood,count:()=>buffer.count};
}

// Keep the frame callback outside the builder's lexical scope. Once the GPU
// arrays exist the temporary vertex lists and atlas tools can be collected.
function visibility(mesh:T.Mesh,farCount:number){
  const g=mesh.geometry,fullCount=g.index!.count;
  const {radius,center:origin}=g.boundingSphere!,center=origin.clone().add(mesh.position);
  return (camera:T.Camera)=>{
    const d=camera.position.distanceTo(center)-radius;
    const count=d>54?farCount:fullCount;
    mesh.visible=d<158&&count>0;
    g.setDrawRange(0,count);
  };
}

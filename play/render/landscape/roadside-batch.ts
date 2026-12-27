import * as T from '../../vendor/three.module.min.js';

export type RoadBatch=ReturnType<typeof batch>;
export type PostLevel=[height:number,radius:number,tint?:number,wood?:boolean];
export const rect=(x:number,y:number,w:number,h:number)=>[[x,y+h],[x+w,y+h],[x+w,y],[x,y]];
export const white=0xffffff;
export const whiteUV:number[][]=Array<number[]>(4).fill([986,993]);

// One draw per sector. Coordinates in the builders are [east, elevation, south].
export function batch(scene:T.Scene,name:string,material:T.Material){
  const pos:number[]=[],uv:number[]=[],colors:number[]=[],index:number[]=[],c=new T.Color();
  function face(points:number[][],tint:number,patch=whiteUV,shade=1){
    const start=pos.length/3;
    c.set(tint).multiplyScalar(shade);
    for(let i=0;i<points.length;i++){
      const [x,h,y]=points[i];
      pos.push(x-96,h,y-64);uv.push(patch[i][0]/1024,1-patch[i][1]/1024);colors.push(c.r,c.g,c.b);
      if(i>1)index.push(start,start+i-1,start+i);
    }
  }
  function finish(shadow=true){
    const geo=new T.BufferGeometry();
    for(const [key,data,size] of [['position',pos,3],['color',colors,3],['uv',uv,2]] as const)
      geo.setAttribute(key,new T.Float32BufferAttribute(data,size));
    geo.setIndex(index);geo.computeVertexNormals();
    const mesh=new T.Mesh(geo,material);mesh.castShadow=shadow;mesh.receiveShadow=true;
    mesh.name='Roadside_'+name;scene.add(mesh);return mesh;
  }
  return {face,finish};
}

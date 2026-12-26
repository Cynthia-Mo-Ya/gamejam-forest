import * as T from '../../vendor/three.module.min.js';

// The ground has coarser cells on mobile. Use the original vertex rows,
// since the index buffer is reordered every time the camera culls tiles.
export function terrainGrid(terrain?:T.Object3D){
  if(!(terrain instanceof T.Mesh))return null;
  const grid:T.BufferGeometry & {parameters?:{widthSegments:number;heightSegments:number}}=terrain.geometry;
  const params=grid.parameters;
  if(!params?.widthSegments||!params.heightSegments)return null;
  const cols=params.widthSegments+1,rows=params.heightSegments+1;
  const v=grid.attributes.position;
  function cell(axis:number[],x:number){
    let lo=0,hi=axis.length-1;
    while(hi-lo>1){
      const mid=(hi+lo)>>1;
      if(axis[mid]>x)hi=mid;else lo=mid;
    }
    return lo;
  }
  const xs=Array.from({length:cols},(_,i)=>v.getX(i));
  const zs=Array.from({length:rows},(_,i)=>v.getZ(i*cols));
  function height(x:number,z:number){
    const i=cell(xs,x),j=cell(zs,z),a=i+j*cols;
    const u=(x-xs[i])/(xs[i+1]-xs[i]),w=(z-zs[j])/(zs[j+1]-zs[j]);
    const b=v.getY(a+1),c=v.getY(a+cols);
    return u+w<=1?v.getY(a)*(1-u-w)+b*u+c*w:
      v.getY(a+cols+1)*(u+w-1)+b*(1-w)+c*(1-u);
  }
  // Top left vertex of a square patch around the cell containing (x,z).
  function patch(x:number,z:number,pad:number){
    const start=(axis:number[],value:number)=>Math.max(0,Math.min(axis.length-2-2*pad,cell(axis,value)-pad));
    return start(xs,x)+start(zs,z)*cols;
  }
  return {height,patch,cols,position:v};
}

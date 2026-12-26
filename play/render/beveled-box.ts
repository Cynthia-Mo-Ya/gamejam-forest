import * as T from '../vendor/three.module.min.js';

// A single bevel segment always uses the same 4x4 grid on each face.
// Keep the UV seams between faces but transform only 96 vertices per
// board instead of expanding all 324 triangle corners during batching.
function pattern(){
  const box=new T.BoxGeometry(1,1,1,3,3,3);
  const {position,normal,uv}=box.attributes;
  const direction=new Float64Array(position.count*3);
  const axes=new Uint8Array(uv.count*2),arcs=new Float64Array(axes.length);
  const n=new T.Vector3(),face=new T.Vector3(),tangent=new T.Vector3();
  for(let i=0;i<position.count;i++){
    face.fromBufferAttribute(normal,i);
    n.fromBufferAttribute(position,i);
    for(const k of ['x','y','z'] as const)n[k]-=Math.sign(n[k])/6;
    n.normalize().toArray(direction,i*3);
    normal.setXYZ(i,n.x,n.y,n.z);
    // U runs along X except on the ends. V runs along Y except on the lid
    // and base. Each rounded edge takes a fraction of the side's UV span.
    axes[i*2]=face.x?2:0;
    axes[i*2+1]=face.y?2:1;
    for(const j of [i*2,i*2+1]){
      tangent.copy(n).setComponent(axes[j^1],0).normalize();
      arcs[j]=1-tangent.angleTo(face)/(Math.PI/4);
    }
  }
  return {box,direction,axes,arcs};
}

let template:ReturnType<typeof pattern>|undefined;
export function beveledBox(width:number,height:number,depth:number,radius:number){
  const {box,direction,axes,arcs}=template??=pattern();
  const half=[width/2,height/2,depth/2];
  const r=Math.min(radius,...half),arc=Math.PI*r/2;
  const spans=half.map(size=>size-r);
  const ratios=spans.map(side=>.5*arc/(arc+2*side));
  // Some furniture reshapes a board or repaints its UVs after creation.
  const geo=new T.BufferGeometry().copy(box);
  const {position,uv}=geo.attributes;
  const p=position.array,tex=uv.array;
  for(let i=0;i<p.length;i++)p[i]=Math.sign(p[i])*spans[i%3]+direction[i]*r;
  for(let i=0;i<tex.length;i++){
    const value=ratios[axes[i]]*arcs[i];
    tex[i]=tex[i]>.5?1-value:value;
  }
  return geo;
}

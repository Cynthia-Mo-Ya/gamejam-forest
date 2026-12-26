import type {Terrain} from './layout.ts';
import type {Ground} from '../core/geography.ts';
import {caveNorth,caveWest,caveEast} from '../gameplay/north-cave.ts';
import * as T from '../../play/vendor/three.module.min.js';
import {cliffGroups} from './cliff-geometry.ts';
import {riverRockFaces} from './river-geometry.ts';
import {buildNow} from '../gameplay/build-now.ts';
import {surface,waterLevel} from '../gameplay/travel.ts';

// Clip each sandstone block to body height above the local terrain. The
// projection of a clipped triangle has only original vertices and edge cuts.
const step=.21, head=2.02, cutsAt=[step,head];

function outline(points:number[][]) {
  points.sort((a,b)=>a[0]-b[0] || a[1]-b[1]);
  const hull:number[][]=[];
  function append(p:number[],start:number) {
    while(hull.length>=start+2) {
      const a=hull[hull.length-2],b=hull[hull.length-1];
      if((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])>1e-6) break;
      hull.pop();
    }
    hull.push(p);
  }
  for(const p of points) append(p,0);
  const last=hull.length-1;
  for(let i=points.length-2;i>=0;i--) append(points[i],last);
  hull.pop();
  return hull;
}

function addBody(stamp:(hull:number[][])=>void,points:number[][],seams:number[][][]) {
  const hull=outline(points);
  if(hull.length<3)return;
  const n=seams.length;
  // A single convex hull can bridge a notch in an otherwise solid wall. Split
  // closed profiles wherever a vertical seam is recessed by more than 15 cm.
  const cuts=[];
  if(seams.every(s=>s.length)){
    for(let i=0;i<n;i++) {
      let gap=Infinity;
      for(const p of seams[i]){
        for(let j=0;j<hull.length;j++){
          const a=hull[j],b=hull[(j+1)%hull.length],dx=b[0]-a[0],dy=b[1]-a[1];
          const d=dx*(p[1]-a[1])-dy*(p[0]-a[0]);
          gap=Math.min(gap,d*d/(dx*dx+dy*dy));
        }
      }
      if(gap>.15*.15)cuts.push(i);
    }
  }
  if(!cuts.length) return stamp(hull);
  const centre=hull.reduce(([x,y],p)=>[x+p[0]/hull.length,y+p[1]/hull.length],[0,0]);
  // Adjacent sectors share the seam and centre. Do not wrap a single
  // sector all the way around a rock with only one recessed seam.
  cuts.push(cuts[0]+n);
  let start=cuts[0];
  for(let j=1;j<cuts.length;j++) {
    while(start<cuts[j]) {
      const end=Math.min(start+Math.ceil(n/2),cuts[j]);
      const wedge=[centre];
      for(const p of points) {
        const u=p[2]<start?p[2]+n:p[2];
        if(u>=start&&u<=end)wedge.push(p);
      }
      stamp(outline(wedge)); start=end;
    }
  }
}

// Bin the upper faces once. At runtime only the triangles under the player's
// feet are tested, including both slabs where neighbouring rocks overlap.
interface Face {
  x:number;y:number;z:number;slab:object|null;
  ux:number;uy:number;vx:number;vy:number;dz:number;ez:number;
}
function rockSurfaces(width:number,height:number,north:number){
  const cells=new Map<number,Face[]>(),stride=width+2;
  function add(positions:ArrayLike<number>,index:ArrayLike<number>,slab:object|null=null){
    for(let i=0;i<index.length;i+=3){
      const a=3*index[i],b=3*index[i+1],c=3*index[i+2];
      const x=positions[a],y=positions[a+2],z=positions[a+1];
      const bx=positions[b]-x,by=positions[b+2]-y,cx=positions[c]-x,cy=positions[c+2]-y;
      const det=bx*cy-by*cx;
      // Map Y is scene Z, so an upward-facing triangle winds clockwise.
      if(slab ? Math.abs(det)<1e-9 : det>=-1e-9)continue;
      const face={x,y,z,slab,ux:cy/det,uy:-cx/det,vx:-by/det,vy:bx/det,
        dz:positions[b+1]-z,ez:positions[c+1]-z};
      const x0=Math.max(0,Math.floor(x+Math.min(0,bx,cx))),x1=Math.min(width,x+Math.max(0,bx,cx));
      const y0=Math.max(north,Math.floor(y+Math.min(0,by,cy))),y1=Math.min(height,y+Math.max(0,by,cy));
      for(let u=x0;u<=x1;u++)for(let v=y0;v<=y1;v++){
        const key=u+v*stride;
        if(!cells.has(key))cells.set(key,[]);
        cells.get(key)!.push(face);
      }
    }
  }
  function rockHeight(x:number,y:number,ground:Ground){
    const faces=cells.get(Math.floor(x)+Math.floor(y)*stride);
    if(!faces)return 0;
    // All faces of one slab are consecutive. Where only the high end of
    // a tilted slab projects onto the trail, keep the floor below it.
    let top=-Infinity,slab=null,low=Infinity,high=-Infinity,floor;
    for(const f of faces){
      const dx=x-f.x,dy=y-f.y,u=dx*f.ux+dy*f.uy,v=dx*f.vx+dy*f.vy;
      if(u< -1e-7||v< -1e-7||u+v>1.0000001)continue;
      const z=f.z+u*f.dz+v*f.ez;
      if(!f.slab){top=Math.max(top,z);continue}
      if(slab!==f.slab){
        floor??=ground(x,y);
        if(low<=floor+head)top=Math.max(top,high);
        slab=f.slab;low=high=z;
      }else{
        low=Math.min(low,z);
        high=Math.max(high,z);
      }
    }
    if(slab&&floor!==undefined&&low<=floor+head)top=Math.max(top,high);
    // Only the exposed crown is a landing spot. Keep the flared
    // underwater bases out of the player's wading path.
    return top<waterLevel?0:Math.max(0,top-(floor??ground(x,y)));
  }
  return {add,rockHeight};
}

// Only static faces and contours belong to the shared map. A saved ground
// callback would retain the first room and reuse its live bridge height.
interface Contours {polygons:number[][][];rockHeight:(x:number,y:number,ground:Ground)=>number}
const contours=new WeakMap<Terrain,Contours>();
export async function prepareRockObstacles(layout:Terrain,buildInBatches:(steps:Iterator<unknown,Contours>)=>Promise<Contours>){
  if(!contours.has(layout))contours.set(layout,await buildInBatches(projectRocks(layout)));
}

export function rockContours(layout:Terrain,add:{polygon(hull:number[][],label:string):void}) {
  if(!contours.has(layout))contours.set(layout,buildNow(projectRocks(layout)));
  const {polygons,rockHeight}=contours.get(layout)!;
  for(const hull of polygons) add.polygon(hull,'rock');
  return rockHeight;
}

export function rockObstacles(layout:Terrain,add:Parameters<typeof rockContours>[1],ground:Ground):Ground {
  const rockHeight=rockContours(layout,add);
  return (x,y)=>rockHeight(x,y,ground);
}

function* projectRocks(layout:Terrain):Generator<void,Contours> {
  const ground:Ground=(x,y)=>surface(layout,x,y);
  const transform=new T.Matrix4(), polygons:number[][][]=[];
  const rocks=layout.edges?cliffGroups(layout):[];
  yield;
  const {width=192,height=128}=layout;
  const north=layout.sceneData?caveNorth:0;
  const surfaces=rockSurfaces(width,height,north);
  riverRockFaces(layout,(_,positions,index)=>surfaces.add(positions,index));
  yield;
  const bounds=new T.Box3();
  const stamp=(hull:number[][])=>{
    if(hull.length<3 || hull.every(p=>p[0]<0) || hull.every(p=>p[1]<north)
      || hull.every(p=>p[0]>width) || hull.every(p=>p[1]>height)) return;
    polygons.push(hull.map(([x,y])=>[x,y]));
  };
  for(const wall of rocks) {
    const {vertices:position,index}=wall,vertexCount=position.length/3;
    // The first side triangle in sandstone() starts with a vertical edge.
    // Its index stride is the number of stations around each ring.
    const count=index[1]-index[0];
    // The sandstone model omits its bottom cap. Close it when measuring
    // vertical clearance, including on inverted slabs.
    const closed=[...index];
    for(let j=1;j<count-1;j++)closed.push(0,j,j+1);
    const localBounds=new T.Box3().setFromArray(position);
    const land=new Float64Array(vertexCount);
    const world=new Float64Array(vertexCount*3);
    const vertices=Array.from({length:vertexCount},()=>new T.Vector3());
    for(let i=0;i<wall.count;i++) {
      if(i%16===0)yield;
      transform.fromArray(wall.matrices,i*16);
      transform.elements[12]+=96; transform.elements[14]+=64;
      bounds.copy(localBounds).applyMatrix4(transform);
      if(bounds.max.x<0 || bounds.max.z<north || bounds.min.x>width || bounds.min.z>height) continue;
      const atCave=north<0 && bounds.min.z<1 && bounds.max.x>=caveWest && bounds.min.x<=caveEast;
      if(bounds.max.z<0 && !atCave)continue;
      const seams:number[][][]=Array.from({length:count},()=>[]), points:number[][]=[];
      // Half-integer station numbers tag the edges between two seams.
      const push=(x:number,y:number,j:number,k:number)=>{
        const i=j%count,q=k%count;
        const station=i===q?i:(i+1)%count===q?i+.5:q+.5;
        const point=[x,y,station];points.push(point);
        if(i===q) seams[i].push(point);
      };
      let lowest=Infinity;
      for(let j=0;j<vertices.length;j++) {
        const p=vertices[j].fromArray(position,j*3).applyMatrix4(transform);
        p.toArray(world,j*3);
        land[j]=ground(p.x,p.z);
        p.y-=land[j];
        lowest=Math.min(lowest,p.y);
        if(p.y>=step && p.y<=head) push(p.x,p.z,j,j);
      }
      // A slab entirely above head height is a ceiling. Using its top
      // as the floor would block the passage underneath.
      if(lowest>head) continue;
      if(atCave && wall.name==='Canyon_Strata')surfaces.add(world,closed,{});
      else surfaces.add(world,index);
      for(let j=0;j<index.length;j++) {
        const u=index[j], v=index[j%3===2?j-2:j+1], a=vertices[u], b=vertices[v];
        // Adjacent faces traverse their shared edge in opposite directions.
        if(b.y<=a.y || a.y>=head || b.y<=step) continue;
        for(const h of cutsAt) {
          if(a.y>=h || b.y<=h) continue;
          let f=(h-a.y)/(b.y-a.y);
          const dx=b.x-a.x,dz=b.z-a.z;
          // Correct long-edge cuts where the bank curves between vertices.
          if(dx*dx+dz*dz>1) {
            const err=ground(a.x+dx*f,a.z+dz*f)-land[u]-(land[v]-land[u])*f;
            f=Math.max(0,Math.min(1,f+err/(b.y-a.y)));
          }
          push(a.x+dx*f,a.z+dz*f,u,v);
        }
      }
      if(points.length<3) continue;
      addBody(stamp,points,seams);
    }
  }
  return {polygons,rockHeight:surfaces.rockHeight};
}

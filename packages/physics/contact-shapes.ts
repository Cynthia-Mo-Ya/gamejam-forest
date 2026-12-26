import type {Point} from '../core/math.ts';
import type {Obstacle} from '../world/obstacles.ts';
import type {DisplayBed} from '../gameplay/tailgate.ts';

export type Line=ReturnType<typeof segment>;
export interface Contact {depth:number;label:string;nx:number;ny:number}
export interface Trunk extends Point {
  cut?:boolean;index?:number;kind?:string;rootOffset?:number;scale?:number;wood?:{radius:number};
}
interface Bounds extends Obstacle {
  label:string;x0:number;y0:number;x1:number;y1:number;
  displayId?:number;stand?:DisplayBed;
}
export interface Polygon extends Bounds {
  edges:Line[];axisAligned?:boolean;tree?:never;r?:never;
}
export interface Capsule extends Bounds,Line {
  tree?:Trunk;edges?:never;axisAligned?:never;
}
export type Shape=Capsule|Polygon;
const {min,max,sqrt}=Math;

export function segment(ax:number,ay:number,bx:number,by:number,r:number,label:string){
  const dx=bx-ax,dy=by-ay;
  return {ax,ay,dx,dy,inv:1/(dx*dx+dy*dy||1),r,label};
}
export function along(x:number,y:number,line:Line){
  return max(0,min(1,((x-line.ax)*line.dx+(y-line.ay)*line.dy)*line.inv));
}
export function lineContact(hit:Contact,x:number,y:number,r:number,line:Line,width=line.r){
  const {ax,ay,dx,dy}=line;
  const radius=r+width;
  const t=along(x,y,line);
  const u=x-ax-t*dx,v=y-ay-t*dy,d=u*u+v*v;
  if(d>=radius*radius)return;
  const length=sqrt(d);
  if(radius-length>hit.depth){
    hit.depth=radius-length;hit.label=line.label;
    hit.nx=length?u/length:1;hit.ny=length?v/length:0;
  }
}
// Use closest point on an edge for rounded corners. A convex interior test
// also catches a frame starting just inside an edge after turning.
export function polygonContact(hit:Contact,x:number,y:number,r:number,shape:Polygon){
  let inside=true,dist=Infinity,nx=0,ny=0;
  for(const edge of shape.edges){
    const {ax,ay,dx,dy,inv}=edge;
    const px=x-ax,py=y-ay;
    if(dx*py<dy*px)inside=false;
    const t=min(1,max(0,(px*dx+py*dy)*inv));
    const u=px-dx*t,v=py-dy*t,d=u*u+v*v;
    if(d<dist){
      dist=d;nx=u;ny=v;
      if(!d){nx=dy*sqrt(inv);ny=-dx*sqrt(inv)}
    }
  }
  if(!inside&&dist>=r*r)return;
  const length=sqrt(dist)*(inside?-1:1);
  if(r-length>hit.depth){
    hit.depth=r-length;hit.label=shape.label;
    hit.nx=nx/(length||1);hit.ny=ny/(length||1);
  }
}

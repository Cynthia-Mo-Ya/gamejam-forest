import type {Geography,Ground} from '../core/geography.ts';
import {surface as groundHeight} from './travel.ts';
const {cos,sin}=Math;
// [centre x, centre z, width, depth, tabletop height] in den-local metres.
// The two cabinets flank the walkable bedroll.
export const nightstands=[
  [-1.96,-.38,.89,.82,.96],
  [2.14,-.43,1.11,.92,.89]
];

export const origin=(layout:Geography)=>layout.nodes?.D??{x:70,y:15};

// Local coordinates are [east, south, half width, half depth, yaw, bottom,
// top]. These interlocking buttresses support the vault on three sides.
// The two front stones leave a south-facing opening about 5.5 m wide.
export const walls=[
  [-5.62,1.74,2.25,2.72,-.18,-1.12,2.64],
  [-4.57,-1.62,2.46,2.31,.28,-1.32,3.44],
  [-2.61,-3.29,2.49,1.68,-.06,-1.64,3.91],
  [.51,-3.92,2.52,1.51,.04,-1.68,3.28],
  [3.29,-2.98,2.19,1.93,.21,-1.86,3.46],
  [5.41,-.99,2.21,2.64,-.25,-1.85,2.58],
  [5.78,2.13,2.22,2.57,.1,-1.58,2.21],
  [-4.23,3.74,1.42,1.32,.08,-.76,2.13],
  [4.34,3.55,1.43,1.26,-.09,-1.3,2.61],
  [-6.51,3.96,1.29,1.1,.19,-.85,1.22],
  [6.42,4.1,1.27,.96,-.14,-1.38,.66],
  [-3.14,4.32,.52,.67,.25,-.42,.64],
  [3.26,4.41,.67,.71,-.23,-.86,.53],
  [-2.32,-1.99,.78,.73,.27,-.68,.84],
  [2.25,-1.79,.81,.74,-.16,-.63,.68]
];
// The convex outer course is both a rendered ring and the collision contour.
export const rim=[[1,.31],[.68,.88],[.14,1],[-.57,.94],[-.96,.52],[-1,-.37],
  [-.68,-.88],[-.09,-1],[.64,-.89],[.97,-.46]];
export function outline([x,z,w,d,yaw]:number[]){
  return rim.map(([u,v])=>[x+w*u*cos(yaw)-d*v*sin(yaw),z+w*u*sin(yaw)+d*v*cos(yaw)]);
}
export function denObstacles(layout:Geography,add:{polygon(points:number[][],label:string):{hop?:number;profile?:Ground}}){
  const {x,y}=origin(layout);
  const base=groundHeight(layout,x,y)-.055;
  for(const [u,v,w,d,h] of nightstands){
    const side=add.polygon([[1,1],[-1,1],[-1,-1],[1,-1]].map(([a,b])=>[x+u+a*w/2,y+v+b*d/2]),'Den_Nightstand');
    side.hop=h;
    side.profile=(a,b)=>base+h-groundHeight(layout,a,b);
  }
  for(const row of walls){
    const face=add.polygon(outline(row).map(([u,v])=>[x+u,y+v]),'Den_Cave');
    if(row[6]<2){
      face.hop=row[6];
      face.profile=(u,v)=>base+row[6]-groundHeight(layout,u,v);
    }
  }
}

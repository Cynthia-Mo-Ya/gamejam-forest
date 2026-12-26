import type {Ground} from '../../packages/core/geography.ts';
import type {Valley} from '../data/valley.ts';
import type {Place} from '../../packages/simulation/state.ts';
interface Feet extends Place {rescue?:unknown;onBed?:boolean;onRock?:boolean;defeat?:unknown;hp?:number;air?:number}
import * as T from '../vendor/three.module.min.js';
import {effects} from '../gpu/effects.ts';
import {terrainGrid} from './landscape/terrain-grid.ts';
import {deckAt,trunkHeight} from '../../packages/gameplay/travel.ts';

// A cell plus two neighbours on each side covers the whole disc even
// where the terrain uses its finest (half-metre) spacing.
const pad=2,segments=2*pad+1,clearance=.015;

export function footShadows(terrain:T.Object3D,layout:Valley,ground:Ground,map:T.Texture){
  const surface=terrainGrid(terrain);
  if(!surface)throw Error('林场缺少地表网格');
  const grid=surface;
  const rooms=Object.values(layout.buildings_minxy_maxxy);
  function create(opacity:number,radius=.54){
    const geometry=new T.PlaneGeometry(2,2,segments,segments);
    for(const channel of [geometry.attributes.position,geometry.attributes.uv]){
      const buffer=channel instanceof T.InterleavedBufferAttribute?channel.data:channel;
      buffer.setUsage(T.StreamDrawUsage);
    }
    const material=new T.MeshBasicMaterial({map,color:0x221308,transparent:true,opacity,depthWrite:false});
    // The patch extends past the disc. Don't stretch the outermost texels.
    if(!effects)material.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',
        '#include <map_fragment>\nif (distance(vMapUv, vec2(.5)) > .5) discard;');
    };
    const mesh=new T.Mesh(geometry,effects?effects.contactShadow(material):material);
    mesh.name='DoudouContact';
    mesh.userData.radius=radius;
    return mesh;
  }

  // The movement surface includes clearance. Bare paws and their shadows
  // need the actual triangles, floorboards or bridge under their own feet.
  const indoorAt=(x:number,y:number)=>rooms.find(([w,n,e,b])=>x>w&&x<e&&y>n&&y<b);
  function height(x:number,y:number){
    const bridge=deckAt(layout,x,y),room=indoorAt(x,y);
    if(bridge)return bridge[0]==='M'?trunkHeight(bridge[1],x,y-bridge[1].y):.125;
    if(room)return room===layout.buildings_minxy_maxxy.cabin ? .249 : ground(x,y);
    return grid.height(x-96,y-64);
  }

  function place(mesh:ReturnType<typeof create>,s:Feet,root:T.Object3D,floor?:number){
    if(!mesh.visible)return;
    const {radius}=mesh.userData;
    const x=s.rescue?root.position.x+96:s.x,y=s.rescue?root.position.z+64:s.y;
    const raised=s.onBed||s.onRock,down=s.defeat&&!s.hp;
    const bridge=deckAt(layout,x,y);
    const indoors=indoorAt(x,y);
    const soil=!raised&&!indoors&&!bridge;
    const trunk=!raised&&bridge?.[0]==='M'?bridge[1]:null;
    const dx=x-96,dz=y-64;
    // Turning in place doesn't move the footprint or change its UVs.
    if(soil&&!down&&mesh.userData.onSoil&&mesh.position.x===dx&&mesh.position.z===dz)return;
    mesh.userData.onSoil=soil&&!down;
    let h;
    if(soil)h=(floor??grid.height(dx,dz))+clearance;
    else if(raised||indoors)h=(floor??ground(x,y))+(raised?s.air??0:0)+.01;
    else if(trunk)h=trunkHeight(trunk,x,y-trunk.y)+.022;
    else h=.125+.012; // flagstones sit above the approach ramp
    mesh.position.set(dx,h,dz);
    // poseDefeat shifts, tilts and stretches a flat patch under the torso.
    mesh.rotation.set(-Math.PI/2,down?-s.yaw:0,0,'YXZ');
    mesh.scale.set(down?.65:radius,down?.45:radius,1);

    const {position,uv}=mesh.geometry.attributes;
    const start=mesh.userData.onSoil?grid.patch(dx,dz,pad):null;
    for(let row=0,k=0;row<=segments;row++)for(let col=0;col<=segments;col++,k++){
      let u=2*col/segments-1,v=1-2*row/segments,lift=0;
      if(start!==null){
        // Both grids use PlaneGeometry's diagonal. Copy the actual triangles
        // and project the round texture straight down, independent of yaw.
        const i=start+row*grid.cols+col,p=grid.position;
        u=(p.getX(i)-dx)/radius;
        v=(dz-p.getZ(i))/radius;
        lift=p.getY(i)+clearance-h;
      }else if(trunk&&!down){
        lift=trunkHeight(trunk,x+u*radius,y-v*radius-trunk.y)+.022-h;
      }
      position.setXYZ(k,u,v,lift);
      uv.setXY(k,.5+.5*u,.5+.5*v);
    }
    position.needsUpdate=uv.needsUpdate=true;
    mesh.geometry.computeBoundingSphere();
  }
  return {create,place,height};
}

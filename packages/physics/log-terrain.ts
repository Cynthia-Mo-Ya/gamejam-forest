import type {BridgeState,Geography,Ground} from '../core/geography.ts';
import type {WorldConstructor} from './rapier.ts';
import type {FixedObstacle} from './rapier-shapes.ts';
import type {Shape} from './contact-shapes.ts';
import type {Solver,Tree} from './timber-types.ts';
import {clamp} from '../core/math.ts';
import {fellingPreview,stumpTop,type PreviewState} from '../gameplay/harvest.ts';
import {logHalf as half} from '../gameplay/carry.ts';
import {Body,Cylinder,Heightfield,Quaternion,Vec3} from './bodies.ts';

const {hypot,PI}=Math;
const X=new Vec3(1,0,0),Y=new Vec3(0,1,0),edgePadding=.07;
export type Obstacles=(x:number,y:number)=>readonly Shape[];

// Unlike the shared horizontal map index, rigid bodies belong to exactly
// one solver. Previewing a cut must never add a collider to that solver.
export function logTerrain(layout:Geography,ground:Ground,obstacles:Obstacles,PhysicsWorld:WorldConstructor,solver:()=>Solver){
  const tiles=new Map<string,{x:number;z:number;floor:Body}>();
  const solids=new Map<Shape,FixedObstacle[]>();
  let deckReady=layout.treeBridge?.phase==='open';

  // Only build terrain and obstacles in the neighbourhood of moving wood.
  // During a wind-up these bodies stay outside the world. At impact recheck
  // live obstacles and register them in the usual order (including in LAN).
  const floors=new Map<string,Body>(),partsByItem=new Map<Shape,FixedObstacle[]>();
  const cutShapes=new Map<Tree,ReturnType<typeof shapesFor>>();
  function shapesFor(tree:Tree){
    const radius=clamp((tree.scale||1)*tree.wood.radius,.19,.32),height=stumpTop(tree);
    return {radius,height,log:new Cylinder(radius,radius,2*half,14),
      stump:new Cylinder(radius*1.13,radius*1.35,height,14)};
  }
  const previewTerrain=fellingPreview<Tree>(tree=>{
    cutShapes.set(tree,shapesFor(tree));
    terrain({x:tree.x,z:tree.y},2,true);
  },()=>{
    floors.clear();partsByItem.clear();cutShapes.clear();
  });
  function floorBody(x:number,z:number){
    const data=Array.from({length:17},(_,i)=>Array.from({length:17},(_,j)=>ground(x+i,z+16-j)));
    const shape=new Heightfield(data,{elementSize:1});
    return new Body({shape,position:new Vec3(x,0,z+16),quaternion:new Quaternion().setFromAxisAngle(X,-PI/2)});
  }
  function tile(x:number,z:number,preview=false){
    const id=x+','+z;
    if(tiles.has(id)||preview&&floors.has(id))return;
    const floor=floors.get(id)??floorBody(x,z);
    if(preview)floors.set(id,floor);
    else{
      floors.delete(id);
      tiles.set(id,{x,z,floor});
      solver().addBody(floor);
    }
    for(let a=x;a<x+16;a+=4)for(let b=z;b<z+16;b+=4){
      for(const item of obstacles(a,b))addSolid(item,preview);
    }
  }
  function addSolid(item:Shape,preview=false){
    if(item.stand||solids.has(item)||item.tree?.cut||item.label==='NoParking'||
      item.label==='Standing_Cedar'&&deckReady)return;
    const parts=partsByItem.get(item)??makeParts(item);
    if(preview){partsByItem.set(item,parts);return}
    partsByItem.delete(item);
    const world=solver();
    for(const body of parts)world.addBody(body);
    solids.set(item,parts);
  }
  function makeParts(item:Shape){
    // A timber dropped across a tabletop needs the full top surface, not
    // four narrow strips around the perimeter. These fixtures are axis-aligned.
    if((item.axisAligned||item.cylinder)&&Number.isFinite(item.hop)){
      const {x0,x1,y0,y1,hop}=item,x=(x0+x1)/2,y=(y0+y1)/2;
      const roll=item.cylinder;
      const body=roll?PhysicsWorld.obstacle({
        radius:roll.radius,height:2*roll.length,sides:24,
        position:new Vec3(x,roll.center,y),
        quaternion:new Quaternion().setFromAxisAngle(Y,-roll.yaw).mult(
          new Quaternion().setFromAxisAngle(X,PI/2-Math.atan(roll.rise)))
      }):PhysicsWorld.obstacle({
        box:new Vec3((x1-x0)/2,hop/2,(y1-y0)/2),
        position:new Vec3(x,ground(x,y)+hop/2,y)
      });
      return [body];
    }
    const parts=[];
    for(const line of item.edges||[item]){
      const {ax,ay,dx,dy,r}=line;
      const cx=ax+dx/2,cz=ay+dy/2,len=hypot(dx,dy);
      const radius=item.tree?r*.83:Math.max(edgePadding,r);
      const height=item.tree?6:Number.isFinite(item.hop)?item.hop:(item.edges||item.label==='Wall')?3:1.1;
      const shape=len?{box:new Vec3(len/2+radius,height/2+.15,radius)}:{radius,height:height+.3,sides:10};
      const body=PhysicsWorld.obstacle({...shape,position:new Vec3(cx,ground(cx,cz)+height/2-.15,cz),
        quaternion:new Quaternion().setFromAxisAngle(Y,-Math.atan2(dy,dx))});
      parts.push(body);
    }
    return parts;
  }
  function terrain(p:Pick<Vec3,'x'|'z'>,reach=2,preview=false){
    for(const x of [p.x-reach,p.x+reach])for(const z of [p.z-reach,p.z+reach])tile(16*Math.floor(x/16),16*Math.floor(z/16),preview);
  }

  function cut(tree:Tree){
    for(const item of obstacles(tree.x,tree.y))if(item.tree===tree){
      for(const body of solids.get(item)||[])solver().removeBody(body);
      solids.delete(item);
    }
    return cutShapes.get(tree)??shapesFor(tree);
  }

  function tick(s:PreviewState<Tree> & {treeBridge?:BridgeState}){
    if(!deckReady&&s.treeBridge?.phase==='open'){
      previewTerrain(null);
      deckReady=true;
      const m=layout.nodes?.M;
      // A log carried to the river may already have cached the bare bed.
      for(const [item,parts] of solids)if(item.label==='Standing_Cedar'){
        for(const body of parts)solver().removeBody(body);
        solids.delete(item);
      }
      for(const [id,{x,z,floor}] of [...tiles]){
        if(!m||x>m.x+11||x+16<m.x-11||Math.abs(z+8-m.y)>11)continue;
        solver().removeBody(floor);
        tiles.delete(id);
        tile(x,z);
      }
    }
    previewTerrain(s);
  }

  function clear(){
    previewTerrain(null);
    tiles.clear();
    solids.clear();
    deckReady=layout.treeBridge?.phase==='open';
  }
  return {terrain,tick,clear,cut,addSolid};
}

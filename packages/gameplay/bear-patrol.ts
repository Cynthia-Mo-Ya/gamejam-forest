import type {Geography,BridgeSpan} from '../core/geography.ts';
import type {Point} from '../core/math.ts';
import {crossings,passable,riverX} from './travel.ts';

type Blocked=(x:number,y:number)=>boolean;
type Inside=(p:Point)=>boolean;
type Zone='ranger'|'brush'|'heavy'|'river'|'north'|'south';
export type PatrolStop=Point & {transit?:boolean};
type Rounds=Record<string,()=>Generator<PatrolStop,void>>;
export interface PatrolMap extends Geography {
  forest?:{foothills?:unknown[]};
  trees?:(Point & {protected?:boolean})[];
  home_yard_minxy_maxxy?:number[];
}
interface PatrolField {
  width?:number;blocked:Inside;
  clear(start:Point,goal:Point):boolean;
  reached(start:Point,goal:Point,radius:number):boolean;
}
interface Cell extends Point {key:number;prev?:Cell}

const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);

// Visit a stand of trees once, close enough to hear work on any of them.
// Keep stops in clear ground instead of aiming at the centre of a trunk.
function groveStops(trees:Point[],blocked:Blocked,safe:Inside,hearing:number,start:Point,exit:Point|undefined,inYard:Inside){
  function listeningSpot(tree:Point){
    // A tree inside the cabin fence can be heard from outside. A clear
    // spot next to its trunk may be on the wrong side of a long rail.
    const reach=inYard(tree)?hearing-1:2;
    for(let r=2;r<=reach;r++)for(let i=0;i<12;i++){
      const angle=i*Math.PI/6;
      const p={x:tree.x+r*Math.cos(angle),y:tree.y+r*Math.sin(angle)};
      if(!inYard(p)&&!blocked(p.x,p.y)&&!safe(p))return p;
    }
  }
  const stops:Point[]=[];
  for(const tree of trees){
    if(stops.some(p=>distance(p,tree)<hearing-1))continue;
    const stop=listeningSpot(tree);
    if(stop)stops.push(stop);
  }
  const path:Point[]=[];
  while(stops.length){
    const from=path.at(-1)??start;
    const next=stops.reduce((a,b)=>distance(a,from)<distance(b,from)?a:b);
    path.push(next);
    stops.splice(stops.indexOf(next),1);
  }
  // Untangle long backtracks left by nearest-first ordering. Reversing a
  // section keeps all the listening stops and only changes the two joins.
  if(exit)for(let i=0;i<path.length-1;i++)for(let j=i+1;j<path.length;j++){
    const a=path[i-1]??start,b=path[i],c=path[j],d=path[j+1]??exit;
    if(distance(a,c)+distance(b,d)<distance(a,b)+distance(c,d))
      path.splice(i,j-i+1,...path.slice(i,j+1).reverse());
  }
  return path;
}

// Follow the bends of the same lanes as the player. Keep the last few
// metres straight outside the parapets, even on the curved east approach.
function road(layout:Geography,key:string){
  const points:PatrolStop[]=[];
  for(const [x,y] of layout.edges?.[key]?.path??[]){
    const p={x,y,transit:true};
    if(!points.length||distance(points[points.length-1],p)>9)points.push(p);
  }
  return points;
}

export function patrolRounds(layout:PatrolMap,blocked:Blocked,safe:Inside,hearing:number):Rounds{
  if(!layout.nodes||!layout.forest?.foothills?.length||!layout.trees?.length)return {};
  const nodes=layout.nodes,spans=crossings(layout);
  const [west,northEdge,east,southEdge]=layout.home_yard_minxy_maxxy??[];
  const inYard:Inside=p=>p.x>=west&&p.x<=east&&p.y>=northEdge&&p.y<=southEdge;
  const loadingArea=(nodes.B.x+nodes.N.x)/2;
  const groups:Record<Zone,Point[]>={ranger:[],brush:[],heavy:[],river:[],north:[],south:[]};
  for(const t of layout.trees){
    if(t.protected||safe(t))continue;
    const north=t.y<nodes.M.y;
    if(t.x>riverX(layout,t.y))groups[north?'north':'south'].push(t);
    else if(t.x>loadingArea)groups[north?'heavy':'river'].push(t);
    else groups[t.y<nodes.W.y?'ranger':'brush'].push(t);
  }
  const woods=(key:Zone,from:Point,exit?:Point)=>groveStops(groups[key],blocked,safe,hearing,from,exit,inYard);
  const {B,N,F,Q,X,J,C,A,K,W}=nodes, junction=nodes[0]??X;
  const {U,M}=spans;
  const end=(span:BridgeSpan,side:number)=>({x:span.x+side*(span.halfLength+5),y:span.y,transit:true});
  const stone=[end(U,-1),end(U,1)],trunk=[end(M,-1),end(M,1)];
  const northRoad=road(layout,'0U').filter(p=>p.x>junction.x&&p.x<stone[0].x-4);
  const eastRoad=road(layout,'UF').filter(p=>p.x>stone[1].x&&p.y>U.y+3);
  const back=[...eastRoad].reverse().concat(stone[1],stone[0]);
  const ranger=[C,...woods('ranger',C),A],brush=[K,...woods('brush',K),W];
  const north=woods('north',stone[1],F),south=woods('south',trunk[1],F);
  const westNorth=woods('heavy',trunk[0],B),westSouth=woods('river',X,J);

  // Resolve a crossing only upon reaching its fork. If the tree falls
  // during a crossing, finish the current leg instead of turning in water.
  return {
    *ranger(){yield* ranger},
    *brush(){yield* brush},
    *heavy(){
      yield B;yield N;yield junction;
      yield* northRoad;yield* stone;yield* north;yield F;
      if(passable(layout,'M'))yield* [trunk[1],trunk[0]];
      else yield* back;
      yield* westNorth;
    },
    *river(){
      yield Q;yield junction;
      if(passable(layout,'M')){
        yield X;yield* trunk;yield* south;
      }else{
        yield* northRoad;yield* stone;yield* eastRoad;yield F;
        yield* [...south].reverse();
      }
      yield F;yield* back;
      yield X;yield* westSouth;yield J;
    }
  };
}

// Long guardrails and yard fences can require moving away from the stop.
// The local search then returns an empty path every tick. Only for a
// stalled patrol, try a wider metre grid, nearest-to-goal cells first.
// Spread the work across ticks and bound it even for sealed-off stops.
export function* patrolBypass(start:Point,goal:Point,field:PatrolField,firstStep=1):Generator<void,Point[]>{
  const {width,blocked,clear,reached}=field;
  const stride=(width??512)+2;
  const buckets:Cell[][]=[[{x:start.x,y:start.y,key:0}]],seen=new Set([0]);
  let next=0;
  for(let n=0;n<4096&&next<buckets.length;n++){
    if(n&&n%128===0)yield;
    const here=buckets[next].pop()!,step=n?1:firstStep;
    if(reached(here,goal,2)&&clear(here,goal)){
      const path:Point[]=[];
      for(let p=here;p.prev;p=p.prev)path.push({x:p.x,y:p.y});
      return path;
    }
    for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
      const key=here.key+dx+stride*dy;
      if(seen.has(key))continue;
      const x=here.x+dx*step,y=here.y+dy*step,p={x,y,key,prev:here};
      if(blocked(p)){
        seen.add(key);
        continue;
      }
      if(!clear(here,p))continue;
      seen.add(key);
      const cost=Math.floor(distance(p,goal));
      (buckets[cost]??=[]).push(p);
      next=Math.min(next,cost);
    }
    while(next<buckets.length&&!buckets[next]?.length)next++;
    // The woodpile and a fence post leave less than a metre to turn.
    // Retry only an isolated start, keeping the rest of the grid intact.
    if(!n&&next===buckets.length&&firstStep===1)return yield* patrolBypass(start,goal,field,.75);
  }
  return [];
}

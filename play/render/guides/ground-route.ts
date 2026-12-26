import type {Destination,GameState} from '../../../packages/simulation/state.ts';
import type {Point} from '../../../packages/core/math.ts';
import type {Geography} from '../../../packages/core/geography.ts';
import {crossings,passable,riverX} from '../../../packages/gameplay/travel.ts';

type Rider=Pick<GameState,'x'|'y'|'target'|'driving'|'cargo'|'carrying'>;
interface Junction extends Point {
  links:{to:Junction;length:number;trunk:boolean}[];cost:number;next:Junction|null;
}
interface Step extends Point {g:number;f:number;parent?:Step}
export type CanWalk=(x:number,y:number)=>boolean;

const distance=(a:Point,b:Point)=>Math.hypot(b.x-a.x,b.y-a.y);
const point=({x,y}:Point)=>({x,y});

// Follow authored bends on freight roads. In particular, the mountain
// switchback cannot be replaced with a straight segment up the hillside.
function roadNetwork(layout:Geography){
  const nodes=new Map<string,Junction>();
  function vertex(x:number,y:number){
    const key=x+','+y;
    if(!nodes.has(key))nodes.set(key,{x,y,links:[],cost:Infinity,next:null});
    return nodes.get(key)!;
  }
  for(const [id,edge] of Object.entries(layout.edges??{})){
    let prev:Junction|undefined;
    for(const [x,y] of edge.path){
      const v=vertex(x,y);
      if(prev){
        const length=distance(prev,v),trunk=id==='XM'||id==='MF';
        prev.links.push({to:v,length,trunk});
        v.links.push({to:prev,length,trunk});
      }
      prev=v;
    }
  }
  function nearest(p:Point){
    let best:Junction|undefined,range=Infinity;
    for(const v of nodes.values()){
      const d=distance(v,p);
      if(d<range){range=d;best=v}
    }
    return best;
  }
  let last:Junction|undefined,allowTrunk:boolean;
  return (start:Point,goal:Point,allow:boolean)=>{
    const end=nearest(goal);
    if(!end)return [];
    if(end!==last||allow!==allowTrunk){
      last=end;allowTrunk=allow;
      for(const v of nodes.values()){v.cost=Infinity;v.next=null}
      end.cost=0;
      const queue=[end];
      for(let i=0;i<queue.length;i++){
        const v=queue[i];
        for(const {to,length,trunk} of v.links){
          if(trunk&&!allow||to.cost<=v.cost+length)continue;
          to.cost=v.cost+length;to.next=v;queue.push(to);
        }
      }
    }
    // Join on the approach side of the nearest road, not at a point
    // behind the player. This keeps the first dash facing forward.
    let join:Junction|null=null,best=Infinity;
    const radius=distance(start,nearest(start)!)+6;
    for(const v of nodes.values()){
      if(!Number.isFinite(v.cost)||distance(start,v)>radius)continue;
      const score=distance(start,v)+v.cost*.8;
      if(score<best){join=v;best=score}
    }
    const path=[];
    for(let v:Junction|null=join;v;v=v.next)path.push(point(v));
    return path;
  };
}

export function groundRoute(layout:Geography,canWalk:CanWalk){
  const roads=roadNetwork(layout),spans=crossings(layout),bridges=Object.entries(spans);
  const valid=(x:number,y:number)=>(Math.abs(x-riverX(layout,y))>=6.8||bridges.some(([id,b])=>
    passable(layout,id)&&Math.abs(y-b.y)<=b.halfWidth-.18&&Math.abs(x-b.x)<=b.halfLength))&&canWalk(x,y);
  function clear(a:Point,b:Point){
    const n=Math.ceil(distance(a,b)/.36);
    for(let i=1;i<=n;i++)if(!valid(a.x+(b.x-a.x)*i/n,a.y+(b.y-a.y)*i/n))return false;
    return true;
  }
  // A tree or parked vehicle can occupy the goal. Approach from the near
  // side, and never snap either endpoint onto an unwalkable grid square.
  function accessible(p:Point,from:Point){
    if(valid(p.x,p.y))return point(p);
    const toward=Math.atan2(from.y-p.y,from.x-p.x);
    for(let r=.75;r<=5;r+=.5)for(let i=0;i<16;i++){
      const angle=toward+i*Math.PI/8,x=p.x+Math.cos(angle)*r,y=p.y+Math.sin(angle)*r;
      if(valid(x,y))return {x,y};
    }
  }
  // Small local searches connect the player and the destination to the
  // road, or handle a short on-foot trip through the cabin and forest.
  function local(start:Point|undefined,goal:Point|undefined):Point[]{
    if(!start||!goal)return [];
    if(clear(start,goal))return [start,goal];
    const open:Step[]=[{...start,g:0,f:0}],seen=new Map<number,number>(),stride=layout.width??512;
    for(let work=0;open.length&&work<1200;work++){
      let pos=0;
      for(let i=1;i<open.length;i++)if(open[i].f<open[pos].f)pos=i;
      const here=open[pos],last=open.pop();
      if(pos<open.length)open[pos]=last!;
      if(distance(here,goal)<3&&clear(here,goal)){
        const path=[goal];
        for(let p:Step|undefined=here;p;p=p.parent){
          if(p.parent&&clear(path.at(-1)!,p.parent))continue;
          path.push(point(p));
        }
        return path.reverse();
      }
      for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
        if(!dx&&!dy)continue;
        const x=here.x+dx,y=here.y+dy,k=Math.round(y)*stride+Math.round(x);
        const g=here.g+Math.hypot(dx,dy);
        if((seen.get(k)??Infinity)<=g||!clear(here,{x,y}))continue;
        seen.set(k,g);
        open.push({x,y,g,parent:here,f:g+1.2*distance({x,y},goal)});
      }
    }
    return [];
  }

  function build(s:Rider,target:Destination){
    const start=accessible(s,target),goal=accessible(target,s);
    if(!start||!goal)return [];
    // The last bend under the mill is close in plan view but at a
    // different elevation. Keep the route on the switchback there.
    const mill=layout.nodes?.T;
    const close=mill&&distance(goal,mill)<6.2?12:42;
    if(distance(start,goal)<close&&!s.driving){
      const direct=local(start,goal);
      if(direct.length)return direct;
    }
    const open=passable(layout,'M');
    const freight=s.driving||s.carrying||s.cargo?.length;
    let road=roads(start,goal,!!(open||freight));
    if(!road.length)return local(start,goal);
    // A loaded player taking the central road will trigger the cedar.
    // End on dry land until the actual log is safe to cross.
    const m=spans.M;
    const stop=open?-1:road.findIndex(v=>Math.abs(v.x-m.x)<=m.halfLength+1&&Math.abs(v.y-m.y)<m.halfWidth);
    const waiting=stop>=0;
    if(waiting)road=road.slice(0,stop);
    if(!road.length)return [];
    if(road.length>1&&distance(start,road[1])<distance(road[0],road[1])+1&&clear(start,road[1]))road.shift();
    const head=local(start,road[0]);
    if(!head.length)return [];
    const tail=waiting?[]:local(road.at(-1),goal).slice(1);
    return [...head,...road.slice(1),...tail].filter((p,i,path)=>!i||distance(p,path[i-1])>.01);
  }
  // Positions and objectives are mutable. Remember values, not references,
  // and don't allocate a string or array on every frame of a steady route.
  let cache:{key?:string;stage?:number;driving:boolean;phase?:string;freight:boolean;
    origin:Point;destination:Point;points:Point[]}|undefined;
  return (s:Rider):Point[]=>{
    const t=s?.target;
    if(!t||!Number.isFinite(s.x)||!Number.isFinite(s.y)||!Number.isFinite(t.x)||!Number.isFinite(t.y))return [];
    const phase=layout.treeBridge?.phase,freight=!!(s.carrying||s.cargo?.length);
    if(!cache||cache.key!==t.key||cache.stage!==t.stage||cache.driving!==s.driving||cache.phase!==phase||
       cache.freight!==freight||distance(s,cache.origin)>1.25||distance(cache.destination,t)>.25){
      cache={key:t.key,stage:t.stage,driving:s.driving,phase,freight,
        origin:point(s),destination:point(t),points:build(s,t)};
    }
    return cache.points;
  };
}

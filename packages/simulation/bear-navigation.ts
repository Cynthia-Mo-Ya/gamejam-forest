import type {Point} from '../core/math.ts';
import type {Bear} from './bear-state.ts';
import type {GameState} from './state.ts';
import {d2 as distance,heading,point,offset} from '../core/math.ts';
import {vehicleGap,bearRadius} from '../physics/collision.ts';
import {blocksBarrier} from '../gameplay/bear-tactics.ts';
import {patrolRounds,patrolBypass,type PatrolStop,type PatrolMap} from '../gameplay/bear-patrol.ts';
import {bearContact,bearTravel,faceDistance,torsoRadius} from '../gameplay/bear-body.ts';
import {crossings,riverX} from '../gameplay/travel.ts';

interface Route {
  goal:Point;best:number;stalled:number;misses:number;
  search?:ReturnType<typeof patrolBypass>|null;path?:Point[]|null;
}
interface SearchPoint extends Point {prev:SearchPoint|null}
export type Blocked=(x:number,y:number,ignoreTrees?:boolean,bear?:boolean)=>boolean;
export type Safe=(p:Point)=>boolean;
export const hearingRadius=10;
const posts:Record<string,string>={ranger:'C',heavy:'B',brush:'K',river:'Q'};

// Route searches, iterator positions and obstacles belong to this map only.
// Other gameplay systems can request a move without taking ownership of a path.
export function bearNavigation(s:GameState,terrainBlocked:Blocked,safe:Safe,layout:PatrolMap){
  const blocked=(x:number,y:number,ignoreTrees=false)=>terrainBlocked(x,y,ignoreTrees,true)||blocksBarrier(s,x,y);
  const patrolRoutes=new WeakMap<Bear,Route>();
  // All displacement, including recoil, respects trunks, buildings and water.
  const clear=(a:Point,b:Point,ignoreTrees=false)=>{
    // A grazing trunk can fit between pursuit samples. Check short sight
    // lines more closely so the bear steps around it before committing.
    const gap=distance(a,b),steps=Math.ceil(gap/(b===s&&gap<5?.06:.18));
    for(let i=1;i<=steps;i++) {
      if(b===s && i===steps)break;
      const p=i/steps;
      if(blocked(a.x+(b.x-a.x)*p,a.y+(b.y-a.y)*p,ignoreTrees))return false;
    }
    return true;
  };
  function vehicleClear(p:Point) {
    return !s.truck||vehicleGap(p,s.truck)>=0;
  }
  // Keep the logger out of sight/path queries: the bear must still see
  // its target and be able to plan a route all the way to it.
  function stepBear(b:Bear|GameState,angle:number,amount:number){
    const dx=Math.cos(angle)*amount,dy=Math.sin(angle)*amount;
    const x=b.x+dx,y=b.y+dy;
    if(blocked(x,y,false))return 'terrain';
    if(b!==s){
      const p=point(x,y);
      if(safe(p)&&!safe(b))return 'terrain';
      if(s.driving&&!vehicleClear(p))return 'vehicle';
      for(const other of s.bears)if(other!==b&&other.visible!==false&&
        distance(p,other)<bearRadius*2-.02&&distance(p,other)<distance(b,other))return 'crowd';
    }
    const travel=s.driving||s.worldOnly||!('kind' in b)?1:bearTravel(b,s.x,s.y,-dx,-dy);
    if(travel<1){
      b.x+=dx*travel;b.y+=dy*travel;
      return 'player';
    }
    b.x=x;b.y=y;
    return '';
  }
  function slide(b:Bear|GameState,angle:number,amount:number) {
    const steps=Math.ceil(amount/.16);
    for(let i=0;i<steps;i++){
      if(stepBear(b,angle,amount/steps))return false;
    }
    return true;
  }
  // Crowd resolution deliberately ignores the second bear while separating
  // the pair. `slide` would see the overlap and leave both frozen in place.
  function separatePair(b:Bear,angle:number,amount:number) {
    const steps=Math.ceil(amount/.08);
    for(let i=0;i<steps;i++){
      const p=offset(b,angle,amount/steps);
      if((safe(p)&&!safe(b))||blocked(p.x,p.y,false))return false;
      if(s.driving?!vehicleClear(p):!s.worldOnly&&bearContact(b,s.x,s.y,torsoRadius,p.x,p.y))return false;
      Object.assign(b,p);
    }
    return true;
  }
  // Turns and changes of pose can sweep a shoulder over a stationary
  // player even without a translation. Move the bear back, never use
  // the player's landing recovery to teleport them out of a squeeze.
  function separate(b:Bear){
    if(s.worldOnly||s.driving||s.passenger)return;
    let h=bearContact(b,s.x,s.y);
    if(!h)return;
    const p=point(b.x,b.y);
    for(let i=0;i<4&&h;i++){
      p.x-=h.nx*(h.depth+.0001);p.y-=h.ny*(h.depth+.0001);
      h=bearContact(b,s.x,s.y,torsoRadius,p.x,p.y);
    }
    if(!h&&clear(b,p)){
      b.x=p.x;b.y=p.y;
      return;
    }
    // In a narrow gap keep the last clear stance if the new heading
    // would require backing through a trunk, railing or wall.
    if(!bearContact(b,s.x,s.y,torsoRadius,b.stepX,b.stepY,b.stepYaw)){
      b.x=b.stepX;b.y=b.stepY;b.yaw=b.stepYaw;
    }
  }
  // Local breadth-first steering, only when line of sight is obstructed.
  // The search seeks a visible exit, so a single tree never needs a full route.
  function detour(b:Point,goal:Point) {
    const directions=[0,1,-1,2,-2,3,-3,4].map(n=>offset(point(0,0),heading(b,goal)+n*Math.PI/4,.78));
    const queue:SearchPoint[]=[{x:b.x,y:b.y,prev:null}],visited=new Set([0]);
    let best=queue[0];
    for(let head=0;head<queue.length&&head<180;head++){
      const here=queue[head];
      if(distance(here,goal)<distance(best,goal))best=here;
      if(head && clear(here,goal)){best=here;break}
      for(const dir of directions){
        const x=here.x+dir.x,y=here.y+dir.y;
        const key=Math.round((x-b.x)*1.5)+256*Math.round((y-b.y)*1.5);
        if(visited.has(key))continue;
        visited.add(key);
        if(!blocked(x,y,false)&&!blocked((x+here.x)/2,(y+here.y)/2,false))
          queue.push({x,y,prev:here});
      }
    }
    const path=[];
    for(let p=best;p.prev;p=p.prev)path.push(point(p.x,p.y));
    return path.reverse();
  }
  // A local search cannot see the next bridge from a dead-end riverbank.
  // Approach the nearest usable span from outside its rails, then cross.
  const spans=layout.river_axis?Object.entries(crossings(layout)).map(([id,span])=>({id,...span})):[];
  function waypoint(b:Point,goal:Point){
    // The cabin's rear fence spans the entire south edge of the yard.
    // Round the outside corner instead of following a sound into the yard.
    const yard=layout.home_yard_minxy_maxxy;
    if(yard){
      const [west,north,east,south]=yard;
      if((b.y<south&&goal.y>south||b.y>south&&goal.y<north)&&
          Math.min(b.x,goal.x)<east&&Math.max(b.x,goal.x)>west){
        const x=b.x<(west+east)/2?west-2:east+2;
        if(b.y<=north&&b.x>west&&b.x<east)return point(x,north-2);
        if(b.y>=south&&b.x>west&&b.x<east)return point(x,south+1);
        return point(x,goal.y>south?south+1:north-2);
      }
    }
    // The middle crossing only exists after the scripted tree has settled.
    // Keep bears on the north bridge while its fall animation occupies the
    // river, so neither pathing nor an attack can cut across the water.
    const open=spans.filter(span=>span.id!=='M'||!s.treeBridge||s.treeBridge.phase==='open');
    if(!open.length)return goal;
    const from=b.x-riverX(layout,b.y),to=goal.x-riverX(layout,goal.y);
    if(from*to>=0&&Math.abs(from)>11)return goal;
    const cost=(p:Point)=>distance(b,p)+distance(p,goal);
    const span=open.reduce((a,c)=>cost(a)<cost(c)?a:c);
    const side=Math.sign(to),reach=span.halfLength+5;
    if((b.x-span.x)*side < 0&&Math.abs(b.y-span.y)>span.halfWidth-2)
      return point(span.x-side*reach,span.y);
    return point(span.x+side*reach,span.y);
  }
  function moveTo(b:Bear,goal:Point,speed:number,dt:number,free:boolean) {
    if(!free&&distance(b,goal)>6){
      const via=waypoint(b,goal);
      if(via!==goal){goal=via;free=clear(b,goal)}
      // Probe the next few metres instead of casting every search ray
      // across the entire valley toward a distant tree's solid centre.
      if(!free&&distance(b,goal)>7){
        goal=offset(b,heading(b,goal),7);free=clear(b,goal);
      }
    }
    // On a grazing pass, finish the short detour before casting again.
    // A fresh straight ray each frame can alternate between both sides.
    if(free&&(b.chasing||!b.path.length||b.repath<=0))b.path=[];
    else if(!b.path.length||b.repath<=0) {
      b.path=detour(b,goal);b.repath=.72;
    }
    const failed=!free&&!b.path.length;
    const next=b.path[0]||goal;
    b.yaw=heading(b,next);
    const x=b.x,y=b.y;
    slide(b,b.yaw,Math.min(distance(b,next),speed*dt));
    if(b.x===x&&b.y===y&&distance(b,next)>.16){
      // A grazing ray can miss a trunk by centimetres. Step around the
      // contact normal and recalculate instead of running in place.
      for(const angle of [.56,-.56,1.15,-1.15,1.65,-1.65]){
        slide(b,b.yaw+angle,Math.min(.5,speed*dt));
        if(b.x!==x||b.y!==y)break;
      }
      b.repath=0;
    }
    if(distance(b,next)<.15)b.path.shift();
    return failed;
  }
  // A player or vehicle can occupy a patrol stop or return waypoint.
  // Stay near the stop itself, even on a semi with a long trailer.
  function reached(b:Point,goal:Point,tolerance:number){
    const gap=distance(b,goal);
    if(gap<tolerance)return true;
    if(!s.driving)return !s.worldOnly&&distance(s,goal)<2.4&&distance(b,s)<3;
    return !!s.truck&&gap<4.5&&!vehicleClear(goal)&&vehicleGap(b,s.truck)<tolerance;
  }
  const patrolOccupied=(b:Bear,p:Point)=>s.driving?!vehicleClear(p):!s.worldOnly&&distance(s,p)<faceDistance(b);
  function followDetour(b:Bear,route:Route,speed:number,dt:number){
    if(route.search){
      const result=route.search.next();
      if(!result.done)return;
      route.search=null;
      route.path=result.value;
      if(!route.path.length){b.pause=.72;patrolRoutes.delete(b);return}
    }
    const next=route.path?.at(-1);
    if(!next||!route.path){patrolRoutes.delete(b);return}
    if(patrolOccupied(b,next)){patrolRoutes.delete(b);return}
    b.yaw=heading(b,next);
    b.walking=true;
    // Reach the tested corner before turning. A shortcut of just a few
    // centimetres can catch a railing and send the bear back to the start.
    const gap=distance(b,next),step=speed*dt;
    // A vehicle, barrier or player may have moved since planning.
    if(!slide(b,b.yaw,Math.min(step,gap)))patrolRoutes.delete(b);
    else if(gap<=step){
      route.path.pop();
      if(!route.path.length)patrolRoutes.delete(b);
    }
  }
  function patrolStep(b:Bear,goal:Point,speed:number,dt:number){
    const d=distance(b,s);
    if(!s.driving&&!s.worldOnly&&d<5&&d<distance(b,goal)){
      const angle=heading(b,goal),turn=heading(b,s)-angle;
      if(Math.cos(turn)>0&&Math.abs(Math.sin(turn))*d<2.35){
        const side=Math.sin(turn)<0?1:-1;
        for(const sign of [side,-side]){
          const via=offset(s,angle+sign*1.75,3);
          if(clear(b,via)){goal=via;break}
        }
      }
    }
    b.walking=true;
    return moveTo(b,goal,speed,dt,clear(b,goal));
  }
  function circuitStep(b:Bear,goal:Point,dt:number){
    let route=patrolRoutes.get(b);
    if(route?.goal!==goal){
      route={goal,best:Infinity,stalled:0,misses:0};
      patrolRoutes.set(b,route);
    }
    // A planned path may lead away from the goal for several seconds.
    // Each step is checked by slide, so only time stalls in local steering.
    if(route.search||route.path){
      if(!clear(b,goal)||distance(b,s)<5)return followDetour(b,route,2.4,dt);
      route.search=route.path=null;
      route.best=Infinity;
      route.misses=0;
    }
    const gap=distance(b,goal);
    if(gap<route.best-.4){route.best=gap;route.stalled=0}
    else route.stalled+=dt;
    // Empty local searches are costly. Reversing direction every tick can
    // also strand a bear even when each individual step succeeds.
    if(route.misses>=4||route.stalled>2.5){
      b.path=[];
      route.search=patrolBypass(b,goal,{
        width:layout.width,clear,reached,
        blocked:p=>safe(p)||blocked(p.x,p.y)||patrolOccupied(b,p)
      });
      return followDetour(b,route,2.4,dt);
    }
    route.misses=patrolStep(b,goal,2.4,dt)?route.misses+1:0;
  }
  // A return trail follows the same turns and bridge openings that the
  // bear actually used. Discard turns once there is a clear route home.
  function patrol(b:Bear,dt:number) {
    if(b.retreat){
      if(reached(b,b.home,.7)){
        b.retreat=false;b.trail.length=0;b.pause=1.4;b.legs=0;b.patrolGoal=null;
      }else{
        while(b.trail.length&&reached(b,b.trail[b.trail.length-1],.5))b.trail.pop();
        const flee=Math.max(0,b.safeFlee||0);
        b.safeFlee=Math.max(0,flee-dt);
        patrolStep(b,b.trail.at(-1)||b.home,flee?8.8:4.6,dt);
        return;
      }
    }
    if(b.pause>0){b.pause-=dt;return}
    // Two short legs by the den, then a circuit through the assigned woods.
    const round=Object.hasOwn(rounds,b.kind)?rounds[b.kind]:undefined;
    if(round&&b.legs>=2){
      if(!b.patrolGoal){
        let route=circuits.get(b);
        if(b.legs===2||!route){
          // On host migration the leg number is replicated, not the iterator.
          route=round();
          for(let i=2;i<b.legs;i++)if(route.next().done)break;
          circuits.set(b,route);
        }
        b.patrolGoal=route.next().value??b.home;
      }
      const goal=b.patrolGoal;
      if(!reached(b,goal,.65))return circuitStep(b,goal,dt);
      patrolRoutes.delete(b);
      b.patrolGoal=null;
      if(goal===b.home)b.retreat=true;
      else if(++b.legs%4===0&&!goal.transit)b.pause=1.5;
      b.path=[];
      return;
    }
    // Small maps without the valley circuit still support a local post.
    if(b.post&&b.legs===2){
      if(!reached(b,b.post,.7))return patrolStep(b,b.post,2.4,dt);
      b.legs++;
    }
    if(!b.patrolGoal){
      // Alternate short and long legs around this bear's own den. Pick
      // another sector if a tree, rock or building cuts across the leg.
      for(let i=0;i<12;i++){
        b.sector+=2.4;
        const next=offset(b.legs>2&&b.post||b.home,b.sector,7+2*Math.cos(b.sector*2));
        if(distance(next,b)<3||safe(next)||!clear(b,next))continue;
        b.patrolGoal=next;break;
      }
      if(!b.patrolGoal){b.pause=1.2;return}
    }
    const goal=b.patrolGoal;
    b.yaw=heading(b,goal);
    b.walking=true;
    if(!slide(b,b.yaw,Math.min(distance(b,goal),1.65*dt))||distance(b,goal)<.12){
      b.patrolGoal=null;b.pause=1.6+.5*Math.sin(b.sector);
      if((round||b.post)&&++b.legs>=6)b.retreat=true;
    }
  }
  const rounds=patrolRounds(layout,blocked,safe,hearingRadius);
  const circuits=new WeakMap<Bear,Generator<PatrolStop,void>>();
  for(const [i,b] of s.bears.entries()){
    b.x??=b.homeX;b.y??=b.homeY;b.yaw??=0;
    b.home=point(b.homeX??b.x,b.homeY??b.y);
    const post=layout.nodes?.[posts[b.kind]];
    if(post&&!safe(post)&&!blocked(post.x,post.y))b.post=point(post.x,post.y);
    b.sector=i*1.57;b.trail=[];b.gait=0;
  }
  const cancelRoute=(bear:Bear)=>patrolRoutes.delete(bear);
  return {patrol,cancelRoute,clear,moveTo,slide,stepBear,separatePair,separate};
}

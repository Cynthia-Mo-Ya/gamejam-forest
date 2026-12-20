import {vehicleGap,bearRadius} from './collision.js';
import {takeBearHit} from './health.js';
import {bearTactics,blocksBarrier,rearPoint} from './bear-tactics.js';
import {advanceGait} from './bear-gait.js';
import {patrolRounds} from './bear-patrol.js';
import {bearContact,bearTravel,faceDistance,torsoRadius} from './bear-body.js';
import {gates} from './tailgate.js';
import {crossings,riverX,surface} from './travel.js';
import {hasTimber} from './delivery.js';

// Sound changes the behaviour of a resident ranger, never its position.
const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
const heading = (a,b) => Math.atan2(b.y-a.y,b.x-a.x);
const point = (x,y) => ({x,y});
const offset = (p,angle,d) => point(p.x+Math.cos(angle)*d,p.y+Math.sin(angle)*d);
const hearingRadius=10;
const proximityRadius=5.8;
const posts={ranger:'C',heavy:'B',brush:'K',river:'Q'};
export const howlSeconds=1.12, swipeRecovery=1.12, bowSeconds=.16;
export const bearProfiles = {
  ranger: {speed:7.55, delay:.24},
  heavy:  {speed:7.2, delay:.28},
  brush:  {speed:7.8, delay:.23},
  river:  {speed:7.6, delay:.25},
};
export function createPursuit(s, terrainBlocked, say, onDefeat, safe, cue=()=>{},layout={},walk) {
  const profile=b=>bearProfiles[b.kind]||bearProfiles.ranger;
  const blocked=(x,y,ignoreTrees)=>terrainBlocked(x,y,ignoreTrees,true)||blocksBarrier(s,x,y);
  let quiet=null,lastLoad=null;
  const wheelMarks=[];
  const patrolRoutes=new WeakMap();
  function settle(b) {
    patrolRoutes.delete(b);
    tactics.cancel(b);
    Object.assign(b,{
      visible:true, chasing:false, targetId:null, cargoChase:false, walking:false, patrolGoal:null, pause:0, legs:0,
      stun:0, windup:0, lost:0, cooldown:0, retreat:0, safeFlee:0, hit:0, howl:0, distract:0,
      launchHeight:0,flight:null,bracing:0,dogCalled:false,approaching:false,acquiring:false,acquireTime:0,bumps:0,ram:0,path:[],
      repath:0, sprint:0, rest:1.6, resist:0, attack:'', windupTotal:.75, pouncing:false,
      rise:0,rage:false,raged:false,misses:0,heavies:0,rush:0,chargeWait:0,probe:0,plan:null,
      tutorial:false,sample:0,around:null,closing:null,noiseBurst:null,lastTrack:null,drag:null,
      tripped:new WeakSet(),cautious:false,answerTime:0,engineTime:0,followThrough:0,
      heartStage:0,heartTime:0,heartDamage:0,hitFlee:0,
      denimHit:'',denimTime:0,denimDuration:0,followUp:null,gasFlee:0,gasSource:null,
    });
    tactics.equip(b);
  }

  function reset() {
    quiet=lastLoad=null;wheelMarks.length=0;
    for(const b of s.bears){
      settle(b);
      b.retreat=distance(b,b.home)>.7;
    }
    Object.assign(s,{
      chase:false,alerted:false,danger:Infinity,windup:0,invulnerable:0,alarm:0,bearRecoil:null,
      approachTime:0,approachDistance:Infinity,approachDirection:0,approachName:""
    });
  }
  // All displacement, including recoil, respects trunks, buildings and water.
  const clear=(a,b,ignoreTrees=false)=>{
    // A grazing trunk can fit between pursuit samples. Check short sight
    // lines more closely so the bear steps around it before committing.
    const gap=distance(a,b),steps=Math.ceil(gap/(b===s&&gap<5?.06:.18));
    for(let i=1;i<=steps;i++) {
      if(b===s && i===steps)break;
      const p=i/steps;
      if(blocked(a.x+(b.x-a.x)*p,a.y+(b.y-a.y)*p,ignoreTrees,true))return false;
    }
    return true;
  };
  function vehicleClear(p) {
    return !s.truck||vehicleGap(p,s.truck)>=0;
  }
  // Keep the logger out of sight/path queries: the bear must still see
  // its target and be able to plan a route all the way to it.
  function stepBear(b,angle,amount){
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
    const travel=b===s||s.driving?1:bearTravel(b,s.x,s.y,-dx,-dy);
    if(travel<1){
      b.x+=dx*travel;b.y+=dy*travel;
      return 'player';
    }
    b.x=x;b.y=y;
    return '';
  }
  function slide(b,angle,amount) {
    const steps=Math.ceil(amount/.16);
    for(let i=0;i<steps;i++){
      if(stepBear(b,angle,amount/steps))return false;
    }
    return true;
  }
  // Crowd resolution deliberately ignores the second bear while separating
  // the pair. `slide` would see the overlap and leave both frozen in place.
  function separatePair(b,angle,amount) {
    const steps=Math.ceil(amount/.08);
    for(let i=0;i<steps;i++){
      const p=offset(b,angle,amount/steps);
      if((safe(p)&&!safe(b))||blocked(p.x,p.y,false))return false;
      if(s.driving?!vehicleClear(p):bearContact(b,s.x,s.y,torsoRadius,p.x,p.y))return false;
      Object.assign(b,p);
    }
    return true;
  }
  // Turns and changes of pose can sweep a shoulder over a stationary
  // player even without a translation. Move the bear back, never use
  // the player's landing recovery to teleport them out of a squeeze.
  function separate(b){
    if(s.driving||s.passenger)return;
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
  function detour(b,goal) {
    const directions=[0,1,-1,2,-2,3,-3,4].map(n=>offset(point(0,0),heading(b,goal)+n*Math.PI/4,.78));
    const queue=[{x:b.x,y:b.y,prev:null}],visited=new Set([0]);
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
        if(!blocked(x,y,false,true)&&!blocked((x+here.x)/2,(y+here.y)/2,false,true))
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
  function waypoint(b,goal){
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
    const cost=p=>distance(b,p)+distance(p,goal);
    const span=open.reduce((a,c)=>cost(a)<cost(c)?a:c);
    const side=Math.sign(to),reach=span.halfLength+5;
    if((b.x-span.x)*side < 0&&Math.abs(b.y-span.y)>span.halfWidth-2)
      return point(span.x-side*reach,span.y);
    return point(span.x+side*reach,span.y);
  }
  function moveTo(b,goal,speed,dt,free) {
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
  function reached(b,goal,tolerance){
    const gap=distance(b,goal);
    if(gap<tolerance)return true;
    if(!s.driving)return distance(s,goal)<2.4&&distance(b,s)<3;
    return gap<4.5&&!vehicleClear(goal)&&vehicleGap(b,s.truck)<tolerance;
  }
  const patrolOccupied=(b,p)=>s.driving?!vehicleClear(p):distance(s,p)<faceDistance(b);
  // Long guardrails and yard fences can require moving away from the stop.
  // The local search then returns an empty path every tick. Only for a
  // stalled patrol, try a wider metre grid, nearest-to-goal cells first.
  // Spread the work across ticks and bound it even for sealed-off stops.
  function* patrolDetour(b,goal,firstStep=1){
    const stride=(layout.width??512)+2;
    const buckets=[[{x:b.x,y:b.y,key:0}]],seen=new Set([0]);
    let next=0;
    for(let n=0;n<4096&&next<buckets.length;n++){
      if(n&&n%128===0)yield;
      const here=buckets[next].pop(),step=n?1:firstStep;
      if(reached(here,goal,2)&&clear(here,goal)){
        const path=[];
        for(let p=here;p.prev;p=p.prev)path.push(point(p.x,p.y));
        return path;
      }
      for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
        const key=here.key+dx+stride*dy;
        if(seen.has(key))continue;
        const x=here.x+dx*step,y=here.y+dy*step,p={x,y,key,prev:here};
        if(safe(p)||blocked(x,y)||patrolOccupied(b,p)){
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
      if(!n&&next===buckets.length&&firstStep===1)return yield* patrolDetour(b,goal,.75);
    }
    return [];
  }
  function followDetour(b,route,speed,dt){
    if(route.search){
      const result=route.search.next();
      if(!result.done)return;
      route.search=null;
      route.path=result.value;
      if(!route.path.length){b.pause=.72;patrolRoutes.delete(b);return}
    }
    const next=route.path.at(-1);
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
  function patrolStep(b,goal,speed,dt){
    const route=patrolRoutes.get(b);
    if(route){
      if(route.goal===goal&&(route.search||route.path)&&!clear(b,goal))return followDetour(b,route,speed,dt);
      patrolRoutes.delete(b);
    }
    const d=distance(b,s);
    if(!s.driving&&d<5&&d<distance(b,goal)){
      const angle=heading(b,goal),turn=heading(b,s)-angle;
      if(Math.cos(turn)>0&&Math.abs(Math.sin(turn))*d<2.35){
        const side=Math.sin(turn)<0?1:-1;
        for(const sign of [side,-side]){
          // If the near side is fenced off, aiming across the player can
          // flip the chosen side every tick. Plan around both obstacles.
          if(sign!==side&&d<2.35&&goal===b.patrolGoal&&!clear(b,goal)){
            patrolRoutes.set(b,{goal,search:patrolDetour(b,goal)});
            return;
          }
          const via=offset(s,angle+sign*1.75,3);
          if(clear(b,via)){goal=via;break}
        }
      }
    }
    b.walking=true;
    const failed=moveTo(b,goal,speed,dt,clear(b,goal));
    if(failed&&goal===b.patrolGoal){
      const misses=route?.goal===goal?route.misses+1:1;
      patrolRoutes.set(b,{goal,misses,search:misses>=4?patrolDetour(b,goal):null});
    }
  }
  // A return trail follows the same turns and bridge openings that the
  // bear actually used. Discard turns once there is a clear route home.
  function patrol(b,dt) {
    if(b.retreat){
      if(reached(b,b.home,.7)){
        b.retreat=false;b.trail.length=0;b.pause=1.4;b.legs=0;b.patrolGoal=null;
      }else{
        while(b.trail.length&&reached(b,b.trail.at(-1),.5))b.trail.pop();
        const flee=Math.max(0,b.safeFlee||0);
        b.safeFlee=Math.max(0,flee-dt);
        patrolStep(b,b.trail.at(-1)||b.home,flee?8.8:4.6,dt);
        return;
      }
    }
    if(b.pause>0){b.pause-=dt;return}
    // Two short legs by the den, then a circuit through the assigned woods.
    const round=rounds[b.kind];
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
      if(!reached(b,goal,.65))return patrolStep(b,goal,2.4,dt);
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
  function nearby(source=s,player=s){
    return !safe(player)&&!safe(source)&&s.bears.some(b=>distance(b,source)<=hearingRadius);
  }
  // Use the actual calling bear even when a closer one is already pursuing.
  function call(b,name,melee) {
    cue(name,{kind:b.kind,id:b.id,melee,driving:s.driving,distance:distance(s,b),progress:b.toolProgress,
      pan:.82*Math.sin(heading(s,b)-s.yaw)});
  }
  const tactics=bearTactics(s,layout,{clear,moveTo,call,say,gates});
  const rounds=patrolRounds(layout,blocked,safe,hearingRadius);
  const circuits=new WeakMap();
  for(const [i,b] of s.bears.entries()){
    b.x??=b.homeX;b.y??=b.homeY;b.yaw??=0;
    b.home=point(b.homeX??b.x,b.homeY??b.y);
    const post=layout.nodes?.[posts[b.kind]];
    if(post&&!safe(post)&&!blocked(post.x,post.y))b.post=point(post.x,post.y);
    b.sector=i*1.57;b.trail=[];b.gait=0;
  }
  reset();
  // A null target is local (single player or host). A missing peer never
  // falls back to the host, even during a committed swing.
  const playerFor=id=>id?s.remotePeers?.get(id)?.target:s;
  const offFoot=(p=s)=>p.passenger||p.rideHome||p.hp===0&&!!p.defeat;
  const attackerId=source=>source===s?null:source.playerId??null;
  const searchTime=(b,source)=>Math.max(6,3+distance(b,source)/5);
  function dispatch(b,source,hauling,options,partner=false){
    if(b.hitFlee>0||b.gasFlee>0)return false;
    // Losing a target mid-stun (e.g. a teammate disconnects) doesn't
    // make the next hit a fresh encounter or cancel the current recovery.
    if(b.stun>0){patrolRoutes.delete(b);b.retreat=false;b.safeFlee=0}
    else settle(b);
    const howl=(options.nearby||hauling)?.22:howlSeconds;
    Object.assign(b,{chasing:true,targetId:partner?partner.targetId:options.targetId??null,
      cargoChase:partner?partner.cargoChase:hauling,
      howl,howlDuration:howl,yaw:heading(b,source),
      approaching:true,acquiring:true,acquireTime:searchTime(b,source),tutorial:!s.roars});
    tactics.announce(b,source,options);
    call(b,'alert');
    if(b.targetId)return true;
    if(partner)tactics.answer(b,source,partner.memory.exit);
    else if(!options.nearby&&(!hauling||!b.tutorial))tactics.shortcut(b);
    s.chase=true;s.alarm=1.3;
    s.approachTime=howl;
    s.approachDistance=distance(b,s);
    s.approachDirection=heading(s,b);
    s.approachName=b.name;
    s.roars=(s.roars||0)+1;
    if(!partner)say(options.nearby?b.name+'就在附近，快闪开！':
      (hauling?'护林熊发现了你的木头！':'伐木警报！')+b.name+'正在赶来');
    if(!partner&&tactics.known(b,'pair'))b.answerTime=1.25;
    return true;
  }
  function alarm(hauling=false,source=s,options={}) {
    const targetId=options.targetId??null,player=playerFor(targetId);
    if(!player||offFoot(player)||safe(player)||safe(source)||hauling&&!hasTimber(player))return false;
    if(quiet&&distance(quiet,source)<25&&!options.nearby&&!options.snap&&!hauling)return false;
    if(!targetId)s.alerted=true;
    const active=s.bears.filter(b=>b.chasing&&b.targetId===targetId);
    for(const b of active){
      if(!hauling)b.cargoChase=false;
      if(hauling&&b.plan?.kind==='intercept')continue;
      tactics.announce(b,source,options);
      if(!hauling&&!b.windup&&!b.rush){
        b.acquiring=true;b.acquireTime=searchTime(b,source);
      }
    }
    if(active.length>=2||active.length&&!options.nearby)return false;
    // Local sound is heard by the actual nearest bear, even during a
    // retreat. Calling from far away still favours experienced observers.
    if(options.nearby&&s.bears.length){
      const closest=s.bears.reduce((a,b)=>distance(a,source)<distance(b,source)?a:b);
      return !closest.chasing&&distance(closest,source)<=hearingRadius&&dispatch(closest,source,hauling,options);
    }
    const favored=hauling?(s.trips%3===1?'heavy':'river'):
      s.truck&&s.roars%2===1?'brush':'ranger';
    const score=b=>distance(b,source)-(b.kind===favored?8:0)-
      (tactics.known(b,'pair')?95:0)-(tactics.known(b,'shortcut')&&b.ambush!==(s.trips||0)?120:0);
    const reserves=s.bears.filter(b=>!b.chasing).sort((a,b)=>score(a)-score(b));
    return reserves.length>0&&dispatch(reserves[0],source,hauling,options);
  }
  function interrupt(b){
    patrolRoutes.delete(b);
    tactics.cancel(b);
    Object.assign(b,{windup:0,rush:0,howl:0,rise:0,sprint:0,walking:false,lost:0,path:[],attack:''});
  }
  function repel(b,push,stun){
    if(!b.chasing||b.resist>0)return false;
    interrupt(b);
    if(stun>0)call(b,'bearHit');
    slide(b,heading(s,b),push);
    Object.assign(b,{bumps:b.bumps+1,stun:Math.min(1.2,Math.max(0,stun)),resist:3,
      rest:5,cooldown:.72,bracing:0});
    return true;
  }
  // Only solid butt contacts crack the heart. Keep this independent of
  // bumps (AI aggression), so a smoke cloud or a resisted hit cannot score.
  function crackHeart(b,damage){
    b.heartDamage=Math.min(5,b.heartDamage+damage);
    b.heartStage=Math.ceil(b.heartDamage/2);
    b.heartTime=1.1;
    if(b.heartStage===3){
      withdraw(b);
      b.hitFlee=3.2;
      b.safeFlee=1.25;
    }
  }
  function launch(b,stun,source=s){
    if(!repel(b,0,stun))return false;
    provoke(b,source);
    b.flight={age:0,yaw:heading(source,b)};
    crackHeart(b,1);
    return true;
  }
  function denimHit(b,kind,source=s){
    const yaw=heading(source,b);
    const duration=kind==='clamp'?1.5:kind==='spin'?.8:.7;
    if(kind==='gas'){
      if(b.gasFlee||b.flight||b.hitFlee||b.resist)return false;
      withdraw(b);
      Object.assign(b,{bumps:b.bumps+1,bracing:0,stun:0,gasSource:source===s?null:source,
        gasFlee:Math.max(1.9,Math.min(3.25,source.gasLeft||0)+.35),resist:3});
      call(b,'bearHit');
    }else{
      if(!b.chasing&&!dispatch(b,source,false,{nearby:true,targetId:attackerId(source)}))return false;
      if(!repel(b,0,duration))return false;
      provoke(b,source);
      if(kind==='spin'){
        // Tangential momentum from the turn, with an outward component.
        b.flight={age:0,yaw:yaw+.64,duration:.51,range:5.6,height:1.46};
      }else{
        b.yaw=yaw+Math.PI;
        b.stun=duration;
      }
      crackHeart(b,2);
    }
    Object.assign(b,{denimHit:kind,denimTime:duration,denimDuration:duration,denimYaw:yaw,followUp:null});
    return true;
  }
  function fleeCloud(b,dt){
    // Keep running away even when the normal return trail goes through
    // the cloud. Fan out along a bank or around a blocked escape route.
    const origin=b.gasSource??s,angle=heading(origin,b);
    if(distance(b,origin)>9)return;
    for(const delta of [0,.49,-.49,.98,-.98,1.52,-1.52]){
      const yaw=angle+delta;
      const gap=8.8*dt,goal=offset(b,yaw,gap);
      if(!clear(b,goal)||safe(goal)||s.bears.some(o=>o!==b&&o.visible&&
        distance(o,goal)<bearRadius*2&&distance(o,goal)<distance(o,b)))continue;
      b.yaw=yaw;b.walking=true;
      slide(b,yaw,gap);
      break;
    }
  }
  function withdraw(b) {
    interrupt(b);
    Object.assign(b,{chasing:false,targetId:null,cargoChase:false,hit:0,retreat:true,acquiring:false,acquireTime:0,rage:false,answerTime:0,pouncing:false});
  }
  function provoke(b,source){
    const id=attackerId(source);
    if(b.targetId!==id){
      interrupt(b);
      b.targetId=id;b.hit=0;
    }
    b.cargoChase=false;
    b.last=point(source.x,source.y);
  }
  function ordinaryHit(b,source,kind){
    // A fresh blow can rock the head and shoulders while the longer
    // special pose and its stun stars keep their original timing.
    const duration=kind==='punch'?.38:.42;
    const hit={denimHit:kind,denimTime:duration,denimDuration:duration,denimYaw:heading(source,b)};
    if(b.denimTime>0&&b.denimHit!=='punch'&&b.denimHit!=='tool')b.followUp=hit;
    else Object.assign(b,hit,{followUp:null});
    call(b,'bearHit',kind);
  }
  // A bare fist makes the bear flinch, but cannot interrupt its counterattack
  // or break its heart, even when the player holds down the punch button.
  function punch(b,source=s){
    if(!b.chasing&&!dispatch(b,source,false,{nearby:true,targetId:attackerId(source)}))return false;
    provoke(b,source);
    ordinaryHit(b,source,'punch');
    return true;
  }
  // A tool can interrupt a wind-up without changing the heart, the
  // resistance window, or a longer stun already in progress.
  function hitWithTool(b,source=s) {
    if(!b||b.visible===false||b.flight||b.hitFlee>0||b.gasFlee>0||
       safe(source)||distance(source,b)>3.35||!clear(source,b))return false;
    if(!b.chasing&&!dispatch(b,source,false,{nearby:true,targetId:attackerId(source)}))return false;
    provoke(b,source);
    interrupt(b);
    b.stun=Math.max(b.stun,.34);
    b.cooldown=Math.max(b.cooldown,.55);
    b.rest=Math.max(b.rest,2.6);
    ordinaryHit(b,source,'tool');
    if(source===s)say(b.name+'被敲晕了！',.65);
    return true;
  }
  // The physics step already confirmed contact. The thrower can be far
  // away or out of sight by the time the log reaches the ranger.
  function hitWithLog(b,log,source=s){
    if(!b||b.visible===false||!log)return false;
    const duration=Math.max(2.5,b.stun);
    if(!offFoot(source)&&!safe(source)&&!safe(b)){
      if(!b.chasing)dispatch(b,source,false,{nearby:true,targetId:attackerId(source)});
      if(b.chasing)provoke(b,source);
    }
    interrupt(b);
    b.tripped.add(log);
    Object.assign(b,{stun:duration,pouncing:false,followThrough:0,hit:0,bracing:0,
      approaching:false,acquiring:false,denimHit:'log',denimTime:duration,denimDuration:duration,
      denimYaw:heading(source,b),logHitBy:source.playerId,followUp:null});
    call(b,'bearHit','tool');
    if(source===s)say('原木砸晕了'+b.name+'！',1.3,true);
    return true;
  }
  function windup(b,attack,seconds,target=s){
    b.attack=attack;b.windup=b.windupTotal=seconds;b.yaw=heading(b,target);
    b.pouncing=attack==='ram'||attack==='charge'||attack==='heavy';
    b.sprint=0;b.path=[];
    if(b.tool&&(attack==='cargo'||attack==='swipe'||attack==='heavy')){
      b.toolAction='sweep';b.toolProgress=0;
    }
    s.snorts=(s.snorts||0)+1;
    call(b,'windup');
    if(attack==='cargo'||attack==='charge')call(b,'scrape');
    if(attack==='cargo')say('车尾两声抓挠，转向避开木钩！',1);
    if(attack==='charge')say('前爪刨地，准备横移！',.8);
    if(attack==='heavy')say('熊要重扑！横向闪避',1);
  }
  function finish(b,miss=false){
    if(b.attack==='heavy'&&++b.heavies>=2){
      b.rage=false;b.stun=1.5;
    }
    b.cooldown=miss?(b.attack==='bow'?.95:1.2):swipeRecovery;
    b.misses=miss?b.misses+1:0;
    b.rush=0;b.windup=0;b.followThrough=.26;
    b.pouncing=false;
    if(b.toolAction==='sweep')b.toolProgress=1;
  }
  function hurt(b){
    const heavy=b.attack==='heavy';
    finish(b);
    if(s.invulnerable||s.devInvincible)return;
    s.invulnerable=1.5;
    takeBearHit(s,b);
    if(!s.hp){onDefeat(b);return}
    const bow=b.attack==='bow';
    say((heavy?'被重扑击中！':bow?'被熊顶开了！':b.attack==='charge'?'被熊扑到了！':'挨了一掌！')+'还剩 '+s.hp+'% 生命值');
  }
  // Integrate the impulse over the frame. Only the first part moves the feet,
  // then the pose settles while the player can already move again.
  function recoil(dt){
    const hit=s.bearRecoil;
    if(!hit)return;
    if(s.driving||offFoot()||!s.hp){s.bearRecoil=null;return}
    const {left,yaw,travel,duration,distance}=hit;
    hit.left=Math.max(0,left-dt);
    const a=Math.max(0,1-(duration-left)/travel);
    const b=Math.max(0,1-(duration-hit.left)/travel);
    const amount=distance*(a*a-b*b);
    if(amount>1e-9){
      if(walk)walk(s,amount,yaw);
      else slide(s,yaw,amount);
    }
    if(hit.left<1e-8)s.bearRecoil=null;
  }
  function evade(b){
    const dodged=s.dodge>0||!s.onBed&&!s.onRock&&s.air>.65;
    if(!dodged)return false;
    if(s.dodge>0)s.dodge=0;
    b.lost=.45;
    finish(b,true);say('闪开了扑击！快拉开距离');
    return true;
  }
  // Check the actual segment of a felled log. Contact once per log per
  // encounter; getting up on the same timber cannot start an infinite stun.
  function tripOver(b){
    if(!s.drops?.length||!b.chasing||b.stun)return false;
    for(const log of s.drops){
      if(log.inFlight||log.carrierId||log===s.carrying)continue;
      const a=log.axis;
      if(!a||Math.abs(a.y)>.75||Math.abs(b.x-log.x)>2.4||b.tripped.has(log))continue;
      const dx=b.x-log.x,dy=b.y-log.y;
      const u=Math.max(-1.2,Math.min(1.2,(dx*a.x+dy*a.z)/(a.x*a.x+a.z*a.z)));
      if(Math.hypot(dx-u*a.x,dy-u*a.z)>.48+log.radius)continue;
      if(Number.isFinite(log.height)&&Math.abs(log.height+u*a.y-surface(layout,b.x,b.y))>.5+log.radius)continue;
      b.tripped.add(log);
      interrupt(b);
      b.memory.trap={x:b.x,y:b.y,trip:s.trips||0};
      b.stun=3;b.acquiring=false;b.cautious=true;
      call(b,'bearHit');say(b.name+'被倒木绊住了，快装车！');
      return true;
    }
    return false;
  }
  function rush(b,dt){
    const bow=b.attack==='bow',speed=bow?2.6/bowSeconds:b.attack==='heavy'?3/.32:7/.47;
    let advance=Math.min(dt,b.rush)*speed;
    b.rush=Math.max(0,b.rush-dt);
    b.walking=true;
    while(advance>1e-7){
      const length=Math.min(.15,advance);
      const hit=stepBear(b,b.yaw,length);
      if(hit==='crowd'){finish(b,true);return}
      if(hit==='terrain'||hit==='vehicle'||hit==='player'&&!clear(b,s)){
        finish(b,true);b.stun=1.5;
        call(b,'bearHit');say(b.name+'撞晕了！快撤');
        return;
      }
      advance-=length;
      if(tripOver(b))return;
      // A shoulder can block movement outside the attacking lane without
      // dealing damage. Never require the muzzle to enter the player's body.
      if(hit==='player'){
        const x=s.x-b.x,y=s.y-b.y,c=Math.cos(b.yaw),v=Math.sin(b.yaw);
        if(x*c+y*v<=0||Math.abs(y*c-x*v)>=(bow?.82:1.23))finish(b,true);
        else if(!evade(b))hurt(b);
        return;
      }
    }
    if(!b.rush)finish(b,true);
  }
  // Use the actual rear of the vehicle, including the articulated trailer.
  // Steering the cab away from the bear does not instantly move its tail.
  const vehicleTarget=()=>s.truck?.ride?rearPoint(s.truck,gates):s;
  function strikeVehicle(b){
    const hook=b.attack==='cargo';
    const target=vehicleTarget();
    const d=distance(b,target),forward=Math.cos(heading(b,target)-b.yaw);
    if(!s.driving||d>(hook?2.85:3.1)||forward<.815||!clear(b,target)){
      finish(b,true);b.lost=.38;
      say('侧转闪过熊扑！趁它扑空拉开距离');
      return;
    }
    finish(b);
    if(hook){
      const hit=s.strikeCargo?.(b,'cargo');
      cue(hit?'ram':'swipe');
      say(hit?'木钩碰到了车尾的木头，稳住方向':'木钩扑空了！快走');
      return;
    }
    s.ramShake=.5;cue('ram');
    if(Math.abs(s.truck.speed)>6&&s.cargo?.length)s.strikeCargo?.(b,'ram');
    s.truck.speed*=.57;
    b.ram=.42;b.lost=.26;b.sprint=0;
    slide(b,heading(s,b),Math.max(.75,3.78-d));
    say('熊撞上车厢！向侧面转向，别让它贴住');
  }
  function takeSwing(b,dt,seen){
    const left=b.windup;
    b.windup=Math.max(0,left-dt);
    if(b.toolAction==='sweep')b.toolProgress=1-b.windup/b.windupTotal;
    const vehicle=b.attack==='cargo'||b.attack==='ram'||!b.attack&&s.driving;
    if(vehicle){
      if(!s.driving){finish(b,true);return}
      const hook=b.attack==='cargo',target=vehicleTarget();
      if(b.attack&&left>.35&&seen)b.yaw=heading(b,target);
      if(hook&&left>.5&&b.windup<=.5)call(b,'scrape');
      if(Math.cos(heading(b,target)-b.yaw)>.45){
        const pace=hook?Math.abs(s.truck.speed)+1.5:13.5;
        slide(b,b.yaw,Math.max(0,Math.min(distance(b,target)-(hook?1.55:1.85),pace*dt)));
        b.walking=true;
      }
      if(!b.windup)strikeVehicle(b);
      return;
    }
    if(b.attack==='bow'){
      // Keep the last strides of the chase, but lock the lane immediately.
      const ahead=(s.x-b.x)*Math.cos(b.yaw)+(s.y-b.y)*Math.sin(b.yaw);
      if(seen&&ahead>2.3)b.walking=slide(b,b.yaw,Math.min(ahead-2.3,5.4*Math.min(left,dt)));
      if(!b.windup){
        b.rush=bowSeconds;
        if(dt>left)rush(b,dt-left);
      }
      return;
    }
    if(left>.35&&seen)b.yaw=heading(b,s);
    if(b.attack==='charge'&&left>.35&&b.windup<=.35)call(b,'scrape');
    if(b.windup)return;
    if(b.attack==='charge'||b.attack==='heavy'){
      b.rush=b.attack==='heavy'?.32:.47;
      b.chargeWait=5;
      return;
    }
    if(s.driving||evade(b)){
      if(s.driving)finish(b,true);
      return;
    }
    // A one-metre committed step closes the former 3.05m/2.66m blind gap.
    // Sweep the forepaw's fan without steering after the direction lock.
    const reach=b.tool==='club'?2.95:2.42;
    for(let i=0;i<=6;i++){
      const d=distance(b,s);
      if(d<reach&&(d<.58||Math.cos(heading(b,s)-b.yaw)>.51)&&clear(b,s)){
        hurt(b);return;
      }
      if(i===6||!slide(b,b.yaw,1/6))break;
    }
    finish(b,true);
  }
  function spotTimber(player,targetId){
    if(!hasTimber(player)||offFoot(player)||safe(player)||
       s.bears.some(b=>b.chasing&&b.targetId===targetId))return;
    const watcher=s.bears.find(b=>b.visible!==false&&!b.chasing&&!b.hitFlee&&!b.gasFlee&&!b.stun&&
      distance(b,player)<=proximityRadius&&clear(b,player));
    if(watcher)dispatch(watcher,player,true,{nearby:true,targetId});
  }

  // Remote players own their health. Follow their replicated pose on the
  // host and send a brief contact signal only to the intended victim.
  function pursuePeer(b,p,dt){
    const d=distance(b,p),seen=d<26&&clear(b,p);
    if(seen){b.last=point(p.x,p.y);b.lost=0}
    else if((b.lost+=dt)>2.35){withdraw(b);return}
    if(b.windup){
      b.windup=Math.max(0,b.windup-dt);
      if(!b.windup){
        const contact=seen&&!p.driving&&!p.dodge&&!(p.air>.65&&!p.onBed&&!p.onRock)&&
          d<3.05&&Math.cos(heading(b,p)-b.yaw)>.51;
        finish(b,!contact);
        if(contact)b.hit=.2;
      }
      return;
    }
    if(!b.cooldown&&seen&&!p.driving&&d<3.05){
      windup(b,'bow',profile(b).delay,p);
    }else if(b.last&&(!seen||d>faceDistance(b)+.05)){
      b.walking=true;
      const speed=seen?Math.min(profile(b).speed,(d-faceDistance(b))/dt):profile(b).speed;
      moveTo(b,b.last,speed,dt,seen||clear(b,b.last));
    }
  }

  function tick(dt) {
    s.invulnerable=Math.max(0,s.invulnerable-dt);
    s.alarm=Math.max(0,s.alarm-dt);
    if(quiet&&(quiet.life-=dt)<=0)quiet=null;
    tactics.update(dt);
    // On a bump the solver can temporarily count a bouncing log as a
    // drop. Keep an existing chase while that same log is over the bed.
    if(!s.driving)lastLoad=null;
    else if(s.cargo?.length)lastLoad=s.cargo[0];
    else if(lastLoad&&(!s.drops?.includes(lastLoad)||vehicleGap(lastLoad,s.truck)>-bearRadius))lastLoad=null;
    spotTimber(s,null);
    if(s.remotePeers)for(const [id,peer] of s.remotePeers)spotTimber(peer.target,id);
    if(!s.driving)wheelMarks.length=0;
    else if(!wheelMarks.length||distance(wheelMarks.at(-1),s)>.85){
      wheelMarks.push(point(s.x,s.y));
      if(wheelMarks.length>55)wheelMarks.shift();
    }
    // The timber yard is protected by its driven warning bell. Reaching the
    // marked yard cancels every committed move before any damage frame, then
    // sends each ranger back along the route it used to approach the player.
    const sheltered=safe(s);
    let fled=false;
    if(sheltered)for(const b of s.bears)if(b.chasing&&!b.targetId){
      tactics.rememberEscape(b);
      withdraw(b);
      b.safeFlee=2.2;
      fled=true;
    }
    if(fled)say('收木场的驱熊钟响起，护林熊转身逃回林里');
    s.approachTime=0;s.approachDistance=Infinity;s.approachName='';
    for(const b of s.bears){
      b.stepX=b.x;b.stepY=b.y;b.stepYaw=b.yaw;
    }
    for(const b of s.bears) {
      // Keep only waypoints needed to get around obstacles on the way back.
      if(!b.retreat&&(!b.trail.length||distance(b,b.trail.at(-1))>3)){
        if(b.trail.length>1&&clear(b,b.trail.at(-2)))b.trail.pop();
        b.trail.push(point(b.x,b.y));
      }
      // Cancel before resolving a wind-up or a rush. An alarm from cutting
      // or striking a ranger survives dropping a log or changing vehicles.
      const target=playerFor(b.targetId);
      if(b.chasing&&(!target||offFoot(target)||b.targetId&&safe(target)||
         b.cargoChase&&!hasTimber(target)&&!(target===s&&lastLoad))){
        withdraw(b);
      }
      if(safe(b)){
        if(b.chasing)withdraw(b);
        b.retreat=true;b.safeFlee=Math.max(b.safeFlee||0,2.2);
      }
      b.walking=false;
      for(const k of ['hit','stun','cooldown','howl','repath','distract','ram','resist','rest','sprint','chargeWait','followThrough','heartTime','hitFlee','denimTime','gasFlee'])
        b[k]=Math.max(0,b[k]-dt);
      if(b.followUp&&(b.followUp.denimTime-=dt)<=0)b.followUp=null;
      if(!b.followThrough&&!b.windup&&!b.rush&&b.toolAction==='sweep'&&!b.plan)tactics.equip(b);
      if(b.howl>0){
        b.approaching=true;
        if(b.chasing&&!b.targetId&&b.howl>s.approachTime){
          s.approachTime=b.howl;
          s.approachDistance=distance(b,s);
          s.approachDirection=heading(s,b);
          s.approachName=b.name;
        }
      }else b.approaching=false;
      if(b.flight){
        const f=b.flight,duration=f.duration??.36,a=f.age/duration;
        f.age=Math.min(duration,f.age+dt);
        const t=f.age/duration;
        // The basic spring is a short hop. A spin supplies its own longer arc.
        slide(b,f.yaw,(f.range??2.6)*((1-a)**2-(1-t)**2));
        b.launchHeight=4*(f.height??.42)*t*(1-t);
        if(t>=1)b.flight=null;
      }
      if(b.gasFlee>0){if(!b.stun)fleeCloud(b,dt);continue}
      b.gasSource=null;
      if(b.bracing>0&&!b.resist){b.bracing=Math.max(0,b.bracing-dt);continue}
      if(b.stun||b.howl)continue;
      if(!b.chasing){patrol(b,dt);continue}
      // Plant the paws through a connected swing. Running after the player
      // during these frames would close the gap as fast as the shove opens it.
      if(b.followThrough&&!b.misses&&b.attack&&b.attack!=='ram'&&b.attack!=='cargo')continue;
      if(b.targetId){pursuePeer(b,target,dt);continue}
      if(b.answerTime>0&&(b.answerTime-=dt)<=0&&s.bears.filter(o=>o.chasing).length<2){
        const other=s.bears.filter(o=>!o.chasing).sort((a,c)=>distance(a,b.last)-distance(c,b.last))[0];
        if(other)dispatch(other,b.last||b,s.driving,{},b);
      }
      // Delivery pursuit continues for every transport mode. Vehicle contact
      // remains a separate branch below, while shoulder-carrying and skating
      // retain the readable foot attack and spring response.
      // The cargo fallback keeps saved games and isolated pursuit tests
      // compatible while sim supplies the stricter outbound-direction flag.
      const hauling=s.driving;
      const delivery=s.deliveryChase??(hauling&&!!s.cargo?.length),d=distance(b,s);
      const seen=d<(delivery?56:hauling?44:26)&&clear(b,s);
      if(b.distract){
        if(b.windup||b.rush||b.plan)interrupt(b);
        b.walking=true;
        slide(b,heading(b,s)+Math.PI,Math.min(.38,2.9*dt));
        continue;
      }
      if(b.rush){rush(b,dt);continue}
      if(b.windup){takeSwing(b,dt,seen);continue}
      if(b.rise){b.rise=Math.max(0,b.rise-dt);continue}
      if(seen){
        b.last=point(s.x,s.y);b.lost=0;b.acquiring=false;
      }else if(delivery&&d<62){
        // Intermittent hauling noise gives a position, never a live target
        // through a bend. A carried log and a moving board are noisy enough
        // to refresh the same local trail, without creating another bear.
        b.engineTime-=dt;
        if(b.engineTime<=0){
          b.last=hauling&&Math.abs(s.truck.speed)>2?
            wheelMarks.findLast(p=>distance(b,p)>1.3&&clear(b,p))||point(s.x,s.y):point(s.x,s.y);
          b.lost=0;b.engineTime=hauling?.28:.38;
        }
      }else if(!b.acquiring)b.lost+=dt;
      if(b.acquiring){
        b.acquireTime-=dt;
        if(distance(b,b.last)<2.25||b.acquireTime<=0)b.acquiring=false;
      }
      tactics.watch(b,dt,seen);
      if(s.pet==='dog'&&!b.dogCalled&&d<3.7&&seen){
        b.dogCalled=true;b.distract=1.15;b.sprint=0;
        cue('dog');say('牧羊犬吠叫引开了熊');continue;
      }
      if(tripOver(b))continue;
      const trap=b.memory.trap;
      if(trap&&!b.cautious&&distance(b,trap)<4&&!b.plan){
        b.cautious=true;
        tactics.plan(b,'caution',offset(trap,heading(b,trap)+Math.PI/2,2.7),1.6);
      }
      if(tactics.perform(b,dt,seen))continue;
      if(b.lost>(delivery?8:2.35)){
        quiet={...(b.last||b),life:10};
        withdraw(b);say('甩掉了'+b.name+'，可以继续干活了');continue;
      }
      // A single player gets only one committed rush or heavy warning.
      const occupied=s.bears.some(o=>o!==b&&o.chasing&&(o.rise||o.windup||o.rush));
      if(!occupied&&!hauling&&!b.tutorial&&!b.raged&&(b.bumps||b.misses>=2)&&seen){
        b.rise=1.2;b.rage=b.raged=true;
        call(b,'alert');say(b.name+'直立暴走，躲过两次重扑！');
        continue;
      }
      const hook=hauling&&seen&&b.tool==='hook'&&s.cargo?.some(l=>l.loose);
      const goal=hauling&&seen?vehicleTarget():b.last;
      if(!goal)continue;
      const gap=distance(b,goal);
      if(seen&&!b.cooldown&&!occupied){
        if(hauling&&gap<(hook?3.6:3.05)){
          windup(b,hook?'cargo':'ram',hook?.76:.53,goal);
          continue;
        }
        if(!hauling){
          if(b.rage&&d<4.3){windup(b,'heavy',.66);continue}
          if(d<3.05&&s.invulnerable<=profile(b).delay){
            windup(b,b.tool?'swipe':'bow',b.tool?.49:profile(b).delay);
            continue;
          }
          if(!b.rage&&!b.chargeWait&&d<7.6&&d>4.1&&(b.misses||b.bumps||s.running||s.skating)){
            windup(b,'charge',.55);continue;
          }
        }
      }
      if(!b.rest&&(seen||delivery)&&gap>3.05&&gap<(hauling?8.8:17)){
        b.sprint=1.2;b.rest=6.2;
      }
      const standOff=hauling?2.45:Math.max(1.95,faceDistance(b)+.01);
      if(gap>.28&&(!seen||gap>standOff)){
        b.walking=true;
        const pace=b.sprint?10.5:profile(b).speed;
        const transportPace=Math.max(0,Number(s.deliveryPace)||
          (hauling?Math.abs(s.truck.speed):0));
        const speed=delivery?Math.max(pace,Math.min(18,transportPace+(b.sprint||hook?4.5:.84*(gap-5.4)))):pace;
        moveTo(b,goal,speed,dt,seen&&!hauling||clear(b,goal));
        tactics.track(b);
      }else b.yaw=heading(b,goal)+Math.sin(b.lost*6)*.52;
    }
    // Resolve incidental overlap left by a blocked path or two simultaneous
    // charges. Keep the correction small so it never pops through scenery.
    for(let i=0;i<s.bears.length;i++)for(let j=0;j<i;j++){
      const a=s.bears[i],b=s.bears[j],gap=distance(a,b),minimum=bearRadius*2;
      if(a.visible===false||b.visible===false||gap>=minimum||!gap)continue;
      const angle=gap?heading(b,a):a.yaw||0,amount=(minimum-gap)/2+.012;
      separatePair(a,angle,amount);separatePair(b,angle+Math.PI,amount);
    }
    for(const b of s.bears){
      separate(b);
      advanceGait(b,dt);
    }
    recoil(dt);
  }
  function status(){
    s.danger=Infinity;s.windup=0;
    for(const b of s.bears)if(b.visible&&b.chasing&&!b.targetId){
      s.danger=Math.min(s.danger,distance(b,s),s.driving?distance(b,vehicleTarget()):Infinity);
      s.windup=Math.max(s.windup,b.windup);
    }
    s.chase=s.danger<Infinity;
  }
  return {alarm,nearby,repel,launch,denimHit,withdraw,punch,hitWithTool,hitWithLog,tick,recoil,reset,status};
}

import type {Context} from './context.ts';
import type {Point} from '../core/math.ts';
import type {Bear} from './bear-state.ts';
import type {Actions} from '../core/controls.ts';
import type {Hit} from '../core/controls.ts';
import type {ContactPoint,Task} from './state.ts';
import type {Tree} from '../physics/timber-types.ts';

type Tap={tree:Tree;tool:number;hit?:Hit|null;centered:boolean;range:number};
type Source=Point & {playerId?:string|null};
import {clamp,d2,near} from '../core/math.ts';
import {face} from '../gameplay/orbit.ts';
import {canFell,treeDurability,equipped,nextHit,addMark,quietDelay,cooling,alarmThreshold,yellowLine,lockRange,strokes,isSaw,sawHoldTime,sawReleaseTime} from '../gameplay/harvest.ts';
import {throwDelay,throwSpec} from '../physics/log-throw.ts';
import {deckHeight} from '../gameplay/fleet.ts';
import {waterDepth,surface as groundAt} from '../gameplay/travel.ts';
import {glove,snapTrees} from '../gameplay/snap.ts';


export function createHarvest(ctx:Context){
  const {layout,state,trees,bears,treeRadius,learned,cue,random,say,collision}=ctx;
  const {walk,canStand,canStrikeTree}=collision;
  let healthTree:Tree|null=null,noiseLimit:number|null=null,attackCooldown=0,tapCooldown=0;
  let queuedTap:Tap|null=null,heldBear:Bear|null=null,snapTargets:Tree[]=[];

  const nearest=<T extends Point>(items:T[],range:number,filter:(item:T)=>boolean=()=>true)=>{
    let result=null,best=range;
    for(const item of items){
      if(Math.abs(item.x-state.x)>=best||Math.abs(item.y-state.y)>=best||!filter(item))continue;
      const distance=d2(state,item);
      if(distance<best){result=item;best=distance}
    }
    return result;
  };
  function nearestTree(){
    // Any trunk outside the cached square is at least this far away.
    const candidates=state.nearbyTrees();
    return nearest(candidates,treeRadius(),canFell)||nearest(trees,999,canFell);
  }
  function focus(){
    const active=trees[state.approach?.hit.index??state.stroke?.hit?.index??state.lockedTree];
    if(canFell(active)&&near(state,active,lockRange))return active;
    const c=Math.cos(state.yaw),v=Math.sin(state.yaw);
    let best=Infinity,target=null;
    for(const item of state.nearbyTrees()){
      const x=item.x-state.x,y=item.y-state.y;
      if(Math.abs(x)>2.45||Math.abs(y)>2.45||!canFell(item))continue;
      const distance=Math.hypot(x,y);
      if(distance>2.45)continue;
      const facing=(x*c+y*v)/Math.max(distance,.01);
      const score=distance+1.45*(1-facing);
      if(score<best){target=item;best=score}
    }
    return target;
  }
  function cancelStroke(){
    heldBear=null;
    state.approach=state.stroke=state.sawHold=null;
    state.autoMoving=false;state.heldTree=state.swingTree=state.swingTool=-1;
    state.swing=state.swingDuration=state.previousPunch=state.toolTime=0;state.swingPoint=null;
    attackCooldown=tapCooldown=0;queuedTap=null;
  }
  const swing=(tree:Tree|null=null,hit:Hit|null=null)=>{
    state.swingId++;
    const tool=state.axe,profile=strokes[tool];
    const {cycle,tapInterval=cycle}=equipped(state);
    attackCooldown=cycle;tapCooldown=tapInterval??cycle;
    // The other fist can still be coming back when the next jab starts.
    state.previousPunch=!tool&&state.swingTool===tool?state.swing:0;
    state.swingTool=tool;
    if(!tool)state.punchSide*=-1;
    state.swingDuration=state.swing=profile?.duration??(tool?tapInterval:2*tapInterval);
    state.heldTree=tree?.index??-1;
    state.toolTime=state.swing+.55;
    state.swingTree=tree?.index??-1;
    state.swingPoint=hit?.point??null;
    state.stroke=profile?{tool,hit,treeIndex:state.swingTree,landed:false,...profile}:null;
    if(profile)cue('toolWindup',tool);
  };
  function treeHealth(tree:Tree,local=false){
    if(state.tutorial||(!local&&(!state.toast||healthTree!==tree)))return;
    if(tree.cut)return say(tree.wood.name+"倒下了 · 靠近原木按右键抬起");
    say(treeDurability(tree)+(state.noise>=yellowLine?" · 停手能降噪":""));
    healthTree=tree;
  }
  function applyHit(tree:Tree,hit?:Hit|ContactPoint|null,petDamage?:number){
    if(!canFell(tree))return;
    const net=ctx.net,pursuit=ctx.pursuit,physics=ctx.physics,petWork=ctx.petWork;
    if(!petDamage){
      state.swingTree=tree.index;
      petWork.struck(tree);
    }
    const next=nextHit(state,tree,petDamage),damage=next.hits-tree.hits;
    // Only local contact starts the meter. A helper's stroke must not
    // make it flicker off while the player is still chopping.
    if(!petDamage&&damage>0)state.chopNoiseActive=true;
    const mark=hit&&hit.x!=null&&hit.y!=null&&hit.z!=null&&Number.isFinite(hit.x+hit.y+hit.z)
      ?{x:hit.x,y:hit.y,z:hit.z,damage}:null;
    state.contactId++;
    cue("chop",{tool:petDamage?0:state.axe,last:next.hits===tree.wood.hp,kind:tree.kind});
    state.quiet=0;
    state.noise=next.level;
    if(state.noise>=yellowLine)noiseLimit??=alarmThreshold(random);
    const loud=noiseLimit!==null&&state.noise>=noiseLimit;
    if(net?.isClient){
      // Display the confirmed total, including strikes made by other players
      // while this one was in flight. The echo also paints the mark once.
      net.onTreeHit?.(tree.index,mark,!!petDamage,loud);
      return;
    }
    addMark(tree,mark,damage);
    tree.hits=next.hits;
    // A pause allows quiet harvesting. Rapid strikes and valuable timber
    // bring the warning forward, even with a one-hit tool.
    let warning=false;
    const close=pursuit.nearby(tree);
    if((close||loud)&&(state.lastAlertTree!==tree.index||!state.chase)){
      state.lastAlertTree=tree.index;
      warning=pursuit.alarm(false,tree,{nearby:close});
      if(warning&&!petDamage){
        state.stopCut=true;queuedTap=null;
        stopSaw();
        if(state.tutorial&&!learned.has("alarm")){learned.add("alarm");state.firstAlarm=2.5}
      }
    }
    if(tree.hits<tree.wood.hp){
      if(!warning)treeHealth(tree,!petDamage);
      return;
    }
    physics.fell(tree);
    if(!warning&&!state.tutorial)say(tree.wood.name+"倒下了 · 靠近原木按右键抬起");
  }
  function treeAlarm(){
    state.stopCut=true;queuedTap=null;
    stopSaw();
    state.alarm=1.3;
    if(state.tutorial&&!learned.has("alarm")){learned.add("alarm");state.firstAlarm=2.5}
    const b=bears.find(b=>b.chasing)??bears[0];
    if(b)cue('alert',{kind:b.kind,id:b.id,distance:d2(state,b),pan:0,driving:false});
    say("伐木警报！护林熊正在赶来");
  }
  function strikeTree(tree:Tree,hit?:Hit|null){
    state.approach=null;
    if(hit&&!canStrikeTree(tree,hit.point)){
      state.lockedTree=-1;say("有障碍挡住了树干",1);return;
    }
    if(hit&&state.thirdPerson)face(state,Math.atan2(tree.y-state.y,tree.x-state.x));
    swing(tree,hit);ctx.petWork.join(tree);
    if(!state.stroke)applyHit(tree,hit);
  }
  // Test the entire straight approach at walking width. Never route a
  // player around an obstacle, through a truck or across another trunk.
  function clearApproach(tree:Tree,distance:number){
    const dx=tree.x-state.x,dy=tree.y-state.y;
    const length=Math.hypot(dx,dy);
    if(length<.001)return false;
    const travel=length-distance;
    for(let n=Math.ceil(travel/.16);n>0;n--){
      const k=Math.min(travel,n*.16)/length;
      if(!canStand(state.x+dx*k,state.y+dy*k))return false;
    }
    return true;
  }
  function workDistance(tree:Tree){
    return tree.wood.radius*(tree.scale||1)+(strokes[state.axe]?.reach??.86);
  }
  function beginCut(hit:Hit|null|undefined,manual:boolean){
    if(state.carrying){cue("deny");say("先放下木材");return}
    let tree=hit===undefined?focus():hit&&trees[hit.index];
    if(hit===undefined&&!tree){
      // Direction-only input has no camera ray. Extend its reach only
      // for a trunk crossing the player's line of sight.
      const c=Math.cos(state.yaw),v=Math.sin(state.yaw);
      tree=nearest(state.nearbyTrees(),lockRange,t=>{
        const x=t.x-state.x,y=t.y-state.y;
        return canFell(t)&&x*c+y*v>0&&Math.abs(x*v-y*c)<t.wood.radius*(t.scale||1)+.12;
      });
    }
    if(!tree||!canFell(tree)||!near(state,tree,lockRange)){
      swing();if(!state.stroke)cue("swipe");say("对准树干，在 "+lockRange+" 米内出手",.8);return;
    }
    const distance=workDistance(tree);
    const range=d2(state,tree);
    // A precise aim carries a point on the bark. For direction-only input
    // the ordinary unassisted melee range still applies.
    const reach=hit?distance:2.45;
    // Close hits bend the elbows in the pose solver, without moving the player.
    if(range>reach+.04){
      if(manual||state.air){say("停下并对准树干，自动靠近",.8);return}
      if(!clearApproach(tree,distance)){
        state.lockedTree=-1;say("前面有障碍，换个角度再砍",1);return;
      }
      state.approach={tool:state.axe,hit:hit??{index:tree.index},distance,stuck:0};
      return;
    }
    strikeTree(tree,hit);
  }
  function advance(dt:number){
    const task=state.approach;
    if(!task)return;
    const tree=trees[task.hit.index];
    const yaw=Math.atan2(tree.y-state.y,tree.x-state.x);
    const angle=yaw-state.yaw;
    face(state,state.yaw+clamp(Math.atan2(Math.sin(angle),Math.cos(angle)),-dt*5,dt*5));
    const before=d2(state,tree);
    // Clamp the last stride even if contact or another input closed the gap.
    const step=4.9*dt*(1-.38*waterDepth(layout,state.x,state.y));
    if(before>task.distance)walk(state,Math.min(before-task.distance,step),yaw);
    const after=d2(state,tree);
    state.autoMoving=before-after>.001;
    if(task.hit.point&&!state.thirdPerson){
      const height=task.hit.point.y-groundAt(layout,state.x,state.y)-1.31-(state.skating?deckHeight:0);
      const pitch=Math.atan2(height,Math.max(.5,after-tree.wood.radius*(tree.scale||1)));
      state.pitch+=clamp(clamp(pitch,-1.05,.74)-state.pitch,-dt*2.6,dt*2.6);
    }
    task.stuck=state.autoMoving?0:task.stuck+dt;
    if(task.stuck>.17){
      state.approach=null;say("有障碍，换个角度再砍",1);return;
    }
    if(after<=task.distance+.04)strikeTree(tree,task.hit.x==null?null:task.hit);
  }
  function stopSaw(){
    const stroke=state.stroke;
    if(!stroke?.saw||stroke.ending)return;
    stroke.ending=true;
    stroke.frozen=stroke.landed?stroke.contact:1-state.swing/stroke.duration;
    state.swing=sawReleaseTime;
    attackCooldown=Math.min(attackCooldown,sawReleaseTime);
  }
  // A press owns one tree and one contact point. Finishing a trunk never
  // transfers a running saw to the next trunk behind it.
  function sawTrigger(dt:number,controls:Actions,interrupt:boolean){
    const held=controls.holding??controls.holdStrike??controls.strike;
    if(!held||!isSaw(state.axe)||state.sawHold?.tool!==state.axe){
      state.sawHold=null;
    }
    if(held&&isSaw(state.axe)){
      state.sawHold??={tool:state.axe,hit:controls.hit,age:0,started:false};
      state.sawHold.age+=dt;
      if(interrupt)state.sawHold.started=true;
    }
    if(!state.sawHold||interrupt){
      if(state.approach&&isSaw(state.approach.tool))state.approach=null;
      stopSaw();
    }
    return state.sawHold&&!state.sawHold.started&&state.sawHold.age>=sawHoldTime;
  }
  function updateStroke(dt:number){
    const stroke=state.stroke;
    if(!stroke)return;
    if(!state.swing||state.axe!==stroke.tool||state.driving||state.carrying||state.repelTime>0){
      state.stroke=null;return;
    }
    if(stroke.ending)return;
    const contactTime=stroke.duration*(1-stroke.contact);
    if(stroke.landed){
      if(!stroke.saw||stroke.cutTime==null||stroke.nextHit==null)return;
      stroke.cutTime+=dt;
      state.swing=contactTime+dt;
      if(stroke.cutTime<stroke.nextHit)return;
      stroke.nextHit+=stroke.duration;
    }else{
      if(state.swing-dt>contactTime+1e-8)return;
      stroke.landed=true;
      if(stroke.saw){
        stroke.cutTime=contactTime-(state.swing-dt);
        stroke.nextHit=stroke.duration;
        state.swing=contactTime+dt;
      }
    }
    const combat=ctx.combat;
    if(stroke.peer){
      combat.hitPlayer(stroke.peer,'melee');
      stopSaw();
      return;
    }
    if(stroke.bear){
      if(!combat.meleeContact(stroke.bear,state)){
        heldBear=null;stopSaw();
      }
      return;
    }
    const tree=trees[stroke.treeIndex];
    if(!canFell(tree)||!near(state,tree,2.45)||stroke.hit&&!canStrikeTree(tree,stroke.hit.point)){
      stopSaw();return;
    }
    applyHit(tree,stroke.hit);
    if(tree.cut)stopSaw();
  }
  const dropWood=(seconds?:number)=>{
    if(!state.carrying||state.driving)return;
    const dropped=state.carrying;
    const spec=seconds!=null&&seconds>=throwDelay?throwSpec(state,seconds):null;
    const physics=ctx.physics;
    physics.release();
    const thrown=spec&&physics.launchLog(dropped,spec);
    if(thrown)state.throwTime=.36;
    cue(thrown?"swipe":"drop");state.toast="";
    ctx.net?.onLogDrop?.(dropped,thrown?spec:undefined);
  };
  function startSnap(){
    if(state.snapCooldown>0){
      say("响指冷却中 · "+Math.ceil(state.snapCooldown)+" 秒",.9);
      return;
    }
    if(state.driving)return;
    if(state.carrying){say("先装车或放下木材");return}
    snapTargets=snapTrees(trees,state,random);
    if(!snapTargets.length){say(glove.radius+" 米内没有可伐的树");return}
    cancelStroke();state.toolIdle=0;
    state.swingId++;
    state.snapTime=state.swing=state.swingDuration=glove.duration;
    state.snapCooldown=glove.cooldown;
  }
  function releaseSnap(){
    snapTargets=snapTargets.filter(canFell);
    const total=snapTargets.length;
    cue("snap",total);
    if(!total)return;
    const net=ctx.net,physics=ctx.physics,pursuit=ctx.pursuit;
    if(net?.isClient){
      const indices=snapTargets.map(t=>t.index);
      snapTargets=[];
      state.quiet=0;state.noise=1;state.chopNoiseActive=false;
      net.onSnapTrees?.(indices);
      say("响指震倒 "+total+" 棵树");
      return;
    }
    for(const tree of snapTargets)physics.fell(tree);
    state.quiet=0;state.noise=1;state.chopNoiseActive=false;
    state.lastAlertTree=snapTargets[0].index;
    snapTargets=[];
    const warning=pursuit.alarm(false,state,{snap:true,total});
    say("响指震倒 "+total+" 棵树 · "+(warning?"护林熊正在赶来":"等木头落地后按右键抬起"));
  }
  function applyRemoteTreeHit(index:number,damage:number,mark:ContactPoint|null,from?:Source){
    const tree=trees[index];
    if(!canFell(tree))return null;
    const actual=Math.min(tree.wood.hp-tree.hits,Math.max(1,damage||1));
    addMark(tree,mark,actual);
    tree.hits+=actual;
    if(from?.playerId&&ctx.pursuit.nearby(tree,from)){
      ctx.pursuit.alarm(false,tree,{nearby:true,targetId:from.playerId});
    }
    let log=null;
    if(tree.hits>=tree.wood.hp){
      log=ctx.physics.fell(tree,{from});
    }
    treeHealth(tree);
    return {tree,log};
  }
  function applyRemoteSnap(indices:number[],from?:Source){
    const felled=[];
    const physics=ctx.physics;
    for(const index of indices){
      const tree=trees[index];
      if(!canFell(tree))continue;
      const log=physics.fell(tree,{from});
      if(log)felled.push({tree,log});
    }
    if(felled.length&&from?.playerId){
      ctx.pursuit.alarm(false,from,{snap:true,total:felled.length,targetId:from.playerId});
    }
    return felled;
  }
  function queueTapIfEarly(press:boolean,task:Task|null,interrupt:boolean,controls:Actions){
    if(queuedTap&&(press||task||interrupt||state.shop||controls.snap||queuedTap.tool!==state.axe||
      queuedTap.tree.cut||!near(state,queuedTap.tree,queuedTap.range)||
      (queuedTap.centered&&controls.lock!=null&&controls.lock!==queuedTap.tree.index)))queuedTap=null;
    if(press&&!task&&!interrupt&&!state.shop&&tapCooldown>1e-8&&tapCooldown<=.10+1e-8){
      const tree=controls.hit===undefined?focus():controls.hit&&trees[controls.hit.index];
      if(tree&&canFell(tree)&&tree.index===state.swingTree){
        queuedTap={tree,tool:state.axe,hit:controls.hit,centered:controls.lock===tree.index,
          range:controls.hit?workDistance(tree)+.04:2.45};
      }
    }
    return press||!!queuedTap;
  }
  function decayNoise(dt:number,controls:Actions,held:boolean){
    const elapsed=state.quiet;
    state.quiet+=dt;
    if(!state.petWork&&!state.stroke&&!controls.strike&&(!held||state.stopCut||state.carrying||state.heldTree===-1))
      state.noise=Math.max(0,state.noise-Math.max(0,state.quiet-Math.max(elapsed,quietDelay))*cooling);
    if(!state.noise)state.chopNoiseActive=false;
    if(state.noise<yellowLine)noiseLimit=null;
  }
  function decayCooldowns(dt:number,held:boolean){
    attackCooldown=Math.max(0,attackCooldown-dt);
    tapCooldown=Math.max(0,tapCooldown-dt);
    state.previousPunch=Math.max(0,state.previousPunch-dt);
    state.swing=Math.max(0,state.swing-dt);
    // Speed up only the return stroke after a tap. The impact time and
    // a held tool's cadence are unchanged.
    const stroke=state.stroke;
    if(stroke?.landed&&stroke.tool&&!stroke.saw&&(!held||queuedTap)){
      const contact=stroke.duration*stroke.contact;
      const recovery=(equipped(state).tapInterval??stroke.duration)-contact;
      state.swing=Math.min(state.swing,tapCooldown*(stroke.duration-contact)/recovery);
    }
    if(state.swing<1e-8){
      state.swing=state.previousPunch=0;
      state.stroke=state.swingPoint=null;
    }
  }
  return {
    nearest,nearestTree,focus,cancelStroke,swing,treeHealth,applyHit,treeAlarm,strikeTree,
    clearApproach,workDistance,beginCut,advance,stopSaw,sawTrigger,updateStroke,dropWood,
    startSnap,releaseSnap,applyRemoteTreeHit,applyRemoteSnap,queueTapIfEarly,decayNoise,decayCooldowns,
    clearHealthTree(){healthTree=null},
    clearQueuedTap(){queuedTap=null},
    hasQueuedTap(){return !!queuedTap},
    takeQueuedTap(){const t=queuedTap;queuedTap=null;return t},
    clearSnap(){snapTargets=[]},
    getPendingSnap(snapTime:number){return snapTime&&snapTargets.length?snapTargets:null},
    getHeldBear(){return heldBear},
    setHeldBear(b:Bear){heldBear=b},
    clearHeldBear(){heldBear=null},
    readyToAttack(tap:boolean){return (tap?tapCooldown:attackCooldown)<=1e-8},
    resetNoiseLimit(){noiseLimit=null},
  };
}

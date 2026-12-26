import type {Context} from './context.ts';
import type {Point} from '../core/math.ts';
import type {Bear} from './bear-state.ts';
import type {Actions} from '../core/controls.ts';
import type {Peer,RescueTarget} from './state.ts';
import type {Impact} from '../gameplay/reactions.ts';
import type {Log,Carrier} from '../physics/timber-types.ts';
import type {logTarget} from '../physics/log-throw.ts';

type Contact=Point & {air?:number};
type Source=Contact & {
  playerId?:string|null;axe?:unknown;swing?:unknown;swingTool?:unknown;stroke?:unknown;
  driving?:boolean;carryingKind?:string|null;carrying?:unknown;mapOpen?:boolean;
  rideHome?:object|null;reaction?:unknown;dodge?:unknown;repelYaw?:number;gasLeft?:number;yaw?:number;
};
import {clamp,d2,near} from '../core/math.ts';
import {face,stopTurning} from '../gameplay/orbit.ts';
import {maxHp} from '../gameplay/health.ts';
import {strokes} from '../gameplay/harvest.ts';
import {moves,moveLevel,repelMode,repelRange} from '../gameplay/jeans.ts';
import {duration,squeeze,spinStart,crosses,gasCloud,touchesGas,gasLife} from '../gameplay/denim-action.ts';
import {bearContact} from '../gameplay/bear-body.ts';
import {reactions} from '../gameplay/reactions.ts';
import {canBeHit,playerImpact,ramSpeed} from '../physics/player-combat.ts';
import {surface as groundAt} from '../gameplay/travel.ts';
import {defeatTime} from '../gameplay/defeat.ts';
import {awaitingRescue,canRescue,rescueWindow,rescueDuration,rescueImpact} from '../gameplay/rescue.ts';


export function createCombat(ctx:Context){
  const {layout,state,bears,roads,collision,cue,say,views}=ctx;
  const {obstructed}=collision;
  let specialPeer:Peer|null=null;
  const ramming=new Set<string>();
  // A swept contact can span multiple packets or simulation frames.
  const contacted=new Set<Bear|Peer>();

  const headingTo=(b:Point)=>Math.atan2(b.y-state.y,b.x-state.x);
  const clearReach=(b:Contact,r:number)=>near(state,b,r)&&!obstructed(state,b)&&
    Math.abs((state.air||0)+groundAt(layout,state.x,state.y)-(b.air||0)-groundAt(layout,b.x,b.y))<1.4;
  // Resolve the same bear at wind-up and contact. A fist has to reach
  // the bear's actual silhouette, which differs at the flank and muzzle.
  const toolReach=(source:Source=state)=>typeof source.axe==='number'&&source.axe?1.53+(strokes[source.axe]?.reach??.66):2.6;
  function reachableBear(b:Bear,source:Source=state){
    return b?.visible&&!b.hitFlee&&!b.gasFlee&&!b.flight&&!roads.safe(source)&&near(source,b,toolReach(source))&&
      !!(source.axe||bearContact(b,source.x,source.y,1))&&
      !obstructed(source,b)&&Math.abs((source.air||0)+groundAt(layout,source.x,source.y)-groundAt(layout,b.x,b.y))<1.4;
  }
  function meleeContact(b:Bear,source:Source){
    if(source.yaw==null||!reachableBear(b,source)||!(Math.cos(Math.atan2(b.y-source.y,b.x-source.x)-source.yaw)>.4))return false;
    const net=ctx.net;
    if(net?.isClient){
      // The server validates the contact pose for both fists and tools.
      net.onBearRepel?.(bears.indexOf(b),0);
      cue('bearHit',{kind:b.kind,id:b.id,melee:source.axe?'tool':'punch',distance:d2(source,b),pan:0});
      return true;
    }
    const pursuit=ctx.pursuit;
    return source.axe?pursuit.hitWithTool(b,source):pursuit.punch(b,source);
  }
  function bearTarget(controls:Actions){
    if(state.carrying||state.shop||state.driving)return;
    if(controls.bearIndex!=null){
      const target=bears[controls.bearIndex];
      return reachableBear(target)?target:null;
    }
    if(controls.hit||controls.aim)return;
    const yaw=state.yaw+(state.viewYaw||0),c=Math.cos(yaw),v=Math.sin(yaw);
    return ctx.harvest.nearest(bears,toolReach(),b=>{
      const x=b.x-state.x,y=b.y-state.y;
      return x*c+y*v>.46*Math.hypot(x,y)&&reachableBear(b);
    });
  }
  function swingAtBear(b:Bear){
    if(state.thirdPerson)face(state,Math.atan2(b.y-state.y,b.x-state.x));
    ctx.harvest.swing();
    // Fists and scissors reach the bear halfway through the animation.
    if(!state.axe)cue('swipe');
    state.stroke??={tool:state.axe,duration:state.swing,treeIndex:-1,contact:.5,landed:false};
    state.stroke.bear=b;
    ctx.harvest.setHeldBear(b);
  }
  function playerInRange(peer:Peer,range:number){
    const p=peer.target;
    return peer.lastSeen!=null&&performance.now()-peer.lastSeen<1000&&canBeHit(p)&&
      clearReach(p,range);
  }
  function playerTarget(range:number,frontal=false){
    const view=state.yaw+state.viewYaw;
    let best=null;
    for(const peer of ctx.net?.peers?.values()??[]){
      const p=peer.target;
      if(frontal&&Math.cos(headingTo(p)-view)<=.55)continue;
      if(!playerInRange(peer,range))continue;
      best=peer;range=d2(state,p);
    }
    return best;
  }
  function hitPlayer(peer:Peer|null,action:string){
    const net=ctx.net;
    if(!peer||!net?.onPlayerHit||net.peers.get(peer.id)!==peer||!playerImpact(state,peer.target,action)||
        !playerInRange(peer,7))return false;
    net.onPlayerHit(peer.id,action);
    cue('impact',action==='melee'?3:6);
    return true;
  }
  // Test incoming speed before the solid body stops the vehicle.
  function checkRams(speed:number){
    const net=ctx.net;
    if(!net?.peers?.size||speed<ramSpeed||state.reaction){
      ramming.clear();return;
    }
    for(const peer of net.peers.values()){
      if(ramming.has(peer.id)){
        if(!near(state,peer.target,6))ramming.delete(peer.id);
      }else if(hitPlayer(peer,'ram'))ramming.add(peer.id);
    }
  }
  function receivePlayerHit(peer:Peer,action:string,confirmed?:Impact){
    if(state.defeat||!canBeHit(state))return false;
    // Use the server's contact direction even if the victim moved since
    // sampling. Local obstacles, dodges and recovery still protect them.
    const impact=confirmed??playerImpact(peer.target,state,action,.35);
    if(!impact||!clearReach(peer.target,7))return false;
    return reactToPlayer(peer,impact);
  }
  function receiveLogHit(throwerId:string,yaw:number){
    const peer=ctx.net?.peers.get(throwerId);
    if(!peer||throwerId===state.playerId||!Number.isFinite(yaw)||!canBeHit(state))return false;
    return reactToPlayer(peer,{kind:'log',yaw});
  }
  function confirmLogHit(name:string){
    cue('impact',5);
    say('原木砸晕了'+name+'！',1.3,true);
  }
  function reactToPlayer(peer:Peer,impact:Impact){
    const {duration,lift,label}=reactions[impact.kind];
    ctx.harvest.cancelStroke();stopTurning(state);
    state.throwAim=null;
    state.snapTime=state.repelTime=state.repelSkill=state.gasLeft=0;
    state.springTarget=state.clampTarget=specialPeer=null;
    state.running=false;state.trick=null;state.skateSpeed=state.carve=0;
    if(lift){
      state.skating=state.onBed=state.onRock=false;
      state.vertical=state.jumpVelocity=lift;
    }
    state.reaction={...impact,by:peer.id,left:duration};
    state.playerGuard=duration+.6;
    cue('impact',lift||3);
    say('被 '+peer.name+' '+label+'了！',1.1,impact.kind==='log');
    return true;
  }
  function onLogHit(log:Log,target:NonNullable<ReturnType<typeof logTarget<Bear>>>,owner:Carrier,yaw:number){
    const net=ctx.net;
    // A guest predicts the flight for immediate feedback. Only the server
    // commits the first contact, even if the thrower has since moved.
    if(net?.isClient)return;
    if(owner===state.playerId&&target.bear){
      ctx.pursuit.hitWithLog(target.bear,log,state);
      return;
    }
    if(!net||!owner)return;
    const peer=net.peers.get(owner);
    if(owner!==state.playerId&&!peer)return;
    if(target.bear&&peer){
      ctx.pursuit.hitWithLog(target.bear,log,{...peer.target,playerId:owner});
    }else if(target.player===state.playerId){
      if(receiveLogHit(owner,yaw))net.sendState?.();
    }else if(target.player){
      net.onLogHit?.(target.player,owner,yaw);
    }
  }
  function rescuerFor(id:string,fall:number){
    for(const peer of ctx.net?.peers?.values()??[]){
      const r=peer.target.rescue;
      if(r&&r.targetId===id&&r.defeatId===fall&&peer.lastSeen!=null&&performance.now()-peer.lastSeen<1000)return peer;
    }
  }
  function rescueTarget(targets?:RescueTarget[]){
    if(targets)targets.length=0;
    if(!ctx.net?.peers?.size||state.defeat||state.rescue)return null;
    let best=null,range=Infinity;
    for(const {id,target:p,lastSeen} of ctx.net.peers.values()){
      if(!awaitingRescue(p)||lastSeen==null||performance.now()-lastSeen>1000)continue;
      if(rescuerFor(id,p.defeat.id))continue;
      const distance=d2(state,p);
      const ready=canRescue(state,p)&&clearReach(p,3.1);
      // Mark every available teammate, but keep a single interaction target.
      const candidate={id,x:p.x,y:p.y,near:distance<=3.1,ready};
      targets?.push(candidate);
      if(best?.ready&&!ready)continue;
      if(best?.ready===ready&&distance>=range)continue;
      range=distance;
      best=candidate;
    }
    return best;
  }
  function startRescue(id:string){
    const net=ctx.net;
    const target=net?.peers.get(id)?.target;
    if(!net||!target||!awaitingRescue(target))return;
    const {x,y,yaw,air,defeat}=target;
    ctx.harvest.cancelStroke();stopTurning(state);
    state.rescue={targetId:id,defeatId:defeat.id,x,y,yaw,air,elapsed:0};
    state.rescueTarget=null;
    state.rescueTargets.length=0;
    state.running=false;
    net.sendState?.();
  }
  function stepRescue(dt:number){
    const net=ctx.net;
    const r=state.rescue;
    if(!r||!net?.playerId){state.rescue=null;return}
    const peer=net.peers.get(r.targetId),p=peer?.target;
    // Simultaneous helpers agree on one actor before either lands.
    const other=rescuerFor(r.targetId,r.defeatId);
    if(!p||p.defeat?.id!==r.defeatId||peer.lastSeen==null||performance.now()-peer.lastSeen>1000||
        (other&&other.id<net.playerId)||!canRescue(state,p)||!clearReach(p,3.1)){
      state.rescue=null;
      return;
    }
    const before=r.elapsed;
    r.elapsed=Math.min(rescueDuration,before+dt);
    if(before<rescueImpact&&r.elapsed>=rescueImpact)cue('compress');
    if(r.elapsed>=rescueDuration){
      net.onRescue?.(r.targetId,r.defeatId);
      state.rescue=null;
    }
  }
  function revive(peer:Peer,id:number){
    const net=ctx.net,d=state.defeat,r=peer.target.rescue;
    if(!net||!d?.multiplayer||d.returning||d.id!==id||defeatTime(d)>=rescueWindow||
       !r||r.targetId!==net.playerId||r.defeatId!==id||r.elapsed<rescueDuration||
       !canRescue(peer.target,state)||!clearReach(peer.target,3.1))return false;
    Object.assign(state,{defeat:null,hp:maxHp,regenWait:null,invulnerable:3,playerGuard:3,
      thirdPerson:views.walk,viewYaw:0,orbitTime:0,dodgeReady:0});
    cue('revive');
    say(peer.name+'把你救起来了！');
    ctx.updateTarget();
    return true;
  }
  const inRange=(b:Bear,r:number)=>b.visible&&clearReach(b,r);
  const withinReach=(b:Bear,mode:number)=>!b.hitFlee&&!b.gasFlee&&(b.chasing||mode>=2&&!roads.safe(state))&&
    inRange(b,repelRange[mode]);
  function contact(b:Bear,mode:number,message:string,seconds?:number){
    if(contacted.has(b)||b.hitFlee||b.resist>0||b.gasFlee>0)return false;
    const net=ctx.net;
    if(net?.isClient){
      net.onBearRepel?.(bears.indexOf(b),mode);
    }else if(!impactBear(b,mode,state))return false;
    contacted.add(b);
    if(b.hitFlee>0)say(b.name+'逃回林里了！',1.5);
    else say(message,seconds);
    return true;
  }
  const attack=(request:number|true)=>{
    if(state.driving||state.denimReady>0||state.trick||state.repelTime>0)return;
    // Keyboard and touch both select a move. An unnumbered attack still
    // uses the worn pair for callers that request the default action.
    const mode=request===true?repelMode(state.jeans):request;
    const move=moves[mode];
    if(!Number.isInteger(mode)||!duration[mode]||!move)return;
    if(mode>moveLevel(state)){
      say('去牛仔裤店升到「'+move.garment+'」解锁这招',1.6);cue('deny');return;
    }
    const targets=bears.filter(b=>withinReach(b,mode))
      .sort((a,b)=>Number(a.resist>0)-Number(b.resist>0)||d2(a,state)-d2(b,state));
    specialPeer=targets.length?null:playerTarget(repelRange[mode]);
    if(!targets.length&&!specialPeer&&state.chase){say("等熊靠近再顶开",1);return}
    contacted.clear();
    state.repelSkill=mode;state.repelTime=duration[mode];state.toolTime=0;
    state.denimReady=mode===4?gasLife+.45:Math.max(1.15,state.repelTime+.2);
    const first=targets[0]??specialPeer?.target;
    state.repelYaw=first?headingTo(first):state.yaw+Math.PI;
    ctx.harvest.cancelStroke();
    state.tryAttack=false;
    state.springTarget=mode===1?targets[0]??null:null;
    state.springReach=mode===1&&first?clamp(d2(state,first)-1.06,.38,2.05):1.45;
    if(mode===1){
      cue("stretch");
      // Reserve the short wind-up without moving or hurting the bear.
      if(state.springTarget&&!state.springTarget.resist)state.springTarget.bracing=.20;
      return;
    }
    state.clampTarget=mode===2?targets[0]:null;
    state.clampReach=first?d2(state,first):2.25;
    if(mode===4)state.gasLeft=gasLife;
    // The nearest bear braces for the wind-up. A second bear keeps moving
    // and may leave the sweep, or walk into it from the other side.
    if(targets[0]&&!first.resist)first.bracing=mode===2?squeeze:mode===3?spinStart:.4;
    cue("repel",mode);
  };
  function updateDenim(dt:number){
    const id=state.repelSkill,t=duration[id]-state.repelTime;
    if(id===2&&specialPeer&&state.repelTime>0&&t<squeeze&&playerInRange(specialPeer,repelRange[2])){
      state.repelYaw=headingTo(specialPeer.target);
      state.clampReach=d2(state,specialPeer.target);
      if(t+dt>=squeeze)hitPlayer(specialPeer,'repel');
    }
    if(id===2&&state.repelTime>0&&state.clampTarget){
      const b=state.clampTarget;
      if(t<squeeze&&withinReach(b,id)){
        state.repelYaw=headingTo(b);
        state.clampReach=d2(state,b);
        if(t+dt>=squeeze&&!contact(b,2,'夹晕了，趁现在快跑！'))say('熊站稳了，快闪避！');
      }
      if(t+dt>=squeeze)state.clampTarget=null;
    }
    if(id===3&&state.repelTime>0){
      for(const b of bears){
        if(b.resist||!withinReach(b,id)||!crosses(t,t+dt,headingTo(b)-state.repelYaw,d2(state,b)))continue;
        contact(b,3,'甩飞了！',.85);
      }
      for(const peer of ctx.net?.peers?.values()??[]){
        const p=peer.target;
        if(!contacted.has(peer)&&crosses(t,t+dt,headingTo(p)-state.repelYaw,d2(state,p))&&
           hitPlayer(peer,'repel'))contacted.add(peer);
      }
    }
    if(state.gasLeft>0){
      state.gasLeft=Math.max(0,state.gasLeft-dt);
      const cloud=gasCloud(state);
      for(const b of bears)if(touchesGas(cloud,b)&&inRange(b,repelRange[4]))contact(b,4,'熊被熏跑了！',1);
      for(const peer of ctx.net?.peers?.values()??[]){
        if(!contacted.has(peer)&&hitPlayer(peer,'repel'))contacted.add(peer);
      }
    }
  }
  function impactBear(b:Bear,mode:number,source:Source){
    const pursuit=ctx.pursuit;
    if(mode===1)return pursuit.launch(b,.6,source);
    return pursuit.denimHit(b,mode===2?'clamp':mode===3?'spin':'gas',source);
  }
  function applyRemoteBearRepel(bearIndex:number,mode:number,source:Source){
    const bear=bears[bearIndex];
    const net=ctx.net;
    if(mode===0){
      if(!source||net?.isClient||source.driving||source.carryingKind||source.carrying||source.mapOpen||
        source.rideHome||source.reaction||source.dodge||typeof source.swing!=='number'||!(source.swing>0)||source.swingTool!==source.axe||
        typeof source.axe!=='number'||!Number.isInteger(source.axe)||!(source.axe===0||source.axe===1||strokes[source.axe]))return false;
      const stroke=source.stroke;
      if(source.axe===0&&(!stroke||typeof stroke!=='object'||!('tool' in stroke)||stroke.tool!==0||
        !('landed' in stroke)||!stroke.landed))return false;
      return meleeContact(bear,source);
    }
    if(!bear?.visible||!source||!Number.isInteger(mode)||mode<1||mode>4||
      !near(source,bear,repelRange[mode]+.45)||obstructed(source,bear)||bear.hitFlee||bear.gasFlee)return false;
    if(mode===4&&Number.isFinite(source.repelYaw)&&!touchesGas(gasCloud({...source,gasLeft:source.gasLeft??0}),bear,.45))return false;
    return impactBear(bear,mode,source);
  }
  return {
    toolReach,reachableBear,meleeContact,bearTarget,swingAtBear,
    playerInRange,playerTarget,hitPlayer,checkRams,receivePlayerHit,receiveLogHit,
    confirmLogHit,reactToPlayer,onLogHit,rescuerFor,rescueTarget,startRescue,
    stepRescue,revive,withinReach,contact,attack,updateDenim,impactBear,applyRemoteBearRepel,
    headingTo,
    resetCombat(){specialPeer=null;ramming.clear()},
    clearRams(){ramming.clear()},
    getSpecialPeer(){return specialPeer},
    clearSpecialPeer(){specialPeer=null},
  };
}

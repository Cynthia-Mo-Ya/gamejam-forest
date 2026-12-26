import type {Context} from './context.ts';
import type {Point} from '../core/math.ts';
import type {createTown} from './sim-town.ts';
import type {Controls} from '../core/controls.ts';
import {d2,clamp} from '../core/math.ts';
import {orbit,face} from '../gameplay/orbit.ts';
import {deckHeight,rides} from '../gameplay/fleet.ts';
import {trickPicker} from '../gameplay/skate-tricks.ts';
import {moveReaction} from '../physics/player-combat.ts';
import {smooth,waterDepth,surface as groundAt} from '../gameplay/travel.ts';
import {vehicleHandling} from '../../scene/logic/timber.mjs';

export function createMovement({layout,state,houses,collision,learned,cue,say}:Context,home:Point,
  physics:Context['physics'],combat:Context['combat'],town:ReturnType<typeof createTown>){
  const {walk,drive,separatePlayers,roofCeiling,supportHeight,bedHeight}=collision;
  const pickTrick=trickPicker();
  // A chassis samples both wheel contacts on the same surface that is rendered.
  // The change in road slope, not a speed zone, determines the vertical impact.
  function surface(x:number,y:number,yaw=0){
    const span=1.65,dx=Math.cos(yaw)*span,dy=Math.sin(yaw)*span;
    const height=groundAt(layout,x,y);
    const front=groundAt(layout,x+dx,y+dy),rear=groundAt(layout,x-dx,y-dy);
    const curvature=(front+rear-2*height)/(span*span);
    return {height,curvature,grade:(front-rear)/(2*span)};
  }

  function move(dt:number,controls:Controls,forward:number,aiming:boolean,beforeX:number,beforeY:number){
    const motionYaw=orbit(state,controls,forward,dt);
    if(aiming&&state.thirdPerson)face(state,state.yaw+state.viewYaw);
    state.pitch=clamp(state.pitch+(Number(controls.pitch)||0),state.driving||state.passenger?-.75:-1.52,.75);
    if(!state.driving)combat.clearRams();
    if(state.passenger){
      if(controls.board)town.board();
    }else if(state.driving&&state.truck){
      const ride=rides[state.ride],truck=state.truck;
      if(!ride||!('turn' in ride))return;
      const handling=vehicleHandling(physics.cargoLoad(),truck.speed,ride);
      const throttle=clamp(Number(controls.forward)||0,-1,1);
      const desired=throttle*(throttle<0?4:handling.topSpeed);
      const brake=Math.abs(desired)<Math.abs(truck.speed)||truck.speed*desired<0;
      const limit=dt*(brake?handling.brake:handling.launch);
      truck.speed+=clamp(desired-truck.speed,-limit,limit);
      const travel=truck.speed/ride.speed;
      const steer=(Number(controls.turn)||0)*.7+(Number(controls.right)||0)*ride.turn*dt;
      const steering=steer*(1-.18*(truck.topHeavy||0)*Math.abs(travel))
        +dt*.17*(truck.bias||0)*travel;
      const old={x:truck.x,y:truck.y};
      const rough=surface(old.x,old.y,truck.yaw);
      // Keep road handling unchanged. On steep banks, project wheel
      // travel onto the map along the heading, never across the slope.
      const steep=smooth((Math.abs(rough.grade)-.25)/.35);
      const horizontalSpeed=truck.speed/Math.hypot(1,rough.grade*steep);
      const jolt=Math.abs(rough.curvature)*horizontalSpeed**2;
      truck.bounce=(truck.bounce||0)*Math.exp(-dt*7)+Math.min(1,jolt/18)*dt*7;
      const hitWall=!drive(horizontalSpeed*dt,steering);
      if(state.orbitTime){
        const offset=state.viewYaw+state.yaw-truck.yaw;
        state.viewYaw=Math.atan2(Math.sin(offset),Math.cos(offset));
      }
      state.yaw=truck.yaw;
      state.x=truck.x;state.y=truck.y;
      combat.checkRams(dt?truck.speed:0);
      const speed=Math.abs(truck.speed);
      if(hitWall){cue("impact",speed);truck.speed*=.12}
      if((hitWall&&speed>3||jolt>22&&speed>4.5)&&state.cargo.length&&!(state.shock>0)){
        if(!hitWall)cue("jolt");
        state.shock=1.6;
        say("车身颠簸，松油门稳住木头");
      }
      state.shock=Math.max(0,(state.shock||0)-dt);
    }else{
      const right=Number(controls.right)||0;
      const mag=Math.hypot(forward,right);
      if(controls.jump&&(!state.air||state.onBed||state.onRock)){
        state.trick=state.skating?pickTrick(!!(state.carrying||controls.wood)):null;
        if(state.trick)cue('pop',state.trick.id);
        state.onBed=state.onRock=false;
        state.vertical=state.jumpVelocity=state.carrying?8.7:9.4;
      }
      if(controls.dodge&&state.dodgeReady<=0){
        state.dodge=.32;state.dodgeReady=3;
        state.dodgeYaw=mag>.1?motionYaw:state.yaw+Math.PI/2;
        learned.add("dodge");cue("swipe");
      }
      const vz=state.vertical;
      // Air is the support height above terrain. The board's deck adds
      // the same offset to the rider, camera and shoulder grip.
      if(!state.onBed&&!state.onRock){
        const bed=vz<0?bedHeight(state.x,state.y):0;
        const top=vz<=0&&state.air?supportHeight(state.x,state.y):0;
        const floor=Math.max(bed,top),next=state.air+(vz-11*dt)*dt;
        const landed=floor>0&&state.air>=floor-.02&&next<=floor;
        state.onBed=landed&&bed>=top;
        state.onRock=landed&&top>bed;
        state.air=landed?floor:Math.max(0,next);
        state.vertical=state.air&&!landed?vz-22*dt:0;
        if(state.trick&&(!state.air||landed)){
          cue('land',state.trick.id);
          state.trick=null;
        }
      }
      // Shift supplies the full bonus. A stick supplies a fraction, with
      // hysteresis on the running state so small thumb movements do not toggle it.
      const boost=clamp(Number(controls.run)||0,0,1);
      state.running=mag>.1&&boost>(state.running?.5:.7);
      separatePlayers();
      if(state.reaction)moveReaction(state,dt,walk);
      else if(state.dodge>0){
        const speed=state.carrying?9:14;
        walk(state,Math.min(dt,state.dodge)*speed,state.dodgeYaw);
      }
      else if(state.skating)town.skate(dt,forward,right,mag,motionYaw,boost);
      else if(mag||vz){
        const stride=(state.carrying?3.8:5)*(1+.6*boost);
        const speed=Math.min(1,mag)*stride*(1-.38*waterDepth(layout,state.x,state.y));
        walk(state,speed*dt,motionYaw);
      }
      if(state.onBed){
        const floor=bedHeight(state.x,state.y);
        if(floor)state.air=floor;
        else state.onBed=false; // step off the edge, then fall under gravity
      }
      // A second jump from a high furnishing can reach the sloped rafters.
      // Reserve headroom for the standing avatar above its feet.
      const room=houses.find(h=>h.contains(state.x,state.y));
      if(state.air){
        let limit=room&&room.id!=="H"?room.ceiling-1.48:roofCeiling(state.x,state.y,state.air);
        if(state.skating)limit-=deckHeight;
        if(state.air>limit){
          state.air=limit;
          state.vertical=Math.min(0,state.vertical);
        }
      }
      if(!learned.has("walk")&&room?.id!=="H"&&d2(state,home)>4){
        learned.add("walk");
        if(state.tutorial&&!state.denimReady&&houses.some(h=>h.id==="H"&&h.contains(beforeX,beforeY)))
          state.tryAttack=true;
      }
    }
  }
  return {move,surface};
}

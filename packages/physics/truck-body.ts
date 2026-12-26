import {Body,Box,Material,Vec3} from './bodies.ts';
import {gates,gateAngle,gateStep,decks,scooterRails} from '../gameplay/tailgate.ts';
import {logHalf as half} from '../gameplay/carry.ts';
import {clamp} from '../core/math.ts';
import type {Log,Entry} from './timber-types.ts';

const {sin,cos,abs}=Math;
const X=new Vec3(1,0,0),Z=new Vec3(0,0,1);
const deckSurface=new Material({friction:0});
export const slidingWood=new Material({friction:1});
export const physicsStep=1/90;
const step=physicsStep;

function cargoParts(id:number){
  if(id!==4&&id!==5&&id!==6)throw new RangeError('当前车辆没有货斗');
  return {gate:gates[id],deck:decks[id]};
}

// Same local axes and dimensions as the GLBs in tools/vehicles.
// +X is the front of the truck. The deck, tailgate and rails have open air above them.
export function truckBody(id=5){
  const body=new Body({type:Body.KINEMATIC,allowSleep:false});
  body.material=deckSurface;
  function box(x:number,y:number,z:number,w:number,h:number,d:number){
    body.addShape(new Box(new Vec3(w/2,h/2,d/2)),new Vec3(x,y,z));
  }
  if(id===3){
    const deck=decks[3];
    // Seat and pillion are separate from the tall handlebar and headlamp.
    box((deck.front+deck.rear)/2,deck.top-.2,0,deck.front-deck.rear,.4,deck.width*2);
    box((deck.front+deck.seatFront)/2,deck.seatTop-.23,0,deck.seatFront-deck.front,.46,deck.width*2);
    box(.51,.65,0,.48,1.18,.42);
    for(const [x,y,z,w,h,d] of scooterRails)box(x,y,z,w,h,d);
    return body;
  }
  const {gate,deck}=cargoParts(id);
  if(id===5){
    box(-.62,deck.top-.315,0,2.97,.63,1.81);
    box(1.39,1.07,0,1.08,1.86,1.8);
  }else{
    const first=deck.front,last=gate.x;
    box((first+last)/2,deck.top-.16,0,first-last,.32,gate.width*2);
    if(id===6)box(2.84,1.65,0,2.62,3.1,2.46);
    else box(.43,.52,0,1.06,1,.66);
  }
  const span=deck.front-gate.x,mid=gate.x+span/2,wall=deck.rail-deck.top;
  for(const side of [-1,1])box(mid,deck.top+wall/2,side*gate.width,span+.11,wall,.09);
  box(deck.front+.045,deck.top+wall/2,0,.09,wall,gate.width*2);
  // Always last so the same hinge updates both the shelf and the gate.
  box(0,0,0,.08,gate.length,gate.width*2-.06);
  return body;
}

export function pivotGate(truck:Body & {updateBoundingRadius?():void},progress:number,id=5){
  const {gate,deck}=cargoParts(id),offset=deck.lip-deck.hinge-.04,mid=gate.length/2;
  const i=truck.shapes.length-1,a=gateAngle(progress),c=cos(a),v=sin(a);
  truck.shapeOrientations[i].setFromAxisAngle(Z,a);
  truck.shapeOffsets[i].set(gate.x+offset*c-mid*v,deck.hinge+offset*v+mid*c,0);
  truck.updateBoundingRadius?.();
  truck.aabbNeedsUpdate=true;
}

// Measure the cylinder against the rotating inside face, in bed space.
// The gate is one shape of a kinematic truck: changing its angle alone
// neither wakes sleeping logs nor gives them a closing velocity.
export function closeGate(truck:Body,bodies:ReadonlyMap<Log,Entry>,held:Log|null,progress:number,id=5){
  let next=gateStep(progress,false,step);
  const {gate,deck}=cargoParts(id),hinge=gate.x,hingeHeight=deck.hinge,gateFace=deck.lip-hingeHeight;
  const inward=truck.quaternion.vmult(X);
  for(const [log,{body}] of bodies){
    if(body.position.distanceSquared(truck.position)>(3-hinge)**2)continue;
    const p=truck.pointToLocalFrame(body.position);
    const axis=truck.vectorToLocalFrame(body.quaternion.vmult(X));
    const support=(d:number)=>half*abs(d)+log.radius*Math.sqrt(Math.max(0,1-d*d));
    const length=support(axis.x),exposed=hinge+gateFace-(p.x-length);
    if(exposed<=0||p.x+length<=hinge||abs(p.z)>gate.width||
      p.y<deck.top||p.y-support(axis.y)>deck.rail)continue;
    function clearance(t:number){
      const a=gateAngle(t),c=cos(a),v=sin(a);
      const x=p.x-hinge,y=p.y-hingeHeight;
      const normal=axis.x*c+axis.y*v,tangent=axis.y*c-axis.x*v;
      // Only the portion over the panel can stop its rotation. A log
      // resting across the lip slopes down onto the lower bed beyond it.
      const along=y*c-x*v,margin=log.radius*Math.sqrt(Math.max(0,1-tangent*tangent));
      let end=normal>0?-half:half;
      if(abs(tangent)>1e-6){
        const lo=(-margin-along)/tangent,hi=(gate.length+margin-along)/tangent;
        end=clamp(end,Math.min(lo,hi),Math.max(lo,hi));
        if(abs(end)>half)return Infinity;
      }else if(along < -margin || along > gate.length+margin)return Infinity;
      return x*c+y*v-gateFace+end*normal-log.radius*Math.sqrt(Math.max(0,1-normal*normal));
    }
    const gap=clearance(next);
    if(gap>.01)continue;
    if(log===held){next=progress;continue}
    // Override static friction only for the sliding wood/deck pair, for
    // this solver step. Without slip the panel flips a long log upright.
    body.wakeUp();body.material=slidingWood;
    // Allow only a small compression per physics step. A blocked log
    // stalls the motor rather than letting the door sweep through it.
    if(gap<-.024){
      const before=clearance(progress);
      next=!Number.isFinite(before)||before<=-.024?progress:progress+(next-progress)*(before+.024)/(before-gap);
    }
    // Keep the panel low under a long overhang, then let the hinge rise
    // as the cut end clears. Only push along the truck's actual heading.
    next=Math.max(next,Math.min(progress,.86*Math.min(1,exposed/.32)));
    const deckVelocity=truck.getVelocityAtWorldPoint(body.position,new Vec3());
    const speed=body.velocity.dot(inward)-deckVelocity.dot(inward);
    const push=clamp(40*(Math.min(2.5,9*(exposed+.01))-speed),0,25);
    body.applyForce(inward.scale(body.mass*push));
  }
  return next;
}

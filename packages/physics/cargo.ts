import type {Cue} from '../core/sound-events.ts';
import type {Point} from '../core/math.ts';
import type {Ground} from '../core/geography.ts';
import type {CargoState,Entry,Log,LogBody,Solver,TruckBody} from './timber-types.ts';
import type {Solid} from './rapier-world.ts';
import {Body,RaycastResult,Vec3} from './bodies.ts';
import {logHalf} from '../gameplay/carry.ts';
import {decks,gates,scooterRack} from '../gameplay/tailgate.ts';

interface Strap {
  log:Log;body:LogBody;legs:{anchor:Vec3;rest:number}[];taut:boolean;
}
const suspensionMass:Record<number,number>={3:9,4:32,5:58,6:125};

const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(n,b));
const axisX=new Vec3(1,0,0);
// Equal-length cylinders. A half-metre diameter log weighs 21 kg.
export const woodMass=(r:number)=>21*(r/.25)**2;

// Membership is an observation, never a constraint on where a log sits.
// A log that briefly lifts off on a bump can still contribute to handling,
// but only a continuous resting contact can count towards a sale.
export function cargoPhysics(s:CargoState,bodies:ReadonlyMap<Log,Entry>,ground:Ground,cue:Cue){
  let strap:Strap|null=null,snapped=false,reinforced=0;
  const supported=new Set<Solid>(),grounded=new Set<Solid>(),links=new Map<Solid,Solid[]>();
  const frameVelocity=new Vec3();
  function reset(){
    strap=null;snapped=false;reinforced=0;
    if(s.truck)Object.assign(s.truck,{strap:null,bias:0,topHeavy:0,lean:0});
    supported.clear();grounded.clear();links.clear();
  }
  function detach(log:Log){
    if(strap?.log===log){strap=null;if(s.truck)s.truck.strap=null}
    const entry=bodies.get(log);
    if(entry){
      entry.supported=false;entry.still=entry.airborne=0;
      entry.body.allowSleep=true;
    }
    log.loose=false;
  }
  function cargoLoad(){
    const t=s.truck;
    if(!t)return 0;
    const yaw=t.yaw-(t.ride===6?t.bend||0:0);
    let mass=0,side=0,height=0;
    for(const log of s.cargo){
      const m=bodies.get(log)?.body.mass??woodMass(log.radius??.25);
      mass+=m;
      side+=m*(((log.y??t.y)-t.y)*Math.cos(yaw)-((log.x??t.x)-t.x)*Math.sin(yaw));
      height+=m*(bodies.get(log)?.aboveDeck||0);
    }
    const width=gates[t.ride]?.width??.68;
    const weight=mass/(mass+(suspensionMass[t.ride]??58));
    t.bias=clamp(side/(mass||1)/width,-1,1)*weight;
    t.topHeavy=clamp((height/(mass||1)-.3)/.65,0,1)*weight;
    return mass;
  }
  function saleCargo(){
    return s.cargo.filter(log=>{
      const e=bodies.get(log);
      return e?.supported&&(e.still??0)>=.12;
    });
  }

  // The contact normal points from bi to bj. Build upward support links,
  // removing logs resting partly on the world before traversing the stack.
  function classify(world:Solver,truck:TruckBody|null,dt:number){
    if(!truck)return;
    supported.clear();grounded.clear();links.clear();
    const held=s.carrying&&bodies.get(s.carrying)?.body;
    for(const contact of world.contacts){
      const y=contact.ni.y;
      if(Math.abs(y)<.075)continue;
      const upper=y>0?contact.bj:contact.bi,lower=y>0?contact.bi:contact.bj;
      if(!upper.wood||upper===held||upper.wood.falling)continue;
      if(lower===truck){
        if(Math.abs(y)>.38)supported.add(upper);
      }else if(lower.wood&&lower!==held&&!lower.wood.falling){
        if(!links.has(lower))links.set(lower,[]);
        links.get(lower)!.push(upper);
      }else if(lower.type===Body.STATIC)grounded.add(upper);
    }
    if(strap?.taut)supported.add(strap.body);
    for(const b of grounded)supported.delete(b);
    // Set iteration also visits new additions. A horizontal loop cannot
    // support itself, and a newly supported row is usable in the same tick.
    for(const lower of supported){
      for(const b of links.get(lower)??[])if(!grounded.has(b))supported.add(b);
    }
    const deck=decks[truck.ride],gate=gates[truck.ride];
    for(const [log,e] of bodies){
      const b=e.body;
      if(log===s.carrying||log.falling)continue;
      const index=s.cargo.indexOf(log);
      if(!supported.has(b)){
        e.still=0;e.supported=false;
        if(index<0)continue;
        e.airborne=(e.airborne||0)+dt;
        log.loose=true;
        if(!grounded.has(b)&&e.airborne<.35)continue;
        s.cargo.splice(index,1);s.drops.push(log);
        detach(log);cue('drop');
        continue;
      }
      e.supported=true;e.airborne=0;
      const p=truck.pointToLocalFrame(b.position);
      const slip=b.velocity.distanceTo(truck.getVelocityAtWorldPoint(b.position,frameVelocity));
      e.aboveDeck=p.y-(truck.ride===3?scooterRack.top:deck.top);
      const axis=truck.vectorToLocalFrame(b.quaternion.vmult(axisX));
      const rear=p.x-logHalf*Math.abs(axis.x)-log.radius*Math.sqrt(Math.max(0,1-axis.x*axis.x));
      log.loose=slip>.64||rear<(gate?.x??-1.7)-.08||p.y+log.radius>(deck.rail??.69);
      e.still=slip<.46&&b.angularVelocity.distanceTo(truck.angularVelocity)<.92?(e.still||0)+dt:0;
      if(index<0&&e.still>=.075){
        const i=s.drops.indexOf(log);
        if(i===-1)continue;
        s.drops.splice(i,1);s.cargo.push(log);
        b.allowSleep=false;b.wakeUp();
        cue('load');
      }
    }
  }

  // Two elastic legs share a moving saddle on a single exposed log. Their
  // rest lengths come from its actual pose. They can stretch and break.
  function fasten(truck:TruckBody){
    if(!s.driving||snapped||strap||!s.cargo.length)return;
    if(s.pet!=='Raccoon'&&s.pet!=='raccoon')return;
    let best=-Infinity;
    for(const log of s.cargo){
      const e=bodies.get(log);
      if(!e?.supported)continue;
      const p=truck.pointToLocalFrame(e.body.position);
      const score=p.y+Math.abs(p.z)*.25+(log.loose?.45:0);
      if(score<=best)continue;
      best=score;
      const gate=gates[truck.ride],deck=decks[truck.ride];
      // Fasten the strap to the timber slats, below the open side rails.
      const x=gate?clamp(p.x,gate.x,deck.front):clamp(p.x,scooterRack.supports[0],scooterRack.supports[1]);
      const z=gate?0:Math.sign(p.z)*scooterRack.side;
      const legs=[-1,1].map(side=>{
        const anchor=new Vec3(x,gate?deck.top+.05:scooterRack.top,z+side*(gate?.width??.27));
        return {anchor,rest:Math.max(.01,p.distanceTo(anchor)-.035)};
      });
      strap={log,body:e.body,legs,taut:false};
    }
    if(strap)cue('equip');
  }
  function brace(){
    if(!s.braced)return false;
    s.braced=false;reinforced=.56;cue('equip');
    return true;
  }
  function step(truck:TruckBody|null,dt:number){
    if(!truck||!s.truck)return;
    if(!s.driving)snapped=false;
    if(strap&&!s.cargo.includes(strap.log))detach(strap.log);
    fasten(truck);
    if(s.braced&&s.driving&&s.cargo.length&&(s.shock??0)>1.4)brace();
    if(reinforced>0){
      reinforced-=dt;
      for(const log of s.cargo){
        const b=bodies.get(log)?.body;
        if(!b)continue;
        const v=truck.getVelocityAtWorldPoint(b.position,frameVelocity).vsub(b.velocity);
        b.applyForce(v.scale(b.mass*Math.min(22,55/(v.length()||1))));
      }
    }
    if(!strap)return;
    const {body:b,legs,log}=strap;
    const p=truck.pointToLocalFrame(b.position);
    strap.taut=false;
    for(const {anchor,rest} of legs){
      const a=truck.pointToWorldFrame(anchor),delta=a.vsub(b.position);
      const extension=delta.length()-rest;
      if(extension<=0)continue;
      if(extension>.64){
        detach(log);snapped=true;cue('jolt');return;
      }
      strap.taut=true;
      delta.normalize();
      const speed=truck.getVelocityAtWorldPoint(a,frameVelocity).vsub(b.velocity).dot(delta);
      b.applyForce(delta.scale(b.mass*clamp(extension*115+speed*14,0,39)));
    }
    const points=s.truck.strap??=Array.from({length:9},()=>new Vec3());
    points[0].copy(legs[0].anchor);points[8].copy(legs[1].anchor);
    for(let i=0;i<7;i++){
      const a=Math.PI*i/6,r=log.radius+.019;
      points[i+1].set(p.x,p.y+r*Math.sin(a),p.z-r*Math.cos(a));
    }
    if(truck.ride===6){
      const angle=s.truck.bend||0,c=Math.cos(angle),v=Math.sin(angle);
      for(const a of points)a.set(a.x*c+a.z*v,a.y,a.z*c-a.x*v);
    }
  }

  // Test the sweep from the paw against the actual exposed end or side.
  // The cab, gate, bank and other logs can get in the way.
  function strike(world:Solver|undefined,truck:TruckBody|null,bear:Point,kind:string){
    if(!world||!truck||!s.cargo.length||!bear)return false;
    const here=new Vec3(bear.x,ground(bear.x,bear.y)+(kind==='cargo'?2.34:1.53),bear.y);
    const hit=new RaycastResult();
    let best=-Infinity,target;
    for(const log of s.cargo){
      const b=bodies.get(log)?.body;
      if(!b||here.distanceSquared(b.position)>20)continue;
      const axis=b.quaternion.vmult(axisX);
      const u=clamp(here.vsub(b.position).dot(axis),-logHalf+.035,logHalf-.035);
      const center=b.position.vadd(axis.scale(u));
      if(!world.raycastClosest(here,center,{collisionFilterMask:1},hit)||hit.body!==b)continue;
      if(hit.distance>(kind==='cargo'?2.55:1.95))continue;
      const score=log.height+(log.loose?.85:0)-.4*hit.distance;
      if(score<=best)continue;
      best=score;target={log,b,point:hit.hitPointWorld.clone()};
    }
    if(!target)return false;
    const {log,b,point}=target;
    const away=here.vsub(point);away.y=0;away.normalize();
    // A bear can still knock an exposed log off the tray. A fixed impulse
    // gives thicker pieces less speed and leaves the strap free to stretch.
    const impulse=(kind==='cargo'?93:65)*(brace()?.19:1);
    away.y=kind==='cargo'?1.22:.74;
    b.applyImpulse(away.scale(impulse),point.vsub(b.position));
    bodies.get(log)!.still=0;log.loose=true;
    return true;
  }
  return {step,classify,detach,reset,saleCargo,cargoLoad,strike};
}

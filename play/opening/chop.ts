import type {GameState} from '../../packages/simulation/state.ts';
import type {ActorFace} from './expressions.ts';
import {stageLog,type Shot,type Lens} from './shot.ts';
import {part,surfacePart,type Surface} from '../render/model.ts';
import * as T from '../vendor/three.module.min.js';
import {trunkFrame} from '../../packages/gameplay/trunk-frame.ts';
import {stumpHeight} from '../../packages/gameplay/harvest.ts';
import {notchSurface} from '../render/forest/chop-effects.ts';
import {arm} from '../render/actors/arm-rig.ts';

const strikes=[16.42,17.32,18.18],index=23;
const {cos,sin,abs,PI}=Math;
const unit=(t:number)=>Math.max(0,Math.min(1,t));
function ease(t:number,a:number,b:number){
  const p=unit((t-a)/(b-a));
  return p*p*(3-2*p);
}

export function chop({s,face}:{s:GameState;face:ActorFace}){
  const tree=s.trees[index],{angle,scale,height}=trunkFrame(tree,index);
  const wood=stageLog(tree.kind,.318);
  const scars=[1.404,1.132,.862].map((y,i)=>{
    // Surface points in the trunk's own rotated, non-uniform frame.
    const x=-.252-.006*i,z=.204+.005*i;
    return {x:(cos(angle)*x-sin(angle)*z)/scale,y:y/height,
      z:(sin(angle)*x+cos(angle)*z)/scale,damage:[17,20,24][i]};
  });
  const original={hits:tree.hits,cut:tree.cut,marks:tree.marks,fall:tree.fall};
  const guard={heldTree:s.heldTree,stroke:s.stroke,swingDuration:s.swingDuration,punchSide:s.punchSide};
  let active=false,hit=-1,dt=0,ground=0;
  const contact=new T.Vector3(),start=new T.Vector3(),goal=new T.Vector3(),grip=new T.Vector3();
  let bark:Surface|null=null,originalBark:T.Material,scarredBark:T.Material|undefined;
  const arms:ReturnType<typeof arm>[]=[];
  function restore(){
    if(!active)return;
    for(const joint of arms)joint?.restore();
    if(bark){bark.material=originalBark;bark=null}
    Object.assign(tree,original);
    Object.assign(s,guard);
    active=false;
  }
  function block(t:number){
    active=true;
    hit=strikes.findIndex(time=>abs(t-time)<.28);
    dt=hit<0?-1:t-strikes[hit];
    const n=strikes.filter(time=>time<=t).length;
    const push=ease(dt,-.195,-.01)*(1-ease(dt,.036,.267));
    const load=ease(dt,-.28,-.17)*(1-ease(dt,-.17,-.06));
    Object.assign(s,{x:tree.x-1.121+.112*push-.041*load-.18*ease(t,18.67,19.21),
      y:tree.y+.142,yaw:.174-(hit===2?.31*push:0),heldTree:t<18.52?index:-1,swingDuration:.56,
      swing:hit<0?0:.28-dt,swingTree:hit<0?-1:index,punchSide:hit===1?-1:1,
      stroke:hit<0?null:{duration:.56,contact:.5,landed:dt>=0}});
    face(t<16.075?1:t<18.69?3:4,t<18.69?6:8);
    tree.hits=n;tree.marks=scars.slice(0,n);
    tree.cut=t>=18.68;
    if(tree.cut){
      const p=unit((t-18.68)/.792);
      const tilt=PI/2*(1-p*(.21+.79*p));
      const axis=wood.axis.set(cos(tilt),sin(tilt),0);
      const floor=stumpHeight(tree)+(.259-stumpHeight(tree))*p*p;
      Object.assign(wood,{axis,x:tree.x+.16*p+1.2*axis.x,y:tree.y,
        height:ground+floor+1.2*axis.y,rotation:[0,0,sin(tilt/2),cos(tilt/2)]});
      tree.fall={log:wood,age:t-18.68,fade:ease(t,19.14,19.54)};
      s.drops=[wood];
    }
  }
  function shoot(t:number,lens:Lens,{trees,g,singleLog}:Pick<Shot,'trees'|'g'|'singleLog'>){
    const trunk=trees[index],x=tree.x-96,z=tree.y-64;
    ground=g(tree.x,tree.y);
    if(hit>=0){
      const p=scars[hit];
      const near:T.Group=trunk.userData.near;
      near.children[0].localToWorld(contact.set(p.x,p.y,p.z));
    }
    if(tree.cut){
      // Roadblocks share the oak model. Follow this drop even after a seek
      // has retired its old mesh, and only reuse the private scar material.
      const log=singleLog(wood);
      if(!log)throw Error('开场原木未生成');
      bark=surfacePart(log,'LogBark');
      originalBark=bark.material;
      if(!scarredBark){
        notchSurface(bark).update({wood:tree.wood,marks:scars.map(p=>({
          x:.16,z:.128,y:1.2+stumpHeight(tree)-p.y*height,damage:p.damage*.54
        }))});
        scarredBark=bark.material;
      }
      bark.material=scarredBark;
    }
    const q=ease(t,15.875,18.54),fall=ease(t,18.615,19.55);
    const shock=dt>=0?(1-ease(dt,0,.19))*(hit===2?1.4:1):0;
    lens([x+.23-1.04*q+1.81*fall,ground+1.25-.12*q+.85*fall+.028*shock*cos(dt*65),z+2.77-.50*q+2.03*fall],
      [x-.62+.06*q+1.03*fall,ground+1.044+.043*q+.014*shock,z+.12],
      39-3*q+6*fall,.012*sin(q*6)+.021*shock*sin(65*dt));
  }
  function pose(_time:number,{people}:Pick<Shot,'people'>){
    if(hit<0)return;
    const p=ease(dt,-.264,-.016)*(1-ease(dt,.052,.272));
    if(!p)return;
    const side=s.punchSide>0?1:-1;
    const mitten=part(part(people,'HandPoses'),side>0?'RightHand':'LeftHand');
    const joint=arms[side+1]??=arm(people,side);
    // Lift or dip clear of the previous scar before extending to the next.
    const recess=.19*(1-ease(dt,-.118,-.005)+ease(dt,.046,.178));
    goal.set(-.096-recess,-.013,hit===2?.052:.008).add(contact);
    mitten.getWorldPosition(start);
    mitten.position.copy(mitten.parent!.worldToLocal(start.lerp(goal,p)));
    joint.solve(mitten.localToWorld(grip.set(.021,-.165,0)));
  }
  return {restore,block,shoot,pose,dispose(){scarredBark?.dispose()}};
}

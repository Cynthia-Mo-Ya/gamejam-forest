import * as T from '../../play/vendor/three.module.min.js';
import {trunkFrame} from '../../play/trunk-frame.js';
import {stumpHeight} from '../../play/harvest.js';
import {notch} from '../../play/timber.js';
import {arm} from '../../play/arms.js';

const strikes=[16.42,17.32,18.18],index=23;
const {cos,sin,abs,PI}=Math;
const unit=t=>Math.max(0,Math.min(1,t));
function ease(t,a,b){
  const p=unit((t-a)/(b-a));
  return p*p*(3-2*p);
}

export function chop({s,face}){
  const tree=s.trees[index],{angle,scale,height}=trunkFrame(tree,index);
  const wood={kind:tree.kind,radius:.318};
  const scars=[1.404,1.132,.862].map((y,i)=>{
    // Surface points in the trunk's own rotated, non-uniform frame.
    const x=-.252-.006*i,z=.204+.005*i;
    return {x:(cos(angle)*x-sin(angle)*z)/scale,y:y/height,
      z:(sin(angle)*x+cos(angle)*z)/scale,damage:[17,20,24][i]};
  });
  const original={hits:tree.hits,cut:tree.cut,marks:tree.marks,fall:tree.fall};
  const guard={heldTree:s.heldTree,stroke:s.stroke,swingDuration:s.swingDuration,punchSide:s.punchSide};
  let active=false,hit=-1,dt=0,ground=0,contact,bark,originalBark,scarredBark;
  const arms=[];
  function restore(){
    if(!active)return;
    for(const joint of arms)joint?.restore();
    if(bark)bark.material=originalBark;
    Object.assign(tree,original);
    Object.assign(s,guard);
    active=false;
  }
  function block(t){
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
      const axis={x:cos(tilt),y:sin(tilt),z:0};
      const floor=stumpHeight(tree)+(.259-stumpHeight(tree))*p*p;
      Object.assign(wood,{axis,x:tree.x+.16*p+1.2*axis.x,y:tree.y,
        height:ground+floor+1.2*axis.y,rotation:[0,0,sin(tilt/2),cos(tilt/2)]});
      tree.fall={log:wood,fade:ease(t,19.14,19.54)};
      s.drops=[wood];
    }
  }
  function shoot(t,lens,{trees,g,scene}){
    const trunk=trees[index],x=tree.x-96,z=tree.y-64;
    ground=g(tree.x,tree.y);
    if(hit>=0){
      const p=scars[hit];
      contact=trunk.userData.near.children[0].localToWorld(new T.Vector3(p.x,p.y,p.z));
    }
    if(tree.cut&&scene){
      // The game swaps the standing trunk for a shorter movable log. Carry
      // the notches across in its local frame, restoring shared oak before
      // subsequent scenes can reuse this mesh.
      if(!bark){
        const moving=scene.children.find(o=>o.visible&&o.name==='Timber_'+tree.kind);
        bark=moving.getObjectByName('LogBark');
        originalBark=bark.material;
        notch(bark.parent).update({wood:tree.wood,marks:scars.map(p=>({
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
  function pose(t,{people}){
    if(hit<0)return;
    const p=ease(dt,-.264,-.016)*(1-ease(dt,.052,.272));
    if(!p)return;
    const side=s.punchSide;
    const mitten=people.getObjectByName('HandPoses').getObjectByName(side>0?'RightHand':'LeftHand');
    const joint=arms[side+1]??=arm(people,side);
    // Lift or dip clear of the previous scar before extending to the next.
    const recess=.19*(1-ease(dt,-.118,-.005)+ease(dt,.046,.178));
    const goal=contact.clone().add(new T.Vector3(-.096-recess,-.013,hit===2?.052:.008));
    const start=mitten.getWorldPosition(new T.Vector3());
    mitten.position.copy(mitten.parent.worldToLocal(start.lerp(goal,p)));
    joint.solve(mitten.localToWorld(new T.Vector3(.021,-.165,0)));
  }
  return {restore,block,shoot,pose,dispose(){scarredBark?.dispose()}};
}

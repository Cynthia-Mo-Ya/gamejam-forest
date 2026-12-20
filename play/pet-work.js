import {canFell,lockRange} from './harvest.js';
import {workers,petScale,petSize,petRadius} from './pet-catalog.mjs';
import {trunkFrame} from './trunk-frame.js';

const {sin,cos,atan2,hypot,sqrt}=Math;
const workRadius=15;
const distance=(a,b)=>hypot(a.x-b.x,a.y-b.y);

// Try the flank beside the player's companion first. Each Work clip has
// a different reach, measured from the rig origin to the near bark face.
function spot(s,tree,pet,canStand){
  const facing=atan2(tree.y-s.y,tree.x-s.x);
  const radius=tree.wood.radius*(tree.scale||1);
  const reach=radius+petScale*petSize(pet.id)*pet.surfaceZ;
  const clearance=petRadius(pet.id);
  for(const turn of [-1.35,1.35,-1.95,1.95,-.89,.89,Math.PI]){
    const yaw=facing+turn,x=tree.x-cos(yaw)*reach,y=tree.y-sin(yaw)*reach;
    if(hypot(x-s.x,y-s.y)>.68&&canStand(x,y,clearance))return {x,y,yaw};
  }
}

// The player's raycast records local trunk coordinates. Project the actual
// paw/beak contact into that same space so two cutters leave one set of marks.
function mark(tree,job,[,side,height]){
  const {angle,scale,height:vertical}=trunkFrame(tree);
  const size=petScale*petSize(job.id);
  const a=job.yaw+angle,lateral=side*size/scale;
  const depth=sqrt(Math.max(0,tree.wood.radius**2-lateral**2));
  return {
    x:sin(a)*lateral-cos(a)*depth,
    y:(height*size-(tree.rootOffset??0))/vertical,
    z:-cos(a)*lateral-sin(a)*depth
  };
}

export function createPetWork(s,applyHit,say,canStand=()=>true,canStrikeTree=()=>true){
  let recalled=false;
  function reset(){
    s.petWork=null;
    recalled=false;
  }
  reset();
  function begin(tree,pet,solo){
    if(!canFell(tree)||distance(s,tree)>lockRange)return false;
    const pose=spot(s,tree,pet,canStand);
    if(!pose)return false;
    s.petWork={...pose,id:pet.id,index:tree.index,solo,elapsed:0,cycle:0,contact:0};
    return true;
  }
  function join(tree){
    // The first punch and scissor cut land immediately, before tick().
    // Reserve the helper's place before calculating noise on that hit.
    const pet=workers[s.pet];
    if(pet&&!recalled&&!s.petWork&&!s.stopCut)begin(tree,pet,false);
  }
  function tick(dt,controls,target){
    const pet=workers[s.pet];
    if(!pet||s.shop||s.driving||s.passenger||s.rideHome||s.petWork&&s.petWork.id!==s.pet)return reset();
    const held=controls.holding??controls.holdStrike??false;
    if(!held)recalled=false;
    if(controls.pet&&s.petWork){
      s.petWork=null;
      recalled=held;
      say(pet.name+' · 已召回',1);
      return;
    }
    if(controls.pet){
      if(pet.id!=='Naiwa'&&pet.id!=='Raccoon')return say('按住伐木，'+pet.name+' 会跟着帮忙',1.5);
      if(!canFell(target)||distance(s,target)>lockRange)return say('靠近要砍的树，对准树干',1.3);
      if(pet.id==='Raccoon'&&target.hits<target.wood.hp/2)return say('先砍到一半，小浣熊再收尾',1.3);
      if(!canStrikeTree(target)||!begin(target,pet,true))return say('树边有阻挡，换个角度指挥',1.3);
      say(pet.name+' 正在砍'+target.wood.name,1.3);
    }
    // Only follow an actual stroke. Merely aiming, automatic approach,
    // missing the bark, releasing a saw and holding through a cut do not
    // place orders for any other tree in the reticle.
    const working=held&&!recalled&&!s.stopCut&&!s.carrying&&!s.repelTime&&!s.dodge&&!s.snapTime&&
      !controls.cancel&&!controls.dodge&&!controls.attack&&s.heldTree>=0&&
      (controls.hit===undefined?target?.index:controls.hit?.index)===s.heldTree;
    const active=working?s.trees[s.heldTree]:null;
    if(!s.petWork?.solo){
      if(!active||active.cut||distance(s,active)>2.45){
        s.petWork=null;
        return;
      }
      if(s.petWork?.index!==active.index){
        s.petWork=null;
        if(!begin(active,pet,false))return;
      }
    }
    const job=s.petWork,tree=s.trees[job.index];
    if(!canFell(tree)||distance(s,tree)>workRadius)return reset();
    if(pet.id==='Raccoon'&&tree.hits>=tree.wood.hp/2)job.solo=true;
    job.elapsed+=dt;
    // Cross frame boundaries rather than sampling exact times. This works
    // at 20, 60 and 100 Hz and never delivers the same punch twice.
    while(job.elapsed+1e-8>=job.cycle*pet.duration+pet.hits[job.contact][0]){
      const hit=pet.hits[job.contact];
      applyHit(tree,mark(tree,job,hit),pet.damage);
      if(tree.cut||!s.petWork)return reset();
      if(pet.id==='Raccoon'&&tree.hits>=tree.wood.hp/2)job.solo=true;
      if(++job.contact===pet.hits.length){job.contact=0;job.cycle++}
    }
  }
  return {join,tick,reset};
}

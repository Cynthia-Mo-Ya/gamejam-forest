import type {Point} from '../core/math.ts';
import type {Actions} from '../core/controls.ts';
import type {PetPoseInfo} from '../core/state.js';
import type {Tree} from '../physics/timber-types.ts';
import type {PetJob} from '../gameplay/pet-follow.ts';
import {canFell,isSaw,lockRange} from '../gameplay/harvest.ts';
import {workers,petScale,petSize,petRadius,showCompanion} from '../gameplay/pet-catalog.ts';
import {trunkFrame} from '../gameplay/trunk-frame.ts';
import {createPetFollow} from '../gameplay/pet-follow.ts';

type Worker=typeof workers[string];
type Stand=(x:number,y:number,radius:number)=>boolean;
type Cut=(tree:Tree,point:Point & {z:number},damage:number)=>void;
export interface PetOrder extends PetJob {
  id:string;index:number;solo:boolean;flank:number;travel:number;
  cycle:number;contact:number;heldFor:number;assistUntil:number;damage:number;
}
export interface PetState {
  pet:string;
  petWork:PetOrder|null;
  petPose:PetPoseInfo|null;
  petHit:{id:string;damage:number;time:number}|null;
}
interface Companion extends PetState,Point {
  yaw:number;trees:Tree[];axe:number;stopCut:boolean;carrying:object|null;
  repelTime:number;dodge:number;snapTime:number;approach:object|null;
  stroke:{treeIndex:number;ending?:boolean;landed:boolean}|null;
  swing:number;swingTree:number;reaction:object|null;serverWorld?:boolean;
}

const {sin,cos,atan2,hypot,sqrt}=Math;
const workRadius=15,tapLimit=.25;
const distance=(a:Point,b:Point)=>hypot(a.x-b.x,a.y-b.y);

// Measure left and right along the player's approach to this trunk, never
// relative to the camera. Check the path as well as the final paw position.
function spot(s:Point,tree:Tree,pet:Worker,canStand:Stand,from:Point){
  const facing=atan2(tree.y-s.y,tree.x-s.x);
  const c=cos(facing),v=sin(facing);
  const side=(from.y-s.y)*c-(from.x-s.x)*v<0?-1:1;
  const radius=tree.wood.radius*(tree.scale||1);
  const reach=radius+petScale*petSize(pet.id)*pet.surfaceZ;
  const clearance=petRadius(pet.id);
  function clear(a:Point,b:Point){
    const n=Math.ceil(distance(a,b)/.12);
    const limit=Math.min(distance(s,a),.32+clearance);
    for(let i=1;i<=n;i++){
      const x=a.x+(b.x-a.x)*i/n,y=a.y+(b.y-a.y)*i/n;
      if(hypot(x-s.x,y-s.y)<limit||!canStand(x,y,clearance))return false;
    }
    return true;
  }
  for(const flank of [side,-side]){
    const candidates=[];
    for(const angle of [1.24,.89,1.95]){
      const yaw=facing-flank*angle,x=tree.x-cos(yaw)*reach,y=tree.y-sin(yaw)*reach;
      if(hypot(x-s.x,y-s.y)<=.68||!canStand(x,y,clearance))continue;
      const pose={x,y,yaw,flank};
      if(clear(from,pose))return {...pose,length:distance(from,pose)};
      candidates.push(pose);
    }
    // A companion arriving from behind can round the player's shoulder.
    for(const back of [0,.85]){
      const via={x:s.x-v*flank-c*back,y:s.y+c*flank-v*back};
      if(!clear(from,via))continue;
      for(const pose of candidates)if(clear(via,pose))
        return {...pose,via,length:distance(from,via)+distance(via,pose)};
    }
  }
}

// The player's raycast records local trunk coordinates. Project the actual
// paw/beak contact into that same space so two cutters leave one set of marks.
function mark(tree:Tree,job:PetOrder,[,side,height]:number[]){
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

// In LAN play the room can confirm a smaller final hit, or another cutter
// can reach the halfway point between our contact and the next input tick.
export function confirmPetWork(s:PetState,tree:Tree,damage:number){
  const job=s.petWork;
  if(!job||job.index!==tree.index||job.id!==s.pet)return;
  if(damage>0){
    job.damage+=damage;
    s.petHit={id:job.id,damage:job.damage,time:1.25};
  }
  if(tree.cut)s.petWork=null;
  else if(job.id==='Raccoon'&&tree.hits>=tree.wood.hp/2)job.solo=true;
}

export function createPetWork(s:Companion,applyHit:Cut,say:(text:string,duration:number)=>void,
  canStand:Stand=()=>true,canStrikeTree:(tree:Tree)=>boolean=()=>true){
  let recalled=false,following:string|undefined;
  let follow:ReturnType<typeof createPetFollow>|undefined;
  function track(dt:number,job?:PetOrder|null){
    if(!follow||following!==s.pet){
      following=s.pet;
      const radius=petRadius(s.pet);
      follow=createPetFollow((x,y)=>canStand(x,y,radius));
    }
    return s.petPose=follow.step(dt,s,job);
  }
  function reset(){
    follow?.reset();
    s.petPose=null;
    s.petWork=null;
    s.petHit=null;
    recalled=false;
  }
  reset();
  function begin(tree:Tree,pet:Worker,solo:boolean){
    if(!canFell(tree)||distance(s,tree)>lockRange)return false;
    const pose=spot(s,tree,pet,canStand,track(0));
    if(!pose)return false;
    // The first .38s of the clip are wind-up. Longer runs need additional
    // travel time so a distant order never accelerates a pet through scenery.
    const travel=Math.max(.30,pose.length/5.6);
    s.petWork={...pose,id:pet.id,index:tree.index,solo,travel,elapsed:Math.min(0,.38-travel),cycle:0,contact:0,
      heldFor:0,assistUntil:0,damage:0};
    s.petHit=null;
    return true;
  }
  function join(tree:Tree){
    // The first punch and scissor cut land immediately, before tick().
    // Reserve the helper's place before calculating noise on that hit.
    const pet=workers[s.pet];
    if(!pet||recalled||s.stopCut||s.petWork?.solo||s.petWork?.index===tree.index)return;
    s.petWork=null;
    begin(tree,pet,false);
  }
  function struck(tree:Tree){
    const job=s.petWork;
    if(!job||job.solo||job.index!==tree.index||isSaw(s.axe))return;
    // A real tap earns the first contact and a short follow-through. Further
    // hits on this trunk keep the same clip running across gaps between taps.
    const first=workers[job.id].hits[0][0];
    job.assistUntil=Math.max(first+.14,job.elapsed+.45);
  }
  function assisting(job:PetOrder,tree:Tree,held:boolean,controls:Actions,dt:number){
    if(recalled||s.stopCut||s.carrying||s.repelTime||s.dodge||s.snapTime||s.approach||
       controls.cancel||controls.dodge||controls.attack||s.reaction||distance(s,tree)>2.45)return false;
    const stroke=s.stroke?.treeIndex===tree.index&&!s.stroke.ending?s.stroke:null;
    if(isSaw(s.axe))return held&&!!stroke;
    // A short press can end before the player's axe even reaches the bark.
    // Releasing a sustained hold still stops work immediately.
    if(!held&&job.heldFor>=tapLimit)return false;
    job.heldFor=held?job.heldFor+dt:0;
    if(s.swing&&s.swingTree!==tree.index)return false;
    return !!stroke&&!stroke.landed||job.elapsed<job.assistUntil;
  }
  function tick(dt:number,controls:Actions,target?:Tree|null){
    const pet=workers[s.pet];
    if(!pet||!showCompanion(s)||s.petWork&&s.petWork.id!==s.pet)return reset();
    update(dt,controls,target,pet);
    track(dt,s.petWork);
  }
  function update(dt:number,controls:Actions,target:Tree|null|undefined,pet:Worker){
    if(s.petHit){
      s.petHit.time-=dt;
      if(s.petHit.id!==s.pet||s.petHit.time<=0)s.petHit=null;
    }
    const held=controls.holding??controls.holdStrike??false;
    if(!held)recalled=false;
    if(controls.pet&&s.petWork){
      s.petWork=null;
      recalled=held;
      say(pet.name+' · 已召回',1);
      return;
    }
    if(controls.pet){
      if(pet.id!=='Naiwa'&&pet.id!=='Raccoon')return say('砍树时，'+pet.name+' 会自动帮忙',1.5);
      if(!target||!canFell(target)||distance(s,target)>lockRange)return say('靠近要砍的树，对准树干',1.3);
      if(pet.id==='Raccoon'&&target.hits<target.wood.hp/2)return say('先砍到一半，小浣熊再收尾',1.3);
      if(!canStrikeTree(target)||!begin(target,pet,true))return say('树边有阻挡，换个角度指挥',1.3);
      say(pet.name+' 正在砍'+target.wood.name,1.3);
    }
    // Only a committed stroke or an explicit order chooses a trunk.
    // The camera ray may drift during the swing, especially with a saw.
    const job=s.petWork;
    if(!job)return;
    const tree=s.trees[job.index];
    if(!canFell(tree)||distance(s,tree)>workRadius||!job.solo&&!assisting(job,tree,held,controls,dt)){
      s.petWork=null;
      return;
    }
    if(pet.id==='Raccoon'&&tree.hits>=tree.wood.hp/2)job.solo=true;
    job.elapsed+=dt;
    // Cross frame boundaries rather than sampling exact times. This works
    // at 20, 60 and 100 Hz and never delivers the same punch twice.
    while(job.elapsed+1e-8>=job.cycle*pet.duration+pet.hits[job.contact][0]){
      const hit=pet.hits[job.contact];
      const damage=Math.min(pet.damage,tree.wood.hp-tree.hits);
      applyHit(tree,mark(tree,job,hit),damage);
      if(!s.serverWorld)confirmPetWork(s,tree,damage);
      if(!s.petWork)return;
      if(++job.contact===pet.hits.length){job.contact=0;job.cycle++}
    }
  }
  return {join,struck,tick,reset};
}

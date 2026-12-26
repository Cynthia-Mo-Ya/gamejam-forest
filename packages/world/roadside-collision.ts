import type {Ground,Geography} from '../core/geography.ts';
import type {Valley,ObstacleBuilder} from './obstacles.ts';
import type {Matrix4} from '../../play/vendor/three.module.min.js';
import {propInstances} from './props.ts';
import {Matrix3,Vector3} from '../../play/vendor/three.module.min.js';
import {surface} from '../gameplay/travel.ts';

// The remaining markers authored in scene/src/land.py are in the west.
// The two new freight lanes have reflector pairs instead of isolated flags.
export const slopeSigns=[[61,95],[89,96],[114,96]];
// Mark the outer approach, clear of the returning vehicle and its sling.
export const roadFlags=[[31.6,89.8]];
export const baleCenters=[67,69.35,71.7];
export const baleRise=(ground:Ground,x:number)=>(ground(x,93)-ground(x,91))*.5;
// Convert a source point from simulation coordinates through the same
// Three.js transform as the displayed copy, then return to map space.
function placed(matrix:Matrix4,x:number,h:number,y:number){
  const p=new Vector3(x-96,h,y-64).applyMatrix4(matrix);
  return {x:p.x+96,h:p.y,y:p.z+64};
}
export const rackAnchor=(layout:Valley)=>({x:layout.nodes.T.x-10,y:layout.nodes.T.y-6});

export function bendReflectors(layout:Geography,place:(x:number,y:number,angle:number,key:string)=>void){
  for(const key of ['0U','JX']){
    const road=layout.edges?.[key];
    if(!road)continue;
    const {path,width}=road;
    // Leave the crossing and both turning radii clear for long trailers.
    for(let i=key==='0U'?5:1;i<path.length-2;i+=2){
      const [x,y]=path[i],[a,b]=path[i-1],[u,v]=path[i+1];
      if(x>path[path.length-1][0]-14)break;
      const angle=Math.atan2(v-b,u-a);
      // Give a truck following the route a little more room to cut across
      // tight inside corners. Measure the bend against the next post pair.
      const [ax,ay]=path[Math.max(i-2,0)],[bx,by]=path[i+2];
      const curve=((x-ax)*(by-ay)-(bx-ax)*(y-ay))/(Math.hypot(bx-ax,by-ay)||1);
      for(const side of [-1,1]){
        const nx=-Math.sin(angle)*side,ny=Math.cos(angle)*side;
        const offset=width/2+.62+Math.max(0,side*curve-2.65);
        let px=x+nx*offset,py=y+ny*offset;
        // Keep the first southern bend's marker clear of the grade board.
        if(slopeSigns.some(([sx,sy])=>Math.abs(sx-px)<.4&&Math.abs(sy-py)<1.25)){
          px+=nx*.62;py+=ny*.62;
        }
        place(px,py,angle,key);
      }
    }
  }
}

// All dimensions are hard surfaces in map metres. The movement solver adds
// the actor radius once. Rooms already supply the cabin walls and doorway.
export function roadsideObstacles(layout:Valley,add:ObstacleBuilder){
  const cabin=layout.buildings_minxy_maxxy?.cabin;
  if(cabin){
    const [west,north,east,south]=cabin,mid=(north+south)/2;
    // cabinDress keeps the original door swung out along +X. Its latch
    // projects from both sides. Neither the porch nor the roof touches ground.
    add.box(east+.68,mid+1.15,2.05,.252,0,'Cabin_Door');
    add.box(east+1.516,mid+1.15,.137,.574,0,'Cabin_Latch');
    for(const s of [-1,1]){
      add.box(east+.204,mid+s*1.32,.18,.22,0,'Cabin_Jamb');
      add.box(east-.595,mid+s*1.315,.19,.21,0,'Cabin_Jamb');
      add.box(east+.196,mid+s*3.25,.357,2.063,0,'Cabin_Sill');
    }
    // Detail_HomeLife in scene/src/streets.py. Walk under the line.
    for(const x of [west+1.6,east-1.6])add.circle(x,south+3.15,.08,'Home_Clothesline');
    add.circle(east+1.75,south-1.15,.3,'Home_Bucket');
  }

  // Home_Fences: separate posts and rails leave both yard openings clear.
  const seen=new Set<string>();
  for(const [x,y,u,v] of [[10,81,33,81],[10,81,10,111],[10,111,42,111],[42,111,42,105]]){
    add.segment(x,y,u,v,.0695,'Home_Fences');
    const n=Math.ceil(Math.hypot(u-x,v-y)/3.2);
    for(let i=0;i<=n;i++){
      const a=x+(u-x)*i/n,b=y+(v-y)*i/n,key=a+','+b;
      if(seen.has(key))continue;
      seen.add(key);add.circle(a,b,.187,'Home_FencePost');
    }
  }
  const ground:Ground=(x,y)=>surface(layout,x,y);
  // Match the receding 4/3/2 courses of timber.js's firewood pile.
  for(const {matrix} of propInstances(layout,'firewood')){
    const axis=new Vector3().setFromMatrixColumn(matrix,0);
    const yaw=Math.atan2(axis.z,axis.x),width=4*Math.hypot(axis.x,axis.z);
    const depth=new Vector3().setFromMatrixColumn(matrix,2).length();
    for(let row=0;row<3;row++){
      const {x,y,h}=placed(matrix,28,.568+.49*row,104+.55*1.5);
      const top=h+2*Math.abs(axis.y)-ground(x,y);
      if(top<=0)continue;
      const pile=add.box(x,y,width,((3-row)*.55+2*.268)*depth,yaw,'Home_Firewood');
      pile.hop=top;
    }
  }
  for(const {matrix} of propInstances(layout,'stump')){
    const {x,y,h}=placed(matrix,46,ground(46,42)+1.87,42);
    const scale=Math.max(new Vector3().setFromMatrixColumn(matrix,0).length(),
      new Vector3().setFromMatrixColumn(matrix,2).length());
    if(h<=ground(x,y))continue;
    const claw=add.circle(x,y,1.13*scale,'Claw_Stump');
    claw.topRadius=.89*scale;
    claw.hop=h-ground(x,y);
    claw.profile=(u,v)=>h-ground(u,v);
  }
  for(const {matrix} of propInstances(layout,'hay'))for(const base of baleCenters){
    const {x,y,h:center}=placed(matrix,base,ground(base,92)+.93,92);
    const axis=new Vector3(0,baleRise(ground,base),1).applyMatrix3(new Matrix3().setFromMatrix4(matrix));
    const length=Math.hypot(axis.x,axis.z);
    const yaw=Math.atan2(-axis.x,axis.z),c=Math.cos(yaw),s=Math.sin(yaw);
    const rise=axis.y/Math.max(.01,length);
    const top=center+1.07-ground(x,y);
    if(top+Math.abs(axis.y)<=0)continue;
    const roll=add.box(x,y,2.14,2*length,yaw,'Hay_Bales');
    roll.cylinder={center,rise,radius:1.07,yaw,length};
    roll.hop=top;
    roll.profile=(u,v)=>{
      const dx=Math.min(.96,Math.abs((u-x)*c+(v-y)*s));
      const dz=(v-y)*c-(u-x)*s;
      return center+rise*dz+Math.sqrt(1.07**2-dx*dx)-ground(u,v);
    };
  }

  // Road centreline from HW to WJ, matching scene/src/land.py. Leave the
  // space between the reflectors passable, including the flatter south side.
  for(let x=59;x<93;x+=3){
    const y=x<65?100:x<77?100-(x-65)/6:x<90?98+(x-77)*3/13:101;
    for(const s of [-1,1])add.circle(x,y+s*3.7,.122,'Road_Reflector');
  }
  for(const [x,y] of slopeSigns)add.box(x,y,.29,1.85,0,'Road_SlopeSigns');
  for(const [x,y] of roadFlags)add.circle(x,y,.15,'Road_Flag');
  bendReflectors(layout,(x,y)=>{add.circle(x,y,.12,'Road_Reflector').hop=1.032});

  // Cargo_Yard: three logs lie inside a pair of narrow rails. The low wooden
  // sleepers finish at .309 m. No collision plane over the unloading circle.
  const {x:yard,y:mid}=rackAnchor(layout);
  for(const y of [mid-.9,mid+.9]){
    for(const x of [yard-2.6,yard+2.6])add.circle(x,y,.187,'Cargo_Yard_RackPost');
    add.box(yard,y,5.4,.17,0,'Cargo_Yard_RackRail');
  }
  for(const y of [mid-.58,mid,mid+.58])add.box(yard,y,4.7,.48,0,'Cargo_Rack_log').hop=y===mid?1.025:.735;
  add.box(yard,mid+5.2,2.9,.29,0,'Cargo_Yard_SellWoodSign');
}

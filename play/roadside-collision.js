import {surface} from './travel.js';

// The remaining markers authored in scene/src/land.py are in the west.
// The two new freight lanes have reflector pairs instead of isolated flags.
export const slopeSigns=[[61,95],[89,96],[114,96]];
// Mark the outer approach, clear of the returning vehicle and its sling.
export const roadFlags=[[31.6,89.8]];
export const baleCenters=[67,69.35,71.7];
export const baleRise=(ground,x)=>(ground(x,93)-ground(x,91))*.5;
export const rackAnchor=layout=>({x:layout.nodes.T.x-10,y:layout.nodes.T.y-6});

export function bendReflectors(layout,place){
  for(const key of ['0U','JX']){
    const road=layout.edges?.[key];
    if(!road)continue;
    const {path,width}=road;
    // Leave the crossing and both turning radii clear for long trailers.
    for(let i=key==='0U'?5:1;i<path.length-2;i+=2){
      const [x,y]=path[i],[a,b]=path[i-1],[u,v]=path[i+1];
      if(x>path.at(-1)[0]-14)break;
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
export function roadsideObstacles(layout,add){
  const cabin=layout.buildings_minxy_maxxy?.cabin;
  if(cabin){
    const [west,north,east,south]=cabin,mid=(north+south)/2;
    // cabinDress keeps the original door swung out along +X. Its latch
    // projects from both sides. Neither the porch nor the roof touches ground.
    add.box(east+.68,mid+1.15,2.05,.252,0,'Cabin_Door');
    add.box(east+1.516,mid+1.15,.137,.574,0,'Cabin_Latch');
    if(layout.cottage){
      add.circle(30.8,101.8,.46,'Home_Tree');
      add.circle(27.8,86.3,.46,'Home_Tree');
    }else for(const s of [-1,1]){
      add.box(east+.204,mid+s*1.32,.18,.22,0,'Cabin_Jamb');
      add.box(east-.595,mid+s*1.315,.19,.21,0,'Cabin_Jamb');
      add.box(east+.196,mid+s*3.25,.357,2.063,0,'Cabin_Sill');
    }
    // Detail_HomeLife in scene/src/streets.py. Walk under the line.
    for(const x of [west+1.6,east-1.6])add.circle(x,south+3.15,.08,'Home_Clothesline');
    add.circle(east+1.75,south-1.15,.3,'Home_Bucket');
  }

  // Home_Fences: separate posts and rails leave both yard openings clear.
  const seen=new Set();
  for(const [x,y,u,v] of [[10,81,33,81],[10,81,10,111],[10,111,42,111],[42,111,42,105]]){
    add.segment(x,y,u,v,.0695,'Home_Fences');
    const n=Math.ceil(Math.hypot(u-x,v-y)/3.2);
    for(let i=0;i<=n;i++){
      const a=x+(u-x)*i/n,b=y+(v-y)*i/n,key=a+','+b;
      if(seen.has(key))continue;
      seen.add(key);add.circle(a,b,.187,'Home_FencePost');
    }
  }
  // Match the receding 4/3/2 courses of timber.js's firewood pile.
  for(let row=0;row<3;row++)
    add.box(28,104+.55*1.5,4,(3-row)*.55+2*.268,0,'Home_Firewood').hop=.513+.49*row;
  const ground=(x,y)=>surface(layout,x,y);
  const claw=add.circle(46,42,1.13,'Claw_Stump'),cut=ground(46,42)+1.87;
  claw.topRadius=.89;
  claw.hop=1.87;
  claw.profile=(x,y)=>cut-ground(x,y);
  for(const x of baleCenters){
    const roll=add.box(x,92,2.14,2,0,'Hay_Bales');
    const center=ground(x,92)+.93,rise=baleRise(ground,x);
    roll.cylinder={center,rise,radius:1.07};
    roll.hop=2;
    // The lower, nearly vertical sides still block walking. Follow the
    // rounded crown and its pitch independently of the slope underneath.
    roll.profile=(u,v)=>{
      const dx=Math.min(.96,Math.abs(u-x));
      return center+rise*(v-92)+Math.sqrt(1.07**2-dx*dx)-ground(u,v);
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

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
  // Only the bottom row sets the footprint of timber.js's 4/3/2 pile.
  add.box(28,104+.55*1.5,4,3*.55+2*.268,0,'Home_Firewood');
  add.circle(46,42,1.13,'Claw_Stump');
  for(const x of [67,69.35,71.7])add.box(x,92,2.14,2,0,'Hay_Bales');

  // Road centreline from HW to WJ, matching scene/src/land.py. Leave the
  // space between the reflectors passable, including the flatter south side.
  for(let x=59;x<93;x+=3){
    const y=x<65?100:x<77?100-(x-65)/6:x<90?98+(x-77)*3/13:101;
    for(const s of [-1,1])add.circle(x,y+s*3.7,.122,'Road_Reflector');
  }
  for(const [x,y] of [[61,95],[89,96],[114,96]])add.box(x,y,.29,1.85,0,'Road_SlopeSigns');
  for(const [x,y] of [[117,47],[115,68],[136,68],[137,96],[42,86]])add.circle(x,y,.15,'Road_Flag');

  // Cargo_Yard: three logs lie inside a pair of narrow rails. The low wooden
  // sleepers finish at .309 m. No collision plane over the unloading circle.
  for(const y of [78.1,79.9]){
    for(const x of [143.4,148.6])add.circle(x,y,.187,'Cargo_Yard_RackPost');
    add.box(146,y,5.4,.17,0,'Cargo_Yard_RackRail');
  }
  for(const y of [78.42,79,79.58])add.box(146,y,4.7,.48,0,'Cargo_Rack_log');
  add.box(146,84.2,2.9,.29,0,'Cargo_Yard_SellWoodSign');
}

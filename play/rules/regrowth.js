import {logHalf} from './carry.js';

// Seconds of live play, independent of travel, delivery and the wall clock.
const minutes={birch:[20,30],oak:[30,40],pine:[40,50],maple:[50,70]};
export function regrowthDelay(kind,random=Math.random){
  const [lo,hi]=minutes[kind]??minutes.oak;
  return 60*(lo+random()*(hi-lo));
}

// Stumps are low enough to jump onto. Keep the stump until the trunk
// can return without displacing somebody or a log resting across it.
export function occupied(tree,radius,s,logs){
  const close=(p,padding)=>Math.hypot(p.x-tree.x,p.y-tree.y)<radius+padding;
  if(close(s,.4)||s.skateboard&&close(s.skateboard,.5)||s.truck&&close(s.truck,1.4))return true;
  if(s.bears?.some(b=>b.visible!==false&&close(b,.55)))return true;
  for(const log of logs){
    if(!close(log,logHalf+log.radius))continue;
    // The cylinder has flat ends. A rounded capsule would also block
    // regrowth whenever a felled log lies just beyond its own stump.
    const dx=tree.x-log.x,dz=tree.y-log.y,{x,z}=log.axis;
    const length=Math.hypot(x,z);
    if(length<.001)return true;
    const along=Math.abs(dx*x+dz*z)/length;
    const across=Math.abs(dx*z-dz*x)/length;
    const end=logHalf*length+log.radius*Math.abs(log.axis.y);
    if(Math.hypot(Math.max(0,along-end),Math.max(0,across-log.radius))<radius*.83)return true;
  }
  return false;
}

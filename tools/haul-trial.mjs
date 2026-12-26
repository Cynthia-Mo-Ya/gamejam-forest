// Shared by the delivery check and the isolated physics comparison.
import {createSim} from '../packages/simulation/sim.ts';
import {freight} from '../packages/gameplay/routes.ts';
import {loadValleyLayout} from '../play/test-layout.mjs';
import {preloadLayer} from '../play/test-cargo.mjs';
import {Quaternion,Vec3} from '../packages/physics/bodies.ts';
import {truckBase,truckPitch} from '../packages/gameplay/tailgate.ts';

const layout={...await loadValleyLayout(),loanTruck:true,bears:[]},roads=freight(layout);
const target=layout.nodes.T;

function load(sim,id,d,stagger,trial){
  const layer=[],top=[];
  // Use small reproducible offsets. The board never receives a test rack.
  const drift=.005*Math.sin(1.3*trial);
  const row=(x,n,spacing=d+.012)=>{
    for(let i=0;i<n;i++)layer.push({x,z:spacing*(i-(n-1)/2)+drift,radius:d/2});
    if(stagger)for(let i=1;i<n;i++)top.push({x,z:spacing*(i-n/2)-drift,radius:d/2,height:d+.04});
  };
  if(id===3){
    // With two independent trays, compare parallel and offset cut ends.
    for(const side of [-1,1])layer.push({x:-.42+(stagger?side*.03:0),z:side*.56+drift,radius:d/2});
  }else if(id===4)row(-1.5,2,Math.min(.645,d+.012));
  else if(id===5)row(-.62,d<=.55?3:2,Math.min(.55,d+.012));
  else for(const x of [-.15,-3.21,-6.29])row(x,d>.59?3:4);
  preloadLayer(sim,layout,layer);
  if(top.length)preloadLayer(sim,layout,top);
  return layer.length+top.length;
}
// In the bed frame, measure jitter as a log centre's deviation from the
// midpoint of its two neighbouring samples. Steady sliding contributes zero.
function bedMotion(){
  const poses=new Map();
  let sum=0,samples=0;
  function sample({truck:t,cargo}){
    const q=new Quaternion().setFromEuler(t.lean||0,-t.yaw,truckPitch(layout,t),'YXZ');
    if(t.ride===6)q.mult(new Quaternion().setFromAxisAngle(new Vec3(0,1,0),t.bend||0),q);
    q.conjugate(q);
    const h=truckBase(layout,t);
    for(const log of poses.keys())if(!cargo.includes(log))poses.delete(log);
    for(const log of cargo){
      const p=q.vmult(new Vec3(log.x-t.x,log.height-h,log.y-t.y));
      const prev=poses.get(log);
      if(prev?.a){
        const mid=new Vec3();
        prev.a.lerp(p,.5,mid);
        sum+=mid.distanceSquared(prev.b);samples++;
      }
      poses.set(log,{a:prev?.b,b:p});
    }
  }
  return {sample,rms:()=>1000*Math.sqrt(sum/(samples||1))};
}
export function trial(id,d,stagger,route,i,dt,throttle,measure){
  const sim=createSim(layout),s=sim.state;
  const {x,y}=layout.nodes[route];
  Object.assign(s,{x,y,driving:true,yaw:0});
  Object.assign(s.truck,{x,y,ride:id,yaw:0});
  const count=load(sim,id,d,stagger,i);
  const initial=sim.physics.saleCargo().length;
  const motion=bedMotion();
  measure?.start(sim);
  let duration=0;
  while(duration<75&&Math.hypot(s.x-target.x,s.y-target.y)>4){
    const p=roads.guide(s),delta=Math.atan2(p.y-s.y,p.x-s.x)-s.yaw;
    const heading=Math.atan2(Math.sin(delta),Math.cos(delta));
    sim.step(dt,{forward:throttle,right:Math.max(-1,Math.min(1,heading/.26))});
    motion.sample(s);
    duration+=dt;
  }
  measure?.stop(sim);
  for(let j=0;j<2.5/dt;j++)sim.step(dt);
  measure?.parked(sim);
  sim.step(dt,{trade:true});
  return {count,initial,arrived:s.lastOrder?.count??0,duration,jitter:motion.rms()};
}

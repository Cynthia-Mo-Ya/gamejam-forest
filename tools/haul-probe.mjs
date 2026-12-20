// Run from any directory with node tools/haul-probe.mjs --runs 10
// Per-vehicle filters are useful for splitting the full matrix across jobs.
// Example: node tools/haul-probe.mjs --ride 6 --diameter .55 --runs 2
import {parseArgs} from 'node:util';
import {createSim} from '../play/sim.js';
import {freight} from '../play/routes.js';
import {loadValleyLayout} from '../play/test-layout.mjs';
import {preloadLayer} from '../play/test-cargo.mjs';
import {rides} from '../play/fleet.js';
import {Quaternion,Vec3} from '../play/vendor/cannon-es.min.js';
import {truckBase,truckPitch} from '../play/tailgate.js';

const {values}=parseArgs({options:{
  runs:{type:'string',default:'1'},ride:{type:'string'},diameter:{type:'string'},
  throttle:{type:'string',default:'.67'},fps:{type:'string',default:'20'}
}});
const runs=Number(values.runs),dt=1/Number(values.fps),throttle=Number(values.throttle);
const vehicles=values.ride?[Number(values.ride)]:[3,4,5,6];
const diameters=values.diameter?[Number(values.diameter)]:[.45,.55,.64];
if(!Number.isInteger(runs)||runs<1||!(dt>0&&dt<=.055)||!(throttle>0&&throttle<=1)||
  vehicles.some(id=>![3,4,5,6].includes(id))||diameters.some(d=>!(d>=.38&&d<=.64)))throw Error('Check probe arguments');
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
function trial(id,d,stagger,route,i){
  const sim=createSim(layout),s=sim.state;
  const {x,y}=layout.nodes[route];
  Object.assign(s,{x,y,driving:true,yaw:0});
  Object.assign(s.truck,{x,y,ride:id,yaw:0});
  const count=load(sim,id,d,stagger,i);
  const initial=sim.physics.saleCargo().length;
  const motion=bedMotion();
  let duration=0;
  while(duration<75&&Math.hypot(s.x-target.x,s.y-target.y)>4){
    const p=roads.guide(s),delta=Math.atan2(p.y-s.y,p.x-s.x)-s.yaw;
    const heading=Math.atan2(Math.sin(delta),Math.cos(delta));
    sim.step(dt,{forward:throttle,right:Math.max(-1,Math.min(1,heading/.26))});
    motion.sample(s);
    duration+=dt;
  }
  for(let j=0;j<2.5/dt;j++)sim.step(dt);
  sim.step(dt,{trade:true});
  return {count,initial,arrived:s.lastOrder?.count??0,duration,jitter:motion.rms()};
}

console.log('车型,直径m,码法,路线,预摆,发车平均,实收平均,全数交货,趟数,行驶均秒,稳运,相对车斗抖动RMS毫米');
for(const id of vehicles)for(const d of diameters)for(const stacked of [false,true])for(const route of ['N','J']){
  const batch=Array.from({length:runs},(_,i)=>trial(id,d,stacked,route,i));
  const avg=key=>(batch.reduce((a,b)=>a+b[key],0)/runs).toFixed(2);
  const ok=batch.filter(r=>r.count===r.arrived&&r.count===r.initial).length;
  console.log([rides[id].name,d,stacked?(id===3?'错端':'交错'):'平摆',route,batch[0].count,
    avg('initial'),avg('arrived'),ok,runs,avg('duration'),runs<10?'样本不足':ok>=.8*runs?'是':'否',avg('jitter')].join(','));
}

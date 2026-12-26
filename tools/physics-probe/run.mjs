// One process per engine. Timers include the game/solver bridge, contact
// extraction, loading terrain along the road, and game cargo classification.
import {parseArgs} from 'node:util';
const {values:{engine,runs,rides,fps,throttle,diameter}}=parseArgs({options:{
  engine:{type:'string',default:'game'},runs:{type:'string',default:'10'},
  throttle:{type:'string',default:'.67'},diameter:{type:'string',default:'.55'},
  rides:{type:'string',default:'3,4,5,6'},fps:{type:'string',default:'60'}
}});
const ids=rides.split(',').map(Number);
if(!['cannon','rapier','round','rapier8','tuned','game'].includes(engine)||ids.some(i=>![3,4,5,6].includes(i))
  ||!(+throttle>0&&+throttle<=1&&+diameter>=.3&&+diameter<=.64)
  ||!Number.isInteger(+runs)||+runs<1||![20,60,120].includes(+fps))throw Error('Invalid arguments');
let release=()=>{};
if(engine==='cannon')await import('../../tests/reference/register.mjs');
else{
  process.env.LOG_SHAPE=engine==='round'?'round':'hull';
  process.env.SOLVER_ITERS=engine==='tuned'?'1':engine==='rapier8'?'8':'4';
  process.env.PGS_ITERS=engine==='tuned'?'16':'1';
  process.env.PHYSICS_PROFILE=engine;
  await import('./register.mjs');
  ({freeWorlds:release}=await import(engine==='game'?'./game-world.mjs':'./rapier-world.mjs'));
}
const {trial}=await import('../haul-trial.mjs');
function run(ride,stacked,route,repeat){
  const times=[];
  let tick,cargo,nearby,sellable;
  const measure={
    start({physics}){
      tick=physics.tick;
      physics.tick=(...args)=>{
        const start=performance.now();
        const result=tick(...args);
        times.push(performance.now()-start);
        return result;
      };
    },
    stop({physics}){physics.tick=tick},
    parked({state:s,physics}){
      cargo=s.cargo.length;
      sellable=physics.saleCargo().length;
      const t=s.truck;
      nearby=s.drops.filter(l=>Math.hypot(l.x-t.x,l.y-t.y)<10).length;
    }
  };
  try{
    const r=trial(ride,+diameter,stacked,route,repeat,1/fps,+throttle,measure);
    if(!times.length||r.duration>=75||!Number.isFinite(r.jitter))throw Error('Invalid run');
    times.sort((a,b)=>a-b);
    const q=p=>times[Math.floor((times.length-1)*p)];
    return {engine,fps:+fps,throttle:+throttle,diameter:+diameter,ride,stacked,route,repeat,...r,cargo,nearby,sellable,
      frames:times.length,mean:times.reduce((a,b)=>a+b)/times.length,p50:q(.5),p95:q(.95),p99:q(.99)};
  }finally{release()}
}
// Warm the same route, excluding its timings and outcome.
run(5,false,'N',0);
for(const ride of ids)for(const stacked of [false,true])for(const route of ['N','J']){
  for(let i=0;i<runs;i++)console.log(JSON.stringify(run(ride,stacked,route,i)));
}

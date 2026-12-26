import './physics-probe/game-world.mjs';
// Run from any directory with node tools/haul-probe.mjs --runs 10
// Per-vehicle filters are useful for splitting the full matrix across jobs.
// Example: node tools/haul-probe.mjs --ride 6 --diameter .55 --runs 2
import {parseArgs} from 'node:util';
import {trial} from './haul-trial.mjs';
import {rides} from '../packages/gameplay/fleet.ts';

const {values}=parseArgs({options:{
  runs:{type:'string',default:'1'},ride:{type:'string'},diameter:{type:'string'},
  throttle:{type:'string',default:'.67'},fps:{type:'string',default:'20'}
}});
const runs=Number(values.runs),dt=1/Number(values.fps),throttle=Number(values.throttle);
const vehicles=values.ride?[Number(values.ride)]:[3,4,5,6];
const diameters=values.diameter?[Number(values.diameter)]:[.45,.55,.64];
if(!Number.isInteger(runs)||runs<1||!(dt>0&&dt<=.055)||!(throttle>0&&throttle<=1)||
  vehicles.some(id=>![3,4,5,6].includes(id))||diameters.some(d=>!(d>=.38&&d<=.64)))throw Error('Check probe arguments');

console.log('车型,直径m,码法,路线,预摆,发车平均,实收平均,全数交货,趟数,行驶均秒,稳运,相对车斗抖动RMS毫米');
for(const id of vehicles)for(const d of diameters)for(const stacked of [false,true])for(const route of ['N','J']){
  const batch=Array.from({length:runs},(_,i)=>trial(id,d,stacked,route,i,dt,throttle));
  const avg=key=>(batch.reduce((a,b)=>a+b[key],0)/runs).toFixed(2);
  const ok=batch.filter(r=>r.count===r.arrived&&r.count===r.initial).length;
  console.log([rides[id].name,d,stacked?(id===3?'错端':'交错'):'平摆',route,batch[0].count,
    avg('initial'),avg('arrived'),ok,runs,avg('duration'),runs<10?'样本不足':ok>=.8*runs?'是':'否',avg('jitter')].join(','));
}

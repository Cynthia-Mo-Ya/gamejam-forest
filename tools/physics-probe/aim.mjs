// Drive the real throw preview across the same terrain, with and without
// tree colliders. Keep setup, assertions and disk writes out of the timer.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {saveBenchmark} from '../benchmark-report.mjs';
import {createSim} from '../../packages/simulation/sim.js';
import {World} from './game-world.mjs';

const layout=JSON.parse(await readFile(new URL('../../design/layout.json',import.meta.url)));
const shots=[-.7,-.22,.13,.35,.52,.74].flatMap(pitch=>
  Array.from({length:40},(_,i)=>({pitch,yaw:Math.PI*2*i/40,charge:.9})));

function measure(trees,travel=false){
  const {state,physics,step,ground}=createSim({...layout,trees,bears:[]},()=>{},()=>.5,World);
  try{
    Object.assign(state,{x:76,y:70,yaw:0,tutorial:false});
    // Visit every 16 m tile but leave no extra logs. The final throw must
    // be identical to the fresh forest regardless of map exploration.
    if(travel){
      for(let y=8;y<layout.height;y+=16)for(let x=8;x<layout.width;x+=16){
        physics.removeLog(physics.spawnRemoteLog({x,y,height:ground(x,y)+.23,radius:.23}));
      }
    }
    const log=physics.spawnRemoteLog({x:77,y:70,height:ground(77,70)+.23,radius:.23,multiplier:2});
    step(0,{wood:true});
    assert.equal(state.carrying,log);
    physics.moveGrip();
    for(const shot of shots)physics.previewThrow(shot);
    physics.tick(1/60);
    physics.moveGrip();
    const counts=shots.map(shot=>physics.previewThrow(shot).count);
    const actual=new Array(shots.length),times=[];
    for(let round=0;round<10;round++){
      const start=performance.now();
      for(let i=0;i<shots.length;i++)actual[i]=physics.previewThrow(shots[i]).count;
      times.push((performance.now()-start)/shots.length);
      assert.deepEqual(actual,counts,'trajectory changed during timing');
    }
    const bodies=physics.getLogBody(log).world.entries.size;
    return {trees:trees.length,bodies,meanMs:times.reduce((a,b)=>a+b)/times.length,times,counts};
  }finally{
    physics.reset();
  }
}

const results=[measure([]),measure(layout.trees),measure(layout.trees,true)];
assert.deepEqual(results[2].counts,results[1].counts);
console.table(results.map(({trees,bodies,meanMs,counts})=>({trees,bodies,shots:counts.length,
  points:counts.reduce((a,b)=>a+b),meanMs:meanMs.toFixed(4)})));
await saveBenchmark('aim',{results});

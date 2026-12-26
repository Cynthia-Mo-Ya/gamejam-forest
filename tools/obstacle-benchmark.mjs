import assert from 'node:assert/strict';
import source from '../design/layout.json' with {type:'json'};
import {gameLayout} from '../packages/world/game-layout.ts';
import {startState} from '../packages/simulation/start-state.ts';
import {collisionMap} from '../packages/physics/collision.ts';

// Measure just the incremental collision fields for a full room. Hold a
// first group through every trial so both V8 and shared map caches are warm.
const map=gameLayout(source);
const contexts=Array.from({length:32},()=>startState(map));
const build=({layout,state})=>collisionMap(layout,state.trees,state,map);
function count(fields){
  let n=0;
  for(const field of fields)for(let x=0;x<200;x++)n+=field.obstacles(x,73).length;
  return n;
}
const warm=contexts.map(build),expected=count(warm);
assert.ok(expected>0);
function trial(){
  global.gc();
  const memory=process.memoryUsage().heapUsed;
  const start=performance.now();
  const fields=contexts.map(build);
  const ms=performance.now()-start;
  global.gc();
  const mb=(process.memoryUsage().heapUsed-memory)/1e6;
  assert.equal(count(fields),expected);
  return {ms,mb};
}
const trials=Array.from({length:9},trial);
assert.equal(count(warm),expected);
const median=key=>trials.map(t=>t[key]).sort((a,b)=>a-b)[4].toFixed(2);
console.table(trials);
console.log(`同图 32 份碰撞索引，中位耗时 ${median('ms')} ms，新增 JS 堆 ${median('mb')} MB，采样总数 ${expected}`);

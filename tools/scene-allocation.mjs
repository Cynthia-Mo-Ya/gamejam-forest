// Isolate CPU construction and retained arrays from browser, texture and
// driver costs. Run against an existing checkout with its own game modules.
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {saveBenchmark} from './benchmark-report.mjs';

const {values:{root,label}}=parseArgs({options:{
  root:{type:'string',default:'.'},label:{type:'string',default:'scene-allocation'}
}});
assert.ok(global.gc,'Use node --expose-gc tools/scene-allocation.mjs');
const source=file=>import(pathToFileURL(resolve(root,file)));
const {loadValleyLayout}=await source('play/test-layout.mjs');
const {Scene}=await source('play/vendor/three.module.min.js');
const cabinPath=['play/render/cabin/cabin.ts','play/render/cabin/cabin.js','play/cabin.js']
  .find(file=>existsSync(resolve(root,file)));
assert.ok(cabinPath,'No cabin module at '+root);
const {furnishCabin}=await source(cabinPath);
const simulation='packages/simulation/sim.ts';
const {createSim}=await source(existsSync(resolve(root,simulation))?simulation:'play/sim.js');
const {World}=await source('tools/physics-probe/game-world.mjs');
const layout=await loadValleyLayout();
const median=values=>values.toSorted((a,b)=>a-b)[Math.floor(values.length/2)];

function cabin(){
  const scene=new Scene();
  global.gc();
  const start=performance.now();
  furnishCabin(scene,layout,()=>0);
  const ms=performance.now()-start;
  const arrays=new Set();
  let meshes=0,vertices=0,triangles=0;
  scene.traverse(({geometry:g})=>{
    if(!g)return;
    meshes++;
    vertices+=g.attributes.position.count;
    triangles+=(g.index?.count??g.attributes.position.count)/3;
    for(const attr of [...Object.values(g.attributes),g.index]){
      if(attr)arrays.add((attr.data??attr).array.buffer);
    }
  });
  const bytes=Array.from(arrays).reduce((total,b)=>total+b.byteLength,0);
  assert.ok(bytes&&triangles>0);
  return {ms,meshes,vertices,triangles,bytes};
}

function terrain(){
  const {physics,ground}=createSim({...layout,bears:[]},()=>{},()=>.5,World);
  try{
    physics.prepare();
    const place=(x,y)=>physics.spawnRemoteLog({x,y,height:ground(x,y)+.23,radius:.23});
    const world=physics.getLogBody(place(77,70)).world;
    const times=[];
    global.gc();
    const before=process.memoryUsage().heapUsed;
    for(let y=8;y<layout.height;y+=16)for(let x=8;x<layout.width;x+=16){
      const start=performance.now();
      physics.removeLog(place(x,y));
      times.push(performance.now()-start);
    }
    global.gc();
    // V8 heap after removing the probe logs. This excludes external
    // arrays and WASM memory, and is deliberately reported separately.
    const heapBytes=process.memoryUsage().heapUsed-before;
    times.sort((a,b)=>a-b);
    return {ms:times.reduce((a,b)=>a+b,0),tiles:times.length,bodies:world.entries.size,
      p99:times[Math.ceil(times.length*.99)-1],peak:times.at(-1),heapBytes};
  }finally{physics.reset()}
}

function repeated(run,rounds){
  run();
  const results=Array.from({length:rounds},run);
  const summary={};
  for(const key of Object.keys(results[0]))summary[key]=median(results.map(r=>r[key]));
  return {summary,results};
}
const room=repeated(cabin,15),map=repeated(terrain,7);
console.table([room.summary]);
console.table([map.summary]);
await saveBenchmark(label,{root,room,map});

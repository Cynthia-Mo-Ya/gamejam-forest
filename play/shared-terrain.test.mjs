import test from 'node:test';
import assert from 'node:assert/strict';
import base from '../design/layout.json' with {type:'json'};
import stones from '../design/river-stones.json' with {type:'json'};
import {extractStones} from '../tools/river-stones.mjs';
import {gameLayout} from '../packages/world/game-layout.ts';
import {createSim} from '../packages/simulation/sim.ts';
import {collisionMap} from '../packages/physics/collision.ts';
import {crossings} from '../packages/gameplay/travel.ts';

test('河石碰撞数据与发布模型一致',async()=>{
  assert.ok(stones.length>0);
  assert.deepEqual(stones,await extractStones(),'场景已变更，请运行 node tools/river-stones.mjs');
});

test('服务器、电脑和触屏端共用岩面与河石碰撞，不共享动态状态',t=>{
  const original=globalThis.matchMedia;
  t.after(()=>{if(original)globalThis.matchMedia=original;else delete globalThis.matchMedia});
  const terrain=gameLayout(base);
  const server=createSim(terrain);
  const other=createSim(terrain);
  assert.notEqual(server.state.treeBridge,other.state.treeBridge);
  assert.notEqual(server.state.trees[0],other.state.trees[0]);
  assert.equal(terrain.stones.length,stones.length+3);
  const points=[...terrain.stones,{x:54.2,y:87.8}];
  for(const mobile of [false,true]){
    globalThis.matchMedia=()=>({matches:mobile});
    const client=createSim(gameLayout(base));
    for(const {x,y} of points){
      assert.equal(server.canWalk(x,y),false);
      assert.equal(client.canWalk(x,y),server.canWalk(x,y));
    }
  }
});

test('移到树桥下的河石按各房间当前桥面计算落脚高度',()=>{
  const {x,y}=crossings(base).M;
  const edits={'river-rock-000':{p:[x-96,-stones[0].rx,y-64],s:[1,1,1],r:[0,0,0]}};
  const terrain=gameLayout(base,{edits,deleted:[],copies:[],paint:{}});
  function room(){
    const treeBridge={phase:'standing'};
    const field=collisionMap({...terrain,treeBridge},[],{treeBridge},terrain);
    return {treeBridge,landing:()=>field.supportHeight(x,y)};
  }
  const first=room(),second=room();
  const aboveBed=first.landing();
  assert.ok(aboveBed>1.4,'桥倒下前应能落在河床上方的石头上');
  first.treeBridge.phase='open';
  assert.equal(first.landing(),0,'桥面下的石头不应抬高桥面');
  assert.equal(second.landing(),aboveBed);
  second.treeBridge.phase='falling';
  assert.equal(second.landing(),aboveBed);
  second.treeBridge.phase='open';
  assert.equal(second.landing(),0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import base from '../design/layout.json' with {type:'json'};
import stones from '../design/river-stones.json' with {type:'json'};
import {extractStones} from '../tools/river-stones.mjs';
import {gameLayout} from './game-layout.js';
import {createSim} from './sim.js';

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

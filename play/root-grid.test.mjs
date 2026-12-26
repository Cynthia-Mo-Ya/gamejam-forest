import test from 'node:test';
import assert from 'node:assert/strict';
import {rootGrid} from './render/landscape/root-grid.ts';
import {gameLayout} from '../packages/world/game-layout.ts';
import layout from '../design/layout.json' with {type:'json'};

test('树荫按树的缩放计算，山路花草只留 1.8 米净距，跨格仍检查相邻树根',()=>{
  const roots=rootGrid({width:48,trees:[{x:4,y:8,scale:.5},{x:13,y:4,scale:2}]});
  assert.equal(roots.distance(3,8),2);
  assert.equal(roots.distance(11,4),1);
  assert.equal(roots.blocksPlant(3,8),true);
  assert.equal(roots.blocksPlant(11,4),false);
  assert.equal(roots.blocksPlant(2.75,6.75),true);
  assert.equal(roots.blocksPlant(2.7,6.7),false);
  assert.equal(roots.blocksPlant(20,20),false);
  assert.equal(roots.distance(20,20),4);
});

test('正式林场每棵树四周的草花净距与全表逐一判断一致',()=>{
  const map=gameLayout(layout),grid=rootGrid(map);
  for(const {x,y} of map.trees)for(const [dx,dy] of [[1.799,0],[0,-1.801],[1.3,-1.4],[-1.3,1.22],[-2,-2]]){
    const a=x+dx,b=y+dy;
    assert.equal(grid.blocksPlant(a,b),map.trees.some(tree=>(tree.x-a)**2+(tree.y-b)**2<3.24));
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {loadValleyLayout} from './test-layout.mjs';
import {createSim} from '../packages/simulation/sim.ts';
import {projectLayout} from '../packages/world/layout.ts';
import {trunkFrame} from '../packages/gameplay/trunk-frame.ts';
import {healthColor} from '../packages/gameplay/health.ts';
import {cliffs} from './render/landscape/cliffs.js';
import * as T from './vendor/three.module.min.js';

const base=await loadValleyLayout();
function sceneData(patch={}){
  return {format:'timber-valley-scene-v1',edits:{},paint:{},copies:[],deleted:[],lamps:[],...patch};
}
const pose=(x,y)=>({p:[x-96,0,y-64],r:[0,0,0],s:[1,1,1],visible:true});

test('试玩只修改当前林场，树木变换、采伐和碰撞共用同一位置',()=>{
  const transform=pose(34,95);
  transform.s=[1.5,1.5,1.5];
  transform.r[1]=90;
  const layout=projectLayout(base,sceneData({edits:{'tree-000':transform}}));
  const sim=createSim(layout);
  assert.equal(projectLayout(base,null),base);
  assert.equal(sim.canWalk(34,95),false);
  assert.equal(createSim(base).canWalk(34,95),true);
  const tree=sim.state.trees[0];
  assert.deepEqual([tree.x,tree.y,tree.scale],[34,95,1.5*base.trees[0].scale]);
  assert.equal(trunkFrame(tree).angle,trunkFrame(base.trees[0],0).angle+Math.PI/2);
  Object.assign(sim.state,{x:32.5,y:95,yaw:0});
  sim.step(.1,{strike:true});
  assert.equal(tree.hits,1);
});
test('隐藏、删除、复制后仍以原始编号寻址，副本与原树独立',()=>{
  const layout=projectLayout(base,sceneData({
    deleted:['tree-000'],edits:{'tree-001':{...pose(35,97),visible:false},'copy-1':pose(36,95)},
    copies:[{id:'copy-1',source:'tree-000',...pose(34,95)}],
    paint:{'copy-1':{leaves:{tint:'#00ff00',mix:90}}}
  }));
  assert.equal(layout.trees.length,base.trees.length-1);
  assert.equal(layout.trees[0].seedIndex,0);
  assert.equal(layout.trees[0].x,36);
  assert.equal(layout.trees[0].paint.leaves.mix,90);
  assert.equal(layout.trees[1].seedIndex,2);
  assert.equal(trunkFrame(layout.trees[1],1).angle,trunkFrame(base.trees[2],2).angle);
  assert.equal(createSim(layout).canWalk(36,95),false);
  assert.throws(()=>projectLayout(base,sceneData({edits:{'tree-001':pose(-3,7)}})),/超出/);
});
test('移动岩台后渲染坐标和碰撞同步，隐藏副本不留下障碍',()=>{
  const layout=projectLayout(base,sceneData({edits:{'rock-Strata-000':pose(34,95)}}));
  const rocks=new T.Group();
  cliffs(rocks,null,false,layout);
  const slab=rocks.getObjectByName('Canyon_Strata'),matrix=new T.Matrix4();
  slab.getMatrixAt(0,matrix);
  assert.equal(matrix.elements[12],34-96);
  assert.equal(matrix.elements[14],95-64);
  assert.equal(createSim(layout).canWalk(34,95),false);
  const hidden=projectLayout(base,sceneData({copies:[{id:'copy-2',source:'rock-Strata-000',...pose(34,95),visible:false}]}));
  assert.equal(createSim(hidden).canWalk(34,95),true);
});
test('河石和林场共用坐标换算，移除原石不删除副本',()=>{
  const layout=projectLayout(base,sceneData({deleted:['river-rock-000'],
    copies:[{id:'copy-1',source:'river-rock-000',...pose(34,95)}]}));
  assert.equal(layout.stones.length,base.stones.length);
  assert.equal(layout.stones[0].x,34);
  assert.equal(createSim(layout).canWalk(34,95),false);
});
test('低血量外观不覆盖玩家的捏脸选择',()=>{
  const state={hp:33,characterColor:0x12abcd};
  assert.equal(healthColor(state),0x12abcd);
  state.hp=100;
  assert.equal(healthColor(state),0x12abcd);
});

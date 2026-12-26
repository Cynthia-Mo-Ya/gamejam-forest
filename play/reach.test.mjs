import test from "node:test";
import assert from "node:assert/strict";
import {loadValleyLayout} from "./test-layout.mjs";
import { createSim } from "../packages/simulation/sim.js";
import {PerspectiveCamera,Scene} from "./vendor/three.module.min.js";
import {plantForest} from "./render/forest/forest.js";
import {surface} from "../packages/gameplay/travel.js";
import {createTreeAim} from "./render/forest/tree-aim.js";
import {strokes,damageByTool} from "../packages/gameplay/harvest.ts";

const layout=await loadValleyLayout();
const quietLayout = { ...layout, bears: [] };
const directions = [[1,0],[-1,0],[0,1],[0,-1]];
const key = (x, y) => `${x},${y}`;
const strike = sim => {
  sim.step(.12, { strike: true });
  sim.step(.12, {});
  sim.step(.12, {}); // Allow the wrist blade to finish its follow-through.
};

test("全林逐棵用准星近砍，粗树自身的走路碰撞范围不会挡住斧头",()=>{
  const sim=createSim(quietLayout),s=sim.state;
  const ground=(x,y)=>surface(layout,x,y);
  const {trees}=plantForest(new Scene(),layout,{},ground);
  const camera=new PerspectiveCamera(70,16/9,.04,620);
  const aim=createTreeAim(camera,trees,s);
  s.axe=2;
  for(const tree of s.trees){
    const distance=tree.wood.radius*tree.scale+strokes[s.axe].reach;
    let hit;
    for(const [dx,dy] of directions){
      const x=tree.x-distance*dx,y=tree.y-distance*dy;
      if(!sim.canWalk(x,y))continue;
      Object.assign(s,{x,y,yaw:Math.atan2(dy,dx)});
      const eye=ground(x,y)+1.31;
      camera.position.set(x-96,eye,y-64);
      camera.lookAt(tree.x-96,eye,tree.y-64);
      camera.updateMatrixWorld(true);
      hit=aim();
      if(hit?.index===tree.index)break;
    }
    assert.equal(hit?.index,tree.index);
    const start=[s.x,s.y];
    sim.step(.05,{strike:true,lock:tree.index,hit});
    for(let n=0;n<10;n++)sim.step(.05);
    assert.equal(tree.hits,damageByTool[2],tree.kind+' '+tree.index+' '+s.toast);
    assert.deepEqual([s.x,s.y],start);
    assert.ok(!sim.canWalk(tree.x,tree.y));
  }
});

test("真实 sim 从出生网格可达并可砍倒全部 513 棵树", () => {
  const navigation = createSim(quietLayout);
  const start = [Math.round(navigation.state.x), Math.round(navigation.state.y)];
  const reachable = new Set([key(...start)]), queue = [start];
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const [x, y] = queue[cursor];
    for (const [dx, dy] of directions) {
      const next = [x + dx, y + dy], id = key(...next);
      if (!reachable.has(id) && navigation.canWalk(...next)&&navigation.canWalk(x+dx/2,y+dy/2)) { reachable.add(id); queue.push(next); }
    }
  }
  // Measure the forest from the cabin instead of using pickup locations as anchors.
  const inside=(x,y,polygon)=>polygon.reduce((inArea,[u,v],i)=>{
    const [a,b]=polygon[(i+1)%polygon.length];
    return ((b>y)!==(v>y)&&x<(a-u)*(y-v)/(b-v)+u)?!inArea:inArea;
  },false);
  const polys=[layout.forest_polygon,layout.forest.south_polygon,...layout.forest.foothills];
  const forestCells=queue.filter(([x,y])=>polys.some(p=>inside(x,y,p))).length;
  assert.ok(forestCells>22000,`出生点可达林地过少 ${forestCells}`);
  const failures = [];
  for (let index = 0; index < layout.trees.length; index++) {
    const tree = layout.trees[index]; let stance = null;
    // A legal grid stance must be reachable and make the real target selector
    // choose this tree instead of a neighbouring trunk.
    for (const radius of [1.1, 1.5, 1.9, 2.3]) for (let step = 0; step < 32 && !stance; step++) {
      const x = Math.round(tree.x + Math.cos(Math.PI * 2 * step / 32) * radius);
      const y = Math.round(tree.y + Math.sin(Math.PI * 2 * step / 32) * radius);
      if (!reachable.has(key(x, y))) continue;
      const probe = createSim(quietLayout);
      probe.state.x = x; probe.state.y = y; probe.state.yaw = Math.atan2(tree.y - y, tree.x - x);
      strike(probe);
      if (probe.state.swingTree === index) stance = [x, y];
    }
    if (!stance) { failures.push({ index, reason: "没有可达且可锁定的砍伐站位" }); continue; }
    const sim = createSim(quietLayout);
    sim.state.x = stance[0]; sim.state.y = stance[1]; sim.state.yaw = Math.atan2(tree.y - stance[1], tree.x - stance[0]);
    sim.state.axe=5;
    for(let n=0;n<5&&!sim.state.trees[index].cut;n++)strike(sim);
    if (!sim.state.trees[index].cut || sim.state.carrying || sim.state.drops.length!==1) failures.push({ index, stance, hits: sim.state.trees[index].hits, swingTree: sim.state.swingTree });
  }
  assert.equal(layout.trees.length, 513, "树总数变化，请同步可砍验收基线");
  assert.deepEqual(failures, [], `不可砍树 ${JSON.stringify(failures)}`);
  assert.ok(reachable.size > 35_000, `出生点可达网格过少 ${reachable.size}`);
});

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createSim } from "./sim.js";

const layout = JSON.parse(fs.readFileSync(new URL("../design/layout.json", import.meta.url), "utf8"));
const quietLayout = { ...layout, bears: [] };
const directions = [[1,0],[-1,0],[0,1],[0,-1]];
const key = (x, y) => `${x},${y}`;
const strike = sim => {
  sim.step(.12, { strike: true });
  sim.step(.12, {});
  sim.step(.06, {}); // 0.30 seconds between swings, above the input cooldown.
};

test("真实 sim 从出生网格可达并可三击砍倒全部 353 棵树", () => {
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
  const failures = [];
  for (let index = 0; index < layout.trees.length; index++) {
    const tree = layout.trees[index]; let stance = null;
    // A legal grid stance must be reachable and make the real target selector
    // choose this tree instead of a nearby hive or neighbouring trunk.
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
    strike(sim); strike(sim); strike(sim);
    if (!sim.state.trees[index].cut || !sim.state.carrying) failures.push({ index, stance, hits: sim.state.trees[index].hits, swingTree: sim.state.swingTree });
  }
  assert.equal(layout.trees.length, 353, "树总数变化，请同步可砍验收基线");
  assert.deepEqual(failures, [], `不可砍树 ${JSON.stringify(failures)}`);
  assert.ok(reachable.size > 35_000, `出生点可达网格过少 ${reachable.size}`);
});

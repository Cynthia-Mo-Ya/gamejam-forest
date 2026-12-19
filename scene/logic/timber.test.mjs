import test from "node:test";
import assert from "node:assert/strict";
import { resolveTimberImpact, sellLog, stepHive, vehicleHandling } from "./timber.mjs";

test("木材售价夹在完整度范围内并只给整数金币", () => {
  assert.equal(sellLog(19.9, 50), 9);
  assert.equal(sellLog(-2, 100), 0);
  assert.equal(sellLog(10, 160), 10);
});

test("满载会降低起步和极速，并延长同速刹车距离", () => {
  const empty = vehicleHandling(0, 8);
  const full = vehicleHandling(6, 8);
  assert.ok(full.launch < empty.launch && full.topSpeed < empty.topSpeed);
  assert.ok(full.brakeDistance > empty.brakeDistance);
});

test("一次强冲击只处理一次，绑带减伤且不掉木", () => {
  const cargo = [{ id: "a", integrity: 100 }, { id: "b", integrity: 100 }];
  const hit = { id: "hit-1", strength: 9, position: [2, 0, 3] };
  const first = resolveTimberImpact(cargo, hit);
  assert.equal(first.dropped[0].id, "b");
  assert.equal(first.cargo.length, 1);
  assert.equal(resolveTimberImpact(first.cargo, hit, { seenImpactIds: first.seenImpactIds }).processed, false);
  const belted = resolveTimberImpact(cargo, { ...hit, id: "hit-2", seatbelt: true });
  assert.equal(belted.dropped.length, 0);
  assert.ok(belted.cargo[0].integrity > first.cargo[0].integrity);
});

test("普通路过不会惊蜂，攻击蜂巢才追击肇事人，超时回巢", () => {
  const home = [1, 2, 0];
  assert.equal(stepHive(undefined, { type: "pass", now: 1 }, { hivePosition: home }).mode, "home");
  const swarm = stepHive(undefined, { type: "attack", target: "hive", now: 10, attacker: { id: "bear-2", kind: "bear" } }, { hivePosition: home });
  assert.equal(swarm.targetId, "bear-2");
  assert.equal(stepHive(swarm, { type: "tick", now: 12_011, targetPosition: home }).mode, "home");
});

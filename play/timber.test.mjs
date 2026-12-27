import test from "node:test";
import assert from "node:assert/strict";
import {sellLog,vehicleHandling} from "../packages/gameplay/timber.ts";

test('每根原木按树种原价结算，只给整数金币',()=>{
  assert.equal(sellLog(19.9),19);
  for(const value of [-1,NaN,undefined])assert.equal(sellLog(value),0);
  for(const price of [10,16,24,36])assert.equal(sellLog(price),price);
});
test('增加质量连续改变加速与制动，相同车型的巡航速度不变',()=>{
  for(const id of [3,4,5,6]){
    let prev=vehicleHandling(0,8,{id});
    for(const kg of [16,32,130,385,618]){
      const current=vehicleHandling(kg,8,{id});
      assert.ok(current.launch<prev.launch&&current.brakeDistance>prev.brakeDistance);
      assert.equal(current.topSpeed,prev.topSpeed);
      prev=current;
    }
  }
});

test('四款车分别达到配置载重时起步加速度减半，制动距离按原比例增加',()=>{
  for(const [id,mass] of [[3,42],[4,68],[5,130],[6,340]]){
    const empty=vehicleHandling(0,10,{id});
    const loaded=vehicleHandling(mass,10,{id});
    assert.equal(loaded.launch,empty.launch/2);
    assert.ok(Math.abs(loaded.brakeDistance/empty.brakeDistance-1.82)<1e-12);
    assert.equal(loaded.topSpeed,empty.topSpeed);
  }
});

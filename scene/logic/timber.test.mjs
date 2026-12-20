import test from "node:test";
import assert from "node:assert/strict";
import {sellLog,vehicleHandling} from "./timber.mjs";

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

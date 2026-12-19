import test from 'node:test';
import assert from 'node:assert/strict';
import {createSim} from './sim.js';
import {loadValleyLayout} from './test-layout.mjs';
import {rooms} from './travel.js';
import {equippedItem,transact,verb} from './market.js';

const layout=await loadValleyLayout();

function face(sim,item){
  const {state:s,step,canWalk}=sim;
  const room=rooms(layout).find(h=>h.id===item.shop);
  for(let r=1.6;r<3.4;r+=.2)for(let i=0;i<32;i++){
    const yaw=i*Math.PI/16,x=item.x-r*Math.cos(yaw),y=item.y-r*Math.sin(yaw);
    if(!room.contains(x,y)||!canWalk(x,y))continue;
    Object.assign(s,{x,y,yaw});
    step(.02);
    if(s.offer===item)return;
  }
  assert.fail('没有可用的购买位置 '+item.key);
}

test('步入五间店，站在可通行位置面对每件商品，按 B 分别选购和抽奖',()=>{
  const sim=createSim(layout),{state:s,step}=sim;
  s.coins=999;
  assert.equal(s.truck,null);
  for(const [shop,n] of Object.entries({L:8,Y:7,V:4,I:4,Z:2})){
    const items=s.offers.filter(o=>o.shop===shop);
    assert.equal(items.length,n);
    for(const item of items){
      if(item.key==='Z1')s.tickets=1;
      if(item.key==='Z2')s.carrying={kind:'birch',integrity:100,basePrice:10};
      face(sim,item);
      assert.equal(s.thirdPerson,false,"进店切到眼平视角，防止屋顶挡住展品");
      const coins=s.coins,price=verb(s,item)==='购买'?item.price:0;
      step(.02,{trade:true});step(.1);step(.05);
      if(item.key==='Z1')assert.equal(s.tickets,0);
      else if(item.key==='Z2')assert.equal(s.carrying,null);
      else{
        assert.ok(equippedItem(s,item),item.name+' '+s.toast);
        assert.equal(s.coins,coins-price,item.name);
        assert.equal(verb(s,item),'已装备');
        if(shop==='V'){
          assert.equal(s.ride,1);
          assert.equal(s.truck.ride,item.id);
        }
      }
    }
  }
});

test('初始没车，停车位受阻不扣款，20 金币买到小卡车后可上车行驶',()=>{
  const sim=createSim(layout),{state:s,step}=sim;
  const item=s.offers.find(o=>o.key==='V5');
  assert.equal(item.price,20);
  face(sim,item);
  s.coins=19;
  step(.02,{trade:true});
  assert.equal(s.truck,null);
  assert.equal(s.coins,19);
  s.coins=20;
  transact(s,item,()=>{},()=>{},()=>false);
  assert.equal(s.truck,null);
  assert.equal(s.coins,20);
  step(.1);step(.05);step(.05,{trade:true});
  assert.equal(s.coins,0);
  assert.equal(s.truck?.ride,5);
  Object.assign(s,{x:314,y:102});step(.1);step(.05);
  step(.05,{board:true});
  assert.ok(s.driving&&s.capacity===3);
  for(let i=0;i<20;i++)step(.05,{forward:1});
  assert.ok(s.y<100);
});

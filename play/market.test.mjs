import test from 'node:test';
import assert from 'node:assert/strict';
import {createSim} from './sim.js';
import {loadValleyLayout} from './test-layout.mjs';
import {rooms} from './travel.js';
import {lookAtStock,equippedItem,transact,verb,cost,grantScissors,priceLabel} from './market.js';
import {logPrice} from './casino.js';
import {timber} from './harvest.js';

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

test('步入四间商店，站在可通行位置面对每件商品，逐一选购',()=>{
  const sim=createSim(layout),{state:s,step}=sim;
  s.coins=1600;
  s.trips=1;
  grantScissors(s);
  assert.equal(s.truck,null);
  for(const [shop,n] of Object.entries({L:8,Y:4,V:4,I:3})){
    const items=s.offers.filter(o=>o.shop===shop);
    assert.equal(items.length,n);
    for(const item of items){
      face(sim,item);
      assert.equal(s.thirdPerson,false,"进店切到眼平视角，防止屋顶挡住展品");
      const coins=s.coins,price=cost(s,item);
      assert.equal(priceLabel(s,item),price?(price<item.price?'补 ':'')+'◎ '+price:'',item.name);
      step(.02,{trade:true});step(.1);step(.05);
      assert.equal(priceLabel(s,item),'',item.name);
      assert.ok(equippedItem(s,item),item.name+' '+s.toast);
      assert.equal(s.coins,coins-price,item.name);
      assert.equal(verb(s,item),shop==='Y'?'送回':shop==='I'?'脱下':'已装备');
      if(shop==='V'){
        assert.equal(s.ride,1);
        assert.equal(s.truck.ride,item.id);
      }
    }
  }
  assert.equal(s.coins,1600-620-240-460-10-18-22);
});

test('初始没车，停车位受阻不扣款，140 金币买到小卡车后可上车行驶',()=>{
  const sim=createSim(layout),{state:s,step}=sim;
  const item=s.offers.find(o=>o.key==='V5');
  assert.equal(item.price,140);
  face(sim,item);
  s.coins=139;
  step(.02,{trade:true});
  assert.equal(s.truck,null);
  assert.equal(s.coins,139);
  s.coins=140;
  transact(s,item,()=>{},()=>{},()=>false);
  assert.equal(s.truck,null);
  assert.equal(s.coins,140);
  step(.1);step(.05);step(.05,{trade:true});
  assert.equal(s.coins,0);
  assert.equal(s.truck?.ride,5);
  Object.assign(s,{x:314,y:102});step(.1);step(.05);
  step(.05,{board:true});
  assert.ok(s.driving&&s.ride===5);
  for(let i=0;i<20;i++)step(.05,{forward:1});
  assert.ok(s.y<100);
});

test('首单前不能先取剪刀，交货后自动装备，重复领取不改当前工具',()=>{
  const sim=createSim(layout),{state:s,step}=sim;
  const item=s.offers.find(o=>o.key==='L1');
  assert.equal(priceLabel(s,item),'');
  face(sim,item);
  step(.02,{trade:true});
  assert.deepEqual(s.owned.L,[0]);
  assert.equal(s.axe,0);
  Object.assign(s,{...layout.nodes.T,carrying:{basePrice:10,kind:'birch'}});
  step(.12);step(.05);step(.02,{trade:true});
  assert.equal(s.coins,10);
  assert.deepEqual(s.owned.L,[0,1]);
  assert.equal(s.axe,1);
  s.axe=0;
  assert.equal(grantScissors(s),false);
  assert.equal(s.axe,0);
});

test('三线独立补差、跳级解锁、换回免费，裤子单独购买',()=>{
  const {state:s}=createSim(layout);
  s.coins=2000;
  const item=key=>s.offers.find(o=>o.key===key);
  const buy=(key,due)=>{
    const before=s.coins;
    assert.equal(cost(s,item(key)),due,key);
    transact(s,item(key),()=>{},()=>{},()=>true);
    assert.equal(before-s.coins,due,key);
  };
  buy('L7',76);
  assert.deepEqual(s.owned.L,[0,1,2,3,7]);
  buy('L2',0);
  assert.equal(priceLabel(s,item('L4')),'补 ◎ 64');
  buy('L4',64);
  buy('YRaccoon',90);
  assert.deepEqual(s.owned.Y,['Woodpecker','Maodie','Raccoon']);
  buy('YMaodie',0);
  buy('YNaiwa',150);
  buy('YNaiwa',0);
  assert.equal(s.pet,'');
  buy('I2',10);
  buy('I3',18);
  buy('V4',60);
  assert.deepEqual(s.owned.V,[3,4]);
  buy('V3',0);
  buy('V5',80);
  buy('V6',320);
  buy('L6',480);
  assert.equal(s.coins,2000-620-240-460-10-18);
});

test('旧小浣熊的购入权保留，载货换车被拒绝时不扣费、不转移货物',()=>{
  const {state:s}=createSim(layout);
  s.coins=500;
  s.owned.Y=['raccoon'];
  const purchase=key=>transact(s,s.offers.find(i=>i.key===key),()=>{},()=>{},()=>true);
  purchase('YRaccoon');
  assert.equal(s.pet,'Raccoon');
  assert.equal(s.coins,500);
  purchase('V3');
  const parked=s.truck,log={basePrice:10};
  s.cargo=[log];
  purchase('V6');
  assert.equal(s.coins,480);
  assert.equal(s.truck,parked);
  assert.equal(s.cargo[0],log);
  assert.deepEqual(s.owned.V,[3]);
});

test('按送达的实物直接计价，参考路线零本金可逐趟成交，第十四趟买齐三线',()=>{
  const {state:s}=createSim(layout);
  // Delivered logs only. Driving, stacking and losses en route are measured
  // separately. This fixture fixes the input to the price and trade system.
  const route=[
    [{birch:1},['YWoodpecker'],2],
    [{oak:1},['L2'],4],
    [{pine:1},['V3'],8],
    [{oak:2},['L3'],20],
    [{pine:2},['V4'],28],
    [{pine:3},['L7','YMaodie'],34],
    [{pine:2,maple:1},['V5'],38],
    [{pine:2,maple:2},['L4'],94],
    [{pine:2,maple:2},['YRaccoon'],156],
    [{pine:1,maple:3},['L5'],148],
    [{maple:4},[],292],
    [{maple:4},['V6'],116],
    [{pine:6,maple:4},['YNaiwa'],254],
    [{pine:6,maple:4},['L6'],202],
    [{pine:6,maple:6},[],562]
  ];
  for(const [i,[load,keys,balance]] of route.entries()){
    let paid=0;
    for(const [kind,n] of Object.entries(load)){
      paid+=n*logPrice({kind,basePrice:timber[kind].value});
    }
    s.coins+=paid;
    s.trips=i+1;
    if(!i)grantScissors(s);
    for(const key of keys){
      const offer=s.offers.find(item=>item.key===key);
      transact(s,offer,()=>{},()=>{},()=>true);
      assert.ok(equippedItem(s,offer),key);
    }
    assert.equal(s.coins,balance,'第 '+s.trips+' 趟');
    if(i===13)assert.ok(s.axe===6&&s.truck.ride===6&&s.pet==='Naiwa');
    assert.equal(paid>=s.orderGoal,i===14);
  }
});

test('底部标价与商品介绍分开，介绍简短、不重复品名、不报数值',()=>{
  const {state:s}=createSim(layout);
  for(const item of s.offers){
    assert.ok(!priceLabel(s,item).includes(item.name),item.key);
    assert.ok(!item.detail.includes(item.name),item.key);
    assert.doesNotMatch(item.detail,/\d|[%％]|米\/秒|[一二三四五六七八九十]秒/,item.key);
    assert.ok(item.detail.length>0&&item.detail.length<=25,item.detail);
  }
});

test('走近展车的车头、两侧或车尾都能看价，离开后收起',()=>{
  const {state:s}=createSim(layout);
  for(const o of s.offers.filter(o=>o.shop==='V')){
    const {x,y,length,width,yaw,offset}=o.stand;
    for(const side of [0,Math.PI/2,Math.PI,-Math.PI/2]){
      const approach=yaw+side,d=(side%Math.PI===0?length:width)/2+.48;
      s.x=x+Math.cos(yaw)*offset+d*Math.cos(approach);
      s.y=y+Math.sin(yaw)*offset+d*Math.sin(approach);
      s.yaw=approach+Math.PI;
      assert.equal(lookAtStock(s,'V',s.offers)?.id,o.id,o.name+' '+side);
      assert.equal(lookAtStock(s,'',s.offers),null);
    }
  }
});

test('满进度测试档解锁所有商品，换装与脱下都不改普通开局',()=>{
  const full=createSim({...layout,fullProgress:true}).state;
  assert.ok(full.offers.length>0&&full.offers.every(o=>full.owned[o.shop].includes(o.id)&&!cost(full,o)));
  assert.equal(full.bestOrder,full.orderGoal);
  assert.deepEqual([full.axe,full.jeans,full.pet,full.truck.ride,full.treeBridge.phase],[6,4,'Naiwa',6,'open']);
  const pants=full.offers.find(o=>o.shop==='I'&&o.id===4);
  for(const level of [1,4]){
    transact(full,pants,()=>{},()=>{});
    assert.equal(full.jeans,level);
    assert.equal(full.coins,9999);
  }
  const normal=createSim(layout).state;
  assert.deepEqual([normal.axe,normal.jeans,normal.pet,normal.truck,normal.coins,normal.treeBridge.phase],
    [0,1,'',null,0,'standing']);
});

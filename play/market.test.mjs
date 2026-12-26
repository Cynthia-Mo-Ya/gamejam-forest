import test from 'node:test';
import assert from 'node:assert/strict';
import {createSim} from '../packages/simulation/sim.js';
import {loadValleyLayout} from './test-layout.mjs';
import {rooms} from '../packages/gameplay/travel.js';
import {lookAtStock,equippedItem,transact,verb,cost,priceLabel,prerequisite} from '../packages/gameplay/market.ts';
import {economyRuns} from '../tools/economy-probe.mjs';
import {equipped,timber} from '../packages/gameplay/harvest.ts';
import {glove} from '../packages/gameplay/snap.ts';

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
  s.coins=6000;
  s.trips=1;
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
      assert.equal(verb(s,item),shop==='Y'?'送回':shop==='I'?'卸下':'已装备');
      if(shop==='V'){
        assert.equal(s.toast,item.name+' 已停在豆豆车行正门外');
        assert.equal(s.ride,1);
        assert.equal(s.truck.ride,item.id);
      }
    }
  }
  assert.equal(s.coins,6000-1450-960-1250-480);
});

test('工具铺、购买提示、装备栏和响指技能统一使用「有限手套」',()=>{
  const sim=createSim(layout),{state:s,step}=sim;
  s.owned.L.push(5);
  s.coins=1450;
  const item=s.offers.find(o=>o.key==='L6');
  face(sim,item);
  assert.equal(s.offer.name,'有限手套');
  step(.02,{trade:true});
  assert.equal(s.toast,'已装备「有限手套」');
  assert.equal(s.axe,glove.level);
  assert.equal(equipped(s).name,'有限手套');
  assert.equal(glove.name,'有限手套');
});

test('第三人称在店里转镜头时，选择和购买都跟随镜头对准的裤架',()=>{
  const {state:s,step}=createSim(layout);
  const pants=s.offers.find(o=>o.key==='I3');
  s.owned.I.push(2);
  Object.assign(s,{x:pants.x-2,y:pants.y,yaw:Math.PI,coins:150});
  step(.02);
  assert.equal(s.offer,null);
  step(.02,{camera:true});
  step(.02,{look:Math.PI,orbiting:true});
  assert.ok(s.thirdPerson);
  assert.equal(s.offer,pants);
  step(.02,{trade:true});
  assert.deepEqual([s.jeans,s.coins],[3,0]);
});

test('每条裤子首次购买教一次新招，缺钱、卸下和重新穿上都不重复教学',()=>{
  const sim=createSim(layout),{state:s,step}=sim;
  const trade=()=>step(.02,{trade:true});
  for(const item of s.offers.filter(o=>o.shop==='I')){
    face(sim,item);
    s.coins=cost(s,item)-1;
    trade();
    assert.equal(s.learnedMove,0);
    assert.equal(s.toast,'还差 1 枚金币');
    s.coins++;
    trade();
    assert.equal(s.learnedMove,item.id);
    assert.equal(s.toast,'学会了「'+({2:'铁钳夹晕',3:'旋转甩飞',4:'白烟驱熊'})[item.id]+'」');
    if(item.id===2){
      for(let i=0;i<30;i++)step(.1);
      assert.equal(s.learnedMove,2);
      for(let i=0;i<4;i++)step(.1);
      assert.equal(s.learnedMove,0);
      assert.equal(s.toast,'');
    }
    trade();
    assert.equal(s.learnedMove,0);
    trade();
    assert.equal(s.learnedMove,0);
    assert.doesNotMatch(s.toast,/学会/);
  }
});

test('原皮自带后弹，三条裤子逐档升级，卸下和再穿不扣钱也不刷新招式',()=>{
  const sim=createSim(layout),{state:s,step}=sim;
  const pants=s.offers.filter(o=>o.shop==='I');
  assert.deepEqual([s.jeans,s.owned.I],[0,[]]);
  assert.deepEqual(pants.map(o=>[o.key,o.price]),[['I2',90],['I3',240],['I4',480]]);
  const trade=()=>step(.02,{trade:true});
  s.coins=34;
  face(sim,pants[0]);trade();
  assert.deepEqual([s.coins,s.jeans,s.owned.I],[34,0,[]]);
  assert.match(s.toast,/还差 56/);
  s.coins=480;
  for(const item of pants){face(sim,item);trade()}
  assert.deepEqual([s.coins,s.jeans,s.owned.I,s.tradeAction],[0,4,[2,3,4],'卸下']);
  step(.02,{attack:true});
  trade();
  assert.equal(s.jeans,4,'施放过程中不能换招');
  for(let i=0;i<19;i++)step(.05);
  const remaining=s.denimReady;
  trade();
  assert.ok(remaining>0&&Math.abs(s.denimReady-remaining+.02)<1e-6,'换装不重置白烟冷却');
  assert.deepEqual([s.coins,s.jeans,s.owned.I,s.tradeAction],[0,0,[2,3,4],'换上']);
  trade();
  assert.deepEqual([s.coins,s.jeans,s.owned.I],[0,4,[2,3,4]]);
  trade();
  for(let i=0;i<60;i++)step(.05);
  Object.assign(s,{x:84,y:70,yaw:0});
  for(let i=0;i<10;i++)step(.05);
  const b=s.bears[0];
  Object.assign(b,{visible:true,chasing:true,x:86.5,y:70,windup:.8});
  step(.05,{attack:true});
  assert.equal(s.springTarget,b);
  for(let i=0;i<8;i++)step(.05);
  assert.ok(b.stun&&b.x>87);
});

test('只记录最高档的旧裤装可以免费换回任一款，不重复教学',()=>{
  const sim=createSim(layout),{state:s,step}=sim;
  s.owned.I=[4];
  s.jeans=4;
  for(const item of s.offers.filter(o=>o.shop==='I')){
    face(sim,item);
    assert.equal(s.tradeAction,'换上');
    assert.equal(priceLabel(s,item),'');
    step(.02,{trade:true});
    assert.deepEqual([s.jeans,s.coins,s.learnedMove],[item.id,0,0]);
    assert.doesNotMatch(s.toast,/学会/);
  }
});

test('离店后按交易键不会换上之前对准的道具、宠物或裤子',()=>{
  const sim=createSim({...layout,fullProgress:true}),{state:s,step}=sim;
  for(const key of ['L1','YWoodpecker','I2']){
    const item=s.offers.find(o=>o.key===key);
    const before=s[item.slot];
    face(sim,item);
    assert.equal(s.tradeAction,'换上');
    Object.assign(s,{x:84,y:70});
    step(.02,{trade:true});
    assert.equal(s.offer,null);
    assert.equal(s[item.slot],before);
    face(sim,item);
    step(.02,{trade:true});
    assert.ok(equippedItem(s,item));
    assert.equal(s.coins,9999);
  }
});

test('三轮车换小卡车补 300 金，余额不足或停车位受阻保留原车和金币',()=>{
  const sim=createSim(layout),{state:s,step}=sim;
  const item=s.offers.find(o=>o.key==='V5');
  assert.equal(item.price,560);
  s.coins=260;
  for(const key of ['V3','V4'])transact(s,s.offers.find(o=>o.key===key),()=>{},()=>{},()=>true);
  const previous=s.truck;
  assert.equal(previous.ride,4);
  assert.equal(cost(s,item),300);
  face(sim,item);
  s.coins=299;
  step(.02,{trade:true});
  assert.equal(s.truck,previous);
  assert.equal(s.coins,299);
  s.coins=300;
  transact(s,item,()=>{},()=>{},()=>false);
  assert.equal(s.truck,previous);
  assert.equal(s.coins,300);
  assert.deepEqual(s.owned.V,[3,4]);
  step(.1);step(.05);step(.05,{trade:true});
  assert.equal(s.coins,0);
  assert.equal(s.truck?.ride,5);
  Object.assign(s,{x:314,y:102});step(.1);step(.05);
  step(.05,{board:true});
  assert.ok(s.driving&&s.ride===5);
  for(let i=0;i<20;i++)step(.05,{forward:1});
  assert.ok(s.y<100);
});

test('联机车行在房间确认扣款前保留旧车，失败不解锁，成功后才交车',()=>{
  const {state:s}=createSim(layout);
  const item=key=>s.offers.find(o=>o.key===key);
  let request;
  const spend=(cost,name,grant)=>{request={cost,name,grant}};
  s.coins=120;
  transact(s,item('V3'),()=>{},()=>{},()=>true,spend);
  assert.deepEqual(request&&{cost:request.cost,name:request.name},{cost:120,name:'电动车'});
  assert.equal(s.truck,null);
  assert.deepEqual(s.owned.V,[]);
  // The other shopper got the last shared coins. No callback means no car.
  request=null;
  assert.equal(s.truck,null);
  assert.deepEqual(s.owned.V,[]);

  // On a later successful checkout, preserve a previously parked ride until
  // the matching confirmation arrives, then replace it exactly once.
  s.owned.V=[3,4];
  const old={x:301,y:101,yaw:.3,speed:2,ride:4,tailgate:.2};
  s.truck=old;
  s.coins=300;
  transact(s,item('V5'),()=>{},()=>{},()=>true,spend);
  assert.equal(s.truck,old);
  assert.deepEqual(s.owned.V,[3,4]);
  const {grant}=request;
  s.coins=0;
  grant();
  assert.equal(s.truck.ride,5);
  assert.deepEqual(s.owned.V,[3,4,5]);
  grant();
  assert.deepEqual(s.owned.V,[3,4,5]);
});

function deliver(sim,kind){
  const {state:s,step}=sim;
  Object.assign(s,{...layout.nodes.T,carrying:{kind,basePrice:timber[kind].value}});
  step(.12);step(.05);step(.02,{trade:true});
}

test('首趟还差 20 金，第二趟累计 34 金自动指向工具铺，买剪刀后剩 4 金',()=>{
  const sim=createSim(layout),{state:s,step}=sim;
  const item=s.offers.find(o=>o.key==='L1');
  assert.equal(priceLabel(s,item),'◎ 30');
  face(sim,item);
  step(.02,{trade:true});
  assert.match(s.toast,/还差 30/);
  assert.deepEqual(s.owned.L,[0]);
  assert.equal(s.axe,0);
  deliver(sim,'birch');
  assert.match(s.toast,/剪刀还差 20 金/);
  assert.ok(!s.target.scissors);
  assert.equal(s.target.stage,1);
  deliver(sim,'pine');
  assert.equal(s.trips,2);
  assert.equal(s.coins,34);
  assert.deepEqual(s.offers.filter(o=>verb(s,o)==='购买'&&cost(s,o)<=s.coins)
    .map(o=>o.key),['L1']);
  assert.equal(s.axe,0);
  assert.deepEqual(s.owned.L,[0]);
  assert.match(s.toast,/工具铺买剪刀/);
  assert.deepEqual([s.target.x,s.target.y],[layout.nodes.L.x,layout.nodes.L.y]);
  for(let i=0;i<125;i++)step(.1);
  assert.match(s.hint,/去工具铺/);
  assert.doesNotMatch(s.hint,/虚线/);
  step(.05);
  assert.equal(s.target.label,'工具铺');
  Object.assign(s,{x:layout.nodes.L.x+1,y:layout.nodes.L.y,yaw:0});
  step(.05);
  assert.match(s.hint,/剪刀在后墙最左边/);
  face(sim,item);
  assert.equal(s.tradeAction,'购买');
  step(.02,{trade:true});
  assert.equal(s.coins,4);
  assert.deepEqual(s.owned.L,[0,1]);
  assert.ok(!s.target.scissors);
  assert.equal(s.axe,1);
  const axe=s.offers.find(o=>o.key==='L2');
  assert.equal(cost(s,axe),axe.price-item.price);
  step(.02,{trade:true});
  assert.equal(s.coins,4);
});

test('剪刀后两根云杉不够升级，三根可养鸟，五根可在斧、车、鸟中选一件',()=>{
  for(const [choice,balance] of [['L2',14],['V3',4],['YWoodpecker',64]]){
    const sim=createSim(layout),{state:s,step}=sim;
    const item=key=>s.offers.find(o=>o.key===key);
    const buy=key=>{face(sim,item(key));step(.02,{trade:true})};
    const choices=['L2','V3','YWoodpecker'];
    const afford=()=>choices.filter(key=>cost(s,item(key))<=s.coins);
    deliver(sim,'birch');deliver(sim,'pine');
    buy('L1');
    assert.equal(priceLabel(s,item('L2')),'补 ◎ 110');
    deliver(sim,'pine');deliver(sim,'pine');
    assert.doesNotMatch(s.toast,/剪刀/);
    assert.deepEqual(afford(),[]);
    buy('L2');
    assert.equal(s.toast,'还差 58 枚金币');
    assert.equal(s.coins,52);
    assert.equal(s.axe,1);
    deliver(sim,'pine');
    assert.deepEqual(afford(),['YWoodpecker']);
    deliver(sim,'pine');deliver(sim,'pine');
    assert.equal(s.coins,124);
    assert.deepEqual(afford(),choices);
    buy(choice);
    assert.equal(s.coins,balance);
    assert.ok(equippedItem(s,item(choice)));
    assert.deepEqual(afford(),[choice]);
  }
});

test('即使金币充足，四线跨档也只提示下一件，按 E 不扣款也不送低档',()=>{
  const sim=createSim(layout),{state:s,step}=sim;
  s.coins=6000;
  const owned=structuredClone(s.owned);
  for(const [key,next] of [['L3','剪刀'],['L6','剪刀'],['YMaodie','啄木鸟'],['V6','电动车'],['I3','铁钳工装裤'],['I4','铁钳工装裤']]){
    const item=s.offers.find(o=>o.key===key);
    face(sim,item);
    assert.equal(prerequisite(s,item),next);
    assert.equal(s.tradeAction,'');
    step(.02,{trade:true});
    assert.equal(s.toast,'先买'+next);
    assert.equal(s.coins,6000);
    assert.deepEqual(s.owned,owned);
    assert.equal(s.truck,null);
  }
});

test('四线独立按展位顺序补差，换回低档不丢抵扣',()=>{
  const {state:s}=createSim(layout);
  s.coins=6000;
  const item=key=>s.offers.find(o=>o.key===key);
  const buy=(key,due)=>{
    const before=s.coins;
    assert.equal(prerequisite(s,item(key)),'',key);
    assert.equal(cost(s,item(key)),due,key);
    if(due&&key[0]!=='V')assert.equal(verb(s,item(key)),due<item(key).price?'升级':'购买',key);
    transact(s,item(key),()=>{},()=>{},()=>true);
    assert.equal(before-s.coins,due,key);
  };
  buy('L1',30);
  assert.equal(prerequisite(s,item('L6')),'短柄斧');
  buy('L2',110);
  buy('L3',130);
  assert.equal(prerequisite(s,item('L4')),'电锯');
  buy('L7',190);
  assert.deepEqual(s.owned.L,[0,1,2,3,7]);
  buy('L2',0);
  assert.equal(priceLabel(s,item('L4')),'补 ◎ 200');
  buy('L4',200);
  buy('YWoodpecker',60);
  buy('YMaodie',120);
  buy('YRaccoon',240);
  assert.deepEqual(s.owned.Y,['Woodpecker','Maodie','Raccoon']);
  buy('YMaodie',0);
  buy('YNaiwa',540);
  buy('YNaiwa',0);
  assert.equal(s.pet,'');
  buy('I2',90);
  assert.equal(prerequisite(s,item('I4')),'龙卷喇叭裤');
  assert.equal(priceLabel(s,item('I3')),'补 ◎ 150');
  buy('I3',150);
  buy('I2',0);
  assert.equal(priceLabel(s,item('I4')),'补 ◎ 240');
  buy('I4',240);
  buy('V3',120);
  buy('V4',140);
  assert.deepEqual(s.owned.V,[3,4]);
  buy('V3',0);
  buy('V5',300);
  buy('V6',690);
  buy('L5',290);
  buy('L6',500);
  assert.equal(s.coins,6000-1450-960-1250-480);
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
  purchase('V4');
  assert.equal(s.coins,380);
  assert.equal(s.truck,parked);
  assert.equal(s.cargo[0],log);
  assert.deepEqual(s.owned.V,[3]);
});

test('同一钱包连续购齐三条线，换购买顺序和装法也逐笔结转余额',()=>{
  const runs=economyRuns(layout);
  assert.equal(runs.length,6);
  for(const run of runs){
    const {purchases,spent,income,coins}=run;
    assert.equal(new Set(purchases.map(p=>p.name)).size,15);
    assert.equal(spent,1450+960+1250);
    assert.equal(income-spent,coins);
    assert.equal(purchases[0].name,'剪刀');
    assert.equal(purchases[0].coins,4);
    assert.equal(purchases[1].name,({车:'电动车',斧:'短柄斧',鸟:'啄木鸟'})[run.priority]);
    assert.ok(purchases.every(p=>p.coins>=0));
  }
  const mixed=runs.find(r=>r.priority==='车'&&r.load==='混装');
  assert.deepEqual(mixed.purchases.map(p=>p.trip),[2,7,9,10,13,14,18,19,20,22,23,27,28,30,32]);
  assert.deepEqual(mixed.purchases.map(p=>p.coins),[4,4,14,14,54,8,44,10,46,118,74,8,6,42,118]);
  assert.equal(mixed.income,3778);
  const tools=mixed.purchases.filter(p=>p.shop==='L');
  assert.equal(tools.length,7);
  // The starter scissors are intentionally early. Later intervals also
  // include time spent earning and buying vehicles and helpers.
  for(let i=1;i<tools.length;i++){
    const gap=tools[i].minutes-tools[i-1].minutes;
    assert.ok(gap>=9&&gap<=13,tools[i].name+' '+gap.toFixed(2)+' 分钟');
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

test('满进度测试档解锁所有商品，换装与卸下都不改普通开局',()=>{
  const full=createSim({...layout,fullProgress:true}).state;
  assert.ok(full.offers.length>0&&full.offers.every(o=>full.owned[o.shop].includes(o.id)&&!cost(full,o)));
  assert.equal(full.bestOrder,full.orderGoal);
  assert.deepEqual([full.coins,full.axe,full.jeans,full.pet,full.truck.ride,full.treeBridge.phase],
    [9999,6,4,'Naiwa',6,'open']);
  const pants=full.offers.find(o=>o.shop==='I'&&o.id===4);
  for(const level of [0,4]){
    transact(full,pants,()=>{},()=>{});
    assert.equal(full.jeans,level);
    assert.equal(full.coins,9999);
  }
  // A second launch must inherit neither the full profile nor the first run.
  const first=createSim(layout).state;
  first.coins=150;
  first.owned.I.push(2);
  for(const normal of [createSim(layout).state,createSim({...layout,fullProgress:false}).state]){
    assert.deepEqual([normal.axe,normal.jeans,normal.pet,normal.truck,normal.coins,normal.treeBridge.phase],
      [0,0,'',null,0,'standing']);
    assert.deepEqual(normal.owned,{L:[0],I:[],Y:[],V:[]});
    assert.equal(normal.bestOrder,0);
  }
});

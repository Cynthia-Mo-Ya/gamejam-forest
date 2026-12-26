import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {newTable,createTable,canStake,logPrice,pockets,beginSpin,stepSpin,spinSeconds,rugDepth,onRug,rugLength,bets,wheelDepth,wheelU} from '../packages/gameplay/casino.ts';
import {createSim} from '../packages/simulation/sim.js';

const layout=JSON.parse(readFileSync(new URL('../design/layout.json',import.meta.url)));
const {Z,T}=layout.nodes;
const pocket=index=>()=>(index+.5)/37;
const log=()=>({basePrice:10});

function watchRound(elapsed,playerId='guest'){
  // The far side of the wheel is within earshot but out of reach of the mat.
  const s={roulette:newTable(),serverWorld:true,playerId,x:Z.x+wheelDepth,y:Z.y+wheelU-2.3};
  const sounds=[],messages=[],logs=new Map([['wood',log()]]);
  const table=createTable(layout,s,null,text=>messages.push(text),event=>sounds.push(event));
  const round={id:1,by:'owner',ids:['wood'],index:2,bet:'red',rolling:true,elapsed};
  table.receive({round,stakes:[['wood','owner']],waiting:[],bet:'red',by:'owner'},logs,true);
  function lose(){
    logs.clear();
    table.receive({round:{...round,rolling:false,elapsed:spinSeconds},stakes:[],waiting:[],bet:null,by:null},logs,false);
  }
  return {s,table,sounds,messages,lose};
}

test('联机轮盘时钟停在分隔槽边只响一次，追帧与晚加入不重播',()=>{
  const {s,table,sounds}=watchRound(5.4);
  const wait=()=>{for(let i=0;i<30;i++)table.tick(1/60)};
  wait();
  assert.equal(s.roulette.round.elapsed,5.5);
  assert.deepEqual(sounds,['wheel']);
  table.receive({clock:1,elapsed:5.9});
  wait();
  assert.deepEqual(sounds,['wheel','wheel']);
  const late=watchRound(5.5);
  late.table.tick(1/60);
  assert.deepEqual(late.sounds,[]);
});

test('联机押错最后一根时轮盘旁仍能听到结算，远处仅通知押注人',()=>{
  for(const player of ['owner','guest'])for(const nearby of [true,false]){
    const {s,sounds,messages,lose}=watchRound(8,player);
    if(!nearby)s.x=Z.x-5;
    lose();
    lose();
    assert.equal(s.roulette.near,false);
    assert.deepEqual(sounds,nearby?['deny']:[]);
    assert.equal(messages.length,nearby||player==='owner'?1:0);
  }
});

test('37 个等宽落点只在停稳后结算一次，同一根原木可以继续押',()=>{
  assert.equal(pockets.length,37);
  for(let index=0;index<37;index++){
    const color=index===0?'green':index%2?'red':'black',factor=index===0?35:2;
    const timber=log(),table={...newTable(),logs:[timber],bet:color};
    assert.equal(pockets[index],color);
    assert.ok(beginSpin(table,pocket(index)));
    assert.equal(beginSpin(table,()=>assert.fail('转动中不能重抽')),false);
    stepSpin(table,spinSeconds-.01);
    assert.deepEqual(table.logs,[timber]);
    assert.equal(timber.multiplier,undefined);
    assert.deepEqual(stepSpin(table,.01),{color,won:true,value:10*factor});
    assert.equal(stepSpin(table,1),undefined);
    table.bet='red';
    assert.ok(beginSpin(table,pocket(1)));
    assert.equal(stepSpin(table,spinSeconds).value,20*factor);
    assert.deepEqual(table.logs,[timber]);
    assert.equal(timber.basePrice,10);
  }
});

test('无有效原木、无效押色或下一次倍数溢出时不转动轮盘',()=>{
  for(const [wood,bet] of [[null,'red'],[{...log(),basePrice:0},'black'],
    [log(),'toString'],[{...log(),multiplier:2**45},'green']]){
    const table={...newTable(),logs:[wood],bet};
    assert.equal(canStake(wood,bet),false);
    assert.equal(beginSpin(table,()=>assert.fail('不应抽取结果')),false);
    assert.equal(table.round,null);
  }
});

function walkIn(index){
  const tree={x:Z.x-5,y:Z.y,kind:'birch',scale:1},sounds=[];
  const sim=createSim({...layout,bears:[],trees:[tree]},event=>sounds.push(event),pocket(index));
  const {state:s,step}=sim;
  const wait=(n,input)=>{for(let i=0;i<n;i++)step(.05,input)};
  Object.assign(s,{x:tree.x-1.5,y:tree.y,yaw:0,axe:5});
  step(.05,{strike:true});wait(60);
  const timber=s.drops[0];
  assert.ok(timber?.axis&&!timber.falling);
  wait(5,{right:-1});wait(10,{forward:1});wait(5,{right:1});
  step(.05,{wood:true});wait(16);
  assert.equal(s.carrying,timber);
  wait(21,{forward:1});
  assert.ok(Math.abs(s.x-Z.x)<.1);
  step(.05,{trade:true});
  assert.equal(s.shop,'');assert.equal(s.carrying,timber);
  assert.deepEqual(s.roulette.logs,[]);
  wait(39,{forward:1});
  assert.ok(s.roulette.near);
  assert.equal(s.shop,'Z');
  assert.equal(s.offer,null);
  assert.equal(s.woodAction,'放下');
  assert.equal(s.thirdPerson,false);
  return {s,step,wait,timber,table:s.roulette,sim,sounds};
}

test('右键只松手，沿行进方向下落，未停稳前不选色、不转动',()=>{
  const {s,step,wait,timber,table}=walkIn(1);
  const {x,y,height}=timber;
  step(.05,{wood:true});
  assert.equal(s.carrying,null);
  assert.equal(s.drops[0],timber);
  assert.ok(timber.x>x&&timber.x<x+.3&&Math.abs(timber.y-y)<.02);
  assert.ok(timber.height<height&&timber.height>height-.05);
  step(.05,{bet:'red'});step(.05,{trade:true});wait(3);
  assert.deepEqual(table.logs,[]);assert.equal(table.bet,null);assert.equal(table.round,null);
  wait(24);
  assert.deepEqual(table.logs,[timber]);assert.equal(table.bet,null);
});

test('只有一端搭在地毯上或整根在毯外都不能押，可以走近重新抬起',()=>{
  const {s,step,wait,timber,table,sim}=walkIn(1);
  wait(10);
  step(.05,{wood:true});wait(45);
  assert.ok(timber.x<Z.x+rugDepth-rugLength/2);
  assert.ok(onRug(Z,timber.x+1.2,timber.y));
  assert.ok(Math.abs(timber.axis.y)<.05);
  assert.deepEqual(table.logs,[]);
  step(.05,{wood:true});wait(15);
  assert.equal(s.carrying,timber);
  wait(10,{forward:-1});wait(15);
  assert.ok(table.near);
  step(.05,{wood:true});wait(32);
  assert.ok(timber.height<sim.ground(timber.x,timber.y)+timber.radius+.02);
  step(.05,{bet:'black'});step(.05,{trade:true});
  assert.deepEqual(table.logs,[]);assert.equal(table.round,null);
  step(.05,{wood:true});
  assert.equal(s.carrying,timber);
});

test('走到轮盘旁能选色，不能隔空拿走地毯上的原木',()=>{
  const {s,step,wait,timber,table}=walkIn(1);
  step(.05,{wood:true});wait(24);
  assert.deepEqual(table.logs,[timber]);
  wait(14,{right:-1});
  assert.ok(table.near);
  assert.equal(s.woodAction,'');
  step(.05,{wood:true});
  assert.deepEqual(table.logs,[timber]);assert.equal(s.carrying,null);
  step(.05,{bet:'red'});step(.05,{trade:true});
  assert.ok(table.round.rolling);
  wait(14,{right:1});
  step(.05,{wood:true});
  assert.deepEqual(table.logs,[timber]);assert.equal(s.carrying,null);
  assert.equal(s.toast,'等弹珠停稳再取木');
});

test('毯上放下实木、换色、取回，店内视角不变，出门恢复原视角并按倍数交货',()=>{
  const {sim,s,step,wait,timber,table,sounds}=walkIn(0);
  step(.05,{wood:true});wait(24);
  assert.deepEqual(table.logs,[timber]);assert.equal(s.carrying,null);
  assert.deepEqual(s.drops,[timber]);assert.equal(s.shop,'Z');
  assert.equal(table.bet,null);
  assert.equal(s.tradeAction,'');
  step(.05,{trade:true});
  assert.equal(table.round,null,'未选颜色前不能下注');
  assert.equal(s.woodAction,'取回');
  assert.equal(s.thirdPerson,false);
  wait(15);
  const resting={x:timber.x,y:timber.y,axis:{...timber.axis}};
  assert.ok(timber.x>Z.x+rugDepth-rugLength/2&&timber.x<Z.x+rugDepth-.5);
  assert.ok(Math.abs(timber.height-sim.ground(timber.x,timber.y)-timber.radius)<.012);
  assert.ok(Math.abs(timber.axis.x)>.98,'直走松手，原木不应自动横过来');
  for(const bet of Object.keys(bets)){
    step(.05,{bet});wait(7);
    assert.equal(table.bet,bet);
    assert.deepEqual({x:timber.x,y:timber.y,axis:{...timber.axis}},resting);
    assert.equal(s.tradeAction,'转动');
  }
  step(.05,{trade:true});
  const round=table.round;
  wait(5,{trade:true,bet:'red'});wait(8,{wood:true});wait(8,{forward:-1,look:.02});
  assert.ok(s.x<Z.x+6.5&&s.yaw>0);
  assert.equal(s.thirdPerson,false);
  assert.equal(s.shop,'Z');
  assert.equal(table.round,round);assert.ok(round.rolling);
  assert.equal(table.bet,'green');
  assert.deepEqual(table.logs,[timber]);assert.equal(s.carrying,null);
  step(.05,{map:true});const t=round.elapsed;
  wait(24);assert.equal(round.elapsed,t);step(.05,{map:true});
  while(round.elapsed<8.4)step(.05);
  assert.equal(logPrice(timber),10);
  assert.ok(!sounds.includes('prize'));
  wait(6);
  assert.equal(sounds.filter(e=>e==='prize').length,1);
  assert.equal(logPrice(timber),350);assert.equal(s.coins,0);
  assert.equal(s.thirdPerson,false);
  step(.05,{turn:-s.yaw});wait(15,{forward:1});
  assert.ok(s.x>Z.x+7.55);
  step(.05,{wood:true});wait(6);
  assert.deepEqual(table.logs,[]);assert.equal(s.carrying,timber);
  assert.equal(s.thirdPerson,false);
  wait(55,{forward:-1});
  assert.ok(s.x<Z.x-1,'横扛后应能回正通过店门');
  assert.equal(s.shop,'');assert.equal(s.thirdPerson,true);
  step(.05,{wood:true});wait(28);
  assert.equal(s.drops[0],timber);
  step(.05,{wood:true});wait(20);
  assert.equal(s.carrying,timber);
  assert.equal(timber.basePrice,10);assert.equal(timber.multiplier,35);
  Object.assign(s,{x:T.x,y:T.y});
  step(.05,{trade:true});wait(4);step(.05,{trade:true});
  assert.equal(s.coins,350);assert.equal('tickets' in s,false);
  assert.equal(s.bestOrder,10,'轮盘奖金不计入大单纪录');
  assert.deepEqual(s.lastOrder,{count:1,paid:350,value:10,record:true,achieved:false});
  assert.equal(s.carrying,null);assert.equal(s.drops.length,0);
});

test('误押仅在最后失去地毯上的那根木料，地毯上没原木时不允许转动',()=>{
  const {s,step,wait,timber,table}=walkIn(2);
  const rugSide={x:s.x,y:s.y};
  const walkTo=(x,y)=>{
    for(let i=0;i<120;i++){
      const dx=x-s.x,dy=y-s.y;
      if(Math.hypot(dx,dy)<.1)return;
      step(.05,{turn:Math.atan2(Math.sin(Math.atan2(dy,dx)-s.yaw),Math.cos(Math.atan2(dy,dx)-s.yaw)),forward:1});
    }
    assert.fail(`走不到轮盘坐标 ${x}, ${y}`);
  };
  step(.05,{camera:true,wood:true});wait(24);
  assert.equal(s.thirdPerson,true);assert.deepEqual(table.logs,[timber]);
  step(.05,{bet:'red'});
  step(.05,{trade:true});
  wait(14,{forward:-1});wait(150);
  assert.equal(table.near,false);assert.deepEqual(table.logs,[timber]);
  wait(5);
  assert.deepEqual(table.logs,[]);assert.equal(s.drops.length,0);
  assert.equal(s.coins,0);
  assert.equal(s.carrying,null);
  walkTo(rugSide.x,rugSide.y);assert.ok(table.near);
  const oldRound=table.round;
  step(.05,{trade:true});
  assert.equal(table.round,oldRound);
  assert.equal(s.tradeAction,'');assert.equal(s.shop,'Z');
});

test('放木后可撤回、重放，重置林场会清空地毯上的原木且不重复生成木材',()=>{
  const {s,step,wait,timber,table,sim}=walkIn(1);
  wait(9,{right:1});wait(4,{forward:1});
  step(.05,{turn:-1.15,trade:true});wait(20);
  assert.equal(s.carrying,timber,'转动键不应代替右键放木');
  assert.deepEqual(table.logs,[]);
  const initial={x:timber.x,y:timber.y};
  step(.05,{wood:true});wait(20);
  assert.deepEqual(table.logs,[timber]);
  // The physical log settles a few centimetres along its released heading;
  // it must still land on this actual rug position, not be thrown away.
  assert.ok(Math.hypot(timber.x-initial.x,timber.y-initial.y)<.12);
  assert.ok(Math.abs(timber.axis.z)>.8&&Math.abs(timber.axis.x)>.3,'斜着放下应保留角度');
  step(.05,{wood:true});wait(16);
  assert.equal(s.carrying,timber);assert.deepEqual(table.logs,[]);
  step(.05,{bet:'black'});
  assert.equal(s.carrying,timber,'选择颜色不应自动放木');
  step(.05,{wood:true});wait(24);
  assert.equal(table.bet,null);
  step(.05,{bet:'black'});
  assert.equal(table.bet,'black');assert.deepEqual(table.logs,[timber]);
  step(.05,{trade:true});assert.ok(table.round.rolling);
  sim.resetTimber();wait(20);
  assert.deepEqual(table.logs,[]);assert.equal(table.round,null);
  assert.equal(s.carrying,null);assert.equal(s.drops.length,0);
});

test('树木再生、缆车返程不会冲掉地毯上的原木或重复结算',()=>{
  const {s,step,wait,timber,table}=walkIn(1);
  const {x,y}=s,tree=s.trees[0];
  step(.05,{wood:true});wait(24);
  step(.05,{bet:'red'});step(.05,{trade:true});
  const spin=table.round;
  assert.ok(spin.rolling);
  tree.regrowIn=.12;
  wait(40,{forward:-1});
  assert.ok(!tree.cut&&!s.shop&&!table.near);
  Object.assign(s,{x:layout.nodes.O.x,y:layout.nodes.O.y});
  step(.05,{cable:true});assert.ok(s.rideHome);
  wait(270);
  assert.ok(!s.rideHome&&!s.carrying);
  assert.equal(table.round,spin);
  assert.deepEqual(table.logs,[timber]);
  wait(180);
  assert.equal(spin.rolling,false);
  assert.equal(timber.multiplier,2);
  Object.assign(s,{x,y,yaw:0});step(.05);
  assert.equal(s.woodAction,'取回');
  step(.05,{wood:true});wait(24);
  assert.equal(s.carrying,timber);assert.deepEqual(table.logs,[]);
  assert.equal(s.drops.length+s.cargo.length,0);
  assert.equal(timber.multiplier,2);
});

// Use actual fallen bodies and release them with gravity, leaving space to
// approach the rug from the front without kicking a second log out of place.
function rugLoad(index){
  const types=['birch','oak','maple','pine'];
  const trees=types.map((kind,i)=>({x:Z.x-15-i*6,y:Z.y-18,kind,scale:1}));
  const {state:s,step,physics,ground}=createSim({...layout,bears:[],trees},()=>{},pocket(index));
  const wait=n=>{for(let i=0;i<n;i++)step(.05)};
  Object.assign(s,{x:Z.x+6.9,y:Z.y+1.8,yaw:0});
  for(const tree of s.trees)physics.fell(tree);
  wait(68);
  const logs=[...s.drops];
  function put(i,u){
    const log=logs[i],x=Z.x+rugDepth,y=Z.y+u;
    assert.ok(physics.pick(log));
    physics.moveGrip({x,y:ground(x,y)+1+log.radius,z:y});
    physics.release();
  }
  return {s,step,physics,wait,put,logs,table:s.roulette};
}

test('不同木材同押，停球后按各自现价一起翻倍，分别取回售卖',()=>{
  const {s,step,physics,wait,put,logs,table}=rugLoad(1);
  put(0,.5);put(1,1.8);put(2,3.15);wait(26);
  assert.deepEqual(table.logs,logs.slice(0,3));
  assert.deepEqual(table.logs.map(logPrice),[10,16,36]);
  step(.05,{bet:'red'});step(.05,{trade:true});
  assert.ok(table.round.rolling);
  assert.ok(table.logs.every(log=>!physics.pick(log)));
  wait(165);
  assert.deepEqual(table.logs.map(logPrice),[10,16,36]);
  wait(10);
  assert.deepEqual(table.logs.map(logPrice),[20,32,72]);
  assert.equal(s.coins,0);
  step(.05,{trade:true});wait(174);
  assert.deepEqual(table.logs.map(logPrice),[40,64,144]);
  assert.equal(logPrice(logs[3]),24);
  for(const [i,paid] of [40,64,144].entries()){
    Object.assign(s,{x:Z.x+6.9,y:logs[i].y,yaw:0});
    step(.05,{wood:true});
    assert.equal(s.carrying,logs[i]);
    assert.equal(table.logs.length,2-i);
    Object.assign(s,{x:T.x,y:T.y});
    step(.05,{trade:true});
    assert.equal(s.lastOrder.paid,paid);
  }
  assert.equal(s.coins,248);
  assert.equal(table.bet,null);
});

test('开转前取回的木头和开转后新放的木头都不参与本局损失',()=>{
  const {s,step,wait,put,logs,table}=rugLoad(2);
  put(0,.5);put(1,1.8);put(2,3.15);wait(28);
  step(.05,{bet:'red'});step(.05,{wood:true});
  assert.equal(s.carrying,logs[1]);
  assert.deepEqual(table.logs,[logs[0],logs[2]]);
  wait(20); // Finish drawing the retrieved log onto the shoulder off the rug.
  step(.05,{wood:true});wait(25);
  assert.ok(!table.logs.includes(logs[1]));
  step(.05,{trade:true});
  assert.ok(table.round.rolling);
  put(3,1.8);wait(25);
  assert.equal(table.logs.length,3);
  assert.equal(table.round.logs.length,2);
  wait(152);
  assert.deepEqual(table.logs,[logs[3]]);
  assert.deepEqual(s.drops,[logs[1],logs[3]]);
  assert.equal(logPrice(logs[3]),24);
  assert.equal(table.bet,null);
});

test('整批等最后一根停稳再押，绿色按各自售价放大，合计超限不启动',()=>{
  const {step,wait,put,logs,table}=rugLoad(0);
  put(0,.6);wait(26);logs[0].multiplier=2;
  step(.05,{bet:'green'});
  put(1,2);step(.05);step(.05,{trade:true});
  assert.ok(table.settling);assert.equal(table.round,null);
  wait(28);step(.05,{trade:true});wait(172);
  assert.deepEqual(table.logs.map(logPrice),[700,560]);
  const huge={...newTable(),bet:'red',logs:[{basePrice:2**51},{basePrice:2**51}]};
  assert.equal(beginSpin(huge,()=>assert.fail('不能只押其中一根')),false);
});

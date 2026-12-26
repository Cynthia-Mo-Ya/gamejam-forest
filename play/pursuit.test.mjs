import test from "node:test";
import assert from "node:assert/strict";
import {loadValleyLayout} from "./test-layout.mjs";
import {createSim} from "../packages/simulation/sim.js";
import {createPursuit} from "../packages/simulation/pursuit.js";
import {freight} from "../packages/gameplay/routes.ts";
import {preload} from "./test-cargo.mjs";
import {logPrice} from "../packages/gameplay/casino.ts";
import {timber} from "../packages/gameplay/harvest.ts";
const layout=await loadValleyLayout();
const wait=(sim,seconds)=>{for(let i=0;i<Math.round(seconds*20);i++)sim.step(.05)};
function swing(sim){
  if(sim.state.axe!==7){sim.step(.05,{strike:true});wait(sim,.25);return}
  for(let i=0;i<8;i++)sim.step(.05,{strike:true});
  wait(sim,.2);
}
function clearing(options){
  const sim=createSim({...layout,...options,trees:[{kind:"birch",x:82,y:70,grove:"A"}]},undefined,()=>.8);
  Object.assign(sim.state,{x:80,y:70,yaw:0,axe:7});
  return sim;
}
test("四只熊开局就在林里巡游，远处慢砍和停放空车不会引来追兵，木材可放下捡回",()=>{
  const sim=clearing({loanTruck:true}),s=sim.state;
  assert.equal(s.bears.length,4);
  assert.ok(s.bears.every(b=>b.visible&&!b.chasing));
  wait(sim,2);
  for(const b of s.bears)assert.ok(Math.hypot(b.x-b.homeX,b.y-b.homeY)>1);
  wait(sim,6);
  for(let i=0;i<3;i++){swing(sim);wait(sim,3.5)}
  assert.equal(s.carrying,null);
  Object.assign(s,{x:s.drops[0].x-1.6,y:s.drops[0].y});
  sim.step(.05,{wood:true});wait(sim,.6);
  assert.ok(s.carrying);
  assert.ok(!s.alerted&&!s.chase&&s.bears.every(b=>b.visible&&!b.chasing));
  sim.step(.05,{wood:true});assert.equal(s.drops.length,1);
  sim.step(.05,{wood:true});assert.equal(s.carrying.basePrice,10);
  sim.step(.05,{reset:true});
  assert.deepEqual([s.x,s.y,s.defeat],[18,97,null],"紧急回家不播放淘汰动画");
  wait(sim,.2);
  Object.assign(s,{x:s.truck.x,y:s.truck.y});
  sim.step(.05,{board:true});wait(sim,4);
  assert.ok(s.driving&&s.bears.every(b=>b.visible&&!b.chasing));
});
test("近身站立安全，绿区第一斧落下才会惊动身边的熊",()=>{
  const sim=clearing(),s=sim.state,b=s.bears[2];
  Object.assign(b,{x:76,y:70,pause:2});
  wait(sim,.5);
  assert.ok(!s.chase&&!b.chasing&&!s.roars);
  swing(sim);
  assert.ok(s.noise>0&&s.noise<.5);
  assert.equal(s.roars,1);
  assert.ok(b.chasing&&b.visible&&Math.hypot(b.x-76,b.y-70)<2.5);
  wait(sim,1.4);
  assert.ok(s.hp<100);
});
test("远处伐木惊动巡逻熊，原地吼叫再跑来，甩开后步行回巢",()=>{
  const sim=clearing(),s=sim.state;
  swing(sim);swing(sim);assert.equal(s.roars,0);
  // The third cut lands part-way through its full tool cycle. Inspect the
  // arrival immediately instead of spending its whole readable roar here.
  let before;
  for(let i=0;i<12&&!s.roars;i++){
    before=new Map(s.bears.map(b=>[b,{x:b.x,y:b.y}]));
    sim.step(.05,{strike:true});
  }
  assert.equal(s.roars,1);
  const b=s.bears.find(b=>b.chasing);
  assert.deepEqual({x:b.x,y:b.y},before.get(b));
  assert.ok(s.chase&&s.danger>10);
  assert.equal(s.approachDistance,Math.hypot(b.x-s.x,b.y-s.y));
  assert.equal(s.approachDirection,Math.atan2(b.y-s.y,b.x-s.x));
  assert.ok(b.howl>.9,"first roar leaves a readable reaction window");
  const start={x:b.x,y:b.y},startDistance=s.danger;
  wait(sim,.8);assert.deepEqual({x:b.x,y:b.y},start,"bear does not move during the first roar");
  wait(sim,2);assert.ok(s.danger<startDistance-3&&s.danger>3,"the ranger closes distance only after the roar");
  s.x+=100;
  let returned=false;
  for(let i=0;i<200;i++){
    const {x,y}=b;
    sim.step(.05);
    assert.ok(b.visible&&Math.hypot(b.x-x,b.y-y)<.54);
    if(!b.chasing&&Math.hypot(b.x-b.homeX,b.y-b.homeY)<.7)returned=true;
  }
  assert.ok(returned&&!s.chase&&s.bears.every(b=>b.visible));
  assert.equal(s.hp,100);
});
test("体力耗尽后用 3.4 秒倒地、回床上坐起、转身落地并站稳，随后可朝门口走",()=>{
  const sim=clearing(),s=sim.state;
  swing(sim);swing(sim);swing(sim);
  assert.ok(s.chase);
  const remaining=[];
  for(let n=0;n<400&&s.hp>0;n++){
    const hp=s.hp;
    sim.step(.05);
    if(s.hp!==hp)remaining.push(s.hp);
    if(s.hp>0)assert.equal(s.defeat,null);
  }
  assert.deepEqual(remaining,[74,48,22,0]);
  const spot=[s.x,s.y];
  assert.notDeepEqual(spot,[18,97]);
  sim.step(.05,{reset:true});
  assert.deepEqual([s.hp,s.defeat.black],[0,0],"保留可见的倒地过程，不能用重置跳过");
  let fading=false,sitting=false,descending=false;
  for(let frame=2;frame<=68;frame++){
    assert.ok(s.defeat,'站稳之前不能退出复活动画');
    const hp=s.hp;
    sim.step(.05,{forward:1,jump:true,strike:true,map:true,camera:true});
    assert.ok(!s.mapOpen&&!s.swing&&s.thirdPerson);
    if(frame===23)assert.deepEqual([s.hp,s.defeat.black],[0,0],'倒地和 Out 盖章保持可见');
    if(frame===29)assert.equal(s.defeat.black,1);
    if(frame===36)assert.ok(s.defeat.black===0&&s.y<92&&s.yaw===0,'能看清豆豆躺在枕头上');
    if(frame===66)assert.ok(s.defeat&&s.air===0,'落地后保留站稳的时间');
    if(!s.hp)assert.deepEqual([s.x,s.y],spot);
    if(hp===0&&s.hp===100){
      assert.equal(s.defeat.black,1);
      assert.ok(s.x>14.5&&s.x<15.5&&s.y<92&&Math.abs(s.air-.757)<1e-6);
    }
    if(s.hp===100&&s.defeat?.black>0&&s.defeat.black<1)fading=true;
    if(s.hp&&s.onRock&&s.yaw>1.2&&s.y>92)sitting=true;
    if(s.hp&&s.y>92.8&&s.air>0&&s.air<.6)descending=true;
  }
  assert.ok(fading&&sitting&&descending);
  assert.deepEqual([s.hp,s.defeat,s.air,s.onRock,s.onBed],[100,null,0,false,false]);
  assert.ok(sim.canWalk(s.x,s.y)&&s.y>92.8&&s.y<94&&s.x<17);
  assert.ok(!s.chase&&!s.alerted&&s.bears.every(b=>b.visible&&!b.chasing&&!b.rush&&!b.windup));
  const landing=s.x;
  sim.step(.05,{forward:1});
  assert.ok(s.x>landing);
  for(let i=0;i<33;i++)sim.step(.05,{forward:1,run:true});
  assert.ok(s.x>27,"从床边向前就能出门");
});
test("扛木滑行读图时被重扑淘汰，收图下板，木头留在林中，装备和金币保留",()=>{
  const sim=clearing(),s=sim.state;
  sim.physics.fell(s.trees[0]);wait(sim,4);
  const log=s.drops[0];
  assert.ok(sim.physics.pick(log));
  Object.assign(s.skateboard,{x:s.x,y:s.y});
  sim.step(.05,{board:true,camera:true});
  Object.assign(s,{hp:1,coins:50});
  Object.assign(s.bears[0],{chasing:true,x:77,y:70,rage:true,raged:true});
  sim.step(.05,{map:true,forward:.1});
  assert.ok(s.skating&&s.mapOpen&&!s.thirdPerson&&s.carrying===log);
  assert.equal(s.bears[0].attack,"heavy");
  for(let i=0;i<40&&s.hp===1;i++)sim.step(.05,{forward:.1});
  assert.equal(s.hp,0);
  assert.ok(s.defeat&&s.thirdPerson&&!s.mapOpen&&!s.skating&&!s.carrying);
  assert.deepEqual(s.drops,[log]);
  wait(sim,5);
  assert.ok(s.x>15&&s.x<17&&s.y>92.8&&s.y<94);
  assert.deepEqual([s.coins,s.axe],[50,7]);
  assert.ok(s.drops.includes(log)&&Math.hypot(log.x-80,log.y-70)<5&&s.trees[0].cut);
});
function closePursuit({air=0,dodge=0}={}){
  const bear={id:"ranger",name:"巡林熊",kind:"ranger",x:2.7,y:0,homeX:20,homeY:0};
  const state={x:0,y:0,yaw:0,hp:100,air,dodge,driving:false,cargo:[],truck:{speed:0},bears:[bear],
    invulnerable:0,alarm:0,chase:true,alerted:true};
  const pursuit=createPursuit(state,()=>false,()=>{},reason=>{state.respawn=reason},()=>false);
  Object.assign(bear,{x:2.7,y:0,visible:true,chasing:true,windup:0,cooldown:0,stun:0,lost:0,path:[],repath:0,
    sprint:0,rest:0,howl:0,retreat:0,pouncing:false,yaw:Math.PI});
  return {state,bear,pursuit};
}

test("工具能打断蓄力，不能刷新心碎提示、缩短夹晕或重置三秒抗性",()=>{
  const {bear:b,pursuit:p}=closePursuit();
  b.windup=.4;
  assert.ok(p.hitWithTool(b));
  assert.equal(b.windup,0);
  assert.equal(b.stun,.34);
  assert.ok(p.denimHit(b,'clamp'));
  p.tick(.1);
  const before=[b.heartDamage,b.heartStage,b.heartTime,b.resist,b.stun];
  assert.equal(b.heartDamage,2);
  assert.ok(b.heartTime>0&&b.stun>1);
  for(let i=0;i<5;i++)assert.ok(p.hitWithTool(b));
  assert.equal(p.launch(b,.6),false);
  assert.equal(p.denimHit(b,'spin'),false);
  assert.deepEqual([b.heartDamage,b.heartStage,b.heartTime,b.resist,b.stun],before);
});

test("交替用屁股招式累计裂心，最后一击保留弹飞，撤退期间不能再打，重新接战时重置",()=>{
  const {state,bear:b,pursuit:p}=closePursuit();
  for(const [index,kind] of ['clamp','spin'].entries()){
    assert.ok(p.denimHit(b,kind));
    assert.deepEqual([b.heartDamage,b.heartStage],[2*(index+1),index+1]);
    assert.equal(p.launch(b,.6),false);
    for(let i=0;i<31;i++)p.tick(.1);
    assert.equal(b.heartTime,0);
    assert.equal(b.resist,0);
    // After a counterattack the player is no longer at the origin.
    Object.assign(b,{x:state.x+2.5,y:state.y});
    assert.ok(p.hitWithTool(b));
    assert.equal(b.heartTime,0);
    assert.ok(b.chasing&&!b.hitFlee);
  }
  assert.ok(p.launch(b,.6));
  assert.deepEqual([b.heartDamage,b.heartStage],[5,3]);
  assert.ok(!b.chasing&&b.retreat&&b.hitFlee>3&&b.heartTime>1);
  assert.equal(p.hitWithTool(b),false);
  assert.equal(p.alarm(false,state,{nearby:true}),false);
  const launchX=b.x;
  p.tick(.1);
  assert.ok(b.launchHeight>0&&b.x>launchX);
  for(let i=0;i<32;i++)p.tick(.1);
  assert.equal(b.launchHeight,0);
  assert.equal(b.heartTime,0);
  assert.equal(b.hitFlee,0);
  b.x=state.x+2.5;b.y=state.y;
  assert.ok(p.alarm(false,state,{nearby:true}));
  assert.deepEqual([b.heartDamage,b.heartStage],[0,0]);
});

test("熊会保持和玩家、其他熊的实体间距，不会贴身穿过",()=>{
  const a={id:'a',name:'甲',kind:'ranger',x:2.1,y:0,homeX:20,homeY:0};
  const b={id:'b',name:'乙',kind:'brush',x:2.12,y:.01,homeX:20,homeY:4};
  const state={x:0,y:0,yaw:0,hp:100,driving:false,cargo:[],truck:{speed:0},bears:[a,b],
    invulnerable:0,alarm:0,chase:true,alerted:true};
  const pursuit=createPursuit(state,()=>false,()=>{},()=>{},()=>false);
  for(const bear of state.bears)Object.assign(bear,{visible:true,chasing:true,howl:0,stun:0,
    cooldown:0,lost:0,path:[],repath:0,sprint:0,rest:0,retreat:0,yaw:Math.PI});
  for(let i=0;i<20;i++)pursuit.tick(.05);
  assert.ok(Math.hypot(a.x-state.x,a.y-state.y)>=1.23,'熊不会穿过玩家');
  assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>=1.52,'两只熊互相不会穿模');
});

test('熊绕着长半挂追车尾，不会穿过车斗和铰接后的拖车',()=>{
  const bear={id:'semi',name:'岩背',kind:'heavy',x:-10,y:0,homeX:-16,homeY:0};
  const state={x:0,y:0,yaw:0,hp:100,driving:true,cargo:[{}],deliveryChase:true,
    truck:{ride:6,x:0,y:0,yaw:0,bend:.48,speed:0},bears:[bear],trees:[],drops:[],trips:0};
  const pursuit=createPursuit(state,()=>false,()=>{},()=>{},()=>false);
  Object.assign(bear,{visible:true,chasing:true,howl:0,stun:0,cooldown:0,lost:0,
    path:[],repath:0,sprint:0,rest:0,retreat:0,yaw:0});
  for(let i=0;i<40;i++)pursuit.tick(.05);
  const yaw=state.truck.yaw-state.truck.bend,c=Math.cos(yaw),v=Math.sin(yaw);
  const dx=bear.x,dy=bear.y,at=Math.max(-6.69,Math.min(0,dx*c+dy*v));
  assert.ok(Math.hypot(dx-c*at,dy-v*at)>=2.07,'熊停在半挂车斗外');
});

test("牛仔控场只拉开距离和硬直，熊醒来后仍可继续追",()=>{
  const {state,bear,pursuit}=closePursuit();
  pursuit.repel(bear,3.4,1.2);
  assert.ok(bear.x>5.9&&bear.stun>1&&bear.chasing);
  pursuit.tick(1.25);
  assert.equal(bear.stun,0);
  assert.equal(bear.chasing,true);
  assert.equal(state.hp,100);
});

test("牧羊犬只在一次追逐里吠叫引开一次，不造成硬直或伤害",()=>{
  const {state,bear,pursuit}=closePursuit();
  state.pet="dog";
  pursuit.tick(.03);
  assert.equal(bear.dogCalled,true);
  assert.equal(bear.stun,0);
  assert.equal(bear.chasing,true);
  const before=bear.x;
  pursuit.tick(.2);
  assert.ok(bear.x>before,'bear turns away from the bark');
  assert.equal(state.hp,100);
});

test("扑击可用一次闪避或跳跃躲开，普通近身仍有威胁",()=>{
  for(const evade of [{dodge:1},{air:.9}]){
    const {state,bear,pursuit}=closePursuit(evade);
    Object.assign(bear,{windup:.01,attack:"swipe",yaw:Math.PI});
    pursuit.tick(.03);
    assert.equal(state.hp,100);
    if(evade.dodge)assert.equal(state.dodge,0,'dodge is consumed once');
    assert.ok(bear.cooldown>0);
  }
  const {state,bear,pursuit}=closePursuit();
  Object.assign(bear,{windup:.01,attack:"swipe",yaw:Math.PI});
  pursuit.tick(.03);
  assert.equal(state.hp,68,'no dodge remains threatening');
});

test("扛木或踩板送货会持续引熊，进收木场立刻打断攻击并转身撤离",()=>{
  const bear={id:'ranger',name:'巡林熊',kind:'ranger',x:0,y:0,homeX:-32,homeY:0};
  const state={x:12,y:0,yaw:0,hp:100,driving:false,skating:true,carrying:{kind:'pine'},
    deliveryChase:true,deliveryPace:11,bears:[bear],trees:[],drops:[],trips:0};
  const pursuit=createPursuit(state,()=>false,()=>{},()=>{},p=>p.x>=100);
  assert.ok(pursuit.alarm(true,state));
  for(let i=0;i<48;i++){
    state.x+=state.deliveryPace*.05;
    pursuit.tick(.05);
  }
  assert.ok(bear.chasing&&bear.x>1,'送货滑行中熊仍沿路线追赶');
  state.x=101;
  pursuit.tick(.05);
  assert.ok(!bear.chasing&&bear.retreat&&bear.safeFlee>0,'到收木场前立刻取消扑击');
  const before=bear.x;
  pursuit.tick(.1);
  assert.ok(bear.x<before,'驱熊钟后熊朝林地逃离');
  assert.equal(pursuit.alarm(true,state),false,'收木场不会重新招来熊');
});

test("追击路径不会踏进收木场的驱熊边界",()=>{
  const bear={id:'ranger',name:'巡林熊',kind:'ranger',x:0,y:0,homeX:-24,homeY:0};
  const state={x:20,y:0,yaw:0,hp:100,driving:false,carrying:{kind:'pine'},deliveryChase:true,
    deliveryPace:4,bears:[bear],trees:[],drops:[],trips:0};
  const yard=p=>p.x>=10&&p.x<=15;
  const pursuit=createPursuit(state,()=>false,()=>{},()=>{},yard);
  assert.ok(pursuit.alarm(true,state));
  for(let i=0;i<100;i++)pursuit.tick(.05);
  assert.ok(bear.x<10,'熊在收木场边界外停住');
  state.x=11;
  pursuit.tick(.05);
  assert.ok(!bear.chasing&&bear.retreat,'玩家进入安全圈时熊立即撤离');
});

test("静止扛木不招熊，向镇出发后步行换滑板穿过首次倒树并持续追到收木场",()=>{
  const sim=createSim(layout,()=>{},()=>.8),s=sim.state,roads=freight(layout);
  Object.assign(s,{x:120,y:72,yaw:0});
  const tree={x:118,y:72,index:998,kind:'birch',wood:timber.birch,scale:1,cut:false,hits:0};
  sim.physics.fell(tree);
  wait(sim,5);
  assert.ok(sim.physics.pick(s.drops[0]));
  wait(sim,.5);
  assert.ok(!s.deliveryChase&&!s.chase,'原地扛木不触发追击');
  for(let i=0;i<24;i++)sim.step(.05,{forward:1});
  assert.ok(s.deliveryChase&&s.chase,'步行向小镇后开始追击');
  s.skateboard={x:s.x,y:s.y,yaw:s.yaw};
  sim.step(.05,{board:true});
  assert.ok(s.skating,'靠近滑板按 F 后进入滑行');
  let fell=false,opened=false,boardChase=false,started=false,escaped=false,escapePoint;
  for(let i=0;i<1000;i++){
    const guide=roads.guide(s);
    const turn=Math.atan2(Math.sin(Math.atan2(guide.y-s.y,guide.x-s.x)-s.yaw),
      Math.cos(Math.atan2(guide.y-s.y,guide.x-s.x)-s.yaw));
    sim.step(.05,{turn,forward:1,run:true});
    fell||=s.treeBridge.phase==='falling';
    opened||=s.treeBridge.phase==='open';
    boardChase||=s.skating&&s.deliveryChase&&s.chase&&s.x>150;
    started||=s.deliveryChase;
    if(started&&!s.deliveryChase){
      escapePoint={x:s.x,y:s.y};
      assert.ok(roads.safe(s),'追击只能在收木场安全范围结束');
      assert.ok(Math.hypot(s.x-layout.nodes.T.x,s.y-layout.nodes.T.y)<13.1,`解除点紧邻收木场 (${s.x.toFixed(1)}, ${s.y.toFixed(1)})`);
      escaped=s.bellTime>0&&!s.chase;
    }
    if(escaped)break;
  }
  assert.ok(fell&&opened,'首次靠近中路会倒树并落稳');
  assert.ok(boardChase,'换上滑板后熊仍持续追击');
  assert.ok(escaped&&escapePoint,'收木场驱熊钟会结束追击');
});

for(const [id,bridge,name] of [["N","U","北石桥"],["Q","M","倒树桥"],["J","M","南线合流弯"]]){
  test(name+"单根小卡车从装车点起步，按方向键追弯，过河后熊继续追到山腰",t=>{
    const sim=createSim({...layout,loanTruck:true}),s=sim.state;
    const {x,y}=layout.nodes[id];
    Object.assign(s.truck,{x,y,yaw:0});
    Object.assign(s,{x,y,alerted:true});
    const log=preload(sim,layout);
    assert.deepEqual(s.cargo,[log]);
    sim.step(.05,{board:true});
    const roads=freight(layout);
    let launched=false,chaseTime=0,elapsed=0,close=0,off=0,hill=0;
    for(let step=0;step<1100;step++){
      const p=roads.guide(s);
      if(Math.hypot(s.x-layout.nodes.T.x,s.y-layout.nodes.T.y)<3)break;
      const diff=Math.atan2(p.y-s.y,p.x-s.x)-s.yaw;
      const turn=Math.atan2(Math.sin(diff),Math.cos(diff));
      // Steer with the same bounded A/D input as the player. No teleport or yaw override.
      sim.step(.05,{forward:1,right:Math.abs(turn)<.042?0:Math.sign(turn)});
      elapsed+=.05;
      launched||=s.deliveryChase&&s.chase;
      if(s.chase)chaseTime+=.05;
      if(s.danger<10)close+=.05;
      if(p.off)off+=.05;
      if(s.x>=layout.nodes.F.x&&s.chase)hill+=.05;
      if(s.deliveryChase&&!roads.safe(s))assert.ok(s.chase,"熊过早脱离 @ "+s.x+","+s.y);
      // Airborne timber can temporarily leave the support graph. Watch the
      // real log during travel, then require a supported resting body to sell.
      assert.ok(Math.hypot(s.x-log.x,s.y-log.y)<3,"偏离车道或撞墙掉货 @ "+s.x+","+s.y);
    }
    t.diagnostic("扑击 "+s.snorts+" 次，山路追逐 "+hill.toFixed(1)+"s，追车 "+chaseTime.toFixed(1)+"s，10m内 "+close.toFixed(1)+"s，到镇 "+elapsed.toFixed(1)+"s，离路 "+off.toFixed(1)+"s");
    assert.ok(launched&&hill>8&&hill<13&&s.snorts>=1&&chaseTime>16&&
      close>chaseTime*.5&&elapsed<28&&!s.chase);
    assert.equal(s.crossed,bridge);
    assert.equal(s.treeBridge.phase,bridge==='M'?'open':'standing');
    wait(sim,2);
    assert.equal(sim.physics.saleCargo()[0],log);
    const expected=logPrice(log);
    sim.step(.05,{trade:true});assert.equal(s.coins,expected);assert.ok(!s.alerted);
  });
}
test("北石桥和倒树桥均允许车辆通行",()=>{
  for(const [key,offset] of [["U",5.6],["M",1.25]]){
    // Simulate the player having bought a vehicle: new games still begin on a skateboard.
    const sim=createSim({...layout,loanTruck:true}),s=sim.state,n=layout.nodes[key];
    if(key==='M')Object.assign(s.treeBridge,{phase:'open',progress:1,age:4});
    for(const sign of [-1,1]){
      s.driving=true;
      assert.equal(sim.canWalk(n.x,n.y+sign*offset),true);
      assert.equal(sim.canWalk(n.x,n.y+sign*(layout.crossings_width_length_name[key][0]/2+.3)),false);
      s.driving=false;
      assert.ok(sim.canWalk(n.x,n.y+sign*offset));
    }
  }
});

test("驾驶时无法用剪刀反击扑车的熊，预警时货物仍在车上",()=>{
  // The ram rule belongs to a purchased vehicle, not the skateboard opening.
  const sim=createSim({...layout,loanTruck:true}),s=sim.state;
  Object.assign(s,{axe:1,x:114,y:99,driving:true,engineAlert:true});
  Object.assign(s.truck,{x:s.x,y:s.y,yaw:0,speed:0});
  const log=preload(sim,layout);
  const bear=s.bears[0];
  Object.assign(bear,{x:112,y:99,visible:true,chasing:true,windup:.6});
  sim.step(.05,{forward:1});assert.ok(s.windup&&s.cargo[0]===log);
  sim.step(.05,{forward:1,strike:true});
  assert.ok(s.impacts===0&&s.chase&&!bear.stun&&s.driving);
});

test("沿山腰公路按顺序停靠五家店，掉头弯不会把导航跳到下一层",()=>{
  const sim=createSim({...layout,loanTruck:true}),s=sim.state,roads=freight(layout);
  const {x,y}=layout.nodes.T;
  Object.assign(s,{x,y,driving:true,trips:1});
  Object.assign(s.truck,{x,y,yaw:-Math.PI/2});
  function interact(key="board"){
    wait(sim,.25);sim.step(.05,{[key]:true});wait(sim,.25);
  }
  for(const [i,key] of [..."LVYIZ"].entries()){
    const door=layout.nodes[key],bay=layout.nodes[String(i+1)];
    const distanceTo=p=>Math.hypot(s.x-p.x,s.y-p.y);
    for(let j=0;j<620;j++){
      const near=distanceTo(bay);
      if(near<2)break;
      const p=roads.stores(s);
      assert.ok(p.label.includes(door.name));
      const diff=Math.atan2(p.y-s.y,p.x-s.x)-s.yaw;
      const turn=Math.atan2(Math.sin(diff),Math.cos(diff));
      sim.step(.05,{forward:Math.abs(turn)>1?.08:near<15?.36:.9,right:Math.min(1,Math.max(-1,turn*4))});
    }
    wait(sim,1);
    assert.ok(distanceTo(bay)<3,key+" 停车区不可达 @ "+s.x+","+s.y);
    interact();
    assert.ok(!s.driving&&!s.shop);
    const approach=(goal,limit)=>{
      for(let i=0;i<100&&distanceTo(goal)>limit;i++)
        sim.step(.05,{turn:Math.atan2(goal.y-s.y,goal.x-s.x)-s.yaw,forward:1});
      assert.ok(distanceTo(goal)<=limit,key+" 步行受阻 @ "+s.x+","+s.y);
    };
    // Walk round the cab when the door is on the passenger's side.
    const facing=key==="Y"?Math.PI:Math.PI/2;
    const front={x:bay.x+4*Math.cos(facing),y:bay.y+4*Math.sin(facing)};
    if(distanceTo(door)>11){
      const outside={x:s.x+4*Math.cos(facing),y:s.y+4*Math.sin(facing)};
      approach(outside,.4);approach(front,.4);
    }
    approach(door,3);
    const inward=key==="Y"?{x:door.x,y:door.y+2}:{x:door.x+2,y:door.y};
    approach(door,.2);approach(inward,.2);assert.equal(s.shop,key);
    if(key==='Z')assert.match(s.hint,/地毯/);
    approach(door,.2);
    approach(s.truck,2.8);
    interact();assert.ok(s.driving,key+" 未能重新上车");
  }
});

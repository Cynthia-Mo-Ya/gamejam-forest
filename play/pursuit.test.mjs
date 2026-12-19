import test from "node:test";
import assert from "node:assert/strict";
import {loadValleyLayout} from "./test-layout.mjs";
import {createSim} from "./sim.js";
import {createPursuit,equipment} from "./pursuit.js";
import {freight} from "./routes.js";
const layout=await loadValleyLayout();
const wait=(sim,seconds)=>{for(let i=0;i<Math.round(seconds*20);i++)sim.step(.05)};
function swing(sim){
  if(sim.state.axe!==7){sim.step(.05,{strike:true});wait(sim,.25);return}
  for(let i=0;i<8;i++)sim.step(.05,{strike:true});
  wait(sim,.2);
}
function clearing(options){
  const sim=createSim({...layout,...options,trees:[{kind:"birch",x:82,y:70,grove:"A"}]});
  Object.assign(sim.state,{x:80,y:70,yaw:0,axe:7});
  return sim;
}
test("开局探林或空车都无熊，慢砍不触发警报，木材可放下捡回",()=>{
  const sim=clearing({loanTruck:true}),s=sim.state;
  wait(sim,8);
  for(let i=0;i<3;i++){swing(sim);wait(sim,3.5)}
  assert.equal(s.carrying,null);
  Object.assign(s,{x:s.drops[0].x-1.6,y:s.drops[0].y});
  sim.step(.05,{wood:true});wait(sim,.6);
  assert.ok(s.carrying);
  assert.ok(!s.alerted&&!s.chase&&!s.bears.some(b=>b.visible));
  sim.step(.05,{drop:true});assert.equal(s.drops.length,1);
  sim.step(.05,{wood:true});assert.equal(s.carrying.basePrice,10);
  sim.step(.05,{reset:true});
  wait(sim,.2);
  Object.assign(s,{x:s.truck.x,y:s.truck.y});
  sim.step(.05,{board:true});wait(sim,4);
  assert.ok(s.driving&&!s.bears.some(b=>b.visible));
});
test("噪声满先吼叫再从前侧远处接近，拉开距离会清警报",()=>{
  const sim=clearing(),s=sim.state;
  swing(sim);swing(sim);assert.equal(s.roars,0);
  // The third cut lands part-way through its full tool cycle. Inspect the
  // arrival immediately instead of spending its whole readable roar here.
  for(let i=0;i<12&&!s.roars;i++)sim.step(.05,{strike:true});
  assert.equal(s.roars,1);
  const b=s.bears.find(b=>b.visible);
  assert.ok(s.chase&&s.danger>=24);
  assert.ok(b.howl>.9,"first roar leaves a readable reaction window");
  assert.ok(Math.cos(Math.atan2(b.y-s.y,b.x-s.x)-s.yaw)>-.82,"arrival is never behind the player");
  const start={x:b.x,y:b.y},startDistance=s.danger;
  wait(sim,.8);assert.deepEqual({x:b.x,y:b.y},start,"bear does not move during the first roar");
  wait(sim,2);assert.ok(s.danger<startDistance-3&&s.danger>3,"the ranger closes distance only after the roar");
  s.x+=100;
  // Lost pursuit walks back to its entry before hiding. The longer initial
  // warning means this full exit is intentionally a little later.
  wait(sim,8);assert.ok(!s.chase&&!s.bears.some(b=>b.visible));
  assert.equal(s.hp,3);
});
test("连续挨三掌在木屋复活，清除追逐和警报",()=>{
  const sim=clearing(),s=sim.state;
  swing(sim);swing(sim);swing(sim);
  assert.ok(s.chase);
  const hearts=[];
  for(let n=0;n<400&&s.chase;n++){
    const hp=s.hp;
    sim.step(.05);
    if(s.hp!==hp)hearts.push(s.hp);
  }
  assert.deepEqual(hearts,[2,1,3]);
  assert.deepEqual([s.x,s.y],[18,97]);
  assert.ok(!s.chase&&!s.alerted&&!s.bears.some(b=>b.visible));
});
function closePursuit({air=0,dodge=0}={}){
  const bear={id:"ranger",name:"巡林熊",kind:"ranger",x:2.7,y:0,homeX:20,homeY:0};
  const state={x:0,y:0,yaw:0,hp:3,air,dodge,driving:false,cargo:[],truck:{speed:0},bears:[bear],
    invulnerable:0,alarm:0,chase:true,alerted:true};
  const pursuit=createPursuit(state,()=>false,()=>{},reason=>{state.respawn=reason},()=>false);
  Object.assign(bear,{x:2.7,y:0,visible:true,chasing:true,windup:0,cooldown:0,stun:0,lost:0,path:[],repath:0,
    sprint:0,rest:0,howl:0,retreat:0,pouncing:false,yaw:Math.PI});
  return {state,bear,pursuit};
}

test("工具挥空不影响熊，熊没有护甲或生命机制",()=>{
  const {state,bear,pursuit}=closePursuit();
  state.axe=0;bear.x=4;
  const before={x:bear.x,y:bear.y,chasing:bear.chasing,stun:bear.stun};
  assert.equal(pursuit.strike(),false);
  assert.deepEqual({x:bear.x,y:bear.y,chasing:bear.chasing,stun:bear.stun},before);
  assert.equal("guard" in bear,false);
});

test("牛仔控场只拉开距离和硬直，熊醒来后仍可继续追",()=>{
  const {state,bear,pursuit}=closePursuit();
  pursuit.repel(bear,3.4,1.2);
  assert.ok(bear.x>5.9&&bear.stun>1&&bear.chasing);
  pursuit.tick(1.25);
  assert.equal(bear.stun,0);
  assert.equal(bear.chasing,true);
  assert.equal(state.hp,3);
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
  assert.equal(state.hp,3);
});

test("蜂蜇熊会保留硬直并中止追逐，熊随后回巢",()=>{
  const {bear,pursuit}=closePursuit();
  pursuit.beeDistraction(bear,2.4);
  assert.equal(bear.chasing,false);
  assert.equal(bear.stun,2.4);
  assert.deepEqual(bear.entry,{x:bear.homeX,y:bear.homeY});
  pursuit.tick(2.45);
  assert.equal(bear.stun,0);
  pursuit.tick(4.5);pursuit.tick(.1);
  assert.equal(bear.visible,false);
});

test("扑击可用一次闪避或跳跃躲开，普通近身仍有威胁",()=>{
  for(const evade of [{dodge:1},{air:.9}]){
    const {state,bear,pursuit}=closePursuit(evade);
    Object.assign(bear,{windup:.01,pouncing:true,yaw:0});
    pursuit.tick(.03);
    assert.equal(state.hp,3);
    if(evade.dodge)assert.equal(state.dodge,0,'dodge is consumed once');
    assert.ok(bear.cooldown>0);
  }
  const {state,bear,pursuit}=closePursuit();
  Object.assign(bear,{windup:.01,pouncing:true,yaw:0});
  pursuit.tick(.03);
  assert.equal(state.hp,2,'no dodge remains threatening');
});

test("空手和七种工具可以造成硬直、击退，抓住蓄力窗口一击解围",()=>{
  for(let i=0;i<equipment.length;i++){
    const sim=clearing(),s=sim.state;
    swing(sim);swing(sim);swing(sim);
    s.axe=i;
    const bear=s.bears.find(b=>b.chasing);
    for(let j=0;j<140&&!s.windup;j++)sim.step(.05);
    assert.ok(s.windup>0);
    const d=s.danger;
    sim.step(.05,{strike:true});
    assert.equal(s.impacts,1);
    assert.ok(bear.stun>0&&!bear.chasing&&Math.hypot(s.x-bear.x,s.y-bear.y)>d);
    assert.equal(s.hp,3);assert.equal(s.chase,false);
  }
});
test("提前挥剪能短暂打断，拉开距离后熊自行撤离",()=>{
  const sim=clearing(),s=sim.state;
  s.axe=1;
  for(let i=0;i<16;i++)swing(sim);
  for(let j=0;j<280&&s.danger>3.52;j++)sim.step(.035);
  assert.ok(s.danger<=equipment[s.axe].range&&!s.windup);
  sim.step(.035,{strike:true});
  assert.ok(s.impacts&&s.bears.some(b=>b.chasing&&b.stun>0));
  s.x+=40;
  wait(sim,5);assert.ok(!s.chase&&!s.bears.some(b=>b.visible));
});
for(const [id,bridge,name] of [["N","U","北货桥"],["J","S","南浅滩"]]){
  test(name+"单根小卡车从装车点起步，按方向键追弯，过河后熊继续追到山腰",t=>{
    const sim=createSim({...layout,loanTruck:true}),s=sim.state;
    const {x,y}=layout.nodes[id];
    Object.assign(s.truck,{x,y,yaw:0});
    Object.assign(s,{x,y,alerted:true,cargo:[{basePrice:14,integrity:100}]});
    sim.step(.05,{board:true});
    assert.ok(s.chase&&s.driving);
    const roads=freight(layout);
    let chaseTime=0,elapsed=0,close=0,off=0,hill=0;
    for(let step=0;step<1100;step++){
      const p=roads.guide(s);
      if(Math.hypot(s.x-layout.nodes.T.x,s.y-layout.nodes.T.y)<3)break;
      const diff=Math.atan2(p.y-s.y,p.x-s.x)-s.yaw;
      const turn=Math.atan2(Math.sin(diff),Math.cos(diff));
      // Steer with the same bounded A/D input as the player. No teleport or yaw override.
      sim.step(.05,{forward:1,right:Math.abs(turn)<.042?0:Math.sign(turn)});
      elapsed+=.05;
      if(s.chase)chaseTime+=.05;
      if(s.danger<10)close+=.05;
      if(p.off)off+=.05;
      if(s.x>=layout.nodes.F.x&&s.chase)hill+=.05;
      if(!roads.safe(s))assert.ok(s.chase,"熊过早脱离 @ "+s.x+","+s.y);
      assert.equal(s.cargo.length,1,"偏离车道或撞墙掉货 @ "+s.x+","+s.y);
    }
    t.diagnostic("扑击 "+s.snorts+" 次，山路追逐 "+hill.toFixed(1)+"s，追车 "+chaseTime.toFixed(1)+"s，10m内 "+close.toFixed(1)+"s，到镇 "+elapsed.toFixed(1)+"s，离路 "+off.toFixed(1)+"s");
    assert.ok(hill>8&&hill<13&&s.snorts>=2&&chaseTime>16&&close>chaseTime*.7&&elapsed<28&&!s.chase);
    sim.step(.05,{trade:true});assert.equal(s.coins,14);assert.ok(!s.alerted);
  });
}
test("货桥两侧和浅滩边缘通车，中吊桥只允许徒步",()=>{
  for(const [key,offset] of [["U",5.6],["S",6.7],["M",0]]){
    const sim=createSim({...layout,loanTruck:true}),s=sim.state,n=layout.nodes[key];
    for(const sign of [-1,1]){
      s.driving=true;
      assert.equal(sim.canWalk(n.x,n.y+sign*offset),key!=="M");
      assert.equal(sim.canWalk(n.x,n.y+sign*(layout.crossings_width_length_name[key][0]/2+.3)),false);
      s.driving=false;
      assert.ok(sim.canWalk(n.x,n.y+sign*offset));
    }
  }
});

test("驾驶时可以用剪刀反击扑车的熊，第一处颠簸只损伤木材",()=>{
  const sim=createSim({...layout,loanTruck:true}),s=sim.state;
  Object.assign(s,{axe:1,x:114,y:99,driving:true,engineAlert:true,cargo:[{integrity:100,basePrice:10}]});
  Object.assign(s.truck,{x:s.x,y:s.y,yaw:0,speed:10});
  const bear=s.bears[0];
  Object.assign(bear,{x:112,y:99,visible:true,chasing:true,windup:.6});
  sim.step(.05,{forward:1});assert.ok(s.windup&&s.cargo[0].integrity<100);
  sim.step(.05,{forward:1,strike:true});
  assert.ok(s.impacts===1&&!s.chase&&bear.stun>0&&s.driving);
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
    interact("trade");assert.equal(s.shop,key);s.shop="";
    approach(s.truck,2.8);
    interact();assert.ok(s.driving,key+" 未能重新上车");
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import {createSim} from "./sim.js";
import {equipped,nextHit} from "./harvest.js";
import {loadValleyLayout} from "./test-layout.mjs";

const layout=await loadValleyLayout();
const held={holdStrike:true},start={strike:true,...held};
function stand(axe=2,kind="birch",options={}){
  const events=[];
  const sim=createSim({...layout,encounters:[],trees:[{x:82,y:70,kind}],...options},
    (event,details)=>events.push({event,details}));
  Object.assign(sim.state,{x:80,y:70,yaw:0,axe});
  sim.step(.01);
  return {...sim,s:sim.state,events};
}
function wait(sim,frames,buttons={}){
  for(let i=0;i<frames;i++)sim.step(.01,buttons);
}
function tap(sim){
  sim.step(.01,{strike:true});
  wait(sim,Math.round(equipped(sim.s).cycle*100)-1);
}
function close(actual,expected){
  assert.ok(Math.abs(actual-expected)<1e-8,actual+" ≠ "+expected);
}

test("空手和六种工具按实际接触帧扣耐久、出声并累计噪声，白桦倒地后需手动拾取",()=>{
  // 100 Hz。锯的首击包含长按起锯，拳头、剪刀按下即命中。
  // 工具编号、伤害、首击帧、后续间隔帧。
  for(const [axe,damage,first,cycle] of [
    [0,1,1,23],[1,3,1,23],[2,7,19,44],[3,12,32,42],
    [7,20,31,38],[4,32,33,42],[5,52,15,35]
  ]){
    const sim=stand(axe,"birch",{bears:[]}),{s,events}=sim;
    const tree=s.trees[0],count=Math.ceil(50/damage);
    assert.equal(s.prediction.remaining,count);
    for(let frame=1;frame<=first+(count-1)*cycle;frame++){
      sim.step(.01,frame===1?start:held);
      const hits=frame<first?0:1+Math.floor((frame-first)/cycle);
      const total=Math.min(50,hits*damage);
      assert.equal(s.contactId,hits,equipped(s).name+" 第 "+frame+" 帧");
      assert.equal(events.filter(e=>e.event==="chop").length,hits);
      assert.equal(tree.hits,total);
      assert.equal(tree.cut,total===50);
      close(s.noise,Math.min(1,1.08*total/50));
    }
    const chops=events.filter(e=>e.event==="chop");
    assert.equal(chops.length,count);
    chops.forEach(({details},i)=>assert.deepEqual(details,{tool:axe,kind:"birch",last:i===count-1}));
    assert.equal(s.carrying,null);
    assert.equal(s.drops.length,1);
    const log=s.drops[0];
    assert.ok(log.falling);
    wait(sim,250);
    assert.equal(log.falling,false);
    assert.equal(s.drops[0],log);
    assert.equal(s.carrying,null);
  }
});

test("白桦六斧后预告下一击会惊熊，松手等待降噪能保留断口并安静砍倒",()=>{
  const sim=stand(),{s}=sim;
  for(let i=0;i<6;i++)tap(sim);
  close(s.noise,.9072);
  assert.equal(s.prediction.level,1);
  assert.match(s.hint,/停手/);
  wait(sim,70);
  close(s.noise,.9072); // 距上次接触不足 1.05 秒
  wait(sim,110);
  assert.ok(s.prediction.level<1);
  assert.equal(s.trees[0].hits,42);
  assert.equal(s.prediction.remaining,2);
  tap(sim);tap(sim);
  assert.ok(s.trees[0].cut&&!s.alerted&&!s.chase);
});

test("预报按树种、猫和苔绒叠加，挥击中离开原树不会误伤新目标",()=>{
  for(const kind of ["birch","oak","pine","maple"]){
    const sim=stand(2,kind),{s}=sim;
    Object.assign(s,{velvet:20,pet:"cat"});
    const tree=s.trees[0],{level}=nextHit(s,tree);
    close(level,tree.wood.noise*3*7/tree.wood.hp*.52*.4);
    tap(sim);
    close(s.noise,level);
  }
  const sim=stand(5,"birch",{trees:[{x:82,y:70,kind:"birch"},{x:78,y:70,kind:"oak"}]});
  sim.step(.05,start);
  assert.equal(sim.s.swingTree,0);
  sim.s.x-=4;
  wait(sim,120,{...start,lock:1});
  assert.deepEqual(sim.s.trees.map(tree=>tree.hits),[0,0]);
  assert.equal(sim.s.contactId,0);assert.equal(sim.s.noise,0);
});

test("机械臂第三击惊熊后中断红枫连砍，松手可继续，闪避能取消未命中的蓄力",()=>{
  const sim=stand(5,"maple"),{s,events}=sim;
  sim.step(.01,start);
  wait(sim,83,held);
  assert.equal(s.contactId,2);assert.equal(s.roars,0);
  sim.step(.01,held);
  assert.ok(s.firstAlarm>0&&s.stopCut&&s.chase&&s.hint.includes("停手"));
  wait(sim,100,held);
  assert.equal(s.contactId,3);assert.equal(s.trees[0].hits,156);
  assert.equal(s.roars,1);assert.equal(events.filter(e=>e.event==="alert").length,1);
  sim.step(.02);
  tap(sim);tap(sim);
  assert.ok(s.trees[0].cut&&!s.carrying);
  const arm=stand(5);
  arm.step(.12,{strike:true});arm.step(.12,{dodge:true});wait(arm,70);
  assert.equal(arm.s.contactId,0);assert.equal(arm.s.noise,0);
});

test("松开连砍取消尚未接触的追加挥击，河狸能减少挥击次数",()=>{
  const sim=stand(),{s}=sim;
  assert.equal(s.prediction.remaining,8);
  s.pet="beaver";
  sim.step(.01,start);
  assert.equal(s.prediction.remaining,7);
  wait(sim,49,held);
  assert.equal(s.contactId,1);
  assert.equal(s.stroke?.landed,false);
  wait(sim,140);
  assert.equal(s.contactId,1);assert.equal(s.trees[0].hits,8);
  assert.equal(s.prediction.remaining,6);
  for(let i=0;i<6;i++)tap(sim);
  assert.equal(s.contactId,7);
  assert.ok(s.trees[0].cut&&!s.carrying);
});

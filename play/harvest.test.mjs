import test from "node:test";
import assert from "node:assert/strict";
import {createSim} from "./sim.js";
import {tools,contactPhase,nextHit} from "./harvest.js";
import {loadValleyLayout} from "./test-layout.mjs";

const layout=await loadValleyLayout();
function stand(axe=1,kind="birch"){
  const events=[];
  const sim=createSim({...layout,encounters:[],trees:[{x:82,y:70,kind}]},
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
  wait(sim,Math.round(tools[sim.s.axe-1].cycle*100)-1);
}
test("六种工具的接触时刻、砍倒用时、出声次数和每击噪声分别可验",t=>{
  const times=new Set(),sounds=new Set();
  for(const [index,tool] of tools.entries()){
    const sim=stand(index+1),{s,events}=sim;
    assert.equal(s.prediction.remaining,[3,2,2,3,1,1][index]);
    const down={holdStrike:true};
    sim.step(.01,{strike:true,...down});
    assert.equal(s.contactId,0);
    assert.equal(s.swingDuration,tool.cycle);
    let frames=1;
    while(!s.carrying&&frames<400){
      sim.step(.01,down);frames++;
      if(frames*.01+1e-9<contactPhase*tool.cycle)assert.equal(s.contactId,0);
      if(s.contactId===1)assert.equal(s.noise,tool.sound);
      if(s.stopCut&&!s.carrying){ // The chainsaw must be restarted after the roar.
        sim.step(.01);frames++;
        const recovery=Math.ceil(s.swing*100);
        wait(sim,recovery);frames+=recovery;
        sim.step(.01,{strike:true});frames++;
      }
    }
    assert.ok(s.carrying,tool.name);
    assert.equal(events.filter(e=>e.event==="chop").length,Math.ceil(3/tool.power));
    assert.equal(events.filter(e=>e.event==="chop"&&e.details.last).length,1);
    assert.equal(events.filter(e=>e.event==="alert").length,[1,1,0,1,0,0][index]);
    times.add(frames);sounds.add(tool.sound);
    t.diagnostic(tool.name+" · "+frames+" 帧 / 100 Hz");
  }
  assert.equal(times.size,6);assert.equal(sounds.size,6);
});
test("白桦两剪后预告下一击会惊熊，松手等待降噪能保留断口安静收木",()=>{
  const sim=stand(),{s}=sim;
  tap(sim);tap(sim);
  assert.equal(s.noise,.72);assert.equal(s.prediction.level,1);
  assert.equal(s.trees[0].hits,2);
  wait(sim,140);
  assert.ok(s.prediction.level<1);
  tap(sim);
  assert.ok(s.carrying&&!s.alerted&&!s.chase);
});
test("预报按实际树种、宠物、苔绒叠加计算，切换目标不会偷偷命中原树",()=>{
  for(const kind of ["birch","oak","pine","maple"]){
    const sim=stand(2,kind),{s}=sim;
    Object.assign(s,{velvet:20,pet:"cat"});
    const {level}=nextHit(s,s.trees[0]);
    tap(sim);
    assert.equal(s.noise,level);
  }
  const sim=stand(5);
  sim.step(.05,{strike:true});
  sim.s.x-=4;
  wait(sim,120);
  assert.equal(sim.s.contactId,0);assert.equal(sim.s.noise,0);
});
test("红枫报警中断长按，先教停工躲熊，松手可继续，闪避能取消未命中的蓄力",()=>{
  const sim=stand(1,"maple"),{s}=sim;
  sim.step(.01,{strike:true,holdStrike:true});
  wait(sim,136,{holdStrike:true});
  assert.ok(s.firstAlarm>0&&s.stopCut&&s.chase&&s.hint.includes("停手"));
  wait(sim,100,{holdStrike:true});
  assert.equal(s.contactId,2);assert.equal(s.roars,1);
  sim.step(.02);
  tap(sim);assert.ok(s.carrying);
  const arm=stand(5);
  arm.step(.12,{strike:true});arm.step(.12,{dodge:true});wait(arm,70);
  assert.equal(arm.s.contactId,0);assert.equal(arm.s.noise,0);
});
test("松开连砍不会补刀，河狸能减少挥击次数",()=>{
  const sim=stand(),{s}=sim;
  s.pet="beaver";
  sim.step(.01,{strike:true,holdStrike:true});
  wait(sim,86,{holdStrike:true});wait(sim,140);
  assert.equal(s.contactId,1);assert.ok(!s.carrying);
  assert.equal(s.prediction.remaining,1);
  tap(sim);assert.ok(s.carrying);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {loadValleyLayout} from './test-layout.mjs';
import {createSim} from './sim.js';

const layout=await loadValleyLayout();

function ready(axe,trees=[]){
  const sim=createSim({...layout,trees});
  const s=sim.state,b=s.bears[0];
  Object.assign(s,{x:144,y:72,yaw:0,axe,chase:true});
  Object.assign(b,{x:145.93,y:72,yaw:Math.PI,visible:true,chasing:true,windup:0,stun:0,
    cooldown:0,retreat:false,hitFlee:0,toolHits:0,heartStage:0});
  return {sim,s,b};
}

// Keep a saw held only until its authored contact frame.  This drives the
// same button state as play, while ensuring one test swing can never become
// a second repeat contact during recovery.
function oneSwing(sim,b){
  const before=b.toolHits;
  for(let i=0;i<14&&b.toolHits===before;i++){
    sim.step(.05,{strike:i===0,holding:true,hit:null});
  }
  sim.step(.05,{released:true,hit:null});
  for(let i=0;i<12&&sim.state.swing>0;i++)sim.step(.05,{hit:null});
  assert.equal(b.toolHits,before+1,'一次完整挥击只应结算一次熊受击');
}

test('所有已装备工具各自实击三次，第三击令熊逃离而非击杀',()=>{
  for(let axe=1;axe<=7;axe++){
    const {sim,b}=ready(axe);
    // Start during recovery so even the slowest saw can reach its contact
    // frame before a charge pushes the player out of range.
    b.cooldown=.5;
    oneSwing(sim,b);oneSwing(sim,b);oneSwing(sim,b);
    assert.equal(b.toolHits,3,'工具 '+axe);
    assert.equal(b.heartStage,3,'工具 '+axe+' 应显示第三档心碎');
    assert.ok(b.hitFlee>0&&b.retreat&&!b.chasing,'工具 '+axe+' 第三击应驱离熊');
  }
});

test('熊先撞开刚启动手锯的玩家，锯刃够不到时不计命中',()=>{
  const {sim,s,b}=ready(3);
  for(let i=0;i<9;i++)sim.step(.05,{strike:i===0,holding:true,hit:null});
  assert.ok(s.hp<3);
  assert.equal(b.toolHits,0);
});

test('一次持续按住的工具挥击只记一次，空手不造成熊受击',()=>{
  const armed=ready(2);
  for(let i=0;i<7;i++)armed.sim.step(.05,{strike:i===0,holding:true,hit:null});
  assert.equal(armed.b.toolHits,1);

  const bare=ready(0);
  for(let i=0;i<12;i++)bare.sim.step(.05,{strike:i===0,holding:true,hit:null});
  assert.equal(bare.b.toolHits,0);
  assert.equal(bare.b.heartStage,0);
});

test('树干遮挡或未朝向熊时，工具挥空而不计伤害',()=>{
  const blocked=ready(2,[{x:144.95,y:72,kind:'pine'}]);
  for(let i=0;i<10;i++)blocked.sim.step(.05,{strike:i===0,holding:true,hit:null});
  assert.equal(blocked.b.toolHits,0);

  const turned=ready(2);
  turned.s.yaw=Math.PI;
  for(let i=0;i<10;i++)turned.sim.step(.05,{strike:i===0,holding:true,hit:null});
  assert.equal(turned.b.toolHits,0);
});

test('熊硬直时玩家不能跑穿熊，借用卡车也不能从熊身上开过',()=>{
  for(const driving of [false,true]){
    const {sim,s,b}=ready(0);
    Object.assign(b,{x:148,stun:5});
    if(driving)Object.assign(s,{driving,truck:{ride:5,speed:10,x:144,y:72,yaw:0,tailgate:0}});
    for(let i=0;i<15;i++)sim.step(.1,{forward:1,run:true});
    assert.ok(s.x>144&&s.x<=b.x-(driving?2.95:1.239));
  }
});

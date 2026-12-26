import test from 'node:test';
import assert from 'node:assert/strict';
import {loadValleyLayout} from './test-layout.mjs';
import {createSim} from '../packages/simulation/sim.ts';

const layout=await loadValleyLayout();

function ready(axe,trees=[]){
  const hits=[];
  const sim=createSim({...layout,trees},(name,data)=>{if(name==='bearHit')hits.push(data.id)});
  const s=sim.state,b=s.bears[0];
  Object.assign(s,{x:144,y:72,yaw:0,axe,chase:true});
  Object.assign(b,{x:145.93,y:72,yaw:Math.PI,visible:true,chasing:true,windup:0,stun:0,
    cooldown:0,retreat:false,hitFlee:0});
  return {sim,s,b,hits};
}

// Keep a saw held only until its authored contact frame.  This drives the
// same button state as play, while ensuring one test swing can never become
// a second repeat contact during recovery.
function oneSwing({sim,b,hits}){
  const before=hits.length;
  for(let i=0;i<14&&hits.length===before;i++){
    sim.step(.05,{strike:i===0,holding:true,hit:null});
  }
  assert.ok(b.stun>0&&b.stun<=.34);
  assert.deepEqual([b.heartDamage,b.heartStage,b.heartTime,b.hitFlee],[0,0,0,0]);
  assert.ok(b.chasing&&!b.retreat&&!b.flight);
  sim.step(.05,{released:true,hit:null});
  for(let i=0;i<12&&sim.state.swing>0;i++)sim.step(.05,{hit:null});
  assert.equal(hits.length,before+1,'一次完整挥击只应结算一次熊受击');
}

test('七种工具连续命中同一只熊都只造成短暂眩晕，不裂心、击飞或驱离',()=>{
  for(let axe=1;axe<=7;axe++){
    const field=ready(axe),{b}=field;
    // Start during recovery so even the slowest saw can reach its contact
    // frame before a charge pushes the player out of range.
    b.x=145.95; // Start clear of the snout collision volume.
    b.cooldown=.5;
    for(let i=0;i<4;i++)oneSwing(field);
    assert.equal(b.bumps,0);
    assert.equal(b.x,145.95);
    assert.equal(b.y,72);
  }
});

test('追上弹开的熊，在三秒抗性期间用斧头打断扑击，只有第五次后弹会赶跑熊',()=>{
  const sim=createSim({...layout,trees:[],bears:[{...layout.bears[0],x:171,y:72}]},undefined,()=>.5);
  const s=sim.state,b=s.bears[0];
  Object.assign(s,{x:144,y:72,yaw:0,axe:2,chase:true});
  Object.assign(b,{x:146,y:72,yaw:Math.PI,chasing:true,cooldown:.45,
    windup:.65,windupTotal:.65,attack:'swipe'});
  let sawToolStun=false;
  const stages=[];
  // Real movement and recovery between contacts. Never reposition the bear
  // or shorten the player's cooldown after the encounter starts.
  for(let i=0;i<360&&!b.hitFlee;i++){
    const gap=Math.hypot(b.x-s.x,b.y-s.y);
    const attack=!b.resist&&!s.denimReady&&gap<=2.8?1:0;
    const strike=!s.swing&&b.resist>0&&b.windup>.12&&gap<2.35&&!b.stun;
    const before=b.heartDamage;
    sim.step(.05,{attack,strike,bearIndex:strike?0:undefined,forward:gap>2.08&&!s.repelTime?1:0});
    if(b.heartDamage!==before){
      assert.ok(b.flight);
      stages.push(b.heartStage);
    }
    if(s.stroke?.bear===b&&s.stroke.landed&&b.stun>0)sawToolStun=true;
  }
  assert.ok(sawToolStun);
  assert.deepEqual(stages,[1,1,2,2,3]);
  assert.ok(b.hitFlee>0&&!b.chasing&&b.retreat);
});

test('房主拒绝未到接触帧的空拳、挥空、背身或扛木时上报的工具眩晕',()=>{
  const {sim,b}=ready(2);
  const source={x:144,y:72,yaw:0,axe:2,swingTool:2,swing:.2};
  for(const invalid of [{axe:0,swingTool:0},{swing:0},{swingTool:7},{yaw:Math.PI},
    {x:140},{air:2},{driving:true},{carryingKind:'birch'}]){
    assert.equal(sim.applyRemoteBearRepel(0,0,{...source,...invalid}),false);
  }
  assert.equal(b.stun,0);
  assert.ok(sim.applyRemoteBearRepel(0,0,source));
  assert.deepEqual([b.stun,b.heartDamage,b.hitFlee],[.34,0,0]);
});

test('熊先撞开刚启动手锯的玩家，锯刃够不到时不计命中',()=>{
  const {sim,s,hits}=ready(3);
  for(let i=0;i<9;i++)sim.step(.05,{strike:i===0,holding:true,hit:null});
  assert.ok(s.hp<100);
  assert.equal(hits.length,0);
});

test('一次持续按住的工具挥击只记一次',()=>{
  const armed=ready(2);
  for(let i=0;i<7;i++)armed.sim.step(.05,{strike:i===0,holding:true,hit:null});
  assert.equal(armed.hits.length,1);
});

test('空手出拳到接触帧才惊动熊，四只熊都有受击动作和叫声，不眩晕、不裂心，连拳也能还手',()=>{
  for(const bear of layout.bears){
    const cues=[];
    const sim=createSim({...layout,trees:[],bears:[{...bear,x:146.2,y:72}]},name=>cues.push(name));
    const s=sim.state,b=s.bears[0],hp=s.hp;
    Object.assign(s,{x:144,y:72,yaw:0});
    Object.assign(b,{pause:4,yaw:Math.PI});
    sim.step(.05,{strike:true,holding:true,bearIndex:0});
    assert.ok(!s.chase&&!b.denimTime&&!cues.includes('bearHit'));
    sim.step(.05,{holding:true});
    assert.ok(b.chasing&&s.chase&&b.denimHit==='punch'&&b.denimTime>0,b.kind);
    assert.equal(cues.filter(name=>name==='bearHit').length,1);
    assert.deepEqual([b.stun,b.heartDamage,s.noise],[0,0,0]);
    for(let i=0;i<30&&s.hp===hp;i++)sim.step(.05,{holding:true});
    assert.ok(s.hp<hp&&b.heartDamage===0,b.kind);
    assert.equal(s.roars,1);
    for(let i=0;i<8;i++)sim.step(.05);
    assert.equal(b.denimTime,0);
  }
});

test('出拳后熊走远、隔着树干或背身挥空都不触发追击，也不会误砍树',()=>{
  for(const miss of ['moved','blocked','turned']){
    const {sim,s,b,hits}=ready(0,miss==='blocked'?[{x:144.95,y:72,kind:'pine'}]:[]);
    Object.assign(s,{chase:false,thirdPerson:false,yaw:miss==='turned'?Math.PI:0});
    Object.assign(b,{chasing:false,pause:2});
    sim.step(.05,{strike:true,bearIndex:0,hit:null});
    if(miss==='moved'){
      assert.equal(s.stroke?.bear,b);
      b.x+=3;
    }
    for(let i=0;i<8;i++)sim.step(.05);
    assert.ok(!hits.length&&!s.chase&&!s.roars&&!s.trees[0]?.hits,miss);
  }
});

test('树干遮挡或未朝向熊时，工具挥空而不造成眩晕',()=>{
  const blocked=ready(2,[{x:144.95,y:72,kind:'pine'}]);
  for(let i=0;i<10;i++)blocked.sim.step(.05,{strike:i===0,holding:true,hit:null});
  assert.equal(blocked.hits.length,0);

  const turned=ready(2);
  turned.s.yaw=Math.PI;
  for(let i=0;i<10;i++)turned.sim.step(.05,{strike:i===0,holding:true,hit:null});
  assert.equal(turned.hits.length,0);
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

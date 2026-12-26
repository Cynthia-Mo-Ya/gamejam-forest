import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSim} from '../packages/simulation/sim.js';
import {criticalHealth, healthColor, isLowHealth, maxHp, stepRecovery, takeBearHit} from '../packages/gameplay/health.ts';

const layout=JSON.parse(readFileSync(new URL('../design/layout.json',import.meta.url)));

test('仅存活且低于 30% 时屏幕泛红，恢复到 30% 即解除',()=>{
  for(const hp of [undefined,0,30,31,maxHp])assert.equal(criticalHealth(hp),false);
  const player={hp:29,regenWait:.01};
  assert.ok(criticalHealth(1)&&criticalHealth(player.hp));
  stepRecovery(player,.01);
  assert.equal(player.hp,30);
  assert.equal(criticalHealth(player.hp),false);
});

test('正面与斜擦按攻击方向结算，转向后同样的偏移造成相同伤害',()=>{
  for (const [attack,full,edge] of [['bow',26,20],['swipe',32,24],['charge',38,29],['heavy',55,41]]) {
    const hit = (yaw,side) => {
      const player = {hp:maxHp,x:2*Math.cos(yaw)-side*Math.sin(yaw),y:2*Math.sin(yaw)+side*Math.cos(yaw)};
      takeBearHit(player,{attack,x:0,y:0,yaw});
      return maxHp-player.hp;
    };
    assert.equal(hit(0,0),full);
    const partial=hit(0,.61);
    assert.ok(partial<full&&partial>edge);
    assert.equal(hit(Math.PI/2,-.61),partial);
    assert.equal(hit(0,3),edge);
  }
});

test('不同攻击可以留下零散生命值，低血保持玩家肤色，过量伤害归零',()=>{
  const player={hp:maxHp,x:2,y:0,characterColor:0x9ac656};
  for(const [attack,remaining] of [['bow',74],['charge',36],['swipe',4],['heavy',0]]){
    takeBearHit(player,{attack,x:0,y:0,yaw:0});
    assert.equal(player.hp,remaining);
    assert.equal(isLowHealth(player.hp),remaining<=33);
    assert.equal(healthColor(player),0x9ac656);
  }
});

test('平安五秒后每秒回一点，不受帧率影响，不超上限也不复活倒地玩家',()=>{
  for(const fps of [24,60,120]){
    const player={hp:33};
    const step=()=>stepRecovery(player,1/fps);
    for(let i=1;i<5*fps;i++)step();
    assert.equal(player.hp,33);
    step();
    assert.equal(player.hp,34);
    for(let i=0;i<3*fps;i++)step();
    assert.equal(player.hp,37);
    player.hp=99;
    for(let i=0;i<8*fps;i++)step();
    assert.equal(player.hp,100);
    player.hp=0;
    for(let i=0;i<8*fps;i++)step();
    assert.equal(player.hp,0);
  }
});

test('回血到点的同一帧被熊击中，先扣血，收势后重新等待，回血不触发受击音效',()=>{
  const damage=[];
  const sim=createSim({...layout,trees:[],bears:[]},(name,n)=>{if(name==='hurt')damage.push(n)});
  const s=sim.state;
  let attack=false;
  sim.setNet({isClient:true,peers:new Map(),tickClientBears(){
    if(attack)takeBearHit(s,{attack:'bow',x:s.x-1,y:s.y,yaw:0});
  }});
  s.hp=69;
  const advance=n=>{for(let i=0;i<n;i++)sim.step(.05)};
  advance(119);
  assert.equal(s.hp,70);
  attack=true;
  advance(1);
  attack=false;
  assert.equal(s.hp,44);
  assert.ok(s.bearRecoil);
  advance(7);
  assert.equal(s.bearRecoil,null);
  advance(99);
  assert.equal(s.hp,44);
  advance(1);
  assert.equal(s.hp,45);
  assert.deepEqual(damage,[26]);
});

test('地图暂停冻结回血，玩家击退即使没有扣血也会打断回血',()=>{
  const sim=createSim({...layout,trees:[],bears:[]});
  const s=sim.state;
  const advance=n=>{for(let i=0;i<n;i++)sim.step(.1)};
  s.hp=60;
  advance(49);
  sim.step(.1,{map:true});
  advance(60);
  assert.equal(s.hp,60);
  sim.step(.1,{map:true});
  advance(10);
  assert.equal(s.hp,61);
  s.reaction={kind:'push',yaw:0,left:.1};
  advance(1);
  assert.equal(s.reaction,null);
  advance(49);
  assert.equal(s.hp,61);
  advance(1);
  assert.equal(s.hp,62);
});

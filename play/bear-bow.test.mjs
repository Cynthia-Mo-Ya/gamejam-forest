import test from 'node:test';
import assert from 'node:assert/strict';
import {createPursuit} from '../packages/simulation/pursuit.ts';
import {bearProfiles} from '../packages/gameplay/bear-gait.ts';
import {bearSize} from '../packages/gameplay/bear-gait.ts';
import {torsoRadius} from '../packages/gameplay/bear-body.ts';
import {createSim} from '../packages/simulation/sim.ts';
import {loadValleyLayout} from './test-layout.mjs';

function encounter({kind='ranger',hz=60,blocked=()=>false,tool=false,rage=false,walk}={}){
  const b={id:kind,kind,name:kind,homeX:77,homeY:70};
  const s={x:80,y:70,yaw:0,hp:100,bears:[b],trees:[],drops:[],cargo:[],trips:0,roars:1};
  const p=createPursuit(s,blocked,()=>{},()=>{s.caught=true},()=>false,()=>{},{},walk);
  if(tool)b.memory.skills.circle=0;
  Object.assign(b,{visible:true,chasing:true,x:rage?76:77,y:70,rage,raged:rage});
  const tick=()=>p.tick(1/hz);
  tick();
  return {b,s,p,tick};
}

test('前顶低头不足半秒，向前移动到接触才扣 26 点生命，击退在各帧率下距离一致',()=>{
  for(const hz of [20,60,120])for(const kind of Object.keys(bearProfiles)){
    const {s,b,tick}=encounter({kind,hz});
    assert.equal(b.attack,'bow');
    assert.equal(b.windup,bearProfiles[kind].delay);
    const prep=b.windup;
    let frames=0;
    while(s.hp===100&&frames<hz){
      tick();frames++;
      if(b.windup)assert.equal(s.hp,100);
    }
    assert.ok(frames/hz>=prep&&frames/hz<=.5,kind+' @ '+hz);
    assert.equal(s.hp,74);
    // The muzzle meets the near edge of the torso before the impulse.
    const impact=80-torsoRadius-1.50*bearSize(kind);
    assert.ok(Math.abs(b.x-impact)<.0001,kind+' @ '+hz+' '+b.x);
    assert.ok(b.followThrough>0&&!b.rush);
    assert.ok(s.x>80&&s.x<81.55);
    for(let i=0;i<Math.ceil(.2*hz);i++)tick();
    assert.ok(Math.abs(s.x-81.55)<1e-5&&s.y===70);
    assert.equal(s.hp,74);
  }
});

test('横移或冲刺后退可以闪开，普通步速直退会被追上',()=>{
  for(const [dx,dy,miss] of [[0,5,true],[5,0,false],[8,0,true]])for(const hz of [20,60]){
    const {s,b,tick}=encounter({hz});
    for(let i=0;i<hz*.55&&!b.followThrough;i++){
      s.x+=dx/hz;
      s.y+=dy/hz;
      tick();
    }
    assert.equal(b.y,70);
    assert.equal(s.hp,miss?100:74);
    assert.equal(b.misses,miss?1:0);
  }
});

test('低头之后进入冲撞路线的树干阻挡前顶，不会隔树伤人',()=>{
  let obstruction=false;
  const {b,s,tick}=encounter({hz:20,blocked:x=>obstruction&&Math.abs(x-79)<.29});
  obstruction=true;
  for(let i=0;i<12;i++)tick();
  assert.ok(b.x>77&&b.x<78.71);
  assert.equal(s.hp,100);
  assert.ok(b.stun>0&&!b.rush);
});

test('实际场景的行走碰撞阻止玩家被顶穿树干',async()=>{
  const layout=await loadValleyLayout();
  for(const x of [81.4,100]){
    const sim=createSim({...layout,trees:[{kind:'birch',x,y:70,grove:'A'}]});
    const s=sim.state;
    Object.assign(s,{x:80,y:70,yaw:0});
    Object.assign(s.bears[0],{chasing:true,x:77,y:70});
    for(let i=0;i<14;i++)sim.step(.05);
    assert.equal(s.hp,74);
    assert.equal(s.y,70);
    assert.ok(x===81.4?s.x>80&&s.x<81:s.x>81.5);
  }
});

test('重置后不会继续把玩家推出出生点',()=>{
  let pushes=0;
  const walk=(player,amount,yaw)=>{
    assert.equal(yaw,0);
    player.x=Math.min(80.8,player.x+amount);
    pushes++;
  };
  const {s,p,tick}=encounter({walk});
  for(let i=0;i<30&&s.x<80.8;i++)tick();
  assert.equal(s.x,80.8);
  assert.ok(pushes>1);
  p.reset();s.x=40;
  tick();
  assert.equal(s.x,40);
});

test('带棍时保留挥击，暴走重扑的整个前冲与收势期间工具保持挥击姿态',()=>{
  for(const rage of [false,true]){
    const {s,b,tick}=encounter({tool:true,rage});
    assert.equal(b.attack,rage?'heavy':'swipe');
    assert.equal(b.tool,'club');
    let rushing=0;
    for(let i=0;i<90&&s.hp===100;i++){
      assert.equal(b.toolAction,'sweep');
      if(b.rush)rushing++;
      tick();
    }
    assert.equal(rushing>0,rage);
    assert.equal(s.hp,rage?45:68);
    assert.equal(b.toolAction,'sweep');
    assert.ok(b.followThrough>0);
    for(let i=0;i<18;i++)tick();
    assert.equal(b.toolAction,'carry');
  }
});

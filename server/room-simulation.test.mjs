import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSession} from '../packages/simulation/sim-session.ts';
import {createSim} from '../packages/simulation/sim.ts';
import {teleport} from '../packages/simulation/dev-commands.ts';
import {packSelfState} from '../packages/network/player-sync.ts';
import {correction} from '../packages/protocol/correction.ts';
import {published} from './room-world.ts';

function pair(t){
  const player=createSim(published,undefined,()=>.4),server=createSession(published,{random:()=>.4});
  const sessions=[player,server],peers=new Map();
  const events=[[],[]];
  t.after(()=>sessions.forEach(sim=>sim.physics.reset()));
  sessions.forEach((sim,i)=>sim.setNet({
    isClient:true,playerId:'p1',peers,
    onRescue:(id,fall)=>events[i].push(['rescue',id,fall]),
    onSpend(price,label,equip){
      events[i].push(['spend',price,label]);
      sim.state.coins-=price;
      equip();
    }
  }));
  const a=player.state,b=server.state;
  let seq=0;
  function tick(input={},count=1){
    for(let i=0;i<count;i++){
      seq++;
      for(const peer of peers.values())peer.lastSeen=performance.now();
      for(const sim of sessions)sim.step(1/60,{...input});
      assert.deepEqual(correction(b,seq,true),correction(a,seq,true));
      assert.deepEqual(packSelfState(b,1,false),packSelfState(a,1,false));
      assert.equal(b.shop,a.shop);
      assert.deepEqual(b.rescueTarget,a.rescueTarget);
      assert.equal(b.target,null);
      assert.equal(b.hint,'');
      assert.deepEqual(events[1],events[0]);
    }
  }
  return {sessions,tick,a,b,peers,events:events[0]};
}

test('房间不生成路线和快捷键提示，走路、跳跃、看地图与商店扣款和玩家端一致',t=>{
  const {sessions,tick,a,b,events}=pair(t);
  tick();
  assert.ok(a.target);
  tick({forward:1,look:.01},40);
  tick({jump:true});
  tick({forward:1,right:.4},65);
  tick({map:true});
  tick({map:true});
  for(const sim of sessions){
    assert.ok(teleport(sim,sim.layout.nodes.L));
    Object.assign(sim.state,{yaw:-Math.PI/2,viewYaw:0,moveBasis:null,orbitTime:0,coins:200});
  }
  tick();
  tick({turn:Math.PI/2});
  tick({run:1,forward:1},54);
  tick({run:1,forward:1,right:-1},42);
  assert.equal(b.shop,'L');
  assert.ok(a.tradeAction);
  assert.equal(b.tradeAction,'');
  tick({trade:true});
  tick({trade:true});
  assert.equal(events.length,1);
  assert.equal(b.axe,1);
  assert.equal(b.coins,170);
});

test('房间保留救援对象和交互优先级，只有玩家端生成全队救援标记',t=>{
  const {tick,a,b,peers,events}=pair(t);
  tick();
  for(const [id,dx] of [['p2',1],['p3',14]]){
    const target={x:a.x+dx,y:a.y,air:0,hp:0,yaw:0,defeat:{id:23,elapsed:1}};
    peers.set(id,{id,target,lastSeen:performance.now()});
  }
  tick();
  assert.equal(a.rescueTargets.length,2);
  assert.equal(b.rescueTargets.length,0);
  assert.equal(b.rescueTarget.id,'p2');
  assert.ok(b.rescueTarget.ready);
  tick({trade:true});
  assert.equal(b.rescue.targetId,'p2');
  tick({},150);
  assert.deepEqual(events,[['rescue','p2',23]]);
});

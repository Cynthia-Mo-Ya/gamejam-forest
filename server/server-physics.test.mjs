import test from 'node:test';
import assert from 'node:assert/strict';
import {serverPhysics,physicsLoader} from './server-physics.mjs';
import layout from '../design/layout.json' with {type:'json'};
import {publishedRooms} from './room-world.mjs';

test('联机入口并发初始化一次，使用客户端同版 Rapier，各房间单独释放',async()=>{
  const a=serverPhysics(),b=serverPhysics();
  assert.equal(a,b);
  const PhysicsWorld=await a;
  assert.ok(PhysicsWorld);
  const live=new Set();
  class Probe extends PhysicsWorld{
    constructor(options){
      super(options);
      live.add(this);
      assert.ok(this.raw);
    }
    dispose(){super.dispose();live.delete(this)}
  }
  const create=publishedRooms(Probe);
  const worlds=[];
  try{
    for(let i=0;i<2;i++){
      const index=layout.trees.findIndex(t=>t.grove==='A'&&t.kind==='birch');
      const {x,y}=layout.trees[index];
      const player={id:'p',lastState:{x:x-1,y,axe:1,hp:100},lastUpdate:Date.now(),send(){}};
      const room=create(new Map([[player.id,player]]),()=>{});
      worlds.push(room);
      // The WASM world is lazy. Actually fell a tree in each room.
      room.setHealth(index,1);
      room.handle(player,{type:'tree_hit',index});
      const now=performance.now();
      for(let n=1;n<=55;n++)room.advance(now+n*50);
      assert.equal(live.size,i+1);
    }
    const [first,second]=live;
    assert.notEqual(first.raw,second.raw);
    worlds.shift().dispose();
    assert.equal(first.raw,null);
    assert.equal(live.size,1);
    assert.ok(second.raw);
    assert.equal(serverPhysics(),a);
  }finally{
    for(const room of worlds)room.dispose();
  }
  assert.equal(live.size,0);
});

test('WASM 缺失时房间沿用原有备用引擎，不在每次建房时重试',async t=>{
  const warn=t.mock.method(console,'warn',()=>{});
  const load=physicsLoader(async()=>{throw Error('missing WASM')});
  assert.equal(await load(),undefined);
  assert.equal(await load(),undefined);
  assert.equal(warn.mock.callCount(),1);
});

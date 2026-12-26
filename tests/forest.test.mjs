import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Entities} from '../packages/core/entities.ts';
import {ChunkIndex} from '../packages/world/chunks.ts';
import {readCatalog} from '../packages/gameplay/catalog.ts';
import {createSim} from '../packages/simulation/sim.ts';
import trees from '../content/trees.json' with {type:'json'};
import tools from '../content/tools.json' with {type:'json'};

test('查询期间延迟结构变更，嵌套查询一致，销毁后旧编号失效',()=>{
  const entities=new Entities();
  const first=entities.create({health:10,position:{x:1,y:2}});
  const seen=[];
  entities.each('health',(hp,id)=>{
    seen.push(hp);
    entities.destroy(id);
    entities.create({health:12});
    entities.each('health',n=>seen.push(n));
  });
  assert.deepEqual(seen,[10,10]);
  assert.equal(entities.get(first,'position'),undefined);
  assert.throws(()=>entities.set(first,'health',1));
  entities.each('health',n=>seen.push(n));
  assert.deepEqual(seen,[10,10,12]);
});

test('不同象限相邻区块无冲突，移动、重复放置及删除不会留下重影',()=>{
  const index=new ChunkIndex(16);
  const ids=(x,y,r=0)=>{
    const result=[];
    index.visit({x,y},r,id=>result.push(id));
    return result.sort();
  };
  index.place(1,{x:-.1,y:0});
  index.place(2,{x:0,y:-1});
  index.place(3,{x:16,y:0});
  assert.deepEqual(ids(0,0),[]);
  assert.deepEqual(ids(0,0,1),[1,2]);
  index.place(2,{x:16,y:2});
  index.place(2,{x:17,y:2});
  assert.deepEqual(ids(16,0),[2,3]);
  index.remove(1);
  assert.deepEqual(ids(0,0,1e6),[2,3]);
  assert.throws(()=>index.place(1,{x:NaN,y:0}));
});

test('多个模拟不共享实体，原木与 Rapier 刚体同时增删和释放',()=>{
  const layout={trees:[{x:22,y:97,kind:'oak'}],bears:[]};
  const a=createSim(layout),b=createSim(layout);
  try{
    assert.equal(a.entities.count('tree'),1);
    a.entities.each('tree',(t,id)=>{
      assert.equal(t,a.state.trees[0]);
      assert.equal(a.entities.get(id,'position'),t);
    });
    const spawn=()=>a.physics.spawnRemoteLog({x:22,y:97,height:1});
    const log=spawn();
    assert.equal(a.entities.count('log'),1);
    a.entities.each('log',(l,id)=>assert.equal(a.entities.get(id,'rigidBody'),a.physics.getLogBody(l)));
    assert.equal(b.entities.count('log'),0);
    a.physics.removeLog(log);
    assert.equal(a.entities.count('log'),0);
    spawn();
    a.physics.reset();
    assert.equal(a.entities.count('rigidBody'),0);
    assert.equal(a.entities.count('player'),1);
  }finally{a.physics.reset();b.physics.reset()}
});

test('内容配置拒绝重复 ID、错误价格、成长时间和无效动作',()=>{
  assert.equal(readCatalog(trees,tools).byId[7].price,460);
  assert.throws(()=>readCatalog([...trees,trees[0]],tools),/trees.id/);
  for(const change of [{id:0},{price:1},{damage:-2},{stroke:{duration:1,contact:1,reach:.4}}]){
    const copy=structuredClone(tools);
    Object.assign(copy[2],change);
    assert.throws(()=>readCatalog(trees,copy),/配置无效/);
  }
  const copy=structuredClone(trees);
  copy[0].regrowthMinutes=[5,4];
  assert.throws(()=>readCatalog(copy,tools),/regrowth/);
});

test('树桩随原树实体再生，多个同帧到期的树桩都被释放',t=>{
  const sim=createSim({trees:[{kind:'oak',x:32,y:84},{kind:'birch',x:37,y:84}],bears:[]});
  const {entities,physics,state}=sim;
  t.after(()=>physics.reset());
  const ids=[];
  entities.each('tree',(_,id)=>ids.push(id));
  for(const tree of state.trees){
    physics.markTreeCut(tree);
    tree.regrowIn=.015;
  }
  assert.equal(entities.count('stump'),2);
  entities.each('stump',({tree,body},id)=>{
    assert.ok(body);
    assert.equal(tree,entities.get(id,'tree'));
  });
  physics.tick(.02);
  assert.equal(entities.count('stump'),0);
  assert.equal(entities.count('tree'),2);
  for(const tree of state.trees){
    assert.equal(entities.get(ids[tree.index],'tree'),tree);
    assert.ok(!tree.cut);
    physics.markTreeCut(tree);
  }
  assert.equal(entities.count('stump'),2);
  physics.reset();
  assert.equal(entities.count('stump'),0);
});

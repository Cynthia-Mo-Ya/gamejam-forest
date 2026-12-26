import {test} from 'node:test';
import assert from 'node:assert/strict';
import {viewReader,viewWriter} from '../packages/simulation/view-delta.ts';
import {soloTicks} from '../packages/simulation/solo-ticks.ts';
import {createSim} from '../packages/simulation/sim.js';
import {snapshot} from '../packages/persistence/solo-record.ts';
import {gameLayout} from '../packages/world/game-layout.ts';
import raw from '../design/layout.json' with {type:'json'};

function pair(t){
  const layout=gameLayout(raw);
  const a=createSim(layout),b=createSim(layout);
  const reader=viewReader(b.state);
  t.after(()=>{a.physics.reset();b.physics.reset()});
  const receive=delta=>reader.apply(structuredClone(delta));
  return {a,b,reader,receive};
}

test('线程快照保留镜头、人物、树桥和动物引用，静止时不传整张地图',t=>{
  const {a,b,receive}=pair(t);
  const writer=viewWriter(a.state),s=b.state;
  const bridge=b.layout.treeBridge,first=s.bears[0],trunk=s.trees[5];
  const wardrobe=s.characterFace={eyes:5};
  receive(writer.capture());
  assert.deepEqual(writer.capture(),{create:[],patch:[],drop:[]});
  for(let i=0;i<60;i++){
    a.step(1/60,{forward:1,look:.002});
    const delta=writer.capture();
    assert.equal(delta.patch.some(p=>p.id<0),false);
    receive(delta);
  }
  assert.equal(s.treeBridge,bridge);
  assert.equal(s.bears[0],first);
  assert.equal(s.trees[5],trunk);
  assert.equal(s.characterFace,wardrobe);
  assert.equal(s.riderYaw,a.state.riderYaw);
  assert.equal(first.x,a.state.bears[0].x);
  assert.deepEqual(snapshot(s,'map'),snapshot(a.state,'map'));
});

test('倒树、抬起、放下与再生共享原木身份，已移除的模型不会留在下一帧',t=>{
  const {a,b,reader,receive}=pair(t);
  const writer=viewWriter(a.state),s=b.state;
  const sync=()=>receive(writer.capture());
  sync();
  const tree=a.state.trees[5],view=s.trees[5];
  tree.hits=1;
  tree.marks.push({x:1,y:2,z:3,damage:1});
  sync();
  assert.deepEqual(view.marks,tree.marks);
  const dropped=a.physics.fell(tree);
  sync();
  const log=s.drops[0];
  assert.equal(view.fall.log,log);
  assert.equal(reader.id(log),writer.id(dropped));
  assert.equal(view.cut,true);
  for(let i=0;i<190;i++)a.step(1/60);
  sync();
  assert.equal(view.fall,null);
  assert.ok(a.physics.pick(dropped));
  sync();
  assert.equal(s.carrying,log);
  assert.deepEqual(snapshot(s,'slot'),snapshot(a.state,'slot'));
  a.physics.release();
  sync();
  assert.equal(s.drops[0],log);
  const id=writer.id(dropped);
  a.physics.removeLog(dropped);
  a.physics.regrowTree(tree);
  const delta=writer.capture();
  assert.ok(delta.drop.includes(id));
  receive(delta);
  assert.equal(view.cut,false);
  assert.deepEqual(view.marks,[]);
  assert.deepEqual(s.drops,[]);
  sync();
  tree.hits=1;
  tree.marks.push({x:1,y:1,z:1,damage:1});
  sync();
  assert.deepEqual(view.marks,tree.marks);
});

test('打开镜子会停止同批次多余输入，恢复时不会重放声音或旧原木事件',()=>{
  const cues=[],handled=[];
  const state={trees:[],bears:[],displayBeds:{},treeBridge:{},carrying:{id:1},tutorial:true};
  const sim={state,step(dt,c){state.openMirror=c.mirror;handled.push(c.woodLog);if(c.mirror)cues.push(['pop'])}};
  const ticks=soloTicks(sim,cues);
  const local=structuredClone(state),reader=viewReader(local);
  reader.apply(ticks.capture());
  const woodLog=reader.id(local.carrying);
  const run=(...inputs)=>ticks.run({type:'step',inputs,skipTutorial:true});
  const frames=run({mirror:true,woodLog},{woodLog});
  assert.equal(frames.length,1);
  assert.deepEqual(frames[0].cues,[['pop']]);
  assert.equal(handled[0],sim.state.carrying);
  assert.equal(state.tutorial,false);
  assert.deepEqual(run({woodLog}),[]);
  ticks.resume();
  state.carrying={id:2};
  assert.deepEqual(run({woodLog})[0].cues,[]);
  assert.equal(handled[1],undefined);
});

test('开发修改器在真正的模拟中结算，暂停期间同步结果且不推进时间',async t=>{
  const {editLocal}=await import('../packages/simulation/dev-commands.ts');
  const {a,b,receive}=pair(t);
  const worker=soloTicks(a,[]);
  receive(worker.capture());
  const tree=a.state.trees.find(tree=>!tree.protected),index=tree.index;
  const clock=b.state.dayTime;
  for(const invalid of [
    {action:'coins',value:1000000},{action:'coins',value:NaN},
    {action:'tree',value:0,index},{action:'tree',value:1,index:-1},
    {action:'tree',value:1,index:a.state.trees.findIndex(t=>t.protected)}
  ])assert.equal(editLocal(a,invalid),false);
  for(const command of [
    {action:'teleport',value:'A'},{action:'coins',value:9999},{action:'guard',value:true},
    {action:'unlock'},{action:'tree',index,value:1}
  ]){
    assert.ok(editLocal(a,command));
    receive(worker.capture());
  }
  assert.equal(b.state.dayTime,clock);
  assert.equal(b.state.coins,9999);
  assert.equal(b.state.devInvincible,true);
  assert.deepEqual(b.state.owned,a.state.owned);
  assert.equal(b.state.trees[index].hits,tree.wood.hp-1);
  for(const {delta} of worker.run({type:'step',inputs:[{forward:1},{forward:1}],skipTutorial:false}))receive(delta);
  assert.deepEqual([b.state.x,b.state.y],[a.state.x,a.state.y]);
  assert.equal(b.state.coins,9999);
});

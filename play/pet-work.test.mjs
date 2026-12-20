import test from 'node:test';
import assert from 'node:assert/strict';
import {createSim} from './sim.js';
import {nextHit} from './harvest.js';
import {petCatalog} from './pet-catalog.mjs';
import {createPetWork} from './pet-work.js';

const held={holding:true},start={strike:true,...held};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' ≠ '+b);
function clearing(pet,axe=1,kind='birch',options={}){
  const trees=[{kind,x:82,y:70,scale:1},{kind,x:85,y:70,scale:1}];
  const {state:s,step}=createSim({width:192,height:128,trees,bears:[],...options},undefined,()=>.8);
  Object.assign(s,{x:80,y:70,yaw:0,pet,axe});
  const run=(n,buttons={})=>{for(let i=0;i<n;i++)step(.01,buttons)};
  return {s,tree:s.trees[0],step,run};
}

test('剪刀和啄木鸟在 2.77 秒共同砍倒白桦，末击只扣余量，不自动换树',()=>{
  const {s,tree,step,run}=clearing('Woodpecker');
  step(.01,start);run(48,held);
  assert.equal(tree.hits,9);
  run(1,held);
  assert.equal(tree.hits,12);
  assert.equal(tree.marks.length,1);
  assert.equal(tree.marks[0].damage,3);
  assert.ok(s.chopNoiseActive,'伙伴补刀时保留玩家已触发的噪声条');
  run(226,held);
  assert.equal(tree.hits,48);
  run(1,held);
  assert.equal(tree.hits,50);
  assert.equal(s.drops.length,1);
  assert.equal(s.petWork,null);
  close(s.noise,1.08*(38*.85+12)/50);
  run(80,held);
  assert.equal(s.trees[1].hits,0);
});

test('工作伙伴使用动作命中帧，低帧率下仍逐击结算',()=>{
  for(const pet of petCatalog){
    for(const dt of [.01,1/60,.05,.12]){
      const {s,tree}=clearing(pet.id,0,'maple');
      s.heldTree=0;
      const hits=[];
      const work=createPetWork(s,(_,mark,power)=>{
        assert.equal(power,pet.damage);
        close(Math.hypot(mark.x,mark.z),tree.wood.radius);
        hits.push(s.petWork.elapsed);
      },()=>{});
      while(hits.length<pet.hits.length*2)work.tick(dt,held,tree);
      for(let i=0;i<hits.length;i++){
        const expected=pet.hits[i%pet.hits.length][0]+Math.floor(i/pet.hits.length)*pet.duration;
        assert.ok(hits[i]+1e-8>=expected&&hits[i]<expected+dt+1e-8,pet.name+' '+i);
      }
    }
  }
});

test('主动召回后持续按住不会重启，松开时中途取消待命中的下一啄',()=>{
  const {s,tree,step,run}=clearing('Woodpecker',0,'oak');
  step(.01,start);run(47,held);
  step(.01,{...held,pet:true});
  assert.equal(s.petWork,null);
  run(65,held);
  assert.equal(tree.hits,5);
  run(25);
  step(.01,start);run(47,held);
  assert.equal(s.petWork.index,0);
  run(10);
  assert.equal(s.petWork,null);
  assert.equal(tree.marks.length,0);
});

test('耄耋只给协作树双方降噪，停止协作时恢复正常噪声',()=>{
  const {s,tree,step,run}=clearing('Maodie',0,'oak');
  step(.01,start);run(73,held);
  assert.equal(tree.hits,20);
  close(s.noise,1.32*.75*20/100);
  close(nextHit(s,s.trees[1]).noise,1.32/100);
  close(nextHit(s,tree,16).noise,1.32*.75*16/100);
  run(1);
  assert.equal(s.petWork,null);
  close(nextHit(s,tree).noise,1.32/100);
});

test('小浣熊只独立收尾已砍一半的树，松手后继续作业，也可召回',()=>{
  const {s,tree,step,run}=clearing('Raccoon');
  step(.01,{pet:true,lock:0});
  assert.equal(s.petWork,null);
  step(.01,start);run(46,held);
  assert.equal(tree.hits,27);
  assert.equal(s.petWork.solo,true);
  run(65);
  assert.equal(tree.hits,45);
  step(.01,{pet:true});
  run(150);
  assert.equal(tree.hits,45);
  step(.01,{pet:true,lock:0});run(46);
  assert.ok(tree.cut);
  assert.equal(s.drops.length,1);
});

test('奶蛙独立伐木的警报落在作业树，回去装车的人不会泄露新位置',()=>{
  const {s,tree,step,run}=clearing('Naiwa',5,'maple',{
    bears:[{id:'Ranger1',kind:'ranger',name:'松针',x:60,y:39}]
  });
  step(.01,{pet:true,lock:0});
  s.x=73;
  run(153);
  close(s.noise,2.07*80/250);
  assert.equal(s.roars,0);
  run(100);
  assert.equal(s.roars,1);
  assert.deepEqual(s.bears[0].last,{x:tree.x,y:tree.y});
  assert.equal(s.petWork.index,tree.index);
});

test('奶蛙只砍指定的一棵，玩家同步离开装车，第七拳砍断红枫',()=>{
  const {s,tree,step,run}=clearing('Naiwa',5,'maple');
  step(.01,{pet:true,lock:0});
  run(52);
  assert.equal(tree.hits,0);
  s.x-=6;
  s.carrying={kind:'birch',basePrice:10};
  run(1);
  assert.equal(tree.hits,40);
  close(s.noise,2.07*40/250);
  run(599);
  assert.equal(tree.hits,240);
  run(1);
  assert.ok(tree.cut);
  assert.equal(s.petWork,null);
  assert.equal(s.carrying.kind,'birch');
  run(150);
  assert.equal(s.trees[1].hits,0);
  assert.equal(s.drops.length,1);
});

test('隔树不可派工，离开作业区、死亡回家、召回或树已倒均立即停止',()=>{
  const blocked=clearing('Naiwa');
  blocked.step(.01,{pet:true,lock:1});
  assert.equal(blocked.s.petWork,null);
  for(const action of ['leave','home','recall','cut']){
    const {s,tree,step,run}=clearing('Naiwa');
    step(.01,{pet:true,lock:0});
    assert.ok(s.petWork);
    if(action==='leave')s.x-=15;
    if(action==='cut')tree.cut=true;
    step(.01,{pet:action==='recall',reset:action==='home'});
    assert.equal(s.petWork,null);
    run(80);
    assert.equal(tree.hits,0,action);
  }
});

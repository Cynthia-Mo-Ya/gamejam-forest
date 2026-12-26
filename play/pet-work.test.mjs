import test from 'node:test';
import assert from 'node:assert/strict';
import {createSim} from '../packages/simulation/sim.ts';
import {nextHit} from '../packages/gameplay/harvest.ts';
import {petCatalog,petRadius} from '../packages/gameplay/pet-catalog.ts';
import {createPetWork} from '../packages/simulation/pet-work.ts';
import {trunkFrame} from '../packages/gameplay/trunk-frame.ts';

const held={holding:true},start={strike:true,...held};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' ≠ '+b);
function clearing(pet,axe=1,kind='birch',options={}){
  const trees=[{kind,x:82,y:70,scale:1},{kind,x:85,y:70,scale:1}];
  const {state:s,step,canWalk}=createSim({width:192,height:128,trees,bears:[],...options},undefined,()=>.8);
  Object.assign(s,{x:80,y:70,yaw:0,pet,axe});
  const run=(n,buttons={})=>{for(let i=0;i<n;i++)step(.01,buttons)};
  return {s,tree:s.trees[0],step,run,canWalk};
}

test('三只伙伴缩小后贴近树干，命中高度和左右落点等比变化，奶蛙保持原尺寸',()=>{
  for(const {id,surfaceZ,hits} of petCatalog){
    const size=1.46*(id==='Naiwa'?1:.85);
    for(const kind of ['birch','oak','pine','maple'])for(const scale of [.72,1,1.29]){
      const {s,tree,step,run,canWalk}=clearing(id,0,kind,{trees:[{kind,x:82,y:70,scale}]});
      step(.01,start);
      const job=s.petWork;
      assert.ok(job,id+' '+kind+' × '+scale);
      close(Math.hypot(job.x-tree.x,job.y-tree.y),tree.wood.radius*scale+surfaceZ*size);
      assert.ok(canWalk(job.x,job.y,petRadius(id)));
      if(id==='Raccoon'&&kind==='oak'&&scale===1.29)
        assert.ok(!canWalk(job.x,job.y),'伙伴的近身站位不应放宽玩家碰撞');
      const [time,side,height]=hits[0];
      run(Math.ceil(time*100)-1,held);
      const mark=tree.marks.at(-1),frame=trunkFrame(tree),angle=frame.angle+job.yaw;
      close(mark.y*frame.height,height*size);
      close((Math.sin(angle)*mark.x-Math.cos(angle)*mark.z)*scale,side*size);
    }
  }
});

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
      const hits=[];
      const work=createPetWork(s,(_,mark,power)=>{
        assert.equal(power,pet.damage);
        close(Math.hypot(mark.x,mark.z),tree.wood.radius);
        hits.push(s.petWork.elapsed);
      },()=>{});
      work.join(tree);
      for(let t=0;t<2*pet.duration&&hits.length<pet.hits.length*2;t+=dt){
        if(!t||Math.floor(t/.23)>Math.floor((t-dt)/.23))work.struck(tree);
        work.tick(dt,held,tree);
      }
      assert.equal(hits.length,pet.hits.length*2);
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

test('轻点或短按斧头砍中后四只伙伴各帮一下，自动走近后也生效，耐久和提示一致',()=>{
  for(const pet of petCatalog)for(const distance of [1,4])for(const hold of [0,7]){
    const {s,tree,step,run}=clearing(pet.id,2,'maple');
    s.x=tree.x-distance;
    s.tutorial=false;
    const hit={index:0,x:0,y:1.3,z:-.28};
    step(.01,{strike:true,holding:!!hold,lock:0,hit});
    if(distance===4)assert.equal(s.petWork,null,'走近过程中还不能砍');
    if(hold)run(hold,{holding:true,lock:0,hit});
    step(.01,{released:true});
    for(let n=0;n<100&&!tree.hits;n++)step(.01);
    assert.equal(tree.hits,9);
    assert.equal(s.petHit,null);
    run(80);
    const total=9+pet.damage;
    assert.equal(tree.hits,total,pet.name);
    assert.equal(s.petHit.damage,pet.damage);
    assert.ok(s.toast.includes((250-total)+'/250'));
    assert.equal(s.petWork,null,'单次轻点不能持续派工');
    run(180);
    assert.equal(s.petHit,null);
    assert.equal(tree.hits,total);
    assert.equal(s.trees[1].hits,0);
  }
});

test('连点同一棵树延续原动作，准星短暂偏移不会重置进度或换树',()=>{
  for(const pet of petCatalog)for(const taps of [true,false]){
    const {s,tree,step}=clearing(pet.id,2,'maple');
    s.x=81;
    const hit={index:0,x:0,y:1.3,z:-.28};
    let job;
    for(let i=0;i<150;i++){
      const holding=!taps||i%30<6;
      const aimed=i%23!==22;
      step(.01,{strike:taps?i%30===0:i===0,holding,released:taps&&i%30===6,
        lock:aimed?0:1,hit:holding&&aimed?hit:null});
      job??=s.petWork;
      assert.equal(s.petWork,job,pet.name+' 第 '+i+' 帧');
    }
    close(job.elapsed,1.5);
    assert.equal(job.damage,pet.damage*pet.hits.length);
    assert.equal(s.trees[1].hits,0);
  }
});

test('锯的协作跟随实际锯切目标，松手即停，短按未起锯不派工',()=>{
  for(const axe of [3,4,7]){
    const {s,tree,step,run}=clearing('Woodpecker',axe,'maple');
    s.x=81;
    step(.01,start);
    run(8,held);
    run(90);
    assert.equal(tree.hits,0);
    assert.equal(s.petWork,null);
    step(.01,start);
    run(20,held);
    run(50,{holding:true,lock:1,hit:null});
    assert.equal(s.petWork.index,0);
    assert.equal(s.petWork.damage,3);
    assert.equal(s.trees[1].hits,0);
    step(.01,{released:true});
    assert.equal(s.petWork,null);
    const before=tree.hits;
    run(120);
    assert.equal(tree.hits,before);
  }
});

test('点按后召回、闪避或砍空不会补刀，一击砍倒不虚报伙伴伤害',()=>{
  for(const controls of [{pet:true},{dodge:true},{cancel:true}]){
    const {s,tree,step,run}=clearing('Naiwa',0,'maple');
    step(.01,{strike:true});
    assert.ok(s.petWork);
    step(.01,controls);
    run(80);
    assert.equal(tree.hits,1);
    assert.equal(s.petWork,null);
    assert.equal(s.petHit,null);
  }
  const {s,tree,step,run}=clearing('Naiwa',6);
  step(.01,{strike:true,hit:null});
  run(80);
  assert.equal(tree.hits,0);
  step(.01,{strike:true});
  run(80);
  assert.equal(tree.hits,50);
  assert.equal(s.petHit,null);
  assert.equal(s.petWork,null);
});

test('开工按宠物所在侧选位，同侧有树挡路也不穿过玩家，停手后不强制换边',()=>{
  for(const {id,damage} of petCatalog)for(const sign of [1,-1])for(const blocked of [false,true]){
    const trees=[{x:82,y:70,kind:'maple',scale:1}];
    if(blocked)trees.push({x:82.05,y:70+sign*1.17,kind:'pine',scale:1});
    const {s,step,canWalk}=clearing(id,2,'maple',{trees});
    Object.assign(s,{x:80.88,yaw:sign>0?0:Math.PI});
    step(.01);
    // Turn toward the same tree from either starting side.
    s.yaw=0;
    let last={...s.petPose};
    assert.ok(sign*(last.y-s.y)>.8);
    for(let i=0;i<150;i++){
      step(.01,{strike:i===0,lock:0});
      const p=s.petPose;
      assert.ok(sign*(p.y-s.y)>.5,id+' 换边');
      assert.ok(Math.hypot(p.x-s.x,p.y-s.y)>.68,id+' 穿过玩家');
      assert.ok(Math.hypot(p.x-last.x,p.y-last.y)<.1,id+' 位移突变');
      const angle=p.yaw-last.yaw;
      assert.ok(Math.abs(Math.atan2(Math.sin(angle),Math.cos(angle)))<.141,id+' 转向突变');
      assert.ok(canWalk(p.x,p.y,petRadius(id)));
      last={...p};
    }
    assert.equal(s.petWork,null);
    assert.equal(s.petHit.damage,damage);
  }
});

test('远处派工要跑到树下才会打中，半路召回从当前位置返回',()=>{
  for(const recall of [false,true]){
    const {s,step,tree}=clearing('Naiwa',0,'maple');
    s.x=77;
    step(.01);
    let last={...s.petPose},job;
    for(let i=0;i<150;i++){
      step(.01,{lock:0,pet:!i||recall&&i===32});
      job??=s.petWork;
      const p=s.petPose;
      assert.ok(Math.hypot(p.x-last.x,p.y-last.y)<=.12001);
      if(i<53)assert.equal(tree.hits,0);
      if(tree.hits){
        close(p.x,job.x);close(p.y,job.y);
        break;
      }
      last={...p};
    }
    assert.equal(tree.hits,recall?0:40);
    if(recall)assert.ok(Math.hypot(s.x-last.x,s.y-last.y)<1.32);
  }
});

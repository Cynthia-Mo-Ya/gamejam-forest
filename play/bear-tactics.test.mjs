import test from 'node:test';
import assert from 'node:assert/strict';
import {createPursuit} from '../packages/simulation/pursuit.ts';
import {bearProfiles} from '../packages/gameplay/bear-gait.ts';
import {blocksBarrier,rearPoint} from '../packages/gameplay/bear-tactics.ts';
import {gates} from '../packages/gameplay/tailgate.ts';
import {loadValleyLayout} from './test-layout.mjs';
import {createSim} from '../packages/simulation/sim.ts';
import {collisionMap} from '../packages/physics/collision.ts';
import {freight} from '../packages/gameplay/routes.ts';

const layout=await loadValleyLayout();

function trial(kind='ranger',blocked=()=>false,others=[]){
  const bears=[kind,...others].map((name,i)=>({id:name,name,kind:name,homeX:55+i,homeY:35}));
  const s={x:80,y:70,yaw:0,hp:100,roars:1,bears,trees:[],drops:[],cargo:[],trips:0};
  const calls=[];
  const p=createPursuit(s,blocked,()=>{},()=>{s.caught=true},pos=>pos.x>270,name=>calls.push(name),layout);
  const b=bears[0];
  Object.assign(b,{visible:true,chasing:true,x:68,y:70});
  const tick=(n=1,dt=.05)=>{for(let i=0;i<n;i++){p.tick(dt);p.status()}};
  return {b,s,p,calls,tick};
}

test('四种熊在 20 和 60 Hz 下都能用第一次前顶打中原地站立的玩家',()=>{
  for(const kind of Object.keys(bearProfiles))for(const hz of [20,60]){
    const {b,s,tick}=trial(kind);
    for(let i=0;i<hz*3&&s.hp===100;i++)tick(1,1/hz);
    assert.equal(s.hp,74,kind+' @ '+hz);
    assert.equal(s.snorts,1);
    assert.equal(s.invulnerable,1.5);
    assert.equal(b.attack,'bow');
  }
});

test('前顶一低头就锁定方向，横移出冲撞路线能躲开',()=>{
  const {b,s,tick}=trial();
  b.x=s.x-2.92;
  tick(2);
  assert.ok(b.windup<.35&&b.windup>0);
  s.y+=3;
  tick(10);
  assert.equal(s.hp,100);
  assert.equal(b.misses,1);
});

test('直扑锁定后撞树僵直，绊倒在木头上时也不会连续被同一根木头绊倒',()=>{
  let wall=false;
  const {b,s,tick}=trial('brush',x=>wall&&Math.abs(x-77)<.17);
  s.running=true;
  b.x=73;
  for(let i=0;i<15&&!b.rush;i++)tick();
  assert.equal(b.attack,'charge');
  assert.ok(b.rush>0);
  wall=true;
  for(let i=0;i<8&&!b.stun;i++)tick();
  assert.ok(b.stun>1.4&&s.hp===100&&b.x>76.5&&b.x<77);
  wall=false;
  const log={x:b.x,y:b.y,axis:{x:0,y:0,z:1},radius:.24};
  s.drops.push(log);
  for(let i=0;i<32&&!b.tripped.has(log);i++)tick();
  assert.ok(b.stun>2.8&&b.tripped.has(log));
  tick(62);
  assert.equal(b.stun,0);
});

test('抛木打断蓄力和奔扑，晕眩后不被同一根落木绊倒，也不计裂心',()=>{
  for(const phase of ['windup','rush']){
    const {b,s,p,calls,tick}=trial();
    const log={x:b.x,y:b.y,radius:.24,axis:{x:1,y:0,z:0},inFlight:true};
    s.drops.push(log);
    Object.assign(b,{attack:'charge',[phase]:.25,pouncing:true,walking:true,
      sprint:1,heartDamage:2,heartStage:1,resist:1,cargoChase:true});
    assert.ok(p.hitWithLog(b,log));
    assert.deepEqual([b.attack,b.windup,b.rush,b.walking,b.pouncing,b.sprint],['',0,0,false,false,0]);
    assert.deepEqual([b.stun,b.denimHit,b.denimTime,b.denimDuration],[2.5,'log',2.5,2.5]);
    assert.deepEqual([b.heartDamage,b.heartStage,b.resist,b.cargoChase],[2,1,1,false]);
    assert.ok(b.tripped.has(log));
    log.inFlight=false;
    tick(49);
    assert.ok(b.stun>0&&b.chasing&&!b.walking);
    assert.deepEqual([b.x,b.y],[log.x,log.y]);
    tick(3);
    assert.ok(!b.stun&&b.walking);
    assert.deepEqual(calls,['bearHit']);
  }
});

test('抛木命中巡逻熊后，醒来追扔木头的队友，隐藏的熊不会被砸中',()=>{
  const {b,s,p,tick}=trial();
  const source={x:58,y:70,playerId:'guest'};
  s.remotePeers=new Map([[source.playerId,{target:source}]]);
  b.chasing=false;b.visible=false;
  assert.equal(p.hitWithLog(b,{},source),false);
  assert.equal(b.stun,0);
  b.visible=true;
  assert.ok(p.hitWithLog(b,{},source));
  assert.equal(b.targetId,source.playerId);
  assert.deepEqual(b.last,{x:58,y:70});
  tick(52);
  assert.ok(!s.chase&&b.chasing&&b.x<68);
});

test('飞过、扛着或藏在地面下的原木不会触发地面绊倒',()=>{
  for(const pose of [{inFlight:true},{carrierId:'guest'},{height:-50},{height:3}]){
    const {b,s,tick}=trial();
    const log={x:b.x,y:b.y,radius:.24,axis:{x:1,y:0,z:0},...pose};
    s.drops.push(log);
    tick();
    assert.ok(!b.stun&&!b.tripped.has(log));
  }
});

test('同一只熊三秒内不再受控，第二次相遇会直立一次，重扑扣 55 点生命',()=>{
  const {b,s,tick,p}=trial();
  b.x=77.6;
  assert.ok(p.repel(b,0,.95));
  assert.ok(!p.launch(b,2));
  tick(20);
  assert.ok(b.rise>1&&b.rage);
  assert.ok(!p.repel(b,2,1));
  tick(52);
  assert.equal(s.hp,45);
  assert.equal(b.heavies,1);
  s.dodge=1;
  for(let i=0;i<55&&b.heavies<2;i++)tick();
  assert.ok(!b.rage&&b.raged);
  assert.equal(b.stun,1.5);
  assert.equal(b.heavies,2);
  assert.equal(b.bumps,1);
  assert.ok(b.chasing);
});

test('第一场不暴走，失去视线后搜最后位置，静音期能被响指打破',()=>{
  let hidden=false;
  const {b,s,tick,p}=trial('ranger',()=>hidden,['heavy']);
  b.tutorial=true;b.bumps=1;
  tick(3);assert.ok(!b.rage);
  const last={...b.last};
  hidden=true;s.y+=5;
  tick(50);
  assert.deepEqual(b.last,last);
  assert.ok(!s.chase);
  hidden=false;
  assert.ok(!p.alarm(false,last));
  assert.ok(p.alarm(false,last,{snap:true,total:4}));
  assert.equal(s.bears.filter(o=>o.chasing).length,1);
});

test('近场感知按树与熊的实际位置判断，最多两只追击，商店和交货区受保护',()=>{
  const {s,p,tick}=trial('ranger',()=>false,['heavy','brush']);
  p.reset();
  const [first,second,third]=s.bears;
  Object.assign(first,{x:69.9,y:70});
  assert.equal(p.nearby(s),false);
  first.x=70;
  assert.equal(p.nearby(s),true);
  assert.ok(p.alarm(false,s,{nearby:true}));
  assert.equal(first.x,70);
  Object.assign(second,{x:75,y:70});
  assert.ok(p.alarm(false,s,{nearby:true}));
  Object.assign(third,{x:78,y:70});
  assert.ok(!p.alarm(false,s,{nearby:true}));
  assert.deepEqual(s.bears.filter(b=>b.chasing),[first,second]);
  s.x=272;tick();
  assert.ok(!s.chase&&s.bears.every(b=>b.visible));
  first.x=268;
  assert.equal(p.nearby(s),false);
  assert.ok(!p.alarm(false,s,{nearby:true}));
});

test('真实地形上先绕过木屋围栏或上桥，再到远处树前，抵达交货区后按原路走回',()=>{
  for(const [x,y] of [[12,122],[251,162]]){
    const s=createSim(layout).state;
    const {bearBlocked}=collisionMap(layout,s.trees,s);
    const p=createPursuit(s,bearBlocked,()=>{},()=>{},freight(layout).safe,undefined,layout);
    const gap=t=>Math.hypot(t.x-x,t.y-y);
    const tree=s.trees.reduce((a,b)=>gap(a)<gap(b)?a:b);
    Object.assign(s,{x:tree.x+1.8,y:tree.y});
    assert.ok(!bearBlocked(s.x,s.y)&&p.alarm(false,tree));
    const b=s.bears.find(o=>o.chasing);
    const advance=()=>{
      const {x,y}=b;
      p.tick(.05);
      assert.ok(b.visible&&!bearBlocked(b.x,b.y));
      assert.ok(Math.hypot(b.x-x,b.y-y)<.54);
    };
    for(let i=0;i<900&&!b.windup;i++)advance();
    assert.ok(b.windup>0);
    Object.assign(s,{x:layout.nodes.T.x,y:layout.nodes.T.y});
    advance();
    assert.ok(!b.chasing&&b.retreat);
    for(let i=0;i<1600&&b.retreat;i++)advance();
    assert.ok(Math.hypot(b.x-b.homeX,b.y-b.homeY)<.7);
  }
});

test('松针观察同树两圈才反绕，脚步停顿后守住预测出口',()=>{
  const {b,s,tick}=trial();
  b.cooldown=50;
  s.trees.push({x:80,y:70,index:0});
  for(let i=0;i<=122&&!b.plan;i++){
    s.x=80+Math.cos(i*.107)*2;s.y=70+Math.sin(i*.107)*2;
    tick();
    if(i<115)assert.equal(b.tool,'');
  }
  assert.equal(b.tool,'club');
  assert.equal(b.plan.kind,'circle');
  const target={...b.plan.target};
  assert.ok(b.probe>0);
  s.x+=4;tick(2);
  assert.deepEqual(b.plan.target,target);
});

test('苔球看到两次搬运，持树枝守住记忆中的车尾，远处砍树声可以把它引开',()=>{
  const {b,s,p,tick}=trial('brush');
  b.cooldown=50;
  s.truck={x:89,y:70,yaw:0,ride:5,speed:0};
  for(let i=0;i<2;i++){
    s.carrying={};s.x=78;tick(4);
    s.x=82;tick(4);
    s.carrying=null;tick(4);
    if(!i)assert.ok(!b.plan);
  }
  assert.equal(b.tool,'branch');
  assert.equal(b.plan.kind,'guard');
  const saved=rearPoint(s.truck,gates,1.8);
  s.truck.x+=20;
  assert.deepEqual(b.plan.target,saved);
  assert.equal(p.alarm(false,{x:65,y:67}),false);
  assert.equal(b.plan,null);
  assert.deepEqual(b.last,{x:65,y:67});
  s.trips=3;tick();
  assert.equal(b.tool,'');
});

test('岩背见过滚动的木头才动钩，瞄准弯折半挂的尾门，一次只碰木头',()=>{
  const {b,s,tick,calls}=trial('heavy');
  Object.assign(s,{driving:true,truck:{ride:6,x:80,y:70,yaw:.25,bend:.25,speed:8}});
  const rear=rearPoint(s.truck,gates);
  b.x=rear.x-2.1;
  const log={loose:false};
  s.cargo.push(log);
  const hits=[];
  s.strikeCargo=(bear,kind)=>{hits.push([bear.id,kind]);return true};
  b.cooldown=.5;tick(2);
  assert.equal(b.tool,'');
  log.loose=true;
  tick(17);
  assert.equal(b.tool,'hook');
  assert.equal(b.toolAction,'sweep');
  assert.equal(b.attack,'cargo');
  assert.ok(!hits.length);
  tick(22);
  assert.deepEqual(hits,[['heavy','cargo']]);
  assert.equal(calls.filter(c=>c==='scrape').length,2);
  assert.ok(s.hp===100&&s.cargo[0]===log&&s.truck.speed===8);
});

test('同一渡口需要分趟目击，必须亲自到拦截点才会升级木耙',()=>{
  const {b,s,p,tick}=trial('river');
  const {x,y}=layout.nodes.U;
  Object.assign(s,{x:x-4,y,driving:true,cargo:[{}],truck:{x:x-4,y,yaw:0,speed:5,ride:5}});
  b.x=x-9;b.y=y;b.cooldown=100;
  tick(10);
  assert.equal(b.memory.crossings.length,1);
  assert.equal(b.memory.skills.shortcut,undefined);
  s.trips++;tick(4);
  assert.equal(b.memory.skills.shortcut,1);
  assert.equal(b.tool,'');
  p.reset();s.trips++;
  Object.assign(s,{x:x-69,y});Object.assign(s.truck,{x:s.x,y:s.y});
  assert.ok(p.alarm(true));
  for(let i=0;i<320&&!b.memory.intercept;i++)tick();
  assert.equal(b.memory.intercept,'U');
  assert.equal(b.tool,'');
  for(let i=0;i<110&&s.x<x-4;i++){
    s.x+=.62;s.truck.x=s.x;tick();
  }
  assert.equal(b.tool,'rake');
});

for(const [type,action,label] of [['log','drag','枯木'],['rock','push','滚石']]){
test('北石桥的'+label+'从路肩向内移动，历时至少三秒，留出半挂能走的另一半',()=>{
  for(const [from,to] of [['N','U']]){
    const sounds=[];
    let time=0;
    const sim=createSim({...layout,loanTruck:true},(event,detail)=>sounds.push({event,detail,time})),s=sim.state;
    const b=s.bears.find(o=>o.kind==='river');
    const {x,y}=layout.nodes[from];
    Object.assign(s,{x,y,roars:3,alerted:true,cargo:[{}]});
    Object.assign(s.truck,{x,y,yaw:0});
    Object.assign(b.memory.skills,{shortcut:0,rake:0});
    b.memory.bridge=to;
    b.memory.barricades=type==='rock'?1:0;
    const w=s.bearBarriers.find(p=>p.bridge===to&&p.type===type);
    const laneY=layout.nodes[to].y;
    assert.ok(!blocksBarrier(s,w.x,laneY,1.5));
    sim.step(.05,{board:true});
    // This tactic is tested in place. The separate delivery tests cover the
    // directional start condition, while the river ranger needs an active
    // outbound encounter before it can prepare a roadside obstruction.
    s.deliveryChase=true;
    let dragging=0;
    for(let i=0;i<400&&w.progress<1;i++){
      const old={x:b.x,y:b.y};
      time+=.05;sim.step(.05);
      if(b.toolAction===action){
        assert.ok(Math.hypot(b.x-old.x,b.y-old.y)<.6);
        assert.ok(b.tool==='rake'&&w.owner===b.id);
        dragging+=.05;
      }
    }
    assert.ok(dragging>=3,to+' '+dragging);
    assert.equal(w.progress,1);
    const contacts=sounds.filter(a=>a.event===(type==='rock'?'rollStone':'dragTimber'));
    assert.equal(contacts.length,type==='rock'?15:11);
    assert.ok(contacts[0].time-sounds.find(a=>a.event==='windup').time>=3);
    assert.equal(contacts.at(-1).detail.progress,1);
    assert.ok(blocksBarrier(s,w.x,laneY+2,1.4));
    assert.ok(!blocksBarrier(s,w.x,laneY-2.7,1.4));
    s.truck.ride=6;
    assert.ok(!sim.canWalk(w.x,laneY+2));
    assert.ok(sim.canWalk(w.x,laneY-2.7));
    for(let i=0;i<250;i++)sim.step(.05);
    assert.equal(w.progress,0);
  }
});

}

test('响指惊动一只熊，目击重车逃脱后下一趟一吼一应，重招不重叠',()=>{
  const {b,s,p,tick}=trial('ranger',()=>false,['heavy','river']);
  b.x=75;
  p.alarm(false,s,{snap:true,total:5});
  tick();assert.equal(b.memory.felling,0);
  Object.assign(s,{x:272,driving:true,cargo:[{},{},{}],truck:{speed:8}});
  b.x=264;tick();
  assert.equal(b.memory.skills.pair,0);
  const beforeReset={x:b.x,y:b.y};
  s.trips++;p.reset();
  assert.deepEqual({x:b.x,y:b.y},beforeReset,'交货重置不能把熊从山脚瞬移回巢');
  tick(960);
  assert.ok(Math.hypot(b.x-b.homeX,b.y-b.homeY)<10);
  Object.assign(s,{x:80,y:70,driving:false});
  assert.ok(p.alarm());
  tick(2);assert.equal(s.bears.filter(o=>o.chasing).length,1);
  tick(50);assert.equal(s.bears.filter(o=>o.chasing).length,2);
  for(const o of s.bears.filter(o=>o.chasing))Object.assign(o,{x:78,y:70,misses:2,plan:null,probe:0,howl:0});
  tick();
  assert.equal(s.bears.filter(o=>o.rise>0).length,1);
});

test('宠物的砍伐声只给出声源，隔墙不能跟踪玩家或无条件召来第二只熊',()=>{
  const {s,p,tick}=trial('ranger',(x,y)=>x>95&&x<97,['brush','river']);
  p.reset();
  s.x=101;s.y=74;s.yaw=Math.PI;
  assert.ok(p.alarm(false,{x:66,y:70}));
  const b=s.bears.find(o=>o.chasing);
  const next={x:71,y:65};
  assert.ok(!p.alarm(false,next));
  assert.equal(s.bears.filter(o=>o.chasing).length,1);
  s.x=114;
  next.x=50;
  tick(31);
  assert.deepEqual(b.last,{x:71,y:65});
});


test('直扑预警分两次刨地，第二次锁向，途中被顶开会取消后半声',()=>{
  for(const interrupted of [true,false]){
    const {b,s,tick,calls,p}=trial();
    s.running=true;b.x=73;
    tick(4);
    assert.equal(calls.filter(k=>k==='scrape').length,1);
    if(interrupted)p.repel(b,3,.95);
    tick(10);
    assert.equal(calls.filter(k=>k==='scrape').length,interrupted?1:2);
  }
});

test('松针只检查玩家附近的树，等距时沿用地图顺序并排除树桩',()=>{
  const {s,b,tick}=trial();
  const first={x:80,y:71,index:7,cut:false},second={x:80,y:69,index:9,cut:false};
  let requests=0;
  s.nearbyTrees=function(range){
    requests++;
    assert.equal(this,s);
    assert.equal(range,3.9);
    return [{x:80,y:70,index:0,cut:true},first,second];
  };
  Object.defineProperty(s,'trees',{get(){assert.fail('不应遍历整张地图')}});
  tick(2);
  assert.equal(requests,1);
  assert.equal(b.around.tree,first);
  first.cut=true;
  tick(3);
  assert.equal(requests,2);
  assert.equal(b.around.tree,second);
});

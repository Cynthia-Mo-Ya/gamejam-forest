import test from "node:test";
import assert from "node:assert/strict";
import {createSim} from "../packages/simulation/sim.ts";
import {equipped,fellingPreview,nextHit} from "../packages/gameplay/harvest.ts";
import {objective} from "../packages/gameplay/guidance.ts";
import {loadValleyLayout} from "./test-layout.mjs";

const layout=await loadValleyLayout();
const held={holdStrike:true},start={strike:true,...held};
function stand(axe=2,kind="birch",options={},random=()=>.99){
  const events=[];
  const sim=createSim({...layout,trees:[{x:82,y:70,kind}],...options},
    (event,details)=>events.push({event,details}),random);
  Object.assign(sim.state,{x:80,y:70,yaw:0,axe});
  sim.step(.01);
  return {...sim,s:sim.state,events};
}
function wait(sim,frames,buttons={}){
  for(let i=0;i<frames;i++)sim.step(.01,buttons);
}
function tap(sim){
  sim.step(.01,{strike:true});
  wait(sim,Math.round(equipped(sim.s).cycle*100)-1);
}
function close(actual,expected){
  assert.ok(Math.abs(actual-expected)<1e-8,actual+" ≠ "+expected);
}

test("蓄力每次只准备一棵，跳过已倒和受保护的树，收手或换目标时释放暂存",()=>{
  const sim=stand(2,"birch",{bears:[],tutorial:false}),s=sim.s;
  const calls=[];
  const advance=fellingPreview(tree=>calls.push(tree.index),()=>calls.push("clear"));
  sim.step(.01,{strike:true,lock:0});
  advance(s);
  assert.deepEqual(calls,[]);
  wait(sim,55);
  s.axe=6;
  sim.step(.01,{strike:true,lock:0});
  advance(s);advance(s);
  assert.deepEqual(calls,[0]);
  assert.ok(!s.trees[0].cut&&!s.drops.length);
  advance(null);
  const targets=[{index:3},{index:4},{index:6,protected:true},{index:5}];
  const state={pendingSnap:targets};
  advance(state);
  assert.deepEqual(calls,[0,"clear",3]);
  targets[1].cut=true;
  advance(state);advance(state);
  assert.deepEqual(calls,[0,"clear",3,5]);
  state.pendingSnap=null;
  advance(state);advance(state);
  assert.deepEqual(calls,[0,"clear",3,5,"clear"]);
});

test("地图抬高或埋低树根时，蓄力预制的碰撞体和直接伐倒都从实际树桩顶部起落",()=>{
  function startHeight(rootOffset,preview){
    const {s,physics,step}=stand(6,"birch",{trees:[{x:82,y:70,kind:"birch",rootOffset}],bears:[],tutorial:false});
    try{
      if(preview){
        step(1/60,{snap:true});
        assert.equal(s.pendingSnap[0],s.trees[0]);
        assert.equal(s.drops.length,0);
      }
      return physics.fell(s.trees[0]).height;
    }finally{physics.reset()}
  }
  const flat=startHeight(0,false);
  for(const offset of [-.16,.1]){
    close(startHeight(offset,false),flat+offset);
    close(startHeight(offset,true),flat+offset);
  }
});

test("提前准备的地面和展车不提前生成原木，不改变响指命中帧和碰撞轨迹",()=>{
  function capture(warm){
    const sim=createSim({...layout,tutorial:false,bears:[]},()=>{},()=>.5);
    const {state:s,physics}=sim;
    Object.assign(s,{x:104,y:54,axe:6});
    if(warm){physics.prepare();physics.prepare()}
    const trajectory=[];
    try{
      for(let i=0;i<110;i++){
        // Omit the preview only, without changing the real target list.
        if(!warm&&i===0)Object.defineProperty(s,'pendingSnap',{value:null});
        sim.step(1/60,i===0?{snap:true}:{});
        if(i<14)assert.equal(s.drops.length,0);
        if(i===14)assert.equal(s.drops.length,12);
        trajectory.push(s.drops.map(d=>[d.x,d.y,d.height,...d.rotation,d.falling]));
      }
      return trajectory;
    }finally{physics.reset()}
  }
  assert.deepEqual(capture(true),capture(false));
});

test("伐木提示保留操作和锁定树种，只在耐久提示中显示进度",()=>{
  const sim=stand(0,"birch",{bears:[],tutorial:false}),{s}=sim;
  assert.equal(s.hint,"左键 出拳");
  for(let i=0;i<3;i++)tap(sim);
  sim.step(.01,{lock:0});
  assert.equal(s.hint,"已锁定白桦 · 左键 出拳");
  assert.equal(s.toast,"白桦 · 耐久 47/50");
});

test("空手和七种工具按实际接触帧扣耐久、出声并累计噪声，白桦倒地后需手动拾取",()=>{
  // 100 Hz。锯的首击包含长按起锯，拳头、剪刀按下即命中。
  // 工具编号、伤害、首击帧、后续间隔帧。
  for(const [axe,damage,first,cycle,noise] of [
    [0,1,1,23,1],[1,3,1,23,.85],[2,9,19,44,1],[3,15,32,42,.7],
    [7,20,31,38,1],[4,32,33,42,1.25],[5,52,15,35,1.1],[6,65,16,36,1.1]
  ]){
    const sim=stand(axe,"birch",{bears:[]}),{s,events}=sim;
    const tree=s.trees[0],count=Math.ceil(50/damage);
    assert.equal(s.prediction.remaining,count);
    assert.equal(s.chopNoiseActive,false);
    for(let frame=1;frame<=first+(count-1)*cycle;frame++){
      sim.step(.01,frame===1?start:held);
      const hits=frame<first?0:1+Math.floor((frame-first)/cycle);
      const total=Math.min(50,hits*damage);
      assert.equal(s.contactId,hits,equipped(s).name+" 第 "+frame+" 帧");
      assert.equal(events.filter(e=>e.event==="chop").length,hits);
      assert.equal(tree.hits,total);
      assert.equal(tree.cut,total===50);
      assert.equal(s.chopNoiseActive,hits>0);
      close(s.noise,Math.min(1,1.08*total/50*noise));
    }
    const chops=events.filter(e=>e.event==="chop");
    assert.equal(chops.length,count);
    chops.forEach(({details},i)=>assert.deepEqual(details,{tool:axe,kind:"birch",last:i===count-1}));
    assert.equal(s.carrying,null);
    assert.equal(s.drops.length,1);
    const log=s.drops[0];
    assert.ok(log.falling);
    wait(sim,250);
    assert.equal(log.falling,false);
    assert.equal(s.drops[0],log);
    assert.equal(s.carrying,null);
  }
});

test('砍树噪声标记只在本人实际碰到树皮后出现，冷却、响指和重生都会清掉',()=>{
  const sim=stand(2,'birch',{bears:[]}),{s}=sim;
  // 预瞄和斧头尚未到接触帧时不能点亮。
  sim.step(.01,{strike:true,holdStrike:true});
  wait(sim,17,{holdStrike:true});
  assert.equal(s.chopNoiseActive,false);
  sim.step(.01,{holdStrike:true});
  assert.equal(s.chopNoiseActive,true);
  wait(sim,600);
  assert.equal(s.noise,0);
  assert.equal(s.chopNoiseActive,false);

  const snap=stand(6,'birch',{bears:[]}),snapState=snap.s;
  snapState.chopNoiseActive=true;
  snap.step(.01,{snap:true});
  wait(snap,60);
  assert.equal(snapState.noise,1);
  assert.equal(snapState.chopNoiseActive,false);

  const helper=stand(0,'birch',{bears:[]}),helperState=helper.s;
  helperState.pet='Naiwa';
  helper.step(.01,{pet:true});
  wait(helper,200);
  assert.ok(helperState.trees[0].hits>0);
  assert.equal(helperState.chopNoiseActive,false);

  const bear=stand(1,'birch',{bears:[{x:81.2,y:70}]}),bearState=bear.s;
  bearState.trees[0].cut=true;
  Object.assign(bearState.bears[0],{visible:true,chasing:true});
  bear.step(.01,{strike:true,bearIndex:0});
  assert.equal(bearState.chopNoiseActive,false);

  s.chopNoiseActive=true;
  sim.homeReset();
  assert.equal(s.chopNoiseActive,false);
});

test('快速点按缩短回程，每次只命中一次，工具仍在碰到树皮时结算',()=>{
  // At 100 Hz each entry lists the first contact, then the tap interval.
  for(const [axe,first,interval,damage] of [[0,1,10,1],[1,1,12,3],[2,19,28,9],[5,15,22,52],[6,16,23,65]]){
    const sim=stand(axe,'maple',{bears:[]}),{s}=sim;
    assert.equal(equipped(s).tapInterval,interval/100);
    const count=axe===0?10:3;
    for(let i=0;i<count*interval;i++){
      sim.step(.01,{strike:i%interval===0,lock:0});
      const hits=i+1<first?0:1+Math.floor((i+1-first)/interval);
      assert.equal(s.trees[0].hits,hits*damage,equipped(s).name+' frame '+i);
      if(!axe)assert.equal(s.punchSide,hits%2?1:-1);
    }
    wait(sim,50);
    assert.equal(s.contactId,count);
    assert.equal(s.swing,0);
  }
});

test('同一棵树只暂存下一击，换目标、移动、切工具、闪避或打开地图都不会补砍',()=>{
  for(const action of ['stay','turn','move','change','dodge','map','cancel','felled']){
    const sim=stand(0,'birch',{bears:[]}),{s}=sim;
    sim.step(.01,{strike:true,lock:0});
    wait(sim,4);
    for(let n=0;n<3;n++)sim.step(.01,{strike:true,lock:0});
    assert.equal(s.contactId,1);
    if(action==='change')s.axe=1;
    if(action==='felled')s.trees[0].cut=true;
    sim.step(.01,({turn:{lock:-1},move:{right:1},dodge:{dodge:true},map:{map:true},cancel:{cancel:true}})[action]);
    if(action==='map')sim.step(.01,{map:true});
    wait(sim,50,{lock:0});
    assert.equal(s.contactId,action==='stay'?2:1,action);
  }
});

test('两次按下之间的松开落在同一帧也能接拳，松手后不会继续自动出拳',()=>{
  const sim=stand(0,'birch',{bears:[]});
  sim.step(.01,start);wait(sim,9,held);
  sim.step(.01,{...start,released:true});
  assert.equal(sim.s.contactId,2);
  wait(sim,50);
  assert.equal(sim.s.contactId,2);
});

test("白桦四斧后黄区预告，松手等待降噪能保留断口并安静砍倒",()=>{
  const sim=stand(),{s}=sim;
  for(let i=0;i<4;i++)tap(sim);
  close(s.noise,.7776);
  close(s.prediction.level,.972);
  assert.match(s.hint,/停手/);
  wait(sim,70);
  close(s.noise,.7776); // 距上次接触不足 1.05 秒
  wait(sim,220);
  assert.ok(s.prediction.level<.6);
  assert.equal(s.trees[0].hits,36);
  assert.equal(s.prediction.remaining,2);
  tap(sim);tap(sim);
  assert.ok(s.trees[0].cut&&!s.alerted&&!s.chase);
});

test("首趟教学与常规伐木在同一噪声阈值警示，降噪时退回对应区间",()=>{
  const {s,step}=stand(0,'birch',{bears:[],tutorial:true});
  for(const [noise,zone] of [[.59,''],[.60,'黄区'],[.80,'红区'],[.92,'红区'],[.799,'黄区'],[.599,'']]){
    Object.assign(s,{noise,quiet:0,chopNoiseActive:true});
    step(.01);
    for(const text of [s.hint,objective(s,false)[2],objective(s,true)[2]]){
      assert.equal(text.match(/黄区|红区/)?.[0]??'',zone,text);
      if(zone)assert.match(text,/停手/);
    }
  }
});

test("黄区和红区分别可能惊熊，连击只抽一次，退回绿色才重抽",()=>{
  for(const [roll,hits] of [[.08,32],[.21,38],[.95,45]]){
    let rolls=0;
    const sim=stand(0,'birch',{},()=>{rolls++;return roll});
    for(let i=1;i<=hits;i++){
      tap(sim);
      assert.equal(sim.s.chase,i===hits);
    }
    assert.equal(rolls,1);
    assert.ok(sim.s.noise<1);
    assert.match(objective(sim.s,false)[2],hits===32?/黄区.*躲熊/:/红区.*躲熊/);
  }
  let draws=0;
  const sim=stand(2,'birch',{},()=>++draws===1?.99:0);
  for(let i=0;i<4;i++)tap(sim);
  wait(sim,175);
  assert.ok(sim.s.noise<.6&&!sim.s.chase);
  tap(sim);
  assert.ok(sim.s.chase&&sim.s.noise<.8);
  assert.equal(draws,2);
});

test("绿区不会远程引熊，但十米内的熊会听到第一次轻击",()=>{
  for(const close of [false,true]){
    const sim=stand(0,'birch',{bears:[{...layout.bears[0],x:close?89:96,y:70}]},()=>assert.fail('绿区不抽警报'));
    const b=sim.s.bears[0],x=b.x;
    tap(sim);
    assert.ok(sim.s.noise<.03);
    assert.equal(sim.s.chase,close);
    assert.ok(b.visible&&Math.abs(b.x-x)<2);
  }
});

test("闪避从发动起冷却三秒，重复输入不会续期或中断砍树",()=>{
  const sim=stand(2,'birch',{bears:[]}),{s}=sim;
  sim.step(.01,{dodge:true});
  close(s.dodgeReady,2.99);
  wait(sim,39,{dodge:true});
  assert.equal(s.dodge,0);
  Object.assign(s,{x:80,y:70,yaw:0});
  sim.step(.01,{strike:true});
  wait(sim,259,{dodge:true});
  assert.equal(s.trees[0].hits,9);
  assert.equal(s.dodgeReady,0);
  sim.step(.01,{dodge:true});
  close(s.dodgeReady,2.99);
});

test("预报按树种和猫的降噪效果计算，挥击中离开原树不会误伤新目标",()=>{
  for(const kind of ["birch","oak","pine","maple"]){
    const sim=stand(2,kind),{s}=sim;
    const tree=s.trees[0],base=tree.wood.noise*3*9/tree.wood.hp;
    close(nextHit(s,tree).level,base);
    s.pet="cat";
    const {level}=nextHit(s,tree);
    close(level,base*.52);
    tap(sim);
    close(s.noise,level);
  }
  const sim=stand(5,"birch",{trees:[{x:82,y:70,kind:"birch"},{x:78,y:70,kind:"oak"}]});
  sim.step(.05,start);
  assert.equal(sim.s.swingTree,0);
  sim.s.x-=4;
  wait(sim,120,{...start,lock:1});
  assert.deepEqual(sim.s.trees.map(tree=>tree.hits),[0,0]);
  assert.equal(sim.s.contactId,0);assert.equal(sim.s.noise,0);
});

test("机械臂第三击惊熊后中断红枫连砍，松手可继续，闪避能取消未命中的蓄力",()=>{
  const sim=stand(5,"maple"),{s,events}=sim;
  sim.step(.01,start);
  wait(sim,83,held);
  assert.equal(s.contactId,2);assert.equal(s.roars,0);
  sim.step(.01,held);
  assert.ok(s.firstAlarm>0&&s.stopCut&&s.chase&&s.hint.includes("停手"));
  assert.match(objective(s,true)[2],/红区.*躲熊/);
  wait(sim,100,held);
  assert.equal(s.contactId,3);assert.equal(s.trees[0].hits,156);
  assert.equal(s.roars,1);assert.equal(events.filter(e=>e.event==="alert").length,1);
  sim.step(.02);
  tap(sim);tap(sim);
  assert.ok(s.trees[0].cut&&!s.carrying);
  const arm=stand(5);
  arm.step(.12,{strike:true});arm.step(.12,{dodge:true});wait(arm,70);
  assert.equal(arm.s.contactId,0);assert.equal(arm.s.noise,0);
});

test("松开连砍取消尚未接触的追加挥击，河狸能减少挥击次数",()=>{
  const sim=stand(),{s}=sim;
  assert.equal(s.prediction.remaining,6);
  s.pet="beaver";
  sim.step(.01,start);
  assert.equal(s.prediction.remaining,5);
  wait(sim,49,held);
  assert.equal(s.contactId,1);
  assert.equal(s.stroke?.landed,false);
  wait(sim,140);
  assert.equal(s.contactId,1);assert.equal(s.trees[0].hits,10);
  assert.equal(s.prediction.remaining,4);
  for(let i=0;i<4;i++)tap(sim);
  assert.equal(s.contactId,5);
  assert.ok(s.trees[0].cut&&!s.carrying);
});

test('派生视图按自身的 snapTime 读取待砍目标，不修改模拟状态',()=>{
  const {s,step}=stand(6,'oak',{bears:[],tutorial:false});
  step(.01,{snap:true});
  const targets=s.pendingSnap;
  assert.ok(targets?.length);
  const view=Object.create(s);
  view.snapTime=0;
  assert.equal(view.pendingSnap,null);
  assert.equal(s.pendingSnap,targets);
  view.snapTime=s.snapTime;
  assert.equal(view.pendingSnap,targets);
});

test('只有树编号或缺少局部坐标的砍击照常结算，不写入损坏的树皮标记',()=>{
  for(const hit of [{index:0},{index:0,x:.1,z:.15},{index:0,x:NaN,y:.7,z:0},{index:0,x:.1,y:.7,z:.15}]){
    const sim=stand(0,'birch',{bears:[],tutorial:false}),tree=sim.s.trees[0];
    sim.s.x=tree.x-1;
    const result=nextHit(sim.s,tree);
    sim.step(.01,{strike:true,hit});
    assert.equal(tree.hits,result.hits);
    if(hit.y!=null&&Number.isFinite(hit.x))
      assert.deepEqual(tree.marks,[{x:hit.x,y:hit.y,z:hit.z,damage:result.hits}]);
    else assert.deepEqual(tree.marks,[]);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {bearing,objective,needsIntro,rememberIntro} from './guidance.js';
import {cameraFollow,cameraZoom,clearSlope} from './follow-camera.js';
import {surface} from './travel.js';
import {createSim} from './sim.js';
import {loadValleyLayout} from './test-layout.mjs';

const layout=await loadValleyLayout();
test('边缘标记随镜头转向，前右后左对应四边，横屏避开两侧触控键',()=>{
  for(const [w,h,touch] of [[1280,720,false],[844,390,true],[640,320,true]]){
    for(const [i,edge] of ['top','right','bottom','left'].entries()){
      assert.equal(bearing(50,0,-i*Math.PI/2,w,h,touch).edge,edge);
    }
    for(let i=0;i<360;i++){
      const {x,y}=bearing(20,-10,i*Math.PI/180,w,h,touch);
      assert.ok(x>=28&&x<w-28&&y>=28&&y<h-28);
      if(touch&&y>h-142)assert.ok(x>145&&x<=w-198);
    }
  }
});

test('同一阶段反复按 T 也不改落点，靠近另一棵树时柱子留在原地',()=>{
  const {state:s,step}=createSim(layout);
  step(.02,{locate:true});
  const {x,y}=s.beacon;
  const tree=s.trees.find(t=>Math.hypot(t.x-x,t.y-y)>12&&t.x<70&&t.y<65);
  Object.assign(s,{x:tree.x-1,y:tree.y,yaw:0});
  step(.05,{locate:true});
  assert.notDeepEqual([s.target.x,s.target.y],[x,y]);
  assert.deepEqual([s.beacon.x,s.beacon.y,s.beacon.time],[x,y,12]);
  step(.05,{look:Math.PI});
  assert.equal(s.beacon.x,x);
});

test('普通入口只教一次，重玩入口每局可教，全进度和场景试玩跳过',()=>{
  const data=new Map(),scope={localStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)}};
  assert.ok(needsIntro('',null,scope));
  assert.ok(!needsIntro('#full-progress',null,scope));
  assert.ok(!needsIntro('',{},scope));
  rememberIntro(scope);
  assert.ok(!needsIntro('',null,scope));
  assert.ok(needsIntro('#new-game',null,scope));
  const blocked={get localStorage(){throw new Error('disabled')}};
  assert.ok(needsIntro('',null,blocked));
  rememberIntro(blocked);
  for(const options of [{fullProgress:true},{tutorial:false}]){
    const {state:s,step}=createSim({...layout,...options});
    for(let i=0;i<21;i++)step(.1,{forward:1});
    assert.equal(s.tryAttack,false);
    assert.equal(objective(s,false),undefined);
    step(.05,{locate:true});
    assert.ok(s.beacon);
  }
});

test('首趟只保留一个目标，亮柱、出招不断档，交货后停止教学',()=>{
  const {state:s,step}=createSim(layout);
  assert.equal(objective(s,false)[1],'走出木屋');
  Object.assign(s.bears[0],{heartStage:3,heartTime:1.1});
  assert.equal(objective(s,false)[1],'走出木屋');
  s.bears[0].heartTime=0;
  assert.equal(objective(s,false)[1],'走出木屋');
  for(let i=0;i<21;i++)step(.1,{forward:1});
  assert.match(objective(s,false)[2],/按 1 攻击/);
  assert.match(objective(s,true)[2],/点「顶开」/);
  step(.05,{attack:1});
  assert.equal(s.repelSkill,1);
  assert.equal(s.tryAttack,false);
  assert.equal(objective(s,false)[1],'砍倒第一棵树');
  for(let i=0;i<8;i++)step(.1);
  assert.match(objective(s,false)[2],/T/);
  assert.match(objective(s,true)[2],/点「光柱」/);
  step(.05,{locate:true});
  assert.deepEqual(objective(s,false),[1,'砍倒第一棵树','跟着光柱靠近树干']);
  Object.assign(s,{target:{stage:2},woodAction:'抬起'});
  assert.deepEqual(objective(s,false),[2,'扛起原木','按右键抬起']);
  Object.assign(s,{beacon:null,carrying:{},boardAction:'上板',target:{stage:3}});
  assert.match(objective(s,false)[2],/F/);
  Object.assign(s,{tradeAction:'交货',target:{stage:4}});
  assert.match(objective(s,false)[2],/E/);
  s.trips=1;
  assert.ok(!objective(s,false));
});

test('出门试招不倒计时，直接找树可跳过，回家再出门不重复',()=>{
  const {state:s,step}=createSim(layout);
  const exit=()=>{for(let i=0;i<21;i++)step(.1,{forward:1})};
  exit();
  assert.ok(s.tryAttack);
  for(let i=0;i<150;i++)step(.1);
  assert.match(objective(s,false)[2],/按 1 攻击/);
  step(.05,{locate:true});
  assert.equal(s.tryAttack,false);
  step(.05,{reset:true});
  exit();
  assert.equal(s.tryAttack,false);
  assert.equal(objective(s,false),undefined);
});

test('还没出门就倒地也会结束教学，复活后保留按键操作',()=>{
  const {state:s,caught,step}=createSim(layout);
  assert.ok(objective(s,false));
  caught(s.bears[0]);
  for(let i=0;i<20;i++)step(.1);
  assert.equal(s.hp,3);
  assert.equal(s.defeat,null);
  for(let i=0;i<21;i++)step(.1,{forward:1});
  assert.equal(s.tryAttack,false);
  assert.equal(objective(s,false),undefined);
  step(.05,{attack:1});
  assert.equal(s.repelSkill,1);
});

test('第一人称按 1、上板、碰树、跳跃、下板后仍保留视角和板的位置',()=>{
  const {state:s,step}=createSim({trees:[{x:39,y:96,kind:'birch',scale:1}]});
  Object.assign(s,{x:33.5,y:96,yaw:0,pitch:-.21});
  step(.05,{camera:true});
  assert.equal(s.thirdPerson,false);
  step(.05,{attack:true});
  assert.ok(s.repelTime>0);
  for(let i=0;i<17;i++)step(.05);
  step(.05,{board:true});
  assert.equal(s.pitch,-.21);
  for(let i=0;i<72;i++){
    step(.05,{forward:1,run:true,jump:i===30});
    assert.ok(s.skating&&!s.thirdPerson);
  }
  assert.ok(s.x<39&&s.blocked>.5);
  step(.05,{board:true});
  assert.ok(!s.skating&&!s.thirdPerson);
  assert.ok(Math.abs(s.skateboard.x-39)<1.5);
});

test('正后方居中跟随，转身、横移、上下板和追逐时始终对齐角色中线',()=>{
  const camera=cameraFollow(),s={thirdPerson:true,skating:false,trees:[]};
  function frame(x,z,yaw){
    const c=Math.cos(yaw),v=Math.sin(yaw);
    const p={x:x-3.35*c,y:3,z:z-3.35*v},aim={x:x+1.6*c,y:1.21,z:z+1.6*v};
    camera(s,1/60,p,aim,x,0,z,c,v,1.68);
    const side=(p.z-z)*c-(p.x-x)*v;
    assert.ok(Math.abs(side)<1e-8);
    assert.ok(Math.abs((aim.z-z)*c-(aim.x-x)*v-side)<1e-8);
    return {side,back:(x-p.x)*c+(z-p.z)*v};
  }
  frame(0,0,0);
  s.skating=true;
  const step=frame(1,1,0);
  assert.ok(step.back>3.35&&step.back<=3.83);
  for(let i=1;i<=60;i++)frame(1,1,i*Math.PI/60);
  s.skating=false;
  for(let i=0;i<=60;i++)frame(1.5,.4,Math.PI+i*.03);
  s.chase=true;
  for(let i=1;i<=60;i++)frame(1.5,.4+i*.1,0);
  assert.ok(Math.abs(frame(1.5,6.4,0).back-3.35)<.01);
});

test('按住 W 拖到正脸时保持原路线，放开鼠标后先停留再缓慢回正',()=>{
  for(const dt of [1/30,1/60]){
    const {state:s,step}=createSim({});
    Object.assign(s,{x:120,y:90,yaw:0});
    step(dt,{forward:1});
    step(dt,{forward:1,look:Math.PI,orbiting:true});
    for(let i=0;i<2/dt;i++)step(dt,{forward:1});
    assert.ok(s.x>125&&Math.abs(s.y-90)<.01&&Math.abs(s.viewYaw)>3.1);
    for(let i=0;i<.7/dt;i++)step(dt);
    assert.ok(Math.abs(s.viewYaw)>.8&&Math.abs(s.viewYaw)<2);
    for(let i=0;i<3/dt;i++)step(dt);
    assert.ok(Math.abs(s.viewYaw)<.01);
    step(dt,{right:1});
    assert.ok(Math.abs(s.yaw-Math.PI/2)<.01&&Math.abs(s.viewYaw+Math.PI/2)<.01);
  }
});

test('镜头遇到前方树干不缩臂，侧向构图平滑过渡，后方遮挡解除时缓慢回位',()=>{
  const camera=cameraFollow(),s={x:96,y:64,thirdPerson:true,skating:false,trees:[{x:97,y:64}]};
  function frame(side){
    const p={x:-3,y:2.5,z:side},aim={x:2,y:1.4,z:0};
    camera(s,1/60,p,aim,0,0,0,1,0,1.5);
    return p;
  }
  assert.equal(frame(1.35).x,-3);
  s.skating=true;
  assert.ok(frame(-1.55).z>.6);
  for(let i=0;i<80;i++)frame(-1.55);
  s.trees[0]={x:94.5,y:63.2};
  for(let i=0;i<20;i++)frame(-1.55);
  const before=frame(-1.55).x;
  assert.ok(before>-1.5);
  s.trees[0].cut=true;
  assert.ok(Math.abs(frame(-1.55).x-before)<.32);
});

test('滚轮分开记住步行、开车和第一人称的缩放，特殊镜头恢复原视野',()=>{
  const lens={fov:70,updateProjectionMatrix(){}},zoom=cameraZoom(lens);
  const walk=zoom(.05,true,false,0,-.3,true);
  assert.ok(walk>0&&walk<1);
  assert.equal(zoom(.05,true,true,4,0,true),1);
  const drive=zoom(.05,true,true,4,1,true);
  assert.ok(drive>1&&drive<2);
  assert.equal(zoom(.05,true,true,4,-1,false),1);
  assert.equal(zoom(.05,true,true,4,0,true),drive);
  assert.equal(zoom(.05,true,false,0,0,true),walk);
  const close=zoom(.05,true,true,4,-10,true);
  const trailer=zoom(.05,true,true,6,0,true);
  assert.ok(trailer>close&&zoom(.05,true,true,6,.1,true)>trailer);
  zoom(.05,false,false,0,-1,true);
  assert.ok(lens.fov<70&&lens.fov>40);
  zoom(.05,false,false,0,1,false);
  assert.equal(lens.fov,70);
  zoom(.05,false,true,5,1,true);
  assert.ok(lens.fov>70&&lens.fov<90);
  zoom(.05,true,true,5,0,true);
  assert.equal(lens.fov,70);
});

test('工具铺前从坡顶到谷底，近景和远景都能越过坡面看到车身',()=>{
  const ground=(x,y)=>surface(layout,x,y);
  for(const scale of [.33,1,1.85]){
    for(let x=312;x>=294;x-=.5){
      const y=ground(x,60);
      const p={x:12.6*scale,y:y+1.25+7.91*scale,z:0};
      const distance=Math.hypot(p.x,p.y-y);
      clearSlope(p,0,y,0,x,60,ground);
      assert.ok(Math.abs(distance-Math.hypot(p.x,p.y-y))<1e-6);
      assert.ok(p.x>0&&p.z===0);
      for(let i=1;i<=50;i++){
        const t=i/50;
        assert.ok(y+.3+(p.y-y-.3)*t>ground(x+p.x*t,60),'车身被坡挡住 '+x);
      }
    }
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {bindMoveStick,bindSkillDrag} from './ui/touch-controls.js';
import {createSim} from '../packages/simulation/sim.js';

const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-6,actual+' ≠ '+expected);

function skillPad(level=4){
  const sent=[];
  const element=()=>{
    const classes=new Set();
    return Object.assign(new EventTarget(),{classList:{add:c=>classes.add(c),remove:c=>classes.delete(c)},classes});
  };
  const group=element();
  const buttons=[[100,100],[40,100],[58,58],[100,40]].map(([x,y],i)=>Object.assign(element(),{
    hidden:i>=level,dataset:{move:String(i+1)},setPointerCapture(){},
    getBoundingClientRect:()=>({left:x-25,top:y-25,width:50,height:50})
  }));
  const drag=bindSkillDrag(group,buttons,()=>true,(name,id)=>sent.push([name,id]));
  const fire=(type,clientX=100,clientY=100,pointerId=2)=>buttons[0].dispatchEvent(
    Object.assign(new Event(type),{button:0,pointerId,clientX,clientY}));
  return {buttons,group,sent,fire,drag};
}

test('轻点顶开，滑动只在松开时施放最终选中的已学招式',()=>{
  const {buttons,fire,sent}=skillPad();
  fire('pointerdown');
  fire('pointerup',103,101);
  assert.deepEqual(sent,[['attack',1]]);
  fire('pointerdown');
  fire('pointermove',40,100);
  assert.ok(buttons[1].classes.has('is-selected'));
  fire('pointerdown',100,100,3);
  fire('pointerup',100,100,3);
  fire('pointermove',58,58);
  assert.ok(!buttons[1].classes.size&&buttons[2].classes.has('is-selected'));
  assert.equal(sent.length,1);
  fire('pointerup',100,40);
  fire('lostpointercapture');
  assert.deepEqual(sent,[['attack',1],['attack',4]]);
});

test('滑出、未解锁、冷却、暂停和触控中断均不出招，收起选招提示',()=>{
  const {fire,buttons,sent,group,drag}=skillPad(2);
  for(const end of ['outside','locked','pause','pointercancel','lostpointercapture']){
    fire('pointerdown');
    fire('pointermove',40,100);
    if(end==='pause')drag.cancel();
    else if(end==='locked')fire('pointerup',100,40);
    else if(end==='outside')fire('pointerup',180,180);
    else fire(end);
    fire('pointerup');
    assert.ok(!group.classes.size&&buttons.every(b=>!b.classes.size));
  }
  buttons[0].disabled=true;
  fire('pointerdown');
  fire('pointerup',40,100);
  assert.deepEqual(sent,[]);
});

function thumb(){
  const pad=new EventTarget(),cap={style:{}};
  pad.getBoundingClientRect=()=>({width:100});
  pad.setPointerCapture=id=>pad.captured=id;
  const stick=bindMoveStick(pad,cap,()=>true);
  const fire=(type,x=0,y=0,pointerId=2)=>pad.dispatchEvent(Object.assign(new Event(type),{
    button:0,pointerId,clientX:65+x,clientY:40-y
  }));
  const read=()=>({touch:true,forward:stick.y,right:stick.x,run:stick.run});
  fire('pointerdown');
  return {stick,read,fire,cap};
}

test('偏心落指保持静止，第二指不能抢走摇杆，回中、松手或中断都停止移动',()=>{
  for(const end of ['pointerup','pointercancel','lostpointercapture','pause']){
    const {stick,read,fire,cap}=thumb();
    const idle={touch:true,forward:0,right:0,run:0};
    assert.deepEqual(read(),idle);
    fire('pointermove',2,-2);
    assert.deepEqual(read(),idle);
    fire('pointerdown',10,0,3);
    fire('pointermove',0,80);
    fire('pointermove',-40,0,3);
    fire('pointerup',0,0,3);
    assert.deepEqual(read(),{...idle,forward:1,run:1});
    fire('pointermove');
    assert.deepEqual(read(),idle);
    fire('pointermove',-55,0);
    close(stick.x,-1);
    if(end==='pause')stick.cancel();else fire(end);
    fire('pointermove',0,80);
    assert.deepEqual(read(),idle);
    assert.equal(cap.style.transform,'');
  }
});

test('持续前推跟随右手转镜头，横移、后退和重新落指都不改变镜头方向',()=>{
  const {state:s,step}=createSim({});
  Object.assign(s,{x:72,y:80,yaw:0});
  const tick=c=>step(.02,{touch:true,...c});
  tick({forward:1});
  tick({forward:1,look:Math.PI/2,orbiting:true});
  close(s.x,72.1);close(s.y,80.1);
  assert.ok(s.yaw>0&&s.yaw<Math.PI/2);
  for(let i=0;i<160;i++)tick({right:1});
  close(s.x,56.1);close(s.y,80.1);
  close(s.yaw+s.viewYaw,Math.PI/2);
  tick({});
  close(s.x,56.1);close(s.y,80.1);
  tick({right:1});
  tick({forward:-1});
  close(s.x,56);close(s.y,80);
  tick({map:true,forward:1,turn:-Math.PI/2});
  tick({map:true,forward:1});
  close(s.x,56.2);close(s.y,80);
});

test('推杆全程平滑加速，奔跑提示在临界点附近不反复闪烁，斜推不超速',()=>{
  const {state:s,step}=createSim({}),{read,fire}=thumb();
  Object.assign(s,{x:72,y:80,yaw:0});
  const move=(x,y)=>{
    const beforeX=s.x,beforeY=s.y;
    fire('pointermove',x,y);
    step(.02,read());
    return Math.hypot(s.x-beforeX,s.y-beforeY)/.02;
  };
  let last=0;
  for(let i=0;i<=33;i++){
    const speed=move(0,i);
    assert.ok(speed>=last&&speed-last<.55);
    last=speed;
  }
  close(last,8);
  close(move(60,-80),8);
  move(0,28);assert.ok(s.running);
  move(0,24);assert.ok(!s.running);
  move(0,28);assert.ok(!s.running);
  move(0,31);assert.ok(s.running);
  close(move(0,0),0);assert.ok(!s.running);
});

test('滑板连续前推时转镜头，滑行和闪避立即跟随新的画面方向',()=>{
  const {state:s,step}=createSim({});
  Object.assign(s,{x:34,y:96,yaw:0});
  step(.02,{touch:true,board:true});
  assert.ok(s.skating);
  const push={touch:true,forward:1,run:1};
  for(let i=0;i<30;i++)step(.02,push);
  const {x,y}=s;
  step(.02,{...push,look:Math.PI/2});
  close(s.x,x);close(s.y,y+.18);
  step(.02,{...push,look:Math.PI/2,dodge:true});
  close(s.x,x-.28);close(s.y,y+.18);
});

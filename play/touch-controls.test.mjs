import test from 'node:test';
import assert from 'node:assert/strict';
import {bindMoveStick} from './touch-controls.js';
import {createSim} from './sim.js';

const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-6,actual+' ≠ '+expected);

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

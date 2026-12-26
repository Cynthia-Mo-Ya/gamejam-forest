import test from 'node:test';
import assert from 'node:assert/strict';
import {mouseLook} from './ui/mouse-look.ts';
import {createSim} from '../packages/simulation/sim.ts';
import {orbit,face} from '../packages/gameplay/orbit.ts';

const close=(got,want)=>assert.ok(Math.abs(got-want)<1e-6,got+' ≠ '+want);
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const actor=()=>({yaw:0,viewYaw:0,thirdPerson:true});

test('键鼠换向时第一帧立刻移动，角色平滑转身，横跑和后退全程镜头不转',()=>{
  const {state:s,step}=createSim({});
  Object.assign(s,{x:72,y:80,yaw:0});
  step(1/60,{mouseLook:true,right:1});
  close(s.x,72);
  close(s.y,80+5/60);
  assert.ok(s.yaw>0&&s.yaw<.2);
  for(const [forward,right,want] of [[0,1,Math.PI/2],[-1,0,Math.PI],[0,-1,-Math.PI/2],[1,1,Math.PI/4]]){
    for(let i=0;i<190;i++){
      const last=s.yaw;
      step(1/60,{mouseLook:true,forward,right});
      close(wrap(s.yaw+s.viewYaw),0);
      assert.ok(Math.abs(wrap(s.yaw-last))<.6);
    }
    close(wrap(s.yaw-want),0);
  }
});

test('转身按秒采样，各帧率下走最短弧，松开后转完，挥击对准目标时结束缓动',()=>{
  const angles=[];
  for(const hz of [20,30,60,120]){
    const s=actor();
    s.yaw=Math.PI-.15;
    s.viewYaw=.30;
    for(let i=0;i<hz/10;i++)orbit(s,{mouseLook:true},1,1/hz);
    assert.ok(s.yaw>Math.PI&&s.yaw<Math.PI+.15);
    angles.push(s.yaw);
    for(let i=0;i<hz;i++)orbit(s,{mouseLook:true},0,1/hz);
    close(wrap(s.yaw-(Math.PI+.15)),0);
    orbit(s,{mouseLook:true},-1,1/hz);
    face(s,0);
    orbit(s,{mouseLook:true},0,1/hz);
    close(s.yaw,0);
  }
  for(const a of angles)close(a,angles[0]);
});

test('按住 W 同时移动鼠标可转弯，视线立即跟手，第一人称不受转身缓动影响',()=>{
  const {state:s,step}=createSim({});
  Object.assign(s,{x:72,y:80,yaw:0});
  step(.02,{mouseLook:true,forward:1});
  step(.02,{mouseLook:true,forward:1,look:Math.PI/2,pitch:.07});
  close(s.x,72.1);close(s.y,80.1);close(s.pitch,.07);
  close(s.yaw+s.viewYaw,Math.PI/2);
  assert.ok(s.yaw<Math.PI/2);
  step(.02,{mouseLook:true,camera:true});
  close(s.yaw,Math.PI/2);
  step(.02,{mouseLook:true,look:-.25,right:1});
  close(s.yaw,Math.PI/2-.25);close(s.viewYaw,0);
});

function fixture(){
  const doc=new EventTarget();
  let requests=0,releases=0;
  const deltas=[];
  const canvas={ownerDocument:doc,style:{},requestPointerLock(){requests++}};
  doc.exitPointerLock=()=>{doc.pointerLockElement=null};
  const change=element=>{
    doc.pointerLockElement=element;
    doc.dispatchEvent(new Event('pointerlockchange'));
  };
  const mouse=mouseLook(canvas,(dx,dy)=>deltas.push([dx,dy]),()=>releases++);
  return {doc,canvas,mouse,change,deltas,requests:()=>requests,releases:()=>releases};
}

test('快速开关菜单等待上次解锁再恢复，Esc 不自动夺回光标，离开时忽略鼠标',()=>{
  const {doc,canvas,mouse,change,deltas,requests,releases}=fixture();
  mouse.enter();change(canvas);
  const move=()=>doc.dispatchEvent(Object.assign(new Event('mousemove'),{movementX:4,movementY:-1}));
  move();
  mouse.leave();move();mouse.enter();
  assert.equal(requests(),1);
  change(null);assert.equal(requests(),2);change(canvas);
  assert.equal(releases(),0);move();
  change(null);move();
  assert.equal(requests(),2);assert.equal(releases(),1);
  assert.equal(mouse.active,false);
  assert.deepEqual(deltas,[[4,-1],[4,-1]]);
  assert.equal(canvas.style.cursor,'');
});

test('表情屋打开后才成功的旧锁会释放，浏览器拒绝锁定时仍可直接移动鼠标',async()=>{
  const {doc,canvas,mouse,change,deltas}=fixture();
  mouse.enter();mouse.leave();change(canvas);
  assert.equal(doc.pointerLockElement,null);
  change(null);
  canvas.requestPointerLock=()=>Promise.reject(new Error('unsupported'));
  mouse.enter();await Promise.resolve();
  const ev=Object.assign(new Event('mousemove'),{movementX:5,movementY:-2});
  Object.defineProperty(ev,'target',{value:canvas});
  doc.dispatchEvent(ev);
  assert.deepEqual(deltas,[[5,-2]]);
  assert.equal(canvas.style.cursor,'none');
});

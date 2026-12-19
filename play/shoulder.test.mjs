import test from 'node:test';
import assert from 'node:assert/strict';
import {logPhysics} from './log-physics.js';
import {surface} from './travel.js';

const layout={width:192,height:128};
const close=(value,expected,tolerance=.02)=>
  assert.ok(Math.abs(value-expected)<tolerance,`${value} vs ${expected}`);

function pickup(yaw=0,radius=.25,fps=60){
  const s={x:31,y:94,yaw,pitch:-1.52,air:0,truck:{x:45,y:90,yaw:0},drops:[],cargo:[],trees:[]};
  const physics=logPhysics(layout,s,()=>[],()=>{});
  const c=Math.cos(yaw),v=Math.sin(yaw);
  const tick=(frames,controls={},speed=0)=>{
    for(let i=0;i<frames;i++){
      s.x+=speed*c/fps;s.y+=speed*v/fps;
      physics.tick(1/fps,controls);
    }
  };
  physics.fell({x:32,y:94,kind:'birch',wood:{hp:3,radius,value:10}});
  tick(3*fps);
  const log=s.drops[0];
  s.x=log.x-1.25*c;s.y=log.y-1.25*v;
  assert.ok(physics.pick(log));
  const position=()=>{
    const dx=log.x-s.x,dz=log.y-s.y;
    return {front:c*dx+v*dz,right:c*dz-v*dx,height:log.height-surface(layout,s.x,s.y)-s.air+.05};
  };
  function onShoulder(tolerance=.02){
    const {front,right,height}=position();
    close(front,.04,tolerance);close(right,.34+.8*radius,tolerance);close(height,1.06+radius);
    close(Math.abs(log.axis.x*c+log.axis.z*v),1);
  }
  return {s,log,tick,position,onShoulder};
}

test('低头捡起不同粗细的原木，平视和小幅俯仰时沿朝向扛在右肩，走跑不拖尾',()=>{
  for(const [yaw,radius,fps] of [[0,.25,60],[Math.PI/2,.32,30],[-Math.PI/2,.19,90],[Math.PI,.22,120]]){
    const {s,tick,onShoulder}=pickup(yaw,radius,fps);
    tick(fps);onShoulder();
    for(const pitch of [-.4,0,.32,-1.52]){
      s.pitch=pitch;tick(10);onShoulder();
    }
    for(const speed of [3.8,6.08]){
      tick(fps,{},speed);onShoulder(.06);
    }
  }
});

test('抬头可推出木头，回正再次肩扛，手动旋转、升降和滚轮推拉可独立操作',()=>{
  const {s,log,tick,position,onShoulder}=pickup();
  tick(60);
  s.pitch=.5;tick(60);
  close(position().front,1.95);assert.ok(position().height>2.4);
  s.pitch=0;tick(60);onShoulder();
  tick(1,{rotate:true});tick(60);close(Math.abs(log.axis.x),Math.SQRT1_2);
  tick(29,{twist:1});tick(60);close(log.axis.x,0);
  tick(30,{lift:1});tick(60);close(position().height,2.26);
  tick(4,{reach:.25});tick(60);close(position().front,2.95);
  tick(10,{reach:-.25});tick(60);onShoulder();
});

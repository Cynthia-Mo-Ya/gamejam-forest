import test from 'node:test';
import assert from 'node:assert/strict';
import {logPhysics} from '../packages/physics/log-physics.ts';
import {surface} from '../packages/gameplay/travel.ts';

const layout={width:192,height:128};
const close=(value,expected,tolerance=.02)=>
  assert.ok(Math.abs(value-expected)<tolerance,`${value} vs ${expected}`);

function pickup(yaw=0,radius=.25,fps=60,pitch=-1.52){
  const s={x:31,y:94,yaw,pitch,air:0,truck:{x:45,y:90,yaw:0},drops:[],cargo:[],trees:[]};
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

test('看向天空、低头和旧的手动摆木输入都不改变肩扛姿势',()=>{
  for(const fps of [30,60,120])for(const radius of [.19,.32]){
    const {s,tick,onShoulder}=pickup(.34,radius,fps);
    tick(fps);onShoulder();
    for(const pitch of [.75,-1.52,0]){
      s.pitch=pitch;
      tick(fps,{rotate:true,twist:1,reach:.32,lift:-1});
      onShoulder();
    }
    s.onBed=true;s.air=.77;s.pitch=.75;
    tick(fps);onShoulder();
  }
});

test('抬头时捡木也会自动沿身体朝向扛上右肩',()=>{
  const {tick,onShoulder}=pickup(Math.PI/2,.25,60,.75);
  tick(90);onShoulder();
});

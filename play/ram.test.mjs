import test from 'node:test';
import assert from 'node:assert/strict';
import {createPursuit} from './pursuit.js';

function setup(extra={}){
  const bear={id:'ranger',name:'巡林熊',kind:'ranger',x:2.7,y:0,homeX:20,homeY:0};
  const state={
    x:0,y:0,yaw:0,hp:3,driving:true,cargo:[{kind:'pine',basePrice:12,integrity:94}],
    drops:[],truck:{speed:8},bears:[bear],invulnerable:0,alarm:0,chase:true,alerted:true,
    ...extra
  };
  const cues=[];
  const pursuit=createPursuit(state,()=>false,()=>{},()=>{},()=>false,(name)=>cues.push(name));
  Object.assign(bear,{x:2.7,y:0,visible:true,chasing:true,windup:.01,pouncing:true,yaw:0,
    cooldown:0,stun:0,lost:0,path:[],repath:0,sprint:0,rest:0,howl:0,retreat:0});
  return {state,bear,pursuit,cues};
}

test('追车撞击震屏、后退且每趟最多掉一根木头',()=>{
  const {state,bear,pursuit,cues}=setup();
  pursuit.tick(.03);
  assert.equal(state.ramShake,.5);
  assert.ok(cues.includes('ram'));
  assert.equal(state.cargo.length,0);
  assert.equal(state.drops.length,1);
  assert.equal(state.ramLost,true);
  const gap=Math.hypot(bear.x-state.x,bear.y-state.y);
  assert.ok(gap>3,'recoil keeps the bear outside the truck body');
  Object.assign(bear,{windup:.01,pouncing:true,x:2.7,y:0,cooldown:0});
  pursuit.tick(.03);
  assert.equal(state.drops.length,1,'no repeated cargo loss during the same trip');
});

for(const guard of ['braced','belt']){
  test(`${guard} consumes once and protects the first ram`,()=>{
    const extra=guard==='braced'?{braced:true}:{belt:1};
    const {state,pursuit}=setup(extra);
    pursuit.tick(.03);
    assert.equal(state.cargo.length,1);
    assert.equal(state.drops.length,0);
    assert.equal(guard==='braced'?state.braced:state.belt,guard==='braced'?false:0);
    assert.equal(state.ramLost,true);
  });
}

test('转向让车离开锁定扑击线时熊扑空',()=>{
  const {state,bear,pursuit,cues}=setup();
  state.x=2;state.y=2; // truck has made a sharp sideways turn during the telegraph.
  pursuit.tick(.03);
  assert.equal(state.cargo.length,1);
  assert.equal(state.drops.length,0);
  assert.ok(!cues.includes('ram'));
  assert.ok(bear.lost>0);
});

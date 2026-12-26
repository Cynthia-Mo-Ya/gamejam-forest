import test from 'node:test';
import assert from 'node:assert/strict';
import {createPursuit} from '../packages/simulation/pursuit.ts';

function setup(extra={}){
  const bear={id:'ranger',name:'巡林熊',kind:'ranger',x:2.7,y:0,homeX:20,homeY:0};
  const state={
    x:0,y:0,yaw:0,hp:3,driving:true,cargo:[{kind:'pine',basePrice:12}],
    drops:[],truck:{speed:8},bears:[bear],invulnerable:0,alarm:0,chase:true,alerted:true,
    ...extra
  };
  const cues=[],strikes=[];
  state.strikeCargo=(b,kind)=>{strikes.push([b.id,kind]);return true};
  const pursuit=createPursuit(state,()=>false,()=>{},()=>{},()=>false,(name)=>cues.push(name));
  Object.assign(bear,{x:2.7,y:0,visible:true,chasing:true,windup:.01,attack:"ram",pouncing:true,yaw:Math.PI,
    cooldown:0,stun:0,lost:0,path:[],repath:0,sprint:0,rest:0,howl:0,retreat:0});
  return {state,bear,pursuit,cues,strikes};
}

test('追车撞击震屏、后退且只施加实物冲量，不从货单删除原木',()=>{
  const {state,bear,pursuit,cues,strikes}=setup();
  pursuit.tick(.03);
  assert.equal(state.ramShake,.5);
  assert.ok(cues.includes('ram'));
  assert.equal(state.cargo.length,1);
  assert.equal(state.drops.length,0);
  assert.deepEqual(strikes,[['ranger','ram']]);
  assert.ok(Math.hypot(bear.x-state.x,bear.y-state.y)>3);
  assert.equal(state.hp,3);
  for(let i=0;i<10;i++)pursuit.tick(.05);
  assert.equal(strikes.length,1,'每次挥击只施力一次');
});

test('北桥加固由物理层按实际接触结算，追逐层不会提前扣除',()=>{
  const {state,pursuit,strikes}=setup({braced:true});
  pursuit.tick(.03);
  assert.equal(state.cargo.length,1);
  assert.equal(state.drops.length,0);
  assert.equal(state.braced,true);
  assert.equal(strikes.length,1);
});

test('转向让车离开锁定扑击线时熊扑空',()=>{
  const {state,bear,pursuit,cues}=setup();
  state.x=2;state.y=2; // truck has made a sharp sideways turn during the telegraph.
  pursuit.tick(.03);
  assert.equal(state.cargo.length,1);
  assert.equal(state.drops.length,0);
  assert.ok(!cues.includes('ram'));
  assert.ok(bear.lost>0);
});

test('普通冲撞也瞄准半挂的实际尾门，不能穿过半挂去碰驾驶室',()=>{
  const {state,bear,pursuit,strikes}=setup();
  Object.assign(state,{x:80,y:75});
  Object.assign(state.truck,{ride:6,x:80,y:75,yaw:.44,bend:.44});
  Object.assign(bear,{x:69.4,y:75,yaw:0,windup:0,attack:''});
  pursuit.tick(.05);
  assert.equal(bear.attack,'ram');
  assert.ok(bear.windup>0);
  for(let i=0;i<16;i++)pursuit.tick(.05);
  assert.deepEqual(strikes,[['ranger','ram']]);
  assert.ok(bear.x<72);
});

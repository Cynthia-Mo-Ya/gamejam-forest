import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createSim} from '../packages/simulation/sim.ts';
import {logTarget,throwDelay} from '../packages/physics/log-throw.ts';

const layout=JSON.parse(readFileSync(new URL('../design/layout.json',import.meta.url)));
const dt=1/90;
function setup({trees=[],bear=false}={}){
  const sim=createSim({...layout,trees,bears:bear?[{...layout.bears[0],x:85,y:70}]:[]});
  const {state:s,step,physics}=sim;
  Object.assign(s,{x:76,y:70,yaw:0,tutorial:false});
  if(bear)Object.assign(s.bears[0],{pause:10,yaw:Math.PI});
  const log=physics.spawnRemoteLog({x:77,y:70,height:sim.ground(77,70)+.23,radius:.23,multiplier:2});
  step(0,{wood:true});
  assert.equal(s.carrying,log);
  physics.moveGrip();
  const hold=(seconds,extra={})=>step(0,{woodLog:log,woodHold:seconds,...extra}).throwAim;
  const release=seconds=>step(0,{woodLog:log,woodRelease:seconds});
  return {...sim,s,log,hold,release};
}

test('轻放保留姿态，按压中断、换木和展开地图均不会抛出',()=>{
  const {s,step,log,hold,release,physics}=setup();
  assert.equal(hold(throwDelay-.001),null);
  assert.equal(hold(throwDelay).charge,0);
  assert.equal(hold(2).charge,1);
  step(dt,{cancel:true,woodLog:log,woodRelease:.8});
  assert.equal(s.throwAim,null);
  step(dt,{woodLog:{...log},woodRelease:.8});
  assert.equal(s.carrying,log);
  hold(.7);
  step(dt,{map:true,woodLog:log,woodRelease:.7});
  assert.ok(s.mapOpen&&!s.throwAim&&s.carrying===log);
  step(dt,{map:true});
  const body=physics.getLogBody(log),before=body.position.clone(),velocity=body.velocity.clone();
  release(.08);
  assert.equal(s.carrying,null);
  assert.ok(!log.inFlight&&body.position.almostEquals(before)&&body.velocity.almostEquals(velocity));
  assert.equal(s.throwTime,0);
});

test('瞄准时可转身，蓄力和仰角改变距离，预览与每个真实飞行步重合，落地可再捡',()=>{
  for(const pitch of [-.32,0,.32]){
    const {s,step,log,hold,release,physics}=setup();
    const body=physics.getLogBody(log);
    const side=hold(1.1,{look:Math.PI/2,mouseLook:true});
    assert.ok(side.points[side.count-1].z>80&&s.yaw>1.5);
    hold(.3,{look:-Math.PI/2,mouseLook:true});
    const weak=hold(.3).count;
    s.pitch=pitch;
    const {points,count,target}=hold(1.1);
    if(pitch>=0)assert.ok(count>weak+15);
    const end=points[count-1];
    assert.ok(pitch<0?end.x<84:pitch>0?end.x>91:end.x>87&&end.x<90);
    assert.equal(target,null);
    release(1.1);
    assert.ok(log.inFlight&&!s.throwAim&&s.throwTime>0);
    assert.equal(physics.pick(log),false);
    for(let i=1;i<count;i++){
      step(dt);
      assert.ok(points[i].distanceTo(body.position)<1e-6);
    }
    step(dt);
    assert.ok(!log.inFlight&&s.drops.includes(log)&&!s.reaction);
    for(let i=0;i<40;i++)step(.05);
    Object.assign(s,{x:log.x,y:log.y-1});
    step(dt,{wood:true});
    assert.equal(s.carrying,log);
    assert.equal(log.multiplier,2);
  }
});

test('抛木可击晕远处的熊，仰抛越过头顶和被树干拦住都不会击晕',()=>{
  for(const mode of ['hit','high','tree']){
    const trees=mode==='tree'?[{kind:'pine',scale:1,x:81,y:70.3}]:[];
    const {s,step,log,hold,release}=setup({trees,bear:true});
    const b=s.bears[0];
    if(mode==='high')s.pitch=.58;
    const {points,count,target}=hold(1.1);
    assert.equal(target?.bear,mode==='hit'?b:undefined);
    if(mode==='tree')assert.ok(points[count-1].x<81);
    release(1.1);
    for(let i=0;i<40&&log.inFlight;i++)step(.08);
    assert.ok(!log.inFlight);
    if(mode==='hit'){
      assert.ok(b.stun>2.3&&b.denimHit==='log'&&b.tripped.has(log));
      assert.ok(!s.reaction&&s.hp===100);
    }else assert.equal(b.stun,0);
  }
});

test('原木两端都能砸人，闪避、保护期、越顶、投掷者本人都不会误中',()=>{
  const s={playerId:'host',x:0,y:0,bears:[]},p={x:0,y:1.25,z:0},axis={x:0,y:0,z:1};
  const target={x:.45,y:1.25,air:0};
  const peer={target,id:'guest',lastSeen:performance.now()};
  s.remotePeers=new Map([[peer.id,peer]]);
  const hit=owner=>logTarget(s,()=>0,p,axis,.23,owner)?.player;
  assert.equal(hit('host'),'guest');
  target.y=-1.25;
  assert.equal(hit('host'),'guest');
  assert.equal(hit('guest'),'host');
  for(const property of ['air','dodge','playerGuard','passenger','driving','rescue','defeat']){
    target[property]=2;
    assert.equal(hit('host'),undefined);
    delete target[property];
  }
  p.y=2.5;
  assert.equal(hit('host'),undefined);
});

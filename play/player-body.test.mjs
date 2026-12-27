import test from 'node:test';
import assert from 'node:assert/strict';
import {createSim} from '../packages/simulation/sim.ts';
import {playerImpact} from '../packages/physics/player-combat.ts';
import {peerBody,playerSpacing,vehicleGap,bearRadius} from '../packages/physics/collision.ts';

function field(pose={}){
  const sim=createSim({trees:[]});
  const s=sim.state;
  Object.assign(s,{x:35,y:96,yaw:0,...pose});
  const p={x:37,y:96,air:0,yaw:Math.PI};
  const peer={id:'b',boardSlot:1,target:p,lastSeen:performance.now()};
  const hits=[];
  const peers=new Map([[peer.id,peer]]);
  sim.setNet({playerId:'a',boardSlot:0,peers,onPlayerHit:(...hit)=>hits.push(hit)});
  return {...sim,s,p,peer,peers,hits};
}

test('步行、奔跑、闪避和滑板都挡在队友身前，可以退开，不触发冲撞',()=>{
  for(const dt of [.016,.05,.12])for(const mode of ['walk','run','dodge','board']){
    const {s,p,step,canWalk,hits}=field(mode==='board'?{skating:true,skateSpeed:9}:{});
    for(let i=0;i<Math.ceil(1/dt);i++){
      step(dt,{forward:1,dodge:i===0&&mode==='dodge',run:mode==='run'||mode==='board'});
      assert.ok(p.x-s.x>=playerSpacing-1e-5,mode+' @ '+dt);
      assert.ok(canWalk(s.x,s.y));
    }
    assert.ok(p.x-s.x<playerSpacing+.001);
    assert.deepEqual(hits,[],mode+' @ '+dt);
    const old=s.x;
    step(dt,{forward:-1});
    assert.ok(s.x<old);
    assert.equal(s.hp,100);
  }
});

test('斜向擦肩可以滑开，受击保护和开地图仍有体积，坐缆车、断线或过期不挡路',()=>{
  const {s,p,step,canWalk,peer,peers}=field({y:96.35});
  Object.assign(p,{mapOpen:true,playerGuard:true});
  assert.ok(!canWalk(p.x,p.y));
  for(let i=0;i<22;i++){
    step(.05,{forward:1});
    assert.ok(Math.hypot(s.x-p.x,s.y-p.y)>=playerSpacing-1e-5);
  }
  assert.ok(s.x>p.x+1&&s.y>96.85);
  p.rideHome=true;
  assert.ok(canWalk(p.x,p.y));
  p.rideHome=false;
  peer.lastSeen=performance.now()-1500;
  assert.ok(canWalk(p.x,p.y));
  peer.lastSeen=performance.now();
  peers.clear();
  assert.ok(canWalk(p.x,p.y));
});

test('跳过头顶后可通行，落在同一位置会分离，不能隔人上板，贴身仍能出拳',()=>{
  const {s,p,step,canWalk,hits}=field();
  p.x=s.x+1.05;
  Object.assign(s.skateboard,{x:s.x+2.1,y:s.y});
  step(.05,{board:true});
  assert.equal(s.skating,false);
  step(.05,{strike:true});
  step(.05);
  assert.deepEqual(hits,[['b','melee']]);
  p.air=2;
  assert.ok(canWalk(p.x,p.y));
  p.air=0;
  p.x=s.x;
  step(.05);
  assert.ok(Math.hypot(s.x-p.x,s.y-p.y)>=playerSpacing);
});

test('双方同时迎面闪避，延迟一帧收到位置后恢复原侧，持续顶住不会反复弹开',()=>{
  const a=field(),b=field({x:37.4,yaw:Math.PI});
  a.p.x=b.s.x;b.p.x=a.s.x;
  const send=(to,from)=>{
    const old=to.peer.target;
    const next={x:from.s.x,y:from.s.y,air:from.s.air,dodge:from.s.dodge};
    to.peer.target=next;
    to.peer.body=peerBody(to.s,old,next);
  };
  for(let i=0;i<15;i++){
    for(const sim of [a,b])sim.step(.12,{forward:1,dodge:!i});
    send(a,b);send(b,a);
    if(i>0)assert.ok(Math.abs(b.s.x-a.s.x-playerSpacing)<.001);
  }
});

test('联机冲撞判定拒绝徒步、闪避、滑板和低速车，只有车头高速接触才撞飞',()=>{
  const a={x:35,y:96,yaw:0,air:0};
  const b={x:35+playerSpacing,y:96,air:0};
  for(const pose of [{running:true},{dodge:.2,dodgeYaw:0},{skating:true,skateSpeed:9,skateYaw:0}]){
    assert.equal(playerImpact({...a,...pose},b,'ram',.35),undefined);
  }
  const truck={ride:5,yaw:0,speed:5.9};
  const driver={...a,driving:true,truck};
  b.x=37.65;
  assert.equal(playerImpact(driver,b,'ram',.35),undefined);
  truck.speed=6;
  assert.deepEqual(playerImpact(driver,b,'ram'),{kind:'launch',yaw:0});
  b.x=32.15;
  assert.equal(playerImpact(driver,b,'ram',.35),undefined);
});

test('驾车会在队友面前停下并撞飞一次，行人也不能穿过队友驾驶的车辆',()=>{
  const truck={ride:5,x:35,y:96,yaw:0,speed:12,tailgate:0};
  const {s,p,step,hits}=field({driving:true,truck});
  p.x=39;
  for(let i=0;i<10;i++)step(.05,{forward:1});
  const gap=vehicleGap(p,truck)+bearRadius;
  assert.ok(gap>=playerSpacing/2&&gap<playerSpacing/2+.17);
  assert.deepEqual(hits,[['b','ram']]);
  assert.equal(s.hp,100);
  const other=field({x:30});
  Object.assign(other.p,{driving:true,truck,x:truck.x});
  for(let i=0;i<35;i++)other.step(.05,{forward:1});
  assert.ok(other.s.x<truck.x-2.7);
});

test('队友接触保留圆形判定与原侧修正，刚好相切和高低错层不改变采样',()=>{
  const self={x:0,y:0,air:0};
  for(const sign of [1,-1]){
    const previous={x:sign,y:0};
    for(const next of [
      {x:sign*playerSpacing,y:0},
      {x:0,y:sign*playerSpacing},
      {x:sign*playerSpacing*.75,y:playerSpacing*.75},
      {x:sign*playerSpacing*.5,y:0,air:1.52},
      {x:-sign*.05,y:.01,rescue:{targetId:'a'}},
    ])assert.equal(peerBody(self,previous,next),next);
    const next=Object.freeze({x:sign*playerSpacing*.5,y:playerSpacing*.5});
    const adjusted=peerBody(self,previous,next);
    assert.ok(Math.abs(adjusted.x-sign*playerSpacing*.75)<1e-12);
    assert.equal(adjusted.y,next.y);
  }
});

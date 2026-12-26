import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSim} from '../packages/simulation/sim.js';
import {AABB,Heightfield,Vec3} from '../packages/physics/bodies.ts';
import {isSaw,stumpHeight,timber} from '../packages/gameplay/harvest.ts';
import {surface} from '../packages/gameplay/travel.ts';

const layout=JSON.parse(readFileSync(new URL('../design/layout.json',import.meta.url)));
const tree={kind:'birch',x:36.9,y:79.6,scale:1};
function setup(kind='birch',options){
  const {state:s,step,resetTimber}=createSim({...layout,...options,bears:[],trees:[{...tree,kind}]});
  Object.assign(s,{x:tree.x-1.5,y:tree.y,yaw:0,axe:5});
  const wait=(n,c={})=>{for(let i=0;i<n;i++)step(.05,c)};
  return {s,step,wait,resetTimber,t:s.trees[0]};
}

test('空手走到车尾也开栏，挡板拦住脚步，离开或上车后收起',()=>{
  const sim=createSim({...layout,loanTruck:true,trees:[],bears:[]}),s=sim.state;
  Object.assign(s,{x:35.4,y:84,yaw:0});
  sim.step(.1);assert.ok(s.truck.tailgate>0&&s.truck.tailgate<1);
  for(let n=0;n<15;n++)sim.step(.05,{forward:1});
  assert.equal(s.truck.tailgate,1);
  assert.ok(s.truck.x-s.x>3.45&&s.boardAction==='上车');
  for(let n=0;n<22;n++)sim.step(.05,{forward:-1});
  assert.equal(s.truck.tailgate,0);
  Object.assign(s,{x:39,y:80.4,yaw:Math.PI/2});
  s.truck.yaw=Math.PI/2;
  for(let n=0;n<10;n++)sim.step(.05);
  assert.equal(s.truck.tailgate,1);
  sim.step(.05,{board:true});
  for(let n=0;n<8;n++)sim.step(.05);
  assert.ok(s.driving&&!s.truck.tailgate);
});

test('靠近开栏仍保持肩扛，右键在原位松手，车外木头不进车斗',()=>{
  for(const pitch of [-.9,.75]){
    const {state:s,step}=createSim({...layout,loanTruck:true,trees:[{...tree,x:32,y:84}],bears:[]});
    const wait=n=>{for(let i=0;i<n;i++)step(1/60)};
    Object.assign(s,{x:30.5,y:84,yaw:0,axe:5,pitch});
    step(.05,{strike:true});wait(180);
    const log=s.drops[0];
    s.x=32.75;
    step(.05,{wood:true});wait(60);
    for(let i=0;i<48;i++)step(1/60,{forward:1});
    wait(15);
    assert.equal(s.woodAction,'放下');
    assert.equal(s.truck.tailgate,1);
    wait(120);
    assert.equal(s.carrying,log);
    assert.ok(Math.abs(log.x-s.x)<.1);
    const pose=()=>[log.x,log.height,log.y,...log.rotation],start=pose();
    step(0,{wood:true});
    assert.deepEqual(pose(),start);
    assert.equal(s.carrying,null);
    wait(90);
    assert.equal(s.drops[0],log);
    assert.equal(s.cargo.length,0);
    assert.ok(log.x<s.truck.x-2.1);
  }
});

// Walk to a world-space point with the current facing, including backing
// up into the bed to put a right-shoulder log on the left side.
function walkTo(s,step,{x,y},jump=false){
  const c=Math.cos(s.yaw),v=Math.sin(s.yaw);
  for(let i=0;i<140;i++){
    const dx=x-s.x,dy=y-s.y,d=Math.hypot(dx,dy);
    if(d<.01)return;
    const stride=Math.max(d,(s.carrying?3.8:5)/30);
    step(1/30,{forward:(dx*c+dy*v)/stride,right:(dy*c-dx*v)/stride,jump:jump&&i===0});
  }
  assert.fail(`走不到 ${x}, ${y}`);
}

test('斜停的小卡车只靠走位和转身摆木，松手落稳后计货，三根可叠放',()=>{
  const yaw=.8,c=Math.cos(yaw),v=Math.sin(yaw);
  const point=(x,z)=>({x:86+x*c-z*v,y:70+x*v+z*c});
  const along=log=>(log.x-86)*c+(log.y-70)*v;
  const sides=[0,-4,4];
  for(const radius of [.235,.272,.32]){
    const trees=sides.map(z=>({...point(-7.5,z),kind:'birch',scale:radius/timber.birch.radius}));
    const {state:s,step}=createSim({...layout,loanTruck:true,trees,bears:[]});
    Object.assign(s.truck,point(0,0),{yaw});
    Object.assign(s,point(-9,0),{yaw,axe:5});
    const tick=(n,input={})=>{for(let i=0;i<n;i++)step(1/30,input)};
    const move=(x,z,jump)=>walkTo(s,step,point(x,z),jump);
    for(const [i,side] of sides.entries()){
      if(i){
        step(.05,{turn:yaw-s.yaw});
        move(-6,0);move(-6,side+1.35);move(-9,side+1.35);move(-9,side);
      }
      tick(1,{strike:true});tick(90);
      const log=s.drops[0];
      assert.ok(Math.abs(log.radius-radius)<1e-6);
      move(-9,side+1.35);move(-6,side+1.35);
      tick(1,{wood:true});tick(30);
      assert.equal(s.carrying,log);
      move(-6,0);
      if(i===1){tick(25,{turn:Math.PI/25});tick(15)}
      move(-3.55,0);tick(18);
      assert.equal(s.truck.tailgate,1);
      // Use the clear stretch outside the yard. Place both bottom logs
      // inboard of the rails and step sideways to drop the third between them.
      const stand=[-.22,.22,-.40][i];
      move(-.62,stand,true);tick(20);
      assert.ok(s.onBed);
      assert.ok(Math.abs(log.axis.x*c+log.axis.z*v)>.98);
      assert.ok(Math.abs(along(log)+.62)<.12);
      assert.equal(s.carrying,log);
      assert.ok(!s.cargo.includes(log));
      const start=[log.x,log.height,log.y];
      step(0,{wood:true});
      assert.deepEqual([log.x,log.height,log.y],start);
      assert.ok(!s.cargo.includes(log));
      tick(65);
      assert.ok(s.cargo.includes(log));
    }
    step(.05,{board:true});tick(35);
    assert.ok(s.driving);
    assert.equal(s.cargo.length,3);
    assert.ok(s.cargo.every(log=>Math.abs(along(log)+.62)<.32));
    assert.ok(s.cargo[2].height>s.cargo[0].height+radius);
  }
});

test('四种木材的耐久和七档伤害按升级顺序增加，最后一击只扣剩余耐久',()=>{
  for(const [kind,hp] of Object.entries({birch:50,oak:100,pine:160,maple:250})){
    for(const [axe,damage] of [[0,1],[1,3],[2,9],[3,15],[7,20],[4,32],[5,52]]){
      const {s,t,wait}=setup(kind);
      s.axe=axe;
      assert.equal(t.wood.hp,hp);
      for(let i=0;i<Math.ceil(hp/damage);i++){
        assert.ok(!t.cut);
        if(isSaw(axe)){
          for(let n=0;n<12&&t.hits===i*damage;n++)wait(1,{strike:true});
        }else{wait(1,{strike:true});wait(9)}
        assert.equal(t.hits,Math.min(hp,damage*(i+1)));
      }
      assert.ok(t.cut&&!s.carrying&&s.drops.length===1);
    }
  }
});

test('打空不计伤害，划痕分别记录高度和朝向，重复击打加深原来的伤口',()=>{
  const {s,t,wait}=setup();s.axe=1;
  const click=hit=>{wait(1,{strike:true,hit});wait(10)};
  click(null);assert.equal(t.hits,0);
  const a={index:0,x:-.21,y:1.8,z:.03},b={...a,y:.65},c={...a,x:.21};
  click(a);click(b);click(c);click(a);
  assert.equal(t.hits,12);
  assert.deepEqual(t.marks.map(m=>[m.x,m.y,m.damage]),[[-.21,.65,3],[.21,1.8,3],[-.21,1.8,6]]);
});

test('原木倒伏后树冠才消退，原木静止在地面，抬起和松手均无瞬移',()=>{
  const {s,t,step,wait,resetTimber}=setup();
  wait(1,{strike:true});wait(2);
  const log=s.drops[0];
  assert.ok(log.falling&&log.axis.y>.9&&t.fall.fade===0);
  assert.ok(Math.abs(log.height-1.2-surface(layout,t.x,t.y)-stumpHeight(t))<.04);
  wait(1,{wood:true});assert.equal(s.carrying,null);
  wait(24);
  assert.ok(!log.falling&&t.fall.fade>0&&t.fall.fade<1);
  wait(44);assert.equal(t.fall,null);
  assert.equal(s.carrying,null);assert.equal(s.drops[0],log);
  assert.ok(Math.abs(log.axis.y)<.08);
  assert.ok(Math.abs(log.height-surface(layout,log.x,log.y)-log.radius)<.05);
  const position=()=>[log.x,log.height,log.y];
  const rest=position();
  wait(30);assert.ok(Math.hypot(...position().map((x,i)=>x-rest[i]))<.04);
  step(0,{wood:true});
  assert.equal(s.carrying,log);assert.deepEqual(position(),rest);
  wait(25);assert.ok(log.height>rest[1]+.6);
  const held=position();
  step(0,{wood:true});
  assert.equal(s.carrying,null);assert.deepEqual(position(),held);
  wait(7);assert.ok(log.height<held[1]-.25);
  resetTimber();wait(10);
  assert.ok(!t.cut&&!t.hits&&!s.drops.length&&!s.cargo.length);
});

test('在车边松手不会自动装车，跳进车斗后可调整位置，装好仍能再抬起',()=>{
  const {s,wait,step}=setup('birch',{loanTruck:true});
  wait(1,{strike:true});wait(60);
  const log=s.drops[0];
  const move=(x,y,jump)=>walkTo(s,step,{x,y},jump);
  move(35.4,81);move(38.38,81);
  wait(1,{wood:true});wait(20);
  assert.equal(s.carrying,log);
  assert.ok(Math.hypot(s.x-s.truck.x,s.y-s.truck.y)<3.4);
  step(0,{wood:true});wait(30);
  assert.equal(s.cargo.length,0);assert.equal(s.drops[0],log);
  assert.ok(log.y<s.truck.y-1);
  wait(1,{wood:true});wait(20);
  move(35.4,81);move(35.4,84);wait(10);
  assert.equal(s.truck.tailgate,1);
  move(38.01,84,true);wait(20);
  assert.ok(s.onBed&&s.carrying===log&&!s.cargo.length);
  const x=log.x;
  move(38.33,84);wait(20);
  assert.ok(log.x>x+.23);
  const held=log.height;
  step(0,{wood:true});
  assert.equal(log.height,held);assert.equal(s.cargo.length,0);
  wait(35);
  assert.equal(s.cargo[0],log);
  assert.ok(log.height<held-.8);
  assert.ok(Math.abs(log.y-s.truck.y)>.07);
  step(0,{wood:true});
  assert.equal(s.carrying,log);assert.equal(s.cargo.length,0);
});

test('地面查询覆盖接缝两边，已访问的远处地块不会进入抛木候选',t=>{
  const {physics,ground}=createSim({...layout,bears:[],trees:[]});
  t.after(()=>physics.reset());
  const add=x=>physics.spawnRemoteLog({x,y:72,height:ground(x,72)+.23,radius:.23});
  const world=physics.getLogBody(add(88)).world;
  for(const x of [104,152,184,200,264])physics.removeLog(add(x));
  function tiles(x){
    const valid=[],h=ground(x,72);
    world.nearby(new AABB({lowerBound:new Vec3(x,h-.02,72),upperBound:new Vec3(x,h+.02,72)}),valid);
    return valid.filter(body=>body.shapes[0] instanceof Heightfield).map(b=>b.position.x).sort((a,b)=>a-b);
  }
  for(let i=0;i<2;i++){
    assert.deepEqual(tiles(88),[80]);
    assert.deepEqual(tiles(96),[80,96]);
    assert.deepEqual(tiles(104),[96]);
    physics.tick(1/60);
  }
});

test('树桥落稳时替换已加载的河床，保留远处地块和原木身份',t=>{
  const {physics,state,ground}=createSim({...layout,bears:[],trees:[]});
  t.after(()=>physics.reset());
  const {x,y}=layout.nodes.M;
  const add=(x,y)=>physics.spawnRemoteLog({x,y,height:ground(x,y)+3,radius:.23,kinematic:true});
  const log=add(x,y),original=physics.getLogBody(log),world=original.world;
  add(88,72);
  function tile(x,y){
    const nearby=[];
    world.nearby(new AABB({lowerBound:new Vec3(x,-40,y),upperBound:new Vec3(x,40,y)}),nearby);
    const matches=nearby.filter(b=>b.shapes[0] instanceof Heightfield);
    assert.equal(matches.length,1);
    return matches[0];
  }
  const river=tile(x,y),distant=tile(88,72),low=ground(x,y);
  Object.assign(state.treeBridge,{phase:'open',progress:1,age:4});
  physics.tick(1/60);
  const deck=tile(x,y);
  assert.notEqual(deck,river);
  assert.equal(tile(88,72),distant);
  assert.ok(ground(x,y)>low);
  assert.equal(deck.shapes[0].data[x-deck.position.x][deck.position.z-y],ground(x,y));
  assert.equal(physics.getLogBody(log),original);
  physics.tick(1/60);
  assert.equal(tile(x,y),deck);
});

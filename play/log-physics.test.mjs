import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSim} from './sim.js';
import {logPhysics} from './log-physics.js';
import {isSaw,stumpHeight} from './harvest.js';
import {surface} from './travel.js';

const layout=JSON.parse(readFileSync(new URL('../design/layout.json',import.meta.url)));
const tree={kind:'birch',x:36.9,y:79.6,scale:1};
function setup(kind='birch'){
  const {state:s,step,resetTimber}=createSim({...layout,bears:[],trees:[{...tree,kind}]});
  Object.assign(s,{x:tree.x-1.5,y:tree.y,yaw:0,axe:5});
  const wait=(n,c={})=>{for(let i=0;i<n;i++)step(.05,c)};
  return {s,step,wait,resetTimber,t:s.trees[0]};
}

test('空手走到车尾也开栏，挡板拦住脚步，离开或上车后收起',()=>{
  const sim=createSim({...layout,trees:[],bears:[]}),s=sim.state;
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

test('从肩上将原木推过打开的后栏，落稳后计货，G 仍可在车尾放下',()=>{
  for(const drop of [false,true]){
    const {state:s,step}=createSim({...layout,trees:[{...tree,x:32,y:84}],bears:[]});
    const wait=n=>{for(let i=0;i<n;i++)step(1/60)};
    Object.assign(s,{x:30.5,y:84,yaw:0,axe:5});
    step(.05,{strike:true});wait(180);
    const log=s.drops[0];
    s.x=32.75;
    step(.05,{wood:true});wait(60);
    for(let i=0;i<48;i++)step(1/60,{forward:1});
    wait(15);
    assert.equal(s.woodAction,'装车');
    assert.equal(s.truck.tailgate,1);
    const shoulder=log.height,start=log.x;
    step(0,drop?{drop:true}:{wood:true});
    assert.equal(log.x,start);
    assert.equal(s.loading,!drop);
    if(drop){
      wait(90);assert.equal(s.drops[0],log);assert.equal(s.cargo.length,0);continue;
    }
    let crossed=false;
    for(let n=0;n<105;n++){
      step(1/60);
      if(log.x>s.truck.x-2.1)crossed=true;
      if(!crossed)assert.equal(s.cargo.length,0);
      assert.ok(log.height<shoulder+.1);
    }
    assert.ok(crossed&&!s.carrying&&!s.loading);
    assert.equal(s.cargo[0],log);
    step(.05,{board:true});wait(24);
    assert.ok(s.driving&&!s.truck.tailgate&&s.cargo[0]===log);
  }
});

test('斜停的小卡车从后方连续装三根木头，细木并排，粗木可叠放',()=>{
  const map={width:192,height:128},yaw=.8,c=Math.cos(yaw),v=Math.sin(yaw);
  const point=(x,z)=>({x:48+x*c-z*v,y:85+x*v+z*c});
  for(const radius of [.235,.272,.32]){
    const s={air:0,yaw,pitch:0,ride:5,capacity:3,truck:{...point(0,0),yaw},drops:[],cargo:[]};
    const physics=logPhysics(map,s,()=>[],()=>{});
    const tick=n=>{for(let i=0;i<n;i++)physics.tick(1/30,{})};
    for(const side of [0,-4,4]){
      Object.assign(s,point(-9,side));
      physics.fell({...point(-7.5,side),wood:{hp:1,radius,value:8}});
      tick(90);
      const log=s.drops[0];
      assert.ok(physics.pick(log));
      Object.assign(s,point(-6,side));tick(30);
      for(let n=1;n<=30;n++){
        Object.assign(s,point(-6+2.4*n/30,side*(1-n/30)));tick(1);
      }
      tick(15);assert.ok(physics.load());tick(65);
      assert.ok(s.cargo.includes(log));
    }
    s.driving=true;tick(30);
    assert.equal(s.cargo.length,3);
    assert.ok(s.cargo.every(log=>Math.abs((log.x-48)*c+(log.y-85)*v+.62)<.32));
  }
});

test('四种木材的耐久和七档伤害按升级顺序增加，最后一击只扣剩余耐久',()=>{
  for(const [kind,hp] of Object.entries({birch:50,oak:100,pine:160,maple:250})){
    for(const [axe,damage] of [[0,1],[1,3],[2,7],[3,12],[7,20],[4,32],[5,52]]){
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
  step(0,{drop:true});
  assert.equal(s.carrying,null);assert.deepEqual(position(),held);
  wait(7);assert.ok(log.height<held[1]-.25);
  resetTimber();wait(10);
  assert.ok(!t.cut&&!t.hits&&!s.drops.length&&!s.cargo.length);
});

test('在车边松手不会自动装车，抬过栏板后可调整位置，装好仍能再抬起',()=>{
  const {s,wait,step}=setup();
  wait(1,{strike:true});wait(60);
  const log=s.drops[0];
  Object.assign(s,{x:38.38,y:78,yaw:Math.PI/2,pitch:.48});
  wait(1,{wood:true});wait(20);
  wait(15,{forward:1});wait(14);
  wait(1,{reach:-.49});wait(14);
  assert.ok(Math.hypot(s.x-s.truck.x,s.y-s.truck.y)<3.4);
  step(0,{wood:true});wait(30);
  assert.equal(s.cargo.length,0);assert.equal(s.drops[0],log);
  assert.ok(log.y<s.truck.y-1);
  wait(1,{wood:true});wait(20);
  wait(6,{forward:1});wait(20);
  const y=log.y;
  wait(1,{reach:.32});wait(20);
  assert.ok(log.y>y+.23);
  const held=log.height;
  step(0,{drop:true});
  assert.equal(log.height,held);assert.equal(s.cargo.length,0);
  wait(35);
  assert.equal(s.cargo[0],log);
  assert.ok(log.height<held-.8);
  assert.ok(Math.abs(log.y-s.truck.y)>.07);
  step(0,{wood:true});
  assert.equal(s.carrying,log);assert.equal(s.cargo.length,0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {logPhysics} from '../packages/physics/log-physics.js';
import {gates,truckBase,truckPitch,truckDeck} from '../packages/gameplay/tailgate.js';

const layout={width:192,height:128},rear=gates[5].x;
function parked({x=39,y=84,yaw=0,fps=60,blocked=false}={}){
  const c=Math.cos(yaw),v=Math.sin(yaw),truck={x,y,yaw,tailgate:0};
  const point=(along,side)=>({x:x+along*c-side*v,y:y+along*v+side*c});
  const s={air:0,yaw,pitch:0,ride:5,truck,drops:[],cargo:[]};
  // A fixed crossbar in the bed simulates a blocked path to the cab.
  const wall={ax:x-.52,ay:y-1,dx:0,dy:2,r:.08,hop:2};
  const physics=logPhysics(layout,s,()=>blocked?[wall]:[],()=>{});
  const wait=seconds=>{
    for(let i=0;i<Math.round(fps*seconds);i++)physics.tick(1/fps,{});
  };
  function local(log){
    const pitch=truckPitch(layout,truck),up=log.height-truckBase(layout,truck);
    const dx=log.x-truck.x,dz=log.y-truck.y,along=dx*c+dz*v;
    const co=Math.cos(pitch),si=Math.sin(pitch);
    const axis=(log.axis.x*c+log.axis.z*v)*co+log.axis.y*si;
    const extent=1.2*Math.abs(axis)+log.radius*Math.sqrt(Math.max(0,1-axis*axis));
    const center=along*co+up*si;
    return {x:center,tail:center-extent,head:center+extent,height:up*co-along*si};
  }
  function place(position,radius=.235){
    Object.assign(s,point(-9,0));
    physics.fell({...point(-7.5,0),wood:{hp:1,radius,value:8}});
    wait(3);
    const log=s.drops[0],side=-(.34+.8*radius);
    assert.ok(physics.pick(log));
    Object.assign(s,point(-5.5,side));wait(1);
    Object.assign(s,{onBed:true,air:.8});wait(.4);
    for(let i=1;i<=fps;i++){
      Object.assign(s,point(-5.5+(position-.04+5.5)*i/fps,side));
      physics.tick(1/fps,{});
    }
    wait(.6);physics.release();wait(1.3); // Include sleeping cylinders.
    return log;
  }
  return {s,point,local,place,wait};
}

test('原木伸出半截时上车或走远，后栏沿车斗推回同一根木头再关严',()=>{
  for(const options of [{fps:60},{yaw:2.54,fps:30},{x:45,y:57,yaw:1.1,fps:20}]){
    const {s,point,local,place,wait}=parked(options);
    const log=place(rear,options.yaw?.302:.235),start=local(log);
    assert.ok(start.tail<rear-1&&start.head>rear+.8);
    assert.equal(s.truck.tailgate,1);
    if(options.fps===60){
      assert.ok(s.cargo.includes(log)&&log.loose,'平放后栏也能支承露尾木头');
      s.driving=true;
    }else Object.assign(s,point(-7,0),{onBed:false,air:0});
    wait(.25);
    const moving=local(log);
    assert.ok(s.truck.tailgate>0&&s.truck.tailgate<1);
    assert.ok(moving.x>start.x+.1&&moving.tail<rear,'不能瞬移入斗');
    for(let i=0;i<15;i++){
      wait(.1);
      const p=local(log);
      assert.ok(p.height<1.5&&p.head<truckDeck.front+.02,'不能抛飞或穿进车头');
    }
    assert.equal(s.truck.tailgate,0);
    assert.ok(local(log).tail>=rear+.07);
    assert.ok(s.cargo.length===1&&s.cargo[0]===log&&!s.drops.includes(log));
  }
});

test('原木前方有硬障碍时后栏停住，重新接近车尾能再次开栏',()=>{
  const {s,local,place,wait}=parked({blocked:true});
  const log=place(rear);
  s.driving=true;wait(2);
  const blocked=local(log);
  assert.ok(s.truck.tailgate>.5&&s.truck.tailgate<1);
  assert.ok(blocked.head<-.57&&blocked.tail<rear-.5&&blocked.height<1.5);
  s.driving=false;wait(.5);
  assert.equal(s.truck.tailgate,1);
});

test('完全在斗内的原木不会被后栏吸到固定位置',()=>{
  const {s,local,place,wait}=parked();
  const log=place(-.67),before=local(log);
  s.driving=true;wait(1);
  assert.equal(s.truck.tailgate,0);
  assert.ok(Math.abs(local(log).x-before.x)<.02);
});

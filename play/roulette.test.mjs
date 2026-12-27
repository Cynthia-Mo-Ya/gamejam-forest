import test from 'node:test';
import assert from 'node:assert/strict';
import {Color,Raycaster,Vector3} from './vendor/three.module.min.js';
import {createRoulette} from './render/town/roulette.ts';
import {bets,pockets,spinSeconds,wheelDepth,wheelHeight,wheelU} from '../packages/gameplay/casino.ts';
import {dividerTimes} from '../packages/gameplay/roulette-motion.ts';

const step=2*Math.PI/pockets.length;
function fixture(){
  const wheel=createRoulette({at:(u,v,h)=>[v,h,u]});
  const {root}=wheel,rotor=root.getObjectByName('Rotor'),ball=root.getObjectByName('Pearl');
  const radius=()=>Math.hypot(ball.position.x,ball.position.z);
  const angle=()=>Math.atan2(ball.position.z,ball.position.x);
  return {...wheel,rotor,ball,radius,angle};
}

test('连续转动时无跳变，37 个结果均朝向来客，弹珠接触对应颜色的格底',()=>{
  const {root,rotor,ball,begin,roll,angle}=fixture();
  assert.deepEqual(root.position.toArray(),[wheelDepth,wheelHeight,wheelU]);
  assert.equal(pockets.length,37);
  const ray=new Raycaster(),down=new Vector3(0,-1,0);
  for(let j=0;j<37;j++){
    const index=j*17%37,from=ball.position.clone(),start=rotor.rotation.y;
    begin(index);roll(0);
    assert.ok(ball.position.distanceTo(from)<1e-10&&Math.abs(rotor.rotation.y-start)<1e-10);
    roll(.14);assert.ok(rotor.rotation.y<start-.2);
    roll(1);root.updateMatrixWorld();
    assert.equal(root.getObjectByName('Bowl').rotation.y,0);
    assert.ok(ball.position.x<-.7&&Math.abs(ball.position.z)<1e-9);
    assert.ok(Math.cos(angle()+rotor.rotation.y-index*step)>1-1e-10);
    ray.set(ball.getWorldPosition(new Vector3()),down);
    const hit=ray.intersectObject(rotor,true)[0];
    assert.ok(Math.abs(hit.distance-ball.geometry.parameters.radius)<1e-5);
    const tint=new Color().fromBufferAttribute(hit.object.geometry.attributes.color,hit.face.a);
    assert.equal(tint.getHex(),new Color(bets[pockets[index]].color).getHex());
  }
});

test('外圈逆向快转后平滑入槽，近侧分隔碰撞持续三秒以上，逐次放慢、降低',()=>{
  const {rotor,ball,begin,roll,angle,radius}=fixture();
  const index=36;
  begin(index);
  const delta=t=>{
    roll(t);const from=angle();roll(t+.001);
    return Math.atan2(Math.sin(angle()-from),Math.cos(angle()-from));
  };
  assert.ok(delta(.08)<delta(.3)&&delta(.3)<delta(.46)&&delta(.46)<0);
  roll(.3);assert.ok(radius()>1.18);
  roll(.46);assert.ok(radius()>1&&radius()<1.13);
  assert.ok((dividerTimes.at(-1)-dividerTimes[0])*spinSeconds>=3);
  let height=Infinity,interval=0;
  for(const [i,t] of dividerTimes.entries()){
    roll(t);
    assert.ok(ball.position.x<0&&radius()<.9);
    const divider=index+dividerTimes.length-i-.5;
    assert.ok(Math.cos(angle()+rotor.rotation.y-divider*step)>1-1e-10);
    assert.ok(ball.position.y<height);
    height=ball.position.y;
    if(i){
      assert.ok(t-dividerTimes[i-1]>interval);
      interval=t-dividerTimes[i-1];
    }
  }
});

test('收尾没有吸附，珠子在最后一格中回弹并停稳，帧率不影响轨迹',()=>{
  const {ball,begin,roll,radius}=fixture();
  begin(17);roll(1);
  const end=ball.position.clone(),rest=radius();
  let min=rest,max=rest;
  roll(.5);
  for(let i=501;i<=1000;i++){
    const before=ball.position.clone();
    roll(i/1000);
    assert.ok(ball.position.distanceTo(before)<.015);
    if(i>dividerTimes.at(-1)*1000){
      min=Math.min(min,radius());max=Math.max(max,radius());
    }
  }
  assert.ok(min<rest-.005&&max>rest+.012);
  assert.ok(ball.position.distanceTo(end)<1e-10);
  roll(.997);assert.ok(ball.position.distanceTo(end)<.0001);
});

test('同一个结果可以停在近侧的不同方位，偏移后仍在对应格心',()=>{
  const {rotor,ball,begin,roll,angle}=fixture();
  for(const offset of [-.324,.01,.324]){
    const from=ball.position.clone();
    begin(4,offset);roll(0);
    assert.ok(ball.position.distanceTo(from)<1e-10);
    roll(1);
    assert.ok(Math.cos(angle()-Math.PI-offset)>1-1e-10);
    assert.ok(Math.cos(angle()+rotor.rotation.y-4*step)>1-1e-10);
  }
});

test('瓷球受场景光照，离开盘面时接触影变淡，落袋后回到球下',()=>{
  const {root,ball,begin,roll}=fixture(),shadow=root.getObjectByName('BallContact');
  assert.ok(ball.material.isMeshStandardMaterial&&ball.castShadow&&ball.receiveShadow);
  assert.equal(ball.material.emissive.getHex(),0);
  begin(1);roll(dividerTimes[0]);
  const airborne=shadow.material.opacity,width=shadow.scale.x;
  roll(1);
  assert.ok(airborne<shadow.material.opacity&&width>shadow.scale.x);
  assert.equal(shadow.position.x,ball.position.x);
  assert.equal(shadow.position.z,ball.position.z);
  assert.ok(Math.abs(ball.position.y-shadow.position.y-ball.geometry.parameters.radius)<.004);
});

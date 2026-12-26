import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from './vendor/three.module.min.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {petCatalog} from '../packages/gameplay/pet-catalog.ts';
import {companion} from './render/actors/stock-view.js';
import {createPetFollow} from '../packages/gameplay/pet-follow.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

test('原地转身、环视、跳跃不会搬动伙伴，跑步和滑板能拉开距离，伙伴加速追上再停稳',()=>{
  for(const dt of [1/60,1/30,1/20]){
    const {step}=createPetFollow(),s={x:43,y:100,yaw:0};
    const start={...step(0,s)};
    Object.assign(s,{yaw:Math.PI,viewYaw:1.37,air:1.2});
    for(let i=0;i<30;i++)assert.deepEqual(step(dt,s),start);
    let last={...start},walkLag=0;
    for(const speed of [5,8,9]){
      let peak=0;
      for(let i=0;i<2/dt;i++){
        s.x+=speed*dt;
        const pet=step(dt,s);
        assert.ok(distance(pet,last)<=12*dt+1e-8);
        if(i===0)assert.ok(distance(pet,last)<speed*dt);
        peak=Math.max(peak,pet.speed);
        last={...pet};
      }
      assert.ok(peak>speed);
      assert.ok(Math.cos(last.yaw)>.99&&last.x<s.x);
      if(speed===5)walkLag=s.x-last.x;
      else assert.ok(s.x-last.x>walkLag);
      assert.deepEqual(step(0,s),last);
      for(let i=0;i<1.5/dt;i++)last={...step(dt,s)};
      assert.equal(last.speed,0);
      assert.ok(distance(last,s)>.8&&distance(last,s)<1.25);
    }
  }
});

test('绕墙经过拐角，伙伴沿玩家的来路跟上，召回后从工作点跑回',()=>{
  const walk=(x,y)=>x<1||x>2||y>2.5;
  const {step,reset}=createPetFollow(walk),s={x:0,y:0,yaw:0};
  let prev={...step(0,s)};
  for(const [dx,dy] of [[0,3],[3,0],[0,-3],[0,0],[0,0]]){
    for(let i=0;i<24;i++){
      s.x+=dx/24;s.y+=dy/24;
      const p=step(1/60,s);
      assert.ok(walk(p.x,p.y)&&distance(prev,p)<=.201);
      prev={...p};
    }
  }
  assert.ok(distance(prev,s)<1.35);
  const job={x:3,y:1,yaw:.75,elapsed:.5};
  step(.01,s,job);
  for(let i=0;i<40;i++){
    s.x+=.14;
    const p=step(.02,s,job);
    assert.equal(distance(p,job),0);
  }
  const returning=step(.02,s);
  assert.ok(distance(returning,job)>0&&distance(returning,job)<.1);
  for(let i=0;i<75;i++)step(.02,s);
  assert.ok(distance(returning,s)<1.35);
  reset();
  s.x+=3;
  assert.ok(distance(step(0,s),s)<1.35);
  s.x+=100;
  assert.ok(distance(step(.016,s),s)<1.35);
});

test('斜坡跟随时三只地面伙伴交替迈步，啄木鸟低飞追赶，停下原地振翅悬停',async()=>{
  const loader=new GLTFLoader().register(()=>({name:'SkipImages',loadTexture:async()=>new T.Texture()}));
  const ground=(x,y)=>.21*(x-96)-.13*(y-64);
  const v=new T.Vector3();
  function clearance(actor){
    let low=Infinity;
    actor.updateMatrixWorld(true);
    actor.traverse(mesh=>{
      if(!mesh.isSkinnedMesh)return;
      for(let i=0;i<mesh.geometry.attributes.position.count;i++){
        mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld);
        low=Math.min(low,v.y-ground(v.x+96,v.z+64));
      }
    });
    return low;
  }
  for(const {id} of petCatalog){
    const bytes=readFileSync(new URL(`../assets/pets/${id}.glb`,import.meta.url));
    const rig=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
    const display=new T.AnimationMixer(rig.scene);
    display.clipAction(rig.animations.find(c=>c.name==='Idle')).play();
    display.update(.7);
    rig.scene.position.set(100,2,20);
    rig.scene.rotation.y=2.5;
    const actor=companion(id,{[id]:rig}),s={x:96,y:64,yaw:.39};
    const tick=(dt=1/30)=>actor.userData.tick(dt,s,ground);
    tick();
    const bird=id==='Woodpecker',frog=id==='Naiwa',foot=id==='Maodie'?'HindPaw':'Foot';
    if(bird)assert.ok(clearance(actor)>.38,'啄木鸟换出时就应悬停');
    else assert.ok(Math.abs(clearance(actor))<.002,id+' 站立');
    const localY=name=>actor.worldToLocal(actor.getObjectByName(name).getWorldPosition(v)).y;
    const feet=bird?[]:id==='Maodie'?['HindPawL','HindPawR','FrontPawL','FrontPawR']:['FootL','FootR'];
    const paws=feet.map(name=>({bone:actor.getObjectByName(name),rest:localY(name)}));
    let left=false,right=false;
    for(let i=0;i<50;i++){
      s.x+=1.5/30;
      tick();
      if(bird){
        assert.ok(clearance(actor)>.1,'啄木鸟慢速跟随时不能落地');
        continue;
      }
      if(i<20)continue;
      assert.ok(Math.abs(clearance(actor))<.003,id+' 慢走时应有脚掌支撑');
      const diff=localY(foot+'L')-localY(foot+'R');
      left||=diff>.03;
      right||=diff<-.03;
    }
    if(!bird)assert.ok(left&&right,id+' 应左右交替抬脚');

    // At speed the paws leave the ground briefly between strides. Check
    // actual skinned vertices on the slope, including each landing.
    let airborne=0,landings=0,peak=0,planted=0;
    for(let i=0;i<90;i++){
      s.x+=8/60;
      tick(1/60);
      if(i<30)continue;
      const low=clearance(actor);
      assert.ok(low>-.002&&low<(bird?.3:frog?.17:.075),id+' 追赶时距地 '+low);
      peak=Math.max(peak,low);
      if(bird)assert.ok(low>.05,'啄木鸟追赶时应保持低飞');
      else if(low<.004){
        if(airborne)landings++;
        airborne=0;
      }else{
        assert.ok(++airborne<(frog?21:11),id+' 腾空过久');
      }
      // Measure the same paw in world space across consecutive stance frames.
      for(const paw of paws){
        const point=paw.bone.getWorldPosition(new T.Vector3());
        const down=actor.worldToLocal(v.copy(point)).y-paw.rest<.001;
        if(down&&paw.previous){
          assert.ok(paw.previous.distanceTo(point)<.01,id+' 支撑脚打滑');
          planted++;
        }
        paw.previous=down?point:null;
      }
    }
    if(!bird){
      assert.ok(planted>=5,id+' 追跑时应有稳定支撑');
      assert.ok(landings>=(frog?3:5),id+' 应周期性落地');
      assert.ok(peak>(frog?.09:.025),id+' 应蹬地追跑');
    }
    const bones=actor.getObjectByProperty('isSkinnedMesh',true).skeleton.bones;
    const pose=()=>bones.flatMap(b=>[...b.position.toArray(),...b.quaternion.toArray()]);
    const running=pose();
    tick(0);
    assert.deepEqual(pose(),running,id+' 暂停时保持原动作');
    for(let i=0;i<54;i++){
      tick();
      if(bird)assert.ok(clearance(actor)>.1,'低飞减速时不能触地');
    }
    if(!bird){
      assert.ok(Math.abs(clearance(actor))<.002,id+' 停步');
      continue;
    }
    const wing=actor.getObjectByName('Wing_L').quaternion;
    const start=wing.clone(),anchor=actor.position.clone();
    let beat=0;
    for(let i=0;i<60;i++){
      tick();
      const low=clearance(actor);
      assert.ok(low>.38&&low<.6,'悬停高度异常 '+low);
      assert.deepEqual(actor.position,anchor,'振翅时不得漂离停留点');
      assert.equal(actor.rotation.z,0,'悬停时身体不跟着斜坡歪');
      beat=Math.max(beat,start.angleTo(wing));
    }
    assert.ok(beat>.5,'悬停时应持续振翅');
    actor.userData.reset();
    tick(0);
    assert.ok(clearance(actor)>.38,'重新出现时直接悬停');
  }
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {PerspectiveCamera,Scene,Texture,Vector3} from './vendor/three.module.min.js';
import {guardian} from './render/actors/bears.js';
import {bearImpact} from './render/actors/hit-effects.ts';
import {createPursuit} from '../packages/simulation/pursuit.ts';

const bytes=readFileSync(new URL('../assets/bears/ranger.glb',import.meta.url));
const loader=new GLTFLoader().register(()=>({name:'TestCoat',loadTexture:async()=>new Texture()}));
const asset=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');

function sample(hit,time,duration,denimYaw=0,yaw=0){
  const bear=guardian('ranger',asset),actor=bear.children[0];
  const b={denimHit:hit,denimTime:time,denimDuration:duration,denimYaw,yaw};
  bear.userData.animate(1/60,b);
  bear.updateMatrixWorld(true);
  return {bear,actor,b};
}
function differs(a,b){return a.some((v,i)=>Math.abs(v-b[i])>1e-5)}
const point=(bear,name)=>bear.getObjectByName(name).getWorldPosition(new Vector3());

for(const [hit,duration] of [['punch',.38],['tool',.42]]){
  test(hit+' 命中 50 毫秒内仰头，随后退肩抬爪，以后腿承重再踏稳',()=>{
    const {bear,b}=sample(hit,duration,duration,Math.PI);
    const base=sample(null,0,0).bear;
    for(let frame=1;frame<=Math.ceil(duration*100);frame++){
      const t=frame/100,stun=hit==='tool'?Math.max(0,.34-t):0;
      bear.userData.animate(.01,{...b,denimTime:duration-t,stun});
      base.userData.animate(.01,{stun});
      const jaw=point(bear,'Jaw'),rest=point(base,'Jaw');
      if(frame===5)assert.ok(jaw.y>rest.y+.46&&jaw.z<rest.z-.06);
      if(frame===9)assert.ok(jaw.y>rest.y+(hit==='tool'?.78:.67));
      if(frame===Math.round(duration*70))assert.ok(jaw.y<rest.y-.1,'踏稳后头部短暂下沉');
      for(const side of ['L','R']){
        const shoulder='UpperArm_'+side,paw='FrontPaw_'+side,hind='HindPaw_'+side;
        assert.ok(point(bear,hind).distanceTo(point(base,hind))<1e-6,'后脚不滑动');
        if(frame===9){
          assert.ok(point(bear,shoulder).z<point(base,shoulder).z-.2);
          assert.ok(point(bear,paw).y>point(base,paw).y+.2);
        }
        if(t>=duration*.67)assert.ok(point(bear,paw).distanceTo(point(base,paw))<.01,'落地后前爪稳住');
      }
    }
  });
  test(hit+' 侧击时头、肩顺着力道侧偏，连击衔接不跳回原位',()=>{
    const yaw=.9;
    for(const side of [-1,1]){
      const {bear,b}=sample(hit,duration-.09,duration,yaw-side*Math.PI/2,yaw);
      const jaw=point(bear,'Jaw');
      assert.ok(jaw.x*side>.4);
      assert.ok(point(bear,'Neck').x*side>.14);
      bear.userData.animate(0,{...b,denimTime:duration});
      assert.ok(point(bear,'Jaw').distanceTo(jaw)<.01);
    }
  });
}

test('抛木砸中后立即仰头，眩晕中星星旋转，恢复时隐藏',()=>{
  const {bear,actor,b}=sample('log',2.5,2.5,Math.PI);
  const stars=bear.children.find(child=>child!==actor);
  const base=sample(null,0,0).bear;
  for(const elapsed of [.09,.6,1.8,2.5]){
    const stun=2.5-elapsed;
    const before=stars.children[0].position.clone();
    bear.userData.animate(1/60,{...b,denimTime:stun,stun});
    base.userData.animate(1/60,{stun});
    const dy=point(bear,'Jaw').y-point(base,'Jaw').y;
    assert.ok(elapsed===.09?dy>.7:Math.abs(dy)<1e-6);
    assert.equal(stars.visible,stun>0);
    if(elapsed>.1&&stun>0){
      assert.ok(stars.children[0].position.distanceTo(before)>.15);
      assert.ok(stars.children.every(o=>o.scale.x>.95&&o.position.y>2.2));
    }
  }
});

test('夹晕或原木砸晕后每次追打都仰头、闪光、响一声，原有星星和眩晕照常消退',()=>{
  for(const kind of ['clamp','log']){
    const b={kind:'ranger',x:2,y:0,yaw:Math.PI},hits=[];
    const s={x:0,y:0,yaw:0,hp:100,bears:[b],drops:[],cargo:[],trees:[]};
    const p=createPursuit(s,()=>false,()=>{},()=>{},()=>false,
      (name,data)=>{if(name==='bearHit')hits.push(data.melee)});
    if(kind==='clamp')assert.ok(p.denimHit(b,'clamp'));
    else{
      assert.ok(p.hitWithLog(b,{}));
      p.withdraw(b); // The original thrower left before the next hit.
    }
    p.tick(.5);
    hits.length=0;
    const bear=guardian('ranger',asset),base=guardian('ranger',asset);
    const scene=new Scene(),camera=new PerspectiveCamera(),show=bearImpact(scene,bear);
    const stars=bear.children[1],burst=scene.children[0];
    function frame(dt){
      p.tick(dt);
      bear.userData.animate(dt,b);
      base.userData.animate(dt,{...b,followUp:null});
      show(b,camera,true);
      return point(bear,'Jaw').distanceTo(point(base,'Jaw'));
    }
    for(const melee of ['punch','tool','punch']){
      const before=[b.stun,b.denimTime,b.denimYaw,b.resist,b.heartDamage,b.heartTime];
      assert.ok(melee==='tool'?p.hitWithTool(b):p.punch(b));
      assert.deepEqual([b.stun,b.denimTime,b.denimYaw,b.resist,b.heartDamage,b.heartTime],before);
      assert.equal(b.denimHit,kind);
      assert.ok(frame(.08)>.4&&burst.visible&&stars.visible);
      assert.ok(burst.position.x<0);
      assert.deepEqual(bear.children[0].scale,base.children[0].scale);
      frame(.18);
      assert.ok(!burst.visible&&stars.visible);
    }
    assert.deepEqual(hits,['punch','tool','punch']);
    assert.ok(frame(.17)<1e-6&&stars.visible);
    frame(b.stun);
    assert.ok(!stars.visible&&!burst.visible);
  }
});

test('拳头和工具交替命中不会叠加骨骼偏移或残留眩晕特效',()=>{
  const {bear,actor,b}=sample('clamp',.8,1.5);
  const stars=bear.children.find(child=>child!==actor);
  assert.ok(stars.visible);
  const control=sample(null,0,0).bear;
  for(let frame=0;frame<30;frame++){
    const gait={walking:true,stride:3,gait:frame/20};
    const punch=frame%12<6,duration=punch?.38:.42;
    bear.userData.animate(1/60,{...gait,denimHit:punch?'punch':'tool',denimYaw:Math.PI/2,
      denimDuration:duration,denimTime:duration-frame%6/60});
    control.userData.animate(1/60,gait);
    assert.ok(!stars.visible);
  }
  bear.userData.animate(1/60,{...b,denimTime:0});
  control.userData.animate(1/60,{});
  actor.traverse(part=>{
    if(part.isBone)assert.deepEqual(part.quaternion.toArray(),control.getObjectByName(part.name).quaternion.toArray(),part.name);
  });
  assert.deepEqual(actor.scale.toArray(),control.children[0].scale.toArray());
});

test('夹住熊会挤扁抬爪，结束后骨骼和比例完全复原',()=>{
  const {bear,actor,b}=sample('clamp',1.28,1.5);
  const idle=sample(null,0,0);
  const left=bear.getObjectByName('UpperArm_L'),idleLeft=idle.bear.getObjectByName('UpperArm_L');
  assert.ok(actor.scale.x<actor.scale.y,'夹中应有横向挤压');
  assert.ok(differs(left.quaternion.toArray(),idleLeft.quaternion.toArray()),'前爪链应抬起');
  b.denimTime=0;bear.userData.animate(1/60,b);
  assert.deepEqual(actor.scale.toArray(),idle.actor.scale.toArray(),'结束后比例复原');
});

test('回旋熊翻滚并在落地段回弹，白烟熊耸肩甩头且不会串姿势',()=>{
  const spin=sample('spin',.46,.8),gas=sample('gas',.35,.7);
  assert.ok(Math.abs(spin.actor.rotation.y)>1,'回旋时应可见翻滚');
  assert.ok(Math.abs(gas.bear.getObjectByName('Head').quaternion.y)>1e-4,'白烟时应甩头');
  const {bear,actor,b}=gas;
  b.denimTime=0;bear.userData.animate(1/60,b);
  assert.ok(Math.abs(actor.position.y)<1e-7,'白烟结束不保留垂直偏移');
  assert.ok(Math.abs(actor.rotation.x)<1e-7&&Math.abs(actor.rotation.z)<1e-7,'结束不保留翻倒姿势');
});

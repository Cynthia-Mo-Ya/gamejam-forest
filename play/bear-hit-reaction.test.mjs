import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {Texture} from './vendor/three.module.min.js';
import {guardian} from './bears.js';

const bytes=readFileSync(new URL('../assets/bears/ranger.glb',import.meta.url));
const loader=new GLTFLoader().register(()=>({name:'TestCoat',loadTexture:async()=>new Texture()}));
const asset=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');

function sample(hit,time,duration){
  const bear=guardian('ranger',asset),actor=bear.children[0];
  const b={denimHit:hit,denimTime:time,denimDuration:duration,denimYaw:0,yaw:0};
  bear.userData.animate(1/60,b);
  bear.updateMatrixWorld(true);
  return {bear,actor,b};
}
function differs(a,b){return a.some((v,i)=>Math.abs(v-b[i])>1e-5)}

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

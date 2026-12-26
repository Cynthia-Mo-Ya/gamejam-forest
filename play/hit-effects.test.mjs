import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from './vendor/three.module.min.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {logger} from './render/actors/logger.js';
import {bearImpact,playerHitEffect} from './render/actors/hit-effects.js';

const camera=new T.PerspectiveCamera(70,16/9,.04,620);
camera.position.set(4,3,2);
camera.lookAt(0,1,0);
camera.updateMatrixWorld();
const bytes=readFileSync(new URL('../assets/characters/doudou.glb',import.meta.url));
async function fixture(){
  const asset=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  const scene=new T.Scene(),{root}=logger(asset);
  scene.add(root);
  const body=root.getObjectByName('DoudouBody').material;
  const jeans=root.getObjectByName('Denim_Level_2').material;
  const mitten=new T.MeshStandardMaterial(),tool=new T.MeshStandardMaterial();
  mitten.color=body.color;
  root.add(new T.Mesh(new T.BufferGeometry(),mitten),new T.Mesh(new T.BufferGeometry(),tool));
  const fx=playerHitEffect(scene,root);
  const burst=scene.children.at(-1);
  const s={yaw:0,hp:74,thirdPerson:true,bearRecoil:{yaw:Math.PI,duration:.4,left:.38}};
  return {scene,s,fx,body,jeans,mitten,tool,burst};
}

test('受击白闪只作用于本人的身体、衣服和手，金色星芒随击退消散，肤色保留',async()=>{
  const {s,fx,body,jeans,mitten,tool,burst}=await fixture();
  const teammate=await fixture();
  body.color.setHex(0x328673);
  fx.show(s,camera,true);
  assert.ok(burst.visible&&burst.position.x>0);
  for(const {emissive:e} of [body,jeans,mitten])assert.ok(e.r>.85&&e.r===e.g&&e.g===e.b);
  assert.equal(tool.emissive.getHex(),0);
  assert.equal(teammate.body.emissive.getHex(),0);
  s.bearRecoil.left=.3;fx.show(s,camera,true);
  assert.ok(body.emissive.r>0&&body.emissive.r<.6);
  s.bearRecoil.left=.22;fx.show(s,camera,true);
  assert.equal(body.emissive.getHex(),0);
  assert.ok(burst.visible);
  s.bearRecoil.left=.12;fx.show(s,camera,true);
  assert.ok(!burst.visible);
  assert.equal(body.color.getHex(),0x328673);
});

test('第一人称火花在准星下方，预警不闪，关闭特效、复位和队友退出立即清理',async()=>{
  const {scene,s,body,burst,fx}=await fixture();
  s.thirdPerson=false;
  fx.show(s,camera,true);
  const center=burst.position.clone().project(camera);
  assert.ok(Math.abs(center.x)>.3&&Math.abs(center.x)<.6&&center.y<-.4&&center.y>-.8&&center.z<1);
  s.yaw=.22;s.bearRecoil.left=.35;fx.show(s,camera,true);
  assert.ok(center.distanceTo(burst.position.clone().project(camera))<1e-6);
  fx.show(s,camera,false);
  assert.ok(!burst.visible&&body.emissive.r===0);
  fx.show({windup:.3,hp:74},camera,true);
  assert.ok(!burst.visible);
  for(const state of [{...s,bearRecoil:null,reaction:{kind:'push',left:.23}},
    {defeat:{elapsed:.01},hp:0,yaw:0}]){
    fx.show(state,camera,true);
    assert.ok(burst.visible&&body.emissive.r>.85);
    fx.show({hp:100},camera,true);
    assert.ok(!burst.visible&&body.emissive.r===0);
  }
  fx.show(s,camera,true);
  fx.dispose();
  assert.ok(!scene.children.includes(burst)&&body.emissive.r===0);
});

test('熊仍使用暖色闪光，普通拳和工具都能触发，原材质精确恢复',()=>{
  const scene=new T.Scene(),unit=new T.SkinnedMesh(new T.BufferGeometry(),new T.MeshStandardMaterial());
  const base=unit.material.emissive.setHex(0x111211).clone();
  const show=bearImpact(scene,unit);
  for(const denimHit of ['punch','tool']){
    const state={denimHit,denimDuration:.38,denimTime:.36,denimYaw:0,yaw:Math.PI};
    show(state,camera,true);
    assert.ok(scene.children[0].visible&&unit.material.emissive.r>unit.material.emissive.b);
    show(state,camera,false);
    assert.ok(!scene.children[0].visible&&unit.material.emissive.equals(base));
  }
});

test('被原木砸中后头顶金星随眩晕旋转，恢复和离线后清除',async()=>{
  const {fx,s,scene}=await fixture();
  const stars=scene.children.find(o=>o.isGroup&&o.children.length===3);
  s.reaction={kind:'log',left:1.2,yaw:0};
  s.bearRecoil=null;
  fx.show(s,camera,true);
  assert.ok(stars.visible);
  const p=stars.children[0].position.clone();
  s.reaction.left=.5;
  fx.show(s,camera,true);
  assert.ok(p.distanceTo(stars.children[0].position)>.1);
  s.reaction=null;
  fx.show(s,camera,true);
  assert.ok(!stars.visible);
  fx.dispose();
  assert.ok(!stars.parent);
});

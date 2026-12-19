import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from './vendor/three.module.min.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {denimRig,denimSample} from './denim.js';

async function realDoudou(){const f=readFileSync(new URL('../assets/characters/doudou.glb',import.meta.url));return new GLTFLoader().parseAsync(f.buffer.slice(f.byteOffset,f.byteOffset+f.byteLength),'');}
test('四款牛仔裤沿豆豆臀腿蒙皮裁剪，随真实走路和顶击动画变形',async()=>{
  const {scene,animations}=await realDoudou();
  const body=scene.getObjectByName('DoudouBody'),dress=denimRig(scene);
  const mixer=new T.AnimationMixer(scene);
  const hems=new Set(),colors=new Set();
  for(let id=1;id<=4;id++){
    dress({jeans:id});
    const mesh=scene.getObjectByName('Denim_Level_'+id);
    assert.equal(mesh.skeleton,body.skeleton);
    assert.ok(mesh.visible);
    const {position,skinWeight,skinIndex}=mesh.geometry.attributes;
    assert.equal(skinWeight,body.geometry.attributes.skinWeight);
    assert.equal(skinIndex,body.geometry.attributes.skinIndex);
    const indices=[...new Set(mesh.geometry.index.array)];
    assert.ok(indices.length>300);
    const sample=denimSample(id,body).children[0];
    assert.deepEqual(sample.geometry.index.array,mesh.geometry.index.array);
    hems.add(Math.min(...indices.map(i=>position.getY(i))));
    colors.add(mesh.material.color.getHex());
    for(const name of ['Walk','Bump']){
      const clip=animations.find(c=>c.name===name);
      mixer.stopAllAction();mixer.clipAction(clip).play();mixer.setTime(clip.duration*.4);
      scene.updateMatrixWorld(true);
      const a=new T.Vector3(),b=new T.Vector3();
      for(const i of indices){
        mesh.getVertexPosition(i,a);body.getVertexPosition(i,b);
        assert.ok(a.distanceTo(b)<.11,'衣物不能脱离下肢 '+id);
      }
    }
  }
  assert.equal(hems.size,4);assert.equal(colors.size,4);
});

test('初始短裤和豆豆共用伸缩位移，达峰后回弹，其他裤型不继承位移',async()=>{
  const {scene}=await realDoudou(),dress=denimRig(scene);
  const body=scene.getObjectByName('DoudouBody'),shorts=scene.getObjectByName('Denim_Level_1');
  assert.equal(shorts.visible,true);
  dress({jeans:1,repelTime:.52,springReach:1.7});
  assert.ok(body.morphTargetInfluences[0]>1.69);
  assert.equal(body.morphTargetInfluences[0],shorts.morphTargetInfluences[0]);
  dress({jeans:1,repelTime:0});assert.equal(body.morphTargetInfluences[0],0);
  dress({jeans:2,repelTime:.52});assert.equal(body.morphTargetInfluences[0],0);
});

test('弹出和回弹时只遮住四款裤子共有的内侧，不切掉手、脚和腰部',async()=>{
  const {scene}=await realDoudou(),dress=denimRig(scene);
  const body=scene.getObjectByName('DoudouBody');
  const {denimInset:inset,position:p,skinIndex}=body.geometry.attributes;
  const spring=body.geometry.morphAttributes.position[0];
  const cuts=[1,2,3,4].map(level=>new Set(scene.getObjectByName('Denim_Level_'+level).geometry.index.array));
  let moving=0;
  for(let i=0;i<p.count;i++){
    const y=p.getY(i),bone=body.skeleton.bones[skinIndex.getX(i)].name;
    if(inset.getX(i)>0){
      assert.ok(cuts.every(c=>c.has(i)),bone);
      assert.doesNotMatch(bone,/Arm|Hand|Shoulder|Grip/);
      assert.ok(y>.474&&y<.953);
    }
    if(spring.getZ(i)<-.1){
      assert.ok(inset.getX(i)>0,'受力面必须完全在裤内');
      moving++;
    }
  }
  assert.ok(moving>50);
  for(const seconds of [.68,.52,.49,.4,.3,.19,.08,0]){
    dress({jeans:1,repelTime:seconds,springReach:2.05});
    assert.equal(body.geometry.attributes.denimInset,inset);
  }
});

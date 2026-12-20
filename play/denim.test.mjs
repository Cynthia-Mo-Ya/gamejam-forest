import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from './vendor/three.module.min.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {denimDye,denimRig,denimSample} from './denim.js';

async function realDoudou(){const f=readFileSync(new URL('../assets/characters/doudou.glb',import.meta.url));return new GLTFLoader().parseAsync(f.buffer.slice(f.byteOffset,f.byteOffset+f.byteLength),'');}
test('三款牛仔裤沿豆豆臀腿蒙皮裁剪，随真实走路和顶击动画变形',async()=>{
  const {scene,animations}=await realDoudou();
  const body=scene.getObjectByName('DoudouBody'),dress=denimRig(scene);
  const mixer=new T.AnimationMixer(scene);
  const hems=new Set(),colors=new Set();
  for(let id=2;id<=4;id++){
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
    assert.equal(denimDye(id),mesh.material.color.getHex());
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
  assert.equal(hems.size,3);assert.equal(colors.size,3);
});

test('原皮不生成短裤，Q 先蓄力再向后弹出、回弹，换装会复位',async()=>{
  const {scene}=await realDoudou(),dress=denimRig(scene);
  const body=scene.getObjectByName('DoudouBody');
  assert.equal(scene.getObjectByName('Denim_Level_1'),undefined);
  const pants=[2,3,4].map(id=>scene.getObjectByName('Denim_Level_'+id));
  assert.ok(pants.every(mesh=>!mesh.visible));
  const extension=(jeans,repelTime)=>{
    dress({jeans,repelTime,springReach:1.7});
    return body.morphTargetInfluences[0];
  };
  assert.ok(extension(0,.65)<0);
  assert.equal(extension(0,.52),1.7);
  assert.ok(extension(0,.30)<0);
  assert.equal(extension(0,0),0);
  for(const id of [2,3,4]){
    assert.equal(extension(id,.52),0);
    assert.deepEqual(pants.filter(mesh=>mesh.visible),[pants[id-2]]);
    assert.equal(extension(0,.52),1.7);
    assert.ok(pants.every(mesh=>!mesh.visible));
  }
  assert.equal(extension(1,.52),1.7);
  assert.ok(pants.every(mesh=>!mesh.visible));
});

test('遮罩仅覆盖三款裤子共有的内侧，原皮变形不拉动手、脚和腰部',async()=>{
  const {scene}=await realDoudou();
  denimRig(scene);
  const body=scene.getObjectByName('DoudouBody');
  const {denimInset:inset,position:p,skinIndex}=body.geometry.attributes;
  const spring=body.geometry.morphAttributes.position[0];
  const cuts=[2,3,4].map(level=>new Set(scene.getObjectByName('Denim_Level_'+level).geometry.index.array));
  let moving=0;
  for(let i=0;i<p.count;i++){
    const y=p.getY(i),bone=body.skeleton.bones[skinIndex.getX(i)].name;
    if(inset.getX(i)>0){
      assert.ok(cuts.every(c=>c.has(i)),bone);
      assert.doesNotMatch(bone,/Arm|Hand|Shoulder|Grip/);
      assert.ok(y>.326&&y<.953);
    }
    if(spring.getZ(i)<-.1){
      assert.ok(p.getZ(i)<0&&inset.getX(i)>0,'受力面只在背面臀部');
      moving++;
    }
  }
  assert.ok(moving>50);
});

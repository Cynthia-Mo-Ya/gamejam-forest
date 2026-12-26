import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Group} from './vendor/three.module.min.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {cleanValleyModel} from './data/valley-model.mjs';

test('地图只保留护林熊，旧导出中的动物和奇遇标记在加载与打包时剔除',async()=>{
  const layout=JSON.parse(readFileSync(new URL('../design/layout.json',import.meta.url)));
  const bytes=readFileSync(new URL('../scene/valley.glb',import.meta.url));
  const {scene}=await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  const original=[];
  scene.traverse(node=>original.push(node));
  const anchors=original.filter(node=>node.name.startsWith('Animal_'));
  assert.deepEqual(anchors.map(node=>node.name).sort(),layout.bears.map(b=>'Animal_'+b.id).sort());
  assert.ok(anchors.every(node=>node.userData.actor==='bear'));
  assert.ok(!original.some(node=>/^(Encounter_|SupplyCrate|Hive_|Bees_)/.test(node.name)));

  const group=new Group();
  scene.add(group);
  for(const name of ['Animal_Dog','Animal_Beaver','Animal_Fox','Encounter_01_deer','Hive_01','Bees_01']){
    group.add(Object.assign(new Group(),{name}));
  }
  assert.equal(cleanValleyModel(scene),scene);
  assert.equal(group.children.length,0);
  const kept=[];
  scene.traverse(node=>kept.push(node));
  assert.deepEqual(kept.map(node=>node.uuid),[...original,group].map(node=>node.uuid));
});

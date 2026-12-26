import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from './vendor/three.module.min.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {stock} from '../packages/gameplay/market.ts';
import {petCatalog} from '../packages/gameplay/pet-catalog.ts';
import {petStalls} from './render/town/pet-display.js';
import {companion} from './render/actors/stock-view.js';
import {dressShops} from './render/town/interiors.js';
import {entrances,rooms,surface} from '../packages/gameplay/travel.ts';

test('宠物店只卖四只伙伴，四个实物与价签一一对应',()=>{
  const offers=stock({nodes:{Y:{}}});
  assert.deepEqual(offers.map(o=>[o.id,o.name,o.price]),petCatalog.map(p=>[p.id,p.name,p.price]));
  assert.deepEqual(petCatalog.map(({id,name})=>[id,name]),[
    ['Woodpecker','啄木鸟'],['Maodie','耄耋'],['Raccoon','小浣熊'],['Naiwa','奶蛙']
  ]);
  assert.deepEqual(petCatalog.map(p=>p.price),[60,180,420,960]);
});

test('工作触树位置和命中时间与烘焙动作逐一对应',()=>{
  const {pets}=JSON.parse(readFileSync(new URL('../assets/pets/actions.json',import.meta.url)));
  for(const {id,hits,surfaceZ} of petCatalog){
    assert.equal(surfaceZ,pets[id].surfaceZ);
    assert.deepEqual(hits,pets[id].hits.map(({time,x,y})=>[time,x,y]));
  }
});

test('四只宠物都有待机与工作动作，店内展位可见且播放动画，远离后暂停',async()=>{
  // Skip image decoding in Node. Use the same meshes, skins and clips as the game.
  const loader=new GLTFLoader().register(()=>({name:'TestTexture',loadTexture:async()=>new T.Texture()}));
  const pets={},skins=[];
  for(const {id} of petCatalog){
    const bytes=readFileSync(new URL(`../assets/pets/${id}.glb`,import.meta.url));
    const glb=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
    for(const name of ['Idle','Work']){
      const clip=T.AnimationClip.findByName(glb.animations,name);
      assert.ok(clip?.duration>0&&clip.validate(),`${id} 缺少有效的 ${name} 动作`);
    }
    glb.scene.traverse(o=>{if(o.isSkinnedMesh)skins.push(o);});
    pets[id]=glb;
  }

  for(const {id,duration,hits} of petCatalog){
    const asset=pets[id],follower=companion(id,pets);
    assert.equal(follower.scale.x,1.46*(id==='Naiwa'?1:.85));
    assert.ok(Math.abs(asset.animations.find(a=>a.name==='Work').duration-duration)<1e-5);
    const mesh=follower.getObjectByProperty('isSkinnedMesh',true);
    const original=asset.scene.getObjectByProperty('isSkinnedMesh',true);
    assert.notEqual(mesh.skeleton.bones[0],original.skeleton.bones[0]);
    const pose=()=>mesh.skeleton.bones.flatMap(b=>b.quaternion.toArray());
    const tick=follower.userData.tick,ground=()=>1;
    tick(.01,{},ground);
    const before=pose(),job={id,x:88,y:81,yaw:.25,elapsed:hits[0][0]};
    tick(.01,{petWork:job},ground);
    assert.deepEqual(follower.position.toArray(),[-8,1,17]);
    assert.equal(follower.rotation.y,Math.PI/2-.25);
    const atContact=pose();
    assert.notDeepEqual(atContact,before,id+' 工作动作没有播放');
    tick(.12,{petWork:job},ground);
    assert.deepEqual(pose(),atContact,id+' 模拟暂停时动画不能领先');
    tick(.01,{},ground);
    assert.notDeepEqual(pose(),atContact,id+' 作业结束后恢复待机');
  }

  const layout=JSON.parse(readFileSync(new URL('../design/layout.json',import.meta.url)));
  const room=rooms(layout).find(r=>r.id===entrances.pets);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(70,16/9,.06,620);
  const ground=(x,y)=>surface(layout,x,y);
  const tools=readFileSync(new URL('../assets/tools/forestry.glb',import.meta.url));
  const {scene:toolModels}=await loader.parseAsync(tools.buffer.slice(tools.byteOffset,tools.byteOffset+tools.byteLength),'');
  const update=dressShops(scene,layout,ground,pets,toolModels);
  const shop=scene.getObjectByName('Interior_pets');
  const uploads=[],assets=new Set(skins.map(s=>s.material.map).filter(Boolean));
  const pending=new Set(skins.map(s=>s.geometry));
  const renderer={isWebGLRenderer:true,initTexture(map){uploads.push(map)}};
  function approach(distance){
    camera.position.copy(shop.userData.anchor);
    camera.position.z-=distance;
    update(camera,1/60,renderer);
    const proxies=shop.children.filter(o=>o.isMesh&&Array.isArray(o.material)&&!o.material.length);
    assert.ok(proxies.length<=1);
    assert.ok(shop.children.filter(o=>o.name.startsWith('PetDisplay_')).every(o=>!o.visible));
    if(proxies.length)assert.ok(pending.delete(proxies[0].geometry));
    return proxies.length;
  }
  assert.equal(approach(100),0);
  assert.equal(uploads.length,0);
  assert.equal(assets.size,4);
  for(const d of [67,59,51,43]){
    const n=uploads.length;
    assert.equal(approach(d),0);
    assert.equal(approach(d),0);
    assert.equal(uploads.length,n+1);
  }
  assert.deepEqual(new Set(uploads),assets);
  while(pending.size)assert.equal(approach(30),1);
  assert.equal(approach(30),0);
  assert.equal(approach(100),0);
  assert.equal(approach(30),0);
  assert.equal(uploads.length,4);
  const {x,y}=room.door;
  camera.position.set(x-96,ground(x,y+.3)+1.6,y+.3-64);
  camera.lookAt(camera.position.clone().add(new T.Vector3(0,0,1)));
  camera.updateMatrixWorld();
  const tick=()=>{update(camera,1/30);scene.updateMatrixWorld(true);};
  tick();
  const visible=new Set();
  shop.traverseVisible(o=>{if(o.isSkinnedMesh)visible.add(o);});
  // The frog has separately skinned eyes. Keep every part out of the rigid batches.
  for(const skin of skins)assert.ok(visible.has(skin),skin.name+' 应保留蒙皮并显示在店内');
  const models=petCatalog.map(({id,name})=>{
    const stand=shop.getObjectByName('PetDisplay_'+id);
    assert.equal(stand.scale.x,petStalls[id].scale*(id==='Naiwa'?1:.85));
    const mesh=stand?.getObjectByProperty('isSkinnedMesh',true);
    assert.ok(visible.has(mesh),name+' 的蒙皮模型应在展位可见');
    const center=new T.Box3().setFromObject(mesh,true).getCenter(new T.Vector3());
    assert.ok(room.contains(center.x+96,center.z+64),name+' 应位于店内');
    assert.ok(center.project(camera).toArray().every(v=>Math.abs(v)<1),name+' 应在门口视野内');
    return mesh;
  });

  // Compare joint transforms so moving the entire stand cannot pass as animation.
  const poses=()=>models.map(mesh=>mesh.skeleton.bones.flatMap(b=>b.matrix.toArray()));
  const initial=poses();
  for(let i=0;i<5;i++)tick();
  const moving=poses();
  petCatalog.forEach(({name},i)=>assert.notDeepEqual(moving[i],initial[i],name+' 应播放动作'));
  camera.position.z-=100;
  tick();
  assert.equal(shop.visible,false);
  for(let i=0;i<5;i++)tick();
  assert.deepEqual(poses(),moving,'离开宠物店后应暂停所有展位的动画');
});

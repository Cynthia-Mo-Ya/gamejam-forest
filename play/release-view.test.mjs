import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from './vendor/three.module.min.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {cutLog} from './render/forest/timber.ts';
import {scarredBark} from './render/forest/chop-effects.ts';
import {renderCover} from './render/world-loading.ts';
import {meshResources,releaseClone} from './render/release-view.ts';
import {createRemotePlayers} from './lan/remote-players.ts';
import {createSim} from '../packages/simulation/sim.ts';

function disposals(resource){
  let count=0;
  resource.addEventListener('dispose',()=>count++);
  return ()=>count;
}

test('封面用零绘制代理预热砍痕、倒树、甩水和商店，退出时保留原材质与骨架',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera();
  const wood=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshLambertMaterial(),4);
  const leaves=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshLambertMaterial({
    transparent:false,side:T.DoubleSide,alphaTest:.36
  }),4);
  wood.name='Woodland_pine_wood';
  leaves.name='Woodland_pine_leaves';
  const shop=new T.Group(),g=new T.PlaneGeometry(),pet=new T.SkinnedMesh(g,new T.MeshStandardMaterial());
  shop.name='Interior_pets';
  pet.bind(new T.Skeleton(),new T.Matrix4());
  const cards=new T.InstancedMesh(new T.PlaneGeometry(),new T.MeshBasicMaterial(),3);
  cards.setColorAt(0,new T.Color());
  cards.geometry.deleteAttribute('normal');
  shop.add(cards,pet);
  const combat=['BearTelegraph','HitBurst'].map(name=>{
    const mesh=new T.Mesh(g,new T.MeshBasicMaterial({transparent:true,side:T.DoubleSide}));
    mesh.name=name;mesh.visible=false;
    return mesh;
  });
  const river=new T.Mesh(g,new T.MeshLambertMaterial({transparent:true}));
  river.name='River_Current';
  scene.add(wood,leaves,shop,river,...combat);
  const materials=[wood.material,leaves.material,pet.material,cards.material,river.material];
  pet.skeleton.computeBoneTexture();
  const owned=[...materials,g,cards.geometry,pet.skeleton.boneTexture].map(disposals);
  const resources=[],variants=[];
  const warmed=[];
  let group,locationChecks=0,compiledShop=false;
  const renderer={isWebGLRenderer:true,info:{programs:[{getUniforms(){locationChecks++}}]},compile(batch,eye,stage){
    assert.equal(eye,camera);
    assert.equal(stage,scene);
    if(combat.includes(batch)){warmed.push(batch);return}
    if(batch===shop){compiledShop=true;return}
    group=batch;
    const samples=batch.children;
    for(const o of samples){
      assert.equal(o.geometry.drawRange.count,0);
      resources.push(disposals(o),disposals(o.geometry));
      if(!materials.includes(o.material))variants.push(disposals(o.material));
    }
    assert.ok(samples.some(o=>o.material.customProgramCacheKey()==='split-bark'));
    assert.ok(samples.some(o=>o.material===river.material&&o.isInstancedMesh&&o.count===0&&o.receiveShadow));
    assert.ok(samples.some(o=>o.material===leaves.material&&!o.isInstancedMesh));
    assert.ok(samples.some(o=>o.material.transparent&&o.material.side===T.DoubleSide));
  }};
  renderCover(renderer,scene,camera,()=>assert.equal(group.parent,scene));
  assert.ok(compiledShop);
  assert.deepEqual(warmed,combat);
  assert.ok(combat.every(mesh=>!mesh.visible));
  assert.equal(locationChecks,1);
  assert.deepEqual(shop.children,[cards,pet]);
  assert.deepEqual(scene.children,[wood,leaves,shop,river,...combat]);
  assert.ok(resources.every(read=>read()===1));
  assert.ok(owned.every(read=>!read()));
  assert.equal(leaves.material.transparent,false);
  assert.ok(variants.length&&variants.every(read=>!read()));
  wood.material.dispose();leaves.material.dispose();
  assert.ok(variants.every(read=>read()===1));
});

test('编译失败也会收回临时节点，原生 WebGPU 封面不走 WebGL 预热',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera();
  const renderer={isWebGLRenderer:true,compile(){throw Error('compile')}};
  assert.throws(()=>renderCover(renderer,scene,camera,()=>assert.fail()),/compile/);
  assert.equal(scene.children.length,0);
  renderer.isWebGLRenderer=false;
  assert.equal(renderCover(renderer,scene,camera,()=>17),17);
});

test('节点渲染器在首帧用零个实例预热木屑，保留已有木屑并在失败时恢复',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(),renderer={isWebGPURenderer:true};
  const chips=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshLambertMaterial(),30);
  chips.name='BarkChips';chips.visible=false;chips.frustumCulled=false;scene.add(chips);
  const render=()=>{
    assert.equal(chips.visible,true);
    assert.equal(chips.count,0);
    return 123;
  };
  assert.equal(renderCover(renderer,scene,camera,render),123);
  assert.throws(()=>renderCover(renderer,scene,camera,()=>{render();throw Error('lost')}),/lost/);
  assert.equal(chips.visible,false);
  assert.equal(chips.count,30);
  chips.visible=true;chips.count=14;
  assert.equal(renderCover(renderer,scene,camera,()=>chips.count),14);
  assert.equal(chips.visible,true);
});

test('砍痕节点在同一渲染器内复用，各树的伤口和预热资源相互独立',async t=>{
  const {StandardNodeLibrary}=await import('./vendor/three.webgpu.min.js');
  const {setLibrary}=await import('./gpu/materials.ts');
  const {useEffects}=await import('./gpu/effects.ts');
  const details=await import('./gpu/details.ts');
  setLibrary(new StandardNodeLibrary());
  useEffects({notch:details.createNotch()});
  t.after(()=>{useEffects(null);setLibrary(null)});
  const wood=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshLambertMaterial(),2);
  wood.name='Woodland_pine_wood';
  const scene=new T.Scene(),camera=new T.PerspectiveCamera();
  scene.add(wood);
  let proxy;
  renderCover({isWebGPURenderer:true},scene,camera,()=>{
    proxy=scene.children.find(o=>o!==wood);
    assert.equal(proxy.geometry,wood.geometry);
    assert.equal(proxy.count,0);
    assert.ok(proxy.castShadow&&proxy.receiveShadow&&!proxy.frustumCulled);
  });
  assert.deepEqual(scene.children,[wood]);
  const a=scarredBark(wood.material),b=scarredBark(wood.material);
  assert.ok(a.material.isNodeMaterial);
  assert.equal(a.material.colorNode,proxy.material.colorNode);
  assert.equal(a.material.emissiveNode,b.material.emissiveNode);
  assert.equal(a.material.customProgramCacheKey(),b.material.customProgramCacheKey());
  a.marks[0].w=.75;
  assert.equal(a.material.userData.scars[0].w,.75);
  assert.equal(b.material.userData.scars[0].w,0);
  assert.equal(proxy.material.userData.scars[0].w,0);
  useEffects({notch:details.createNotch()});
  assert.notEqual(scarredBark(wood.material).material.colorNode,a.material.colorNode);
  const counts=[proxy,proxy.material,wood.geometry,a.material,b.material].map(disposals);
  wood.material.dispose();
  assert.deepEqual(counts.map(read=>read()),[1,1,0,0,0]);
});

test('原木退场通知所有子节点，保留下一根和持有者共用的资源',()=>{
  const scene=new T.Scene(),template=cutLog('birch');
  const shared=Array.from(meshResources(template),disposals);
  const kept=template.clone();
  scene.add(kept);
  for(let i=0;i<20;i++){
    const log=template.clone(),events=[];
    log.traverse(o=>events.push(disposals(o)));
    scene.add(log);
    releaseClone(log);
    assert.ok(events.length>=3&&events.every(n=>n()===1));
    assert.deepEqual(scene.children,[kept]);
  }
  assert.ok(shared.every(n=>!n()));
});

async function load(path){
  const data=await readFile(new URL('../assets/'+path+'.glb',import.meta.url));
  return new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
}

test('队友更名、换工具和退房释放私有资源一次，同款工具和车辆仍可用',async t=>{
  const [player,board,trike,tools]=await Promise.all(
    ['characters/doudou','vehicles/board','vehicles/trike','tools/forestry'].map(load));
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(),contact=new T.Texture();
  const river=new T.Mesh();
  const waterDisposed=disposals(river.material);
  river.name='River_Current';
  scene.add(river);
  const sim=createSim({trees:[]});
  t.after(()=>sim.physics.reset());
  const feet={create:()=>new T.Mesh(new T.PlaneGeometry(),new T.MeshBasicMaterial({map:contact})),place(){}};
  const face={drawFace(){}};
  const context={clearRect(){},strokeText(){},fillText(){}};
  globalThis.document={createElement:()=>({getContext:()=>context})};
  t.after(()=>{delete globalThis.document});
  const remote=createRemotePlayers({scene,layout:{},ground:()=>0,playerAsset:player,
    vehicles:{1:board.scene,4:trike.scene},contact,faceArt:face,toolModels:tools.scene,camera,feet});
  const peer=id=>({id,name:'访客'+id,lastSeen:1,current:{...sim.state,x:96,y:64,face:null,
    axe:4,toolIdle:0,truck:{ride:4,x:99,y:64,speed:0,yaw:0}}});
  const peers=new Map([[1,peer(1)]]);
  const draw=()=>remote.update(peers,1/60);
  draw();
  const kept=scene.children.slice();
  const shared=meshResources(scene,new Set([contact]));
  meshResources(tools.scene,shared);
  const borrowed=Array.from(shared,disposals);
  const guest=peer(2);
  guest.current.shakeTime=.9;
  peers.set(2,guest);
  draw();
  const added=scene.children.filter(root=>!kept.includes(root));
  const avatar=added.find(root=>root.getObjectByName('DoudouBody'));
  const body=avatar.getObjectByName('DoudouBody');
  for(const name of ['SweepBaton','LeftClamp','Piping','BiasSeam']){
    const first=kept.map(root=>root.getObjectByName(name)).find(Boolean);
    const second=avatar.getObjectByName(name);
    assert.equal(second.geometry,first.geometry);
    assert.notEqual(second.material,first.material);
  }
  const spray=avatar.getObjectByName('WaterShake');
  assert.equal(spray.material,river.material);
  const tag=added.find(root=>root.isSprite);
  const oldTag=disposals(tag.material.map);
  const shader={uniforms:{},vertexShader:'',fragmentShader:''};
  body.material.onBeforeCompile(shader);
  body.skeleton.computeBoneTexture();
  const owned=[body.skeleton.boneTexture,body.geometry,body.material,shader.uniforms.faceInk.value,spray,spray.geometry];
  const saw=avatar.getObjectByName('Tool_4');
  saw.traverse(node=>owned.push(node));
  const released=owned.map(disposals);
  guest.name='改名';
  guest.current.axe=6;
  draw();
  assert.equal(oldTag(),1);
  assert.ok(released.every(n=>!n()));
  peers.delete(2);
  draw();
  released.forEach((count,i)=>assert.equal(count(),1,owned[i].name||owned[i].type||String(i)));
  assert.ok(borrowed.every(n=>!n()));
  assert.deepEqual(scene.children,kept);
  remote.update(null,1/60);
  assert.deepEqual(scene.children,[river]);
  assert.equal(waterDisposed(),0);
  assert.equal(oldTag(),1);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from './vendor/three.module.min.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {cutLog} from './timber.js';
import {meshResources,releaseClone} from './release-view.js';
import {createRemotePlayers} from './remote-players.js';
import {createSim} from './sim.js';

function disposals(resource){
  let count=0;
  resource.addEventListener('dispose',()=>count++);
  return ()=>count;
}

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
  const remote=createRemotePlayers(scene,{},()=>0,player,{1:board.scene,4:trike.scene},null,
    contact,null,face,tools.scene,camera,feet);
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

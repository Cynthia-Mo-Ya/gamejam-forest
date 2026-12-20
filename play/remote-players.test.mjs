import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from './vendor/three.module.min.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {createRemotePlayers} from './remote-players.js';
import {createSim} from './sim.js';

async function load(path){
  const data=await readFile(new URL('../assets/'+path+'.glb',import.meta.url));
  return new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
}

test('队友乘缆车时暂停或缺失进度仍复用吊厢，到站或离线后释放',async t=>{
  const [player,board,tools]=await Promise.all(['characters/doudou','vehicles/board','tools/forestry'].map(load));
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(),sim=createSim({trees:[]});
  const context={clearRect(){},strokeText(){},fillText(){}};
  const previous=globalThis.document;
  globalThis.document={createElement:()=>({getContext:()=>context})};
  t.after(()=>{
    sim.physics.reset();
    if(previous)globalThis.document=previous;
    else delete globalThis.document;
  });
  let created=0,released=0;
  const cable={createRide(){
    const root=new T.Group();
    scene.add(root);
    created++;
    return {
      update(s){root.visible=Number.isFinite(s.rideHome?.progress)},
      dispose(){root.removeFromParent();released++}
    };
  }};
  const feet={create:()=>new T.Mesh(),place(){}};
  const remote=createRemotePlayers(scene,{},()=>0,player,{1:board.scene},null,new T.Texture(),
    null,null,tools.scene,camera,feet,null,null,cable,{matches:false});
  const current={...sim.state,x:96,y:64,truck:null,face:null};
  const peers=new Map([[1,{id:1,name:'乘客',lastSeen:1,current}]]);
  function frame(rideHome,paused=false){
    Object.assign(current,{rideHome,paused});
    remote.update(peers,paused?0:1/60);
  }
  frame(null);
  const idle=scene.children.length;
  frame({progress:0});
  frame({progress:.5},true);
  frame({});
  frame({progress:1});
  assert.deepEqual([created,released,scene.children.length],[1,0,idle+1]);
  frame(null);
  frame(null);
  assert.deepEqual([created,released,scene.children.length],[1,1,idle]);
  frame({progress:.7});
  peers.clear();
  frame(null);
  assert.deepEqual([created,released,scene.children.length],[2,2,0]);
});

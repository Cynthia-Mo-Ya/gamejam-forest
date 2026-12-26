import {ScreenMarkers} from './runtime/screen-markers.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from './vendor/three.module.min.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {createRemotePlayers} from './lan/remote-players.ts';
import {createSim} from '../packages/simulation/sim.ts';

async function load(path){
  const data=await readFile(new URL('../assets/'+path+'.glb',import.meta.url));
  return new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
}

async function setup(t,cable){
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
  const feet={create:()=>new T.Mesh(),place(){}};
  const remote=createRemotePlayers({scene,layout:{},ground:()=>0,playerAsset:player,vehicles:{1:board.scene},
    logFactory:kind=>Object.assign(new T.Group(),{name:kind}),contact:new T.Texture(),toolModels:tools.scene,camera,feet,cable,reducedMotion:{matches:false}});
  return {scene,camera,remote,current:{...sim.state,x:96,y:64,truck:null,face:null}};
}

test('队友乘缆车时暂停或缺失进度仍复用吊厢，到站或离线后释放',async t=>{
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
  const {scene,remote,current}=await setup(t,cable);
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

test('同时进房分帧建模，离线和未收到姿势的队友不占名额，始终读取最新位置',async t=>{
  const {scene,remote,current}=await setup(t);
  const peers=new Map();
  for(let i=1;i<=7;i++)peers.set(i,{id:i,name:'队友'+i,lastSeen:1,current:{...current,x:96+i}});
  const positions=()=>scene.children.filter(o=>o.isSprite).map(o=>o.position.x);
  const render=()=>remote.update(peers,1/60,{});
  render();
  assert.deepEqual(positions(),[1,2,3]);
  peers.delete(4);
  peers.get(5).lastSeen=null;
  peers.get(6).current.x=108;
  render();
  assert.deepEqual(positions(),[1,2,3,12,7]);
  peers.get(5).lastSeen=2;
  render();
  assert.deepEqual(positions(),[1,2,3,12,7,5]);
  remote.update(null,1/60);
  assert.equal(scene.children.length,0);
});

test('救援目标立即显示，合影时首帧必须包含全部队友',async t=>{
  const {scene,remote,current}=await setup(t);
  const peers=new Map();
  for(let i=1;i<=7;i++)peers.set(i,{id:i,name:'队友'+i,lastSeen:1,current:{...current,x:96+i}});
  remote.update(peers,1/60,{rescue:{targetId:7}});
  const tags=()=>scene.children.filter(o=>o.isSprite);
  assert.deepEqual(tags().map(o=>o.position.x),[1,2,3,7]);
  assert.equal(tags().at(-1).visible,false);
  remote.update(null,1/60);
  remote.update(peers,1/60,{},null,true);
  assert.equal(tags().length,7);
  assert.ok(tags().every(o=>!o.visible));
  remote.update(null,1/60);
  assert.equal(scene.children.length,0);
});

test('32 人分帧入场，远处角色停止绘制，独立停放的滑板与返场位置仍正确',async t=>{
  const {scene,remote,current}=await setup(t);
  const peers=new Map();
  for(let i=1;i<=31;i++)peers.set(i,{id:i,name:'队友'+i,lastSeen:1,
    current:{...current,x:96+i,skateboard:{x:96+i,y:64,yaw:0}}});
  const local={x:96,y:64};
  const render=()=>remote.update(peers,1/60,local);
  const tags=()=>scene.children.filter(o=>o.isSprite&&o.visible);
  const batches=()=>scene.children.filter(o=>o.isInstancedMesh);
  render();
  assert.equal(tags().length,1);
  for(let i=1;i<31;i++)render();
  assert.equal(tags().length,31);
  assert.ok(batches().length>0);
  assert.ok(batches().every(o=>o.count===31));
  const versions=()=>batches().map(o=>o.instanceMatrix.version);
  const settled=versions();
  render();
  assert.deepEqual(versions(),settled,'静止滑板不应每帧重复上传');
  const first=peers.get(1).current;
  first.x=185;
  render();
  assert.equal(tags().length,30);
  assert.ok(batches().every(o=>o.count===31));
  const part=batches()[0],matrix=new T.Matrix4();
  part.getMatrixAt(0,matrix);
  const parked=matrix.elements[12];
  first.skateboard.x+=4;
  render();
  part.getMatrixAt(0,matrix);
  assert.ok(Math.abs(matrix.elements[12]-parked-4)<1e-5);
  assert.notDeepEqual(versions(),settled);
  first.x=94;
  first.skateboard=null;
  render();
  assert.ok(tags().some(o=>o.position.x===-2));
  assert.ok(batches().every(o=>o.count===30));
  peers.clear();
  render();
  assert.equal(scene.children.length,0);
});

test('队友动画使用独立的持物、乘车和镜头信息，不回写网络快照',async t=>{
  const {remote,scene,current}=await setup(t);
  const pose=Object.freeze({...current,thirdPerson:false,carrying:null,passengerTruck:null});
  const peers=new Map([['a',{id:'a',name:'队友',current:pose,lastSeen:1}]]);
  remote.update(peers,1/60);
  assert.ok(scene.children.some(node=>node.isSprite&&node.visible));
  peers.get('a').current=Object.freeze({...pose,carryingKind:'oak',carryingRadius:.27});
  remote.update(peers,1/60);
  assert.ok(scene.getObjectByName('oak')?.visible);
  peers.get('a').current=Object.freeze({...pose,passenger:'driver'});
  remote.update(peers,1/60,{playerId:'driver',truck:{ride:3}});
  assert.equal(scene.getObjectByName('oak').visible,false);
  assert.equal(pose.thirdPerson,false);
  assert.equal(pose.carrying,null);
  assert.equal(pose.passengerTruck,null);
  remote.update(null,1/60);
  assert.equal(scene.children.length,0);
});

test('救援提示跟随队友头顶，拍照模式隐藏提示，整个过程不写入救援目标',async t=>{
  const {camera,remote,current}=await setup(t);
  const target=Object.freeze({id:'b',x:96,y:64,near:true,ready:true});
  const peers=new Map([[target.id,{id:target.id,name:'队友',current,lastSeen:1}]]);
  const markers=new ScreenMarkers();
  camera.position.set(0,2.44,4);
  camera.updateMatrixWorld();
  remote.update(peers,1/60);
  remote.projectRescues([target],markers);
  assert.equal(markers.get(target).x,.5);
  assert.ok(Math.abs(markers.get(target).y-.5)<1e-6);
  current.x+=1;
  remote.update(peers,1/60);
  remote.projectRescues([target],markers);
  assert.ok(markers.get(target).x>.5);
  remote.update(peers,1/60,{},null,true);
  remote.projectRescues([target],markers);
  assert.equal(markers.get(target),undefined);
  remote.update(null,1/60);
});

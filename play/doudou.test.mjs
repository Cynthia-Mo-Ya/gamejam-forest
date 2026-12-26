import {test} from 'node:test';
import {logger} from './render/actors/logger.js';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {AnimationMixer,Box3,Vector3} from './vendor/three.module.min.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';

async function loadDoudou(){
  const file=readFileSync(new URL('../assets/characters/doudou.glb',import.meta.url));
  const asset=await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength),'');
  asset.scene.updateMatrixWorld(true);
  const body=asset.scene.getObjectByProperty('isSkinnedMesh',true);
  assert.ok(body,'豆豆需要蒙皮网格');
  return {...asset,body};
}

test('豆豆身高约 1.60 米，身体为暖黄色，双手有独立工具挂点',async()=>{
  const {body}=await loadDoudou();
  const bounds=new Box3().setFromObject(body,true);
  assert.ok(Math.abs(bounds.max.y-bounds.min.y-1.60)<.03);
  assert.ok(Math.abs(bounds.min.y)<.01);
  assert.equal(body.material.color.getHex(),0xffde34);
  const {skinIndex,skinWeight}=body.geometry.attributes;
  const weighted=new Set();
  for(let i=0;i<skinWeight.count;i++){
    for(let j=0;j<skinWeight.itemSize;j++){
      if(skinWeight.getComponent(i,j)>0)weighted.add(body.skeleton.bones[skinIndex.getComponent(i,j)].name);
    }
  }
  for(const side of ['Left','Right']){
    for(const part of ['Hand','Foot','Glute'])assert.ok(weighted.has(side+part),side+part);
    const grip=body.skeleton.getBoneByName(side+'Grip');
    assert.equal(grip?.parent.name,side+'Hand');
  }
});

test('豆豆六个动作均可驱动骨架，脚底接地且跳跃能收腿',async()=>{
  const {scene,body,animations}=await loadDoudou();
  const mixer=new AnimationMixer(scene),bounds=new Box3();
  const grip=body.skeleton.getBoneByName('RightGrip');
  for(const name of ['Idle','Walk','Run','Jump','Chop','Bump']){
    const clip=animations.find(c=>c.name===name);
    assert.ok(clip?.duration>0&&clip.validate(),name);
    mixer.clipAction(clip).play();
    const start=new Vector3(),point=new Vector3();
    let moved=false,lowest=Infinity,highest=-Infinity;
    for(let i=0;i<24;i++){
      mixer.setTime(clip.duration*i/24);
      scene.updateMatrixWorld(true);
      grip.getWorldPosition(point);
      if(i===0)start.copy(point);
      if(point.distanceTo(start)>.001)moved=true;
      // 精确包围盒按当前姿势计算蒙皮顶点，不能用未变形的静态网格代替。
      const floor=bounds.setFromObject(body,true).min.y;
      lowest=Math.min(lowest,floor);
      highest=Math.max(highest,floor);
    }
    assert.ok(moved,name+' 挂点没有跟随动作');
    assert.ok(Math.abs(lowest)<.015,name+' 脚底最低点 '+lowest);
    if(name==='Jump')assert.ok(highest>.05);
    if(name==='Idle')assert.ok(highest<.015);
    mixer.stopAllAction();
  }
});

test('豆豆随玩家步行，上车停步，工具挥动和臀击使用不同动作',async()=>{
  const player=logger(await loadDoudou());
  const state={driving:false,swing:0,air:0,repelTime:0,impacts:0,axe:1};
  function pose(dt,speed){
    player.animate(dt,state,speed);
    player.root.updateMatrixWorld(true);
    return player.grip.getWorldPosition(new Vector3());
  }
  const idle=pose(0,0);
  assert.ok(pose(.14,1).distanceTo(idle)>.04);
  state.driving=true;
  assert.ok(pose(.14,1).distanceTo(idle)<.04);
  Object.assign(state,{driving:false,swing:.16,impacts:0,repelTime:0});
  const strike=pose(.1,0);
  assert.ok(strike.z>idle.z+.08);
  state.swing=state.repelTime=0;
  pose(.12,0);
  state.repelTime=.36;
  const bump=pose(.1,0);
  assert.ok(bump.z<idle.z-.08);
  const vent=player.root.getObjectByName('Denim_TornSeam');
  assert.equal(vent.visible,false);
  state.jeans=4;
  pose(.05,0);
  assert.equal(vent.visible,true);
  assert.ok(vent.position.z<-.4);
  state.repelTime=0;
  pose(.1,0);
  assert.equal(vent.visible,false);
});

test('低血只影响血条头像，豆豆模型保持原有头部和肤色',async()=>{
  const asset=await loadDoudou();
  const head=asset.scene.getObjectByName('Head');
  const original=head.children.map(child=>child.uuid);
  const player=logger(asset);
  player.color.setHex(0x26adbd);
  for(const hp of [100,33,12,34]){
    for(const thirdPerson of [true,false]){
      player.animate(.2,{hp,thirdPerson},0);
      assert.equal(player.color.getHex(),0x26adbd);
      assert.deepEqual(head.children.map(child=>child.uuid),original);
    }
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from './vendor/three.module.min.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {denimDye,denimRig,denimSample,copyWearer} from './render/actors/denim.js';
import {copySkin,bodyRanges} from './render/actors/copy-skin.ts';
import {followCloud} from './render/actors/denim-effects.js';
import {gasLife,duration} from '../packages/gameplay/denim-action.ts';
import {logger} from './render/actors/logger.ts';

async function realDoudou(){const f=readFileSync(new URL('../assets/characters/doudou.glb',import.meta.url));return new GLTFLoader().parseAsync(f.buffer.slice(f.byteOffset,f.byteOffset+f.byteLength),'');}
test('队友复制手掌分界后保留独立的三角形和可见范围',async()=>{
  const {scene}=await realDoudou(),peer=copySkin(scene);
  const source=scene.getObjectByName('DoudouBody'),copy=peer.getObjectByName('DoudouBody');
  const {index,attributes:{skinIndex,skinWeight}}=source.geometry;
  const torso=[],hands=[];
  for(let i=0;i<index.count;i+=3){
    const vertex=index.getX(i);
    const joint=source.skeleton.bones[skinIndex.getX(vertex)];
    const section=joint.name.endsWith('Hand')&&skinWeight.getX(vertex)===1?hands:torso;
    section.push(index.getX(i),index.getX(i+1),index.getX(i+2));
  }
  assert.ok(hands.length>0&&torso.length>hands.length);
  const local=bodyRanges(source);
  assert.deepEqual([...index.array],torso.concat(hands));
  copy.geometry=copyWearer(source.geometry);
  copy.material=source.material.clone();
  const version=copy.geometry.index.version;
  const remote=bodyRanges(copy);
  assert.equal(copy.geometry.index.version,version);
  assert.notEqual(index.array,copy.geometry.index.array);
  assert.deepEqual(index.array,copy.geometry.index.array);
  for(const armed of [true,false,true]){
    local(armed);
    remote(!armed);
    assert.equal(source.geometry.drawRange.count,armed?torso.length:index.count);
    assert.equal(copy.geometry.drawRange.count,armed?index.count:torso.length);
  }
});

test('队友入场复用店内和本地裁片，手、换装遮罩和动作权重分别控制',async()=>{
  const {scene}=await realDoudou(),peer=copySkin(scene);
  const body=scene.getObjectByName('DoudouBody'),other=peer.getObjectByName('DoudouBody');
  const shop=denimSample(3,body).children[0];
  const local=denimRig(scene);
  other.geometry=copyWearer(body.geometry);
  other.material=body.material.clone();
  const remote=denimRig(peer);
  const a=body.geometry,b=other.geometry;
  assert.notEqual(a,b);
  assert.notEqual(a.index.array,b.index.array);
  b.setDrawRange(0,3);
  assert.notEqual(a.drawRange.count,b.drawRange.count);
  assert.notEqual(body.skeleton,other.skeleton);
  assert.notEqual(a.attributes.position,b.attributes.position);
  assert.equal(a.attributes.position.array,b.attributes.position.array);
  const left=scene.getObjectByName('Denim_Level_3'),right=peer.getObjectByName('Denim_Level_3');
  assert.notEqual(left.material,right.material);
  assert.notEqual(left.geometry,right.geometry);
  assert.equal(left.geometry.attributes.position.array,shop.geometry.attributes.position.array);
  assert.equal(left.geometry.index.array,right.geometry.index.array);
  for(let i=0;i<3;i++){
    assert.notEqual(a.morphAttributes.position[i],b.morphAttributes.position[i]);
    assert.equal(a.morphAttributes.position[i].array,b.morphAttributes.position[i].array);
  }
  local({jeans:3});
  const inset=a.attributes.denimInset;
  remote({jeans:3},.8);
  assert.notEqual(b.attributes.denimInset,inset);
  assert.equal(b.attributes.denimInset.array,inset.array);
  remote({jeans:4},.7);
  assert.notEqual(b.attributes.denimInset.array,inset.array);
  assert.equal(a.attributes.denimInset,inset);
  assert.ok(left.visible&&!right.visible);
  assert.equal(body.morphTargetInfluences[1],0);
  assert.equal(other.morphTargetInfluences[1],.7);
});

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

test('原皮不生成短裤，第一招先蓄力再向后弹出、回弹，换装会复位',async()=>{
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

test('显示裤装和释放招式独立：第一招穿裤也伸缩且不露肤',async()=>{
  const {scene}=await realDoudou(),dress=denimRig(scene);
  const body=scene.getObjectByName('DoudouBody');
  const pants=[2,3,4].map(id=>scene.getObjectByName('Denim_Level_'+id));
  dress({jeans:3,repelSkill:1,repelTime:.52,springReach:1.82});
  assert.deepEqual(pants.filter(mesh=>mesh.visible),[pants[1]],'显示服装不能被第一招替换');
  assert.equal(body.morphTargetInfluences[0],1.82,'穿裤时第一招仍应弹出');
  assert.equal(pants[1].morphTargetInfluences[0],1.82,'裤料应跟随伸缩而非露出皮肤');
  dress({jeans:3,repelSkill:3,repelTime:.52,springReach:1.82});
  assert.equal(body.morphTargetInfluences[0],0,'回旋招不能误用第一招伸缩');
  assert.deepEqual(pants.filter(mesh=>mesh.visible),[pants[1]],'动作不能换掉当前穿搭');
});

test('角色渲染按 repelSkill 选招，不把裤装误当动作或白烟',async()=>{
  const player=logger(await realDoudou()),body=player.root.getObjectByName('DoudouBody');
  const state={jeans:2,repelSkill:1,repelTime:.52,repelYaw:0,springReach:1.6,
    clampReach:2.1,gasLeft:2.5,impacts:0,axe:0,swing:0};
  player.animate(.016,state,0);
  assert.equal(body.morphTargetInfluences[0],1.6);
  assert.ok(player.root.getObjectByName('Denim_Level_2').visible);
  assert.equal(player.root.getObjectByName('Denim_TornSeam').visible,false,'第一招不能误播臭气招式');
  state.repelSkill=4;player.animate(.016,state,0);
  assert.equal(body.morphTargetInfluences[0],0);
  assert.equal(player.root.getObjectByName('Denim_TornSeam').visible,true);

  const scene=new T.Scene(),cloud=followCloud(scene),mesh=scene.getObjectByName('DenimCloud');
  cloud({...state,repelSkill:1},0,0,0);
  assert.equal(mesh.visible,false,'第一招不能误放白烟');
  cloud({...state,repelSkill:4},0,0,0);
  assert.equal(mesh.visible,true);
  cloud.dispose();
});

test('夹击用两片短扁的布垫合拢，横扫只伸出一根细长的布棍，结束后全部收起',async()=>{
  const {root,animate}=logger(await realDoudou());
  const left=root.getObjectByName('LeftClamp'),right=root.getObjectByName('RightClamp');
  const baton=root.getObjectByName('SweepBaton'),burst=root.getObjectByName('DenimSnap');
  const size=mesh=>new T.Box3().setFromObject(mesh,true).getSize(new T.Vector3());
  const frame=(id,t,clampReach=2.7)=>{
    animate(.016,{jeans:3,repelSkill:id,repelTime:duration[id]-t,clampReach,
      yaw:Math.PI,repelYaw:0,impacts:0,axe:0,swing:0},0);
    root.updateMatrixWorld(true);
  };
  frame(1,.2);
  assert.ok(burst.visible&&!left.visible&&!right.visible&&!baton.visible);
  frame(2,.37);
  const gap=left.position.x-right.position.x;
  assert.ok(left.visible&&right.visible&&!baton.visible&&!burst.visible);
  for(const pad of [left,right]){
    const box=new T.Box3().setFromObject(pad,true);
    assert.ok(box.min.z> -2.2&&box.min.z< -1.8,'布垫止于熊的近侧');
  }
  frame(2,.5);
  assert.ok(burst.visible&&left.position.x-right.position.x<gap*.65);
  assert.ok(size(left).x<size(left).y*.4);
  const far=left.position.z;
  frame(2,.5,1.55);
  assert.ok(left.position.z>far,'贴近时收短夹击');
  for(const part of root.children.filter(m=>m.name==='ClampFold')){
    assert.ok(part.visible&&part.scale.z>0&&Number.isFinite(part.scale.z));
    assert.ok(part.scale.x>=.13&&part.scale.y>=.30,'夹击时两侧布褶要撑满裤腰');
  }
  frame(3,.54);
  const span=size(baton);
  assert.ok(baton.visible&&!left.visible&&!right.visible&&!burst.visible);
  assert.ok(span.z>3.5&&span.z>span.x*4&&span.y<.86);
  const section=baton.geometry.attributes.position;
  let radius=0;
  for(let k=0;k<section.count;k++){
    if(section.getZ(k)>0)radius=Math.max(radius,Math.abs(section.getX(k)));
  }
  assert.ok(radius>=.30&&baton.scale.y>=.69,'横扫时接缝与腰口等宽，保留厚度');
  assert.equal(baton.material.color.getHex(),denimDye(3));
  frame(0,0);
  assert.ok(!baton.visible&&!left.visible&&!right.visible&&!burst.visible);
});

test('白烟从弯腰后的裤缝喷出，只有一簇，散开后随人平移且不随转身甩动',async()=>{
  const player=logger(await realDoudou()),scene=new T.Scene();
  scene.add(player.root);
  const cloud=followCloud(scene,player.root),group=scene.getObjectByName('DenimCloud');
  const vent=player.root.getObjectByName('Denim_TornSeam');
  const state={x:144,y:72,jeans:4,repelSkill:4,repelYaw:0,yaw:Math.PI,
    impacts:0,axe:0,swing:0};
  function frame(t){
    state.repelTime=Math.max(0,duration[4]-t);
    state.gasLeft=gasLife-t;
    player.root.position.set(state.x-96,0,state.y-64);
    player.root.rotation.y=Math.PI/2-state.yaw;
    player.animate(.05,state,0);
    cloud(state,state.x-96,0,state.y-64);
    const mesh=group.children[0],m=new T.Matrix4();
    return Array.from({length:mesh.count},(_,i)=>{
      mesh.getMatrixAt(i,m);
      return new T.Vector3().setFromMatrixPosition(m).add(group.position);
    });
  }
  frame(.1);
  assert.ok(!group.visible);
  const start=frame(.21),anchor=vent.getWorldPosition(new T.Vector3());
  assert.ok(group.visible&&start.every(p=>p.distanceTo(anchor)<.2));
  assert.equal(group.children.length,1);
  const puff=frame(.53);
  assert.ok(puff.every(p=>p.x>48&&p.y>.2));
  const wide=frame(1.65);
  assert.ok(wide.some(p=>Math.abs(p.z-8)>2));
  state.x+=3;state.yaw=0;
  const moved=frame(1.65);
  assert.ok(moved.every((p,i)=>Math.abs(p.x-wide[i].x-3)<.001&&p.z===wide[i].z));
  frame(gasLife);
  assert.ok(!group.visible);
  cloud.dispose();
});

test('初始形态保留完整身体和伸缩，三款牛仔裤分别只遮住对应衣物内侧',async()=>{
  const {scene}=await realDoudou(),dress=denimRig(scene);
  const body=scene.getObjectByName('DoudouBody');
  assert.equal(scene.getObjectByName('Denim_Level_1'),undefined);
  const clothes=[2,3,4].map(id=>scene.getObjectByName('Denim_Level_'+id));
  const {position:p,skinIndex}=body.geometry.attributes;
  const spring=body.geometry.morphAttributes.position[0];
  for(const jeans of [0,2,3,4,0,1]){
    const bare=jeans<2;
    for(const repelTime of [.68,.52,.49,.4,.3,.19,.08,0]){
      dress({jeans,repelTime,springReach:2.05});
      assert.equal(clothes.filter(m=>m.visible).length,bare?0:1);
      if(bare&&repelTime===.52)assert.equal(body.morphTargetInfluences[0],2.05);
      if(!bare||!repelTime)assert.equal(body.morphTargetInfluences[0],0);
    }
    const inset=body.geometry.attributes.denimInset;
    const cut=new Set(clothes[jeans-2]?.geometry.index.array);
    let moving=0;
    for(let i=0;i<p.count;i++){
      if(bare)assert.equal(inset.getX(i),0);
      if(inset.getX(i)>0){
        assert.ok(cut.has(i),'遮挡不能越过裤料 '+jeans+' @ '+i);
        assert.doesNotMatch(body.skeleton.bones[skinIndex.getX(i)].name,/Arm|Hand|Shoulder|Grip/);
      }
      if(spring.getZ(i)<-.1){
        assert.ok(p.getZ(i)<0,'受力面只在背面臀部');
        if(!bare)assert.ok(inset.getX(i)>0,'受力面必须完全在裤内');
        moving++;
      }
    }
    assert.ok(moving>50);
  }
});

test('三条裤子的腰线盖住所有受臀骨影响的顶点，包括弯腰时被拉开的上沿',async()=>{
  const {scene}=await realDoudou(),dress=denimRig(scene);
  const body=scene.getObjectByName('DoudouBody');
  const {skinIndex,skinWeight}=body.geometry.attributes;
  const seat=new Set();
  // Include secondary weights on the transition to the spine, not just
  // vertices displaced by the first skill's spring morph.
  for(let i=0;i<skinIndex.count;i++)for(let j=0;j<4;j++){
    const bone=body.skeleton.bones[skinIndex.getComponent(i,j)];
    if(bone.name.endsWith('Glute')&&skinWeight.getComponent(i,j)>0)seat.add(i);
  }
  assert.ok(seat.size>0);
  for(const jeans of [2,3,4]){
    const garment=scene.getObjectByName('Denim_Level_'+jeans);
    const sewn=new Set(garment.geometry.index.array);
    for(const repelSkill of [1,2,3,4]){
      dress({jeans,repelSkill,repelTime:duration[repelSkill]-.3});
      assert.ok(garment.visible);
      const inset=body.geometry.attributes.denimInset;
      for(const i of seat){
        assert.ok(sewn.has(i)&&inset.getX(i)>.03,'裤腰应高出臀部至少 3 厘米，款式 '+jeans+' 顶点 '+i);
      }
    }
  }
  dress({jeans:0,repelSkill:1,repelTime:.52});
  assert.ok([...seat].every(i=>body.geometry.attributes.denimInset.getX(i)===0));
});

test('夹击和横扫只收平腰后接合处，三款裤料和身体同步，动作结束还原',async()=>{
  const {scene}=await realDoudou(),dress=denimRig(scene);
  const body=scene.getObjectByName('DoudouBody');
  const {position:p}=body.geometry.attributes;
  const tuck=body.morphTargetDictionary.SeatTuck;
  const delta=body.geometry.morphAttributes.position[tuck];
  let checked=0;
  for(let i=0;i<p.count;i++){
    const y=p.getY(i),z=p.getZ(i);
    if(z>=0||y<=.61||y>=1.02)assert.equal(delta.getZ(i),0);
    if(z<-.3&&y>.73&&y<.9&&Math.abs(p.getX(i))<.22){
      assert.ok(z+delta.getZ(i)>-.1,'变形时腰后原有鼓包应收进布料连接处');
      checked++;
    }
  }
  assert.ok(checked>10);
  for(const jeans of [2,3,4]){
    const cloth=scene.getObjectByName('Denim_Level_'+jeans);
    assert.deepEqual(cloth.geometry.morphAttributes.position[tuck].array,delta.array);
    for(const repelSkill of [2,3,1,4]){
      for(const [elapsed,want] of [[0,0],[.42,repelSkill===2||repelSkill===3?1:0],[duration[repelSkill],0]]){
        dress({jeans,repelSkill,repelTime:duration[repelSkill]-elapsed});
        assert.equal(body.morphTargetInfluences[tuck],want);
        assert.equal(cloth.morphTargetInfluences[tuck],want);
      }
    }
  }
});

test('三款裤料完整覆盖被裁掉的身体三角面，裤脚以下保留自然露腿',async()=>{
  const {scene}=await realDoudou(),dress=denimRig(scene);
  const body=scene.getObjectByName('DoudouBody'),source=body.geometry.index.array;
  for(const jeans of [2,3,4]){
    dress({jeans,repelTime:.52,springReach:2.05});
    const garment=scene.getObjectByName('Denim_Level_'+jeans),cloth=garment.geometry.index.array;
    const covered=new Set(),clothFaces=new Set();
    const inset=body.geometry.attributes.denimInset;
    for(let i=0;i<source.length;i+=3){
      const face=[source[i],source[i+1],source[i+2]];
      if(face.every(vertex=>inset.getX(vertex)>0))covered.add(face.join('/'));
    }
    for(let i=0;i<cloth.length;i+=3)clothFaces.add([cloth[i],cloth[i+1],cloth[i+2]].join('/'));
    // The garment deliberately overlaps its cuff and waistband by one ring
    // of vertices. That overlap prevents a moving skin seam from flashing.
    assert.ok(clothFaces.size>=covered.size,'裤料需要覆盖身体裁剪区 '+jeans);
    for(const face of covered)assert.ok(clothFaces.has(face),'覆盖区不能出现露肤面 '+jeans+' '+face);
    const {position}=garment.geometry.attributes;
    assert.ok(Math.min(...[...new Set(cloth)].map(vertex=>position.getY(vertex)))>.02,'裤脚保持在自然脚踝以上 '+jeans);
  }
});

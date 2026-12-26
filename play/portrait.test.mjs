import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {ShaderLib} from './vendor/three.module.min.js';
import {logger} from './render/actors/logger.ts';
import {createArms} from './render/actors/arms.ts';
import {bindFace} from './render/actors/portrait.js';
import {defaults,skins} from '../packages/gameplay/face-config.ts';

async function load(path){
  const f=readFileSync(new URL('../assets/'+path,import.meta.url));
  return new GLTFLoader().parseAsync(f.buffer.slice(f.byteOffset,f.byteOffset+f.byteLength),'');
}

test('表情屋的 12 个色号和自定义色同步到豆豆、空手及持工具的手，牛仔裤保持原色',async()=>{
  const player=logger(await load('characters/doudou.glb'));
  const pose=createArms(player,(await load('tools/forestry.glb')).scene);
  const body=player.root.getObjectByName('DoudouBody');
  const hands=player.root.getObjectByName('HandPoses');
  const jeans=player.root.getObjectByName('Denim_Level_2').material.color;
  const dye=jeans.getHex(),paint=bindFace(body,{});
  const colors=skins.map((hex,i)=>[i+1,hex]);
  for(const hex of ['#000000','#ffffff','#07c9b5'])colors.push([hex,hex]);
  for(const [skin,hex] of colors){
    const state={axe:0,jeans:0,swing:0,repelTime:0,thirdPerson:false};
    const color=paint({...defaults(),skin},{drawFace(){}});
    assert.equal(color,Number('0x'+hex.slice(1)));
    for(const axe of [0,1,2,4]){
      state.axe=axe;
      pose(.016,state,0,0,0,16/9);
      let count=0;
      hands.traverseVisible(node=>{
        if(!node.isMesh||!['LeftHand','RightHand'].includes(node.parent.name))return;
        assert.equal(node.material.color.getHex(),color);
        count++;
      });
      assert.equal(count,2);
    }
    state.thirdPerson=true;
    pose(.016,state,0,0,0,16/9);
    assert.equal(body.material.color.getHex(),color);
    assert.equal(jeans.getHex(),dye);
  }
});

test('原皮不裁切身体，换装才启用遮罩，恢复原皮后仍能捏脸和后弹',async()=>{
  const player=logger(await load('characters/doudou.glb'));
  const body=player.root.getObjectByName('DoudouBody'), canvas={};
  const paint=bindFace(body,canvas);
  const shader={...ShaderLib.standard,uniforms:{}};
  body.material.onBeforeCompile(shader);
  const positions=body.geometry.attributes.position;
  const heights=Array.from({length:positions.count},(_,i)=>positions.getY(i));
  assert.equal(shader.uniforms.bodyHeight.value,Math.max(...heights)-Math.min(...heights),'救援形变不能挪动五官');
  assert.match(shader.fragmentShader,/wearingDenim && covered>0/);
  assert.match(shader.fragmentShader,/texture2D\(faceInk/);
  const wearing=shader.uniforms.wearingDenim;
  assert.equal(wearing.value,false);
  const glute=player.root.getObjectByName('LeftGlute');
  for(const jeans of [0,2,3,4,0]){
    player.animate(.016,{jeans,repelTime:.52,impacts:0,springReach:1.7},0);
    assert.equal(wearing.value,jeans!==0);
    assert.equal(body.morphTargetInfluences[0],jeans?0:1.7);
    if(!jeans)assert.ok(glute.scale.y<1);
  }
  const ink=shader.uniforms.faceInk.value,version=ink.version;
  const config={...defaults(),mouth:8,nose:4};
  paint(config,{drawFace(target,face){assert.equal(target,canvas);assert.equal(face,config)}});
  assert.equal(ink.image,canvas);
  assert.ok(ink.version>version);
});

test('倒地时从玩家捏脸变成叉眼吐舌，起床从委屈泪眼恢复捏脸再下床',async()=>{
  const player=logger(await load('characters/doudou.glb'));
  const body=player.root.getObjectByName('DoudouBody');
  let shine=0,rims=0;
  const folds=[];
  const ctx={
    save(){},restore(){},clearRect(){shine=rims=0;folds.length=0},translate(){},
    scale(x,y){folds.push(y)},
    beginPath(){},closePath(){},moveTo(){},bezierCurveTo(){},quadraticCurveTo(){},
    fill(){},ellipse(x,y,rx,ry){if(rx>0&&ry>0)shine++},
    stroke(){if(this.globalCompositeOperation==='destination-over')rims++},
  };
  const paint=bindFace(body,{width:512,height:512,getContext:()=>ctx});
  const shader={...ShaderLib.standard,uniforms:{}};
  body.material.onBeforeCompile(shader);
  const ink=shader.uniforms.faceInk.value;
  const saved=Object.freeze({...defaults(),eyes:8,mouth:7,nose:3,skin:'#020107'});
  const faces=[],blinks=[],art={drawFace:(_,face,blink=0)=>{
    ctx.clearRect();
    if(blink)blinks.push({face,blink});
    else faces.push(face);
  }};
  paint(saved,art);
  const step=(hp,defeat)=>player.animate(.016,{jeans:2,hp,defeat},0);
  const normal=ink.version;
  for(const elapsed of [0,.18,.37])step(0,{elapsed});
  assert.equal(ink.version,normal,'倒地开头先保留玩家自己的五官');
  step(0,{elapsed:.45});
  assert.equal(blinks[0].face,saved);
  assert.ok(blinks[0].blink>0&&blinks[0].blink<1,'原来的眼睛逐渐闭上');
  step(0,{elapsed:.66});
  assert.ok(folds[0]>.01&&folds[0]<1&&folds[1]<.01,'眼睛先交叉，舌头还未伸出');
  step(0,{elapsed:.80});
  assert.ok(folds[0]>.5&&folds[0]<1&&folds[1]>.1&&folds[1]<.8,'叉眼逐渐张开，舌头还在伸出');
  step(0,{elapsed:1.05});
  const held=ink.version;
  assert.deepEqual(folds,[1,1]);
  step(0,{elapsed:1.16});
  assert.ok(!shine&&rims>0,'深色皮肤的叉眼有浅色外沿');
  assert.equal(ink.version,held,'倒地等候时不重复上传纹理');

  step(100,{wake:0});
  assert.equal(shine,2,'回木屋的第一帧已经是泪眼');
  step(100,{wake:.30});
  assert.equal(folds[1],1,'黑屏淡出后看得清委屈的眼睛');
  assert.equal(shine,2);
  const lip=folds.at(-1);
  step(100,{wake:.49});
  assert.notEqual(folds.at(-1),lip,'嘴唇轻颤');
  assert.equal(body.material.color.getHex(),0x020107);
  step(100,{wake:.74});
  assert.ok(folds[1]>.1&&folds[1]<.9,'委屈的眼睛逐渐闭上');
  step(100,{wake:.83});
  assert.ok(folds[1]<.04&&!shine,'闭眼时高光一起收起');
  step(100,{wake:.94});
  step(100,{wake:1.06});
  assert.equal(blinks.length,3);
  assert.equal(blinks[1].face,saved);
  assert.ok(blinks[1].blink<1&&blinks[1].blink>blinks[2].blink&&blinks[2].blink>0,'坐起时用原来的眼睛慢慢睁开');
  step(100,{wake:1.18});
  assert.deepEqual(faces,[saved,saved],'坐在床沿时已完整恢复玩家五官');
  const restored=ink.version;
  for(const wake of [1.2,1.4,1.7,1.9])step(100,{wake});
  step(100,null);
  assert.equal(ink.version,restored,'下床直到恢复控制不再切换表情');

  step(0,{elapsed:1.1});
  const changed={...saved,eyes:1,skin:4};
  paint(changed,art);
  assert.equal(rims,0);
  assert.deepEqual(folds,[1,1]);
  assert.equal(faces.length,2,'倒地时收到队友外观更新，仍显示倒地表情');
  step(100,null);
  assert.deepEqual(faces,[saved,saved,changed],'原地救起直接恢复最新捏脸');
});

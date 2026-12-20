import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {ShaderLib} from './vendor/three.module.min.js';
import {logger} from './logger.js';
import {createArms} from './arms.js';
import {bindFace} from './portrait.js';
import {defaults,skins} from './face-config.js';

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

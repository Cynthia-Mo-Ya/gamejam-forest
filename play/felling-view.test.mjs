import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {plantForest} from './render/forest/forest.ts';
import {fellingView} from './render/forest/felling-view.ts';

function grove(){
  const scene=new T.Scene();
  const tree={x:107,y:41,kind:'oak',index:0,scale:1,wood:{hp:100},hits:0,marks:[],cut:false,fall:null};
  const forest=plantForest(scene,{trees:[tree]},{},()=>0);
  const view=fellingView(scene,forest,()=>assert.fail('未挥斧时不应预热'));
  function draw(tree,dt=1/60){
    const state={x:106,y:41,trees:[tree]};
    forest.update(state);
    view.update(state,dt);
    forest.prepareForest();
  }
  return {scene,model:forest.trees[0],draw,tree,view};
}

function scars(trunk){
  const shader={uniforms:{},vertexShader:'',fragmentShader:''};
  trunk.material.onBeforeCompile(shader);
  return shader.uniforms.scars?.value;
}

test('开场交到等伤害的新树时刷新斧痕，只有新命中才重新溅出木屑',()=>{
  const {scene,model,draw,tree,view}=grove();
  const chips=scene.getObjectByName('BarkChips');
  const film={...tree,hits:9,marks:[{x:.22,y:1,z:.14,damage:9}]};
  draw(film,.14);
  const bark=model.userData.near.children[0];
  assert.equal(chips.visible,true);
  assert.equal(scars(bark)[0].x,.22);
  view.clearChips();
  const play={...film,marks:[{x:-.23,y:.94,z:.12,damage:9}]};
  draw(play,.14);
  assert.equal(chips.visible,false);
  assert.deepEqual(scars(bark)[0].toArray(),[-.23,.94,.12,.3]);
  play.marks.push({x:.2,y:.86,z:.29,damage:16});
  play.hits+=16;
  draw(play,.14);
  assert.equal(chips.visible,true);
  assert.equal(chips.count,14);
  assert.deepEqual(scars(bark)[0].toArray(),[.2,.86,.29,.4]);
  draw(tree);
  assert.equal(scars(bark),undefined);
  assert.equal(model.parent,null);
});

test('倒树后只保留树桩，恢复原树时释放切面和树冠，无重复处置',()=>{
  const {scene,model,draw,tree}=grove();
  const log={x:106,y:40,height:1,rotation:[0,0,0,1],axis:{x:1,y:0,z:0}};
  const cut={...tree,cut:true,fall:{log,fade:0}};
  draw(cut);
  const root=scene.getObjectByName('Stump_0');
  const crown=scene.getObjectByName('UpperStem');
  assert.ok(root&&crown);
  const disposed=[];
  for(const part of [...root.children,crown]){
    part.geometry.addEventListener('dispose',()=>disposed.push(part.name));
  }
  cut.fall.fade=.5;
  draw(cut);
  assert.equal(crown.material.opacity,.5);
  assert.equal(crown.castShadow,false);
  cut.fall=null;
  draw(cut);
  draw(cut);
  assert.equal(scene.getObjectByName('Stump_0'),root);
  assert.equal(scene.getObjectByName('UpperStem'),undefined);
  assert.deepEqual(disposed,['UpperStem']);
  draw(tree);
  draw(tree);
  assert.equal(scene.getObjectByName('Stump_0'),undefined);
  assert.equal(model.visible,true);
  assert.equal(model.userData.near.visible,false);
  assert.deepEqual(disposed,['UpperStem','RootBark','EndGrain']);
});

import {buriedTrees} from "./cliffs.js";
import {stumpFrom} from "./timber.js";
import {createSim} from "./sim.js";
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as T from "./vendor/three.module.min.js";
import {sunlitValley} from "./valley.js";
import {plantForest} from "./forest.js";
import {surface} from "./world.js";
import {guardian} from "./bears.js";
import {tool} from "./props.js";

const layout = JSON.parse(readFileSync(new URL("../design/layout.json", import.meta.url), "utf8"));
const height = (x,y) => surface(layout,x,y);

test("草坡与草叶使用几何和顶点色，前中远景逐级简化", () => {
  const scene = new T.Scene();
  const base = new T.Mesh();
  const light = sunlitValley(scene, layout, {Terrain_Valley:base}, height,
    {shadowMap:{}, domElement:{clientWidth:900}});
  const camera = new T.PerspectiveCamera();
  camera.position.set(-56, 1.75, 16);
  light(camera, {x:40,y:80,yaw:0}, .4);
  const grass = scene.children.filter(o => o.name.startsWith("Meadow_") && o.visible);
  const levels = new Set( grass.map(o => o.geometry.index.count) );
  assert.equal(levels.size, 3);
  for (const mesh of [...grass,base]) {
    assert.equal(mesh.material.map,null);
    assert.equal(mesh.material.alphaMap,null);
    assert.ok(mesh.geometry.hasAttribute("color"));
    assert.ok(!mesh.geometry.hasAttribute("uv"));
  }
  assert.ok(grass.every(o => o.isInstancedMesh && o.count>0 && o.instanceColor));
});

test("整片树林能生成，近景树干朝上且树冠不挡站立视角", () => {
  const scene = new T.Scene();
  const {trees} = plantForest(scene,layout,{},height);
  const harvest = trees.filter(Boolean);
  assert.equal(harvest.length,70);
  for (const {userData:tree} of harvest) {
    const [trunk,crown] = tree.near.children;
    trunk.geometry.computeBoundingBox();
    assert.ok(trunk.geometry.boundingBox.max.y>3);
    assert.ok((crown.geometry.boundingBox.min.y+crown.position.y)*tree.near.scale.y>2.67);
  }
});

test("四种护林熊和开局剪刀能逐帧播放动作", () => {
  for (const bear of layout.bears) {
    const model=guardian(bear.kind);
    model.userData.animate(1,true,0);
    model.userData.animate(2,false,1);
    model.updateMatrixWorld();
    model.traverse(o => assert.ok(o.matrixWorld.elements.every(Number.isFinite)));
  }
  const shears=tool(1);
  const poses=[];
  for (const t of [0,1,0]) {
    shears.userData.swing(t);
    shears.updateMatrixWorld();
    poses.push(new T.Box3().setFromObject(shears).getSize(new T.Vector3()).x);
  }
  assert.ok(poses[1]<poses[0]);
  assert.equal(poses[0],poses[2]);
});

test("剔除穿山装饰树，保留所有可砍树、蜂窝及树根切面",()=>{
  const scene=new T.Scene(),buried=buriedTrees(layout,height);
  assert.equal(buried.size,95);
  assert.ok([...buried].every(i=>!layout.trees[i].grove));
  const sim=createSim({...layout,buried});
  assert.equal(sim.state.bees.length,6);
  const {trees}=plantForest(scene,layout,{},height,buried);
  assert.equal(trees.filter(Boolean).length,70);
  assert.equal(scene.children.filter(o=>o.isInstancedMesh).reduce((n,o)=>n+o.count,0),2*(trees.length-buried.size));
  trees.forEach((obj,i)=>{
    if(!obj)return;
    const near=obj.userData.near, stump=stumpFrom(sim.state.trees[i],near);
    const bark=stump.getObjectByName('RootBark'),cap=stump.getObjectByName('EndGrain');
    assert.equal(bark.material,near.children[0].material);
    assert.ok(stump.scale.equals(near.scale)&&stump.quaternion.equals(near.quaternion));
    for(const m of [bark,cap]){
      assert.ok(m.castShadow&&m.receiveShadow&&m.geometry.index.count>60);
      for(const key of ['position','color','normal','uv'])assert.ok(m.geometry.attributes[key].array.every(Number.isFinite));
    }
  });
});

test("从远到近跨过原切换距离时，树干和树冠几何及姿态不跳变",()=>{
  for(const kind of ['pine','birch','oak','maple']){
    const tree=layout.trees.find(t=>t.kind===kind);
    const scene=new T.Scene(),cam=new T.PerspectiveCamera(70,1.8,.04,280);
    const {update,prepareForest}=plantForest(scene,{trees:[tree]},{},height);
    const ground=height(tree.x,tree.y);
    let prior;
    for(const d of [85,49,47,46,20,18,17,15,14,13,9,2]){
      cam.position.set(tree.x-96,ground+1.68,tree.y-64+d);
      cam.lookAt(tree.x-96,ground+3.6,tree.y-64);
      update({x:tree.x,y:tree.y+d,trees:[tree]},cam,1);prepareForest(cam);
      const next=scene.children.filter(o=>o.isInstancedMesh&&o.count).map(o=>[o.geometry.uuid,...o.instanceMatrix.array]);
      assert.equal(next.length,2);
      if(prior)assert.deepEqual(next,prior);
      prior=next;
    }
  }
});

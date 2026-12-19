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

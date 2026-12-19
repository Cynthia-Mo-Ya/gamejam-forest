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
  base.position.x=layout.width/2-96; // Blender exports the new centre as a node offset.
  const light = sunlitValley(scene, layout, {Terrain_Valley:base}, height,
    {shadowMap:{}, domElement:{clientWidth:900}});
  base.geometry.computeBoundingBox();
  assert.equal(base.geometry.boundingBox.min.x+base.position.x,-96);
  assert.equal(base.geometry.boundingBox.max.x+base.position.x,layout.width-96);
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

test("整片树林均有砍伐代理；外圈维持实例化并可同步倒下/移除", () => {
  const scene = new T.Scene();
  const {trees,update,sync} = plantForest(scene,layout,{},height);
  assert.equal(trees.length,layout.trees.length);
  assert.ok(trees.every(Boolean));
  const harvest = trees.filter(tree=>tree.userData.grove);
  assert.equal(harvest.length,70);
  for (const {userData:tree} of harvest) {
    const [trunk,crown] = tree.near.children;
    trunk.geometry.computeBoundingBox();
    assert.ok(trunk.geometry.boundingBox.max.y>3);
    assert.ok((crown.geometry.boundingBox.min.y+crown.position.y)*tree.near.scale.y>2.67);
  }
  const exterior=trees.find(tree=>tree.userData.instanced);
  assert.ok(exterior);
  const instances=[]; scene.traverse(o=>{if(o.isInstancedMesh)instances.push(o)});
  assert.equal(instances.reduce((sum,o)=>sum+o.count,0),283*2);
  // No duplicate mesh per outer tree: only empty gameplay proxies plus batched draw meshes.
  assert.equal(exterior.children.length,0);
  const camera=new T.PerspectiveCamera(); camera.position.copy(exterior.position);
  update({trees:layout.trees.map(tree=>({...tree,cut:false}))},camera,1);
  exterior.rotation.z=1.5; sync();
  exterior.visible=false; sync();
  let hidden=false;
  for(const mesh of instances) for(let i=0;i<mesh.count;i++) {
    const matrix=new T.Matrix4(); mesh.getMatrixAt(i,matrix);
    if(matrix.elements[0]===0&&matrix.elements[5]===0&&matrix.elements[10]===0)hidden=true;
  }
  assert.ok(hidden);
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

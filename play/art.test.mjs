import {batchRigid} from "./batch.js";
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
import {vehicleModel} from "./vehicle-models.js";
import {guardrails} from "./guardrails.js";
import {railLayout} from "./routes.js";
import {weighStation} from "./mill.js";
import {millSite} from "./town-collision.js";
import {GLTFLoader} from "./vendor/GLTFLoader.js";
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
  const {trees,update,prepareForest} = plantForest(scene,layout,{},height);
  assert.equal(trees.length,layout.trees.length);
  assert.ok(trees.every(Boolean));
  const harvest = trees.filter(tree=>tree.userData.grove);
  assert.equal(harvest.length,190);
  for (const {userData:tree} of harvest) {
    const [trunk,crown] = tree.near.children;
    trunk.geometry.computeBoundingBox();
    assert.ok(trunk.geometry.boundingBox.max.y>3);
    assert.ok((crown.geometry.boundingBox.min.y+crown.position.y)*tree.near.scale.y>2.67);
  }
  const exterior=trees.find(tree=>!tree.userData.grove);
  assert.ok(exterior);
  const instances=[]; scene.traverse(o=>{if(o.isInstancedMesh)instances.push(o)});
  assert.equal(instances.reduce((sum,o)=>sum+o.count,0),layout.trees.length*2);
  // No duplicate mesh per outer tree: only empty gameplay proxies plus batched draw meshes.
  assert.equal(exterior.children.length,0);
  const camera=new T.PerspectiveCamera(); camera.position.copy(exterior.position);
  update({trees:layout.trees.map(tree=>({...tree,cut:false}))},camera,1);
  exterior.rotation.z=1.5;prepareForest();
  exterior.visible=false;prepareForest();
  assert.equal(instances.reduce((sum,o)=>sum+o.count,0),(trees.length-1)*2);
});

test("四种护林熊共享网格，独立绑骨，和开局剪刀能逐帧播放动作", async () => {
  const glb=readFileSync(new URL("../assets/bears/ranger.glb",import.meta.url));
  // Node has no image decoder. Only stub out the image, not the skin or animation.
  const loader=new GLTFLoader().register(()=>({name:'TestCoat',loadTexture:async()=>new T.Texture()}));
  const asset=await loader.parseAsync(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.byteLength),'');
  const joints=new Set();
  for (const bear of layout.bears) {
    const model=guardian(bear.kind,asset);
    const mesh=model.getObjectByName('GuardianCoat');
    assert.equal(mesh.geometry,asset.scene.getObjectByName('GuardianCoat').geometry);
    assert.equal(mesh.skeleton.bones.length,27);
    for(const joint of mesh.skeleton.bones){
      assert.ok(!joints.has(joint));
      assert.equal(model.getObjectByName(joint.name),joint);
      joints.add(joint);
    }
    for(const state of [{walking:true},{howl:.36},{windup:.3},{cooldown:1},{stun:1},{}]){
      model.userData.animate(.14,state);
      model.updateMatrixWorld(true);
      assert.ok(mesh.getVertexPosition(0,new T.Vector3()).toArray().every(Number.isFinite));
    }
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

test("岩壁避开全部树木，保留可砍树、蜂窝及树根切面",()=>{
  const scene=new T.Scene(),buried=buriedTrees(layout,height);
  assert.equal(buried.size,0);
  const sim=createSim(layout);
  assert.equal(sim.state.bees.length,6);
  const {trees}=plantForest(scene,layout,{},height);
  assert.equal(trees.filter(Boolean).length,513);
  assert.equal(scene.children.filter(o=>o.isInstancedMesh).reduce((n,o)=>n+o.count,0),2*trees.length);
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
test("盘山路连续爬升，收木场和路边店有平整地面",()=>{
  const n=layout.nodes;
  assert.equal(Math.round(height(n.F.x,n.F.y)),0);
  assert.ok(height(n.T.x,n.T.y)>6 && height(n.T.x,n.T.y)<15);
  let previous=-1;
  for(const key of ["FT","T1","12","23","34","45"]){
    const path=layout.edges[key].path;
    for(let i=1;i<path.length;i++){
      const [x,y]=path[i],[a,b]=path[i-1],h=height(x,y);
      const grade=(h-height(a,b))/Math.hypot(x-a,y-b);
      assert.ok(Math.abs(grade)<.47,key+" 坡度异常 "+grade);
      assert.ok(h>previous-.55,key+" 意外下坠 @ "+x+","+y);
      previous=h;
    }
  }
  // Parking pads are centred on the road nodes. Door points sit behind a
  // small threshold and are intentionally checked by the building tests.
  for(const key of "12345"){
    const {x,y}=n[key],z=height(x,y);
    for(let dx=-2;dx<=2;dx++)for(let dy=-2;dy<=2;dy++)
      assert.ok(Math.abs(height(x+dx,y+dy)-z)<.12,key+" 停车区起伏");
  }
});

test("卡车轮轴可活动，倒车方向正确",async()=>{
  const glb=readFileSync(new URL("../assets/vehicles/truck.glb",import.meta.url));
  const {scene}=await new GLTFLoader().parseAsync(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.byteLength),'');
  const truck=vehicleModel({5:scene},5);
  const wheels=[];
  truck.traverse(part=>{if(part.isMesh&&part.name.startsWith('Wheel_'))wheels.push(part)});
  assert.ok(wheels.length>=4);
  const start=wheels.map(w=>w.rotation.z);
  truck.userData.update({speed:1},1,0);
  wheels.forEach((w,i)=>assert.ok(w.rotation.z<start[i]));
  truck.userData.update({speed:-1},1,0);
  wheels.forEach((w,i)=>assert.ok(Math.abs(w.rotation.z-start[i])<1e-8));
});

test("公路木护栏按碰撞线布置，收木场棚与路旁占地对齐",()=>{
  const scene=new T.Scene(),{posts,rails}=railLayout(layout);
  guardrails(scene,layout,height);
  assert.equal(scene.getObjectByName("MountainRail_FacetedPosts").count,posts.length);
  assert.equal(scene.getObjectByName("MountainRail_WarmRails").count,rails.length*2);
  for(const mesh of scene.children){
    assert.ok(mesh.count>0&&mesh.count<=mesh.instanceMatrix.count,mesh.name);
    assert.ok(mesh.instanceMatrix.array.every(Number.isFinite),mesh.name);
  }
  const mill=weighStation(layout),site=millSite(layout);
  assert.equal(mill.position.x+96,site.x);
  assert.equal(mill.position.z+64,site.y);
  const bounds=new T.Box3().setFromObject(mill);
  assert.ok(bounds.min.x+96>layout.nodes.T.x+7);
});

test("六件合批后的手持工具都能从预备、接触到收势，节点和缩放有效",()=>{
  for(let i=1;i<=6;i++){
    const object=batchRigid(tool(i));
    const samples=[0,.22,.45,.73,1].map(p=>{
      object.userData.pose(p);
      object.updateMatrixWorld(true);
      const data=[];
      object.traverse(n=>{if(n.isMesh)data.push(...n.matrixWorld.elements)});
      assert.ok(data.length&&data.every(Number.isFinite));
      return data;
    });
    assert.notDeepEqual(samples[0],samples[2]);
  }
});

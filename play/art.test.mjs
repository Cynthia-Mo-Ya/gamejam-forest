import {buriedTrees} from "./render/landscape/cliffs.ts";
import {qualityLevels} from "./runtime/quality.ts";
import {stumpHeight} from "../packages/gameplay/harvest.ts";
import {stumpFrom,fallingCrown,cutLog} from './render/forest/timber.ts';
import {createSim} from "../packages/simulation/sim.ts";
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as T from "./vendor/three.module.min.js";
import {sunlitValley} from "./render/landscape/valley.ts";
import {plantForest} from "./render/forest/forest.ts";
import {surface} from "./world.ts";
import {guardian} from "./render/actors/bears.ts";
import {vehicleModel} from "./render/vehicle-models.ts";
import {guardrails} from "./render/landscape/guardrails.js";
import {railLayout} from "../packages/gameplay/routes.ts";
import {weighStation} from "./render/town/mill.ts";
import {millSite} from "../packages/world/town-collision.ts";
import {GLTFLoader} from "./vendor/GLTFLoader.js";
import {tool} from "./render/equipment/tools.ts";
import {createHandPoses} from './render/actors/hands.ts';
import {glove,snapPose} from '../packages/gameplay/snap.ts';

const toolBytes=readFileSync(new URL('../assets/tools/forestry.glb',import.meta.url));
const {scene:toolModels}=await new GLTFLoader().parseAsync(
  toolBytes.buffer.slice(toolBytes.byteOffset,toolBytes.byteOffset+toolBytes.byteLength),'');

test('空手和握持时拇指与掌面连成一体，指尖不封成环',()=>{
  const camera=new T.PerspectiveCamera(),draw=createHandPoses(camera,new T.Color(),toolModels);
  for(const axe of [0,1,2,4]){
    draw({axe},0,0,0,true);
    const hand=camera.getObjectByName('RightHand');
    assert.equal(hand.children.length,1);
    const geometry=hand.children[0].geometry,indices=geometry.index.array;
    const neighbors=Array.from({length:geometry.attributes.position.count},()=>new Set());
    for(let offset=0;offset<indices.length;offset+=3){
      for(let corner=0;corner<3;corner++){
        const start=indices[offset+corner],end=indices[offset+(corner+1)%3];
        assert.ok(!neighbors[start].has(end));
        neighbors[start].add(end);
      }
    }
    const connected=new Set([0]);
    for(const vertex of connected){
      for(const next of neighbors[vertex]){
        assert.ok(neighbors[next].has(vertex),'网格存在开边');
        connected.add(next);
      }
    }
    assert.equal(connected.size,neighbors.length);
    const edges=indices.length/2,faces=indices.length/3;
    assert.equal(connected.size-edges+faces,2,'指尖与拇指之间不能形成贯穿孔');
  }
});

test('空手出拳时仅击打侧握拳前伸，收手后恢复原姿态',()=>{
  const camera=new T.PerspectiveCamera(70,16/9,.04,280);
  const draw=createHandPoses(camera,new T.Color(),toolModels);
  for(const punchSide of [1,-1]){
    const pose={axe:0,punchSide};
    draw(pose,0,0,0,true);
    const hand=camera.getObjectByName(punchSide===1?'RightHand':'LeftHand');
    const other=camera.getObjectByName(punchSide===1?'LeftHand':'RightHand');
    const origin=hand.position.clone();
    assert.equal(camera.getObjectByName('Shears'),undefined);
    draw(pose,1,0,0,true);
    assert.equal(hand.children[0].morphTargetInfluences[0],1);
    assert.equal(other.children[0].morphTargetInfluences[0],0);
    assert.ok(hand.position.z<origin.z&&Math.abs(hand.position.x)<.08);
    draw(pose,0,0,0,true);
    assert.equal(hand.children[0].morphTargetInfluences[0],0);
    assert.deepEqual(hand.position,origin);
  }
});

test('平视时手腕在下沿，低头能看到完整双手，七件工具随视角移动',()=>{
  const camera=new T.PerspectiveCamera(70,16/9,.04,280);
  const draw=createHandPoses(camera,new T.Color(),toolModels);
  const bounds=(axe,pitch)=>{
    draw({axe,pitch},0,0,0,true);
    camera.updateMatrixWorld();
    const object=camera.getObjectByName(axe?'Tool_'+axe:'RightHand');
    const extent=new T.Box3(),point=new T.Vector3();
    object.traverseVisible(part=>{
      if(!part.isMesh||part.isInstancedMesh)return;
      const positions=part.geometry.attributes.position;
      for(let index=0;index<positions.count;index++){
        point.fromBufferAttribute(positions,index).applyMatrix4(part.matrixWorld).project(camera);
        extent.expandByPoint(point);
      }
    });
    return extent;
  };
  for(let axe=0;axe<=7;axe++){
    const up=bounds(axe,.35),flat=bounds(axe,0),down=bounds(axe,-.5);
    assert.ok(up.max.y<flat.max.y&&flat.max.y<down.max.y);
    assert.ok(down.min.y> -1&&flat.max.y<0);
    if(!axe)assert.ok(flat.min.y< -1&&flat.max.y<-.5);
  }
});

test('第一人称双手跟随角色颜色，剪刀握点随铰链运动，换装可复用',()=>{
  const camera=new T.PerspectiveCamera(70,16/9,.04,280),color=new T.Color(0x1648ff);
  const draw=createHandPoses(camera,color,toolModels),root=camera.children[0];
  const pose=(axe,swing=0)=>{
    draw({axe},swing,0,0,true);
    const hands=[];
    root.traverseVisible(part=>{if(part.name.endsWith('Hand'))hands.push(part)});
    const replacesHand=axe===5||axe===6;
    assert.equal(hands.length,replacesHand?1:2);
    assert.ok(hands.some(hand=>hand.name==='LeftHand'));
    assert.equal(hands.some(hand=>hand.name==='RightHand'),!replacesHand);
    for(const hand of hands){
      assert.equal(hand.children[0].material.color,color);
      assert.ok(hand.children[0].geometry.attributes.position.count>100);
    }
    return hands;
  };
  const loops=pose(1),distance=()=>loops[0].getWorldPosition(new T.Vector3()).distanceTo(loops[1].getWorldPosition(new T.Vector3()));
  const opened=distance();pose(1,1);assert.ok(distance()<opened);
  color.set(0x118855);
  for(const level of [0,2,3,7,4,5,6]){pose(level);pose(level,1)}
  assert.equal(pose(1)[0],loops[0]);
  draw({axe:1},0,0,0,false);assert.equal(root.visible,false);
});

test('队友共用手套形状但独立捏指，离开房间后由源模型统一释放形状',async()=>{
  const {scene}=await new GLTFLoader().parseAsync(
    toolBytes.buffer.slice(toolBytes.byteOffset,toolBytes.byteOffset+toolBytes.byteLength),'');
  function equip(time){
    const camera=new T.PerspectiveCamera(),draw=createHandPoses(camera,new T.Color(),scene);
    const pose=elapsed=>draw({axe:glove.level,snapTime:glove.duration-elapsed},0,0,elapsed,true);
    pose(time);
    const model=camera.getObjectByName('Forestry6');
    const sockets=camera.getObjectByName('Gauntlet').children.filter(part=>part.name==='Socket');
    return {model,sockets,pose,dispose:draw.dispose};
  }
  const first=equip(.17),second=equip(.30);
  assert.deepEqual(first.model.morphTargetInfluences,[1,0,0]);
  assert.deepEqual(second.model.morphTargetInfluences,[0,1,0]);
  assert.notEqual(first.model.material,second.model.material);
  assert.equal(first.model.geometry,second.model.geometry);
  assert.equal(first.sockets.length,6);
  for(const [index,socket] of first.sockets.entries()){
    assert.notEqual(socket,second.sockets[index]);
    assert.equal(socket.children[0].geometry,second.sockets[index].children[0].geometry);
  }
  assert.ok(first.sockets.some((socket,index)=>!socket.position.equals(second.sockets[index].position)));
  const shapes=[first.model.geometry,...first.sockets.map(socket=>socket.children[0].geometry)];
  const released=shapes.map(()=>0);
  shapes.forEach((shape,index)=>shape.addEventListener('dispose',()=>released[index]++));
  first.dispose();
  second.pose(.17);
  assert.deepEqual(second.model.morphTargetInfluences,[1,0,0]);
  const next=equip(.30);
  assert.equal(next.model.geometry,second.model.geometry);
  second.dispose();
  next.dispose();
  assert.deepEqual(released,shapes.map(()=>0));
  scene.getObjectByName('Forestry6').geometry.dispose();
  assert.deepEqual(released,shapes.map(()=>1));
});

test('有限手套先捏指再弹开，铠甲与宝石使用哑光材质',()=>{
  const camera=new T.PerspectiveCamera(),draw=createHandPoses(camera,new T.Color(),toolModels);
  const pose=elapsed=>draw({axe:glove.level,snapTime:glove.duration-elapsed},0,0,elapsed,true);
  pose(.17);
  const armor=camera.getObjectByName('Gauntlet'),model=armor.getObjectByName('Forestry6');
  assert.deepEqual(model.morphTargetInfluences,[1,0,0]);
  assert.ok(model.material.roughness>=.7&&model.material.map);
  assert.equal(armor.children.filter(part=>part.name==='Socket').length,6);
  armor.traverse(part=>{
    if(part.isMesh)assert.equal(part.material.emissive.getHex(),0);
  });
  assert.ok(snapPose(glove.duration-glove.contact).release>.5);
  pose(.30);
  assert.deepEqual(model.morphTargetInfluences,[0,1,0]);
  pose(glove.duration);
  assert.deepEqual(model.morphTargetInfluences,[0,0,0]);
});

test('机械腕刀伸出，独立手甲收拢并复位，两把动力锯的双手握住把手且链条随动作走动',()=>{
  const camera=new T.PerspectiveCamera(),draw=createHandPoses(camera,new T.Color(),toolModels);
  for(const axe of [5,6,4,7]){
    const pose=(amount,time)=>draw({axe},amount,0,time,true);
    pose(0,0);
    const item=camera.getObjectByName('Tool_'+axe);
    const model=item.getObjectByName('Forestry'+axe);
    assert.ok(model.geometry.hasAttribute('color')&&model.material.vertexColors);
    if(axe===4||axe===7){
      assert.equal(item.getObjectByName('LeftHand').parent.name,'FrontGrip');
      assert.equal(item.getObjectByName('RightHand').parent.name,'RearGrip');
    }
    let tip=0,base=0;
    const positions=model.geometry.attributes.position;
    for(let index=1;index<positions.count;index++){
      if(positions.getY(index)>positions.getY(tip))tip=index;
      if(positions.getY(index)<positions.getY(base))base=index;
    }
    const sample=()=>{
      if(axe===5)return [item.getObjectByName('WristBlade').position.y];
      if(axe===6){
        assert.equal(model.getVertexPosition(base,new T.Vector3()).y,positions.getY(base));
        return [model.morphTargetInfluences[2],model.getVertexPosition(tip,new T.Vector3()).z];
      }
      const links=item.getObjectByName('Chain').children[0];
      assert.ok(links.isInstancedMesh);
      return [links.instanceMatrix.array[12]];
    };
    const start=sample();
    pose(1,.1);
    sample().forEach((value,index)=>assert.notEqual(value,start[index]));
    pose(0,.2);
    assert.deepEqual(sample(),start);
  }
});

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
  const original=grass.map(o=>o.count);
  const shadow=scene.children.find(o=>o.isDirectionalLight&&o.castShadow).shadow;
  const {low,high}=qualityLevels(false);
  let disposed=false;
  shadow.map={dispose(){disposed=true}};
  light.setQuality(low);
  light(camera,{x:40,y:80,yaw:0},.5);
  assert.ok(disposed&&shadow.map===null);
  assert.equal(shadow.mapSize.width,1024);
  assert.deepEqual(grass.map(o=>o.count),original.map(n=>Math.ceil(n*.4)));
  light.setQuality(high);
  light(camera,{x:40,y:80,yaw:0},.6);
  assert.equal(shadow.mapSize.width,4096);
  assert.deepEqual(grass.map(o=>o.count),original);
});

test("整片树林均有砍伐代理；外圈维持实例化并可同步倒下/移除", () => {
  const scene = new T.Scene();
  const {trees,update,prepareForest,cutSource} = plantForest(scene,layout,{},height);
  assert.equal(trees.length,layout.trees.length);
  assert.ok(trees.every(Boolean));
  const harvest = trees.filter(tree=>tree.userData.grove);
  assert.equal(harvest.length,190);
  for (const {userData:tree} of harvest) {
    const count=scene.children.length;
    const source=cutSource(tree.treeIndex);
    assert.equal(scene.children.length,count);
    const [trunk,crown] = tree.near.children;
    assert.equal(source.geometry,trunk.geometry);
    assert.equal(source.scaleY,tree.near.scale.y);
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

test("四种护林熊共享网格，独立绑骨，和剪刀能逐帧播放动作", async () => {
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
    assert.ok(mesh.frustumCulled&&mesh.boundingSphere);
    const vertex=new T.Vector3();
    function checkCoat(){
      for(let i=0;i<mesh.geometry.attributes.position.count;i++){
        assert.ok(mesh.boundingSphere.containsPoint(mesh.getVertexPosition(i,vertex)),bear.kind);
      }
    }
    for(const joint of mesh.skeleton.bones){
      assert.ok(!joints.has(joint));
      assert.equal(model.getObjectByName(joint.name),joint);
      joints.add(joint);
    }
    for(const state of [{walking:true},{howl:.36},{windup:.3},{cooldown:1},{stun:1},{}]){
      model.userData.animate(.14,state);
      model.updateMatrixWorld(true);
      checkCoat();
    }
    const tool={ranger:'club',brush:'branch',heavy:'hook',river:'rake'}[bear.kind];
    const drag=tool==='rake';
    for(const t of [.35,.7,.95]){
      model.userData.animate(.25,{tool,toolAction:drag?'drag':'sweep',toolProgress:t,windup:1-t,windupTotal:1,drag:drag?{side:1}:null});
      model.updateMatrixWorld();
      checkCoat();
      const grip=model.getObjectByName('FrontPaw_'+(drag?'L':'R')).localToWorld(new T.Vector3(-.226,.191,0));
      const prop=model.getObjectByName('FieldTool_'+tool);
      assert.ok(prop.visible&&prop.getWorldPosition(new T.Vector3()).distanceTo(grip)<.0001);
      if(drag){
        const tip=prop.localToWorld(new T.Vector3(0,1.52,.495));
        assert.ok(Math.abs(Math.hypot(tip.x-1.1,tip.y-.29)-.29)<.075&&tip.z>1&&tip.z<3);
      }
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

test("岩壁避开全部树木，树桩留在原位，枝叶保留原姿态并渐隐下沉",()=>{
  const scene=new T.Scene(),buried=buriedTrees(layout,height);
  assert.equal(buried.size,0);
  const sim=createSim(layout);
  assert.ok(!sim.state.bees);
  const {trees}=plantForest(scene,layout,{},height);
  assert.equal(trees.filter(Boolean).length,513);
  assert.equal(scene.children.filter(o=>o.isInstancedMesh).reduce((n,o)=>n+o.count,0),2*trees.length);
  trees.forEach((obj,i)=>{
    if(!obj)return;
    const tree=sim.state.trees[i],base=stumpHeight(tree);
    const near=obj.userData.near,crown=fallingCrown(near,base);
    const stump=stumpFrom(tree,near);
    assert.ok(stump.position.equals(obj.position)&&stump.quaternion.equals(near.quaternion));
    const stumpBark=stump.getObjectByName('RootBark'),rings=stump.getObjectByName('EndGrain');
    stumpBark.geometry.computeBoundingBox();
    assert.ok(Math.abs(stumpBark.geometry.boundingBox.max.y*stump.scale.y-base)<.001);
    const top=crown.group.children[0],bark=top.getObjectByName('UpperStem');
    assert.ok(top.scale.equals(near.scale)&&top.quaternion.equals(near.quaternion));
    assert.equal(top.children[1].geometry,near.children[1].geometry);
    bark.geometry.computeBoundingBox();
    assert.ok(bark.geometry.boundingBox.min.y*near.scale.y>2.35+base);
    const log={x:94,y:62,height:.24,axis:{x:1,y:0,z:0},rotation:[0,0,0,1]};
    crown.update({log,fade:0});
    assert.equal(top.children[1].material.opacity,1);
    crown.update({log,fade:.5});
    assert.equal(top.children[1].material.opacity,.5);
    assert.ok(crown.group.position.y<0);
    assert.equal(near.children[1].material.opacity,1);
    const cap=cutLog(layout.trees[i].kind).getObjectByName('EndGrain');
    for(const m of [bark,cap,stumpBark,rings]){
      assert.ok(m.geometry.index.count>60);
      for(const key of ['position','color','normal','uv'])assert.ok(m.geometry.attributes[key].array.every(Number.isFinite));
    }
    crown.dispose();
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

test("七件工具通过手部动画从预备到接触并收势，合批后节点和缩放有效",()=>{
  const camera=new T.PerspectiveCamera(70,16/9,.04,620);
  const draw=createHandPoses(camera,new T.Color(0xffde34),toolModels);
  for(let axe=1;axe<=7;axe++){
    const samples=[0,.22,.45,.73,1].map(p=>{
      const amount=Math.sin(Math.PI*p),seconds=p*.32;
      const {item}=draw({axe,pitch:0,swing:.32-seconds},amount,0,seconds,true);
      camera.updateMatrixWorld(true);
      const data=[];
      item.traverse(n=>{if(n.isMesh)data.push(...n.matrixWorld.elements)});
      assert.ok(data.length&&data.every(Number.isFinite),'工具 '+axe);
      return data;
    });
    assert.notDeepEqual(samples[0],samples[2]);
    assert.notDeepEqual(samples[2],samples[4]);
  }
});

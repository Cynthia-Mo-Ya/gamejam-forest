import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera, Raycaster, Scene, Vector3, Mesh, PlaneGeometry} from './vendor/three.module.min.js';
import {loadValleyLayout} from './test-layout.mjs';
import {gameLayout} from './game-layout.js';
import {createSim} from './sim.js';
import {canFell,strokes} from './harvest.js';
import {plantForest} from './forest.js';
import {createTreeAim} from './tree-aim.js';
import {snapTrees} from './snap.js';
import {buriedTrees,cliffs} from './cliffs.js';
import {createRoomWorld} from '../server/room-world.mjs';
import scene from '../design/default-scene.json' with {type:'json'};

const base=await loadValleyLayout();
const layout=gameLayout({...base,bears:[],tutorial:false});

for(const mobile of [false,true])test((mobile?'触屏':'桌面')+'北侧山洞保留原色洞顶，步行和滑板均可穿过',t=>{
  const previous=globalThis.matchMedia;
  globalThis.matchMedia=()=>({matches:mobile});
  t.after(()=>{if(previous)globalThis.matchMedia=previous;else delete globalThis.matchMedia});
  const world=new Scene(),{width,height}=layout;
  const geometry=new PlaneGeometry(width,height,mobile?width:width*2,1);
  geometry.rotateX(-Math.PI/2).translate(width/2-96,0,height/2-64);
  geometry.setAttribute('color',geometry.attributes.normal.clone());
  const rocks=cliffs(world,null,mobile,layout,new Mesh(geometry));
  for(const rock of rocks){
    const colors=rock.instanceColor;
    for(let i=0;i<rock.count;i++){
      assert.equal(colors.getX(i),colors.getY(i));
      assert.equal(colors.getX(i),colors.getZ(i));
    }
  }
  const {state:s,step,ground,canWalk}=createSim(layout);
  assert.equal(canWalk(30,0),false);
  for(let x=60;x<=75;x++)for(let y=-5;y<=4;y++)assert.ok(canWalk(x,y),x+','+y);
  const ray=new Raycaster(new Vector3(69-96,50,4-64),new Vector3(0,-1,0));
  const [roof]=ray.intersectObjects(rocks,false);
  const hillside=world.getObjectByName('Canyon_Foothills');
  for(const [x,y] of [[59.2,-1.7],[68.8,-3.95],[70.1,-5.4],[69,-7.4]]){
    ray.ray.origin.set(x-96,50,y-64);
    const [floor]=ray.intersectObject(hillside);
    assert.ok(Math.abs(floor.point.y+.055-ground(x,y))<.0001);
  }
  assert.ok(roof && roof.point.y>ground(69,4)+2);
  for(const skating of [false,true]){
    Object.assign(s,{x:89,y:4,yaw:Math.PI});
    if(skating){
      Object.assign(s.skateboard,{x:s.x,y:s.y});
      step(.05,{board:true});
    }
    for(let i=0;i<200&&s.x>49;i++)step(.05,{forward:1});
    assert.equal(s.skating,skating);
    assert.ok(s.x<=49 && Math.abs(s.y-4)<.01 && !s.onRock && !s.air);

    // Cross the former map edge, stop at the low rock, and walk back out.
    Object.assign(s,{x:69,y:4,yaw:-Math.PI/2,moveBasis:null,viewYaw:0,skateSpeed:0});
    for(let i=0;i<65;i++)step(.05,{forward:1});
    assert.ok(s.y < -6 && s.y > -10 && !s.onRock && !s.air);
    for(let i=0;i<65&&s.y<4;i++)step(.05,{forward:-1});
    assert.ok(s.y>=4 && Math.abs(s.x-69)<.01);
    Object.assign(s,{x:60,y:-4,yaw:0,moveBasis:null,viewYaw:0,skateSpeed:0});
    for(let i=0;i<75&&s.x<75;i++)step(.05,{forward:1});
    assert.ok(s.x>=75 && Math.abs(s.y+4)<.01 && !s.onRock && !s.air);
    assert.equal(s.skating,skating);
  }
});

test('发布场景和编辑器试玩均保留全部树木，只有红枫 439 的副本 81 受保护',()=>{
  for(const map of [layout,gameLayout(base,scene)]){
    assert.equal(map.trees.length,573);
    assert.deepEqual(map.trees.filter(t=>t.protected).map(t=>t.instanceId),['copy-81']);
    const maple=map.trees.find(t=>t.instanceId==='copy-81');
    assert.equal(maple.kind,'maple');
    assert.equal(maple.seedIndex,438);
    assert.equal(maple.x,96+scene.edits['copy-81'].p[0]);
    assert.equal(maple.y,64+scene.edits['copy-81'].p[2]);
    assert.equal(maple.heightScale,base.trees[438].scale*scene.edits['copy-81'].s[1]);
    assert.equal(map.trees.filter(canFell).length,572);
  }
  const prior=gameLayout(base, {...scene,copies:scene.copies.slice(0,83)});
  const copyIds=prior.trees.filter(t=>t.instanceId.startsWith('copy-')).map(t=>t.instanceId);
  assert.deepEqual(layout.trees.slice(base.trees.length,552).map(t=>t.instanceId),copyIds);
  assert.deepEqual(layout.trees.slice(552).map(t=>t.instanceId),
    scene.copies.slice(83).filter(c=>c.source.startsWith('tree-')).map(c=>c.id));
  assert.ok(base.trees.every((_,i)=>layout.trees[i].seedIndex===i));
});

test('59 棵复制树和红枫原树均能瞄准、伐倒并掉落原木，保护树保留碰撞',()=>{
  const sim=createSim(layout),s=sim.state;
  const {trees}=plantForest(new Scene(),layout,{},sim.ground);
  for(const id of ['copy-15','copy-17','copy-40','copy-68','tree-095','tree-098','tree-255']){
    const index=layout.trees.findIndex(tree=>tree.instanceId===id);
    assert.equal(trees[index].position.y,scene.edits[id].p[1],id);
  }
  const camera=new PerspectiveCamera(70,16/9,.04,620);
  const aim=createTreeAim(camera,trees,s);
  assert.deepEqual([...buriedTrees(layout,sim.ground)],[]);
  s.axe=5;
  let felled=0;
  for(const tree of s.trees.filter(t=>t.index===438||t.instanceId.startsWith('copy-'))){
    const distance=tree.wood.radius*tree.scale+strokes[s.axe].reach;
    let hit;
    for(let k=0;k<32;k++){
      const yaw=k*Math.PI/16,x=tree.x-Math.cos(yaw)*distance,y=tree.y-Math.sin(yaw)*distance;
      if(!sim.canWalk(x,y))continue;
      Object.assign(s,{x,y,yaw});
      camera.position.set(x-96,sim.ground(x,y)+1.31,y-64);
      camera.lookAt(tree.x-96,sim.ground(tree.x,tree.y)+1.15,tree.y-64);
      camera.updateMatrixWorld();
      hit=aim();
      if(tree.protected||hit?.index===tree.index)break;
    }
    if(tree.protected){
      assert.notEqual(hit?.index,tree.index);
      assert.equal(sim.canWalk(tree.x,tree.y),false);
      assert.deepEqual(snapTrees([tree],tree),[]);
      sim.step(.05,{strike:true,lock:tree.index,hit:{index:tree.index}});
      for(let i=0;i<9;i++)sim.step(.05);
      assert.equal(s.lockedTree,-1);
      assert.equal(tree.hits,0);
      assert.equal(sim.physics.fell(tree),null);
      continue;
    }
    assert.equal(hit?.index,tree.index,tree.instanceId);
    for(let n=0;n<5&&!tree.cut;n++){
      sim.step(.05,{strike:true,lock:tree.index,hit});
      for(let i=0;i<9;i++)sim.step(.05);
    }
    assert.ok(tree.cut,tree.instanceId+' '+s.toast);
    assert.equal(s.drops.length,1);
    assert.equal(s.drops[0].kind,tree.kind);
    sim.resetTimber();
    felled++;
  }
  assert.equal(felled,60);
});

test('联机房间拒绝伤害和响指砍倒保护树，普通复制树正常掉落',t=>{
  const events=[],player={id:'host',lastState:{hp:100,axe:6,pet:'Naiwa'},send:()=>{}};
  const room=createRoomWorld(new Map([[player.id,player]]),msg=>events.push(msg));
  t.after(()=>room.dispose());
  const index=layout.trees.findIndex(tree=>tree.protected);
  const {x,y}=layout.trees[index];
  Object.assign(player.lastState,{x:x+1,y});
  room.setHealth(index,1);
  room.handle(player,{type:'tree_hit',index});
  room.handle(player,{type:'tree_hit',index,pet:true});
  room.handle(player,{type:'snap_trees',indices:[index]});
  assert.deepEqual(events,[]);
  const other=layout.trees.findIndex(tree=>tree.instanceId==='copy-56');
  Object.assign(player.lastState,{x:layout.trees[other].x,y:layout.trees[other].y+1});
  room.setHealth(other,1);
  room.handle(player,{type:'tree_hit',index:other});
  assert.ok(events.some(e=>e.index===other&&e.cut&&e.log));
});

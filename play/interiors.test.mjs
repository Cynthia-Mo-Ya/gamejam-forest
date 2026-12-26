import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from './vendor/three.module.min.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {shopRoom} from './render/town/shop-kit.js';
import {toolShop} from './render/town/tool-decor.js';
import {shopDetails} from './render/town/shop-details.js';
import {entrances,surface} from '../packages/gameplay/travel.ts';
import {elevation} from '../packages/gameplay/mountain.ts';
import {shopFixtures,shopWindows} from '../packages/world/town-collision.ts';
import {createSim} from '../packages/simulation/sim.js';
import {stock,lookAtStock} from '../packages/gameplay/market.ts';
import {dressShops} from './render/town/interiors.js';

const layout=JSON.parse(readFileSync(new URL('../design/layout.json',import.meta.url)));
const ground=(x,y)=>surface(layout,x,y);

async function loadScene(path){
  const data=readFileSync(new URL('../assets/'+path,import.meta.url));
  const {scene}=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
  return scene;
}

test('工具铺只标店名和七件可装备的实物，按购买顺序独立挂在后墙',async()=>{
  const scene=await loadScene('tools/forestry.glb');
  const r=shopRoom(layout,'tools',ground),titles=[];
  r.sign=text=>titles.push(text);
  toolShop(r,scene);shopDetails(r);
  const labels=titles.filter(t=>t!=='响木工具铺'&&t!=='工具铺');
  assert.deepEqual(labels,['剪刀','短柄斧','手锯','电锯','油锯','机械臂','有限手套']);
  const wall=r.finish().getObjectByName('WallTools');
  assert.deepEqual(wall.children.map(t=>t.name),[1,2,3,7,4,5,6].map(i=>'Tool_'+i));
  const [x,y,z]=r.at(0,0);
  let edge=z-r.width/2;
  for(const sample of wall.children){
    const bounds=new T.Box3().setFromObject(sample,true);
    const low=bounds.min,high=bounds.max;
    assert.ok(!bounds.isEmpty()&&low.z>edge&&high.z<z+r.width/2,sample.name+' 不重叠');
    assert.ok(low.x>x+r.depth-1.3&&high.x<x+r.depth-.36,sample.name+' 贴墙');
    assert.ok(low.y>y+1.35&&high.y<y+2.78,sample.name+' 不挡铭牌和灯带');
    edge=high.z;
  }
});

test('五家店的大件阻挡行走，正门和通向主展品的过道保持畅通',()=>{
  const sim=createSim(layout);
  for(const kind of Object.keys(shopWindows)){
    const {x,y}=layout.nodes[entrances[kind]];
    const walk=(u,v)=>kind==='pets'?sim.canWalk(x+u,y+v):sim.canWalk(x+v,y+u);
    for(const [u,v,,,label] of shopFixtures(kind))assert.equal(walk(u,v),false,kind+' '+label);
    for(let step=0;step<=75;step++)for(const u of [-.68,0,.68]){
      assert.ok(walk(u,step/10),kind+' 过道 '+[u,step/10]);
    }
  }
});

test('宠物店入口两侧没有旧动物碰撞，车行四面敞开，地坪无台阶',()=>{
  const sim=createSim(layout),{Y,V}=layout.nodes;
  for(const side of [-1,1]){
    for(let i=15;i<=38;i++)assert.ok(sim.canWalk(Y.x+side*4,Y.y+i/10),'宠物店入口');
  }
  const [x0,y0,x1,y1]=layout.buildings_minxy_maxxy.garage;
  for(const [x,y] of [[x0,V.y],[x1,V.y],[x0+5,y0],[x0+5,y1]]){
    assert.ok(sim.canWalk(x,y),'展厅边缘无墙 '+[x,y]);
    for(const d of [-.25,0,.25]){
      assert.equal(ground(x+d,y+d),elevation(x+d,y+d)+.055,'展厅四周无台阶 '+[x,y]);
    }
  }
});


test('三个裤架都能从前方选中，展架之间的两条通道能走到后柜',()=>{
  const sim=createSim(layout),{x,y}=layout.nodes.I,offers=stock(layout);
  for(const [u,id] of [[-2.4,2],[0,3],[2.4,4]]){
    const view={x:x+8.2,y:y+u,yaw:0};
    assert.ok(sim.canWalk(view.x,view.y));
    assert.equal(lookAtStock(view,'I',offers)?.id,id);
  }
  for(const u of [-1.5,1.5])for(let v=8;v<12;v+=.1){
    assert.ok(sim.canWalk(x+v,y+u),'裤架间过道 '+[u,v]);
  }
});

test('商店装修后，七件工具、三条牛仔裤和四只宠物的价签仍对准对应实物',async()=>{
  const scene=new T.Scene(),offers=stock(layout);
  assert.deepEqual(offers.filter(o=>o.shop==='I').map(o=>o.id),[2,3,4]);
  const tools=await loadScene('tools/forestry.glb'),player=await loadScene('characters/doudou.glb');
  dressShops(scene,layout,ground,{},tools,player.getObjectByName('DoudouBody'));
  for(const {key,shop,id,x,y} of offers){
    if(shop==='L'&&id){
      const sample=scene.getObjectByName('Tool_'+id);
      const bounds=new T.Box3().setFromObject(sample,true);
      assert.ok(bounds.min.z<=y-64&&bounds.max.z>=y-64,key+' 对准本格工具');
      assert.ok(Math.abs(bounds.min.x-(x-96))<.8,key+' 靠近展架');
    }else if(shop==='Y'){
      const {petStalls}=await import('./render/town/pet-display.js');
      assert.equal(x,layout.nodes.Y.x+petStalls[id].u);
      assert.ok(Math.abs(y-layout.nodes.Y.y-petStalls[id].v)<.25);
    }else if(shop==='I'){
      const sample=scene.getObjectByName('Denim_Level_'+id);
      assert.ok(sample?.children.length,key+' 包含实物模型');
      assert.ok(Math.abs(sample.position.z+64-y)<.01,key+' 价签居中');
      assert.ok(Math.abs(sample.position.x+96-x)<.5,key+' 价签位于展品附近');
    }
  }
});

test('开场远景不叠加零亮度的商店灯，靠近展品和退出开场时恢复',async()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera();
  const tools=await loadScene('tools/forestry.glb'),player=await loadScene('characters/doudou.glb');
  const update=dressShops(scene,layout,ground,{},tools,player.getObjectByName('DoudouBody'));
  const light=scene.children.find(child=>child.isPointLight);
  camera.position.set(999,0,999);
  update(camera,0,undefined,true);
  assert.equal(light.visible,false);
  update(camera);
  assert.equal(light.visible,true);
  camera.position.copy(scene.getObjectByName('Interior_garage').userData.anchor);
  update(camera,0,undefined,true);
  assert.ok(light.visible&&light.intensity>0);
});

test('五家店的门牌朝向街道，在室内展品隐藏后仍可辨认且不挡门',async()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera();
  const tools=await loadScene('tools/forestry.glb'),player=await loadScene('characters/doudou.glb');
  const update=dressShops(scene,layout,ground,{},tools,player.getObjectByName('DoudouBody'));
  for(const kind of Object.keys(shopWindows)){
    const {x,y,name}=layout.nodes[entrances[kind]];
    const sign=scene.getObjectByName('Nameboard_'+kind),room=scene.getObjectByName('Interior_'+kind);
    assert.equal(sign.userData.label,name);
    const forward=sign.getWorldDirection(new T.Vector3());
    assert.ok(kind==='pets'?forward.z<-.99:forward.x<-.99);
    const base=new T.Box3().setFromObject(sign,true).min.y;
    assert.ok(base>elevation(x,y)+(kind==='garage'?6:3));
    camera.position.copy(room.userData.anchor).addScaledVector(forward,82);
    update(camera);
    assert.ok(sign.visible&&!room.visible);
    camera.position.addScaledVector(forward,90);
    update(camera);
    assert.ok(!sign.visible);
  }
});

test('牛仔裤店只保留三个裤架，每架的款名、实物、叠放布料和碰撞位置一致',async()=>{
  const {denimShop}=await import('./render/town/denim-decor.js');
  const {denimDye}=await import('./render/actors/denim.js');
  const {jeans,jeanStands}=await import('../packages/gameplay/jeans.ts');
  const scene=await loadScene('characters/doudou.glb');
  const r=shopRoom(layout,'denim',ground),labels=[];
  r.sign=(text,u)=>labels.push([text,u]);
  denimShop(r,scene.getObjectByName('DoudouBody'));
  assert.deepEqual(labels,[['铁钳工装裤',-3],['龙卷喇叭裤',0],['漏气灯笼裤',3]]);
  assert.deepEqual(labels.map(([name])=>name),jeans.map(([name])=>name));
  assert.deepEqual(shopFixtures('denim').filter(f=>f[4]==='Shop_Display').map(f=>f[0]),jeanStands);
  const folded=r.g.children.filter(m=>m.name==='FoldedDenim');
  const table=folded.filter(m=>m.position.x<r.at(0,9)[0]);
  assert.deepEqual(table.map(m=>m.material.color.getHex()),[2,3,4].map(denimDye));
  const room=r.finish();
  assert.equal(room.getObjectByName('Denim_Level_1'),undefined);
  for(const [index,u] of jeanStands.entries()){
    const id=[2,3,4][index],sample=room.getObjectByName('Denim_Level_'+id);
    assert.equal(sample.position.z,r.at(u,10.05)[2]);
    const cloth=sample.children[0];
    assert.ok(cloth.geometry.getAttribute('cutPoint'));
    assert.equal(cloth.material.customProgramCacheKey(),'doudou-jeans-'+id);
    assert.equal(cloth.material.color.getHex(),denimDye(id));
    assert.ok(cloth.material.emissiveIntensity>0);
    const stack=folded.filter(m=>Math.abs(m.position.z-sample.position.z)<.5);
    assert.ok(stack.length&&stack.every(m=>m.material.color.equals(cloth.material.color)));
  }
});

test('整张放木地毯能走过，左侧轮盘仍有碰撞，中间可走到后窗',async()=>{
  const {wheelU,wheelRadius,wheelDepth,rugU,rugDepth,rugWidth,rugLength,rugTop}=await import('../packages/gameplay/casino.ts');
  const {logHalf}=await import('../packages/gameplay/carry.ts');
  const {x,y}=layout.nodes.Z,sim=createSim(layout);
  const left=rugU-rugWidth/2,right=wheelU+wheelRadius;
  assert.ok(left-right>.9);
  for(let i=6;i<12.8;i+=.08)assert.ok(sim.canWalk(x+i,y+(left+right)/2));
  assert.ok(rugWidth>2*logHalf+1&&rugLength>3.5);
  const {prizeShop}=await import('./render/town/prize-decor.js');
  const r=shopRoom(layout,'prize',ground);
  r.sign=()=>assert.fail('地毯不按颜色划分或悬挂倍率牌');
  prizeShop(r);
  const rug=r.g.getObjectByName('WovenRug');
  assert.deepEqual(rug.position.toArray(),r.at(rugU,rugDepth,rugTop));
  assert.ok(rugTop<.02);
  assert.equal(sim.canWalk(x+wheelDepth,y+wheelU),false);
  for(let u=-rugWidth/2;u<=rugWidth/2;u+=.25)
    for(let v=-rugLength/2;v<=rugLength/2;v+=.25)
      assert.ok(sim.canWalk(x+rugDepth+v,y+rugU+u));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from './vendor/three.module.min.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {shopRoom} from './shop-kit.js';
import {toolShop} from './tool-decor.js';
import {shopDetails} from './shop-details.js';
import {entrances,surface} from './travel.js';
import {elevation} from './mountain.js';
import {shopFixtures,shopWindows} from './town-collision.js';
import {createSim} from './sim.js';
import {stock} from './market.js';
import {dressShops} from './interiors.js';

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
  assert.deepEqual(labels,['剪刀','短柄斧','手锯','电锯','油锯','机械臂','无限手套']);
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


test('商店装修后，七件工具、四条牛仔裤和四只宠物的价签仍对准对应实物',async()=>{
  const scene=new T.Scene(),offers=stock(layout);
  const tools=await loadScene('tools/forestry.glb'),player=await loadScene('characters/doudou.glb');
  dressShops(scene,layout,ground,{},tools,player.getObjectByName('DoudouBody'));
  for(const {key,shop,id,x,y} of offers){
    if(shop==='L'&&id){
      const sample=scene.getObjectByName('Tool_'+id);
      const bounds=new T.Box3().setFromObject(sample,true);
      assert.ok(bounds.min.z<=y-64&&bounds.max.z>=y-64,key+' 对准本格工具');
      assert.ok(Math.abs(bounds.min.x-(x-96))<.8,key+' 靠近展架');
    }else if(shop==='Y'){
      const {petStalls}=await import('./pet-display.js');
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

test('牛仔裤店的四个裤架和款名按购买顺序排列，展示角色穿戴的真实布料',async()=>{
  const {denimShop}=await import('./denim-decor.js');
  const {jeans,jeanStands}=await import('./jeans.js');
  const data=readFileSync(new URL('../assets/characters/doudou.glb',import.meta.url));
  const {scene}=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
  const r=shopRoom(layout,'denim',ground),labels=[];
  r.sign=text=>labels.push(text);
  denimShop(r,scene.getObjectByName('DoudouBody'));
  const room=r.finish();
  assert.deepEqual(labels,jeans.map(([name])=>name));
  assert.equal(labels.length,4);
  for(const [index,u] of jeanStands.entries()){
    const sample=room.getObjectByName('Denim_Level_'+(index+1));
    assert.equal(sample.position.z,r.at(u,10.05)[2]);
    const cloth=sample.children[0];
    assert.ok(cloth.geometry.getAttribute('cutPoint'));
    assert.equal(cloth.material.customProgramCacheKey(),'doudou-jeans-'+(index+1));
  }
});

test('整张放木地毯能走过，左侧轮盘仍有碰撞，中间可走到后窗',async()=>{
  const {wheelU,wheelRadius,wheelDepth,rugU,rugDepth,rugWidth,rugLength,rugTop}=await import('./casino.js');
  const {logHalf}=await import('./carry.js');
  const {x,y}=layout.nodes.Z,sim=createSim(layout);
  const left=rugU-rugWidth/2,right=wheelU+wheelRadius;
  assert.ok(left-right>.9);
  for(let i=6;i<12.8;i+=.08)assert.ok(sim.canWalk(x+i,y+(left+right)/2));
  assert.ok(rugWidth>2*logHalf+1&&rugLength>3.5);
  const {prizeShop}=await import('./prize-decor.js');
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

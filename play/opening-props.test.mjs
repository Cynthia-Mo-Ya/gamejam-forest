import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {phone} from '../tools/cg/props.js';
import {direct} from '../tools/cg/takes.js';
import {openingCadence} from '../tools/cg/live.js';

test('音轨时间在刷新边界轻微波动时保持开场节奏，停顿和跳转不补画旧帧',()=>{
  for(const fps of [30,60]){
    for(const refresh of [60,90,120,144]){
      const sample=openingCadence(fps);
      let count=0;
      for(let i=0;i<refresh*6;i++){
        const now=i/refresh+(i%2?.0003:0);
        if(sample(now))count++;
        assert.equal(sample(now),false);
      }
      assert.ok(Math.abs(count-fps*6)<=1,`${fps} fps on ${refresh} Hz: ${count}`);
      assert.equal(sample(44.8),true);
      assert.equal(sample(44.801),false);
      assert.equal(sample(1.2),true);
      assert.equal(sample(1.2),false);
    }
  }
});

const canvases=[];
function fakeCanvas(){
  const ops=[];
  const canvas={ops,width:0,height:0,getContext:()=>ctx};
  const ctx=new Proxy({canvas,createLinearGradient(){return {addColorStop(){}}}},
    {get(target,name){
      if(name in target)return target[name];
      return (...args)=>{if(canvas.height===1940||canvas.height===970)ops.push([name,...args]);};
    },
    set(target,name,value){
      if(canvas.height===1940||canvas.height===970)ops.push(['=',name,value]);
      target[name]=value;return true;
    }});
  canvases.push(canvas);
  return canvas;
}
globalThis.document={createElement:fakeCanvas};
globalThis.Path2D=class{constructor(code){this.code=code}};
const screen=mobile=>mobile.g.children.find(o=>o.material?.alphaTest===.41).material.map;

test('开场手机的七个页面使用同一张原尺寸贴图，连续按住不重复上传',()=>{
  canvases.length=0;
  const device=phone(new T.Group());
  assert.equal(screen(device),null);
  device.prepare();
  const map=screen(device);
  assert.deepEqual([map.image.width,map.image.height],[1200,1940]);
  assert.equal(map.colorSpace,T.SRGBColorSpace);
  for(const [i,page] of [0,1,6,7,2,3,4,2,7,0].entries()){
    const version=map.version,mode=page>>1,pressed=!!(page&1);
    device.set(mode,pressed);
    assert.equal(screen(device),map);
    assert.equal(map.version,version+Number(i!==0));
    map.image.ops.length=0;
    device.set(mode,pressed,.23);
    assert.equal(map.image.ops.length,0);
    assert.equal(map.version,version+Number(i!==0));
  }
  assert.equal(canvases.length,1);
});

function stage(){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera();
  function node(name,parent=scene){
    const group=new T.Group();group.name=name;parent.add(group);return group;
  }
  scene.add(camera);
  const bear=node('TestBear'),head=node('Head',bear),room=node('Den_Bed');
  const plaid=new T.MeshBasicMaterial({map:new T.Texture()});
  room.add(new T.Mesh(new T.BoxGeometry(),plaid));
  node('CabinFridgeDoor');node('Hollow_Den');
  const world={scene,camera,people:node('Player'),units:[null,bear],g:()=>0,telegraphs:[],shadows:Array.from({length:4},()=>new T.Group())};
  const s={trees:[],bears:[{},{}]};
  s.trees[23]={kind:'oak',x:54,y:75,hits:0,marks:[],cut:false,wood:{hp:100}};
  const lens=direct({s,face(){},wordmark:[]});
  const initial=scene.children.slice();
  const counts=new Map();
  function track(item){
    if(!item||counts.has(item))return;
    counts.set(item,0);
    item.addEventListener('dispose',()=>counts.set(item,counts.get(item)+1));
  }
  track(plaid);track(plaid.map);
  function sample(t){
    lens.before(t);lens.camera(world);
    scene.traverse(o=>{if(o.material?.map?.isTexture)track(o.material.map)});
  }
  function close(){
    lens.dispose();
    for(const [item,n] of counts)assert.equal(n,item===plaid||item===plaid.map?0:1);
    assert.deepEqual(scene.children,initial);
    assert.equal(head.children.length,0);
    assert.equal(camera.children.length,0);
  }
  return {sample,close};
}
test('提前跳过不创建手机屏幕，门牌共享图只释放一次',()=>{
  canvases.length=0;
  const entry=stage();
  entry.sample(0);
  assert.ok(!canvases.some(c=>c.height===1940));
  entry.close();
});
test('预热、特写、二次观看和从后段开始均仅使用一张手机屏幕，退出释放私有贴图并保留共享床单',()=>{
  for(const sequence of [[2.6,6.7,8.2,14,16,38.9,39.3,41,6.7],[41]]){
    canvases.length=0;
    const entry=stage();
    for(const t of sequence){
      entry.sample(t);
      assert.equal(canvases.filter(c=>c.height===1940).length,1);
    }
    entry.close();
  }
});

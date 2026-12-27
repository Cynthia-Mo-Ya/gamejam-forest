import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {phone} from './opening/props.ts';
import {direct} from './opening/takes.ts';
import {splitTake} from './opening/split.ts';
import {openingCadence} from './opening/live.ts';
import {bedroomView} from './opening/snuggle.ts';

test('卧室机位只绘制室内与灯光，跳过、回看或结束时恢复镜头和所有原有图层',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera();
  const den=new T.Group(),bed=new T.Mesh(),lamp=new T.PointLight(),outside=new T.Mesh();
  const mirrorLight=new T.DirectionalLight();
  mirrorLight.layers.set(1);
  camera.layers.enable(5);
  bed.layers.enable(2);
  den.add(bed);
  scene.add(den,lamp,outside,mirrorLight);
  const view=bedroomView(scene,[den]);
  const objects=[camera,den,bed,lamp,outside,mirrorLight];
  const masks=()=>objects.map(o=>o.layers.mask);
  const original=masks();
  for(let i=0;i<3;i++){
    view.enter(camera);
    assert.ok([lamp,den,bed].every(o=>camera.layers.test(o.layers)));
    assert.equal(camera.layers.test(outside.layers),false);
    assert.equal(camera.layers.test(mirrorLight.layers),false);
    if(i===2)break;
    view.restore();
    assert.equal(camera.layers.mask,original[0]);
  }
  view.dispose();
  assert.deepEqual(masks(),original);
});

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

test('横屏 60/120 Hz 上按刷新时钟均分画面，音轨短抖动不会交替丢帧和补帧',()=>{
  for(const refresh of [60,120])for(const fps of [30,60]){
    const sample=openingCadence(fps),indices=[];
    for(let i=0;i<refresh*8;i++){
      const t=i/refresh;
      const audio=t+Math.sin(i*2.73)*.0029;
      if(sample(audio,200+t))indices.push(i);
      assert.equal(sample(audio,200+t),false);
    }
    assert.equal(indices.length,8*fps);
    assert.ok(indices.every((n,i)=>n===i*refresh/fps));
    assert.equal(sample(8.1,212),true);
    assert.equal(sample(8.1,214),false);
    assert.equal(sample(8.11,214.01),true);
    assert.equal(sample(2,214.018),true);
    assert.equal(sample(21,214.019),true);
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

test('手机端的开场特写用四分之一像素，七个页面的文字、图案和点击反馈一致',()=>{
  const desktop=phone(new T.Group()),compact=phone(new T.Group(),true);
  const map=compact.prepare();
  assert.deepEqual([map.image.width,map.image.height],[600,970]);
  assert.equal(map,screen(compact));
  desktop.prepare();
  const paint=device=>screen(device).image.ops.filter(([op])=>op!=='scale');
  assert.deepEqual(paint(compact),paint(desktop));
  for(const page of [1,6,7,2,3,4,0]){
    for(const device of [compact,desktop]){
      screen(device).image.ops.length=0;
      device.set(page>>1,!!(page&1));
    }
    assert.ok(paint(compact).length);
    assert.deepEqual(paint(compact),paint(desktop));
    assert.equal(screen(compact),map);
    assert.equal(map.version,screen(desktop).version);
  }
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

test('分屏时退出会恢复主镜头并释放熊窝副机位',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(),sun=new T.DirectionalLight();
  sun.castShadow=true;
  scene.add(sun);
  const releases=[];
  const renderer={render(world,other){
    assert.equal(world,scene);
    assert.notEqual(other,camera);
    other.addEventListener('dispose',()=>releases.push('secondary'));
  }};
  camera.addEventListener('dispose',()=>releases.push('main'));
  const split=splitTake({scene,camera,renderer,units:[{},{}],shadows:[{},{},{},{}]},
    {startle(){}},new T.PointLight());
  split.frame(18);
  assert.equal(camera.view.enabled,true);
  split.compose(new Proxy({},{get:()=>()=>{}}),18);
  split.dispose();
  assert.equal(camera.view.enabled,false);
  assert.equal(split.active,false);
  assert.deepEqual(releases,['secondary']);
});

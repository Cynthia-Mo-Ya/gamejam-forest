import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from './vendor/three.module.min.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {coverFrames} from './render/cover/cover-frames.ts';
import {bindCover,finishLoadingTrip} from './ui/cover.ts';
import {openForestMenu} from './render/cover/cover-scene.ts';
import {playOpening} from './ui/opening.ts';

const noop=()=>{};
const emit=(target,name)=>target.dispatchEvent(new Event(name));

function browser(t){
  let time=0,next=0;
  const pending=new Map(),motion=Object.assign(new EventTarget(),{matches:false});
  const globals={
    document:new EventTarget(),window:new EventTarget(),matchMedia:()=>motion,
    innerWidth:1280,innerHeight:720,devicePixelRatio:2,
    requestAnimationFrame(fn){pending.set(++next,fn);return next},
    cancelAnimationFrame(id){pending.delete(id)}
  };
  t.mock.method(performance,'now',()=>time);
  Object.assign(globalThis,globals);
  t.after(()=>{for(const name of Object.keys(globals))delete globalThis[name]});
  function step(count=1){
    while(count--){
      time+=1000/60;
      const tasks=[...pending.values()];
      pending.clear();
      for(const fn of tasks)fn(time);
    }
  }
  return {motion,pending,step};
}

test('没有影片时，开场预绘也等待图形恢复，断开后不再进入游戏',async t=>{
  browser(t);
  document.querySelector=()=>null;
  const passes=[];
  const stages=[()=>passes.push('cabin'),()=>passes.push('mirror')];
  const begin=()=>passes.push('start');
  const {promise,resolve}=Promise.withResolvers();
  const graphics={restoring:promise};
  const ready=playOpening(begin,stages,graphics);
  assert.deepEqual(passes,[]);
  graphics.restoring=null;
  resolve();
  await ready;
  assert.deepEqual(passes,['cabin','mirror','start']);
  graphics.failed=true;
  playOpening(begin,stages,graphics);
  assert.deepEqual(passes,['cabin','mirror','start']);
});

test('封面被加载纸、后台或影片遮挡时停帧，返回后不补帧，减弱动态仅按需刷新',async t=>{
  const {motion,pending,step}=browser(t);
  const draws=[];
  let releases=0;
  const frames=coverFrames(motion,(dt,resize)=>draws.push({dt,resize}),noop,()=>releases++);
  step(120);
  assert.equal(pending.size,0);
  assert.equal(draws.length,0);
  document.hidden=true;
  await finishLoadingTrip({reveal:frames.start});
  step(60);
  assert.equal(pending.size,0);
  document.hidden=false;
  emit(document,'visibilitychange');
  step(60);
  assert.equal(draws.length,30);
  document.hidden=true;
  emit(document,'visibilitychange');
  emit(window,'resize');
  assert.equal(pending.size,0);
  step(60);
  document.hidden=false;
  emit(document,'visibilitychange');
  step();
  assert.ok(draws.at(-1).resize&&draws.at(-1).dt<.02);
  motion.matches=true;
  emit(motion,'change');
  step(60);
  assert.equal(pending.size,0);
  emit(window,'focusin');
  emit(window,'pointerover');
  assert.equal(pending.size,1);
  step();
  assert.equal(pending.size,0);
  motion.matches=false;
  emit(motion,'change');
  step(2);
  assert.equal(pending.size,1);
  frames.stop();
  frames.stop();
  emit(window,'resize');
  emit(motion,'change');
  assert.equal(pending.size,0);
  assert.equal(releases,1);
});

test('WebGL 设备中断时封面不重建镜头缓冲，恢复后只补一次布局',t=>{
  const {motion,pending,step}=browser(t);
  const canvas=new EventTarget(),updates=[];
  const frames=coverFrames(motion,(dt,resized)=>updates.push({dt,resized}),noop,noop,canvas);
  frames.start();
  step(2);
  assert.equal(updates.length,1);
  emit(canvas,'webglcontextlost');
  emit(window,'resize');
  emit(window,'focusin');
  step(60);
  assert.equal(updates.length,1);
  assert.equal(pending.size,0);
  emit(canvas,'webglcontextrestored');
  emit(window,'resize');
  step();
  assert.equal(updates.length,2);
  assert.ok(updates[1].dt<.02&&updates[1].resized);
  frames.stop();
  emit(canvas,'webglcontextrestored');
  assert.equal(pending.size,0);
});

function buttonsAndCanvas(t){
  const lines=[];
  const gradient=()=>({addColorStop:noop});
  const ctx=new Proxy({createLinearGradient:gradient,createRadialGradient:gradient},
    {get:(context,key)=>context[key]??noop});
  const node=()=>Object.assign(new EventTarget(),{
    dataset:{},style:{setProperty(key,value){this[key]=value}},classList:{toggle:noop},
    setAttribute:noop,removeAttribute:noop,append(line){lines.push(line)},insertBefore:noop,
    matches:()=>false,contains:()=>false,getContext:()=>ctx,remove(){this.removed=true}
  });
  const buttons=[node(),node()],sign=node(),load=node(),back=node();
  sign.querySelectorAll=()=>buttons;
  const elements={'.rg-sign':sign,'.rg-back':back,'.rg-options':node(),'.rg-offline':node()};
  load.querySelector=key=>elements[key];
  document.querySelector=key=>key==='.rg-load'?load:null;
  document.createElement=node;
  globalThis.Path2D=class {};
  t.after(()=>{delete globalThis.Path2D});
  return {buttons,back,lines};
}

test('加载纸揭开前设备丢失，已停用的封面不会重新开始绘制',async t=>{
  const {motion,pending,step}=browser(t);
  motion.matches=true;
  buttonsAndCanvas(t);
  const cover=bindCover({sound:{play:noop,dispose:noop}});
  let released=0;
  cover.attach(coverFrames(motion,()=>assert.fail(),noop,()=>released++));
  cover.suspend();
  await finishLoadingTrip(cover);
  emit(window,'resize');
  step();
  assert.equal(pending.size,0);
  assert.equal(released,1);
  cover.dispose();
});

async function menuScene(t){
  const data=await readFile(new URL('../assets/characters/doudou.glb',import.meta.url));
  const player=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
  const {motion,pending,step}=browser(t);
  motion.matches=true;
  const {buttons,back,lines}=buttonsAndCanvas(t);
  const save={available:false},rooms=[];
  const cover=bindCover({save,lanUi:{open:host=>rooms.push(host)},sound:{play:noop,dispose:noop}});
  const scene=new T.Scene(),sun=new T.DirectionalLight(),sky=new T.Group();
  sky.name='SummerSky';sun.castShadow=true;
  scene.fog=new T.FogExp2();
  scene.add(sky,sun,sun.target,new T.DirectionalLight(),new T.HemisphereLight());
  const tree=new T.BoxGeometry(),shared=new T.MeshLambertMaterial(),contact=new T.Texture();
  for(const kind of ['pine','oak','maple'])for(const part of ['wood','leaves']){
    const mesh=new T.Mesh(tree,shared);
    mesh.name='Woodland_'+kind+'_'+part;
    scene.add(mesh);
  }
  return {player,motion,pending,step,buttons,back,lines,save,rooms,cover,scene,sun,sky,tree,shared,contact};
}

test('封面首次绘制失败时还原林场灯光、雾和相机，释放临时镜头与模型并保留共享资源',async t=>{
  const {scene,player,cover,motion,pending,sun,sky,tree,shared,contact}=await menuScene(t);
  const base=scene.children.slice(),skyScale=sky.scale.clone(),angle=sky.rotation.y;
  const density=scene.fog.density,haze=scene.fog.color.clone(),size=sun.shadow.camera.right;
  const intensity=sun.intensity,lightColor=sun.color.clone();
  const disposed=[];
  let drawn=false;
  const watch=(item,key)=>item.addEventListener('dispose',()=>disposed.push(key));
  for(const resource of [tree,shared,contact,player.scene.getObjectByName('DoudouBody').geometry])watch(resource,'shared');
  const renderer={
    extensions:{has:()=>true},setDrawingBufferSize:noop,getDrawingBufferSize:out=>out.set(960,540),
    setRenderTarget(target){if(target)watch(target,'lens')},getRenderTarget:()=>null,
    render(stage,camera){
      drawn=true;
      watch(camera,'camera');
      watch(stage.getObjectByName('ForestMenu'),'stage');
      watch(stage.getObjectByName('DoudouBody').material,'actor');
      throw Error('模拟封面绘制中断');
    }
  };
  const feet={height:()=>0,place:noop,create:()=>new T.Mesh(new T.PlaneGeometry(),new T.MeshBasicMaterial({map:contact}))};
  await assert.rejects(openForestMenu({renderer,scene,layout:{nodes:{P:{x:96,y:64}}},player,feet,update:noop,
    light:Object.assign(noop,{setQuality:noop}),mobile:false,reducedMotion:motion,
    quality:()=>({pixels:3100000,shadow:2048,grass:1}),cover}),/模拟封面绘制中断/);
  assert.equal(drawn,true);
  assert.deepEqual(disposed.sort(),['actor','camera','lens','stage']);
  cover.dispose();
  assert.equal(disposed.length,4);
  assert.equal(pending.size,0);
  assert.deepEqual(scene.children,base);
  assert.ok(sky.scale.equals(skyScale));
  assert.equal(sky.rotation.y,angle);
  assert.ok(sun.color.equals(lightColor));
  assert.equal(sun.intensity,intensity);
  assert.equal(sun.shadow.camera.right,size);
  assert.ok(scene.fog.color.equals(haze));
  assert.equal(scene.fog.density,density);
});

test('封面只预热一次，存档、联机与横屏缩放均可唤醒，交接回收私有资源并保留林木和角色',async t=>{
  const {player,motion,pending,step,buttons,back,lines,save,rooms,cover,scene,tree,shared,contact}=await menuScene(t);
  const base=scene.children.slice(),high={pixels:3100000,shadow:2048,grass:1};
  let draws=0,sizes=0,buffer,screen,target,level=high;
  const renderer={
    extensions:{has:()=>true},
    setDrawingBufferSize(w,h,ratio){buffer=[w,h,ratio];sizes++},
    getDrawingBufferSize(out){const [w,h,r]=buffer;out.set(w*r,h*r).floor()},
    setRenderTarget(value){if(value)target=value},getRenderTarget:()=>null,
    render(stage){if(stage===scene)draws++;else screen=stage}
  };
  const feet={height:()=>0,place:noop,create:()=>new T.Mesh(new T.PlaneGeometry(),new T.MeshBasicMaterial({map:contact}))};
  const menu=await openForestMenu({renderer,scene,layout:{nodes:{P:{x:96,y:64}}},player,feet,update:noop,
    light:Object.assign(noop,{setQuality:noop}),mobile:false,reducedMotion:motion,quality:()=>level,cover});
  step(60);
  assert.equal(draws,1);
  await finishLoadingTrip(cover);
  step(60);
  assert.equal(draws,1);
  assert.equal(pending.size,0);
  innerWidth=844;innerHeight=390;
  emit(window,'resize');emit(window,'resize');
  step();
  assert.deepEqual(buffer,[844,390,2]);
  assert.equal(sizes,2);
  assert.equal(draws,2);
  assert.equal(target.width,1688);
  level={pixels:600000,shadow:512,grass:.4};
  emit(window,'change');step();
  assert.equal(target.width,1);
  level=high;
  emit(window,'change');step();
  assert.equal(target.width,1688);
  const raster=t.mock.method(lines[0],'getContext');
  const click=button=>{button.onclick({detail:1});step()};
  click(buttons[0]);
  assert.equal(buttons[0].dataset.action,'new');
  assert.ok(buttons[1].hidden);
  click(back);click(buttons[0]);
  assert.equal(raster.mock.callCount(),1);
  save.available=true;
  emit(window,'storage');
  step();
  assert.deepEqual(buttons.map(b=>b.dataset.action),['continue','new']);
  assert.ok(buttons.every(b=>!b.disabled));
  // In the close-up, resizing must reproject both sets of controls without
  // rerasterizing the wording or keeping the reduced-motion loop alive.
  for(const [width,height] of [[1280,720],[640,360],[844,390]]){
    innerWidth=width;innerHeight=height;
    emit(window,'resize');step();
    assert.equal(pending.size,0);
    const inside=(x,y,w,h)=>assert.ok(w>0&&h>0&&x>=0&&y>=0&&x+w<=width&&y+h<=height);
    for(const {style} of buttons){
      const w=parseFloat(style['--label-w']);
      inside(parseFloat(style['--label-x']),parseFloat(style['--label-y']),w,w*42/117);
    }
    for(const {style} of cover.planks){
      inside(...[style.left,style.top,style.width,style.height].map(parseFloat));
    }
  }
  assert.equal(raster.mock.callCount(),2);
  click(back);
  click(buttons[1]);
  click(buttons[0]);
  click(buttons[1]);
  assert.deepEqual(rooms,[true,false]);
  assert.equal(pending.size,0);

  const stationary=[];
  scene.getObjectByName('ForestMenu').traverse(o=>{
    if(o.isInstancedMesh&&o.geometry.type==='PlaneGeometry')stationary.push([o.count,o.instanceMatrix.version]);
  });
  // Repeated reduced-motion redraws keep the same leaves and dust.
  assert.deepEqual(stationary.sort(([a],[b])=>a-b),[[32,1],[52,1]]);
  const disposed=new Map();
  function watch(item){
    disposed.set(item,0);
    item.addEventListener('dispose',()=>disposed.set(item,disposed.get(item)+1));
  }
  const body=player.scene.getObjectByName('DoudouBody');
  const borrowed=[tree,shared,contact,body.geometry,body.material];
  borrowed.forEach(watch);
  let batches=0,instances=0,casters=0;
  for(const root of scene.children.filter(o=>!base.includes(o)))root.traverse(o=>{
    watch(o);
    if(o.geometry===tree){batches++;instances+=o.count;if(o.castShadow)casters+=o.count}
    if(o.skeleton){
      assert.ok(!o.frustumCulled&&o.boundingSphere);
      assert.notEqual(o.boundingSphere,o.geometry.boundingSphere);
      o.skeleton.computeBoneTexture();
      watch(o.skeleton.boneTexture);
    }
  });
  assert.deepEqual([batches,instances,casters],[10,22,16]);
  watch(target);screen.traverse(watch);
  cover.suspend();
  assert.equal(disposed.get(target),1);
  emit(window,'resize');
  assert.equal(pending.size,0);
  // A build without a film hands off synchronously.
  playOpening(()=>{menu.dispose();cover.dispose()});
  menu.dispose();
  assert.ok(lines.every(line=>line.removed&&line.width===0));
  assert.deepEqual(scene.children,base);
  for(const [resource,n] of disposed)assert.equal(n,borrowed.includes(resource)?0:1,resource.name||resource.type);
});

import * as T from '../play/vendor/three.module.min.js';
import {loadAssets} from '../play/assets.js';
import {buildWorld} from './world.js';
import {createLighting,presets,defaults} from './lighting.js';
import {viewport} from './viewport.js';
import {blank,transform,storeMove,setScene,parseScene,checkCamera,addLamp,duplicateItem,deleteItem,restoreItem} from './project.js';
import {registerColors} from './original-color.js';
import {panels,$,btn,escapeHTML,isLayer} from './panels.js';
import {icon} from './icons.js';
import {views} from './views.js';

const embedded=JSON.parse($('snapshot').textContent);
const storageKey='timber-valley-editor:1:'+(embedded?.uid||location.pathname);
const standalone=document.currentScript&&!document.currentScript.src;
const template=standalone?'<!DOCTYPE html>\n'+document.documentElement.outerHTML:'';
for(const el of document.querySelectorAll('[data-ico]'))el.innerHTML=icon(el.dataset.ico,el.parentNode.classList.contains('mount')?44:16);

const app={data:blank(),active:'sun',tab:'environment',items:new Map()};
const canvas=$('view'),popup=$('popup'),dialog=$('modal');
let original=null,preview=false,history=[],redo=[],pending=null,timer,saveTimer,dirty=false;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function toast(message){
  clearTimeout(timer);$('toast').textContent=message;$('toast').classList.add('show');
  timer=setTimeout(()=>$('toast').classList.remove('show'),2100);
}
function saveLocal(){
  clearTimeout(saveTimer);
  if(original)return;
  try{
    localStorage.setItem(storageKey,JSON.stringify(doc()));
    dirty=false;$('saved').innerHTML=icon('Check',15)+'已自动保存';
  }catch{
    $('saved').innerHTML=icon('CloudOff',15)+'请另存文件';
    dirty=true;
  }
}
function schedule(){
  dirty=true;clearTimeout(saveTimer);
  if($('saved').textContent!=='正在保存')$('saved').innerHTML=icon('CircleDot',13)+'正在保存';
  saveTimer=setTimeout(saveLocal,420);
}
app.cameraChanged=()=>{if(!original&&app.ui)schedule()};
function doc(){
  return {...(original||app.data),camera:app.vp.cameraData()};
}
function status(){
  $('undo').disabled=!history.length;$('redo').disabled=!redo.length;
}
app.startEdit=()=>{
  if(!pending&&!original)pending={data:JSON.stringify(app.data),active:app.active,tab:app.tab};
};
app.endEdit=()=>{
  if(!pending)return;
  const before=pending;pending=null;
  if(before.data===JSON.stringify(app.data))return;
  history.push(before);if(history.length>70)history.shift();redo=[];
  schedule();status();
};
app.record=fn=>{app.endEdit();app.startEdit();fn();app.endEdit()};
function travel(from,to){
  app.endEdit();if(!from.length)return;
  const snap=from.pop();
  to.push({data:JSON.stringify(app.data),active:app.active,tab:app.tab});
  setScene(app,JSON.parse(snap.data));
  choose(snap.active,snap.tab,false);app.ui.film();status();schedule();
}
app.transformChanged=item=>{storeMove(app,item);app.ui.syncAxes()};
app.duplicate=(item,inPlace=false)=>{
  if(!item||original||preview)return;
  app.endEdit();app.startEdit();
  const copy=duplicateItem(app,item,inPlace?null:app.vp.offsetFor(item));
  if(!copy){app.endEdit();toast('场景最多可添加 12 盏灯');return}
  choose(copy.id);
  if(!inPlace)app.endEdit();
  toast('已复制 '+item.name+'　Ctrl+Z 撤销');
  return copy;
};
app.onViewMoved=()=>{
  $('location').textContent='自由视角';
  $('views').querySelector('.active')?.classList.remove('active');
};
function choose(id,tab,reveal=true){
  if(!app.items.has(id)&&!isLayer(id))id='sun';
  app.active=id;
  const item=app.items.get(id);
  app.vp.select(item);
  app.ui.list(reveal);app.ui.refresh(tab||(item?'item':'environment'),reveal);
  if(item)$('props').scrollTop=0;
}
// Rebuilding the outliner replaces its clicked row. Recognize a second click
// using the stable actor id on both the canvas and the outline.
let lastPick;
app.choose=(id,source='canvas')=>{
  const now=performance.now(),item=app.items.get(id);
  const twice=item&&app.active===id&&lastPick?.source===source&&lastPick.id===id&&now-lastPick.time<460;
  lastPick=twice?null:{time:now,id,source};
  choose(id);
  if(twice)app.vp.focus(item);
};
function lightPreset(i){
  const preset=presets[i];
  app.record(()=>{
    app.data.env={...preset.values};app.lighting.apply(app.data.env);
    app.vp.invalidate();app.ui.refresh('environment');
  });
}
function navigate(i){
  const view=[...views,...app.data.marks][i];
  if(!view)return;
  app.vp.setCamera(view,i);app.ui.film();
  $('views').children[i]?.scrollIntoView({inline:'nearest',block:'nearest'});
  if(!original)schedule();
}
function cleanMode(kind){
  if(app.vp.dragging)return;
  app.endEdit();closeMenu();
  const was=!!original;
  if(original){
    const restore=original;original=null;setScene(app,restore);
    app.vp.select(app.items.get(app.active));schedule();
  }
  preview=kind==='preview'&&!preview&&!was;
  if(kind==='compare'&&!was&&!preview){
    original=app.data;setScene(app,blank());
  }
  const on=preview||!!original;
  $('app').classList.toggle('preview',preview);
  $('app').classList.toggle('compare',!!original);
  $('compare').classList.toggle('on',!!original);
  $('leave').hidden=!on;
  $('leave').innerHTML=(original?'原始场景 · 返回编辑':'退出预览')+'<kbd>Esc</kbd>';
  app.vp.showClean(on);app.vp.setAnimate(on||savedAnimate);
}
let savedAnimate=false;
function download(href,name){
  const link=document.createElement('a');link.href=href;
  link.download=name;document.body.append(link);link.click();link.remove();
}
function file(content,type,name){
  const url=URL.createObjectURL(new Blob([content],{type}));
  download(url,name);setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function output(kind){
  app.endEdit();saveLocal();
  const data=doc(),name='响木谷场景-'+new Date().toISOString().slice(0,10);
  if(kind==='json')file(JSON.stringify(data,null,2),'application/json',name+'.json');
  if(kind==='png')download(app.vp.capture(),name+'.png');
  if(kind==='html'){
    const seed=JSON.stringify({uid:crypto.randomUUID(),data}).replaceAll('<','\\u003c');
    const replaced=template.replace(/(<script id="snapshot" type="application\/json">)[^<]*/,(_,tag)=>tag+seed);
    if(replaced===template){toast('请使用离线编辑器导出场景副本');return}
    file(replaced,'text/html;charset=utf-8',name+'.html');
  }
  toast('已导出 '+kind.toUpperCase());
}
async function importData(e){
  const input=e.target,selected=input.files[0];input.value='';if(!selected)return;
  try{
    if(selected.size>5*1024*1024)throw Error('文件超过 5 MB，请选择场景 JSON');
    const data=parseScene(JSON.parse(await selected.text()),app.sources);
    app.record(()=>{
      setScene(app,data);choose('sun');
      if(data.camera)app.vp.setCamera(data.camera);
      app.ui.film();
    });
    schedule();toast('已打开场景，可用 Ctrl+Z 撤销');
  }catch(err){toast(err instanceof SyntaxError?'文件内容不是有效的 JSON':err.message)}
}
function closeMenu(){popup.hidden=true;popup.innerHTML=''}
function menu(target,html){
  if(!popup.hidden&&popup.dataset.owner===target.id){closeMenu();return}
  popup.dataset.owner=target.id;popup.innerHTML=html;popup.hidden=false;
  const r=target.getBoundingClientRect();
  popup.style.left=Math.min(innerWidth-popup.offsetWidth-8,r.left)+'px';
  popup.style.top=Math.min(innerHeight-popup.offsetHeight-8,r.bottom+6)+'px';
}
function modal(title,body,ok,action){
  dialog.innerHTML='<h2>'+title+'</h2>'+body+'<form method="dialog" class="end">'+(action?'<button value="cancel" formnovalidate>取消</button>':'')+'<button value="ok" class="primary">'+ok+'</button></form>';
  dialog.returnValue='';dialog.onclose=()=>{if(dialog.returnValue==='ok')action?.()};
  dialog.showModal();
}
function bookmark(){
  const n=app.data.marks.length;
  if(n>=16){toast('最多保存 16 个自定义机位');return}
  modal('保存当前机位','<p>保存相机位置、朝向和视野角度。机位会随场景一起导出。</p><input id="markName" maxlength="18" autofocus value="自定义机位 '+(n+1)+'">','保存',()=>{
    const name=$('markName').value.trim()||'机位 '+(n+1);
    app.record(()=>{app.data.marks.push({...app.vp.cameraData(),name,thumb:app.vp.capture(260)})});
    navigate(views.length+n);
  });
  $('markName').select();$('markName').onkeydown=e=>{if(e.key==='Enter')dialog.close('ok')};
}
function help(){
  const keys=[['环绕 / 平移 / 推拉','左键拖动 / 中键拖动 / 滚轮'],['飞行漫游与升降','按住右键 + WASD · QE'],['加速飞行','按住 Shift'],['选择 / 移动 / 旋转 / 缩放','Q / W / E / R'],['聚焦所选物体','双击或 F'],['撤销 / 重做','Ctrl+Z / Ctrl+Y'],['切换机位','1 – 6'],['原始对比 / 沉浸预览','C / G'],['最大化视口 / 退出','Tab / Esc'],['保存场景 JSON','Ctrl+S']];
  keys.splice(5,0,['复制选中物体','轻按 Alt 或 Ctrl+D'],['直接复制指定物体','Alt + 单击物体或大纲条目'],['复制并移动','Alt + 拖动物体或手柄'],['删除选中物体','Delete']);
  modal('视口与快捷键',keys.map(([name,key])=>'<div class="line">'+name+'<kbd>'+key+'</kbd></div>').join('')+'<p class="note">树木和岩石默认按原始底色联动，忽略随机明暗。关闭「同原色联动」就能单独修改。分区色优先于整体色。<br>编辑保存在当前浏览器，可用「保存场景」导出。编辑不会改变游戏的碰撞或玩法。</p>','知道了');
}
const lampMenu=()=>btn('add:point','Lightbulb','点光源')+btn('add:spot','Flashlight','聚光灯');
function lensMenu(target){
  const v=app.vp;
  menu(target,'<label class="param"><span>视野角度</span><input type="range" min="15" max="100" value="'+app.camera.fov+'"><b>'+app.camera.fov+'°</b></label><label class="param"><span>漫游速度</span><input type="range" min="1" max="50" value="'+v.speed+'"><b>'+v.speed+'</b></label>'+btn('animate',v.animate?'Check':'Wind','风吹草动'));
  popup.querySelectorAll('input').forEach((el,i)=>{
    const update=()=>{el.style.setProperty('--fill',100*(+el.value-el.min)/(el.max-el.min)+'%');el.nextElementSibling.textContent=el.value+(i?'':'°')};
    update();el.oninput=()=>{if(i)v.setSpeed(+el.value);else v.setFov(+el.value);update();schedule()};
  });
}
function command(full,target){
  if(!app.ui||app.vp.dragging)return;
  const [key,arg]=full.split(':'),v=app.vp,ui=app.ui;
  if((preview||original)&&!['compare','preview','leave','shot'].includes(key))return;
  if(!['save','newlight','steps','lens'].includes(key))closeMenu();
  const obj=app.items.get(app.active);
  switch(key){
    case 'choose':app.choose(arg,'list');break;
    case 'environment':choose('sun');break;
    case 'item':ui.refresh('item');break;
    case 'undo':travel(history,redo);break;
    case 'redo':travel(redo,history);break;
    case 'preset':lightPreset(+arg);break;
    case 'resetEnv':lightPreset(0);toast('已恢复默认光照');break;
    case 'mode':v.setMode(arg);ui.toolbar();break;
    case 'focus':if(obj)v.focus(obj);else toast('请先选择一个物体');break;
    case 'view':navigate(+arg);break;
    case 'bookmark':bookmark();break;
    case 'unmark':app.record(()=>app.data.marks.splice(+arg-views.length,1));v.setCamera(v.cameraData());ui.film();break;
    case 'full':$('app').classList.toggle('expanded');document.querySelector('[data-cmd=full]').innerHTML=icon($('app').classList.contains('expanded')?'Minimize':'Maximize');break;
    case 'preview':case 'compare':case 'leave':cleanMode(key);break;
    case 'open':$('importFile').click();break;
    case 'save':menu(target,btn('out:json','FileJson','场景数据 JSON<span>Ctrl+S</span>')+(standalone?btn('out:html','FileBox','可编辑离线副本 HTML'):'')+btn('shot','Image','视口截图 PNG')+'<hr>'+btn('reset','RotateCcw','重置整个场景'));break;
    case 'shot':output('png');break;
    case 'out':output(arg);break;
    case 'reset':modal('重置整个场景','<p>将恢复初始光照、原始物体、位置和颜色，移除副本、添加的灯光和机位。可以撤销此操作。</p>','重置',()=>{
      app.record(()=>{setScene(app,blank());choose('sun');navigate(0)});
    });break;
    case 'newlight':menu(target,lampMenu());break;
    case 'add':app.record(()=>{
      const id=addLamp(app,arg);
      if(!id){toast('场景最多可添加 12 盏灯');return}
      v.setMode('translate');ui.toolbar();choose(id);toast('已添加灯光，拖动三轴手柄移动');
    });break;
    case 'duplicate':app.duplicate(obj);break;
    case 'delete':if(obj)app.record(()=>{
      deleteItem(app,obj);choose('sun','item',false);
      toast('已删除 '+obj.name+'　Ctrl+Z 撤销');
    });break;
    case 'hide':app.record(()=>{
      const item=app.items.get(arg);
      item.object.visible=!item.object.visible;storeMove(app,item);ui.list();
      if(obj===item){v.updateTool();ui.refresh()}
    });break;
    case 'resetItem':if(obj)app.record(()=>{restoreItem(app,obj);v.updateTool();ui.refresh();ui.list()});break;
    case 'drop':if(obj)app.record(()=>{
      const p=obj.object.position,base=app.world.ground(p.x,p.z);
      const bottom=obj.lamp?p.y-.35:new T.Box3().setFromObject(obj.object).min.y;
      if(Number.isFinite(bottom))p.y+=base-bottom;
      app.transformChanged(obj);v.updateTool();
    });break;
    case 'space':v.toggleSpace();ui.toolbar();break;
    case 'grid':v.toggleGrid();ui.toolbar();break;
    case 'snap':v.toggleSnap();ui.toolbar();break;
    case 'steps':menu(target,[.01,.05,.1,.25,.5,1,2,5].map(x=>btn('step:'+x,v.step===x?'Check':'MoveHorizontal',x+' m')).join('')+'<p class="note">旋转 15° · 缩放 0.1</p>');break;
    case 'step':v.setStep(+arg);ui.toolbar();break;
    case 'lens':lensMenu(target);break;
    case 'animate':savedAnimate=!v.animate;v.setAnimate(savedAnimate);break;
    case 'help':help();break;
    default:ui.panelCommand(key,arg);
  }
}
// Commit a lone Alt on release. Dragging, switching applications or using a
// shortcut must never leave an extra copy at the end of the gesture.
let altTap=null;
function cancelTap(){altTap=null}
function keyboard(e){
  if(e.key!=='Alt')cancelTap();
  if(e.key==='Alt'&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!dialog.open&&!original&&!preview&&
      !app.vp.dragging&&app.items.has(app.active)&&!e.target.matches('input,textarea,select,[contenteditable]')){
    if(!e.repeat)altTap=app.active;
    e.preventDefault();return;
  }
  if(dialog.open||e.target.matches('input,textarea,select,[contenteditable]')||e.altKey)return;
  const key=e.key.toLowerCase();
  let cmd;
  if(key==='escape'){
    if(!popup.hidden){closeMenu();return}
    if(original||preview)cmd='leave';
    else if($('app').classList.contains('expanded'))cmd='full';
    else if(app.vp.dragging)return;
    else {choose('sun');return}
  }else if(e.ctrlKey||e.metaKey)cmd=({z:e.shiftKey?'redo':'undo',y:'redo',s:'out:json',o:'open',d:'duplicate'})[key];
  else if(key==='/'&&!original&&!preview){e.preventDefault();$('query').focus();return}
  else if(/^[1-6]$/.test(key))cmd='view:'+(+key-1);
  else cmd=({q:'mode:select',w:'mode:translate',e:'mode:rotate',r:'mode:scale',f:'focus',g:'preview',c:'compare',tab:'full','?':'help',delete:'delete',s:e.shiftKey?'snap':null})[key];
  if(cmd){e.preventDefault();if(!e.repeat)command(cmd)}
}
async function start(){
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(46,1,.06,850);
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',preserveDrawingBuffer:true});
  const assets=await loadAssets();
  const world=buildWorld({scene,camera,renderer,assets});
  const lighting=createLighting(scene,renderer);
  Object.assign(app,{world,camera,renderer,scene,lighting});
  for(const item of world.items){
    item.base=transform(item.object);registerColors(item);app.items.set(item.id,item);
  }
  app.sources=new Map(app.items);
  app.vp=viewport(app);
  let data=embedded?.data,failed=false;
  try{const cached=localStorage.getItem(storageKey);if(cached)data=JSON.parse(cached)}
  catch{failed=true}
  if(data){
    try{setScene(app,parseScene(data,app.sources));if(checkCamera(data.camera)){
      const i=[...views,...app.data.marks].findIndex(v=>same(v.eye,data.camera.eye)&&same(v.at,data.camera.at)&&v.fov===data.camera.fov);
      app.vp.setCamera(data.camera,i);
    }}catch{failed=true}
  }
  app.ui=panels(app);
  const linked=location.hash.slice(1);
  app.ui.toolbar();app.ui.film();choose(app.items.has(linked)?linked:'sun');status();
  document.addEventListener('click',e=>{
    const button=e.target.closest('[data-cmd]');
    if(!button)return;
    if(e.altKey&&!e.ctrlKey&&!e.metaKey&&button.matches('.row[data-key]')&&app.items.has(button.dataset.key)){
      e.preventDefault();
      if(!app.vp.dragging)app.duplicate(app.items.get(button.dataset.key));
      return;
    }
    command(button.dataset.cmd,button);
  });
  document.addEventListener('pointerdown',e=>{if(!popup.contains(e.target)&&e.target.closest('button')?.id!==popup.dataset.owner)closeMenu()});
  $('importFile').onchange=importData;
  window.addEventListener('keydown',keyboard);
  window.addEventListener('pointerdown',cancelTap,true);
  window.addEventListener('wheel',cancelTap,true);
  window.addEventListener('blur',cancelTap);
  window.addEventListener('keyup',e=>{
    if(e.key!=='Alt')return;
    const id=altTap;cancelTap();
    if(id&&app.active===id&&!dialog.open){e.preventDefault();command('duplicate')}
  });
  window.addEventListener('pagehide',()=>{if(!original&&dirty)saveLocal()});
  if(!failed)saveLocal();else toast('无法恢复本地记录，可打开 JSON 文件继续编辑');
  app.vp.render();$('loading').hidden=true;
}
start().catch(error=>{
  console.error(error);$('loading').innerHTML='<b>场景未能加载</b><p>'+escapeHTML(error.message)+'</p><p>请在启用硬件加速的 Chrome 或 Edge 中打开。</p>';
});

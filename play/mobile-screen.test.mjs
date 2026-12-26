import test from 'node:test';
import assert from 'node:assert/strict';
import {mobileScreen} from './runtime/mobile-screen.ts';
import {renderScale,touchScreen} from './runtime/viewport.ts';

function device({local=false,standard,webkit,standalone=false}={}){
  const win=new EventTarget(),doc=new EventTarget(),gate=new EventTarget();
  const action={},note={},title={},label={},settingButton={},timers=new Set(),changes=[];
  const cover={querySelector:()=>label},setting={querySelector:()=>settingButton};
  Object.assign(gate,{open:false,showModal(){this.open=true},close(){this.open=false},
    querySelector:name=>({p:note,h2:title,button:action})[name]});
  Object.assign(doc,{
    documentElement:{requestFullscreen:standard,webkitRequestFullscreen:webkit},
    fullscreenEnabled:!webkit,webkitFullscreenEnabled:!!webkit,
    querySelector:name=>({'.rg-rotate':gate,'.rg-fullscreen':cover,'.rg-fullscreen-option':setting})[name]
  });
  Object.assign(win,{
    document:doc,location:{protocol:local?'file:':'https:'},navigator:{userAgent:'iPhone',standalone},
    matchMedia:query=>Object.assign(new EventTarget(),{matches:query==='(pointer:coarse)'}),
    screen:{orientation:{lock:async direction=>changes.push(direction),unlock:()=>changes.push('unlock')}},
    setTimeout(fn){timers.add(fn);return fn},clearTimeout(fn){timers.delete(fn)}
  });
  mobileScreen(win);
  return {doc,gate,cover,label,settingButton,setting,action,note,title,timers,changes};
}

test('手机触控和桌面沿用各自的像素预算，封面不额外放大高分屏',()=>{
  assert.equal(touchScreen({}),false);
  assert.equal(renderScale(844,390,3,true,1180000),1.45);
  assert.equal(renderScale(844,390,3,true,1180000,true),1.45);
  assert.equal(renderScale(1280,720,1,false,8400000,true),1.36);
  for(const [w,h,dpr,touch,pixels] of [[1366,1024,2,true,600000],[3840,2160,2,false,2100000]]){
    for(const cover of [false,true]){
      const ratio=renderScale(w,h,dpr,touch,pixels,cover);
      assert.ok(ratio<=dpr&&w*h*ratio**2<=pixels+1e-6);
    }
  }
});

test('旧版 WebKit 只在确认全屏后锁定横屏，退出时解除，两个入口共用一次请求',async()=>{
  let requested=0;
  const {doc,cover,settingButton,changes,timers}=device({
    standard:()=>assert.fail('disabled method'),webkit:()=>{requested++}
  });
  await cover.onclick();
  await settingButton.onclick();
  assert.equal(requested,1);
  assert.deepEqual(changes,[]);
  doc.webkitFullscreenElement=doc.documentElement;
  doc.dispatchEvent(new Event('webkitfullscreenchange'));
  doc.dispatchEvent(new Event('fullscreenchange'));
  assert.equal(timers.size,0);
  assert.ok(cover.hidden);
  assert.deepEqual(changes,['landscape']);
  doc.webkitFullscreenElement=null;
  doc.dispatchEvent(new Event('webkitfullscreenchange'));
  assert.equal(cover.hidden,false);
  assert.deepEqual(changes,['landscape','unlock']);
});

test('系统拒绝、无响应和重试后的迟到回调不会重复打开全屏说明',async()=>{
  let reject;
  const {doc,gate,action,cover,timers,changes}=device({standard:()=>new Promise((_,fail)=>reject=fail)});
  const first=cover.onclick();
  doc.dispatchEvent(new Event('fullscreenerror'));
  assert.equal(gate.open,true);
  assert.equal(timers.size,0);
  action.onclick();
  assert.equal(gate.open,false);
  const stale=reject;
  const second=cover.onclick();
  stale();
  await first;
  assert.equal(gate.open,false);
  assert.equal(timers.size,1);
  for(const timeout of timers)timeout();
  assert.ok(gate.open);
  action.onclick();
  reject();await second;
  assert.equal(gate.open,false);
  assert.deepEqual(changes,[]);
});

test('iOS 本地文件和网页的全屏指引分开，独立运行时隐藏重复入口',async()=>{
  for(const local of [true,false]){
    const {cover,label,note,gate}=device({local});
    assert.equal(label.textContent,'全屏指南');
    await cover.onclick();
    assert.ok(gate.open);
    assert.equal(note.textContent.includes('主屏幕'),!local);
    assert.equal(note.textContent.includes('本地 HTML'),local);
  }
  const {cover,setting,changes}=device({standalone:true});
  assert.ok(cover.hidden&&setting.hidden);
  assert.deepEqual(changes,['landscape']);
});

test('系统进入全屏晚于提示时，关闭提示并只尝试一次横屏锁定',async()=>{
  const {doc,cover,gate,timers,changes}=device({webkit(){}});
  await cover.onclick();
  for(const timeout of timers)timeout();
  assert.ok(gate.open);
  doc.webkitFullscreenElement=doc.documentElement;
  doc.dispatchEvent(new Event('webkitfullscreenchange'));
  doc.dispatchEvent(new Event('fullscreenchange'));
  assert.ok(cover.hidden&&!gate.open);
  assert.deepEqual(changes,['landscape']);
});

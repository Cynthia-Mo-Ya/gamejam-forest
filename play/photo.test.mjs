import test from 'node:test';
import assert from 'node:assert/strict';
import {setupPhoto,savePhoto} from './ui/photo.ts';

function camera(){
  const button={},shutter={focus(){},hidden:true},classes=new Set(),events={};
  const root={
    querySelector:selector=>selector==='.rg-photo'?button:shutter,
    classList:{add:c=>classes.add(c),remove:c=>classes.delete(c)}
  };
  const canvas={setPointerCapture(){},addEventListener:(event,fn)=>events[event]=fn};
  const status={ready:true,stops:0,resumes:0};
  const photo=setupPhoto(root,canvas,()=>status.ready,()=>status.stops++,()=>status.resumes++);
  const key=code=>photo.keydown({code,preventDefault(){}});
  return {button,shutter,classes,photo,events,status,key};
}

test('拍照时只留快门，拖动和双指缩放不触发攻击，退出后复原',()=>{
  const {button,shutter,classes,photo,events,status,key}=camera();
  status.ready=false;
  button.onclick();
  assert.ok(!photo.active);
  status.ready=true;
  assert.equal(key('KeyC'),false);
  assert.ok(!photo.active);
  button.onclick();
  assert.ok(photo.active&&classes.has('is-photo')&&!shutter.hidden);
  assert.equal(status.stops,1);
  assert.ok(key('Digit1'));
  const pointer=(pointerId,clientX)=>({pointerId,clientX,clientY:0,button:0});
  events.pointerdown(pointer(1,50));
  events.pointermove(pointer(1,100));
  const frame=photo.read();
  assert.ok(frame.photo&&frame.orbiting&&!frame.paused&&frame.look>0);
  events.pointerdown(pointer(2,200));
  events.pointermove(pointer(2,250));
  const zoom=photo.read();
  assert.ok(zoom.fov<frame.fov&&zoom.look===0);
  assert.equal(key('KeyC'),true);
  assert.ok(photo.active,'C 键不会退出拍照');
  key('Escape');
  assert.ok(!photo.active&&shutter.hidden&&!classes.size);
  assert.equal(status.resumes,1);
  assert.equal(key('Digit1'),false);
  button.onclick();
  assert.equal(photo.read().fov,frame.fov);
  shutter.onclick();
  photo.afterFrame({defeat:{}});
  assert.ok(!photo.active&&shutter.hidden);
});

test('快门只导出渲染画布的 PNG，编码失败不下载空图',async t=>{
  const blob=new Blob(['frame'],{type:'image/png'});
  const canvas={toBlob(callback,format){assert.equal(format,blob.type);callback(blob)}};
  let downloads=0,removed=0;
  const link={click(){downloads++},remove(){removed++}};
  const doc={body:{append(el){assert.equal(el,link)}},createElement(){return link}};
  t.mock.method(globalThis,'setTimeout',fn=>fn());
  await savePhoto(canvas,doc);
  assert.match(link.download,/^豆豆谷-.*\.png$/);
  assert.match(link.href,/^blob:/);
  assert.equal(removed,1);
  await assert.rejects(savePhoto({toBlob:cb=>cb(null)},doc),/encoding/);
  assert.equal(downloads,1);
});

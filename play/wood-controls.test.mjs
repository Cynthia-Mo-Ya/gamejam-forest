import test from 'node:test';
import assert from 'node:assert/strict';
import {bindWoodControl} from './ui/touch-controls.ts';

function controls(aim){
  const win=new EventTarget(),canvas=new EventTarget(),button=new EventTarget();
  let now=0,pending={};
  win.performance={now:()=>now};
  canvas.ownerDocument={defaultView:win};
  button.setPointerCapture=id=>button.captured=id;
  const wood=bindWoodControl(canvas,button,()=>true,(name,value=true)=>pending[name]=value,aim);
  const fire=(target,type,data)=>target.dispatchEvent(Object.assign(new Event(type),data));
  return {
    ...wood,button,
    wait(ms){now+=ms},
    read(){const frame=pending;pending={};wood.read(frame);return frame},
    press(){fire(canvas,'mousedown',{button:2})},
    release(){fire(win,'mouseup',{button:2})},
    touch(type,pointerId=3,clientX=0,clientY=0){
      const target=['pointerdown','pointermove','lostpointercapture'].includes(type)?button:win;
      fire(target,type,{pointerId,pointerType:'touch',clientX,clientY});
    }
  };
}

test('按住右键抬起后不会接着抛出，重新按下计时，松手仅一次',()=>{
  const c=controls(),log={};
  c.press();
  assert.deepEqual(c.read(),{wood:true});
  c.update({carrying:log});
  c.wait(850);c.release();
  assert.deepEqual(c.read(),{});
  c.press();c.release();
  assert.deepEqual(c.read(),{woodRelease:0,woodLog:log});
  c.press();c.wait(350);
  assert.deepEqual(c.read(),{woodHold:.35,woodLog:log});
  c.wait(400);c.release();
  assert.deepEqual(c.read(),{woodRelease:.75,woodLog:log});
  assert.deepEqual(c.read(),{});
});

test('触屏抛木在蓄力后才能用同一根手指拖动瞄准，取消后停止转动',()=>{
  const deltas=[],c=controls((x,y)=>deltas.push([x,y]));
  c.update({carrying:{}});
  c.touch('pointerdown');
  c.touch('pointermove',3,3,4);
  c.wait(300);
  c.touch('pointermove',5,30,10);
  c.touch('pointermove',3,16,-5);
  c.touch('pointercancel');
  c.touch('pointermove',3,30,-2);
  assert.deepEqual(deltas,[[13,-9]]);
  assert.deepEqual(c.read(),{});
});

test('抛木时被打晕、被熊击退、中途换木或失去焦点都会取消按压',()=>{
  const c=controls(),carrying={};
  for(const interruption of [{reaction:{}},{bearRecoil:{}},{carrying:{}},null]){
    c.update({carrying});
    c.press();c.wait(700);
    if(interruption)c.update({carrying,...interruption});
    else c.cancel();
    c.update({carrying});
    c.release();
    assert.deepEqual(c.read(),{});
  }
});

test('触摸放下按钮时只响应原手指，取消触摸或丢失捕获不会抛出',()=>{
  const c=controls(),log={};
  c.update({carrying:log});
  c.touch('pointerdown');
  assert.equal(c.button.captured,3);
  c.wait(520);c.touch('pointerup',5);
  assert.deepEqual(c.read(),{woodHold:.52,woodLog:log});
  c.touch('pointerup');c.touch('lostpointercapture');
  assert.deepEqual(c.read(),{woodRelease:.52,woodLog:log});
  for(const event of ['pointercancel','lostpointercapture']){
    c.touch('pointerdown');c.wait(520);
    c.touch(event);c.touch('pointerup');
    assert.deepEqual(c.read(),{});
  }
});

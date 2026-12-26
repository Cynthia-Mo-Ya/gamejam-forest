import {test} from 'node:test';
import assert from 'node:assert/strict';
import {skins} from '../packages/gameplay/face-config.ts';
import {brightnessAt,colorHex,inset,readColor,wheelPoint} from './studio/skin-palette.js';
import {visibleControl} from './studio/handheld-art.js';

test('打开色盘时原样还原预设、灰阶和自定义色',()=>{
  for(const hex of [...skins,'#000000','#ffffff','#090909','#07c9b5','#aa0142','#0102ff']){
    assert.equal(colorHex(readColor(hex)),hex);
  }
});

test('色盘中心去色、沿圆周顺时针选色，拖出边界保持饱和',()=>{
  const size=420,r=size/2-inset;
  const at=(x,y)=>colorHex({...wheelPoint(x,y,size),v:1});
  assert.equal(at(0,0),'#ffffff');
  assert.equal(at(r/2,0),'#ff8080');
  for(const [i,hex] of ['#ff0000','#ffff00','#00ff00','#00ffff','#0000ff','#ff00ff'].entries()){
    const angle=i*Math.PI/3;
    for(const d of [r,2*r])assert.equal(at(d*Math.cos(angle),d*Math.sin(angle)),hex);
  }
});

test('上下拖动亮度条可以到纯黑，再拉回顶端仍是原来的色相和饱和度',()=>{
  const h=420,r=h/2-inset,tone=readColor('#00bbff');
  const at=y=>colorHex({...tone,v:brightnessAt(y,h)});
  assert.equal(at(r),'#000000');
  assert.equal(at(h),'#000000');
  assert.equal(at(0),'#005e80');
  assert.equal(at(-r),'#00bbff');
  assert.equal(at(-h),'#00bbff');
});

test('下屏每次只显示一页，调色时可以转身和缩放，隐藏随机按钮',()=>{
  const modes=['pick','edit','palette','view','both'];
  const visible=state=>modes.filter(mode=>visibleControl({mode},state));
  assert.deepEqual(visible({}),['pick','view','both']);
  assert.deepEqual(visible({editing:true}),['edit','both']);
  assert.deepEqual(visible({palette:readColor('#ffffff')}),['palette','view','both']);
});

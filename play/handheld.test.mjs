import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHandheld,panelTransform} from './studio/handheld-renderer.js';
import {faceAssets,studioShaders} from './data/face-assets.mjs';
import {maskCasePaper,toneCaseRim} from './studio/face-art.js';

const studio=readFileSync(new URL('../DoudouFace/studio.gd',import.meta.url),'utf8');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);

test('掌机翻转时使用独立的双面金币原画，半圈显示背面，一圈回到正面',()=>{
  const load=path=>readFileSync(new URL('../'+path,import.meta.url));
  const coinImage=load(faceAssets.coin),caseImage=load(faceAssets.handheld);
  const shaders=Object.fromEntries(Object.entries(studioShaders).map(([id,path])=>[id,load(path).toString()]));
  let coin;
  const renderer={setRenderTarget(){},render(scene){
    coin=scene.children.find(mesh=>mesh.material.uniforms.turn).material.uniforms;
  }};
  const screen=createHandheld(renderer,{caseImage,coinImage,shaders},{},null);
  try{
    for(const [seconds,direction] of [[0,1],[1.46+1.12,-1],[1.46+2.24,1]]){
      screen.render(seconds,false,0);
      assert.equal(coin.art.value.image,coinImage);
      assert.equal(coin.art.value.flipY,false);
      near(coin.turn.value.x,direction);
      near(coin.turn.value.y,0);
    }
  }finally{screen.destroy()}
});

test('只透出掌机轮廓外的场景，保留白屏和机身高光',()=>{
  const rows=['.....','..#..','.#.#.','..#..','.....'];
  const data=new Uint8ClampedArray([...rows.join('')].flatMap(c=>
    c==='#'?[40,39,44,255]:[252,253,254,255]));
  maskCasePaper(data,5);
  for(let i=0;i<25;i++){
    const solid=rows[Math.floor(i/5)][i%5]==='#'||i===12;
    assert.equal(data[i*4+3],solid?255:0);
  }
  assert.deepEqual([...data.slice(48,52)],[252,253,254,255]);
});

test('掌机墨线内的纸白跟随机壳和底脚颜色，屏幕、金币和暖色高光不受影响',()=>{
  const width=1527,data=new Uint8ClampedArray(width*1079*4);
  const at=(x,y)=>4*(x+y*width);
  const sample=(x,y)=>[...data.slice(at(x,y),at(x,y)+4)];
  for(let y=44;y<1064;y++)data.fill(255,at(250,y),at(1300,y));
  data.set([49,50,48,255],at(800,44));
  data.set([255,250,181,255],at(800,72));
  toneCaseRim(data,width);
  assert.deepEqual(sample(800,43),[0,0,0,0]);
  assert.deepEqual(sample(800,44),[49,50,48,255]);
  assert.deepEqual(sample(800,55),[224,221,153,255]);
  assert.deepEqual(sample(800,72),[255,250,181,255]);
  assert.deepEqual(sample(800,540),[174,168,99,255]);
  assert.deepEqual(sample(800,1055),[50,48,51,255]);
  for(const [x,y] of [[423,188],[893,236],[711,739]])assert.deepEqual(sample(x,y),[255,255,255,255]);
});

for(const [name,height] of [['top',570],['bottom',510]]){
  test(`表情屋 ${name} 屏的画面、点击和拖拽使用同一套 Godot 坐标`,()=>{
    const line=studio.split('\n').find(s=>s.startsWith('const '+name.toUpperCase()+'='));
    const corners=Array.from(line.matchAll(/Vector2\((\d+),(\d+)\)/g),m=>[+m[1],+m[2]]);
    assert.equal(corners.length,4);
    const {css,point,unproject,box:[cx,cy,w,h]}=panelTransform(name);
    const m=css.slice('matrix3d('.length,-1).split(',').map(Number);
    const uv=unproject.elements;
    for(const [i,[x,y]] of [[0,0],[1000,0],[1000,height],[0,height],[173,241],[817,382]].entries()){
      const screen=j=>(m[j]*x+m[j+4]*y+m[j+12])/(m[3]*x+m[7]*y+m[15]);
      const px=screen(0),py=screen(1);
      if(i<4){near(px,corners[i][0]);near(py,corners[i][1])}
      const [dx,dy]=point(px,py);
      near(dx,x);near(dy,y);
      const u=(px-cx)/w+.5,v=(py-cy)/h+.5;
      const lcd=j=>(uv[j]*u+uv[j+3]*v+uv[j+6])/(uv[2]*u+uv[5]*v+uv[8]);
      near(lcd(0),x/1000);near(lcd(1),y/height);
    }
  });
}

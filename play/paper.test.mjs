import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {paperMotion} from './render/map/paper.ts';
import {foldedSheet} from './render/map/paper-material.ts';
import {paperWidth} from './render/map/paper-art.ts';

test('纸张共用折线上的顶点和纹理坐标，摊开后仍有起伏和纤维法线',()=>{
  const {paper,fold}=foldedSheet(new T.Texture(),new T.Texture());
  const {geometry,material}=paper;
  assert.ok(material.isMeshStandardMaterial&&material.normalMap.isDataTexture);
  assert.ok(paper.castShadow&&paper.receiveShadow);
  const {position,normal,uv}=geometry.attributes;
  const {widthSegments:w,heightSegments:h}=geometry.parameters;
  const indices=geometry.index.array;
  const hinges=[];
  for(const x of [468,992]){
    const column=Array.from(uv.array).findIndex((u,i)=>i%2===0&&Math.abs(u*paperWidth-x)<.001)/2;
    assert.ok(column>0&&column<w);
    for(let j=0;j<h;j++){
      const k=column+(w+1)*j;
      const offset=6*(column+w*j);
      for(const start of [offset-6,offset]){
        const quad=indices.subarray(start,start+6);
        assert.ok(quad.includes(k)&&quad.includes(k+w+1));
      }
      hinges.push(k);
    }
  }
  fold(0,0);
  const fixed=hinges.map(k=>new T.Vector3().fromBufferAttribute(position,k));
  for(const [left,right] of [[.4,0],[.9,.3],[1,.75],[1,1]]){
    fold(left,right);
    assert.ok(position.array.every(Number.isFinite)&&normal.array.every(Number.isFinite));
    for(const [i,k] of hinges.entries())assert.deepEqual(new T.Vector3().fromBufferAttribute(position,k),fixed[i]);
  }
  geometry.computeBoundingBox();
  assert.ok(geometry.boundingBox.max.z-geometry.boundingBox.min.z>.02);
  for(let k=0;k<uv.count;k++)assert.ok(Math.abs(position.getX(k)+.5-uv.getX(k))<1e-6);
});

test('取图时手先到右后腰，展开时才见纸，随时反向收起都恢复相机',()=>{
  const camera=new T.PerspectiveCamera(70,16/9,.04,620);
  const person=new T.Group(),pocket=new T.Group();
  pocket.name='RightGlute';pocket.position.set(-.118,.83,-.169);person.add(pocket);
  const paper=new T.Mesh(),events=[];
  let panels;
  const move=paperMotion(camera,person,{paper,fold:(...a)=>panels=a},name=>events.push(name),()=>true);
  const s={mapOpen:true,thirdPerson:true,x:34,y:96,yaw:0};
  function tick(dt){
    camera.position.set(0,2.8,-3.35);camera.lookAt(0,1,0);
    return move(s,dt,0);
  }
  const pose=tick(.26);
  assert.equal(pose.reach,1);
  assert.equal(pose.take,0);
  assert.ok(pocket.position.distanceTo(paper.position)<.16&&paper.position.z<0);
  assert.ok(!paper.visible);
  tick(.35);
  assert.ok(!paper.visible);
  tick(.14);
  assert.ok(paper.visible&&panels[0]>0&&panels[1]===0);
  assert.ok(camera.near>.04);
  s.mapOpen=false;tick(.1);
  assert.ok(!paper.visible);
  s.mapOpen=true;tick(.6);
  assert.ok(paper.visible);
  assert.deepEqual(panels,[1,1]);
  assert.equal(events.filter(e=>e==='paperDraw').length,1);
  assert.equal(camera.near,.04);
  s.mapOpen=false;tick(.15);
  assert.ok(camera.near>.04);
  assert.equal(tick(.46),null);
  assert.ok(!paper.visible);
  assert.equal(camera.near,.04);
});

test('走路和滑行时地图放低露出道路，停下后抬回，指针所在纸面不重复折叠',()=>{
  const camera=new T.PerspectiveCamera(70,16/9,.04,620);
  const person=new T.Group(),pocket=new T.Group();
  pocket.name='RightGlute';person.add(pocket);
  const paper=new T.Mesh(),events=[];
  const move=paperMotion(camera,person,{paper,fold(){}},name=>events.push(name),()=>true);
  const s={mapOpen:true,thirdPerson:true,x:34,y:96,yaw:0};
  const height=()=>paper.position.clone().project(camera).y;
  function tick(speed){
    camera.position.set(0,2.8,-3.35);camera.lookAt(0,1,0);
    move(s,.05,0,false,speed);
  }
  for(let i=0;i<22;i++)tick(0);
  const rest=height(),width=paper.scale.x;
  for(const skating of [false,true]){
    Object.assign(s,{skating,skateSpeed:skating?5:0});
    const n=events.length;
    for(let i=0;i<12;i++)tick(1);
    assert.ok(height()<rest-.3&&paper.scale.x<width*.75);
    s.skateSpeed=0;
    for(let i=0;i<12;i++)tick(0);
    assert.ok(Math.abs(height()-rest)<.001&&Math.abs(paper.scale.x-width)<.001);
    assert.equal(events.length,n);
  }
});

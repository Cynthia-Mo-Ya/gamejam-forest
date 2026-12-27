import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from './vendor/three.module.min.js';
import {guardrails} from './render/landscape/guardrails.ts';
import {railLayout} from '../packages/gameplay/routes.ts';
import {surface} from '../packages/gameplay/travel.ts';

const layout=JSON.parse(readFileSync(new URL('../design/layout.json',import.meta.url),'utf8'));
const {posts,rails}=railLayout(layout),scene=new T.Scene();
const ground=(x,y)=>surface(layout,x,y);
guardrails(scene,layout,ground);
const mesh=name=>scene.getObjectByName('MountainRail_'+name);
function instance(name,i){
  const m=new T.Matrix4();
  mesh(name).getMatrixAt(i,m);
  return m;
}
const origin=(name,i)=>new T.Vector3().setFromMatrixPosition(instance(name,i));
const flat=([x,y])=>new T.Vector3(x-96,0,y-64);
const near=(a,b,label)=>assert.ok(a.distanceTo(b)<.0001,label);

test('坡道上下两根横木的两端分别接入立柱铁箍，六处停车口保持开放',()=>{
  const sockets=new Map();
  for(const [i,post] of posts.entries()){
    const base=flat(post).setY(ground(post[0],post[1]));
    near(origin('FacetedPosts',i),base,'立柱 '+i);
    sockets.set(post,[.74,1.39].map((lift,j)=>{
      const joint=origin('MetalCollars',2*i+j);
      near(joint,base.clone().setY(base.y+lift),'铁箍 '+i+'/'+j);
      return joint;
    }));
  }
  const openings=Array.from('12345T',key=>{
    const {x,y}=layout.nodes[key];
    return flat([x,y]);
  });
  const geo=mesh('WarmRails').geometry;
  geo.computeBoundingBox();
  for(const [i,[a,b]] of rails.entries())for(const j of [0,1]){
    const m=instance('WarmRails',2*i+j);
    const endpoint=y=>new T.Vector3(0,y,0).applyMatrix4(m);
    const start=endpoint(geo.boundingBox.min.y),end=endpoint(geo.boundingBox.max.y);
    near(start,sockets.get(a)[j],'起点 '+i+'/'+j);
    near(end,sockets.get(b)[j],'终点 '+i+'/'+j);
    const line=new T.Line3(start.setY(0),end.setY(0));
    for(const p of openings)assert.ok(line.closestPointToPoint(p,true,new T.Vector3()).distanceTo(p)>=14,'停车口 '+i);
  }
});

test('两面转向箭头都贴合弯道牌面并沿上山方向指示',()=>{
  const arrows=mesh('OrangeChevrons'),{position}=arrows.geometry.attributes;
  assert.equal(arrows.count,mesh('ReflectorBoards').count);
  // Read both tips from the painted triangles, so reversed paint also fails.
  const points=Array.from({length:position.count},(_,k)=>new T.Vector3().fromBufferAttribute(position,k));
  const tips=[-1,1].map(side=>{
    const [low,tip,high]=points.filter(v=>side*v.z>0).sort((a,b)=>a.y-b.y);
    return tip.sub(low.lerp(high,.5));
  });
  for(let i=0;i<arrows.count;i++){
    const board=instance('ReflectorBoards',i),arrow=instance('OrangeChevrons',i);
    assert.ok(board.equals(arrow),'箭头与牌面错位 '+i);
    const p=new T.Vector3().setFromMatrixPosition(board).setY(0);
    const span=rails.find(([a])=>flat(a).distanceTo(p)<.0001);
    assert.ok(span,'指示牌没有立柱 '+i);
    const forward=flat(span[1]).sub(flat(span[0])).normalize();
    for(const tip of tips)assert.ok(tip.clone().transformDirection(arrow).dot(forward)>.98,'箭头偏离道路 '+i);
  }
});

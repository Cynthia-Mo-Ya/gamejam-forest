import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Vector3} from './vendor/three.module.min.js';
import {entrances,surface} from '../packages/gameplay/travel.ts';
import {shopFixtures,shopWindows} from '../packages/world/town-collision.ts';
import {shopCamera} from './render/town/shop-camera.ts';

const layout=JSON.parse(readFileSync(new URL('../design/layout.json',import.meta.url)));
const ground=(x,y)=>surface(layout,x,y);
const frame=shopCamera(layout,ground);

function room(kind){
  const {x,y}=layout.nodes[entrances[kind]],floor=ground(x,y),west=kind!=='pets';
  const point=(u,v,h)=>new Vector3(x-96+(west?v:u),floor+h,y-64+(west?u:v));
  const local=p=>west?[p.z+64-y,p.x+96-x]:[p.x+96-x,p.z+64-y];
  const player=(u,v)=>({x:x+(west?v:u),y:y+(west?u:v),thirdPerson:true});
  return {point,player,local,floor};
}

test('有门框的商店正向进出和靠门框进出时，镜头连续穿过门洞，低于门楣和房梁',()=>{
  for(const kind of Object.keys(shopWindows)){
    if(kind==='garage')continue;
    const {point,player,local,floor}=room(kind);
    for(const dir of [-1,1])for(const u of [-.78,0,.78])for(const shoulder of [-1.55,1.35]){
      let prev;
      for(let i=-120;i<=120;i++){
        const v=i*.05*dir,cam=point(u+dir*shoulder,v-dir*3.15,3);
        frame(cam,point(u,v+dir*1.6,1.16),player(u,v));
        const [a,b]=local(cam);
        if(Math.abs(b)<.4)assert.ok(Math.abs(a)<1&&cam.y<floor+2.42,kind+' 门框');
        if(b>0)assert.ok(cam.y<floor+2.5,kind+' 吊灯');
        if(prev)assert.ok(cam.distanceTo(prev)<.15,kind+' 进出时不跳变');
        prev=cam;
      }
    }
  }
});

test('紧靠柜台或货架转身，镜头不会越过陈设挡住角色',()=>{
  for(const kind of Object.keys(shopWindows)){
    const {point,player,local}=room(kind);
    for(const [u,v,w,d,label] of shopFixtures(kind)){
      const side=label==='Shop_Shelf'||label==='Shop_Bench';
      const a=side?Math.sign(u)*(Math.abs(u)-w/2-.35):u,b=side?v:v-d/2-.35;
      const cam=side?point(a+Math.sign(u)*3.15,b+1.35,3):point(a+1.35,b+3.15,3);
      frame(cam,point(a,b,1.16),player(a,b));
      const [cu,cv]=local(cam);
      assert.ok(side?Math.abs(cu)<Math.abs(u)-w/2:cv<v-d/2,kind+' '+label);
    }
  }
});

test('车行全宽敞口不会收镜，装车或从半挂起跳时跟随镜头始终低于顶棚',()=>{
  const {point,player,floor}=room('garage');
  for(const u of [-10,0,10]){
    let prev;
    for(let i=-200;i<=380;i++){
      const v=i*.05,aim=point(u,v+1.5,1.2);
      const cam=point(u,v-2.7,11.4);
      frame(cam,aim,{...player(u,v),onBed:true});
      assert.ok(Math.abs(cam.x-point(u,v-2.7,0).x)<1e-6);
      assert.ok(Math.abs(cam.z-point(u,v,0).z)<1e-6);
      if(v>=-1.4&&v<=15)assert.ok(cam.y<floor+5.5);
      if(prev)assert.ok(cam.distanceTo(prev)<.19);
      prev=cam;
    }
  }
});

test('商店以外、第一人称和驾驶镜头保持原样',()=>{
  for(const s of [{x:24,y:95,thirdPerson:true},{x:315,y:60,thirdPerson:true},
    {x:321,y:60,thirdPerson:true,onBed:true},
    {x:326,y:60,thirdPerson:false},{x:321,y:60,thirdPerson:true,driving:true}]){
    const pos=new Vector3(s.x-99,25,s.y-63),aim=new Vector3(s.x-95,22,s.y-64);
    const expected=[pos.clone(),aim.clone()];
    frame(pos,aim,s);
    assert.deepEqual([pos,aim],expected);
  }
});

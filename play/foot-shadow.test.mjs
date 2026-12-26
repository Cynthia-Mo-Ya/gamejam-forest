import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from './vendor/three.module.min.js';
import {footShadows} from './render/foot-shadow.js';
import {poseDefeat} from './render/actors/logger.js';

function fixture(){
  // Uneven spacing like the transition between grass and the road on mobile.
  const ground=new T.Mesh(new T.PlaneGeometry(6,6,8,8));
  const axis=[-3,-2,-1,-.5,0,.5,1,2,3];
  const p=ground.geometry.attributes.position;
  for(let k=0;k<p.count;k++){
    const x=axis[k%9],z=axis[Math.floor(k/9)];
    p.setXYZ(k,x,.32*x-.2*z-.44*Math.abs(x+z),z);
  }
  const layout={buildings_minxy_maxxy:{cabin:[13,89,27,101]}};
  const g=()=>.29;
  const feet=footShadows(ground,layout,g,new T.Texture());
  return {feet,ground,g,shadow:feet.create(.62)};
}

test('脚影在坡面折角保持完整的圆，转身不改变投影',()=>{
  const {feet,ground,shadow}=fixture();
  const ray=new T.Raycaster();
  ray.ray.direction.set(0,-1,0);
  for(const [x,z] of [[.18,-.21],[.92,.02],[-1.09,.3]]){
    const s={x:x+96,y:z+64,yaw:0,hp:3};
    feet.place(shadow,s);
    const version=shadow.geometry.attributes.position.version;
    feet.place(shadow,{...s,yaw:1.12});
    assert.equal(shadow.geometry.attributes.position.version,version);
    shadow.updateMatrixWorld();
    for(let i=0;i<32;i++){
      const angle=i*Math.PI/16;
      ray.ray.origin.set(x+.48*Math.cos(angle),4,z+.48*Math.sin(angle));
      const [base]=ray.intersectObject(ground),[hit]=ray.intersectObject(shadow);
      assert.ok(hit&&base);
      const gap=hit.point.y-base.point.y;
      assert.ok(gap>.005&&gap<.025);
      assert.ok(Math.abs(Math.hypot(hit.uv.x-.5,hit.uv.y-.5)-.24/shadow.scale.x)<1e-5);
    }
  }
});

test('倒地后起身恢复圆影，木屋、桥面和车斗不会把脚影埋住',()=>{
  const {feet,shadow,g}=fixture();
  const s={x:96,y:64,yaw:.37,hp:0,defeat:{elapsed:1}};
  feet.place(shadow,s);
  poseDefeat(new T.Object3D(),shadow,s,g);
  assert.ok(shadow.scale.x>shadow.scale.y);
  Object.assign(s,{hp:3,defeat:null});
  feet.place(shadow,s);
  assert.equal(shadow.scale.x,shadow.scale.y);
  assert.equal(shadow.position.x,0);
  for(const [x,y,top,air] of [[18,97,.29,0],[198,30,.125,0],[96,64,1.29,1]]){
    feet.place(shadow,{...s,x,y,onBed:!!air,air});
    assert.ok(shadow.position.y>top&&shadow.position.y<top+.03);
    const p=shadow.geometry.attributes.position;
    for(let i=0;i<p.count;i++)assert.equal(p.getZ(i),0);
  }
});

test('伙伴的脚底和小圆影共用实景地形、木屋地板和桥面高度',()=>{
  const {feet,ground}=fixture(),shadow=feet.create(.55,.42);
  const ray=new T.Raycaster(new T.Vector3(.32,4,-.19),new T.Vector3(0,-1,0));
  const soil=ray.intersectObject(ground)[0].point.y;
  for(const [x,y,top] of [[96.32,63.81,soil],[18,97,.249],[188,72,.375],[198,30,.125]]){
    const floor=feet.height(x,y);
    assert.ok(Math.abs(floor-top)<1e-6);
    feet.place(shadow,{x,y},null,floor);
    assert.equal(shadow.scale.x,.42);
    assert.ok(shadow.position.y>top&&shadow.position.y<top+.025);
  }
});

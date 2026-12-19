import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {Scene,Box3,Vector3,Raycaster} from './vendor/three.module.min.js';
import {logger} from './logger.js';
import {createArms} from './arms.js';
import {shoulderSide} from './carry.js';
import {riderBoard} from './vehicle-models.js';

async function load(path){
  const data=readFileSync(new URL('../assets/'+path+'.glb',import.meta.url));
  return new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
}

async function fixture(){
  const player=logger(await load('characters/doudou'));
  const arms=createArms(player,(await load('tools/forestry')).scene);
  const scene=new Scene(),root=player.root,body=root.getObjectByName('DoudouBody');
  const show=riderBoard(scene,{1:(await load('vehicles/board')).scene},(x,y)=>.12*(x-96)+.04*(y-64));
  const board=scene.children[0];
  scene.add(root);
  const {skinIndex}=body.geometry.attributes;
  // Track the deformed sole vertices, not the ankle pivots.
  const feet=['LeftFoot','RightFoot'].map(name=>{
    const bone=body.skeleton.bones.findIndex(b=>b.name===name);
    return Array.from({length:skinIndex.count},(_,i)=>i).filter(i=>skinIndex.getX(i)===bone);
  });
  const s={x:96,y:64,yaw:0,running:true,swing:0,axe:0,air:0,vertical:0};
  arms(.24,s,1,0,0,16/9);
  const point=new Vector3(),caster=new Raycaster();
  function pose(a,radius,air,flip,speed=9){
    const right=shoulderSide(radius),c=Math.cos(a),v=Math.sin(a);
    Object.assign(s,{skating:true,skateSpeed:speed,skateYaw:a,riderYaw:a,yaw:a-.46,air,flip});
    show(s,root,.016);
    s.carrying={radius,rotation:true,axis:{x:c,y:0,z:v},x:s.x+.04*c-right*v,
      y:s.y+.04*v+right*c,height:root.position.y+1.01+radius};
    arms(.016,s,1,0,0,16/9);
    scene.updateMatrixWorld(true);
    player.grip.getWorldPosition(point).sub(root.position);
    const dist=Math.hypot(right+v*point.x-c*point.z,1.01+radius-point.y);
    assert.ok(Math.abs(dist-radius)<.01,'右掌应贴着树皮 '+(dist-radius));
    return feet.map(vertices=>{
      const sole=new Vector3(0,Infinity,0);
      for(const index of vertices){
        body.getVertexPosition(index,point);
        point.applyMatrix4(body.matrixWorld);
        root.worldToLocal(point);
        if(point.y<sole.y)sole.copy(point);
      }
      return sole;
    });
  }
  function planted(soles){
    assert.ok(soles[0].z>.14&&soles[1].z<-.14,'前后脚应分开');
    for(const sole of soles){
      const {origin,direction}=caster.ray;
      origin.copy(sole);origin.y+=.1;
      root.localToWorld(origin);
      direction.set(0,-1,0).applyQuaternion(root.quaternion);
      const hit=caster.intersectObject(board)[0];
      assert.ok(hit&&Math.abs(hit.distance-.1)<.003,'脚底与板面的距离应小于 3 毫米');
    }
  }
  return {root,board,pose,planted,s,arms,show};
}

test('跑动中扛木上板，转向、上坡时双脚贴着板面，右手托住原木',async()=>{
  const {root,board,pose,planted,s,arms,show}=await fixture();
  for(let i=0;i<36;i++){
    s.thirdPerson=i%2===0;
    planted(pose(i*.18,i<18?.19:.32,0,0,i<4?0:9));
  }
  Object.assign(s,{skating:false,carrying:null});
  show(s,root,.2);
  arms(.2,s,1,0,2,16/9);
  const front=root.worldToLocal(root.getObjectByName('LeftFoot').getWorldPosition(new Vector3())).z;
  assert.ok(!board.visible&&Math.abs(front-.18)>.05,'下板后恢复跑步');
});

test('尖翻时前脚拨出、双膝收起避开旋转中的板和轮子，落地前双脚接板',async()=>{
  const {root,board,pose,planted}=await fixture();
  const bounds=new Box3(),normal=new Vector3(),previous=new Vector3();
  let roll=0;
  for(let i=0;i<=100;i++){
    const t=i/100,soles=pose(.58,.25,6.88*t*(1-t),t);
    if(i===23)assert.ok(soles[0].x>.20&&soles[0].z>.28,'前脚要拨过板头外缘');
    if(i>=18&&i<=75){
      normal.set(0,1,0).applyQuaternion(board.quaternion);
      if(i>18)roll+=previous.angleTo(normal);
      previous.copy(normal);
      const top=bounds.setFromObject(board,true).max.y-root.position.y;
      for(const foot of soles)assert.ok(foot.y>top+.02,'脚和板发生穿插 '+t);
    }
    if(i===0||i>=85)planted(soles);
  }
  assert.ok(Math.abs(roll-2*Math.PI)<1e-5,'一次起跳只翻一圈');
  planted(pose(.58,.25,0,0));
});

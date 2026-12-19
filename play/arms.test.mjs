import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {PerspectiveCamera,Vector3} from './vendor/three.module.min.js';
import {logger} from './logger.js';
import {armLength,carryTarget,gripOffset} from './carry.js';
import {strokes} from './harvest.js';
import {createArms,viewLean} from './arms.js';

async function load(path){
  const data=readFileSync(new URL('../assets/'+path,import.meta.url));
  return new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
}
async function fixture(){
  const player=logger(await load('characters/doudou.glb'));
  const {root}=player;
  const body=root.getObjectByName('DoudouBody');
  const update=createArms(player,(await load('tools/forestry.glb')).scene);
  const frame=root.getObjectByName('HandPoses');
  root.position.set(3,.23,-9);
  root.rotation.y=1.21;
  const s={axe:0,vertical:0,swing:0,repelTime:0,carrying:null,pitch:0};
  const pose=(change,dt=.016,aspect=16/9,speed=0)=>{
    Object.assign(s,change);update(dt,s,speed,0,1.2,aspect);
    root.updateMatrixWorld(true);
  };
  return {frame,body,pose,root};
}

test('豆豆单一骨架，切换视角时手、脚和工具沿用同一帧的姿态',async()=>{
  const {frame,body,pose,root}=await fixture();
  const joints=body.skeleton.bones;
  const {skinWeight,skinIndex}=body.geometry.attributes;
  for(const name of ['LeftHand','RightHand']){
    const index=joints.findIndex(b=>b.name===name);
    let vertices=0;
    for(let i=0;i<skinWeight.count;i++)if(skinIndex.getX(i)===index&&skinWeight.getX(i)===1)vertices++;
    assert.ok(vertices>1000,'手套缺少完整的蒙皮掌面');
  }
  assert.equal(frame.parent,root);
  for(const axe of [0,1,2,3,4,5,6,7]){
    pose({axe,swing:.14,thirdPerson:false},.11);
    const visible=frame.getObjectByName('Tool_'+axe);
    if(axe)assert.ok(visible);
    const snapshot=joints.map(b=>b.matrixWorld.clone());
    pose({thirdPerson:true},0);
    assert.equal(frame.getObjectByName('Tool_'+axe),visible);
    for(const [i,bone] of joints.entries()){
      assert.ok(snapshot[i].elements.every((v,k)=>Math.abs(bone.matrixWorld.elements[k]-v)<1e-6),bone.name);
    }
  }
});

test('低头看树根直到脚下，空手时双腕留在画面下沿',async()=>{
  const {body,pose,root}=await fixture();
  const camera=new PerspectiveCamera(70,16/9,.04,620);
  const wrist=new Vector3();
  for(const pitch of [0,-.3,-.6,-.75,-.9,-1.2,-1.52]){
    pose({pitch});
    camera.position.set(0,1.36,viewLean(pitch));
    camera.rotation.set(pitch,Math.PI,0,'YXZ');
    camera.updateMatrixWorld();
    for(const side of ['LeftHand','RightHand']){
      body.skeleton.getBoneByName(side).getWorldPosition(wrist);
      root.worldToLocal(wrist).project(camera);
      const height=(1-wrist.y)/2;
      assert.ok(height>.85&&height<1.05,side+' pitch='+pitch+' height='+height);
    }
  }
});

test('腕刀和有限手套的袖口跟随右腕，整段出刀和响指都不脱开',async()=>{
  const {frame,body,pose}=await fixture();
  const hand=body.skeleton.getBoneByName('RightHand');
  const localY=new Vector3(0,1,0),wrist=new Vector3(),rim=new Vector3();
  for(const axe of [5,6])for(const aspect of [16/9,9/16])for(let i=0;i<=32;i++){
    const swing=(1-i/32)*(axe===6?.68:.32);
    pose({axe,swing,snapTime:axe===6?swing:0,pitch:.75-i*2.27/32,thirdPerson:i%2===0},.016,aspect);
    const socket=frame.getObjectByName('WristSocket');
    assert.equal(socket.parent.name,axe===5?'WristBlade':'Gauntlet');
    assert.ok(hand.getWorldPosition(wrist).distanceTo(socket.getWorldPosition(rim))<.001);
    assert.ok(wrist.copy(localY).transformDirection(hand.matrixWorld).dot(rim.copy(localY).transformDirection(socket.matrixWorld))>.999);
  }
  pose({axe:0,swing:0});
  assert.equal(frame.getObjectByName('WristSocket'),undefined);
  assert.ok(frame.getObjectByName('RightHand'));
});

test('扛木时展开右臂托住树干，放下后恢复双手',async()=>{
  const {frame,body,pose,root}=await fixture();
  const wrist=body.skeleton.getBoneByName('RightHand');
  for(const radius of [.19,.32]){
    pose({carrying:{radius}});
    const point=root.worldToLocal(wrist.getWorldPosition(new Vector3()));
    assert.ok(point.x<-.34&&point.y>.95&&point.y<1.1&&point.z>.045);
    assert.equal(frame.children[0].visible,false);
    assert.equal(body.geometry.drawRange.count,body.geometry.index.count);
  }
  pose({carrying:null,axe:1});
  assert.equal(frame.children[0].visible,true);
  assert.ok(body.geometry.drawRange.count<body.geometry.index.count);
});

test('停手两秒后交还原生走跑动画，左右手交替前后摆，再次出手立即抬起',async()=>{
  const {frame,body,pose,root}=await fixture();
  const front=name=>root.worldToLocal(body.skeleton.getBoneByName(name).getWorldPosition(new Vector3())).z;
  for(const running of [false,true]){
    pose({axe:2,toolIdle:2,running},.12,16/9,1);
    assert.equal(frame.children[0].visible,true);
    const stride=[];
    for(let n=1;n<=60;n++){
      pose({toolIdle:2+n*.025},.025,16/9,1);
      if(n<11)continue;
      assert.equal(frame.children[0].visible,false);
      assert.equal(body.geometry.drawRange.count,body.geometry.index.count);
      stride.push(front('LeftHand')-front('RightHand'));
    }
    assert.ok(Math.min(...stride)<-.15&&Math.max(...stride)>.15);
    pose({toolIdle:0,swing:.39,stroke:{duration:.44}},.05);
    assert.equal(frame.children[0].visible,true);
    pose({swing:0,stroke:null},.06);
  }
});

test('贴树收臂时手腕回收，刃口、拳面和剪尖仍对准原来的树皮',async()=>{
  const {frame,body,pose,root}=await fixture();
  const wrist=body.skeleton.getBoneByName('RightHand');
  const edges={2:[-.328,.535,0],3:[-.65,.157,0],7:[-1.08,-.10,.004],4:[-1.20,-.11,-.128],5:[-.165,.555,0]};
  pose({});
  for(const axe of [0,1,2,3,7,4,5]){
    const profile=strokes[axe],depths=[];
    for(const depth of [.81,.435]){
      const point=root.localToWorld(new Vector3(0,1.36,depth));
      const stroke=profile?{...profile,hit:{point},tool:axe,landed:true,cutTime:0}:null;
      pose({axe,stroke,punchSide:1,swingPoint:point,swing:profile?profile.duration*(1-profile.contact):.16});
      depths.push(root.worldToLocal(wrist.getWorldPosition(new Vector3())).z);
      if(edges[axe]){
        const tool=frame.getObjectByName(axe===5?'WristBlade':'Tool_'+axe);
        const edge=tool.localToWorld(new Vector3(...edges[axe]));
        assert.ok(edge.distanceTo(point)<.007,'tool '+axe+' missed by '+edge.distanceTo(point));
      }else if(depth<.5){
        const hand=frame.getObjectByName(axe===0?'RightHand':'Tool_1');
        const p=new Vector3();let far=-Infinity;
        hand.traverse(obj=>{
          if(!obj.isMesh)return;
          for(let i=0;i<obj.geometry.attributes.position.count;i++){
            obj.getVertexPosition(i,p);
            far=Math.max(far,root.worldToLocal(obj.localToWorld(p)).z);
          }
        });
        assert.ok(Math.abs(far-depth)<.01,'tool '+axe+' depth '+far);
      }
    }
    assert.ok(depths[0]-depths[1]>.18,'tool '+axe+' wrist depths '+depths);
  }
});

test('锯条持续接触树干时肩膀跟着推拉或振动，切换视角不打断节奏',async()=>{
  const {root,pose}=await fixture();
  const shoulder=root.getObjectByName('RightShoulder');
  for(const axe of [3,7,4]){
    const stroke={...strokes[axe],tool:axe,landed:true,cutTime:0};
    pose({axe,stroke,swing:stroke.duration*(1-stroke.contact),thirdPerson:false},.12);
    const start=shoulder.matrixWorld.clone();
    stroke.cutTime=axe===3?stroke.duration/4:Math.PI/(2*89);
    pose({});
    const working=shoulder.matrixWorld.clone();
    assert.ok(working.elements.some((n,i)=>Math.abs(n-start.elements[i])>1e-5),'肩膀停在命中帧 '+axe);
    pose({thirdPerson:true},0);
    assert.ok(working.elements.every((n,i)=>Math.abs(n-shoulder.matrixWorld.elements[i])<1e-6));
  }
});

test('托木时腕关节按骨长活动，手掌始终能托住升降极限的树皮',async()=>{
  const {body,root,pose}=await fixture();
  const upper=body.skeleton.getBoneByName('RightUpperArm'),fore=body.skeleton.getBoneByName('RightForeArm');
  const wrist=body.skeleton.getBoneByName('RightHand'),grip=body.skeleton.getBoneByName('RightGrip');
  assert.ok(Math.abs(fore.position.length()+wrist.position.length()-armLength)<.0001);
  assert.ok(Math.abs(grip.position.length()-gripOffset)<.0001);
  for(const radius of [.19,.32])for(const angle of [0,-.8,Math.PI/2])for(const reach of [0,3])for(const lift of [-5,0,5]){
    const {front,right,height}=carryTarget({angle,reach,lift},radius);
    const axis={x:Math.cos(angle),z:Math.sin(angle),y:0};
    const carrying={radius,x:front,y:right,height:root.position.y+.05+height,axis,rotation:true};
    pose({x:0,y:0,yaw:0,carrying},.15);
    const palm=root.worldToLocal(grip.getWorldPosition(new Vector3()));
    const across=(right+palm.x)*axis.x-(front-palm.z)*axis.z;
    const distance=Math.hypot(across,height+.05-palm.y);
    assert.ok(Math.abs(distance-radius)<.025,'掌心离开树皮 '+(distance-radius));
    assert.ok(wrist.getWorldPosition(new Vector3()).distanceTo(upper.getWorldPosition(new Vector3()))<=armLength+.0001);
    assert.ok(Math.abs(upper.scale.y-1)<1e-6);
    assert.ok(Math.abs(fore.scale.y-1)<1e-6);
  }
});

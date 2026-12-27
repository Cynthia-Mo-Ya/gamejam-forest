import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {Box3,Object3D,PerspectiveCamera,Scene,Vector3} from './vendor/three.module.min.js';
import {river} from './render/landscape/weather.js';
import {logger,poseImpact} from './render/actors/logger.ts';
import {reactions} from '../packages/gameplay/reactions.ts';
import {wakeTiming} from '../packages/gameplay/defeat.ts';
import {armLength,carryTarget,gripOffset} from '../packages/gameplay/carry.ts';
import {strokes} from '../packages/gameplay/harvest.ts';
import {createArms,viewLean} from './render/actors/arms.ts';
import {createSim} from '../packages/simulation/sim.ts';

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
  const pose=(change,dt=.016,aspect=16/9,speed=0,heldMesh)=>{
    Object.assign(s,change);update(dt,s,speed,0,1.2,aspect,null,heldMesh);
    root.updateMatrixWorld(true);
  };
  return {frame,body,pose,root};
}

test('角色和三套裤子首次排序可直接读中心点，摆动和换装不受静态包围球裁剪',async()=>{
  const {body,root}=await fixture();
  for(const mesh of [body,...[2,3,4].map(id=>root.getObjectByName('Denim_Level_'+id))]){
    assert.equal(mesh.frustumCulled,false);
    assert.ok(mesh.boundingSphere?.equals(body.geometry.boundingSphere));
    assert.notEqual(mesh.boundingSphere,body.geometry.boundingSphere);
  }
});

test('甩水时豆豆俯身翘臀、左右摆动，双脚不滑，飞出的水珠不跟随转身',async()=>{
  const {root,pose,body}=await fixture();
  const scene=new Scene();
  scene.add(root);
  river(scene,{river_axis:[[131,0],[131,90]]},{},{});
  const point=name=>root.worldToLocal(body.skeleton.getBoneByName(name).getWorldPosition(new Vector3()));
  const seat=()=>point('LeftGlute').lerp(point('RightGlute'),.5);
  pose({thirdPerson:true},.2);
  const head=point('Head'),rest=seat(),feet=['LeftFoot','RightFoot'].map(point);
  const sample=t=>{
    pose({shakeTime:1.25-t},0);
    assert.ok(rest.z-seat().z<=.04,'甩水时臀部中心后移不超过四厘米');
  };
  sample(.23);
  const left=seat(),spray=root.getObjectByName('WaterShake');
  assert.ok(point('Head').z>head.z+.1&&left.y>rest.y+.04&&left.z<rest.z);
  assert.ok(spray.visible&&spray.count>0);
  assert.deepEqual(spray.instanceMatrix.updateRanges,[{start:0,count:spray.count*16}]);
  assert.equal(spray.material,scene.getObjectByName('River_Current').material);
  assert.ok(spray.material.transparent&&!spray.material.depthWrite);
  const released=spray.instanceMatrix.array.slice(0,16);
  root.rotation.y+=1.2;
  sample(.23);
  assert.deepEqual(spray.instanceMatrix.array.slice(0,16),released);
  sample(.37);
  assert.deepEqual(spray.instanceMatrix.updateRanges,[{start:0,count:spray.count*16}]);
  assert.ok(left.x>.12&&seat().x<-.12);
  for(const [i,name] of ['LeftFoot','RightFoot'].entries())assert.ok(point(name).distanceTo(feet[i])<1e-5);
  for(let frame=23;frame<75;frame++)sample(frame/60);
  sample(1.25);
  assert.ok(!spray.visible&&!spray.count&&seat().distanceTo(rest)<1e-5&&point('Head').distanceTo(head)<1e-5);
});

test('角色先于河流加载时，甩水可以在水面就绪后继续，重复动作只建一批水珠',async()=>{
  const {root,pose}=await fixture();
  pose({thirdPerson:true,shakeTime:1.12},0);
  assert.equal(root.getObjectByName('WaterShake'),undefined);
  const scene=new Scene();
  scene.add(root);
  river(scene,{river_axis:[[131,0],[131,90]]},{},{});
  pose({shakeTime:1.02},0);
  const spray=root.getObjectByName('WaterShake');
  assert.ok(spray?.visible&&spray.count>0);
  assert.equal(spray.material,scene.getObjectByName('River_Current').material);
  pose({shakeTime:0},0);
  assert.equal(spray.visible,false);
  pose({shakeTime:1.02},0);
  assert.equal(spray.visible,true);
  assert.deepEqual(root.children.filter(o=>o.name==='WaterShake'),[spray]);
});

test('穿裤子扛木上岸仍能甩水，托木手保持接触',async()=>{
  const {root,pose,body}=await fixture();
  const point=name=>root.worldToLocal(body.skeleton.getBoneByName(name).getWorldPosition(new Vector3()));
  for(const jeans of [2,3,4]){
    pose({thirdPerson:true,jeans,carrying:{radius:.21},shakeTime:0},.1);
    const hand=point('RightGrip'),hip=point('Hips');
    pose({shakeTime:.9},0);
    assert.ok(root.getObjectByName('Denim_Level_'+jeans).visible);
    assert.ok(hip.distanceTo(point('Hips'))>.06);
    assert.ok(hand.distanceTo(point('RightGrip'))<.005);
  }
});

test('队友轻推、击倒和顶飞都带动躯干和四肢，按同步时间采样且起身后不残留姿势',async()=>{
  const {body,pose,root}=await fixture();
  const yaw=Math.PI/2-root.rotation.y;
  const point=name=>root.worldToLocal(body.skeleton.getBoneByName(name).getWorldPosition(new Vector3()));
  const joints=['Head','LeftFoot','RightFoot','LeftHand','RightHand'];
  const frame=(reaction=null)=>{
    root.rotation.set(0,Math.PI/2-yaw,0,'YXZ');
    root.position.set(0,-.05,0);
    poseImpact(root,reaction);
    pose({yaw,thirdPerson:true,reaction},0);
    return joints.map(point);
  };
  pose({yaw,thirdPerson:true},.2);
  const rest=frame();
  for(const kind of ['push','down','launch']){
    const {duration,travel}=reactions[kind];
    const sample=t=>frame({kind,yaw:yaw+Math.PI,left:duration-travel*t});
    const peak=sample(.26);
    for(const [i,p] of peak.entries()){
      assert.ok(p.distanceTo(rest[i])>.035,kind+' '+joints[i]);
    }
    const catchStep=sample(.82);
    for(const [i,p] of catchStep.entries()){
      assert.ok(p.distanceTo(peak[i])>.04,kind+' '+joints[i]);
    }
    for(const [i,p] of sample(.26).entries())assert.ok(p.distanceTo(peak[i])<1e-5);
    if(kind!=='push'){
      for(const side of [-1,1]){
        frame({kind,yaw:yaw+side*Math.PI/2,left:duration-travel});
        assert.ok(Math.abs(new Box3().setFromObject(body,true).min.y)<.09);
      }
    }
    for(const [i,p] of frame().entries())assert.ok(p.distanceTo(rest[i])<1e-5);
  }
});

test('熊击退时豆豆朝受力方向倾倒、双臂回摆和踉跄落地，骨骼姿势不累积',async()=>{
  const {body,pose,root}=await fixture();
  const point=name=>root.worldToLocal(body.skeleton.getBoneByName(name).getWorldPosition(new Vector3()));
  const yaw=Math.PI/2-root.rotation.y;
  const recoil={yaw:yaw+Math.PI,left:.31,duration:.4,travel:.18,distance:1.55};
  pose({yaw,thirdPerson:true},.2);
  const rest=body.skeleton.bones.map(b=>b.matrixWorld.clone());
  const head=point('Head'),foot=point('LeftFoot'),hip=point('Hips');
  const sample=left=>pose({bearRecoil:{...recoil,left}},0);
  sample(.31);
  assert.ok(point('Head').z<head.z-.12);
  assert.ok(point('LeftFoot').z>foot.z+.25&&point('LeftFoot').y>foot.y+.14);
  assert.ok(point('RightFoot').y<point('LeftFoot').y-.08);
  for(const side of ['Left','Right']){
    assert.ok(point(side+'Hand').y>1);
    assert.ok(Math.abs(body.skeleton.getBoneByName(side+'UpperArm').scale.y-1)<1e-6);
  }
  const peak=point('Head'),arms=point('LeftHand');
  for(let i=0;i<60;i++)sample(.31);
  assert.ok(point('Head').distanceTo(peak)<1e-5&&point('LeftHand').distanceTo(arms)<1e-5);
  sample(.15);
  assert.ok(point('Hips').y<hip.y-.06&&point('LeftHand').z<arms.z-.10);
  assert.ok(Math.abs(new Box3().setFromObject(body,true).min.y-root.position.y)<.02);
  pose({bearRecoil:{...recoil,yaw:yaw-Math.PI/2}},0);
  assert.ok(point('Head').x>head.x+.12);
  pose({bearRecoil:null},0);
  for(const [i,b] of body.skeleton.bones.entries()){
    assert.ok(b.matrixWorld.elements.every((v,k)=>Math.abs(v-rest[i].elements[k])<1e-5),b.name);
  }
});

test('击退时托木手掌与板上双脚保持接触，重新出拳和第一人称握持仍由原手臂动画接管',async()=>{
  const {frame,body,pose,root}=await fixture();
  const point=name=>body.skeleton.getBoneByName(name).getWorldPosition(new Vector3());
  const yaw=Math.PI/2-root.rotation.y;
  const bearRecoil={yaw:yaw+Math.PI,left:.38,duration:.52,travel:.29,distance:2.85};
  for(const skating of [false,true]){
    pose({thirdPerson:true,yaw,skating,carrying:{radius:.22},bearRecoil:null},.15);
    const palm=point('RightGrip'),left=point('LeftHand'),feet=['LeftFoot','RightFoot'].map(point);
    pose({bearRecoil},0);
    assert.ok(point('RightGrip').distanceTo(palm)<.001);
    assert.ok(point('LeftHand').distanceTo(left)>.24);
    if(skating)for(const [i,name] of ['LeftFoot','RightFoot'].entries()){
      assert.ok(point(name).distanceTo(feet[i])<1e-5);
    }
  }
  pose({skating:false,carrying:null,axe:5,bearRecoil:null},.15);
  const arm=body.skeleton.getBoneByName('RightUpperArm'),length=arm.scale.y;
  pose({bearRecoil},0);
  assert.ok(arm.scale.y<=length+.01);
  assert.ok(frame.getObjectByName('WristSocket').getWorldPosition(new Vector3()).distanceTo(point('RightHand'))<.001);
  pose({axe:0,swing:.1,swingDuration:.2,punchSide:1,bearRecoil:{...bearRecoil,left:.12}},.02);
  assert.ok(frame.children[0].visible);
  pose({thirdPerson:false,swing:0},.1);
  const head=point('Head'),wrist=point('RightHand');
  pose({bearRecoil:null},0);
  assert.ok(head.distanceTo(point('Head'))<1e-5&&wrist.distanceTo(point('RightHand'))<1e-5);
});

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

test('腕刀和有限手套的袖口跟随右腕，整段出刀、出拳和响指都不脱开',async()=>{
  const {frame,body,pose}=await fixture();
  const hand=body.skeleton.getBoneByName('RightHand');
  const localY=new Vector3(0,1,0),wrist=new Vector3(),rim=new Vector3();
  for(const [axe,punch] of [[5,false],[6,false],[6,true]])for(const aspect of [16/9,9/16])for(let i=0;i<=32;i++){
    const swing=(1-i/32)*(punch?.36:axe===6?.68:.32);
    pose({axe,swing,stroke:punch?{duration:.36,contact:.43,tool:6}:null,snapTime:axe===6&&!punch?swing:0,pitch:.75-i*2.27/32,thirdPerson:i%2===0},.016,aspect);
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

test('致命一击收起工具，豆豆仰倒贴地停住，复活后恢复站姿和握持',async()=>{
  const {frame,body,pose,root}=await fixture();
  const bounds=new Box3(),head=root.getObjectByName('Head');
  const height=()=>head.getWorldPosition(new Vector3()).y-root.position.y;
  const toolVisible=()=>frame.visible&&frame.children[0].visible;
  pose({thirdPerson:true,axe:7,swing:.16});
  assert.ok(toolVisible());
  const defeat={elapsed:0};
  pose({defeat,hp:0,swing:0});
  assert.ok(!toolVisible());
  assert.equal(body.geometry.drawRange.count,body.geometry.index.count);
  for(let i=1;i<=24;i++){
    defeat.elapsed=i/25;
    pose({},.04);
    if(i===4)assert.ok(height()>.85);
    if(i>=19){
      bounds.setFromObject(body,true);
      assert.ok(Math.abs(bounds.min.y-root.position.y)<.03);
      assert.ok(bounds.max.y-root.position.y<.75&&height()<.45);
    }
  }
  pose({hp:100,defeat:{wake:.35}});
  assert.ok(height()<.65&&!toolVisible());
  pose({defeat:{wake:wakeTiming.seated}});
  assert.ok(height()>.55&&height()<.72&&!toolVisible());
  pose({defeat:{wake:wakeTiming.land-.05}});
  assert.ok(height()>1&&!toolVisible());
  pose({defeat:{wake:wakeTiming.land+.06}});
  const low=height();
  pose({defeat:{wake:wakeTiming.ready-.01}});
  assert.ok(height()>low+.1&&!toolVisible(),'双脚踩地后屈膝再站直');
  pose({defeat:null,swing:.16});
  assert.ok(height()>1&&toolVisible()&&body.geometry.drawRange.count<body.geometry.index.count);
});

test('第三人称开局空手自然下垂，单拳在回程中放下双手，瞄准不会把手举回来',async()=>{
  for(const fps of [30,50,60,120]){
    const {frame,body,pose,root}=await fixture();
    const {state:s,step}=createSim({width:192,height:128,trees:[{x:19,y:97,kind:'birch'}]});
    const dt=1/fps;
    const wrist=()=>root.worldToLocal(body.skeleton.getBoneByName('RightHand').getWorldPosition(new Vector3()));
    const down=()=>{
      assert.equal(frame.children[0].visible,false,'fps '+fps);
      assert.equal(body.geometry.drawRange.count,body.geometry.index.count);
      assert.ok(wrist().y<.85&&wrist().z<.12);
    };
    assert.equal(s.thirdPerson,true);
    pose(s,0);down();
    for(let n=1;n<=fps*.2;n++){
      step(dt,{strike:n===1,lock:0});pose(s,dt);
      if(n===fps*.1)assert.ok(wrist().y>1.2&&wrist().z>.5);
      if(n===Math.ceil(fps*.16))assert.ok(wrist().y<1.08);
    }
    down();
    assert.equal(s.trees[0].hits,1);
    step(dt,{lock:0});pose(s,dt);down();
    step(dt,{camera:true});pose(s,dt);
    assert.ok(frame.children[0].visible,'第一人称保留原有待机姿势');
  }
});

test('第三人称左右连拳时上一拳继续回收，长按连打期间保持抬手，松手后放下',async()=>{
  const {frame,pose}=await fixture();
  const {state:s,step}=createSim({width:192,height:128,trees:[{x:19,y:97,kind:'birch'}]});
  pose(s,0);
  const tick=controls=>{step(.01,controls);pose(s,.01)};
  for(let i=0;i<10;i++)tick({strike:i===0,lock:0});
  tick({strike:true,lock:0,holding:true});
  assert.equal(s.punchSide,-1);
  assert.ok(frame.getObjectByName('RightHand').children[0].morphTargetInfluences[0]>.9);
  for(let i=0;i<50;i++){
    tick({holding:true,lock:0});
    assert.ok(frame.children[0].visible);
  }
  for(let i=0;i<20;i++)tick({lock:0});
  assert.equal(frame.children[0].visible,false);
  assert.equal(s.trees[0].hits,4);
});

test('第三人称有限手套普通拳收招即放下，响指仍保留装备展示',async()=>{
  const {frame,pose}=await fixture();
  const {state:s,step}=createSim({width:192,height:128,trees:[{x:19,y:97,kind:'maple'}]});
  s.axe=6;
  const tick=controls=>{step(.01,controls);pose(s,.01)};
  tick({strike:true,lock:0});
  for(let i=0;i<15;i++)tick({});
  assert.ok(frame.children[0].visible);
  for(let i=0;i<18;i++)tick({});
  assert.equal(frame.children[0].visible,false);
  tick({snap:true});
  for(let i=0;i<84;i++)tick({});
  assert.ok(frame.children[0].visible);
});

test('工具停手两秒后交还原生走跑动画，左右手交替前后摆，再次出手立即抬起',async()=>{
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

test('托木时腕关节按骨长活动，手掌能托住肩扛和从地毯上横向取回的原木',async()=>{
  const {body,root,pose}=await fixture();
  const upper=body.skeleton.getBoneByName('RightUpperArm'),fore=body.skeleton.getBoneByName('RightForeArm');
  const wrist=body.skeleton.getBoneByName('RightHand'),grip=body.skeleton.getBoneByName('RightGrip');
  assert.ok(Math.abs(fore.position.length()+wrist.position.length()-armLength)<.0001);
  assert.ok(Math.abs(grip.position.length()-gripOffset)<.0001);
  for(const radius of [.19,.32])for(const angle of [0,-.8,Math.PI/2]){
    const {front,right,height}=carryTarget(radius);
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

test('扛木出招转身时，本人和队友的木头跟随右肩，手掌仍托住树皮',async()=>{
  const {body,pose,root}=await fixture();
  const grip=body.skeleton.getBoneByName('RightGrip'),mesh=new Object3D();
  const radius=.21;
  for(const carrying of [{radius},{radius,rotation:[0,0,0,1],x:0,y:.51,height:1.22}]){
    for(const repelSkill of [1,2,3,4]){
      root.rotation.y+=1.2;
      pose({x:0,y:0,yaw:0,repelYaw:0,repelTime:.5,repelSkill,carrying},.1,16/9,0,mesh);
      const palm=mesh.worldToLocal(grip.getWorldPosition(new Vector3()));
      assert.ok(Math.abs(Math.hypot(palm.y,palm.z)-radius)<.025,'掌心离开树皮 '+repelSkill);
      const axis=new Vector3(1,0,0).applyQuaternion(mesh.quaternion);
      assert.ok(axis.distanceTo(root.getWorldDirection(new Vector3()))<1e-6);
    }
  }
});

test('抛木松手后右臂前送，收势后恢复原来的骨骼与握持姿态',async()=>{
  const {body,pose,root}=await fixture();
  const wrist=()=>root.worldToLocal(body.skeleton.getBoneByName('RightHand').getWorldPosition(new Vector3()));
  pose({thirdPerson:true,axe:0},.1);
  const rest=wrist();
  pose({carrying:{radius:.21},throwAim:{charge:1}},0);
  const grip=wrist();
  pose({carrying:null,throwAim:null,throwTime:.26},0);
  assert.ok(wrist().z>grip.z+.2);
  assert.equal(body.skeleton.getBoneByName('RightUpperArm').scale.y,1);
  pose({throwTime:0},0);
  assert.ok(wrist().distanceTo(rest)<1e-5);
});

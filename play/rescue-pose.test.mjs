import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Object3D,Vector3} from './vendor/three.module.min.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {logger,poseDefeat,poseRescue} from './render/actors/logger.ts';
import {createArms} from './render/actors/arms.ts';
import {rescueApex,rescueDive,rescueImpact,rescueDuration} from '../packages/gameplay/rescue.ts';

function load(path){
  const data=readFileSync(new URL('../assets/'+path+'.glb',import.meta.url));
  return new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
}

test('落座压出凹陷，脚尖翘起，飞魂只出一次，回弹和取消都复原',async()=>{
  const camera=new Object3D();
  camera.position.set(2,2,0);
  const rig=logger(await load('characters/doudou'),camera);
  const body=rig.root.getObjectByName('DoudouBody');
  const pants=rig.root.getObjectByName('Denim_Level_2');
  const point=new Vector3(),foot=rig.root.getObjectByName('LeftFoot');
  function frame(elapsed){
    const rescuer=elapsed===null?null:{elapsed};
    rig.animate(.1,{hp:0,jeans:2,defeat:{elapsed:20,rescuer}},0);
    rig.root.updateMatrixWorld(true);
    let chest=0,back=1;
    for(let i=0;i<body.geometry.attributes.position.count;i++){
      body.getVertexPosition(i,point);
      if(Math.abs(point.z+.94)>.06||Math.abs(point.x)>.1)continue;
      chest=Math.max(chest,point.y);
      back=Math.min(back,point.y);
    }
    assert.ok(pants.visible);
    assert.equal(pants.morphTargetInfluences[1],body.morphTargetInfluences[1]);
    return {chest,back,foot:foot.getWorldPosition(point).y};
  }
  const rest=frame(rescueImpact),soul=rig.root.getObjectByName('RescueSoul');
  assert.ok(!soul.visible);
  const dent=frame(rescueImpact+.14),firstHeight=soul.children[0].position.y;
  assert.ok(rest.chest-dent.chest>.2&&Math.abs(rest.back-dent.back)<.02);
  assert.ok(dent.foot>rest.foot+.45&&soul.visible);
  assert.deepEqual(frame(rescueImpact+.14),dent);
  assert.ok(frame(rescueImpact+.41).chest>rest.chest+.03);
  assert.ok(soul.visible&&soul.children[0].position.y>firstHeight+.25);
  assert.deepEqual(frame(rescueDuration),rest);
  assert.ok(!soul.visible);
  frame(rescueImpact+.16);
  assert.deepEqual(frame(null),rest);
  assert.ok(!soul.visible);
  assert.equal(rig.root.children.filter(o=>o.name==='RescueSoul').length,1);
});

test('斜坡上先滞空再加速砸下，只坐压一次，回弹后回到原位握住工具',async()=>{
  const fallen=logger(await load('characters/doudou')),helper=logger(await load('characters/doudou'));
  const arms=createArms(helper,(await load('tools/forestry')).scene);
  const tools=helper.root.getObjectByName('HandPoses');
  const g=(x,y)=>.18*(x-96)-.1*(y-64);
  const start=new Vector3(1,g(97,64)-.05,0);
  const where=(rig,bone)=>fallen.root.worldToLocal(rig.root.getObjectByName(bone).getWorldPosition(new Vector3()));
  for(const yaw of [-2.86,.14,1.58]){
    const target={x:96,y:64,yaw,air:0,hp:0,defeat:{elapsed:30}};
    fallen.root.position.set(0,-.05,0);
    fallen.root.rotation.set(0,Math.PI/2-yaw,0,'YXZ');
    poseDefeat(fallen.root,new Object3D(),target,g);
    fallen.animate(.1,target,0);
    const chest=where(fallen,'Chest');
    const s={x:97,y:64,yaw:2.82,hp:3,axe:2,thirdPerson:true};
    function frame(elapsed){
      helper.root.position.copy(start);
      s.rescue={x:96,y:64,yaw,air:0,elapsed};
      poseRescue(helper.root,s,g);
      arms(.12,s,0,0,elapsed,16/9);
      assert.ok(!tools.children[0].visible);
      return where(helper,'Hips');
    }
    frame(.16);
    assert.ok(helper.root.getObjectByName('Hips').getWorldPosition(new Vector3()).y-start.y<.5);
    assert.ok(rescueDive-rescueApex>=.45&&rescueImpact-rescueDive<=.2);
    const apex=frame(rescueApex);
    assert.ok(apex.y>2);
    for(const t of [(rescueApex+rescueDive)/2,rescueDive]){
      const high=frame(t);
      assert.ok(high.distanceTo(apex)<.08,'滞空时应悬在队友正上方');
      assert.ok(where(helper,'LeftFoot').z>high.z+.4);
    }
    const mid=frame((rescueDive+rescueImpact)/2);
    assert.ok(mid.y>apex.y-.5&&mid.y<apex.y-.1,'下落后半程应明显加速');
    for(const [offset,height] of [[0,.76],[.07,.53],[.22,.53],[.41,.81]]){
      const t=rescueImpact+offset;
      const hip=frame(t);
      assert.ok(Math.hypot(hip.x-chest.x,hip.z-.16-chest.z)<.04);
      assert.ok(Math.abs(hip.y-height)<.015);
      assert.ok(where(helper,'Head').z<hip.z-.15);
      for(const side of ['Left','Right']){
        const foot=where(helper,side+'Foot');
        assert.ok(foot.z>hip.z+.42&&foot.y>hip.y+.17);
        assert.ok(where(helper,side+'Hand').y>where(helper,side+'UpperArm').y+.17);
      }
    }
    assert.ok(frame(rescueImpact+.53).y>1.15&&frame(rescueImpact+.67).y>1.30);
    frame(rescueDuration);
    assert.ok(helper.root.position.distanceTo(start)<1e-6);
    s.rescue=null;
    arms(.12,s,0,0,rescueDuration+.1,16/9);
    assert.ok(tools.children[0].visible);
  }
});

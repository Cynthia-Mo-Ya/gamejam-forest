import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {Matrix4,Raycaster,Texture,Vector3} from './vendor/three.module.min.js';
import {guardian} from './render/actors/bears.ts';
import {rollingStone} from './render/landscape/rolling-stone.ts';

// Keep the production skin, animation clips and bind transforms. Only the
// embedded coat image needs a stand-in when running without a browser.
const bytes=readFileSync(new URL('../assets/bears/ranger.glb',import.meta.url));
const loader=new GLTFLoader().register(()=>({name:'TestCoat',loadTexture:async()=>new Texture()}));
const asset=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');

function rehearsal(kind,tool,hz){
  const bear=guardian(kind,asset),binds=new Map(),dt=1/hz;
  const goal=new Vector3(-.226,.191,0);
  let time=0;
  return (label,seconds,pose,side='R',settle=0)=>{
    const frames=Math.ceil(seconds*hz);
    for(let frame=1;frame<=frames;frame++){
      const elapsed=frame*dt;
      time+=dt;
      // A turning, moving actor rules out an accidental world-space mount.
      bear.position.set(12+Math.sin(time),.15*Math.cos(time),-8+time);
      bear.rotation.y=.82*time;
      bear.userData.animate(dt,{tool,toolAction:'carry',toolProgress:0,...pose(frame/frames)});
      bear.updateMatrixWorld(true);
      if(elapsed<=settle)continue;
      const where=kind+' '+label+' '+frame+'/'+frames;
      const prop=bear.getObjectByName('FieldTool_'+tool);
      assert.ok(prop?.visible,where+' 工具不可见');
      let paw=prop.parent;
      while(paw&&!/^FrontPaw_[RL]$/.test(paw.name))paw=paw.parent;
      assert.ok(paw?.isBone,where+' 握柄没有绑在前爪骨骼上');
      if(side)assert.equal(paw.name,'FrontPaw_'+side,where+' 持握侧错误');
      // Measure the complete tool transform in the actual animated paw.
      // Checking only the origin would miss a loose pivot or a rolling haft.
      const local=new Matrix4().copy(paw.matrixWorld).invert().multiply(prop.matrixWorld);
      const center=new Vector3().setFromMatrixPosition(local);
      const axis=new Vector3(0,1,0).transformDirection(local);
      assert.ok(center.distanceTo(goal)<1e-4,where+' 握点离开掌垫');
      assert.ok(Math.abs(axis.z)>.99999,where+' 握柄没有横穿掌心');
      if(!binds.has(paw))binds.set(paw,local.clone());
      const bind=binds.get(paw).elements;
      assert.ok(local.elements.every((v,i)=>Math.abs(v-bind[i])<1e-5),where+' 工具相对前爪滑动或转动');
    }
  };
}

for(const [kind,tool] of Object.entries({ranger:'club',heavy:'hook',brush:'branch',river:'rake'})){
  test(kind+' 的工具在行走、挥击、收势和暴走中保持同一握姿',()=>{
    for(const hz of [20,60]){
      const play=rehearsal(kind,tool,hz);
      play('停步',.4,()=>({}));
      play('追赶',.85,()=>({walking:true,sprint:.6}));
      if(tool==='branch')play('拨草',1.4,t=>({plan:{kind:'guard'},toolAction:'sweep',toolProgress:t}));
      const attack=tool==='hook'?'cargo':'swipe',duration=attack==='cargo'?1:.75;
      play('蓄力',duration,t=>({attack,toolAction:'sweep',toolProgress:t,windup:duration*(1-t),windupTotal:duration}));
      play('收势',.26,t=>({attack,toolAction:'sweep',toolProgress:1,followThrough:.26*(1-t),cooldown:1.12-.26*t}));
      play('回到追赶',.75,t=>({walking:true,cooldown:.86-.75*t}));
      play('暴走起身',1.2,t=>({rage:true,rise:1.2*(1-t)}));
      play('重扑蓄力',1,t=>({rage:true,attack:'heavy',toolAction:'sweep',windup:1-t,windupTotal:1,toolProgress:t}));
      play('重扑',.38,t=>({rage:true,attack:'heavy',toolAction:'sweep',toolProgress:1,rush:.38*(1-t)}));
      play('硬直',.5,t=>({stun:.5*(1-t)}));
      play('重新起跑',.6,()=>({walking:true}));
    }
  });
}

test('浪头从奔跑切到左右侧拖木、推石时耙柄贴合持握爪',()=>{
  for(const side of [1,-1]){
    const play=rehearsal('river','rake',60);
    play('跑向桥头',.6,()=>({walking:true}));
    for(const action of ['drag','push']){
      const obstacle={type:action==='drag'?'log':'rock'};
      const road={side,bridge:side===1?'U':'S'};
      play(action,3.4,t=>({toolAction:action,toolProgress:t,walking:true,drag:road,
        plan:{kind:'intercept',road,obstacle}}),action==='drag'?(side===1?'L':'R'):null,.5);
      play('离开路肩',.85,()=>({walking:true}),null,.5);
    }
  }
});

test('三种滚石随轮廓落地，中央耙齿沿真实石面推行',()=>{
  const ray=new Raycaster(new Vector3(),new Vector3(0,-1,0));
  for(const bridge of ['U','M','S']){
    const side=bridge==='S'?-1:1,road={bridge,side};
    const w={type:'rock',x:96,y:64,radius:.81,bridge};
    const {mesh,place}=rollingStone(w);
    const bear=guardian('river',asset);
    const b={tool:'rake',toolAction:'push',drag:road,plan:{kind:'intercept',road,obstacle:w}};
    const p=mesh.geometry.attributes.position;
    for(let i=0;i<=102;i++){
      b.toolProgress=i/102;
      w.y=64-side*7*b.toolProgress;
      w.roll=(w.y-64)/w.radius;
      const target=place(0);
      mesh.updateMatrixWorld(true);
      let bottom=Infinity;
      for(let j=0;j<p.count;j++){
        const y=p.getY(j)*Math.cos(w.roll)-p.getZ(j)*Math.sin(w.roll);
        bottom=Math.min(bottom,y+mesh.position.y);
      }
      assert.ok(bottom>=-.025&&bottom<=0,bridge+' 石底离地 '+bottom);
      bear.position.set(0,0,w.y-64+side*1.82);
      bear.rotation.y=side===1?Math.PI:0;
      bear.userData.animate(1/30,b,target);
      if(b.toolProgress<.08)continue; // Allow the upper paw to settle first.
      const rake=bear.getObjectByName('FieldTool_rake');
      const tip=rake.localToWorld(new Vector3(0,1.52,.495));
      ray.ray.origin.copy(tip);ray.ray.origin.y+=1;
      const hit=ray.intersectObject(mesh)[0];
      assert.ok(hit&&Math.abs(hit.point.y-tip.y-.01)<.003,bridge+' 中齿脱离石面或过深 @ '+i);
    }
  }
});

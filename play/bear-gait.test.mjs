import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {Texture,Vector3} from './vendor/three.module.min.js';
import {guardian} from './render/actors/bears.js';
import {createPursuit} from '../packages/simulation/pursuit.ts';
import {bearProfiles} from '../packages/gameplay/bear-gait.ts';

const {bears}=JSON.parse(readFileSync(new URL('../design/layout.json',import.meta.url)));
const bytes=readFileSync(new URL('../assets/bears/ranger.glb',import.meta.url));
const loader=new GLTFLoader().register(()=>({name:'TestCoat',loadTexture:async()=>new Texture()}));
const asset=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');

// Run the production pursuit and skinned actor together on a straight lane.
// The target keeps a constant lead to avoid switching from chase to attack.
function lane(def,mode,hz){
  const b={...def},s={x:b.x+15,y:b.y,yaw:0,bears:[b],trees:[],drops:[],trips:0};
  let blocked=false;
  const p=createPursuit(s,()=>blocked,()=>{},()=>{},()=>false);
  if(mode==='巡游')b.patrolGoal={x:b.x+10,y:b.y};
  else if(mode==='转场')Object.assign(b,{post:{x:b.x+15,y:b.y},legs:2});
  else Object.assign(b,{chasing:true,rest:6,sprint:mode==='冲刺'?6:0});
  const actor=guardian(b.kind,asset);
  const left=actor.getObjectByName('FrontPaw_L'),right=actor.getObjectByName('FrontPaw_R');
  assert.ok(left.isBone&&right.isBone);
  const paw=new Vector3(),dt=1/hz;
  function frame(){
    s.x=b.x+15;
    p.tick(dt);
    actor.position.set(b.x,0,b.y);
    actor.rotation.y=Math.PI/2-b.yaw;
    actor.userData.animate(dt,b);
    const l=left.getWorldPosition(paw).y,r=right.getWorldPosition(paw).y;
    return l-r;
  }
  return {b,frame,actor,block:()=>{blocked=true}};
}

for(const [mode,pace,min,max] of [
  ['巡游',1.65,.6,.95],['转场',2.4,.9,1.15],['追赶',null,1.6,2.2],['冲刺',10.5,2,2.4],
]){
  test(mode+'的实际爪步与位移同步，四只熊在不同帧率下保持同一步频',()=>{
    for(const def of bears){
      let reference;
      for(const hz of [20,60]){
        const {b,frame}=lane(def,mode,hz);
        const where=def.name+' '+mode+' @ '+hz;
        const speed=pace??bearProfiles[b.kind].speed;
        assert.equal(b.gait,0,where);
        let meters=0,lastSide=0,lastPhase=0,changes=0;
        for(let i=0;i<4*hz;i++){
          const before=b.gait;
          const lift=frame();
          meters+=(b.gait-before)*b.stride;
          const phase=b.gait%1;
          if(phase>.06&&phase<.2)assert.ok(lift<-.04,where+' 左爪支撑');
          if(phase>.56&&phase<.7)assert.ok(lift>.04,where+' 右爪支撑');
          // The actual left and right wrists must exchange height once
          // per half-cycle, even if a mixer accidentally runs on its own.
          const side=lift>.045?1:lift<-.045?-1:0;
          if(!side||side===lastSide)continue;
          if(lastSide){
            // The first sample starts partway through a planted step.
            if(changes)assert.ok(Math.abs(b.gait-lastPhase-.5)<.16,where+' 左右交替时机');
            changes++;
          }
          lastSide=side;
          lastPhase=b.gait;
        }
        assert.ok(Math.abs(b.x-def.x-4*speed)<1e-6,where+' 移动速度');
        assert.ok(Math.abs(meters-(b.x-def.x))<1e-5,where+' 步幅与位移');
        assert.ok(b.gait/4>=min-1e-6&&b.gait/4<=max+1e-6,where+' 每秒 '+b.gait/4+' 周期');
        assert.ok(changes>=Math.floor(2*b.gait)-1,where+' 前爪未完整交替');
        if(reference!=null)assert.ok(Math.abs(b.gait-reference)<1e-5,where+' 帧率影响步频');
        reference=b.gait;
      }
    }
  });
}

test('前后爪承重时钉在地面上，追赶和冲刺加大步幅也不滑步',()=>{
  for(const def of bears)for(const mode of ['巡游','追赶','冲刺']){
    const {b,frame,actor}=lane(def,mode,120);
    const feet=[['FrontPaw_L',0],['FrontPaw_R',.5],['HindPaw_L',.4375],['HindPaw_R',.9375]]
      .map(([name,phase])=>({paw:actor.getObjectByName(name),phase,samples:0}));
    const position=new Vector3();
    for(let i=0;i<240;i++){
      frame();
      for(const foot of feet){
        // Sample only the loaded middle of the first stance, leaving
        // touchdown and toe-off free to vary with speed and shoulder size.
        const age=b.gait-foot.phase;
        if(age<.04||age>.13)continue;
        foot.paw.getWorldPosition(position);
        foot.start??=position.clone();
        assert.ok(position.distanceTo(foot.start)<.01,def.name+' '+mode+' '+foot.paw.name);
        foot.samples++;
      }
    }
    assert.ok(feet.every(foot=>foot.samples>=4),def.name+' '+mode+' 缺少着地采样');
  }
});

test('追赶中被挡住时不原地跑，停步后步态相位与双爪高度保持稳定',()=>{
  for(const def of bears){
    const {b,frame,block}=lane(def,'追赶',60);
    for(let i=0;i<45;i++)frame();
    const {x,y,gait}=b;
    assert.ok(gait>0);
    block();
    const lifts=[];
    for(let i=0;i<90;i++){
      const lift=frame();
      if(i>=15)lifts.push(lift);
    }
    assert.deepEqual([b.x,b.y,b.gait],[x,y,gait],def.name);
    assert.equal(b.walking,false,def.name);
    assert.ok(Math.max(...lifts)-Math.min(...lifts)<.02,def.name+' 受阻后前爪还在踏步');
  }
});

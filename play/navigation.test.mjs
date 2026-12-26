import test from 'node:test';
import assert from 'node:assert/strict';
import {bearing} from './ui/guidance.ts';
import {objective,needsIntro} from '../packages/gameplay/guidance.ts';
import {cameraFollow,cameraZoom,jumpView,trickLift,clearSlope,fallCamera,wakeCamera} from './render/follow-camera.ts';
import {wakeTiming} from '../packages/gameplay/defeat.ts';
import {gameCamera} from './render/game-camera.ts';
import {Scene,Vector3,PerspectiveCamera} from './vendor/three.module.min.js';
import {groundGuide} from './render/guides/ground-guide.ts';
import {cabinMirror,mirrorEntrance} from '../packages/gameplay/cabin-mirror.ts';
import {surface} from '../packages/gameplay/travel.ts';
import {createSim} from '../packages/simulation/sim.ts';
import {loadValleyLayout} from './test-layout.mjs';

const layout=await loadValleyLayout();
test('边缘标记随镜头转向，前右后左对应四边，横屏避开两侧触控键',()=>{
  for(const [w,h,touch] of [[1280,720,false],[844,390,true],[640,320,true]]){
    for(const [i,edge] of ['top','right','bottom','left'].entries()){
      assert.equal(bearing(50,0,-i*Math.PI/2,w,h,touch).edge,edge);
    }
    for(let i=0;i<360;i++){
      const {x,y}=bearing(20,-10,i*Math.PI/180,w,h,touch);
      assert.ok(x>=28&&x<w-28&&y>=28&&y<h-28);
      if(touch&&y>h-142)assert.ok(x>145&&x<=w-198);
    }
  }
});

test('自动地面虚线目标不因靠近其他树或镜头转向跳动',()=>{
  const {state:s,step}=createSim(layout);
  step(.02);
  const {x,y,key}=s.target;
  const tree=s.trees.find(t=>Math.hypot(t.x-x,t.y-y)>12&&t.x<70&&t.y<65);
  Object.assign(s,{x:tree.x-1,y:tree.y,yaw:0});
  step(.05);
  assert.equal(s.target.key,key);
  assert.deepEqual([s.target.x,s.target.y],[x,y]);
  step(.05,{look:Math.PI});
  assert.equal(s.target.x,x);
});

test('首趟交货即收起虚线，切换工具铺目标、坐缆车和紧急回家都不恢复',()=>{
  const {state:s,step,canWalk}=createSim(layout);
  const scene=new Scene(),draw=groundGuide(scene,layout,canWalk,()=>0,{matches:false});
  const visible=state=>{
    draw(state,.05);
    return scene.getObjectByName('GroundGuide').visible;
  };
  step(.05);
  assert.ok(visible(s));
  Object.assign(s,layout.nodes.T,{carrying:{kind:'maple',basePrice:36}});
  step(.05);
  assert.equal(s.tradeAction,'交货');
  step(.05,{trade:true});
  step(.05);
  assert.equal(s.trips,1);
  assert.ok(!s.tutorial&&!s.hasRiddenLift);
  assert.ok(s.target.scissors&&!visible(s));
  assert.match(s.hint,/去工具铺/);
  assert.doesNotMatch(s.hint,/虚线/);
  Object.assign(s,layout.nodes.O);
  step(.05,{trade:true});
  assert.ok(s.rideHome&&!visible(s));
  for(let i=0;i<100;i++)step(.1);
  assert.ok(!s.rideHome&&s.target);
  assert.ok(!visible(s));
  for(const touch of [false,true])assert.equal(objective(s,touch),undefined);
  step(.05,{reset:true});
  assert.ok(s.target&&!visible(s));
  const next=createSim(layout);
  assert.ok(visible(next.step(.05)));
});

test('普通和重玩入口每局都可从镜前开始教学，跳过只影响当前局',()=>{
  for(const profile of ['','#new-game']){
    const {state:s,step}=createSim({...layout,tutorial:needsIntro(profile,null)});
    Object.assign(s,mirrorEntrance(cabinMirror(layout)));
    step(0);
    assert.ok(s.atMirror&&s.tradeAction==='换装');
    assert.deepEqual(objective(s,false),[1,'走出木屋','移动鼠标转身，按 W 沿虚线出门']);
    assert.match(objective(s,true)[2],/右侧滑动转身/);
    s.tutorial=false;
    assert.equal(objective(s,false),undefined);
    assert.ok(needsIntro(profile,null));
  }
});

test('全进度和场景试玩跳过教学',()=>{
  assert.ok(!needsIntro('#full-progress',null));
  assert.ok(!needsIntro('',{}));
  for(const options of [{fullProgress:true},{tutorial:false}]){
    const {state:s,step}=createSim({...layout,...options});
    for(let i=0;i<21;i++)step(.1,{forward:1});
    assert.equal(s.tryAttack,false);
    assert.equal(objective(s,false),undefined);
    step(.05);
    assert.ok(s.target);
  }
});

test('首趟只保留一个地面虚线目标，出招不断档，交货后停止教学',()=>{
  const {state:s,step}=createSim(layout);
  assert.equal(objective(s,false)[1],'走出木屋');
  Object.assign(s.bears[0],{heartStage:3,heartTime:1.1});
  assert.equal(objective(s,false)[1],'走出木屋');
  s.bears[0].heartTime=0;
  assert.equal(objective(s,false)[1],'走出木屋');
  for(let i=0;i<21;i++)step(.1,{forward:1});
  assert.match(objective(s,false)[2],/按 1 攻击/);
  assert.match(objective(s,true)[2],/点「顶开」/);
  step(.05,{attack:1});
  assert.equal(s.repelSkill,1);
  assert.equal(s.tryAttack,false);
  assert.equal(objective(s,false)[1],'砍倒第一棵树');
  for(let i=0;i<8;i++)step(.1);
  assert.match(objective(s,false)[2],/地面虚线/);
  assert.match(objective(s,true)[2],/地面虚线/);
  step(.05);
  assert.deepEqual(objective(s,false),[1,'砍倒第一棵树','跟着地面虚线靠近树干']);
  Object.assign(s,{target:{stage:2},woodAction:'抬起'});
  assert.deepEqual(objective(s,false),[2,'扛起原木','按右键抬起']);
  Object.assign(s,{carrying:{},boardAction:'上板',target:{stage:3}});
  assert.match(objective(s,false)[2],/F/);
  Object.assign(s,{tradeAction:'交货',target:{stage:4}});
  assert.match(objective(s,false)[2],/E/);
  s.trips=1;
  assert.ok(!objective(s,false));
});

test('出门试招不倒计时，回家再出门不重复',()=>{
  const {state:s,step}=createSim(layout);
  const exit=()=>{for(let i=0;i<21;i++)step(.1,{forward:1})};
  exit();
  assert.ok(s.tryAttack);
  for(let i=0;i<150;i++)step(.1);
  assert.match(objective(s,false)[2],/按 1 攻击/);
  step(.05);
  assert.ok(s.tryAttack);
  step(.05,{reset:true});
  exit();
  assert.equal(s.tryAttack,false);
  assert.equal(objective(s,false),undefined);
});

test('还没出门就倒地也会结束教学，复活后保留按键操作',()=>{
  const {state:s,caught,step}=createSim(layout);
  assert.ok(objective(s,false));
  caught(s.bears[0]);
  for(let i=0;i<34;i++)step(.1);
  assert.equal(s.hp,100);
  assert.equal(s.defeat,null);
  for(let i=0;i<21;i++)step(.1,{forward:1});
  assert.equal(s.tryAttack,false);
  assert.equal(objective(s,false),undefined);
  step(.05,{attack:1});
  assert.equal(s.repelSkill,1);
});

test('第一人称按 1、上板、碰树、跳跃、下板后仍保留视角和板的位置',()=>{
  const {state:s,step}=createSim({trees:[{x:39,y:96,kind:'birch',scale:1}]});
  Object.assign(s,{x:33.5,y:96,yaw:0,pitch:-.21});
  step(.05,{camera:true});
  assert.equal(s.thirdPerson,false);
  step(.05,{attack:true});
  assert.ok(s.repelTime>0);
  for(let i=0;i<17;i++)step(.05);
  step(.05,{board:true});
  assert.equal(s.pitch,-.21);
  for(let i=0;i<72;i++){
    step(.05,{forward:1,run:true,jump:i===30});
    assert.ok(s.skating&&!s.thirdPerson);
  }
  assert.ok(s.x<39&&s.blocked>.5);
  step(.05,{board:true});
  assert.ok(!s.skating&&!s.thirdPerson);
  assert.ok(Math.abs(s.skateboard.x-39)<1.5);
});

test('倒地时从正面跟到上方，原脸和叉眼都在画面中，联机等候时让出救援视角',()=>{
  for(const aspect of [16/9,.46]){
    for(const yaw of [0,1.17,-2.4]){
      const c=Math.cos(yaw),v=Math.sin(yaw);
      const s={x:96,y:64,yaw,viewYaw:-1.86,defeat:{elapsed:0,multiplayer:false}};
      const p=new Vector3(),aim=new Vector3(),face=new Vector3();
      for(const [elapsed,back,height] of [[.20,.21,1.37],[.36,.76,1.18],[.52,1.34,.59],[.86,1.39,.55],[1.1,1.39,.55]]){
        s.defeat.elapsed=elapsed;
        fallCamera(s,p,aim,aspect,0,0,false);
        face.set(-back*c,height,-back*v);
        const view=aim.clone().sub(p),toFace=face.clone().sub(p);
        assert.ok(view.angleTo(toFace)<.2,'面部保持在镜头中央');
        assert.ok(p.y>height&&p.x*c+p.z*v>-back,'始终从上方朝向正脸');
      }
      const wide=p.set(3,2,1).clone();
      Object.assign(s.defeat,{multiplayer:true,elapsed:2});
      fallCamera(s,p,aim,aspect,0,0,false);
      assert.deepEqual(p,wide);
    }
  }
});

test('下床镜头先看清正脸，沿床沿绕到背后，恢复走动时不跳帧、不穿过身体',()=>{
  for(const [fps,aspect,zoom,forward,reduced] of [[60,16/9,1,1,false],[30,.46,1.85,0,false],[60,1,.52,1,true]]){
    const {state:s,caught,step}=createSim(layout);
    const frame=wakeCamera(),p=new Vector3(),aim=new Vector3(),previous=new Vector3();
    const dt=1/fps;
    let lastAngle,closeUp=false,front=false,side=false,free=false;
    caught(s.bears[0]);
    for(let i=0;i<4*fps;i++){
      step(dt,{forward});
      if(!s.hp)continue;
      const x=s.x-96,z=s.y-64,heading=s.yaw+s.viewYaw,c=Math.cos(heading),v=Math.sin(heading);
      p.set(x-3.35*c*zoom,1+s.air+2*zoom,z-3.35*v*zoom);
      aim.set(x+1.6*c*zoom,1+s.air+.21*zoom,z+1.6*v*zoom);
      const awake=s.defeat?.wake;
      frame(s,dt,p,aim,aspect,0,reduced);
      const angle=Math.atan2(p.z-aim.z,p.x-aim.x);
      if(lastAngle!=null){
        const turn=Math.atan2(Math.sin(angle-lastAngle),Math.cos(angle-lastAngle));
        assert.ok(turn>=-1e-6&&turn<3.4*dt,'绕行中方向连续');
        assert.ok(p.distanceTo(previous)<18*dt,'接管镜头时不瞬移');
      }
      if(awake<wakeTiming.push+.02&&awake!=null&&!reduced){
        // The lens is initially above the pillow, almost over the feet.
        const distance=p.distanceTo(aim);
        assert.ok(distance>1,'特写镜头与面部保持距离');
        if(awake>.3&&awake<.75&&distance<1.7)closeUp=true;
      }else assert.ok(Math.hypot(p.x-x,p.z-z)>1.5,'下床时镜头保持在角色身外');
      if(Math.abs(awake-wakeTiming.seated)<.06&&Math.cos(angle-heading)>.7)front=true;
      if(awake>wakeTiming.push&&Math.abs(Math.cos(angle-heading))<.2)side=true;
      if(!s.defeat&&!free){
        assert.ok(Math.cos(angle-heading)<-.55,'恢复操作时已绕过侧面');
        free=true;
      }
      previous.copy(p);lastAngle=angle;
    }
    assert.ok((reduced||closeUp)&&front&&side&&free);
    assert.ok(Math.abs(Math.cos(lastAngle-s.yaw-s.viewYaw)+1)<1e-8);
    assert.ok(Math.abs(Math.hypot(p.x-s.x+96,p.z-s.y+64)-3.35*zoom)<1e-8);
  }
});

test('正后方居中跟随，转身、横移、上下板和追逐时始终对齐角色中线',()=>{
  const camera=cameraFollow(),s={thirdPerson:true,skating:false,trees:[]};
  function frame(x,z,yaw){
    const c=Math.cos(yaw),v=Math.sin(yaw);
    const p={x:x-3.35*c,y:3,z:z-3.35*v},aim={x:x+1.6*c,y:1.21,z:z+1.6*v};
    camera(s,1/60,p,aim,x,0,z,c,v,1.68);
    const side=(p.z-z)*c-(p.x-x)*v;
    assert.ok(Math.abs(side)<1e-8);
    assert.ok(Math.abs((aim.z-z)*c-(aim.x-x)*v-side)<1e-8);
    return {side,back:(x-p.x)*c+(z-p.z)*v};
  }
  frame(0,0,0);
  s.skating=true;
  const step=frame(1,1,0);
  assert.ok(step.back>3.35&&step.back<=3.83);
  for(let i=1;i<=60;i++)frame(1,1,i*Math.PI/60);
  s.skating=false;
  for(let i=0;i<=60;i++)frame(1.5,.4,Math.PI+i*.03);
  s.chase=true;
  for(let i=1;i<=60;i++)frame(1.5,.4+i*.1,0);
  assert.ok(Math.abs(frame(1.5,6.4,0).back-3.35)<.01);
});

test('按住 W 拖到正脸时保持原路线，放开鼠标后先停留再缓慢回正',()=>{
  for(const dt of [1/30,1/60]){
    const {state:s,step}=createSim({});
    Object.assign(s,{x:120,y:90,yaw:0});
    step(dt,{forward:1});
    step(dt,{forward:1,look:Math.PI,orbiting:true});
    for(let i=0;i<2/dt;i++)step(dt,{forward:1});
    assert.ok(s.x>125&&Math.abs(s.y-90)<.01&&Math.abs(s.viewYaw)>3.1);
    for(let i=0;i<.7/dt;i++)step(dt);
    assert.ok(Math.abs(s.viewYaw)>.8&&Math.abs(s.viewYaw)<2);
    for(let i=0;i<3/dt;i++)step(dt);
    assert.ok(Math.abs(s.viewYaw)<.01);
    step(dt,{right:1});
    assert.ok(Math.abs(s.yaw-Math.PI/2)<.01&&Math.abs(s.viewYaw+Math.PI/2)<.01);
  }
});

test('镜头遇到前方树干不缩臂，侧向构图平滑过渡，后方遮挡解除时缓慢回位',()=>{
  const camera=cameraFollow(),s={x:96,y:64,thirdPerson:true,skating:false,trees:[{x:97,y:64}]};
  function frame(side){
    const p={x:-3,y:2.5,z:side},aim={x:2,y:1.4,z:0};
    camera(s,1/60,p,aim,0,0,0,1,0,1.5);
    return p;
  }
  assert.equal(frame(1.35).x,-3);
  s.skating=true;
  assert.ok(frame(-1.55).z>.6);
  for(let i=0;i<80;i++)frame(-1.55);
  s.trees[0]={x:94.5,y:63.2};
  for(let i=0;i<20;i++)frame(-1.55);
  const before=frame(-1.55).x;
  assert.ok(before>-1.5);
  s.trees[0].cut=true;
  assert.ok(Math.abs(frame(-1.55).x-before)<.32);
});

test('滚轮分开记住步行、开车和第一人称的缩放，特殊镜头恢复原视野',()=>{
  const lens={fov:70,updateProjectionMatrix(){}},zoom=cameraZoom(lens);
  const walk=zoom(.05,true,false,0,-.3,true);
  assert.ok(walk>0&&walk<1);
  assert.equal(zoom(.05,true,true,4,0,true),1);
  const drive=zoom(.05,true,true,4,1,true);
  assert.ok(drive>1&&drive<2);
  assert.equal(zoom(.05,true,true,4,-1,false),1);
  assert.equal(zoom(.05,true,true,4,0,true),drive);
  assert.equal(zoom(.05,true,false,0,0,true),walk);
  const close=zoom(.05,true,true,4,-10,true);
  const trailer=zoom(.05,true,true,6,0,true);
  assert.ok(trailer>close&&zoom(.05,true,true,6,.1,true)>trailer);
  zoom(.05,false,false,0,-1,true);
  assert.ok(lens.fov<70&&lens.fov>40);
  zoom(.05,false,false,0,1,false);
  assert.equal(lens.fov,70);
  zoom(.05,false,true,5,1,true);
  assert.ok(lens.fov>70&&lens.fov<90);
  zoom(.05,true,true,5,0,true);
  assert.equal(lens.fov,70);
});

test('工具铺前从坡顶到谷底，近景和远景都能越过坡面看到车身',()=>{
  const ground=(x,y)=>surface(layout,x,y);
  for(const scale of [.33,1,1.85]){
    for(let x=312;x>=294;x-=.5){
      const y=ground(x,60);
      const p={x:12.6*scale,y:y+1.25+7.91*scale,z:0};
      const distance=Math.hypot(p.x,p.y-y);
      clearSlope(p,0,y,0,x,60,ground);
      assert.ok(Math.abs(distance-Math.hypot(p.x,p.y-y))<1e-6);
      assert.ok(p.x>0&&p.z===0);
      for(let i=1;i<=50;i++){
        const t=i/50;
        assert.ok(y+.3+(p.y-y-.3)*t>ground(x+p.x*t,60),'车身被坡挡住 '+x);
      }
    }
  }
});

test('从高处滑板起跳到落地前保持跟随视角，翻板缓冲只取跳高，不计屋顶高度',()=>{
  const {state:s,step}=createSim(layout);
  Object.assign(s,{x:39,y:84,air:6.685,onRock:true,skating:true,skateYaw:Math.PI/2,
    yaw:Math.PI/2,skateSpeed:9,pitch:.23,truck:{x:39,y:84,ride:5,yaw:0,speed:0,tailgate:0}});
  assert.ok(jumpView(s));
  let peak=0;
  for(let i=0;i<120;i++){
    step(1/60,{jump:i===0,forward:1,run:true});
    if(!s.air)break;
    assert.ok(jumpView(s));
    assert.equal(s.pitch,.23);
    peak=Math.max(peak,trickLift(s));
    if(s.vertical< -10)assert.equal(trickLift(s),0);
  }
  assert.ok(peak>.65&&peak<.72);
  assert.ok(s.y>90&&!s.air&&!jumpView(s));
});

test('木屋镜面前的拍照镜头保持朝向，退出拍照恢复横屏视野，镜头不写回人物状态',()=>{
  const sim=createSim(layout);
  try{
    const mirror=cabinMirror(layout),cabin=layout.buildings_minxy_maxxy.cabin;
    const s=Object.freeze({...sim.state,...mirrorEntrance(mirror),thirdPerson:true});
    const g=(x,y)=>surface(layout,x,y);
    const stage={inside:cabin,z:g(s.x,s.y),aboveRoof:false,bob:0,fall:0,lunge:0,settle:0,special:null};
    for(const aspect of [1280/720,844/390]){
      const lens=new PerspectiveCamera(70,aspect,.04,620);
      const camera=gameCamera(lens,layout,g,mirror,{matches:false},Object.values(s.displayBeds));
      const normal=camera.frame(s,1/60,{reset:true},stage);
      const position=lens.position.clone();
      assert.ok(position.z>mirror.y-64+.21);
      const photo=camera.frame(s,1/60,{photo:true,fov:40},stage);
      assert.ok(lens.zoom>1);
      assert.ok(Math.abs(photo-normal)<1e-8);
      camera.frame(s,1/60,{reset:true},stage);
      assert.equal(lens.zoom,1);
      assert.ok(lens.position.distanceTo(position)<1e-8);
    }
  }finally{sim.physics.reset()}
});

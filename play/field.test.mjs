import test from "node:test";
import assert from "node:assert/strict";
import {loadValleyLayout} from "./test-layout.mjs";
import {createSim} from "./sim.js";
import {favors} from "./discovery.js";
const layout=await loadValleyLayout();
const log={basePrice:10,integrity:100,kind:"birch"};

test("林地按可通行格验收到最近奇遇的距离，山路含停车点验收连续空段",t=>{
  const {canWalk}=createSim(layout);
  const width=layout.width,at=(x,y)=>x+y*width;
  const dist=new Float32Array(width*layout.height).fill(Infinity);
  const queue=[];
  for(const p of layout.encounters){
    assert.ok(canWalk(p.x,p.y),JSON.stringify(p));
    const cell=at(p.x,p.y);
    dist[cell]=0;queue.push(cell);
  }
  for(let i=0;i<queue.length;i++){
    const cell=queue[i],x=cell%width,y=Math.floor(cell/width);
    for(const dx of [-1,0,1])for(const dy of [-1,0,1]){
      const next=at(x+dx,y+dy),cost=dist[cell]+(dx&&dy?1.415:1);
      if(dist[next]<=cost+.001||!canWalk(x+dx,y+dy)||!canWalk(x+dx*.5,y+dy*.5))continue;
      if(dx&&dy&&(!canWalk(x+dx,y)||!canWalk(x,y+dy)))continue;
      dist[next]=cost;queue.push(next);
    }
  }
  const inside=(x,y,polygon)=>polygon.reduce((inArea,[u,v],i)=>{
    const [a,b]=polygon[(i+1)%polygon.length];
    return ((b>y)!==(v>y)&&x<(a-u)*(y-v)/(b-v)+u)?!inArea:inArea;
  },false);
  let far=0,point,n=0,outdoor=0;
  const polys=[layout.forest_polygon,layout.forest.south_polygon,...layout.forest.foothills];
  for(let y=1;y<layout.height;y++)for(let x=1;x<layout.width;x++){
    if(!canWalk(x,y))continue;
    const indoors=Object.values(layout.buildings_minxy_maxxy).some(([a,b,c,d])=>x>=a&&x<=c&&y>=b&&y<=d);
    if(!indoors&&Number.isFinite(dist[at(x,y)]))outdoor=Math.max(outdoor,dist[at(x,y)]);
    if(!polys.some(p=>inside(x,y,p)))continue;
    if(!Number.isFinite(dist[at(x,y)]))continue; // isolated floor samples inside scenery
    n++;
    if(dist[at(x,y)]>far){far=dist[at(x,y)];point=[x,y]}
  }
  t.diagnostic(n+" 个可达林地格，最远 "+point+"，距离 "+far.toFixed(1)+"m");
  t.diagnostic("全图室外可达地面最远 "+outdoor.toFixed(1)+"m");
  assert.ok(outdoor<=38);
  assert.ok(n>22000);
  assert.ok(far/3.8<=10);
});

test("四种散落补给品各给不同效果，重复靠近不刷奖励，四印换一张券",()=>{
  const {step,state:s}=createSim(layout);
  for(const [kind,gift] of Object.entries(favors)){
    const p=s.encounters.find(p=>p.kind===kind);
    Object.assign(s,{x:p.x,y:p.y});
    step(.01);assert.equal(s[gift.stat],gift.duration);
    step(.1);assert.ok(s[gift.stat]<=gift.duration&&p.cooldown<75);
  }
  assert.equal(s.tickets,1);assert.equal(s.stamps.size,0);
});

test("步行开局默认第三人称，拿图冻结主动操作，收图、换视角和一次性教学互不冲突",()=>{
  const {step,state:s}=createSim(layout);
  assert.ok(!s.skating&&s.thirdPerson&&!s.carrying&&s.skateboard);
  assert.match(s.hint,/W A S D.*走出木屋/);
  for(let i=0;i<10;i++)step(.1,{forward:1});
  assert.match(s.hint,/T .*光柱/);
  step(.05,{locate:true});assert.ok(s.beacon);assert.match(s.hint,/Shift/);
  step(.1,{forward:1,run:true});assert.match(s.hint,/空格/);
  step(.1,{jump:true});assert.match(s.hint,/纸图/);
  step(.1,{map:true});const x=s.x;
  step(.12,{forward:1,camera:true,strike:true,reset:true});
  assert.equal(s.x,x);assert.ok(s.mapOpen&&s.thirdPerson&&!s.swing);
  step(.05,{map:true});assert.doesNotMatch(s.hint,/光柱/);
  step(.05,{camera:true,locate:true});assert.ok(!s.thirdPerson&&s.beacon);
  step(.05,{reset:true});assert.equal(s.hint,"");
  assert.ok(s.thirdPerson&&!s.skating&&!s.truck);
});

test("步行切换到驾驶时自动进入第三人称，仍能切回第一人称",()=>{
  const {step,state:s}=createSim({...layout,loanTruck:true});
  assert.ok(!s.thirdPerson&&!s.skating&&!s.skateboard);
  Object.assign(s,{x:39,y:82});
  step(.05,{board:true});assert.ok(s.thirdPerson&&s.driving);
  step(.05,{camera:true});assert.ok(!s.thirdPerson&&s.driving);
});

test("扛木时不能顶熊，G 放木后可立即用初始牛仔裤 Q 顶开熊，X 方向闪避有冷却",()=>{
  const {step,state:s}=createSim(layout);
  Object.assign(s,{x:84,y:70,yaw:0,carrying:{...log}});
  const bear=s.bears[0];
  Object.assign(bear,{visible:true,chasing:true,x:86.5,y:70,windup:.8});
  step(.05,{attack:true});assert.ok(s.hint.includes("G")&&!bear.stun);
  step(.05,{drop:true});assert.equal(s.drops.length,1);
  step(.05,{strike:true});assert.ok(!bear.stun&&!s.carrying);
  step(.05,{attack:true});
  for(let i=0;i<11;i++)step(.05);
  assert.ok(bear.stun&&bear.x>87&&s.jeans===1);
  step(.05,{dodge:true,right:-1});assert.ok(s.y<69.5&&s.dodge>0);
  for(let i=0;i<6;i++)step(.05);
  step(.05,{dodge:true});assert.equal(s.dodge,0);
  assert.ok(s.dodgeReady>0&&s.hp===3);
});

test("相同油门同车巡航一致，实际坑洼高速损货，慢行或换平稳一侧可保护木材",()=>{
  const across=(x,speed,load)=>{
    const {state:s,step}=createSim({...layout,loanTruck:true,bears:[]});
    Object.assign(s,{x,y:86,driving:true,engineAlert:true,cargo:Array.from({length:load},()=>({...log}))});
    Object.assign(s.truck,{x,y:86,yaw:Math.PI/2,speed});
    for(let i=0;i<190&&s.y<107;i++){
      step(.04,{forward:speed/13});
      assert.ok(Math.abs(s.truck.speed-speed)<.001,"unexpected speed at "+s.x+","+s.y);
    }
    assert.ok(s.y>=107);return s.cargo[0]?.integrity??0;
  };
  assert.ok(across(243,13,1)<100);
  assert.equal(across(243,4,1),100);
  assert.equal(across(237,13,3),100);
  assert.equal(across(237,13,0),0);
});

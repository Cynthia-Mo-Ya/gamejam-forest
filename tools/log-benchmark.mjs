// npm run bench:logs. Replay the exact same Rapier poses over two localhost
// connections. Only count routine owner-to-room log JSON, excluding setup.
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {decodeBatch} from '../packages/protocol/world-wire.ts';
import {startGameServer} from '../server/lan-server.mjs';
import {saveBenchmark} from './benchmark-report.mjs';
import {createSim} from '../packages/simulation/sim.js';
import {createLanNet} from '../play/net.js';
import {preloadSemi} from '../play/test-cargo.mjs';
import layout from '../design/layout.json' with {type:'json'};

const truck={ride:6,x:39,y:85,yaw:0,speed:0,tailgate:0};
function record(){
  const sim=createSim({...layout,tutorial:false}),s=sim.state;
  Object.assign(s,{x:39,y:85,yaw:0,driving:true,truck:{...truck}});
  const runs=[];
  try{
    preloadSemi(sim);
    for(let i=0;i<120;i++)sim.physics.tick(1/60);
    for(const speed of [0,3]){
      const frames=[];
      for(let i=0;i<120;i++){
        s.truck.speed=speed;
        s.x=s.truck.x+=speed/60;
        sim.physics.tick(1/60);
        if(i%3!==2)continue;
        assert.equal(s.cargo.length,21);
        frames.push({x:s.x,logs:s.cargo.map(({x,y,height,rotation,loose})=>
          ({x,y,height,rotation:[...rotation],loose}))});
      }
      runs.push({speed,frames});
    }
    return runs;
  }finally{sim.physics.reset()}
}

async function until(condition,label){
  const start=performance.now();
  while(!condition()){
    assert.ok(performance.now()-start<6000,label);
    await wait(5);
  }
}
function matches(log,pose){
  return pose&&['x','y','height'].every(k=>Math.abs(log[k]-pose[k])<=.000501)&&
    log.rotation.every((v,i)=>Math.abs(v-pose.rotation[i])<=.000051);
}
async function replay(runs,logBatch,compact=false){
  const server=await startGameServer({scriptedClients:true,host:'127.0.0.1',port:0,quiet:true,development:true});
  const opts={wsUrl:`ws://127.0.0.1:${server.port}/ws`,room:'运木',logBatch,compact};
  const sim=createSim({...layout,tutorial:false}),s=sim.state,observer=createSim(layout);
  let hooks,meter;
  const net=createLanNet({...sim,setNet(h){hooks=h;sim.setNet(h)}}),peer=createLanNet(observer);
  const Socket=globalThis.WebSocket;
  const sent=new Map(),rows=[];
  globalThis.WebSocket=class extends Socket{
    send(raw){
      if(meter){
        const data=JSON.parse(raw);
        const msg=data.type==='log_batch'&&data.wire?decodeBatch(data):data;
        if(msg.type==='log_batch'||msg.type==='log_drop'){
          meter.消息++;
          meter.字节+=Buffer.byteLength(raw);
          for(const pose of msg.logs??[msg]){sent.set(pose.logId,pose);meter.原木样本++}
        }
      }
      super.send(raw);
    }
  };
  try{
    await net.connect({...opts,name:'车主',mode:'create'});
    await peer.connect({...opts,name:'观察员',mode:'join'});
    // Acquire real room IDs and ownership before replaying the solver trace.
    s.axe=1;
    for(const tree of s.trees.filter(t=>t.kind==='birch').slice(0,21)){
      Object.assign(s,{x:tree.x-1,y:tree.y});
      net.devChange('tree',1,tree.index);
      hooks.onTreeHit(tree.index);
    }
    await until(()=>s.drops.length===21&&s.drops.every(l=>!l.falling),'等候原木落地');
    s.truck={...truck};
    for(const log of s.drops.splice(0)){
      Object.assign(s,{x:log.x-1,y:log.y});
      hooks.onLogPick(log);
      Object.assign(log,runs[0].frames[0].logs[s.cargo.length]);
      s.cargo.push(log);
      hooks.onLogDrop(log);
    }
    Object.assign(s,{driving:true,yaw:0,y:truck.y});
    const observed=()=>s.cargo.every(log=>matches(log,observer.state.drops.find(l=>l.netId===log.netId)));
    await until(observed,'等候另一端收到装载姿态');
    for(const {speed,frames} of runs){
      s.truck.speed=speed;
      meter={场景:speed?'直行':'停车',同步:compact?'紧凑批量':logBatch?'批量':'逐根',消息:0,原木样本:0,字节:0};
      // Pace the recording at its actual 20 Hz. A synchronous replay holds
      // the socket queue for all 40 ticks and triggers real backpressure.
      const start=performance.now();
      let step=0;
      for(const {x,logs} of frames){
        s.x=s.truck.x=x;
        logs.forEach((pose,i)=>Object.assign(s.cargo[i],pose));
        net.tick(.05);
        assert.ok(s.cargo.every(log=>matches(log,sent.get(log.netId))),'发送姿态超出精度');
        await wait(Math.max(0,start+50*++step-performance.now()));
      }
      assert.ok(meter.消息<=(logBatch?frames.length:21*frames.length));
      rows.push(meter);
      meter=null;
      await until(observed,'等候另一端收到本段最终姿态');
    }
    return rows;
  }finally{
    globalThis.WebSocket=Socket;
    net.disconnect();peer.disconnect();
    sim.physics.reset();observer.physics.reset();
    await server.close();
  }
}
const runs=record(),before=await replay(runs,false),after=await replay(runs,true),compact=await replay(runs,true,true);
console.log('每段模拟 2 秒，21 根原木，20 Hz。只统计车主上行的原木 JSON，不含协议头、入房和初次装载。');
console.table(before.flatMap((row,i)=>[row,after[i],compact[i]]));
for(const [i,row] of before.entries()){
  assert.equal(row.消息,840);
  assert.equal(compact[i].原木样本,after[i].原木样本);
  assert.equal(compact[i].消息,after[i].消息);
  assert.ok(compact[i].字节<after[i].字节);
  assert.ok(after[i].消息<row.消息&&after[i].字节<row.字节);
}
await saveBenchmark('logs',{logs:21,seconds:2,hz:20,individual:before,batch:after,compact});

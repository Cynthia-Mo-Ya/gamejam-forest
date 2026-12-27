// Run one real room on a fixed clock. Measure simulation and fan-out without
// socket scheduling, IPC or drawing. Compare builds on the same machine.
import assert from 'node:assert/strict';
import {parseArgs} from 'node:util';
import {createHash} from 'node:crypto';
import {createRooms} from '../server/rooms.ts';
import {publishedRooms,published} from '../server/room-world.ts';
import {playerAuthority} from '../server/player-authority.ts';
import {serverPhysics} from '../server/server-physics.ts';
import {flushMovement} from '../server/room-broadcast.ts';
import {poseVersion} from '../packages/protocol/pose-wire.ts';
import {worldVersion} from '../packages/protocol/world-wire.ts';
import {roomCapacity} from '../packages/protocol/rooms.ts';
import {batchSize,inputVersion} from '../packages/protocol/input.ts';

const {values}=parseArgs({options:{
  players:{type:'string',default:String(roomCapacity)},seconds:{type:'string',default:'30'}
}});
const players=Number(values.players),seconds=Number(values.seconds);
assert.ok(Number.isSafeInteger(players)&&players>0&&players<=roomCapacity);
assert.ok(Number.isSafeInteger(seconds)&&seconds>=1&&seconds<=300);
const World=await serverPhysics();
const rooms=createRooms(publishedRooms(World),false,playerAuthority(published,World));
const clients=[],samples=[];
const warmup=300,steps=60*seconds;
const frames=Array.from({length:(warmup+steps)/batchSize},(_,i)=>Array.from({length:players},(_,n)=>{
  const input={turn:((i+n)%80<40?1:-1)*.014,forward:Math.sin(i*.09+n),right:Math.cos(i*.07+n)*.5};
  if(i%60===n)input.jump=true;
  return JSON.stringify({type:'inputs',first:1+i*batchSize,frames:Array(batchSize).fill(input)});
}));
let time=1000;
let seed=42;
const now=process.hrtime.bigint;
const ms=start=>Number(now()-start)/1e6;
const original={clock:performance.now,date:Date.now,random:Math.random};
try{
  performance.now=()=>time;
  Date.now=()=>Math.trunc(time+1e12);
  Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  for(let i=0;i<players;i++){
    const player={id:'p'+i,socket:{},confirmed:0,acks:0,poses:0,
      send(packet){
        if(packet.type==='correction'){
          this.confirmed=packet.seq;
          this.last=packet.pose;
          this.acks++;
        }else if(Array.isArray(packet))this.poses+=Array.isArray(packet[0])?packet.length:1;
      }};
    rooms.handleMessage(player,JSON.stringify({type:'join',inputVersion,room:'满房',mode:i?'join':'create',name:'玩家'+i,
      poseDelta:true,logBatch:true,roomWheel:true,eagerPose:true,sharedTrucks:true,
      poseBatch:true,poseVersion,worldVersion}));
    assert.ok(player.controller);
    clients.push(player);
  }
  const room=clients[0].room;
  function advance(step){
    time=1000+(step+1)*1000/60;
    if(step%batchSize===0){
      const inputs=frames[step/batchSize];
      for(let i=0;i<players;i++)rooms.handleMessage(clients[i],inputs[i]);
    }
    for(const client of clients)client.controller.advance(time);
    room.world.advance(time);
    for(const client of clients)flushMovement(client);
  }
  for(let step=0;step<warmup;step++)advance(step);
  const cpu=process.cpuUsage(),start=now();
  for(let step=warmup;step<warmup+steps;step++){
    const before=now();
    advance(step);
    samples.push(ms(before));
  }
  const elapsed=ms(start),usage=process.cpuUsage(cpu);
  for(const client of clients){
    assert.equal(client.confirmed,steps+warmup);
    assert.ok(players===1||client.poses);
    assert.ok(client.last.every(Number.isFinite));
  }
  samples.sort((a,b)=>a-b);
  const round=n=>+n.toFixed(3),p=q=>round(samples[Math.floor((steps-1)*q)]);
  const sum=key=>clients.reduce((total,c)=>total+c[key],0);
  console.log(JSON.stringify({players,steps,seconds,acksWithWarmup:sum('acks'),posesWithWarmup:sum('poses'),
    stepMs:{mean:round(elapsed/steps),p50:p(.50),p95:p(.95),p99:p(.99),max:p(1)},
    cpuMsPerStep:round((usage.user+usage.system)/1000/steps),slow:samples.filter(n=>n>1000/60).length,
    finalPoseHash:createHash('sha256').update(JSON.stringify(clients.map(c=>c.last))).digest('hex')}));
}finally{
  performance.now=original.clock;
  Date.now=original.date;
  Math.random=original.random;
  rooms.close();
}

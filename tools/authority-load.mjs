// The launcher and client clock run on separate event loops. All sockets are
// real loopback connections, using the player protocol rather than test poses.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import {Worker, isMainThread, parentPort, workerData} from 'node:worker_threads';
import {parseArgs} from 'node:util';
import {mkdir,writeFile} from 'node:fs/promises';
import {monitorEventLoopDelay} from 'node:perf_hooks';
import {poseVersion} from '../packages/protocol/pose-wire.ts';
import {worldVersion} from '../packages/protocol/world-wire.ts';
import {batchSize,inputVersion} from '../packages/protocol/input.ts';
import {roomCapacity} from '../packages/protocol/rooms.ts';

if(!isMainThread){
  const {startGameServer}=await import('../server/lan-server.ts');
  const server=await startGameServer({host:'127.0.0.1',port:0,quiet:true,workers:workerData});
  const loop=monitorEventLoopDelay({resolution:10});
  let cpu,start;
  parentPort.postMessage(server.port);
  parentPort.on('message',async command=>{
    if(command==='start'){
      start=performance.now();
      cpu=process.threadCpuUsage?.();
      loop.enable();loop.reset();
    }
    if(command==='stop'){
      loop.disable();
      // Measure only this gateway thread, excluding the simulated players
      // and any room processes. A single-process server includes simulation.
      const usage=cpu&&process.threadCpuUsage(cpu);
      const cpuPercent=usage?+((usage.user+usage.system)/(10*(performance.now()-start))).toFixed(2):null;
      await server.close();
      parentPort.postMessage({cpuPercent,loopP99:+(loop.percentile(99)/1e6).toFixed(2)});
      parentPort.close();
    }
  });
}else await run();

async function run(){
  const {values}=parseArgs({options:{
    rooms:{type:'string',default:'2'},players:{type:'string',default:String(roomCapacity)},
    workers:{type:'string',default:'2'},seconds:{type:'string',default:'10'},
    label:{type:'string',default:'authority'}
  }});
  const rooms=Number(values.rooms),players=Number(values.players),seconds=Number(values.seconds);
  const workers=Number(values.workers);
  for(const [n,min,max] of [[rooms,1,32],[players,1,roomCapacity],[seconds,1,600],[workers,0,32]])
    assert.ok(Number.isInteger(n)&&n>=min&&n<=max);
  assert.match(values.label,/^[\w-]+$/);
  const server=new Worker(new URL(import.meta.url),{workerData:workers,execArgv:[]});
  const [port]=await once(server,'message');
  const url='127.0.0.1:'+port;
  const sockets=[],clients=[],delays=[],sentAt=[];
  const list=async()=> (await (await fetch('http://'+url+'/api/rooms')).json()).rooms;
  const until=async(check,message)=>{
    const end=performance.now()+15000;
    while(!await check()){
      if(performance.now()>end)throw Error(message);
      await wait(15);
    }
  };
  async function join(room,n) {
    const socket=new WebSocket('ws://'+url+'/ws');
    sockets.push(socket);
    const peer={socket,room,n,ack:0,bytes:0,acks:0,ready:false,angle:0,poses:0};
    clients.push(peer);
    socket.onmessage=({data})=>{
      peer.bytes+=Buffer.byteLength(data);
      const msg=JSON.parse(data);
      if(Array.isArray(msg))peer.poses+=Array.isArray(msg[0])?msg.length:1;
      if(msg.type==='welcome')peer.protocol=msg.inputVersion;
      if(msg.type==='world_snapshot')peer.ready=true;
      if(msg.type==='correction'){
        assert.ok(msg.seq>peer.ack);
        const sent=sentAt[Math.floor((msg.seq-1)/batchSize)];
        delays.push(performance.now()-sent);
        peer.ack=msg.seq;peer.acks++;
        peer.angle=Math.max(peer.angle,Math.abs(msg.pose[2]+Math.PI/2));
      }
    };
    await once(socket,'open');
    socket.send(JSON.stringify({type:'join',inputVersion,room,mode:n?'join':'create',name:'玩家'+n,
      poseDelta:true,logBatch:true,roomWheel:true,eagerPose:true,sharedTrucks:true,
      poseBatch:true,poseVersion,worldVersion}));
    await until(()=>peer.ready,'加入超时 '+room+' '+n);
    assert.equal(peer.protocol,inputVersion);
  }
  const close=async()=>{
    for(const socket of sockets)socket.close();
    await until(async()=>!(await list()).length,'房间没有回收');
  };
  try {
    const groups=Array.from({length:rooms},(_,i)=>'本地压测'+i);
    await Promise.all(groups.map(async key=>{
      await join(key,0);
      await Promise.all(Array.from({length:players-1},(_,i)=>join(key,i+1)));
    }));
    await until(async()=> (await list()).filter(r=>r.count===players).length===rooms,'房间人数不符');
    console.log('准备完毕',rooms,'房',players,'人/房',workers,'工作进程');
    const hz=60/batchSize,count=seconds*hz;
    const start=performance.now();
    server.postMessage('start');
    for(let i=0;i<count;i++){
      const left=start+i*1000/hz-performance.now();
      if(left>0)await wait(left);
      sentAt.push(performance.now());
      for(const peer of clients){
        const turn=((i+peer.n)%80<40?1:-1)*.014;
        const input={turn,forward:Math.sin(i*.09+peer.n),right:Math.cos(i*.07+peer.n)*.5};
        if(i%60===peer.n)input.jump=true;
        peer.socket.send(JSON.stringify({type:'inputs',first:1+i*batchSize,frames:Array(batchSize).fill(input)}));
      }
    }
    await until(()=>clients.every(c=>c.ack===batchSize*count),'未确认全部玩家的最后一批输入');
    const elapsed=performance.now()-start;
    assert.ok(clients.every(c=>c.angle>.07&&c.acks>0&&(players===1||c.poses>0)));
    delays.sort((a,b)=>a-b);
    const p=q=>+delays[Math.floor((delays.length-1)*q)].toFixed(2);
    const down=clients.reduce((sum,c)=>sum+c.bytes,0)/clients.length/elapsed;
    await close();
    const remaining=(await list()).length;
    server.postMessage('stop');
    const [stats]=await once(server,'message');
    const result={rooms,players,workers,seconds,inputs:batchSize*count*clients.length,
      confirmed:clients.length,remainingRooms:remaining,acks:delays.length,
      latencyMs:{p50:p(.5),p95:p(.95),p99:p(.99),max:p(1)},elapsedMs:Math.round(elapsed),
      downstreamKBpsPerPlayer:+down.toFixed(1),gatewayLoopP99ms:stats.loopP99,
      gatewayThreadCpuPercent:stats.cpuPercent};
    console.log(JSON.stringify(result,null,2));
    await mkdir('.work/browser',{recursive:true});
    await writeFile('.work/browser/'+values.label+'.json',JSON.stringify(result,null,2)+'\n');
  }finally{
    for(const socket of sockets)socket.close();
    if(server.threadId!==-1)await server.terminate();
  }
}

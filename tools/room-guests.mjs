import {once} from 'node:events';
import {Worker,parentPort,workerData} from 'node:worker_threads';
import {createLanNet} from '../play/net.js';
import {createSim} from '../packages/simulation/sim.js';
import {defaults} from '../packages/gameplay/face-config.js';
import layout from '../design/layout.json' with {type:'json'};

export const column=i=>Math.floor(i/7)*2;

function guest(room,i){
  const sim=createSim({...layout,tutorial:false});
  const net=createLanNet(sim);
  const s=sim.state;
  Object.assign(s,{x:42+column(i),y:90+i%7-3,yaw:Math.PI,toolIdle:3,
    characterFace:defaults(),jumpVelocity:0,bearRecoil:null,deliveryChase:false,deliveryPace:0});
  return {
    join:wsUrl=>net.connect({wsUrl,room,mode:'join',name:'伐木工'+(i+1)}),
    move(time,away){
      s.x=(away?156:42)+column(i)+.85*Math.sin(time*3+i*.3);
      s.yaw=Math.cos(time*3+i*.3)>=0?0:Math.PI;
      s.running=true;
      net.tick(.05);
    },
    close(){net.disconnect();sim.physics.reset()}
  };
}

export function guestGroup(room,start,end,threaded=false){
  if(threaded){
    const worker=new Worker(new URL(import.meta.url),{workerData:{room,start,end}});
    return {
      ready:once(worker,'message'),
      async join(wsUrl){
        const joined=once(worker,'message');
        worker.postMessage(wsUrl);
        return (await joined)[0];
      },
      move(time,away){worker.postMessage({time,away})},
      close(){return worker.terminate()}
    };
  }
  const players=Array.from({length:end-start},(_,i)=>guest(room,start+i));
  return {
    join:wsUrl=>Promise.all(players.map(async p=>(await p.join(wsUrl)).playerId)),
    move(time,away){for(const p of players)p.move(time,away)},
    close(){for(const p of players)p.close()}
  };
}

if(parentPort){
  const {room,start,end}=workerData;
  const group=guestGroup(room,start,end);
  parentPort.once('message',async wsUrl=>{
    const ids=await group.join(wsUrl);
    parentPort.on('message',({time,away})=>group.move(time,away));
    parentPort.postMessage(ids);
  });
  parentPort.postMessage('ready');
}

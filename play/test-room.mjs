// Real sockets and production room logic, with a clock controlled by each test.
import {startLanServer} from '../server/lan-server.mjs';
import {createRoomWorld} from '../server/room-world.ts';
import {createSim} from '../packages/simulation/sim.js';

export async function testRoom(t,layout,random){
  const sim=createSim(layout);
  let world,now,lastPacket;
  const server=await startLanServer({
    host:'127.0.0.1',port:0,quiet:true,
    createWorld(players,broadcast){
      world=createRoomWorld(players,packet=>{lastPacket=packet;broadcast(packet)},sim,random);
      now=performance.now();
      return {...world,advance(){}};
    }
  });
  t.after(()=>server.close());
  return {
    ...sim,wsUrl:'ws://127.0.0.1:'+server.port+'/ws',url:'http://127.0.0.1:'+server.port,
    publish(){world.publish();return lastPacket},
    sell:(id,ids)=>world.sell({id},ids),
    advance(steps=1){
      for(let i=0;i<steps;i++)world.advance(now+=1000/60);
    }
  };
}

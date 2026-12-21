import assert from 'node:assert/strict';
import {once} from 'node:events';
import {connect,createServer} from 'node:net';

// Delay the guests' local TCP streams in both directions. Leave the game,
// browser and WebSocket implementations intact, including clock sync. TCP
// delivers in order even when a later chunk draws a shorter delay.
function delayed(source,destination,delay,jitter,seed){
  const pending=[];
  let timer;
  function deliver(){
    const now=performance.now();
    while(pending.length&&pending[0].due<=now){
      destination.write(pending.shift().data);
    }
    if(pending.length)timer=setTimeout(deliver,pending[0].due-now);
  }
  source.on('data',data=>{
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    const lag=delay+jitter*(seed/2147483648-1);
    pending.push({data,due:performance.now()+lag});
    if(pending.length===1)timer=setTimeout(deliver,lag);
  });
  source.once('close',()=>{
    clearTimeout(timer);
    destination.destroy();
  });
}

export async function roomLink(origin,delay,jitter){
  const {protocol,hostname,port}=new URL(origin);
  assert.ok(protocol==='http:'&&hostname==='127.0.0.1'&&port);
  if(!delay)return {wsUrl:origin.replace('http:','ws:')+'/ws',close(){}};
  const sockets=new Set();
  let seed=1;
  const link=createServer(peer=>{
    const room=connect(Number(port),hostname);
    for(const socket of [room,peer]){
      sockets.add(socket);
      socket.setNoDelay();
      socket.once('error',()=>socket.destroy());
      socket.once('close',()=>sockets.delete(socket));
    }
    delayed(peer,room,delay,jitter,seed++);
    delayed(room,peer,delay,jitter,seed++);
  });
  link.listen(0,hostname);
  await once(link,'listening');
  return {
    wsUrl:'ws://127.0.0.1:'+link.address().port+'/ws',
    close(){
      link.close();
      for(const socket of sockets)socket.destroy();
    }
  };
}

import type {Receive,Welcome,Snapshot} from '../../packages/protocol/events.js';
import {isWelcome,isSnapshot,isRoomEvent} from '../../packages/protocol/read-events.ts';
import {leaveFrame, type Admission} from '../../packages/protocol/rooms.ts';
import {inputVersion} from '../../packages/protocol/input.ts';
import {createPrediction} from '../../packages/network/prediction.ts';
import {poseVersion,decodePose} from '../../packages/protocol/pose-wire.ts';
import {worldVersion,decodeWorld} from '../../packages/protocol/world-wire.ts';
import type {WorldWireMessage} from '../../packages/protocol/types.js';
import {isCorrection,type PilotState} from '../../packages/protocol/correction.ts';

import {motionReader} from '../../packages/protocol/motion.ts';
import {joinStages,recoveryMs,leavePath} from '../../packages/protocol/direct.ts';
import {browserPeer} from './direct-peer.ts';
import {networkMonitor} from './network-monitor.ts';

const encoder=new TextEncoder();
const admissionTimeout=12000;
function byteLength(text:string){
  return /[^\x00-\x7f]/.test(text)?encoder.encode(text).length:text.length;
}

interface ConnectionOptions extends Omit<Admission,'mode'> {
  mode?:Admission['mode'];
  wsUrl?:string;
  poseDelta?:boolean;
  logBatch?:boolean;
  compact?:boolean;
}
type Ticket={key:string;instance:string;playerId:string};
type Outgoing={type:string}|readonly unknown[];
type Packet=Record<string,unknown>&{type:string};
function named(value:unknown):value is Packet{
  return !!value&&typeof value==='object'&&'type' in value&&typeof value.type==='string';
}

// A socket owns its handshake and compression flags. Close, cancel, error
// and timeout retire that attempt before any subsequent connection starts.
export function createRoomSocket<T>(receive:Receive,leave:(unexpected:boolean)=>void,getInfo:()=>T,sim:{state:PilotState}){
  let prediction:ReturnType<typeof createPrediction>|undefined;
  let connection:WebSocket|RTCDataChannel|null=null;
  let direct:ReturnType<typeof browserPeer>|undefined;
  let cancelJoin:(()=>void)|undefined;
  let leaveKey:string|undefined;
  let recovery:AbortController|undefined;
  let monitor:ReturnType<typeof networkMonitor>|undefined;
  const traffic={
    sent:0,received:0,
    get enabled(){return !!monitor},
    set enabled(value:boolean){monitor=value?(monitor??networkMonitor()):undefined},
    reset(){monitor?.reset()},
    report(){return monitor?(direct?direct.report()+'\n':'')+monitor.report(performance.now(),connection?.bufferedAmount??0):''},
  };
  function send<P extends Outgoing>(msg:P){
    if(prediction&&(!('type' in msg)||
        msg.type!=='clock'&&msg.type!=='inputs'&&msg.type!=='ping_loc'&&msg.type!=='dev_change'))return;
    if(connection&&(connection.readyState===1||connection.readyState==='open')){
      const text=JSON.stringify(msg);
      try{connection.send(text)}catch{
        // A full SCTP send buffer cannot safely drop a delta or one-shot input.
        connection.close();
        return;
      }
      if(monitor){
        traffic.sent+=byteLength(text);
        if('type' in msg&&msg.type==='clock'&&'sent' in msg&&typeof msg.sent==='number')monitor.probe(msg.sent);
      }
    }
  }

  function connect(options:ConnectionOptions,progress:(message:string)=>void=()=>{}){
    disconnect();
    return open(options,progress);
  }

  function reconnect(options:ConnectionOptions,ticket:Ticket){
    monitor?.reset();
    const controller=recovery=new AbortController();
    const notice=document.createElement('div');
    notice.className='rg-reconnect';
    notice.setAttribute('role','status');
    document.body.append(notice);
    function stop(){
      if(recovery!==controller)return;
      reset();
      leave(true);
    }
    const deadline=setTimeout(stop,recoveryMs);
    let retry:ReturnType<typeof setTimeout>|undefined;
    controller.signal.addEventListener('abort',()=>{
      clearTimeout(deadline);
      clearTimeout(retry);
      notice.remove();
    },{once:true});
    function attempt(){
      if(controller.signal.aborted)return;
      open(options,label=>{notice.textContent='正在恢复连接 · '+label},ticket).catch(()=>{
        if(!controller.signal.aborted)retry=setTimeout(attempt,800);
      });
    }
    attempt();
  }

  function open(options:ConnectionOptions,progress:(message:string)=>void,resuming?:Ticket){
    const {mode='join',room,name,instance,wsUrl,poseDelta=true,logBatch=true,compact=true}=options;
    const motions=motionReader();
    let ticket:Ticket|undefined;
    return new Promise<T>((resolve,reject)=>{
      // Explicit wsUrl is reserved for Node protocol fixtures and load drivers.
      const endpoint=typeof window==='undefined'&&wsUrl?new URL(wsUrl):null;
      const replay=endpoint?.protocol==='ws:'&&endpoint.hostname==='127.0.0.1'||
        !endpoint&&location.protocol==='http:'&&location.hostname==='127.0.0.1';
      let socket:WebSocket|RTCDataChannel;
      let joined=false,compactPose=false,compactWorld=false;
      let welcome:Welcome|undefined;
      let timer:ReturnType<typeof setTimeout>;
      function waiting(key:'welcome'|'snapshot'|'ws'){
        const stage=key==='ws'?'连接房间服务':joinStages[key];
        if(key!=='ws')direct?.trace.phase(key);
        clearTimeout(timer);
        timer=setTimeout(()=>fail('进房超时，'+stage+'未完成，请重新加入。','timeout'),admissionTimeout);
        progress(stage+'…');
      }
      function retire(){
        clearTimeout(timer);
        cancelJoin=undefined;
      }
      function fail(message:string,result:'timeout'|'failed'='failed',terminal=false){
        if(joined||socket&&connection!==socket)return;
        retire();
        direct?.trace.finish(result);
        reject(new Error(message+(direct?'（编号 '+direct.trace.id+'）':'')));
        if(!resuming)disconnect();
        else if(terminal){reset();leave(true)}
        else closeLink(false);
      }
      cancelJoin=()=>{
        retire();
        reject(new Error('已取消进房'));
      };

      function join(){
        if(socket!==connection)return;
        waiting('welcome');
        if(resuming){
          send({type:'resume',key:resuming.key,instance:resuming.instance});
          return;
        }
        send({type:'join',fastPose:!!direct,recoverable:!!direct,inputVersion,mode,room,name,instance,poseDelta,logBatch,roomWheel:true,eagerPose:true,sharedTrucks:true,
          poseBatch:compact&&poseDelta,
          poseVersion:compact&&poseDelta?poseVersion:undefined,
          worldVersion:compact?worldVersion:undefined});
      }

      function admit(msg:Welcome,snapshot?:Snapshot){
        if(resuming){
          const state=msg.recovery;
          if(!state||!snapshot||msg.playerId!==resuming.playerId||msg.instance!==resuming.instance||
            !isCorrection(state.pilot)||state.pilot.seq<0||!state.pilot.inventory||!Array.isArray(state.cargo))
            return fail('恢复数据无效','failed',true);
        }
        if(direct&&msg.resumeKey&&msg.instance)ticket={key:msg.resumeKey,instance:msg.instance,playerId:msg.playerId};
        motions.reset(msg);
        if(msg.inputVersion===inputVersion)prediction=createPrediction(sim.state,packet=>{
          monitor?.input(packet.first,packet.frames.length,performance.now());
          send(packet);
        },msg.recovery?.pilot.seq);
        compactPose=msg.poseDelta===true&&msg.poseVersion===poseVersion;
        compactWorld=msg.worldVersion===worldVersion;
        receive(msg,snapshot);
        if(socket!==connection)return;
        retire();
        recovery?.abort();
        recovery=undefined;
        joined=true;
        direct?.trace.finish('ok');
        resolve(getInfo());
      }

      function handshake(msg:Packet){
        if(msg.type==='room_error'){
          fail(typeof msg.message==='string'?msg.message:'无法进入房间，请重试。','failed',true);
        }else if(welcome){
          if(msg.type==='world_snapshot'){
            if(!isSnapshot(msg))return fail('房间世界数据不完整，请重新加入。');
            admit(welcome,msg);
          }
        }else if(msg.type==='welcome'){
          if(!isWelcome(msg)||!(msg.inputVersion===inputVersion||replay&&msg.inputVersion===undefined)){
            fail('游戏版本与联机服务不一致，请刷新后重试。');
          }else if(msg.snapshotFollows===true){
            // Publish the session only when the initial trees and logs
            // have arrived. These may arrive in separate event loop tasks.
            if(direct)leaveKey=msg.leaveKey;
            if(resuming&&msg.resumeKey&&msg.playerId===resuming.playerId&&msg.instance===resuming.instance)
              resuming.key=msg.resumeKey;
            welcome=msg;
            waiting('snapshot');
          }else admit(msg);
        }
      }

      function motion(msg:unknown){
        if(!joined||!compactPose)return;
        const pose=motions.decode(msg);
        if(pose)receive(pose);
      }
      function bind(link:WebSocket|RTCDataChannel,fast?:RTCDataChannel){
        socket=connection=link;
        fast?.addEventListener('message',event=>{
          if(socket!==connection||!joined||typeof event.data!=='string')return;
          if(monitor)traffic.received+=byteLength(event.data);
          let msg;
          try{msg=JSON.parse(event.data)}catch{return}
          motion(msg);
        });
        socket.addEventListener('message',event=>{
          if(!('data' in event))return;
          if(socket!==connection||typeof event.data!=='string')return;
          if(monitor)traffic.received+=byteLength(event.data);
          let msg:unknown;
          try{msg=JSON.parse(event.data);}catch{return;}
          if(Array.isArray(msg)){
            if(!joined||!compactPose)return;
            const rows=Array.isArray(msg[0])?msg:[msg];
            for(const row of rows){
              const pose=Array.isArray(row)&&decodePose(row,true);
              if(isRoomEvent(pose)){motions.observe(pose);receive(pose)}
            }
            return;
          }
          if(!named(msg))return;
          if(msg.type==='welcome'||msg.type==='clock')direct?.observeFamily(msg.ipFamily);
          if(!joined)return handshake(msg);
          if(msg.type==='welcome'||msg.type==='room_error')return;
          if(monitor&&msg.type==='clock'&&typeof msg.sent==='number')monitor.reply(msg.sent,performance.now());
          if(msg.type==='motion')return motion(msg);
          if(msg.type==='correction'){
            if(!isCorrection(msg))return;
            const result=prediction?.apply(msg);
            if(result){
              monitor?.confirm(msg.seq,performance.now(),msg.dropped);
              receive({type:'input_confirmed',...result});
            }
          }else if(msg.wire!==undefined&&(msg.type==='world_tick'||msg.type==='world_delta')){
            if(!compactWorld)return;
            const world=decodeWorld(msg as WorldWireMessage);
            if(isRoomEvent(world))receive(world);
          }else if(isRoomEvent(msg)){motions.observe(msg);receive(msg)}
        });

        socket.addEventListener('error',()=>fail(direct?'直连通道异常，未能完成进房。':'无法连接到联机服务器'));
        socket.addEventListener('close',lost);
      }
      function lost(){
        if(socket!==connection)return;
        if(!joined)return fail('联机连接已断开');
        connection=null;
        direct?.close();
        direct=undefined;
        prediction=undefined;
        if(ticket)return reconnect(options,ticket);
        leaveKey=undefined;
        leave(true);
      }
      if(endpoint){
        const ws=new WebSocket(endpoint.href);
        bind(ws);
        waiting('ws');
        ws.addEventListener('open',join);
      }else{
        if(typeof RTCPeerConnection!=='function')return fail('当前浏览器不支持 WebRTC 直连。');
        const peer=direct=browserPeer(disconnect,progress,lost);
        peer.ready.then(({channel,motion})=>{
          if(direct!==peer)return;
          bind(channel,motion);
          if(channel.readyState!=='open')return fail('直连通道已关闭，请重试。');
          join();
        }).catch(error=>{
          if(direct===peer)fail(error instanceof Error?error.message:'WebRTC 直连失败，请重试。');
        });
      }
    });
  }

  function reset(){
    recovery?.abort();
    recovery=undefined;
    // A tab may vanish before SCTP flushes. This separate one-use key can
    // only release this connection and cannot be used to resume it.
    if(leaveKey){
      void fetch(leavePath,{method:'POST',headers:{'X-Valley-Leave':leaveKey},keepalive:true,redirect:'error'}).catch(()=>{});
      leaveKey=undefined;
    }
    closeLink(true);
  }
  function closeLink(explicit:boolean){
    monitor?.reset();
    cancelJoin?.();
    prediction=undefined;
    if(connection){
      const previous=connection;
      connection=null;
      if(explicit&&(previous.readyState===1||previous.readyState==='open')){
        try{previous.send(leaveFrame);}catch{}
      }
      if(!direct||!explicit)try{previous.close();}catch{}
    }
    direct?.close(explicit);
    direct=undefined;
  }
  function disconnect(){
    reset();
    leave(false);
  }

  return {
    connect,disconnect,send,traffic,
    input:(c:Parameters<ReturnType<typeof createPrediction>['record']>[0])=>prediction?.record(c),
    flush:()=>prediction?.flush(),
    get recovering(){return !!recovery||!!prediction&&direct?.interrupted===true},
    get inputsOnly(){return !!prediction||!!recovery;},
    get nextInput(){return prediction?.nextInput;},
    get confirmedInput(){return prediction?.confirmed;},
    get bufferedAmount(){return connection?.bufferedAmount??0;}
  };
}

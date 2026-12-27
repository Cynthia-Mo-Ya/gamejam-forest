import type {Receive,Welcome,Snapshot} from '../../packages/protocol/events.js';
import {isWelcome,isSnapshot,isRoomEvent} from '../../packages/protocol/read-events.ts';
import {leaveFrame, type Admission} from '../../packages/protocol/rooms.ts';
import {inputVersion} from '../../packages/protocol/input.ts';
import {createPrediction} from '../../packages/network/prediction.ts';
import {poseVersion,decodePose} from '../../packages/protocol/pose-wire.ts';
import {worldVersion,decodeWorld} from '../../packages/protocol/world-wire.ts';
import type {WorldWireMessage} from '../../packages/protocol/types.js';
import {isCorrection,type PilotState} from '../../packages/protocol/correction.ts';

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
type Outgoing={type:string}|readonly unknown[];
type Packet=Record<string,unknown>&{type:string};
function named(value:unknown):value is Packet{
  return !!value&&typeof value==='object'&&'type' in value&&typeof value.type==='string';
}

// A socket owns its handshake and compression flags. Close, cancel, error
// and timeout retire that attempt before any subsequent connection starts.
export function createRoomSocket<T>(receive:Receive,leave:(unexpected:boolean)=>void,getInfo:()=>T,sim:{state:PilotState}){
  let prediction:ReturnType<typeof createPrediction>|undefined;
  let ws:WebSocket|null=null;
  let cancelJoin:(()=>void)|undefined;
  const traffic={sent:0,received:0,enabled:false};
  function send<P extends Outgoing>(msg:P){
    if(prediction&&(!('type' in msg)||
        msg.type!=='clock'&&msg.type!=='inputs'&&msg.type!=='ping_loc'&&msg.type!=='dev_change'))return;
    if(ws?.readyState===WebSocket.OPEN){
      const text=JSON.stringify(msg);
      ws.send(text);
      if(traffic.enabled)traffic.sent+=byteLength(text);
    }
  }

  function connect({mode='join',room,name,wsUrl,poseDelta=true,logBatch=true,compact=true}:ConnectionOptions){
    disconnect();
    return new Promise<T>((resolve,reject)=>{
      const url=wsUrl||`${location.protocol==='https:'?'wss:':'ws:'}//${location.host}/ws`;
      // Only loopback test servers can replay older scripted poses.
      const endpoint=new URL(url);
      const replay=endpoint.protocol==='ws:'&&endpoint.hostname==='127.0.0.1';
      const socket=new WebSocket(url);
      ws=socket;
      let joined=false,compactPose=false,compactWorld=false;
      let welcome:Welcome|undefined;
      const timer=setTimeout(()=>fail('进房超时，请检查网络后重试。'),admissionTimeout);
      function retire(){
        clearTimeout(timer);
        cancelJoin=undefined;
      }
      function fail(message:string){
        if(ws!==socket||joined)return;
        retire();
        reject(new Error(message));
        disconnect();
      }
      cancelJoin=()=>{
        retire();
        reject(new Error('已取消进房'));
      };

      socket.addEventListener('open',()=>{
        if(socket===ws)send({type:'join',inputVersion,mode,room,name,poseDelta,logBatch,roomWheel:true,eagerPose:true,sharedTrucks:true,
          poseBatch:compact&&poseDelta,
          poseVersion:compact&&poseDelta?poseVersion:undefined,
          worldVersion:compact?worldVersion:undefined});
      });

      function admit(msg:Welcome,snapshot?:Snapshot){
        if(msg.inputVersion===inputVersion)prediction=createPrediction(sim.state,send);
        compactPose=msg.poseDelta===true&&msg.poseVersion===poseVersion;
        compactWorld=msg.worldVersion===worldVersion;
        receive(msg,snapshot);
        if(socket!==ws)return;
        retire();
        joined=true;
        resolve(getInfo());
      }

      function handshake(msg:Packet){
        if(msg.type==='room_error'){
          fail(typeof msg.message==='string'?msg.message:'无法进入房间，请重试。');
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
            welcome=msg;
          }else admit(msg);
        }
      }

      socket.addEventListener('message',event=>{
        if(socket!==ws||typeof event.data!=='string')return;
        if(traffic.enabled)traffic.received+=byteLength(event.data);
        let msg:unknown;
        try{msg=JSON.parse(event.data);}catch{return;}
        if(Array.isArray(msg)){
          if(!joined||!compactPose)return;
          const rows=Array.isArray(msg[0])?msg:[msg];
          for(const row of rows){
            const pose=Array.isArray(row)&&decodePose(row,true);
            if(isRoomEvent(pose))receive(pose);
          }
          return;
        }
        if(!named(msg))return;
        if(!joined)return handshake(msg);
        if(msg.type==='welcome'||msg.type==='room_error')return;
        if(msg.type==='correction'){
          if(!isCorrection(msg))return;
          const result=prediction?.apply(msg);
          if(result)receive({type:'input_confirmed',...result});
        }else if(msg.wire!==undefined&&(msg.type==='world_tick'||msg.type==='world_delta')){
          if(!compactWorld)return;
          const world=decodeWorld(msg as WorldWireMessage);
          if(isRoomEvent(world))receive(world);
        }else if(isRoomEvent(msg))receive(msg);
      });

      socket.addEventListener('error',()=>fail('无法连接到联机服务器'));
      socket.addEventListener('close',()=>{
        if(socket!==ws)return;
        if(!joined)return fail('联机连接已断开');
        ws=null;
        prediction=undefined;
        leave(true);
      });
    });
  }

  function disconnect(){
    cancelJoin?.();
    prediction=undefined;
    if(ws){
      const previous=ws;
      ws=null;
      if(previous.readyState===WebSocket.OPEN){
        try{previous.send(leaveFrame);}catch{}
      }
      try{previous.close(1000);}catch{}
    }
    leave(false);
  }

  return {
    connect,disconnect,send,traffic,
    input:(c:Parameters<ReturnType<typeof createPrediction>['record']>[0])=>prediction?.record(c),
    flush:()=>prediction?.flush(),
    get inputsOnly(){return !!prediction;},
    get nextInput(){return prediction?.nextInput;},
    get confirmedInput(){return prediction?.confirmed;},
    get bufferedAmount(){return ws?.bufferedAmount??0;}
  };
}

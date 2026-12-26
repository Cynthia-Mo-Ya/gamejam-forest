import {leaveFrame} from '../../packages/protocol/rooms.ts';
import {inputVersion} from '../../packages/protocol/input.ts';
import {createPrediction} from '../../packages/network/prediction.ts';
import {poseVersion,decodePose} from '../../packages/protocol/pose-wire.ts';
import {worldVersion,decodeWorld} from '../../packages/protocol/world-wire.ts';

const encoder = new TextEncoder();
function byteLength(text) {
  return /[^\x00-\x7f]/.test(text) ? encoder.encode(text).length : text.length;
}

// A socket owns its handshake and compression flags. A stale close or
// delayed snapshot must never replace a newer room.
export function createRoomSocket(receive,leave,getInfo,sim){
  let prediction;
  let ws=null;
  const traffic = { sent: 0, received: 0, enabled: false };
  function send(msg) {
    if(prediction && msg.type!=='clock' && msg.type!=='inputs' && msg.type!=='ping_loc' && msg.type!=='dev_change')return;
    if (ws && ws.readyState === WebSocket.OPEN) {
      const text = JSON.stringify(msg);
      ws.send(text);
      if (traffic.enabled) traffic.sent += byteLength(text);
    }
  }

  function connect({ mode = 'join', room, name, wsUrl, poseDelta = true, logBatch = true, compact = true }) {
    disconnect();
    return new Promise((resolve, reject) => {
      const url = wsUrl || `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws`;
      const socket = new WebSocket(url);
      ws = socket;
      let settled = false;
      let welcome,compactPose=false,compactWorld=false;

      socket.addEventListener('open', () => {
        if (socket === ws) send({ type: 'join', mode, room, name, poseDelta, logBatch, roomWheel:true, eagerPose:true, sharedTrucks:true,
          poseBatch:compact && poseDelta,
          poseVersion:compact && poseDelta ? poseVersion : undefined,
          worldVersion:compact ? worldVersion : undefined });
      });

      socket.addEventListener('message', ev => {
        if (socket !== ws) return;
        if (traffic.enabled) traffic.received += byteLength(ev.data);
        let msg;
        try { msg = JSON.parse(ev.data); } catch { return; }
        if (Array.isArray(msg)) {
          if (!settled || !compactPose) return;
          if (Array.isArray(msg[0])) {
            for (const row of msg) {
              const pose = Array.isArray(row) && decodePose(row, true);
              if (pose) receive(pose);
            }
            return;
          }
          msg = decodePose(msg, true);
        } else if (msg?.wire !== undefined && (msg.type === 'world_tick' || msg.type === 'world_delta')) {
          if (!settled || !compactWorld) return;
          msg = decodeWorld(msg);
        }
        if (!msg) return;
        if(msg.type==='correction'){
          const result=prediction?.apply(msg);
          if(result)receive({type:'input_confirmed',...result});
          return;
        }
        if(!settled && msg.type==='welcome' && msg.inputVersion===inputVersion){
          prediction=createPrediction(sim.state,send);
        }
        if (!settled && (msg.type === 'room_error' || (msg.type === 'welcome' && !msg.serverWorld))) {
          settled = true;
          socket.close();
          reject(new Error(msg.message || '请更新联机服务后再加入房间。'));
          return;
        }
        // The two ordered WebSocket messages can arrive in different
        // tasks. Publish the connection only once peers, trees and logs
        // agree. Older servers still complete admission on welcome alone.
        if(!settled&&msg.type==='welcome'&&msg.snapshotFollows===true){
          welcome=msg;
          return;
        }
        if(welcome){
          if(msg.type!=='world_snapshot')return;
          const snapshot=msg;
          msg=welcome;
          welcome=null;
          receive(msg,snapshot);
        }else receive(msg);
        if (!settled && msg.type === 'welcome') {
          settled = true;
          compactPose = msg.poseDelta === true && msg.poseVersion === poseVersion;
          compactWorld = msg.worldVersion === worldVersion;
          resolve(getInfo());
        }
      });

      socket.addEventListener('error', () => {
        if (!settled) {
          settled = true;
          reject(new Error('无法连接到局域网联机服务器'));
        }
      });

      socket.addEventListener('close', () => {
        if (socket !== ws) {
          if (!settled) reject(new Error('联机连接已断开'));
          return;
        }
        ws = null;
        prediction=undefined;
        leave(true);
        if (!settled) {
          settled = true;
          reject(new Error('联机连接已断开'));
        }
      });
    });
  }

  function disconnect() {
    prediction=undefined;
    if (ws) {
      const prev = ws;
      ws = null;
      if (prev.readyState === WebSocket.OPEN) {
        try {prev.send(leaveFrame);} catch {}
      }
      try { prev.close(1000); } catch {}
    }
    leave(false);
  }

  return {
    connect,disconnect,send,traffic,
    input:c=>prediction?.record(c),flush:()=>prediction?.flush(),
    get inputsOnly(){return !!prediction;},
    get nextInput(){return prediction?.nextInput;},
    get confirmedInput(){return prediction?.confirmed;},
    get bufferedAmount(){return ws?.bufferedAmount??0;}
  };
}

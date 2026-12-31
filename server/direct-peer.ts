import type {TrialAccess} from './trial-access.ts';
import {directSessions,type Seat,type Wire} from './direct-sessions.ts';
import {isIP} from 'node:net';
import {networkInterfaces} from 'node:os';
import type {IncomingMessage,ServerResponse} from 'node:http';
import type {DataChannel} from 'node-datachannel';
import {motionLabel,disconnectGraceMs,channelLabel,offerLimit,stun,stunPort,gatherMs,exchangeMs,channelMs,type StunAddresses} from '../packages/protocol/direct.ts';
import {leaveFrame,roomCapacity} from '../packages/protocol/rooms.ts';
import {messageLimit} from './websocket.ts';

export async function readOffer(req:IncomingMessage){
  let bytes=0;
  const parts:Buffer[]=[];
  for await(const chunk of req.iterator({destroyOnReturn:false})){
    bytes+=chunk.length;
    if(bytes>offerLimit){req.resume();return}
    parts.push(chunk);
  }
  const sdp=Buffer.concat(parts).toString();
  if(sdp.startsWith('v=0')&&sdp.match(/^m=/gm)?.length===1&&/^m=application \d+ UDP\/DTLS\/SCTP webrtc-datachannel\r?$/m.test(sdp))
    return sdp;
}

// Report the selected route only. Candidate IPs, ports and SDP stay local.
export function selectedFamily(pair:{local:{address:string};remote:{address:string}}|null){
  if(!pair)return;
  for(const {address} of [pair.remote,pair.local]){
    if(isIP(address)===4)return 'IPv4';
    if(isIP(address)===6)return /^::ffff:/i.test(address)?'IPv4':'IPv6';
  }
}

function publicV6(address:string){
  return /^[23]/.test(address)&&isIP(address)===6;
}

// The native backend randomly picks ONE configured STUN server. Choose it
// explicitly. Local host candidates remain available on both interfaces.
export function serverStun({ipv4,ipv6}:StunAddresses,offer:string,retry:boolean,hasIPv6:boolean){
  const peerV6=offer.split('\n').some(line=>{
    if(!line.startsWith('a=candidate:'))return false;
    const fields=line.trim().split(/\s+/);
    return fields[2]?.toLowerCase()==='udp'&&publicV6(fields[4]);
  });
  if(!retry&&ipv6&&hasIPv6&&peerV6)return {hostname:ipv6,port:stunPort};
  return ipv4?{hostname:ipv4,port:stunPort}:stun;
}

// One HTTP offer/answer per player. The share grant follows room membership.
export async function loadDirectPeer(trial?:TrialAccess){
  const {PeerConnection,cleanup}=await import('node-datachannel');
  const clients=new Set<Wire>();
  const sessions=directSessions(trial);
  let stopped=false;
  async function accept(req:IncomingMessage,res:ServerResponse,id:string,
    handle:(client:Seat,text:string)=>void,leave:(client:Seat)=>void,change:(client:Seat,state:'pause'|'resume')=>void,record?:(event:string)=>void){
    const offer=await readOffer(req).catch(()=>undefined);
    if(!offer)return res.writeHead(400).end();
    if(stopped||trial&&clients.size>=roomCapacity)return res.writeHead(503).end();
    const scope=trial?.scope(req);
    function candidates(sdp:string){
      const rows=sdp.match(/^a=candidate:.*$/gm)??[];
      const mapped=rows.filter(line=>line.includes(' typ srflx')).map(line=>isIP(line.split(/\s+/)[4]));
      return rows.length+' 个，STUN 映射候选 '+([4,6].filter(f=>mapped.includes(f)).map(f=>'IPv'+f).join('+')||'无');
    }
    const retry=String(req.headers['x-valley-attempt']).endsWith('-2');
    const iceServers=trial?[serverStun(trial.stunAddresses,offer,retry,
      Object.values(networkInterfaces()).some(list=>list?.some(ip=>!ip.internal&&publicV6(ip.address))))]:[];
    const target=iceServers[0];
    record?.('玩家候选 '+candidates(offer)+'，开服端 STUN '+(!target?'关闭':typeof target==='string'?'域名':'IPv'+isIP(target.hostname)));
    const pc=new PeerConnection(id,{iceServers,maxMessageSize:messageLimit});
    let channel:DataChannel|undefined,motion:DataChannel|undefined;
    let seat:Seat|undefined,grace:NodeJS.Timeout|undefined;
    let first=true,initial=true;
    const client:Wire={close,
      send(data,cached){
        if(!channel?.isOpen())return cached;
        if(data&&typeof data==='object'&&'type' in data&&data.type==='motion'&&motion?.isOpen()){
          // Newer samples supersede queued movement. Never queue it behind
          // a slow client, or close the reliable stream for a dropped sample.
          if(motion.bufferedAmount()>8192)return cached;
          const frame=cached??Buffer.from(JSON.stringify(data));
          try{motion.sendMessage(frame.toString())}catch{motion=undefined}
          return frame;
        }
        // These are per-player replies, including when the room runs in a worker.
        // Recheck on clock probes so ICE route changes don't leave a stale label.
        if(data&&typeof data==='object'&&'type' in data&&(data.type==='welcome'||data.type==='clock')){
          try{
            const ipFamily=selectedFamily(pc.getSelectedCandidatePair());
            if(ipFamily)data={...data,ipFamily};
          }catch{} // Optional diagnostic. Never interrupt admission or the room clock.
          cached=undefined;
        }
        const frame=cached??Buffer.from(JSON.stringify(data));
        try{
          if(channel.bufferedAmount()>2*1024*1024||frame.length>channel.maxMessageSize())close();
          else{
            channel.sendMessage(frame.toString());
            if(initial&&data&&typeof data==='object'&&'type' in data){
              if(data.type==='welcome')record?.('已发送房间确认');
              if(data.type==='world_snapshot'){record?.('已发送初始世界数据');initial=false;clearTimeout(deadline)}
              if(data.type==='room_error')record?.('房间拒绝加入');
            }
            if(seat)seat.socket.writableNeedDrain=channel.bufferedAmount()>128*1024;
          }
        }catch{close()}
        return frame;
      },
    };
    clients.add(client);
    // Keep a half-open peer alive through the SDP round trip and ICE checks.
    const deadline=setTimeout(()=>{record?.('等待进房完成超时');close()},exchangeMs+channelMs+2000).unref();
    function close(explicit=false){
      if(!clients.delete(client))return;
      clearTimeout(grace);
      clearTimeout(deadline);
      clearTimeout(gather);
      if(!res.writableEnded)res.writeHead(503).end();
      record?.(initial?'进房期间连接关闭':explicit?'主动离开房间':'连接中断');
      seat?.detach(client,explicit||stopped);
      pc.close();
    }
    function answer(reason:string){
      if(res.writableEnded||!clients.has(client))return;
      const sdp=pc.localDescription()?.sdp;
      record?.('开服端地址收集'+reason+'，候选 '+candidates(sdp??''));
      if(!sdp||!sdp.includes('a=candidate:'))return close();
      res.writeHead(200,{'Content-Type':'application/sdp','Cache-Control':'no-store'}).end(sdp);
    }
    const gather=setTimeout(()=>answer('达到时限'),gatherMs(!!trial)).unref();
    res.once('close',()=>{if(!res.writableEnded)close()});
    pc.onGatheringStateChange(state=>{if(state==='complete')answer('完成')});
    if(record)pc.onIceStateChange(state=>{if(clients.has(client))record('ICE '+state)});
    pc.onStateChange(state=>{
      if(!clients.has(client))return;
      record?.('WebRTC '+state);
      if(state==='disconnected'){
        grace??=setTimeout(close,disconnectGraceMs).unref();
      }else if(state==='connected'){
        clearTimeout(grace);
        grace=undefined;
      }else if(state==='failed'||state==='closed')close();
    });
    pc.onDataChannel(dc=>{
      if(!clients.has(client))return dc.close();
      if(dc.getLabel()===motionLabel&&!motion){
        motion=dc;
        const drop=()=>{if(motion===dc)motion=undefined};
        dc.onClosed(drop);
        dc.onError(drop);
        // The optional stream is strictly downstream. Never accept controls here.
        dc.onMessage(()=>dc.close());
        record?.('移动通道已建立');
        return;
      }
      if(channel||dc.getLabel()!==channelLabel)return dc.close();
      channel=dc;
      record?.('数据通道已建立');
      dc.onClosed(close);
      dc.onError(()=>close());
      dc.setBufferedAmountLowThreshold(64*1024);
      dc.onBufferedAmountLow(()=>{
        if(!clients.has(client)||!seat)return;
        seat.socket.writableNeedDrain=false;
        seat.socket.emit('drain');
      });
      dc.onMessage(raw=>{
        if(!clients.has(client))return;
        if(typeof raw!=='string'||Buffer.byteLength(raw)>messageLimit||raw===leaveFrame)return close(true);
        // Do not let a second join bypass an invite while admission is pending.
        if(!first&&initial)return close(true);
        if(first){
          first=false;
          let join;
          try{join=JSON.parse(raw)}catch{return close(true)}
          if(join?.type==='resume'){
            seat=sessions.resume(join.key,client,join.instance,scope);
            record?.(seat?'原席位已接管':'恢复凭据失效');
            if(!seat)client.send({type:'room_error',message:'原席位已失效，请重新进房。'});
            return;
          }
          if(join?.type!=='join')return close(true);
          if(scope){
            if(join.mode!=='join'||join.instance!==undefined&&join.instance!==scope){
              client.send({type:'room_error',message:'邀请只适用于原房间。'});
              return;
            }
            raw=JSON.stringify({...join,instance:scope});
          }
          seat=sessions.create(id,client,join.recoverable===true,leave,change);
          if(!seat)return void client.send({type:'room_error',message:'试玩人数已满。'});
          record?.('收到首条进房消息');
        }
        if(!seat)return close(true);
        handle(seat,raw);
      });
    });
    try{pc.setRemoteDescription(offer,'offer')}catch{close()}
  }
  return {accept,exit:sessions.exit,close(){
    stopped=true;
    for(const client of clients)client.close();
    sessions.close();
    cleanup();
  }};
}

import {motionLabel,disconnectGraceMs,channelLabel,directPath,stun,icePath,stunPort,gatherMs,exchangeMs,channelMs,statusPath,joinStages,type JoinStage,type StunAddresses} from '../../packages/protocol/direct.ts';

// Use only the selected pair. The tunnel address and the list of gathered
// candidates say nothing about the route actually carrying game messages.
export function selectedRoute(stats:RTCStatsReport){
  let pair;
  for(const item of stats.values()){
    if(item.type==='transport'&&item.selectedCandidatePairId){
      pair=stats.get(item.selectedCandidatePairId);
      break;
    }
    if(item.type==='candidate-pair'&&item.state==='succeeded'&&item.selected)pair=item;
  }
  if(!pair)return '';
  const local=stats.get(pair.localCandidateId),remote=stats.get(pair.remoteCandidateId);
  const protocol=(local?.protocol||remote?.protocol)?.toUpperCase();
  for(const address of [remote?.address,remote?.ip,local?.address,local?.ip]){
    if(typeof address!=='string')continue;
    const family=/^(?:::ffff:)?\d+(\.\d+){3}$/i.test(address)?'IPv4':address.includes(':')?'IPv6':'';
    if(family)return [family,protocol].filter(Boolean).join(' · ');
  }
  return protocol||'';
}

type Progress=(message:string)=>void;

export async function discoverStun(signal:AbortSignal){
  try{
    const response=await fetch(icePath,{signal:AbortSignal.any([signal,AbortSignal.timeout(1800)]),redirect:'error'});
    if(response.ok){
      const {ipv4,ipv6}:StunAddresses=await response.json();
      if(ipv6&&/^[23][a-f0-9:]+$/i.test(ipv6)&&ipv6.includes(':')){
        const v4=ipv4&&/^\d{1,3}(\.\d{1,3}){3}$/.test(ipv4)?'stun:'+ipv4+':'+stunPort:stun;
        return [v4,'stun:['+ipv6+']:'+stunPort];
      }
    }
  }catch{} // Older deployments or a slow tunnel can still use system DNS.
  return [stun];
}

export function gatherCandidates(pc:RTCPeerConnection,signal:AbortSignal,remote:boolean,dual=false){
  if(pc.iceGatheringState==='complete'||signal.aborted)return Promise.resolve();
  return new Promise<void>(resolve=>{
    const timer=setTimeout(done,gatherMs(remote));
    let grace:ReturnType<typeof setTimeout>|undefined;
    function done(){
      clearTimeout(timer);
      clearTimeout(grace);
      pc.onicecandidate=null;
      pc.onicegatheringstatechange=null;
      signal.removeEventListener('abort',done);
      resolve();
    }
    // A silent stack must not stall a working one. Still give late mappings
    // a chance, and use the full collection window on retry.
    if(dual){
      const mapped=()=>{grace??=setTimeout(done,1100)};
      pc.onicecandidate=event=>{if(event.candidate?.type==='srflx')mapped()};
      if(pc.localDescription?.sdp.includes(' typ srflx'))mapped();
    }
    pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==='complete')done()};
    signal.addEventListener('abort',done,{once:true});
  });
}

class PermanentFailure extends Error {}
class StageTimeout extends Error {}

// One best-effort result per attempt, never on the game tick. Network
// failures must not block retry, and the original error stays on the screen.
function joinTrace(remote:boolean){
  const id=crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8,'0');
  let attempt=0,start=0,reported=false;
  let stage:JoinStage='gather';
  function headers(){
    return {'X-Valley-Attempt':id+'-'+attempt,'X-Valley-Ms':String(Math.round(performance.now()-start))};
  }
  function finish(result:'timeout'|'failed'|'cancel'|'ok'){
    if(!remote||reported||!attempt)return;
    reported=true;
    void fetch(statusPath,{method:'POST',redirect:'error',keepalive:true,
      headers:{...headers(),'X-Valley-Stage':stage,'X-Valley-Result':result}}).catch(()=>{});
  }
  return {id,headers,finish,phase(value:JoinStage){stage=value},
    begin(){attempt++;start=performance.now();reported=false;stage='gather'}};
}

// An attempt ends at channel.open. Only the winner is allowed to send join.
function openChannel(pc:RTCPeerConnection,signal:AbortSignal,remote:boolean,progress:Progress,trace:ReturnType<typeof joinTrace>,dual:boolean,onLost:()=>void){
  const channel=pc.createDataChannel(channelLabel,{ordered:true});
  let motion:RTCDataChannel|undefined;
  try{motion=pc.createDataChannel(motionLabel,{ordered:false,maxRetransmits:0})}
  catch{} // Browsers that reject partial reliability keep the ordered path.
  return new Promise<{channel:RTCDataChannel;motion?:RTCDataChannel}>((resolve,reject)=>{
    let timer:ReturnType<typeof setTimeout>,stage:string;
    function begin(key:JoinStage,ms:number){
      trace.phase(key);
      stage=joinStages[key];
      progress(stage+'…');
      clearTimeout(timer);
      timer=setTimeout(()=>{cleanup();reject(new StageTimeout(stage+'超时'))},ms);
    }
    function cleanup(){
      clearTimeout(timer);
      channel.removeEventListener('open',opened);
      channel.removeEventListener('error',failed);
      channel.removeEventListener('close',failed);
      signal.removeEventListener('abort',failed);
    }
    function fail(message:string,permanent=false){
      cleanup();
      reject(permanent?new PermanentFailure(message):new Error(message));
    }
    function failed(){fail(stage+'失败')}
    let connected=false;
    function opened(){
      connected=true;
      cleanup();
      resolve({channel,motion});
    }
    channel.addEventListener('open',opened);
    channel.addEventListener('close',failed);
    channel.addEventListener('error',failed);
    signal.addEventListener('abort',failed);
    let grace:ReturnType<typeof setTimeout>|undefined;
    const lose=()=>{
      if(signal.aborted)return;
      // Local pc.close() need not dispatch a channel close event.
      if(connected)onLost();
      else failed();
    };
    signal.addEventListener('abort',()=>clearTimeout(grace),{once:true});
    pc.onconnectionstatechange=()=>{
      if(pc.connectionState==='failed')lose();
      else if(pc.connectionState==='disconnected')grace??=setTimeout(lose,disconnectGraceMs);
      else if(pc.connectionState==='connected'){
        clearTimeout(grace);
        grace=undefined;
      }
    };
    async function negotiate(){
      begin('gather',gatherMs(remote)+3000);
      await pc.setLocalDescription(await pc.createOffer());
      await gatherCandidates(pc,signal,remote,dual);
      if(signal.aborted)return;
      const body=pc.localDescription?.sdp;
      if(!body?.includes('a=candidate:'))return fail('未找到可用的直连地址');
      begin('exchange',exchangeMs);
      const response=await fetch(directPath,{method:'POST',headers:{'Content-Type':'application/sdp',...trace.headers()},body,signal,redirect:'error'});
      if(signal.aborted)return;
      if(response.status===403)return fail('邀请已失效，请重新打开完整邀请链接。',true);
      if(!response.ok)return fail('协商请求失败（HTTP '+response.status+'）',response.status>=400&&response.status<500&&response.status!==408);
      const sdp=await response.text();
      if(signal.aborted)return;
      await pc.setRemoteDescription({type:'answer',sdp});
      if(!signal.aborted&&channel.readyState!=='open')begin('channel',channelMs);
    }
    negotiate().catch(failed);
  });
}

export function browserPeer(disconnect:()=>void,progress:Progress,onLost:()=>void){
  const remote=location.hostname.endsWith('.trycloudflare.com');
  const trace=joinTrace(remote);
  const request=new AbortController();
  const {signal}=request;
  let pc:RTCPeerConnection;
  window.addEventListener('pagehide',event=>{if(!event.persisted)disconnect()},{signal});
  function close(flush=false){
    trace.finish('cancel');
    request.abort();
    if(flush&&pc){
      const draining=pc;
      setTimeout(()=>draining.close(),500);
    }else pc?.close();
  }
  async function dial(){
    let urls:string[]=[];
    if(remote){
      progress('获取直连配置…');
      urls=await discoverStun(signal);
    }
    for(let attempt=0; ;attempt++){
      if(signal.aborted)throw Error('已取消进房');
      trace.begin();
      const controller=new AbortController();
      const abort=()=>controller.abort();
      signal.addEventListener('abort',abort,{once:true});
      try{
        try{pc=new RTCPeerConnection({iceServers:urls.map(url=>({urls:url}))})}
        catch(error){
          if(urls.length<2)throw error;
          urls=[stun];
          pc=new RTCPeerConnection({iceServers:[{urls:stun}]});
        }
        const channels=await openChannel(pc,controller.signal,remote,
          label=>progress((attempt?'重试中 · ':'')+label),trace,!attempt&&urls.length===2,onLost);
        channels.channel.addEventListener('close',()=>{trace.finish('failed');close()},{once:true});
        report();
        return channels;
      }catch(error){
        signal.removeEventListener('abort',abort);
        controller.abort();
        pc?.close();
        if(signal.aborted)throw Error('已取消进房');
        trace.finish(error instanceof StageTimeout?'timeout':'failed');
        if(error instanceof PermanentFailure)throw error;
        const reason=error instanceof Error?error.message:'连接异常';
        if(attempt)throw Error('WebRTC 直连失败，'+reason+'，已重试一次。');
        progress(reason+'，即将自动重试…');
        await new Promise<void>(resolve=>{
          const timer=setTimeout(resolve,600);
          signal.addEventListener('abort',()=>{clearTimeout(timer);resolve()},{once:true});
        });
      }
    }
  }
  let route='',serverFamily='',pending=false,next=0;
  function report(){
    // Poll only while displaying the performance overlay. Do not expose IPs.
    if(!pending&&performance.now()>=next&&!request.signal.aborted){
      pending=true;
      next=performance.now()+3000;
      pc.getStats().then(stats=>{route=selectedRoute(stats)}).catch(()=>{}).finally(()=>{pending=false});
    }
    const selected=serverFamily?serverFamily+' · UDP':route;
    return 'WebRTC 直连 · '+(/^IPv[46]/.test(selected)?selected:'IP 版本未知 · '+(selected||'UDP'));
  }
  return {ready:dial(),close,report,trace,
    get interrupted(){return pc?.connectionState==='disconnected'},
    observeFamily(value:unknown){
      if(value==='IPv4'||value==='IPv6')serverFamily=value;
    }
  };
}

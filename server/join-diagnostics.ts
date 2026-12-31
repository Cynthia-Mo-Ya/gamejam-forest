import type {IncomingMessage} from 'node:http';
import {joinStages,type JoinStage} from '../packages/protocol/direct.ts';

export type JoinLog=(line:string)=>void;
function traceId(req:IncomingMessage){
  const id=req.headers['x-valley-attempt'];
  return typeof id==='string'&&/^[a-f0-9]{8}-[12]$/.test(id)?id:undefined;
}
function elapsed(req:IncomingMessage){
  const ms=req.headers['x-valley-ms'];
  return typeof ms==='string'&&/^\d{1,6}$/.test(ms)?Number(ms):undefined;
}

// Never interpolate SDP, request paths, exception strings or game payloads.
export function traceJoin(req:IncomingMessage,write:JoinLog,id:string){
  const key=traceId(req)??id;
  const start=performance.now();
  const ms=elapsed(req);
  const record=(event:string)=>write('['+key+'] 服务端 +'+Math.round(performance.now()-start)+'ms '+event);
  record('收到协商请求'+(ms===undefined?'':'，浏览器收集地址用时 '+ms+'ms'));
  return record;
}

export function clientResult(req:IncomingMessage,write:JoinLog){
  const key=traceId(req),ms=elapsed(req);
  const stage=req.headers['x-valley-stage'],result=req.headers['x-valley-result'];
  const labels={timeout:'超时',failed:'失败',ok:'完成',cancel:'主动取消'};
  if(!key||ms===undefined||typeof stage!=='string'||!Object.hasOwn(joinStages,stage)||
    typeof result!=='string'||!Object.hasOwn(labels,result))return false;
  write('['+key+'] 浏览器 +'+ms+'ms '+joinStages[stage as JoinStage]+' · '+labels[result as keyof typeof labels]);
  return true;
}

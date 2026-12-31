import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {once} from 'node:events';
import {WebSocket} from 'ws';
import {readOffer,selectedFamily,serverStun} from './direct-peer.ts';
import {directPath,offerLimit,stun} from '../packages/protocol/direct.ts';
import {startGameServer} from './lan-server.ts';
import {trialAccess} from './trial-access.ts';

test('开服端只在双方均有公网 IPv6 时优先选择 IPv6 STUN，保留 IPv4 和域名退路',()=>{
  const addresses={ipv4:'192.0.2.7',ipv6:'2001:db8::7'};
  const offer=address=>'a=candidate:1 1 udp 100 '+address+' 5000 typ srflx\r\n';
  const dual=offer('192.0.2.10')+offer('2001:db8::10');
  assert.deepEqual(serverStun(addresses,dual,false,true),{hostname:addresses.ipv6,port:3478});
  for(const [sdp,retry,v6] of [[dual,true,true],[dual,false,false],[offer('192.0.2.10'),false,true],
    [offer('fe80::1'),false,true],[offer('peer.local'),false,true]]){
    assert.deepEqual(serverStun(addresses,sdp,retry,v6),{hostname:addresses.ipv4,port:3478});
  }
  assert.equal(serverStun({},dual,false,true),stun);
});

test('协商仅接收单个 UDP 数据媒体段，分片合计不能超过上限',async()=>{
  const sdp='v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n';
  const parse=text=>readOffer(Readable.from([Buffer.from(text.slice(0,10)),Buffer.from(text.slice(10))]));
  assert.equal(await parse(sdp),sdp);
  for(const invalid of ['bad',sdp+'m=audio 9 UDP/TLS/RTP/SAVPF 111\r\n',sdp.repeat(2),
    sdp.replace('UDP','TCP'),sdp+'a='.padEnd(offerLimit,'x')])assert.equal(await parse(invalid),undefined);
});

test('试玩 HTTP 协商需要同源邀请，普通网页服拒绝游戏 WebSocket',async t=>{
  const trial=trialAccess({version:'1',audience:'player',paths:['/']});
  const host='forest-demo.trycloudflare.com',origin='https://'+host;
  const key=trial.activate(origin).split('#invite=')[1];
  const server=await startGameServer({host:'127.0.0.1',port:0,quiet:true,trial});
  t.after(()=>server.close());
  const base='http://127.0.0.1:'+server.port;
  const {request}=await import('node:http');
  function post(path,headers){
    return new Promise((resolve,reject)=>{
      request(base+path,{method:'POST',headers:{host,origin,'content-type':'application/sdp',...headers}},res=>{
        res.resume();
        resolve(res);
      }).on('error',reject).end('invalid');
    });
  }
  const cookie=(await post('/api/invite',{'x-valley-invite':key})).headers['set-cookie'][0].split(';')[0];
  for(const denied of [{},{cookie,origin:'https://wrong.example'},{cookie,'content-type':'text/plain'}])
    assert.equal((await post(directPath,denied)).statusCode,403);
  assert.equal((await post(directPath,{cookie})).statusCode,400);
  const ws=new WebSocket(base.replace('http','ws')+'/ws',{headers:{host,origin,cookie}});
  await assert.rejects(once(ws,'open'),/403/);
});

test('网关只回报实际选中候选的地址族，识别映射地址并允许缺失',()=>{
  const pair=(remote,local='?')=>selectedFamily({remote:{address:remote},local:{address:local}});
  assert.equal(selectedFamily(null),undefined);
  assert.equal(pair('a.local'),undefined);
  assert.equal(pair('192.0.2.1'),'IPv4');
  assert.equal(pair('::ffff:192.0.2.1'),'IPv4');
  assert.equal(pair('2001:db8::1'),'IPv6');
  assert.equal(pair('?','2001:db8::2'),'IPv6');
});

test('进房诊断只收同源受邀浏览器的阶段码、编号与耗时，不记录身份或原始报文',async t=>{
  const trial=trialAccess({version:'1',audience:'player',paths:['/']});
  const host='forest-demo.trycloudflare.com',origin='https://'+host;
  const key=trial.activate(origin).split('#invite=')[1],logs=[];
  const server=await startGameServer({host:'127.0.0.1',port:0,quiet:true,trial,joinLog:s=>logs.push(s)});
  t.after(()=>server.close());
  const {request}=await import('node:http');
  function post(path,headers){
    return new Promise((resolve,reject)=>{
      request('http://127.0.0.1:'+server.port+path,{method:'POST',headers:{host,origin,...headers}},res=>{
        res.resume();
        resolve(res);
      }).on('error',reject).end();
    });
  }
  const cookie=(await post('/api/invite',{'x-valley-invite':key})).headers['set-cookie'][0].split(';')[0];
  const data={'x-valley-attempt':'abcd1234-2','x-valley-stage':'channel','x-valley-ms':'10201','x-valley-result':'timeout'};
  const path='/api/direct-status';
  assert.equal((await post(path,data)).statusCode,403);
  assert.equal((await post(path,{...data,cookie,origin:'https://other.example'})).statusCode,403);
  assert.equal((await post(path,{...data,cookie,'x-valley-stage':key})).statusCode,400);
  assert.equal((await post(path,{...data,cookie,'x-valley-attempt':'192.0.2.1'})).statusCode,400);
  assert.equal((await post(path,{...data,cookie})).statusCode,204);
  assert.deepEqual(logs,['[abcd1234-2] 浏览器 +10201ms 建立 WebRTC 数据通道 · 超时']);
});

test('异常失联保留席位十五秒，恢复和退出凭证均限原房间且不可重放',async t=>{
  const {directSessions}=await import('./direct-sessions.ts');
  const {recoveryMs}=await import('../packages/protocol/direct.ts');
  t.mock.timers.enable({apis:['setTimeout']});
  const trial=trialAccess({version:'1',audience:'player',paths:['/']});
  const sessions=directSessions(trial);
  const changes=[],sent=[];
  const a={send(data){sent.push(data)},close(){}},b={...a};
  const welcome={type:'welcome',room:'森林',instance:'room-a',inputVersion:2};
  const seat=sessions.create('p1',a,true,()=>changes.push('leave'),(player,state)=>{
    changes.push(state);
    if(state==='resume')player.send(welcome);
  });
  seat.send(welcome);
  const first=sent.at(-1);
  assert.notEqual(first.resumeKey,first.invite);
  assert.notEqual(first.resumeKey,first.leaveKey);
  seat.detach(a,false);
  t.mock.timers.tick(recoveryMs-1);
  assert.deepEqual(changes,['pause']);
  assert.equal(sessions.resume(first.invite,b,'room-a'),undefined);
  assert.equal(sessions.resume(first.resumeKey,b,'room-b'),undefined);
  assert.equal(sessions.resume(first.resumeKey,b,'room-a','room-b'),undefined);
  assert.equal(sessions.resume(first.resumeKey,b,'room-a','room-a'),seat);
  const second=sent.at(-1);
  assert.equal(second.invite,first.invite);
  assert.notEqual(second.resumeKey,first.resumeKey);
  assert.equal(sessions.resume(first.resumeKey,a,'room-a'),undefined);
  sessions.exit(first.leaveKey);
  sessions.exit(second.leaveKey,'room-b');
  seat.detach(a,true);
  t.mock.timers.tick(recoveryMs);
  assert.deepEqual(changes,['pause','resume']);
  seat.detach(b,false);
  t.mock.timers.tick(recoveryMs);
  assert.deepEqual(changes,['pause','resume','pause','leave']);
  assert.equal(sessions.resume(second.resumeKey,a,'room-a'),undefined);
  sessions.close();
});

test('旧连接尚未关闭也能接管，旧关闭事件不影响新席位，主动离房不延迟',async()=>{
  const {directSessions}=await import('./direct-sessions.ts');
  const sessions=directSessions(),sent=[];
  const wire={send(data){sent.push(data)},close(){seat.detach(wire,false)}};
  let leaves=0;
  const msg={type:'welcome',room:'森林',instance:'room-a',inputVersion:2};
  const seat=sessions.create('p1',wire,true,()=>leaves++,p=>p.send(msg));
  seat.send(msg);
  const next={...wire,close(){}};
  assert.equal(sessions.resume(sent[0].resumeKey,next,'room-a'),seat);
  assert.equal(leaves,0);
  sessions.exit(sent[1].leaveKey);
  seat.detach(next,true);
  assert.equal(leaves,1);
  assert.equal(sessions.resume(sent[1].resumeKey,wire,'room-a'),undefined);
});

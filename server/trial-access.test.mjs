import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {WebSocket} from 'ws';
import {startLanServer} from './lan-server.ts';
import {trialAccess} from './trial-access.ts';

const host='forest-demo.trycloudflare.com',origin='https://'+host;
const build={audience:'player',version:'12345',paths:['/','/play/hud.css']};
const options={host:'127.0.0.1',port:0,quiet:true};

test('试玩只能在本机临时端口使用封闭的玩家包',async()=>{
  assert.throws(()=>trialAccess({...build,audience:'dev'}));
  const trial=trialAccess(build);
  assert.throws(()=>trial.activate('https://forest-demo.trycloudflare.com.example.org'));
  for(const overrides of [{host:'0.0.0.0'},{development:true},{port:8443},{clientDir:null}])
    await assert.rejects(startLanServer({...options,trial,...overrides}),/公网试玩/);
});

test('试玩邀请同时保护网站、资源、房间及 WebSocket，隐藏局域网和项目文件',async t=>{
  const addresses={ipv4:'192.0.2.7',ipv6:'2001:db8::7'};
  const trial=trialAccess(build,addresses);
  const server=await startLanServer({...options,trial});
  t.after(()=>server.close());
  function request(path,headers={},method='GET'){
    return new Promise((resolve,reject)=>{
      http.request({...options,port:server.port,path,headers:{host,...headers},method},res=>{
        let body='';
        res.setEncoding('utf8').on('data',part=>body+=part).on('end',()=>resolve({status:res.statusCode,headers:res.headers,body}));
      }).on('error',reject).end();
    });
  }
  assert.equal((await request('/')).status,403);
  const link=trial.activate(origin);
  assert.notEqual(trialAccess(build).activate(origin),link);
  const key=link.split('#invite=')[1];
  const page=await request('/?room=demo');
  assert.match(page.body,/好友试玩/);
  assert.ok(!page.body.includes(key));
  assert.match(page.headers['cache-control'],/no-store/);
  for(const path of ['/api/rooms','/api/ice','/play/hud.css','/valley-sw.js'])
    assert.equal((await request(path)).status,403);
  const auth={origin,'x-valley-invite':key};
  for(const invalid of [{origin:'https://other.example'},{'x-valley-invite':'bad'},{host:'localhost'}])
    assert.equal((await request('/api/invite',{...auth,...invalid},'POST')).status,403);
  const login=await request('/api/invite',auth,'POST');
  assert.equal(login.status,204);
  const set=login.headers['set-cookie'][0];
  assert.match(set,/Secure; HttpOnly; SameSite=Lax/);
  const cookie=set.split(';')[0];
  assert.deepEqual(JSON.parse((await request('/api/ice',{cookie})).body),addresses);
  assert.equal((await request('/api/ice',{cookie},'POST')).status,403);
  const local='127.0.0.1:'+server.port;
  assert.equal((await request('/',{host:local,cookie})).status,403);
  assert.equal((await request('/api/invite',{...auth,host:local,origin:'http://'+local},'POST')).status,403);
  const data=await request('/api/rooms',{cookie,'x-valley-probe':'1'});
  assert.deepEqual(JSON.parse(data.body),{rooms:[],lanUrls:[],development:false,incremental:false});
  assert.equal(data.headers['x-valley-instance'],undefined);
  assert.equal((await request('/play/hud.css',{cookie})).status,200);
  for(const path of ['/design/layout.json','/play/boot.ts','/packages/ui/browser.tsx','/server/lan-server.ts','/play/%62oot.ts'])
    assert.equal((await request(path,{cookie})).status,404);
  // An outdated manifest must never fall back to the source entry.
  assert.equal((await request('/',{cookie})).status,503);
  const socket=headers=>new WebSocket('ws://127.0.0.1:'+server.port+'/ws',{headers:{host,...headers}});
  for(const invalid of [{origin},{cookie,origin:'https://other.example'},{cookie}])
    await assert.rejects(once(socket(invalid),'open'),/403/);
  const ws=socket({origin,cookie});
  await once(ws,'open');
  ws.close();
  await once(ws,'close');
});

test('房间邀请限本局，最后一人退出后旧凭据不能加入同名新房',()=>{
  const trial=trialAccess(build);
  const master=trial.activate(origin).split('#invite=')[1];
  const a=trial.room('林场','first'), b=trial.room('林场','first');
  assert.notEqual(a.key,master);
  assert.equal(a.key,b.key);
  function exchange(key){
    let status,cookie;
    const req={method:'POST',headers:{host,origin,'x-valley-invite':key}};
    const res={setHeader(){},writeHead(code,headers){
      status=code;cookie=headers?.['Set-Cookie'].split(';')[0];return this;
    },end(){}};
    trial.allowRequest(req,res,'/api/invite');
    return {status,headers:{cookie}};
  }
  const guest=exchange(a.key);
  assert.equal(guest.status,204);
  assert.equal(trial.scope(guest),'first');
  assert.equal(trial.allowedRoom(guest),'林场');
  a.release();
  assert.equal(exchange(b.key).status,204);
  b.release();
  const next=trial.room('林场','second');
  assert.notEqual(next.key,a.key);
  assert.equal(exchange(a.key).status,403);
  assert.equal(trial.scope(guest),undefined);
  next.release();
});

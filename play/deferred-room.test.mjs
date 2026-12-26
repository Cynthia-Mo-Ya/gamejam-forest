import test from 'node:test';
import assert from 'node:assert/strict';
import {deferredRoom} from './lan/deferred-room.ts';

const admission={mode:'create',room:'木屋',name:'小谷'};
function setup(load){
  const calls=[];
  const session=deferredRoom(client=>{
    calls.push('created');
    return {
      traffic:{enabled:false,sent:0,received:0},connected:false,
      async connect(options){calls.push(options.room);this.connected=true;},
      disconnect(){calls.push('leave');this.connected=false;},
      input(c){calls.push(c);},
      tick(...args){calls.push(args);},
      devChange(...args){calls.push(args);}
    };
  },load);
  return {...session,calls};
}

test('单人进入和调整性能开关都不执行联机模块，切换到多人复用同一次预加载',async()=>{
  let loads=0;
  const {net,calls,preload,createTeamHud,createRemotePlayers}=setup(async()=>{
    loads++;
    return {createTeamHud:value=>value,createRemotePlayers:({scene})=>scene};
  });
  net.traffic.enabled=true;
  assert.equal(net.connected,false);
  assert.equal(loads,0);
  assert.deepEqual(calls,[]);
  preload();
  preload();
  await net.connect(admission);
  assert.equal(loads,1);
  assert.equal(net.connected,true);
  assert.equal(net.traffic.enabled,true);
  assert.equal(createRemotePlayers({scene:'林场'}),'林场');
  assert.equal(createTeamHud('队友'),'队友');
  net.input({jump:true});
  net.tick(.02,false,.025);
  net.devChange('coins',50);
  net.disconnect();
  assert.equal(net.connected,false);
  assert.deepEqual(calls,['created','木屋',{jump:true},[.02,false,.025],['coins',50,undefined],'leave']);
});

test('模块仍在下载时关闭对话框，过期请求不能建房或取消下一次请求',async()=>{
  const {promise,resolve}=Promise.withResolvers();
  const {net,calls}=setup(()=>promise);
  const first=net.connect(admission);
  net.disconnect();
  const second=net.connect({...admission,room:'林间'});
  resolve({});
  await assert.rejects(first,/取消/);
  await second;
  assert.deepEqual(calls,['created','林间']);
});

test('联机模块载入失败不创建连接，失败后能重新发起加载',async()=>{
  let tries=0;
  const {net,calls}=setup(async()=>{
    if(!tries++)throw Error('offline');
    return {};
  });
  await assert.rejects(net.connect(admission),/联机组件加载失败/);
  assert.equal(net.connected,false);
  assert.deepEqual(calls,[]);
  await net.connect(admission);
  assert.equal(tries,2);
  assert.deepEqual(calls,['created','木屋']);
});

test('按需准备队友模型可单独渲染，不建房、不连网，真正进房复用同一份资源',async()=>{
  let loads=0;
  const {prepareViews,net,calls,createRemotePlayers}=setup(async()=>{
    loads++;
    return {createRemotePlayers:({scene})=>scene};
  });
  assert.throws(()=>createRemotePlayers({}),/加载联机组件/);
  await Promise.all([prepareViews(),prepareViews()]);
  assert.equal(createRemotePlayers({scene:'试绘'}),'试绘');
  assert.equal(net.connected,false);
  assert.deepEqual(calls,[]);
  await net.connect(admission);
  assert.equal(loads,1);
  assert.deepEqual(calls,['created','木屋']);
});

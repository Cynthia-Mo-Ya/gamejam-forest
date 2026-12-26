import test from 'node:test';
import assert from 'node:assert/strict';
import {launchMode} from './runtime/launch.ts';

const web = {protocol:'https:', hostname:'127.0.0.1', hash:''};
const file = {protocol:'file:', hostname:'', hash:''};
const player = {multiplayer:true, devServer:false, profile:''};
const embedded = {...player, multiplayer:false};

test('本机和局域网的旧地图书签均进入正常大厅', () => {
  for (const protocol of ['http:', 'https:']) {
    for (const hostname of ['localhost','127.0.0.1','192.168.1.2','[::1]']) {
      for (const hash of ['', '#scene-editor', '#scene-play']) {
        assert.deepEqual(launchMode({protocol,hostname,hash}),player);
      }
    }
  }
});

test('嵌入包由服务器分发时保持单机，进度快捷方式只对本地文件生效', () => {
  for (const hash of ['#new-game', '#full-progress']) {
    assert.deepEqual(launchMode({...file,hash}, {embedded:true}),{...embedded,profile:hash});
    assert.deepEqual(launchMode({...web,hash}, {embedded:true}),embedded);
    assert.deepEqual(launchMode({...web,hash}),player);
  }
});

test('旧快照和自定义页面片段均不能跳过正式地图启动流程', () => {
  for (const hash of ['#scene-editor', '#scene-play', '#home', '#dev']) {
    const stale = {snapshot:{play:true},localEditor:true,editorBuild:true};
    assert.deepEqual(launchMode({...file,hash}, stale),embedded);
    assert.deepEqual(launchMode({...web,hash}, stale),player);
  }
});

test('开发服和同局域网玩家仍可用修改器，网页正式包和嵌入包不开放', () => {
  for (const hostname of [web.hostname,'192.168.1.2']) {
    assert.deepEqual(launchMode({...web,hostname},{devServer:true}),{...player,devServer:true});
    assert.deepEqual(launchMode({...web,hostname}),player);
  }
  assert.deepEqual(launchMode(file,{devServer:true}),embedded);
  assert.deepEqual(launchMode(web,{embedded:true,devServer:true}),embedded);
});

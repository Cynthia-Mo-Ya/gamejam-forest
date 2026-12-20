import test from 'node:test';
import assert from 'node:assert/strict';
import {launchMode} from './launch.js';

const web = {protocol:'http:', hostname:'127.0.0.1', hash:''};
const file = {protocol:'file:', hostname:'', hash:''};

test('本机和局域网共用游戏大厅，只有开发端可进入编辑器', () => {
  assert.equal(launchMode(web, false).multiplayer, true);
  const guest = {...web, hostname:'192.168.1.2', hash:'#scene-editor'};
  const mode = launchMode(guest, false);
  assert.equal(mode.editor, false);
  assert.equal(mode.multiplayer, true);
  assert.equal(launchMode(guest, true).editor, true);
  for (const hash of ['#scene-editor', '#scene-play']) {
    const local = launchMode({...web, hash}, false);
    assert.equal(local.multiplayer, false);
    assert.equal(local.playtest, hash === '#scene-play');
    assert.equal(local.editor, hash === '#scene-editor');
  }
});

test('离线包即使由服务器分发也保持单机，进度快捷方式只对本地文件生效', () => {
  for (const hash of ['#new-game', '#full-progress']) {
    const mode = launchMode({...file, hash}, false, false);
    assert.equal(mode.profile, hash);
    assert.equal(mode.multiplayer, false);
    const hosted = launchMode({...web, hash}, true, false);
    assert.equal(hosted.profile, '');
    assert.equal(hosted.multiplayer, false);
    assert.equal(hosted.development, false);
  }
});

test('导出的场景和试玩按快照启动，返回首页可重新开局', () => {
  const edit = launchMode(file, false, true, {play:false});
  assert.equal(edit.editor, true);
  assert.equal(edit.multiplayer, false);
  const play = launchMode(file, false, true, {play:true});
  assert.equal(play.editor, false);
  assert.equal(play.playtest, true);
  assert.equal(launchMode({...file, hash:'#home'}, false, true, {play:false}).editor, false);
});

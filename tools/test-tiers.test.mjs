import test from 'node:test';
import assert from 'node:assert/strict';
import {plan} from './test-tiers.mjs';

test('开发按测试名或路径精确选取，重复项只跑一次，拼错时失败',async()=>{
  assert.deepEqual(await plan('dev',['hud','play/hud.test.mjs','static-files','timber']),{
    rapier:['play/hud.test.mjs','scene/logic/timber.test.mjs','server/static-files.test.mjs'],cannon:[]
  });
  await assert.rejects(plan('dev',['does-not-exist']),/无法匹配/);
});

test('提交包含快速检查、单人和多人核心场景，同步可追加指定测试',async()=>{
  const dev=await plan('dev'),commit=await plan('commit'),sync=await plan('sync',['quality'],['play/hud.css']);
  for(const name of [...dev.rapier,'play/solo-save.test.mjs','play/lan.test.mjs'])assert.ok(commit.rapier.includes(name));
  for(const name of [...commit.rapier,'play/quality.test.mjs','play/wood-controls.test.mjs'])assert.ok(sync.rapier.includes(name));
  assert.deepEqual(sync.cannon,[]);
  assert.ok(!sync.rapier.includes('play/reach.test.mjs'));
});

test('同步包含改动测试、直接导入和地图慢测，物理变更单独补测 Cannon',async()=>{
  const {rapier,cannon}=await plan('sync',[],['play/log-physics.js','play/health.test.mjs','design/layout.json','play/test-room.mjs']);
  for(const name of ['log-physics','health','reach','lan-log-throw'])assert.ok(rapier.includes('play/'+name+'.test.mjs'));
  assert.ok(cannon.includes('play/log-physics.test.mjs'));
  assert.ok(cannon.every(file=>rapier.includes(file)));
  assert.ok(!cannon.includes('play/hud.test.mjs'));
});

test('共享模拟小改动不会自动触发全林遍历，直接修改慢测仍会执行',async()=>{
  const changes=['play/sim.js','play/harvest.js'];
  const {rapier}=await plan('sync',[],changes);
  assert.ok(rapier.includes('play/harvest.test.mjs'));
  assert.ok(!rapier.includes('play/reach.test.mjs'));
  assert.ok((await plan('sync',[],[...changes,'play/reach.test.mjs'])).rapier.includes('play/reach.test.mjs'));
});

test('同步实时开场会检查道具贴图和原木交接',async()=>{
  const {rapier}=await plan('sync',[],['tools/cg/live.js']);
  assert.ok(rapier.includes('play/opening-props.test.mjs'));
  assert.ok(rapier.includes('play/timber-views.test.mjs'));
});

test('同步打包脚本、擦屏、房间和拆分的模拟时选取对应回归',async()=>{
  for(const [path,tests] of [
    ['tools/pack-scene.mjs',['play/scene-format','play/lan-loading']],
    ['play/opening-wipe.js',['play/opening','play/face-room']],
    ['server/lan-server.mjs',['server/room-trucks']],
    ['play/sim-harvest.js',['play/harvest']],
    ['play/simulation/sim-harvest.js',['play/harvest']],
    ['play/ui/opening-wipe.js',['play/opening','play/face-room']],
    ['play/runtime/title-session.js',['play/opening','play/face-room']],
    ['play/data/restore-scene.js',['play/scene-format']],
    ['play/rules/casino.d.ts',['play/lan-wheel']]
  ]){
    const {rapier}=await plan('sync',[],[path]);
    for(const name of tests)assert.ok(rapier.includes(name+'.test.mjs'),path+' → '+name);
  }
});

test('分层目录仍按同名和功能分组选测，共享模拟补跑第二物理引擎',async()=>{
  for(const [file,name] of [
    ['play/terrain/cliff-geometry.js','rock-jump'],
    ['play/render/forest/felling-view.js','timber-views'],
    ['play/rules/harvest.js','harvest'],
    ['play/lan/lan-socket.js','lan-pose'],
    ['play/protocol/world-wire.js','lan-logs'],
    ['play/runtime/title-session.js','opening'],
  ]){
    const {rapier}=await plan('sync',[],[file]);
    assert.ok(rapier.includes('play/'+name+'.test.mjs'),file);
  }
  const {cannon}=await plan('sync',[],['play/simulation/sim-movement.js']);
  assert.ok(cannon.includes('play/log-physics.test.mjs'));
});

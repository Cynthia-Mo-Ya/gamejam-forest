import test from 'node:test';
import assert from 'node:assert/strict';
import {plan} from './test-tiers.mjs';

test('开发按测试名或路径精确选取，重复项只跑一次，拼错时失败',async()=>{
  assert.deepEqual(await plan('dev',['hud','play/hud.test.mjs','static-files','timber']),{
    rapier:['play/hud.test.mjs','play/timber.test.mjs','server/static-files.test.mjs']
  });
  await assert.rejects(plan('dev',['does-not-exist']),/无法匹配/);
});

test('日常、提交和同步只选相关测试，指定名称时忽略工作区的其他改动',async()=>{
  for(const tier of ['dev','commit','sync']){
    assert.deepEqual(await plan(tier),{rapier:[]});
    assert.deepEqual(await plan(tier,[],['README.md','AGENTS.md','server/说明.md']),{rapier:[]});
    assert.deepEqual(await plan(tier,['quality'],['play/hud.css']),{rapier:['play/quality.test.mjs']});
    assert.deepEqual(await plan(tier,[],['server/authority.test.mjs']),{rapier:['server/authority.test.mjs']});
    const {rapier}=await plan(tier,[],['play/hud.css']);
    assert.ok(rapier.includes('play/wood-controls.test.mjs'));
    for(const name of ['solo-save','lan','reach'])assert.ok(!rapier.includes('play/'+name+'.test.mjs'));
  }
});

test('静态文件和信令变更不会带上房间抽奖和乘车测试',async()=>{
  for(const name of ['static-files','direct-peer']){
    const {rapier}=await plan('dev',[],['server/'+name+'.ts']);
    assert.ok(rapier.includes('server/'+(name==='direct-peer'?'direct':name)+'.test.mjs'));
    for(const suite of ['lan-wheel','lan-passenger'])assert.ok(!rapier.includes('play/'+suite+'.test.mjs'));
  }
});

test('同步包含改动测试、直接导入和地图慢测，物理改动保留相关专项',async()=>{
  const {rapier}=await plan('sync',[],['play/log-physics.js','play/health.test.mjs','design/layout.json','play/test-room.mjs']);
  for(const name of ['log-physics','health','reach','lan-log-throw','cargo','delivery','lan-logs'])
    assert.ok(rapier.includes('play/'+name+'.test.mjs'));
  assert.ok(!rapier.includes('play/hud.test.mjs'));
});

test('共享模拟小改动不会自动触发全林遍历，直接修改慢测仍会执行',async()=>{
  const changes=['packages/simulation/sim.ts','play/harvest.js'];
  const {rapier}=await plan('sync',[],changes);
  assert.ok(rapier.includes('play/harvest.test.mjs'));
  assert.ok(!rapier.includes('play/reach.test.mjs'));
  assert.ok((await plan('sync',[],[...changes,'play/reach.test.mjs'])).rapier.includes('play/reach.test.mjs'));
});

test('同步实时开场会检查道具贴图和原木交接',async()=>{
  for(const path of ['play/opening/live.ts','tools/cg/stage.ts']){
    const {rapier}=await plan('sync',[],[path]);
    assert.ok(rapier.includes('play/opening.test.mjs'));
    assert.ok(rapier.includes('play/opening-props.test.mjs'));
    assert.ok(rapier.includes('play/timber-views.test.mjs'));
  }
});

test('同步打包脚本、擦屏、房间和拆分的模拟时选取对应回归',async()=>{
  for(const [path,tests] of [
    ['tools/pack-scene.mjs',['play/scene-format','play/lan-loading']],
    ['play/opening-wipe.js',['play/opening','play/face-room']],
    ['server/lan-server.ts',['server/room-trucks']],
    ['play/sim-harvest.js',['play/harvest']],
    ['packages/simulation/sim-harvest.ts',['play/harvest']],
    ['play/ui/opening-wipe.ts',['play/opening','play/face-room']],
    ['play/runtime/title-session.ts',['play/opening','play/face-room']],
    ['play/data/restore-scene.ts',['play/scene-format']],
    ['packages/gameplay/casino.d.ts',['play/lan-wheel']],
    ['packages/gameplay/casino.ts',['play/lan-wheel','play/roulette']],
    ['packages/physics/log-grip.ts',['play/shoulder','play/skateboard','play/lan-logs']],
    ['packages/physics/obstacle-grid.ts',['play/rock-jump','play/bear-patrol','play/vehicle-collision']],
    ['play/ui/guidance.ts',['play/navigation','play/ground-guide']]
  ]){
    const {rapier}=await plan('sync',[],[path]);
    for(const name of tests)assert.ok(rapier.includes(name+'.test.mjs'),path+' → '+name);
  }
});

test('分层目录仍按同名和功能分组选测，共享模拟覆盖原木物理',async()=>{
  for(const [file,name] of [
    ['packages/world/cliff-geometry.ts','rock-jump'],
    ['play/render/forest/felling-view.ts','timber-views'],
    ['packages/gameplay/harvest.ts','harvest'],
    ['play/lan/lan-socket.ts','lan-pose'],
    ['packages/protocol/world-wire.ts','lan-logs'],
    ['play/runtime/title-session.ts','opening'],
  ]){
    const {rapier}=await plan('sync',[],[file]);
    assert.ok(rapier.includes('play/'+name+'.test.mjs'),file);
  }
  const {rapier}=await plan('sync',[],['packages/simulation/sim-movement.ts']);
  assert.ok(rapier.includes('play/log-physics.test.mjs'));
});

test('新工作区内容、模拟线程、网络和界面会追加对应测试',async()=>{
  for(const [file,checks] of [
    ['packages/protocol/byte-range.ts',['play/lan-video','server/static-files']],
    ['design/default-scene.json',['play/map-layout','play/published-scene','play/day-cycle','play/forest-paint']],
    ['play/render/scene/palette.ts',['play/forest-paint','play/scene-format','play/map-layout']],
    ['packages/world/layout.ts',['play/map-layout','play/shared-terrain']],
    ['content/vehicles.json',['play/garage','play/market','tests/content']],
    ['content/pets.json',['play/pet-view','play/pet-work']],
    ['content/jeans.json',['play/interiors','play/net-denim']],
    ['packages/simulation/view-delta.ts',['tests/solo-thread','play/game-loop']],
    ['packages/ui/lobby.tsx',['play/cover','play/touch-controls']],
    ['packages/protocol/input.ts',['server/authority','server/websocket','play/lan-pose']],
    ['server/workers/pool.ts',['server/workers','server/authority','play/lan-pose']]
  ]){
    const {rapier}=await plan('sync',[],[file]);
    for(const name of checks)assert.ok(rapier.includes(name+'.test.mjs'),file+' → '+name);
  }
});

test('车辆手感和载重表变化时覆盖相关物理回归与送货',async()=>{
  for(const file of ['packages/gameplay/timber.ts','content/vehicles.json']){
    const {rapier}=await plan('sync',[],[file]);
    assert.ok(rapier.includes('play/delivery.test.mjs'),file);
    assert.ok(rapier.includes('play/log-physics.test.mjs'),file);
    assert.ok(rapier.includes('play/garage.test.mjs'));
    assert.ok(rapier.includes('play/timber.test.mjs'));
  }
});

test('场景入口、流式解压和打包声明的改动会覆盖静态服务与加载回归',async()=>{
  for(const file of ['packed-assets.d.ts','packed-scene.ts','unpack.ts','lan-scene.ts','web-assets.ts','lan-assets.ts','offline-assets.ts']){
    const {rapier}=await plan('sync',[],['play/data/'+file]);
    for(const name of ['lan-loading','static-files','renderer'])assert.ok(rapier.includes('play/'+name+'.test.mjs')||rapier.includes('server/'+name+'.test.mjs'),file);
  }
});

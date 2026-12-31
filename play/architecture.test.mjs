import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

// Inspect all reachable sources, including dynamic imports. No game or DOM
// needs to run to catch a newly introduced dependency.
async function dependencies(entryPoints){
  const {metafile}=await build({entryPoints,platform:'node',format:'esm',
    bundle:true,write:false,metafile:true,outdir:'.work/architecture'});
  return Object.keys(metafile.inputs);
}

test('模拟和房间服务不载入前端、着色器、编辑器或客户端联机代码',async()=>{
  const graph=await dependencies(['server/lan-server.ts','packages/simulation/sim.ts']);
  assert.ok(graph.includes('packages/physics/log-physics.ts'));
  assert.deepEqual(graph.filter(path=>/^play\//.test(path)&&
    !/^play\/vendor\//.test(path)),[]);
});

test('服务端执行共享模拟，不加载玩家的导航、快捷键和操作提示',async()=>{
  const graph=await dependencies(['server/lan-server.ts']);
  assert.ok(graph.includes('packages/simulation/sim-session.ts'));
  for(const name of ['sim','sim-prompts','hints'])assert.ok(!graph.includes('packages/simulation/'+name+'.ts'),name);
});

test('单人游戏和存档可独立加载，不依赖联机或开发工具',async()=>{
  const graph=await dependencies(['play/main.ts','packages/persistence/solo-save.ts']);
  assert.deepEqual(graph.filter(path=>/^play\/(lan\/|protocol\/|net\.(?:js|ts)|dev-tools\.(?:js|ts)|editor\/)|^packages\/(network|protocol)\/|^server\//.test(path)),[]);
});

test('共享模块按声明单向依赖，不可引入平台或测试实现',async()=>{
  const {globSync,readFileSync}=await import('node:fs');
  const packages=new Map();
  for(const file of globSync('packages/*/package.json')){
    const {name,dependencies}=JSON.parse(readFileSync(file,'utf8'));
    const dir=file.split('/')[1];
    assert.equal(name,'@valley/'+dir);
    packages.set(dir,new Set(Object.keys(dependencies??{})));
  }
  function visit(dir,parents){
    assert.ok(!parents.includes(dir),'工作区循环依赖 '+[...parents,dir].join(' → '));
    for(const dep of packages.get(dir)){
      if(!dep.startsWith('@valley/'))continue;
      const target=dep.slice('@valley/'.length);
      assert.ok(packages.has(target),dep);
      visit(target,[...parents,dir]);
    }
  }
  for(const dir of packages.keys())visit(dir,[]);
  const files=globSync('packages/**/*.{js,ts,mjs,tsx}').filter(file=>!file.endsWith('.d.ts'));
  const {metafile}=await build({
    entryPoints:files,bundle:true,write:false,metafile:true,outdir:'.work/boundaries',
    format:'esm',platform:'browser',packages:'external'
  });
  for(const [source,{imports}] of Object.entries(metafile.inputs)){
    if(!source.startsWith('packages/'))continue;
    const owner=source.split('/')[1];
    for(const {path,external} of imports){
      if(/^(content|design)\/.*\.json$|^play\/vendor\/(three\.module|rapier)\.min\.js$/.test(path)) continue;
      let dep;
      if(external)dep=path.split('/')[0];
      else{
        assert.ok(path.startsWith('packages/'),source+' → '+path);
        const target=path.split('/')[1];
        if(target===owner)continue;
        dep='@valley/'+target;
      }
      assert.ok(packages.get(owner).has(dep),source+' 未声明依赖 '+dep);
    }
  }
});

test('发布入口和单人模拟线程都不引入测试求解器，线程不依赖界面或房间',async()=>{
  const player=await dependencies(['play/boot.ts','server/lan-server.ts']);
  assert.deepEqual(player.filter(path=>path.startsWith('play/editor/') || path.startsWith('tests/') || path.startsWith('tools/physics-probe/')),[]);
  const thread=await dependencies(['play/runtime/solo-worker.ts']);
  assert.ok(thread.includes('packages/simulation/solo-ticks.ts'));
  assert.deepEqual(thread.filter(path=>/^(server|tests|packages\/(network|protocol|ui)|play\/(ui|render|lan))\//.test(path)),[]);
});

test('玩家和巡林熊模型共享步态和受击参数，不依赖巡逻寻路、追逐或刚体求解器',async()=>{
  const graph=await dependencies(['play/render/actors/bears.ts','play/render/actors/logger.ts']);
  assert.ok(graph.includes('packages/gameplay/reactions.ts'));
  assert.ok(graph.includes('packages/gameplay/bear-gait.ts'));
  assert.deepEqual(graph.filter(path=>/^packages\/(simulation|physics)\//.test(path)),[]);
});

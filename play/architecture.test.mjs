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
  const graph=await dependencies(['server/lan-server.mjs','play/sim.js']);
  assert.ok(graph.includes('play/physics/log-physics.js'));
  assert.deepEqual(graph.filter(path=>/^play\//.test(path)&&
    !/^play\/(sim\.js$|data\/scene-format\.mjs$|(rules|simulation|physics|terrain|protocol|vendor)\/)/.test(path)),[]);
});

test('单人游戏和存档可独立加载，不依赖联机或开发工具',async()=>{
  const graph=await dependencies(['play/main.js','play/solo/solo-save.js']);
  assert.deepEqual(graph.filter(path=>/^play\/(lan\/|protocol\/|net\.js|dev-tools\.js|editor\/editor\.js)|^server\//.test(path)),[]);
});

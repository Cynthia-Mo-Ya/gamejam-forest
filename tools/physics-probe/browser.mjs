// Run with node tools/physics-probe/browser.mjs. Uses installed Chrome.
// The temporary offline ES modules are measurement fixtures only.
import {build} from 'esbuild';
import {chromium} from 'playwright-core';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const dir=await mkdtemp(join(tmpdir(),'timber-physics-'));
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
  console.log(JSON.stringify({chrome:browser.version()}));
  const engines=['cannon','rapier','tuned'];
  for(const engine of engines){
    const rapier=engine!=='cannon';
    const {outputFiles:[bundle]}=await build({
      stdin:{contents:"import {fixedLoad} from './fixed-load.mjs';globalThis.measure=fixedLoad;",
        resolveDir:import.meta.dirname},bundle:true,minify:true,format:'esm',write:false,
      define:{'process.env.LOG_SHAPE':'"hull"','process.env.SOLVER_ITERS':engine==='tuned'?'1':'4',
        'process.env.PGS_ITERS':engine==='tuned'?'16':'1'},
      plugins:rapier?[{name:'test-solver',setup(api){
        api.onResolve({filter:/cannon-fallback\.js$/},args=>{
          if(args.importer.endsWith('log-physics.js'))return {path:join(import.meta.dirname,'rapier-world.mjs')};
        });
      }}]:[]
    });
    const html='<!doctype html><meta charset="utf-8"><script type="module">'+bundle.text+'</script>';
    console.log(JSON.stringify({engine,bytes:Buffer.byteLength(html),fetchToken:/\bfetch\s*\(/i.test(html)}));
    await writeFile(join(dir,engine+'.html'),html);
  }
  // Rotate order to balance first-run and thermal effects.
  for(let r=0;r<3;r++)for(let j=0;j<3;j++){
    const engine=engines[(r+j)%3];
    const page=await browser.newPage({offline:true});
    page.on('pageerror',e=>console.error(e));
    await page.goto(pathToFileURL(join(dir,engine+'.html')).href);
    await page.waitForFunction(()=>typeof globalThis.measure==='function');
    const result=await page.evaluate(()=>[1,3,12,21].map(globalThis.measure));
    console.log(JSON.stringify({engine,repeat:r,result}));
    await page.close();
  }
}finally{
  await browser.close();
  await rm(dir,{recursive:true,force:true});
}

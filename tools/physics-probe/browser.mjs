// Build isolated, offline benchmarks. The historical solver never needs a
// static URL, and both player and reference use their own matching body API.
import {build} from 'esbuild';
import {chromium} from 'playwright-core';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

async function fixture(engine){
  const historical=engine==='cannon';
  const settings=engine==='tuned'?{iterations:1,pgs:16,legacyMaterials:true}:{};
  const setup=historical?
    "import {World} from '../../tests/reference/world.mjs';":
    `import * as R from '../../play/vendor/rapier.min.js';
     import bytes from '../../play/vendor/rapier.wasm';
     import {rapierWorld} from '../../packages/physics/rapier-world.ts';
     await R.init(bytes);
     const World=rapierWorld(R,${JSON.stringify(settings)});`;
  const {outputFiles:[bundle]}=await build({
    stdin:{contents:`import {measureLoad} from './fixed-load.mjs';
      ${setup}
      globalThis.measure=count=>measureLoad(count,World);`,resolveDir:import.meta.dirname},
    bundle:true,minify:true,format:'esm',write:false,loader:{'.wasm':'binary'},
    plugins:historical?[{name:'baseline-only',setup(api){
      const reference=name=>resolve(import.meta.dirname,'../../tests/reference',name);
      api.onResolve({filter:/\/solver\.ts$/},()=>({path:reference('world.mjs')}));
      api.onResolve({filter:/\/bodies\.ts$/},()=>({path:reference('cannon-es.min.js')}));
    }}]:[]
  });
  return '<!doctype html><meta charset="utf-8"><script type="module">'+bundle.text+'</script>';
}

export async function compare(engines){
  const dir=await mkdtemp(join(tmpdir(),'timber-physics-'));
  const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
  const data=[];
  try{
    for(const engine of engines)await writeFile(join(dir,engine+'.html'),await fixture(engine));
    for(let repeat=0;repeat<3;repeat++)for(let j=0;j<engines.length;j++){
      const engine=engines[(repeat+j)%engines.length];
      const page=await browser.newPage({offline:true});
      page.on('pageerror',e=>console.error(e));
      await page.goto(pathToFileURL(join(dir,engine+'.html')).href);
      await page.waitForFunction(()=>typeof globalThis.measure==='function');
      const rows=await page.evaluate(()=>[1,3,12,21].map(globalThis.measure));
      for(const row of rows){
        assert.equal(row.minimum,row.count,engine+' lost cargo');
        data.push({engine,repeat,...row});
      }
      console.log(engine,repeat+1,rows.map(row=>row.mean.toFixed(3)).join(' / '),'ms');
      await page.close();
    }
    return {chrome:browser.version(),data};
  }finally{
    await browser.close();
    await rm(dir,{recursive:true,force:true});
  }
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
  console.log(JSON.stringify(await compare(['cannon','rapier','tuned'])));

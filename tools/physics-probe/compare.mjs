// Use the shipping WASM file, bindings and solver options. Skip rendering
// and network work during timing, assert equal load throughout every run.
import assert from 'node:assert/strict';
import {withGame} from '../browser-game.mjs';
import {writeFile} from 'node:fs/promises';

await withGame(async (browser,origin)=>{
  const data=[];
  for(let repeat=0;repeat<3;repeat++){
    for(const engine of repeat%2?['rapier','cannon']:['cannon','rapier']){
      const page=await browser.newPage();
      page.on('pageerror',error=>console.error(error));
      await page.route(origin+'/',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8>'}));
      await page.goto(origin);
      const rows=await page.evaluate(async (rapier)=>{
        const {measureLoad}=await import('/tools/physics-probe/fixed-load.mjs');
        const World=rapier?await (await import('/play/physics/rapier.js')).initRapier():undefined;
        return [1,3,12,21].map(count=>measureLoad(count,World));
      },engine==='rapier');
      for(const row of rows){
        assert.equal(row.minimum,row.count,engine+' lost cargo');
        data.push({engine,repeat,...row});
      }
      await page.close();
      console.log(engine,repeat+1,rows.map(row=>row.mean.toFixed(3)).join(' / '),'ms');
    }
  }
  const mean=(engine,count)=>data.filter(r=>r.engine===engine&&r.count===count)
    .reduce((sum,row)=>sum+row.mean,0)/3;
  console.table([1,3,12,21].map(count=>({logs:count,cannon:mean('cannon',count).toFixed(3),
    rapier:mean('rapier',count).toFixed(3)})));
  await writeFile('.work/browser/physics.json',JSON.stringify({chrome:browser.version(),data},null,2)+'\n');
});

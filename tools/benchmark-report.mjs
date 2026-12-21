import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

// Keep each comparison on the same workload, using a fresh browser per
// build. Reverse the order every round to reduce bias from changing load.
export function benchmarkBuilds({root,label,reference,dev}){
  const builds=[{root,label,results:[]}];
  if(reference){
    assert.ok(!dev&&resolve(reference)!==resolve(root),'Provide two different player builds for --reference');
    builds.unshift({root:reference,label:label+'-reference',results:[]});
  }
  return builds;
}

export function checkPlayerBuild(entry){
  assert.match(entry,/^boot-[\w-]+\.js$/,'Build both player bundles with python3 tools/package.py --lan before comparing');
}

export async function saveBenchmark(label,report){
  assert.match(label,/^[a-z0-9_-]+$/i);
  await mkdir('.work/browser',{recursive:true});
  await writeFile('.work/browser/'+label+'.json',JSON.stringify({node:process.version,...report},null,2)+'\n');
}

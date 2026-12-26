import {mkdir,writeFile} from 'node:fs/promises';
import {compare} from './browser.mjs';

const result=await compare(['cannon','rapier']);
const mean=(engine,count)=>result.data.filter(r=>r.engine===engine&&r.count===count)
  .reduce((sum,row)=>sum+row.mean,0)/3;
console.table([1,3,12,21].map(count=>({logs:count,reference:mean('cannon',count).toFixed(3),
  rapier:mean('rapier',count).toFixed(3)})));
await mkdir('.work/browser',{recursive:true});
await writeFile('.work/browser/physics.json',JSON.stringify(result,null,2)+'\n');

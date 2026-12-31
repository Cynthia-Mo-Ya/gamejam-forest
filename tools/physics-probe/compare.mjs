import {mkdir,writeFile} from 'node:fs/promises';
import {compare} from './browser.mjs';

const result=await compare(['rapier']);
console.table([1,3,12,21].map(logs=>{
  const rows=result.data.filter(row=>row.count===logs);
  return {logs,rapier:(rows.reduce((sum,row)=>sum+row.mean,0)/rows.length).toFixed(3)};
}));
await mkdir('.work/browser',{recursive:true});
await writeFile('.work/browser/physics.json',JSON.stringify(result,null,2)+'\n');

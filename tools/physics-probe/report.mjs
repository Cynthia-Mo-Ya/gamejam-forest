// Summarise one or more JSONL files produced by run.mjs. Each vehicle and
// route keeps its own outcome even when the load size changes.
import {readFile} from 'node:fs/promises';
import {basename} from 'node:path';

if(process.argv.length<3)throw Error('Pass the JSONL files from tools/physics-probe/run.mjs');
const result=[];
for(const file of process.argv.slice(2)){
  const rows=(await readFile(file,'utf8')).trim().split(/\r?\n/).map(line=>JSON.parse(line));
  const [first]=rows;
  if(rows.some(row=>row.engine!==first.engine||row.fps!==first.fps||
    row.diameter!==first.diameter||row.throttle!==first.throttle))throw Error('Mixed runs in '+file);
  for(const ride of [...new Set(rows.map(row=>row.ride)),null]){
    const samples=ride?rows.filter(row=>row.ride===ride):rows;
    const sum=k=>samples.reduce((total,r)=>total+r[k],0);
    const mean=k=>+(sum(k)/samples.length).toFixed(3);
    result.push({file:basename(file),ride:ride??'all',trips:samples.length,
      full:samples.filter(r=>r.initial===r.count&&r.count===r.arrived).length,
      logs:sum('count'),loaded:sum('initial'),arrived:sum('arrived'),
      tickMs:mean('mean'),meanP95Ms:mean('p95'),jitterMm:mean('jitter')});
  }
}
console.table(result);

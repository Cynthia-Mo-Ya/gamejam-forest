import {saveBenchmark} from './benchmark-report.mjs';
import {parseArgs} from 'node:util';
import {runEntries,entryOptions} from './entry-probe.mjs';

const {values}=parseArgs({options:entryOptions});
const result=await runEntries(values,async({load})=>{
  const results=[];
  for(const kind of ['first','reload']){
    const data=await load(kind==='reload');
    results.push({...data,load:kind});
    console.log(data.mode,data.round,kind,data.renderer,data.physics,'paint',data.paint,
      'ready',data.ready,'longest',data.longest,'blocking',data.blocking,'max RAF',data.maxRaf,'ms');
  }
  return results;
});
const name=values.label||(values.mobile?'startup-mobile':'startup');
await saveBenchmark(name,result);

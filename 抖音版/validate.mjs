// The local skill can exit 0 on a blocked scan. Inspect the rule details
// and keep its JSON files outside the single-file upload directory.
import {spawnSync} from 'node:child_process';
import {copyFileSync,mkdirSync,mkdtempSync,readFileSync,renameSync,rmSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {unzipSync} from 'fflate';

const out=import.meta.dirname;
const checker=resolve(out,'.agents/skills/interactive-space/scripts/h5-validator');
const strict=process.argv.includes('--strict');
const reports=out+'/.work/'+(strict?'strict':'reports');
const limit=strict?8_388_608:50_000_000;
const zip=out+'/TimberValley.zip';
const archive=readFileSync(zip);
const contents=unzipSync(archive);
assert.deepEqual(Object.keys(contents),['index.html']);
const page=readFileSync(out+'/TimberValley.html');
assert.ok(page.equals(contents['index.html']));
console.log('HTML',page.length,'ZIP',archive.length,'limit',limit);
mkdirSync(reports,{recursive:true});
const temp=mkdtempSync(reports+'/scan-');
try{
  const folder=temp+'/offline';
  mkdirSync(folder);
  copyFileSync(out+'/TimberValley.html',folder+'/index.html');
  for(const [name,source] of [['directory',folder],['zip',zip]]){
    const dest=name==='zip'?temp+'/unpacked':folder;
    const result=spawnSync(process.execPath,[checker,'--required','index.html','--max-size',String(limit),
      '--report','json','--report-name',name,'--output',dest,source],{stdio:'inherit'});
    if(result.error)throw result.error;
    const report=dest+'/'+name+'.json';
    const {rules,summary}=JSON.parse(readFileSync(report,'utf8'));
    renameSync(report,reports+'/'+name+'.json');
    console.log(name,summary,reports+'/'+name+'.json');
    if(result.status!==0||!summary.passed||rules.some(rule=>!rule.valid))process.exitCode=1;
  }
}finally{rmSync(temp,{recursive:true,force:true})}
if(Math.max(archive.length,page.length)>limit){
  console.error('HTML 或 ZIP 超过 '+limit+' 字节，详见 '+reports);
  process.exitCode=1;
}

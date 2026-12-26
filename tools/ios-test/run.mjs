// Xcode + an installed iOS runtime. Own a fresh simulator for this run,
// never boot, modify, install into or shut down a personal simulator.
import {execFileSync,spawn} from 'node:child_process';
import {copyFileSync,mkdirSync,readFileSync,existsSync,unlinkSync} from 'node:fs';
import {resolve} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {parseArgs} from 'node:util';
import assert from 'node:assert/strict';
import {checkCabinImage} from '../cabin-image.mjs';
import {startDevServer} from '../dev.mjs';
import {startGameServer} from '../../server/lan-server.mjs';

const {values}=parseArgs({options:{
  modes:{type:'string',default:'dev,player,offline'},full:{type:'boolean'},trace:{type:'boolean'},
  rounds:{type:'string',default:'1'},
  device:{type:'string',default:'iPhone-17'},runtime:{type:'string'},capture:{type:'boolean'}
}});
const modes=values.modes.split(',');
const rounds=Number(values.rounds);
assert.ok(Number.isSafeInteger(rounds)&&rounds>0,'Expected a positive round count');
assert.ok(modes.every(m=>['dev','player','offline','douyin'].includes(m)));
assert.equal(new Set(modes).size,modes.length,'Choose each edition only once');
const out=resolve('.work/ios'),app=out+'/ValleyScreenCheck.app',bundle='org.local.valley.screenqa';
const run=(tool,...args)=>execFileSync(tool,args,{encoding:'utf8',timeout:240000}).trim();
const sim=(...args)=>run('xcrun','simctl',...args);
// Recording affects the simulator. Keep it opt-in and stop before the
// opening. Analyze the movie separately so ffmpeg never competes with it.
function recordLoading(device,mode){
  const child=spawn('xcrun',['simctl','io',device,'recordVideo','--codec=h264','--force',
    out+'/'+mode+'-loading.mov'],{stdio:['ignore','ignore','inherit']});
  const done=new Promise(resolve=>{
    child.once('error',resolve);
    child.once('exit',(code,signal)=>resolve(code===0||signal==='SIGINT'?null:new Error('simctl recordVideo '+code)));
  });
  return async()=>{
    child.kill('SIGINT');
    const error=await done;
    if(error)throw error;
  };
}
const {runtimes}=JSON.parse(sim('list','runtimes','-j'));
const runtime=runtimes.filter(r=>r.isAvailable&&r.name.startsWith('iOS ')&&(!values.runtime||r.version===values.runtime))
  .sort((a,b)=>b.version.localeCompare(a.version,undefined,{numeric:true}))[0];
assert.ok(runtime,'Install an iOS 17 or later simulator runtime in Xcode');
mkdirSync(app,{recursive:true});
for(const file of ['Info.plist','probe.js'])copyFileSync('tools/ios-test/'+file,app+'/'+file);
if(modes.includes('offline'))copyFileSync('.work/dist/TimberValley.html',app+'/TimberValley.html');
if(modes.includes('douyin'))copyFileSync('抖音版/TimberValley.html',app+'/Douyin.html');
const sdk=run('xcrun','--sdk','iphonesimulator','--show-sdk-path');
run('xcrun','--sdk','iphonesimulator','swiftc','-sdk',sdk,'-target',
  (process.arch==='arm64'?'arm64':'x86_64')+'-apple-ios17.0-simulator','-parse-as-library',
  'tools/ios-test/Probe.swift','-o',app+'/ValleyScreenCheck');
run('codesign','-s','-','--force',app);
const device=sim('create','ValleyCheck-'+process.pid,'com.apple.CoreSimulator.SimDeviceType.'+values.device,runtime.identifier);
assert.match(device,/^[0-9A-F-]{36}$/i);
console.log(runtime.name,values.device,device);
try{
  sim('boot',device);
  sim('bootstatus',device,'-b');
  sim('install',device,app);
  const dir=sim('get_app_container',device,bundle,'data')+'/Documents';
  // A fresh app with a non-persistent web store for every run. Later
  // rounds can still reuse this simulator's graphics driver cache.
  for(let round=1;round<=rounds;round++)for(const mode of modes){
    const label=rounds===1?mode:mode+'-'+round;
    const options={host:'127.0.0.1',port:0,quiet:true};
    const server=['offline','douyin'].includes(mode)?null:await (mode==='dev'?startDevServer:startGameServer)(options);
    let stop;
    try{
      const url=server?'http://127.0.0.1:'+server.port+'/':'file:';
      if(mode==='player'){
        const {entry}=JSON.parse(readFileSync('.work/lan/manifest.json','utf8'));
        assert.ok((await (await fetch(url)).text()).includes('/_lan/'+entry),'Rebuild the LAN client first');
      }
      const file=dir+'/'+mode+'.json',deadline=Date.now()+420000;
      if(existsSync(file))unlinkSync(file);
      sim('launch',device,bundle,mode,url,values.full?'full':'skip',values.trace?'trace':'normal');
      let count=0;
      for(;;){
        assert.ok(Date.now()<deadline,'iOS probe timed out in '+mode);
        await wait(500);
        if(!existsSync(file))continue;
        const events=JSON.parse(readFileSync(file,'utf8'));
        if(events.length===count)continue;
        if(values.capture&&count===0)stop=recordLoading(device,label);
        if(stop&&events.some(e=>e.name==='menu')){
          await stop();
          stop=null;
        }
        for(const row of events.slice(count))console.log(label,JSON.stringify(row));
        count=events.length;
        copyFileSync(file,out+'/'+label+'.json');
        const error=events.find(row=>row.name==='fail');
        if(error||events.at(-1).name==='pass'){
          sim('io',device,'screenshot',out+'/'+label+'.png');
          assert.ok(!error,error?.text);
          await checkCabinImage(out+'/'+label+'.png');
          break;
        }
      }
      sim('terminate',device,bundle);
    }finally{
      try{await stop?.()}finally{await server?.close()}
    }
  }
}finally{
  try{sim('shutdown',device)}finally{sim('delete',device)}
}

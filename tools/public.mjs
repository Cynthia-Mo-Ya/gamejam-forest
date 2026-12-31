// The only upstream is a fresh, invitation-only player server on loopback.
// Never tunnel an existing LAN port, which may be running the developer tools.
import {createWriteStream} from 'node:fs';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {readFile,rm,writeFile} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {resolve} from 'node:path';
import {isIP} from 'node:net';
import {parseArgs} from 'node:util';
import {setTimeout as wait} from 'node:timers/promises';
import qrcode from 'qrcode-generator';
import sharp from 'sharp';
import {startGameServer} from '../server/lan-server.ts';
import {trialAccess} from '../server/trial-access.ts';
import {stunHost} from '../packages/protocol/direct.ts';

// Resolve both families explicitly. Some hotspot resolvers hide AAAA records.
async function cloudflareAddress(host,family,timeout){
  const response=await fetch('https://cloudflare-dns.com/dns-query?name='+host+'&type='+(family===6?'AAAA':'A'),{
    headers:{accept:'application/dns-json'},signal:AbortSignal.timeout(timeout),redirect:'error',
  });
  if(!response.ok)return;
  const {Answer}=await response.json();
  return Answer?.find(entry=>entry.type===(family===6?28:1)&&isIP(entry.data)===family)?.data;
}

async function ipv6Edges(){
  const edges=await Promise.allSettled(['region1','region2'].map(region=>cloudflareAddress(region+'.v2.argotunnel.com',6,8000)));
  const addresses=edges.flatMap(edge=>edge.status==='fulfilled'&&edge.value?['--edge','['+edge.value+']:7844']:[]);
  if(!addresses.length)throw Error('无法解析 Cloudflare IPv6 节点，请检查网络或改用 npm run public。');
  return ['--edge-ip-version','6',...addresses];
}

const {values}=parseArgs({options:{ipv6:{type:'boolean'},protocol:{type:'string'}}});
const protocol=values.protocol??process.env.TUNNEL_TRANSPORT_PROTOCOL??'quic';
if(!['http2','quic','auto'].includes(protocol))throw Error('请使用 --protocol auto、quic 或 http2。');
const [edgeArgs,ipv4,ipv6]=await Promise.all([
  values.ipv6?ipv6Edges():[],
  cloudflareAddress(stunHost,4,2500).catch(()=>undefined),
  cloudflareAddress(stunHost,6,2500).catch(()=>undefined),
]);
const trial=trialAccess(JSON.parse(await readFile('.work/lan/manifest.json','utf8')),{ipv4,ipv6});
console.log('STUN 地址解析 · '+(ipv4?'IPv4':'系统域名')+(ipv6?' + IPv6':''));
console.log('对局仅使用 WebRTC 直连，受邀玩家可能看到开服地址。');
const logPath=resolve('.work','direct-'+Date.now()+'.log');
const diagnostics=createWriteStream(logPath,{flags:'wx',mode:0o600});
diagnostics.on('error',()=>console.warn('无法写入进房日志。'));
console.log('进房日志 '+logPath);
let diagnosticBytes=0;
function joinLog(event){
  if(diagnostics.destroyed||diagnostics.writableNeedDrain||diagnosticBytes>=4*1024*1024)return;
  const line=new Date().toISOString()+' '+event+'\n';
  diagnosticBytes+=Buffer.byteLength(line);
  diagnostics.write(line);
}
const game=await startGameServer({host:'127.0.0.1',port:0,quiet:true,trial,joinLog});
const file=resolve('.work','invite-'+game.port+'.png');
const tunnel=spawn('cloudflared',['tunnel',...edgeArgs,'--protocol',protocol,'--url','http://127.0.0.1:'+game.port],{
  stdio:['ignore','pipe','pipe'],
});
let origin,connected=false,stopping=false,printing,wroteImage=false,limited=false;
function stop(){
  if(stopping)return;
  stopping=true;
  tunnel.kill('SIGTERM');
  setTimeout(()=>tunnel.kill('SIGKILL'),5000).unref();
}
for(const signal of ['SIGINT','SIGTERM','SIGHUP'])process.on(signal,stop);

async function announce(link){
  // A registered connection can precede DNS and edge routing by several seconds.
  console.log('正在从公网验证试玩入口…');
  while(!stopping){
    try{
      const response=await fetch(origin,{redirect:'error',signal:AbortSignal.timeout(7000)});
      const body=await response.text();
      if(response.ok&&body.includes('X-Valley-Invite'))break;
    }catch{}
    await wait(1500);
  }
  if(stopping)return;
  clearTimeout(timeout);
  const qr=qrcode(0,'M');
  qr.addData(link);
  qr.make();
  const image=await sharp(Buffer.from(qr.createSvgTag(10,40))).png().toBuffer();
  await writeFile(file,image,{mode:0o600,flag:'wx'});
  wroteImage=true;
  console.log('\n豆豆谷 · 好友试玩（仅分享给受邀玩家）');
  console.log(qr.createASCII(1,4));
  console.log('试玩链接 '+link);
  console.log('二维码 '+file);
  console.log('保留终端并保持电脑联网。按 Ctrl+C 关闭隧道和房间。');
}
const timeout=setTimeout(()=>{
  console.error(printing?'已连接 Cloudflare，但无法从公网正常打开验证页，请检查网络或更换网络后重试。':
    protocol==='quic'?`QUIC 未连接，请检查出站 UDP 7844。网络限制 UDP 时，可运行 npm run public -- ${values.ipv6?'--ipv6 ':''}--protocol http2。`:
    '无法连接 Cloudflare，请检查出站端口 7844。支持 IPv6 的手机热点可尝试 npm run public -- --ipv6。');
  process.exitCode=1;
  stop();
},90000);
function log(line){
  if(/provisioning failed with status 429/i.test(line))limited=true;
  if(line.includes('Registered tunnel connection')){
    const edge=line.match(/location=([a-z0-9]+)/i)?.[1];
    const transport=line.match(/protocol=(quic|http2)/i)?.[1];
    console.log('隧道已连接 · '+(transport??protocol)+' · '+(edge??'节点未知'));
  }
  if(stopping||printing){
    if(!stopping&&/ERR |WRN |Registered tunnel connection/.test(line))console.error(line);
    return;
  }
  origin??=line.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com\b/)?.[0];
  if(line.includes('Registered tunnel connection'))connected=true;
  if(/ERR |WRN |error/i.test(line))console.error(line);
  if(origin&&connected){
    printing=announce(trial.activate(origin)).catch(error=>{
      console.error(error.message);
      process.exitCode=1;
      stop();
    });
  }
}
console.log('正在连接 Cloudflare Quick Tunnel…');
for(const input of [tunnel.stderr,tunnel.stdout])createInterface({input}).on('line',log);
try{
  const [code]=await once(tunnel,'close');
  if(!stopping){
    process.exitCode=1;
    console.error(limited?'Cloudflare 暂时限制了新建临时隧道（429）。请保留正在运行的隧道，稍后再试。':
      '隧道已退出，状态码 '+code+'。请检查网络和 cloudflared 配置后重试。');
  }
}catch(error){
  process.exitCode=1;
  console.error(error.code==='ENOENT'?'请先安装 cloudflared，macOS 可运行 brew install cloudflared。':error.message);
}finally{
  stopping=true;
  clearTimeout(timeout);
  await game.close();
  diagnostics.end();
  await printing;
  if(wroteImage)await rm(file,{force:true});
}

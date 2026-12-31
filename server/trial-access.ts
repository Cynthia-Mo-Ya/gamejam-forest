import {directPath,leavePath,statusPath,icePath,type StunAddresses} from '../packages/protocol/direct.ts';
import {randomBytes} from 'node:crypto';
import type {IncomingMessage, ServerResponse} from 'node:http';

// The invitation stays in the URL fragment until this page exchanges it for a
// host-only cookie. It never enters request URLs, referrers or room listings.
const gate = `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<link rel="icon" href="data:,"><title>豆豆谷 · 好友试玩</title>
<style>
body{min-height:100svh;margin:0;display:grid;place-items:center;background:#123c36;color:#fff9dc;font:16px system-ui}
main{width:min(520px,84vw);padding:20px 0}h1{margin:0;font-size:26px}
form{display:flex;gap:10px}input,button{font:inherit;border:0;padding:12px;border-radius:10px}
input{min-width:0;flex:1}button{cursor:pointer;font-weight:bold;color:#263c2c;background:#ffca59}
</style><main><h1>豆豆谷 · 好友试玩</h1>
<p id="notice" role="status">请粘贴开服者分享的完整试玩链接，或直接扫描试玩二维码。</p>
<form><input aria-label="完整试玩链接" placeholder="粘贴试玩链接" type="password" required autocomplete="off">
<button>进入林场</button></form></main>
<script>
const notice=document.querySelector('#notice'), input=document.querySelector('input');
async function enter(value){
  const key=new URLSearchParams(value.split('#')[1]).get('invite');
  if(!key){notice.textContent='链接不完整，请向开服者获取本次试玩链接。';return}
  notice.textContent='正在验证邀请…';
  try{
    const result=await fetch('/api/invite',{method:'POST',headers:{'X-Valley-Invite':key}});
    if(result.ok){
      const url=new URL(value,location.href);
      if(url.origin===location.origin&&url.searchParams.has('join'))location.replace('/'+url.search);
      else location.reload();
      return
    }
    notice.textContent='邀请已失效，请使用最新的试玩链接。';
  }catch{notice.textContent='无法连接试玩服，请稍后重试。'}
}
document.querySelector('form').onsubmit=e=>{e.preventDefault();enter(input.value.trim())};
if(location.hash){
  const invite=location.hash;
  history.replaceState(null,'',location.pathname+location.search);
  enter(location.href+invite);
}
</script></html>`;

export function trialAccess({version,audience,paths}:{version:string;audience:string;paths:string[]},stunAddresses:StunAddresses={}) {
  if(audience!=='player'||!version||!Array.isArray(paths)||!paths.includes('/'))
    throw Error('需要完整玩家包，请运行 npm run public。');
  const files=new Set([...paths,'/index.html','/valley-sw.js','/api/rooms','/api/health']);
  const invite=randomBytes(18).toString('base64url');
  const cookie='__Host-valley='+randomBytes(24).toString('base64url');
  // A shared link grants only the lifetime of one room, never the launcher key.
  const grants=new Map<string,{key:string;cookie:string;code:string;members:number}>();
  function scope(req:IncomingMessage){
    const cookies=req.headers.cookie?.split(/;\s*/);
    if(!cookies||cookies.includes(cookie))return;
    for(const [instance,grant] of grants)if(cookies.includes(grant.cookie))return instance;
  }
  let host='';
  const matches=(req:IncomingMessage)=>!!host && req.headers.host===host;
  const sameOrigin=(req:IncomingMessage)=>req.headers.origin==='https://'+host;
  const admitted=(req:IncomingMessage)=>req.headers.cookie?.split(/;\s*/).includes(cookie)===true;
  return {
    version,scope,stunAddresses,
    room(code:string,instance:string){
      let grant=grants.get(instance);
      if(!grant){
        grant={code,key:randomBytes(18).toString('base64url'),cookie:'__Host-valley='+randomBytes(24).toString('base64url'),members:0};
        grants.set(instance,grant);
      }
      grant.members++;
      return {key:grant.key,release(){if(--grant.members===0)grants.delete(instance)}};
    },
    allowedRoom(req:IncomingMessage){
      const instance=scope(req);
      return instance?grants.get(instance)?.code:undefined;
    },
    activate(origin:string) {
      if(host || !/^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(origin))throw Error('无效的临时隧道地址');
      host=new URL(origin).host;
      return origin+'/#invite='+invite;
    },
    allowSocket(req:IncomingMessage){
      return matches(req)&&sameOrigin(req)&&admitted(req);
    },
    allowRequest(req:IncomingMessage,res:ServerResponse,path:string){
      res.setHeader('Cache-Control','private, no-store');
      res.setHeader('Cloudflare-CDN-Cache-Control','no-store');
      res.setHeader('Referrer-Policy','no-referrer');
      res.setHeader('X-Frame-Options','DENY');
      res.setHeader('X-Robots-Tag','noindex, nofollow');
      if(!matches(req)){res.writeHead(403).end();return false}
      if(path==='/api/invite'&&req.method==='POST'){
        const key=req.headers['x-valley-invite'];
        const access=key===invite?cookie:[...grants.values()].find(g=>g.key===key)?.cookie;
        if(!sameOrigin(req)||!access){res.writeHead(403).end();return false}
        res.writeHead(204,{'Set-Cookie':access+'; Path=/; Secure; HttpOnly; SameSite=Lax'}).end();
        return false;
      }
      const instance=scope(req);
      const authorized=admitted(req)||!!instance;
      if(path===icePath){
        if(req.method==='GET'&&authorized)
          res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(stunAddresses));
        else res.writeHead(403).end();
        return false;
      }
      if(path===directPath||path===statusPath||path===leavePath){
        if(req.method==='POST'&&sameOrigin(req)&&authorized)return true;
        res.writeHead(403).end();
        return false;
      }
      if(!files.has(path)||!['GET','HEAD'].includes(req.method??'')){res.writeHead(404).end();return false}
      const target=path==='/'&&new URL(req.url!,'https://'+host).searchParams.get('join');
      if(authorized&&(!target||!instance||target===instance))return true;
      if(path==='/'||path==='/index.html')res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(gate);
      else res.writeHead(403).end();
      return false;
    },
  };
}
export type TrialAccess=ReturnType<typeof trialAccess>;

/// <reference lib="webworker" />
import {byteRange} from '../../packages/protocol/byte-range.ts';

declare const self: ServiceWorkerGlobalScope;
declare const __VALLEY_CACHE__: string;
declare const __VALLEY_FILES__: string[];

// Published builds only. No API, room data, saves or credentials enter this cache.
const prefix='valley-web-';
const revision=__VALLEY_CACHE__;
const name=prefix+revision;
const assets=new Set(__VALLEY_FILES__);

self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(name);
  try{
    await cache.addAll([...assets]);
    const html=await cache.match('/');
    // A developer may have rebuilt or switched servers during installation.
    if(html?.headers.get('X-Valley-Build')!==revision)throw Error('页面版本已更新');
  }catch(error){
    await caches.delete(name);
    throw error;
  }
})()));

// Let old tabs finish their game with the worker that installed their version.
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  const old=(await caches.keys()).filter(key=>key.startsWith(prefix)&&key!==name);
  await Promise.all(old.map(key=>caches.delete(key)));
  await self.clients.claim();
})()));

async function fromCache(path: string,request: Request){
  const response=await caches.match(path,{cacheName:name});
  if(!response)return fetch(request);
  // The opening soundtrack is cached whole. Safari probes and seeks via 206.
  const range=request.headers.get('Range');
  if(!range||!path.endsWith('.m4a'))return response;
  const body=await response.blob();
  const part=byteRange(range,body.size);
  if(!part)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+body.size}});
  return new Response(body.slice(part.start,part.end+1),{status:206,headers:{
    'Accept-Ranges':'bytes','Content-Type':body.type,'Content-Length':String(part.length),
    'Content-Range':part.contentRange
  }});
}

self.addEventListener('fetch',event=>{
  const {request}=event;
  if(request.method!=='GET')return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin)return;
  const path=url.pathname==='/index.html'?'/':url.pathname;
  if(!assets.has(path))return;
  if(path==='/'&&request.mode!=='navigate')return;
  // Prefer a current document and styles when online, including when a
  // local developer has switched this origin to a development build.
  if(path.startsWith('/_lan/')||!navigator.onLine)event.respondWith(fromCache(path,request));
  else event.respondWith(fetch(request).catch(()=>fromCache(path,request)));
});

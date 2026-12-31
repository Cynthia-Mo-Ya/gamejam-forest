import assert from 'node:assert/strict';
import {openGame,enterGame,finishEntry,skipOpening} from './browser-game.mjs';

// The source fallback loads more than Chrome's default 250 entries. Grow
// the test buffer before boot so late imports are counted in either mode.
const recordModules=()=>performance.setResourceTimingBufferSize(4096);

// Service Worker population can cache every module. Check only module
// requests initiated by the actual document.
const roomScripts=page=>page.evaluate(()=>performance.getEntriesByType('resource')
  .filter(entry=>entry.initiatorType==='script' && /\/room-client(?:-[A-Z0-9]+)?\.(?:js|ts)$/.test(new URL(entry.name).pathname)).length);
const simulation=page=>page.locator('#view').getAttribute('data-simulation');
const pose=page=>page.evaluate(()=>{
  const {x,y,dayTime}=testRun.state;
  return {x,y,dayTime};
});

// Reload the URL with Chrome offline, bypassing the normal network entirely.
// Room APIs must remain unavailable even though the whole solo game still runs.
export async function offlineWeb(browser,base) {
  const {page,clean}=await openGame(browser,base+'/?test&simulation=worker&renderer=webgl',{init:recordModules});
  await page.waitForFunction(()=>document.documentElement.dataset.offline==='ready',{},{timeout:30000});
  await enterGame(page);
  assert.equal(await simulation(page),'worker');
  assert.equal(await roomScripts(page),0);
  await page.keyboard.press('F2');
  assert.equal(await page.locator('.rg-dev,.rg-dev-open').count(),0);
  const before=await pose(page);
  await page.keyboard.down('KeyS');
  await page.waitForFunction(()=>testRun.state.dayTime>.8);
  await page.keyboard.up('KeyS');
  await page.keyboard.press('Escape');
  await page.locator('.rg-manual[open] .rg-return-title').waitFor();
  const saved=await pose(page);
  assert.ok(Math.hypot(saved.x-before.x,saved.y-before.y)>1);
  await clean();
  await page.context().setOffline(true);
  await page.locator('.rg-return-title').click();
  await page.locator('.rg-sign button[data-action=solo]:enabled').waitFor({timeout:30000});
  assert.equal(await page.evaluate(()=>navigator.onLine),false);
  const checks=await page.evaluate(async()=>{
    const data=await fetch('/assets/cinematics/opening.m4a',{headers:{Range:'bytes=2-9'}});
    const partial=await fetch('/assets/cinematics/opening.m4a',{headers:{Range:'bytes=-5'}});
    const end=await partial.arrayBuffer();
    const keys=await caches.keys();
    const entries=(await Promise.all(keys.map(async key=>(await caches.open(key)).keys()))).flat();
    return {code:data.status,length:(await data.arrayBuffer()).byteLength,
      suffix:[partial.status,end.byteLength,partial.headers.get('Content-Range')],
      cached:entries.map(r=>new URL(r.url).pathname)};
  });
  assert.equal(checks.code,206);
  assert.equal(checks.length,8);
  const size=Number(checks.suffix[2].split('/')[1]);
  assert.ok(size>512);
  assert.deepEqual(checks.suffix,[206,5,`bytes ${size-5}-${size-1}/${size}`]);
  assert.equal(checks.cached.some(p=>p.startsWith('/api/')||p==='/ws'),false);
  assert.ok(checks.cached.includes('/play/vendor/rapier.wasm'));
  await page.locator('.rg-sign button[data-action=party]').click();
  await page.locator('.rg-sign button[data-action=join]').click();
  await page.locator('.rg-offline[open]').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.rg-offline[open]').waitFor({state:'hidden'});
  await page.keyboard.press('Escape');
  await page.locator('.rg-sign button[data-action=solo]').click();
  await page.locator('.rg-sign button[data-action=continue]').click();
  await skipOpening(page);
  await finishEntry(page,true);
  assert.equal(await simulation(page),'worker');
  assert.equal(await roomScripts(page),0);
  const after=await pose(page);
  assert.ok(Math.hypot(after.x-saved.x,after.y-saved.y)<.01);
  await page.waitForFunction(()=>testRun.state.dayTime>.25);
  await clean();
  // Chrome logs a console error for the expected 416. Send this deliberate
  // failure from its own controlled document, keeping the game error-free.
  const [probe]=await Promise.all([
    page.waitForEvent('popup'),
    page.evaluate(()=>{window.open('/manifest.json','_blank')})
  ]);
  try{
    await probe.waitForLoadState('domcontentloaded');
    assert.equal(await probe.evaluate(()=>navigator.onLine),false);
    const invalid=await probe.evaluate(async()=>{
      const data=await fetch('/assets/cinematics/opening.m4a',{headers:{Range:'bytes=20-3'}});
      return [data.status,data.headers.get('Content-Range'),(await data.arrayBuffer()).byteLength];
    });
    assert.deepEqual(invalid,[416,`bytes */${size}`,0]);
  }finally{await probe.close();}
  await clean();
  await page.close();
  console.log('PASS web cache, offline reload, audio range, worker movement and save/restore');
}

export async function inlineFallback(browser,base){
  const {page,clean}=await openGame(browser,base+'/?test&simulation=worker&renderer=webgl2',{
    init:()=>{
      const RealWorker=window.Worker;
      window.Worker=class extends RealWorker {
        constructor(url,options){
          if(options?.name==='valley-solo')throw new DOMException('模拟禁用独立线程','SecurityError');
          super(url,options);
        }
      };
    }
  });
  await enterGame(page);
  assert.equal(await simulation(page),'inline');
  await page.waitForFunction(()=>testRun.state.dayTime>.3);
  await clean();
  await page.close();
  console.log('PASS single-thread fallback on denied Worker');
}

// Use the real worker pool and a normal player's WebRTC channel. No test command
// moves the authoritative avatar or grants inventory on this server.
export async function authority(browser,base) {
  const game=await openGame(browser,base+'/?test&renderer=webgl',{init:recordModules});
  const {page:a}=game;
  const sockets=[];
  a.on('websocket',socket=>sockets.push(socket.url()));
  await a.evaluate(()=>{
    window.sentTypes=new Set();
    window.acknowledged=0;
    const create=RTCPeerConnection.prototype.createDataChannel;
    RTCPeerConnection.prototype.createDataChannel=function(...args){
      const channel=create.apply(this,args);
      if(args[0]==='valley-v1')window.mainChannel=channel;
      const send=channel.send.bind(channel);
      channel.send=payload=>{sentTypes.add(JSON.parse(payload).type);send(payload)};
      channel.addEventListener('message',({data})=>{
        const msg=JSON.parse(data);
        if(msg.type==='correction')window.acknowledged=msg.seq;
      });
      return channel;
    };
  });
  assert.equal(await roomScripts(a),0);
  const room='满林春色';
  await enterGame(a,{name:'林木',create:room});
  assert.equal(await roomScripts(a),1);
  const guest=await openGame(browser,base+'/?test&renderer=webgl2&room='+encodeURIComponent(room),{mobile:true});
  const b=guest.page;
  await enterGame(b,{name:'谷雨'});
  for(const page of [a,b])await page.waitForFunction(()=>testRun.state.remotePeers?.size===1);
  await a.bringToFront();
  await a.keyboard.press('Tab');
  await a.waitForFunction(()=>!document.pointerLockElement);
  await a.locator('.rg-lan-badge').click();
  assert.deepEqual(await a.locator('.rg-lan-roster li b').allTextContents(),['林木','谷雨']);
  const badge=a.locator('.rg-lan-badge');
  const sheet=a.locator('.rg-lan-drawer');
  assert.equal(await badge.getAttribute('aria-expanded'),'true');
  assert.equal(new URL(await sheet.locator('input').inputValue()).searchParams.get('room'),room);
  assert.equal(await sheet.locator('kbd').count(),3);
  await a.locator('.rg-lan-d-close').click();
  assert.ok(await badge.evaluate(node=>document.activeElement===node));
  await a.keyboard.press('Space');
  await sheet.waitFor({state:'visible'});
  assert.ok(await sheet.locator('.rg-lan-d-close').evaluate(node=>document.activeElement===node));
  await a.keyboard.press('Escape');
  await sheet.waitFor({state:'hidden'});
  assert.equal(await badge.getAttribute('aria-expanded'),'false');
  assert.ok(await badge.evaluate(node=>document.activeElement===node));
  assert.ok(!await a.locator('.rg-manual').isVisible());
  await a.locator('#view').focus();
  const start=await pose(a);
  await a.keyboard.down('KeyS');
  try{
    await a.waitForFunction(y=>testRun.state.y>y+.9,start.y);
  }finally{await a.keyboard.up('KeyS');}
  await b.waitForFunction(y=>[...testRun.state.remotePeers.values()][0].target.y>y+.55,start.y);
  const anchor=await pose(a);
  const confirmation=await a.evaluate(()=>window.acknowledged);
  // Simulate drift in the *local* preview. The correction must undo it.
  await a.evaluate(()=>{testRun.state.x+=9;testRun.state.hp=1;});
  await a.waitForFunction(x=>Math.abs(testRun.state.x-x)<.55&&testRun.state.hp>1,anchor.x);
  assert.deepEqual(sockets,[]);
  const sent=new Set(await a.evaluate(()=>[...sentTypes]));
  assert.ok(await a.evaluate(()=>window.acknowledged)>confirmation);
  assert.ok(sent.has('inputs'));
  assert.deepEqual([...sent].filter(type=>!['join','inputs','clock'].includes(type)),[]);
  // Exercise the complete renderer/physics replica with a dropped connection.
  const before=await a.evaluate(()=>({id:testRun.state.playerId,seq:acknowledged,coins:testRun.state.coins}));
  await a.evaluate(()=>mainChannel.close());
  await a.waitForFunction(seq=>sentTypes.has('resume')&&!document.querySelector('.rg-reconnect')&&acknowledged>seq,before.seq);
  assert.ok(await a.evaluate(({id,coins})=>testRun.state.playerId===id&&testRun.state.coins===coins&&
    testRun.state.remotePeers.size===1&&testRun.state.serverWorld,before));
  assert.ok(await b.evaluate(id=>testRun.state.remotePeers.has(id),before.id));
  assert.ok(Math.abs((await pose(a)).x-anchor.x)<.55);
  console.log('PASS rendered player resumed, retained inventory and peer identity');
  for(const page of [a,b])assert.equal(await page.evaluate(()=>localStorage.getItem('timber-valley.solo.v2')),null);
  await game.clean();
  await a.close();
  await b.waitForFunction(()=>testRun.state.remotePeers?.size===0&&document.querySelector('.rg-lan-star:not([hidden])'));
  await guest.clean();
  await b.close();
  for(let i=0;i<50;i++){
    const {rooms}=await (await fetch(base+'/api/rooms')).json();
    if(!rooms.length)break;
    await new Promise(resolve=>setTimeout(resolve,20));
  }
  assert.deepEqual((await (await fetch(base+'/api/rooms')).json()).rooms,[]);
  console.log('PASS authoritative WebRTC, movement, correction, host migration and room deletion');
}

export async function roomChoices(browser,base) {
  const game=await openGame(browser,base+'/?test&renderer=webgl');
  const {page}=game;
  let rooms=[{code:'大树',hostName:'<i>林场</i>',count:32},{code:'山谷',hostName:'山民',count:1}];
  await page.route('**/api/rooms',route=>route.fulfill({json:{rooms}}));
  await page.locator('[data-action=party]').click();
  await page.locator('[data-action=join]').click();
  // A partial response omitting the economy fields cannot be selected.
  // The next valid reply must work without closing and reopening the dialog.
  await page.locator('.rg-lan-rooms',{hasText:'无法获取房间'}).waitFor();
  assert.equal(await page.locator('.rg-lan-rooms input').count(),0);
  assert.ok(await page.locator('.rg-lan-join').isDisabled());
  rooms=rooms.map(room=>({...room,coins:0,bestOrder:0}));
  await page.locator('.rg-lan-refresh').click();
  const full=page.locator('.rg-lan-rooms input').first(),slot=page.locator('.rg-lan-rooms input').last();
  await full.waitFor({state:'attached'});
  assert.ok(await full.isDisabled());
  assert.equal(await page.locator('.rg-lan-rooms small').first().innerText(),'房主 · <i>林场</i>');
  assert.equal(await page.locator('.rg-lan-rooms i').count(),0);
  const submit=page.locator('.rg-lan-join');
  assert.ok(await submit.isDisabled());
  await slot.check();
  assert.ok(await submit.isEnabled());
  rooms[1].count=2;
  await page.locator('.rg-lan-refresh').click();
  await page.locator('.rg-lan-rooms span',{hasText:'2 人'}).waitFor();
  assert.ok(await slot.isChecked());
  rooms=rooms.slice(0,1);
  await page.locator('.rg-lan-refresh').click();
  await page.locator('.rg-lan-status',{hasText:'已关闭'}).waitFor();
  assert.ok(await submit.isDisabled());
  await page.keyboard.press('Escape');
  await game.clean();
  await page.close();
  console.log('PASS full room, escaped names, room refresh and removed selection');
}

// Exercise actual player URLs. The test harness normally opts out of
// threading because many other scenes drive the simulation directly.
export async function defaultSimulation(browser,base,dev){
  const {page,clean}=await openGame(browser,base+'/?renderer=webgl');
  try{
    await enterGame(page);
    assert.equal(await simulation(page),'worker');
    assert.equal(await page.evaluate(()=>typeof window.testRun),'undefined');
    const workers=page.workers().map(worker=>new URL(worker.url()).pathname);
    assert.ok(workers.some(path=>path.includes('solo-worker')),workers.join(', '));
    await page.keyboard.press('F2');
    if(dev){
      assert.ok(workers.includes('/play/dev/solo-worker.js'));
      const panel=page.locator('.rg-dev[open]');
      await panel.locator('[data-rich]').click();
      await panel.locator('output',{hasText:'已设置本局金币'}).waitFor();
      await page.keyboard.press('F2');
      await panel.waitFor({state:'hidden'});
      await page.locator('.rg-coin[data-amount="9999"]').waitFor();
    }else{
      assert.equal(await page.locator('.rg-dev,.rg-dev-open').count(),0);
    }
    await clean();
    console.log('PASS default solo worker',dev?'development F2':'player without dev tools');
  }finally{
    await page.close();
  }
}

async function threadedDevTools(page) {
  await page.keyboard.press('F2');
  const panel=page.locator('.rg-dev[open]');
  await panel.locator('[name=place]').selectOption('A');
  await panel.locator('[data-go]').click();
  await panel.locator('output',{hasText:'已传送'}).waitFor();
  const start=await pose(page);
  assert.ok(await page.evaluate(()=>{
    const {state,layout:{nodes:{A}}}=testRun;
    return Math.hypot(state.x-A.x,state.y-A.y)<=8;
  }));
  await panel.locator('[data-rich]').click();
  await panel.locator('[data-unlock]').click();
  await panel.locator('[name=guard]').check();
  await panel.locator('[data-weak]').click();
  await page.waitForFunction(()=>{
    const {coins,owned,devInvincible,trees}=testRun.state;
    return devInvincible&&coins===9999&&owned.V.length>0&&trees.some(t=>t.hits===t.wood.hp-1);
  });
  const touched=await page.evaluate(()=>testRun.state.trees.findIndex(t=>t.hits===t.wood.hp-1));
  await panel.locator('[data-restore]').click();
  await page.waitForFunction(i=>testRun.state.trees[i].hits===0,touched);
  assert.equal((await pose(page)).dayTime,start.dayTime,'Editing must not advance the worker clock');
  await page.keyboard.press('F2');
  await panel.waitFor({state:'hidden'});
  await page.waitForFunction(t=>testRun.state.dayTime>t+.15,start.dayTime);
  await page.locator('#view').focus();
  await page.keyboard.down('KeyS');
  try{
    await page.waitForFunction(t=>testRun.state.dayTime>t+.65,start.dayTime);
  }finally{
    await page.keyboard.up('KeyS');
  }
  const after=await pose(page);
  const distance=Math.hypot(after.x-start.x,after.y-start.y);
  assert.ok(distance>.3&&distance<6,'Worker reverted teleport after moving '+distance+'m');
  assert.ok(await page.evaluate(()=>{
    const {devInvincible,coins,owned}=testRun.state;
    return devInvincible&&coins===9999&&owned.V.length>0;
  }));
}

// Run this view in the source page so the real price font, currency mark and
// WebGL renderer types are available without adding a test API to the game.
async function wagerLabels(page){
  const report=await page.evaluate(async()=>{
    const {Scene,PerspectiveCamera}=await import('/play/vendor/three.module.min.js');
    const {wagerView}=await import('/play/render/town/wager-view.ts');
    const scene=new Scene(),camera=new PerspectiveCamera(70,innerWidth/innerHeight,.05,100);
    camera.position.set(0,4,6);
    camera.lookAt(0,0,0);
    const anchor=document.createElement('canvas');
    anchor.hidden=true;
    document.body.append(anchor);
    const update=wagerView(scene,anchor,()=>0);
    const layer=anchor.nextElementSibling;
    const first={x:96,y:64,height:.2,radius:.2,axis:{x:0,z:1},basePrice:24};
    const second={...first};
    const table={logs:[first,second],round:{rolling:true,logs:[first]}};
    const state={shop:'Z',roulette:table};
    update(state,camera);
    const [a,b]=layer.children;
    const value=Number(a.textContent),pose=a.style.transform;
    const report={
      visible:!layer.hidden&&!a.hidden&&!b.hidden,stacked:a.getBoundingClientRect().top>b.getBoundingClientRect().bottom,
      waiting:[a.classList.contains('waiting'),b.classList.contains('waiting')],prices:value>0
    };
    update(state,camera);
    report.stable=pose===a.style.transform&&a===layer.firstElementChild;
    camera.position.x+=1;
    first.multiplier=2;
    table.logs=[first];
    update(state,camera);
    report.moved=pose!==a.style.transform;
    report.double=Number(a.textContent)===value*2;
    report.removed=!b.isConnected&&scene.children.length===1;
    state.mapOpen=true;
    update(state,camera);
    report.hidden=layer.hidden;
    update.dispose();
    report.disposed=!layer.isConnected&&!scene.children.length;
    anchor.remove();
    return report;
  });
  assert.deepEqual(report,{visible:true,stacked:true,waiting:[false,true],prices:true,stable:true,
    moved:true,double:true,removed:true,hidden:true,disposed:true});
}

// Keep the unbundled development path working as TS and React modules move.
// Running one real worker also checks relative imports, JSON and WASM URLs.
export async function rawSource(browser,base) {
  const {page,clean}=await openGame(browser,base+'/?test&simulation=worker&renderer=webgl2',{
    init:recordModules
  });
  try {
    const loaded=await page.evaluate(()=>performance.getEntriesByType('resource').map(e=>new URL(e.name).pathname));
    assert.ok(loaded.includes('/play/boot.ts'));
    assert.ok(loaded.includes('/packages/ui/browser.tsx'));
    assert.ok(!loaded.includes('/play/lan/lan-socket.ts'));
    assert.ok(!loaded.includes('/play/lan/remote-players.ts'));
    assert.equal(await page.locator('#guide-basics li').count(),0);
    assert.ok(loaded.includes('/packages/core/game-clock.ts'));
    await enterGame(page);
    assert.equal(await simulation(page),'worker');
    await page.waitForFunction(()=>testRun.state.dayTime>.3);
    await page.keyboard.press('Escape');
    await page.locator('#tab-help').click();
    await page.locator('#guide-basics').waitFor();
    assert.ok(await page.locator('#guide-basics li').count()>2);
    assert.equal(await roomScripts(page),0);
    assert.equal(await page.evaluate(()=>document.documentElement.dataset.offline),undefined);
    await threadedDevTools(page);
    await wagerLabels(page);
    await clean();
    console.log('PASS raw TypeScript modules, React help, threaded F2 edits, wager labels and movement');
  }finally{
    await page.close();
  }
}

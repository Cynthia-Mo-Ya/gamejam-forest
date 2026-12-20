// Full-game tests use only disposable localhost rooms and browser profiles.
// Run npm run build before testing the network-disabled shipping page.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import sharp from 'sharp';
import {openGame,enterGame,skipOpening,withGame} from './browser-game.mjs';
import {maxHp} from '../play/health.js';
import {dayPhases, phaseSeconds, fadeSeconds} from '../play/day-cycle.js';
import {Body} from '../play/vendor/cannon-es.min.js';

const file=pathToFileURL('.work/dist/TimberValley.html').href;
const only=process.argv.slice(2);
const selected=name=>!only.length||only.includes(name);
const frames=(page,n=12)=>page.evaluate(async n=>{
  while(n-->0)await new Promise(requestAnimationFrame);
},n);

async function shot(game,label){
  await frames(game.page);
  await game.clean();
  await game.page.screenshot({path:'.work/browser/qa-'+label+'.png'});
}

async function backend(page,renderer,physics){
  const actual=await page.locator('#view').evaluate(el=>[el.dataset.renderer,el.dataset.physics]);
  assert.deepEqual(actual,[renderer,physics]);
}

async function checkDisplay(page){
  const panel=page.locator('#guide-display');
  await panel.waitFor();
  assert.equal(await page.locator('.rg-settings select,.rg-lighting-note').count(),0);
  assert.doesNotMatch(await page.locator('.rg-settings').innerText(),/光照|晴空|天气|仅房主/);
  assert.ok(await panel.evaluate(el=>el.scrollHeight<=el.clientHeight+1&&el.scrollWidth<=el.clientWidth+1),
    'Display preferences overflow at '+JSON.stringify(page.viewportSize()));
}

async function lifecycle(browser,base,mode){
  const {page,clean}=await openGame(browser,base+'/?test&renderer='+mode+'&physics=rapier',
    {viewport:{width:800,height:450}});
  await backend(page,mode==='webgpu'?'WebGPU':mode==='webgl2'?'WebGL 2 · TSL':'WebGL 2','Rapier');
  const result=await page.evaluate(()=>{
    const {draw,renderer}=testRender,s=testRun.state;
    const render=()=>draw(1/60,{reset:true},.25,'game',1);
    // Only this diagnostic knows about the internal Three r187 render set.
    const records=renderer.isWebGPURenderer?renderer._objects._renderObjects:null;
    const memory=()=>[records?.size,renderer.info.memory.geometries,renderer.info.memory.textures];
    const peers=s.remotePeers=new Map();
    Object.assign(s,{x:79,y:81,yaw:0,pitch:0,viewYaw:0,orbitTime:0});
    const peer=(id,y)=>({id,name:'访客'+id,lastSeen:1,current:{...s,x:82,y,yaw:Math.PI,
      axe:4,toolIdle:0,face:null,truck:{ride:4,x:84,y:y-1,yaw:0,speed:0}}});
    peers.set(1,peer(1,80));
    render();render();
    const rows=[];
    for(let i=0;i<20;i++){
      for(let j=0;j<21;j++)s.drops.push({x:81+(j%7)*.52,y:81+(Math.floor(j/7)-1)*.65,
        kind:'birch',radius:.275,rotation:[0,0,0,1],height:testRun.ground(81,81)+.5});
      render();
      const logRecords=()=>records&&Array.from(records).filter(r=>['LogBark','EndGrain'].includes(r.object.name)).length;
      const live=logRecords();
      s.drops.length=0;render();
      const left=logRecords();
      const guest=peer(2,82);
      peers.set(2,guest);render();
      guest.current.axe=6;guest.name='改名';render();
      guest.current.carryingKind='pine';guest.current.truck.ride=5;render();
      guest.current.carryingKind='birch';guest.current.truck.ride=4;render();
      peers.delete(2);render();render();
      rows.push({live,left,memory:memory()});
    }
    return rows;
  });
  for(const row of result){
    if(mode!=='webgl'){
      assert.ok(row.live>=63,'原木没有全部进入视野');
      assert.equal(row.left,0,'已退场的原木仍有渲染记录');
    }
    assert.deepEqual(row.memory,result[0].memory,'重复进出后资源数量发生变化');
  }
  await clean();
  await page.close();
  console.log('PASS',mode,'20 × 21 logs and 20 peer reconnects',result.at(-1));
}

async function desktop(browser,base,mode){
  const native=mode==='webgpu';
  const physics=mode==='webgl'?'cannon':'rapier';
  const game=await openGame(browser,base+'/?test&renderer='+mode+'&physics='+physics);
  const {page,clean}=game;
  await backend(page,native?'WebGPU':mode==='webgl2'?'WebGL 2 · TSL':'WebGL 2',physics==='cannon'?'Cannon':'Rapier');
  await enterGame(page);
  await page.waitForFunction(()=>testRun.state.atMirror);
  await page.locator('.rg-guide:visible').waitFor();
  assert.equal(await page.locator('.rg-guide strong').textContent(),'走出木屋');
  assert.match(await page.locator('.rg-hint:visible').innerText(),/换装/);
  await page.keyboard.down('s');
  await page.waitForFunction(()=>testRun.state.y>93);
  await page.keyboard.up('s');
  await page.keyboard.press('e');
  await page.locator('.rg-toast.show').waitFor();
  await shot(game,mode+'-guide');
  const guide=await page.locator('.rg-guide').boundingBox();
  const toast=await page.locator('.rg-toast').boundingBox();
  assert.match(await page.locator('.rg-toast').textContent(),/在收木场圆台交货/);
  assert.ok(toast.y>=guide.y+guide.height&&toast.y+toast.height<page.viewportSize().height/2);
  await page.keyboard.press('m');
  await page.waitForFunction(()=>testRun.state.mapOpen);
  await frames(page,64);
  await shot(game,mode+'-map');
  await page.keyboard.press('m');
  await page.waitForFunction(()=>!testRun.state.mapOpen);
  await page.keyboard.press('h');
  await page.locator('#tab-display').click();
  const pausedAt=await page.evaluate(()=>testRun.state.dayTime);
  await shot(game,mode+'-display');
  await checkDisplay(page);
  assert.equal(await page.evaluate(()=>testRun.state.dayTime),pausedAt);
  await page.locator('[name=quality][value=low]').check();
  await page.keyboard.press('h');
  await frames(page);
  await page.keyboard.press('h');
  await page.locator('[name=quality][value=high]').check();
  await page.keyboard.press('h');
  await page.evaluate(()=>Object.assign(testRun.state,{x:22,y:91.5,pitch:0,yaw:-Math.PI/2,viewYaw:0}));
  await page.waitForFunction(()=>testRun.state.atMirror);
  await frames(page,30);
  await shot(game,mode+'-mirror');
  await page.keyboard.press('e');
  await page.locator('.face-studio[open] .fs-leave').waitFor();
  await shot(game,mode+'-studio');
  await page.locator('.fs-leave').click();
  await page.locator('.face-studio').waitFor({state:'detached'});
  assert.equal(await page.locator('body > #view').count(),1);
  await page.evaluate(()=>{
    const s=testRun.state;
    Object.assign(s,{x:35,y:87,pitch:0,yaw:0,viewYaw:Math.PI,orbitTime:10,thirdPerson:true});
  });
  for(const id of [2,3,4]){
    await page.evaluate(id=>{testRun.state.jeans=id},id);
    await shot(game,mode+'-jeans'+id);
  }
  await page.keyboard.press('4');
  await page.waitForFunction(()=>testRun.state.gasLeft>0);
  await shot(game,mode+'-smoke');
  await page.waitForFunction(()=>!testRun.state.gasLeft);
  await page.evaluate(()=>{
    const s=testRun.state,tree=s.trees.find(t=>t.x===40.77&&t.kind==='birch');
    Object.assign(s,{x:tree.x-2.4,y:tree.y,yaw:0,pitch:-.16,viewYaw:0,orbitTime:0,jeans:0});
    testRun.applyRemoteTreeHit(tree.index,1,{x:0,y:1,z:.25},s);
  });
  await shot(game,mode+'-notch');
  await page.evaluate(()=>{
    const s=testRun.state,tree=s.trees.find(t=>t.x===40.77&&t.kind==='birch');
    testRun.physics.fell(tree);
  });
  await page.waitForFunction(()=>testRun.state.drops.some(l=>!l.falling));
  await shot(game,mode+'-felled');
  await page.evaluate(()=>{
    testRun.resetTimber();
    Object.assign(testRun.state,{x:70,y:24,yaw:-Math.PI/2,viewYaw:0,pitch:0});
  });
  await frames(page,30);
  await shot(game,mode+'-den');
  await page.evaluate(()=>Object.assign(testRun.state,{x:36,y:96,yaw:0,pitch:0,viewYaw:0}));
  // Sample all three presets and each transition, including night back to day.
  for(const [i,label] of ['afternoon','sunset','night'].entries()){
    await page.evaluate(time=>{testRun.state.dayTime=time},i*phaseSeconds);
    await shot(game,mode+'-'+label);
    await page.evaluate(time=>{testRun.state.dayTime=time},(i+1)*phaseSeconds-fadeSeconds/2);
    await shot(game,mode+'-'+label+'-transition');
  }
  const cycle=dayPhases.length*phaseSeconds;
  await page.evaluate(time=>{testRun.state.dayTime=time},cycle-.1);
  await page.waitForFunction(end=>testRun.state.dayTime>=end,cycle);
  await page.keyboard.press('h');
  await page.locator('.rg-photo').click();
  await page.locator('.rg-hud.is-photo').waitFor();
  await frames(page);
  const size=await page.locator('#view').evaluate(c=>[c.width,c.height]);
  const download=page.waitForEvent('download');
  await page.locator('.rg-shutter').click();
  const image=sharp(await (await download).path());
  const {format,width,height}=await image.metadata();
  assert.deepEqual([format,width,height],['png',...size]);
  assert.ok((await image.stats()).channels[0].stdev>5,'Photo should contain a rendered scene');
  await page.locator('.rg-hud.is-photo').waitFor({state:'detached'});
  await clean();
  await page.close();
  console.log('PASS',mode,'movement, map, quality, mirror, studio, clothing, smoke, felling, cave, lighting, photo');
}

async function editor(browser,base,gpu){
  const game=await openGame(browser,base+'/?test&renderer='+(gpu?'webgpu':'webgl'));
  const {page}=game;
  await page.locator('.rg-editor').click();
  await page.locator('#play-scene').waitFor();
  await page.locator('#loading').waitFor({state:'hidden'});
  await shot(game,'scene-editor');
  // A disposable profile must never rotate the developer's real backup files.
  const files=[];
  await page.route('**/api/scene-backup',route=>{
    files.push(route.request().postDataJSON());
    return route.fulfill({status:204});
  });
  const waitLamps=n=>page.waitForFunction(n=>
    JSON.parse(localStorage.getItem('doudou-valley-editor:1:/')).lamps.length===n,n);
  await page.locator('#newlight').click();
  await page.locator('[data-cmd="add:point"]').click();
  await waitLamps(1);
  const resetSaved=page.waitForRequest(req=>req.url().endsWith('/api/scene-backup')&&req.postDataJSON().lamps.length===0);
  await page.locator('#save').click();
  await page.locator('[data-cmd=reset]').click();
  await page.locator('#modal .primary').click();
  await waitLamps(0);
  await page.locator('#save').click();
  await page.locator('[data-cmd=backups]').click();
  await page.locator('#backup-list').waitFor();
  await resetSaved;
  assert.deepEqual(files.map(f=>f.lamps.length),[1,0]);
  await page.reload();
  await page.locator('#play-scene').waitFor();
  await page.locator('#loading').waitFor({state:'hidden'});
  await page.locator('#save').click();
  await page.locator('[data-cmd=backups]').click();
  await page.locator('#backup-list').waitFor();
  assert.equal(await page.locator('#backup-list').evaluate(select=>select.selectedIndex),1);
  assert.match(await page.locator('#backup-info').textContent(),/灯光 1/);
  await page.locator('#modal .primary').click();
  await waitLamps(1);
  await page.keyboard.press('Control+z');
  await waitLamps(0);
  await page.locator('#play-scene').click();
  await page.locator('.rg-hud.is-live').waitFor();
  await backend(page,gpu?'WebGPU':'WebGL 2','Rapier');
  assert.equal(await page.locator('.rg-lan').count(),0);
  await shot(game,'scene-play');
  await page.keyboard.press('h');
  await page.locator('.rg-back-edit').click();
  await page.locator('#play-scene').waitFor();
  await page.locator('#loading').waitFor({state:'hidden'});
  await game.clean();
  await page.close();
  console.log('PASS scene editor, local playtest and return');
}

async function lan(browser,base,hostPhysics,guestPhysics){
  const join=async(physics,name,create)=>{
    const game=await openGame(browser,base+'/?test&physics='+physics+(create?'':'&room=REPLAY'));
    await enterGame(game.page,{name,create});
    return game;
  };
  const host=await join(hostPhysics,'大树','REPLAY');
  const guest=await join(guestPhysics,'小木');
  const a=host.page,b=guest.page;
  for(const page of [a,b])await page.waitForFunction(()=>testRun.state.remotePeers?.size===1);
  for(const page of [a,b]){
    const mark=await page.locator('.rg-coin-count path').first().getAttribute('d');
    assert.ok(mark);
    assert.equal(await page.locator('.rg-lan-total b .rg-coin-sign path').getAttribute('d'),mark);
  }
  const readTime=page=>page.evaluate(()=>testRun.state.dayTime);
  for(const page of [a,b])assert.equal(await page.locator('.rg-settings select').count(),0);
  await a.keyboard.press('h');
  await a.locator('#tab-display').click();
  await checkDisplay(a);
  const before=await readTime(a);
  await b.waitForFunction(t=>testRun.state.dayTime>t+.3,before);
  const [hostTime,guestTime]=await Promise.all([readTime(a),readTime(b)]);
  assert.ok(hostTime>before && Math.abs(hostTime-guestTime)<.25,JSON.stringify({before,hostTime,guestTime}));
  await a.keyboard.press('h');
  await a.evaluate(()=>Object.assign(testRun.state,{x:35,y:94,hp:2}));
  await b.evaluate(()=>Object.assign(testRun.state,{x:44,y:91,yaw:Math.PI,viewYaw:0,pitch:-.09,thirdPerson:true,axe:2}));
  await b.waitForFunction(()=>[...testRun.state.remotePeers.values()][0].target.hp===2);
  await a.evaluate(()=>testRun.caught({x:36,y:94}));
  const badge=b.locator('.rg-bearing[data-edge=head]:visible');
  await badge.waitFor();
  const far=await badge.boundingBox();
  await b.evaluate(()=>Object.assign(testRun.state,{x:36.5,y:93.5,pitch:-.18}));
  await b.waitForFunction(()=>testRun.state.rescueTarget?.ready);
  const near=await badge.boundingBox();
  assert.deepEqual([near.width,near.height],[far.width,far.height]);
  await b.keyboard.press('e');
  await b.waitForFunction(()=>testRun.state.rescue?.elapsed>1.42);
  assert.equal(await b.locator('.rg-bearing:visible').count(),0);
  await b.screenshot({path:'.work/browser/qa-rescue-'+hostPhysics+'.png'});
  await a.waitForFunction(full=>testRun.state.hp===full&&!testRun.state.defeat,maxHp);
  await b.waitForFunction(()=>!testRun.state.rescue);
  await a.evaluate(()=>{
    const s=testRun.state;
    Object.assign(s,{x:39.8,y:75.46,yaw:0,axe:5});
    testRun.step(1/60,{strike:true});
  });
  await a.waitForFunction(()=>testRun.state.drops.length===1);
  await b.waitForFunction(()=>testRun.state.drops.length===1&&!testRun.state.drops[0].falling);
  const id=await a.evaluate(()=>testRun.state.drops[0].netId);
  assert.ok(id);
  assert.equal(await b.evaluate(()=>testRun.state.drops[0].netId),id);
  await b.evaluate(()=>{
    const s=testRun.state,log=s.drops[0];
    Object.assign(s,{x:log.x,y:log.y+1.15,yaw:-Math.PI/2});
  });
  await b.waitForFunction(()=>testRun.state.woodAction==='抬起');
  const handleWood=()=>b.locator('#view').evaluate(canvas=>{
    for(const type of ['mousedown','mouseup']){
      canvas.dispatchEvent(new MouseEvent(type,{button:2,bubbles:true,cancelable:true}));
    }
  });
  await handleWood();
  await b.waitForFunction(()=>!!testRun.state.carrying);
  await a.waitForFunction(()=>!!testRun.state.drops[0]?.carrierId);
  await b.keyboard.press('1');
  await a.waitForFunction(()=>{
    const peer=[...testRun.state.remotePeers.values()][0]?.target;
    return peer?.carryingKind&&peer.repelSkill===1&&peer.repelTime>0;
  });
  await b.waitForFunction(()=>!testRun.state.repelTime);
  assert.equal(await b.evaluate(()=>testRun.state.carrying?.netId),id);
  await handleWood();
  await a.waitForFunction(()=>testRun.state.drops[0]?.height>0&&!testRun.state.drops[0].carrierId);
  await shot(guest,'lan-'+hostPhysics);
  await host.clean();
  await a.close();
  await b.waitForFunction(()=>testRun.state.remotePeers?.size===0&&document.querySelector('.rg-lan-badge .rg-lan-star:not([hidden])'));
  assert.ok(await readTime(b)>guestTime);
  await frames(b,60);
  // The server still simulates loose logs,
  // so the new host must keep the same kinematic replica on the ground.
  const after=await b.evaluate(()=>{
    const {state,physics}=testRun,log=state.drops[0];
    return {serverWorld:state.serverWorld,count:state.drops.length,id:log?.netId,
      type:log&&physics.getLogBody(log)?.type,carried:!!log?.carrierId,height:log?.height};
  });
  assert.equal(after.serverWorld,true);
  assert.equal(after.count,1);
  assert.equal(after.id,id);
  assert.equal(after.type,Body.KINEMATIC);
  assert.equal(after.carried,false);
  assert.ok(Number.isFinite(after.height)&&after.height>0);
  await guest.clean();
  await b.close();
  console.log('PASS LAN',hostPhysics,'→',guestPhysics,'rescue, felling, picking, dropping and host migration');
}

async function offline(browser,gpu){
  const query=gpu?'#full-progress':'?renderer=webgl&physics=cannon#new-game';
  const game=await openGame(browser,file+query,{init:gpu?undefined:()=>{
    window.DecompressionStream=undefined;
    localStorage.setItem('doudou:first-trip:v1','seen');
  }});
  const page=game.page;
  await backend(page,gpu?'WebGPU':'WebGL 2',gpu?'Rapier':'Cannon');
  assert.equal(await page.locator('.rg-lan').count(),0);
  assert.match(await page.title(),gpu?/100%/:/重新玩/);
  await enterGame(page);
  await page.waitForSelector('.rg-performance:visible');
  assert.equal(await page.locator('.rg-guide').isVisible(),!gpu);
  const balance=gpu?'9999':'0';
  assert.equal(await page.locator('.rg-coin').getAttribute('aria-label'),balance+' 豆豆币');
  assert.equal(await page.locator('.rg-coin-count path').count(),balance.length+1);
  await shot(game,gpu?'offline-gpu':'offline-cpu');
  assert.equal(await page.evaluate(()=>'testRun' in window),false);
  await page.close();
  console.log('PASS offline',gpu?'full progress · WebGPU · Rapier':'fresh start · fallback decompressor');
}

async function fallback(browser,base){
  const game=await openGame(browser,base+'/?test&renderer=webgpu&physics=rapier',{init:()=>{
    // A saved preference from the ordinary server must not disable the dev HUD.
    localStorage.setItem('tv_display_v1',JSON.stringify({mode:'high',monitor:false}));
    Object.defineProperty(navigator,'gpu',{value:undefined});
    Object.defineProperty(window,'WebAssembly',{value:undefined});
  }});
  const {page,clean}=game;
  await backend(page,'WebGL 2','Cannon');
  await enterGame(page);
  const meter=page.locator('.rg-performance');
  await meter.waitFor();
  assert.match(await meter.innerText(),/API WebGL 2 · Three\.js r\d+\n物理 Cannon · \d+×\d+/);
  await page.keyboard.press('h');
  await page.locator('#tab-display').click();
  assert.match(await page.locator('#engine-status').innerText(),/回退。浏览器未提供 WebGPU 接口。Rapier WASM 不可用/);
  await page.locator('#show-performance').uncheck();
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tv_display_v1')).devMonitor),false);
  await page.locator('#use-rapier').uncheck();
  await page.locator('#use-webgpu').uncheck();
  assert.equal(new URL(page.url()).search,'?test=');
  await page.goto(base+'/?test');
  await page.waitForSelector('.rg-enter:enabled');
  await backend(page,'WebGL 2','Cannon');
  await clean();
  await page.close();
  console.log('PASS missing GPU and WASM, stored compatibility settings');
  const unsupported=await openGame(browser,base+'/?test',{init:()=>{
    Object.defineProperty(navigator,'gpu',{value:{requestAdapter:async()=>null}});
    Object.defineProperty(window,'localStorage',{get(){throw new DOMException('Blocked','SecurityError')}});
  }});
  await backend(unsupported.page,'WebGL 2','Rapier');
  assert.ok(await unsupported.page.locator('#show-performance').isChecked());
  await enterGame(unsupported.page,{name:'游客',create:'NOSTORAGE'});
  await unsupported.page.keyboard.press('h');
  await unsupported.page.locator('#tab-display').click();
  assert.match(await unsupported.page.locator('#engine-status').innerText(),/未获得可用的 WebGPU 设备/);
  await unsupported.page.locator('#use-webgpu').uncheck();
  assert.match(await unsupported.page.locator('#engine-status').innerText(),/阻止/);
  await unsupported.clean();
  await unsupported.page.close();
  console.log('PASS no GPU adapter, default Rapier and joining a room without storage');
}

async function defaults(browser,base){
  const game=await openGame(browser,base+'/?test');
  const {page,clean}=game;
  await backend(page,'WebGPU','Rapier');
  await enterGame(page);
  await page.keyboard.press('h');
  await page.locator('#tab-display').click();
  const before=await page.evaluate(()=>[testRun.state.x,testRun.state.y]);
  await page.keyboard.down('w');
  await frames(page,15);
  await page.keyboard.up('w');
  assert.deepEqual(await page.evaluate(()=>[testRun.state.x,testRun.state.y]),before);
  await page.locator('#use-rapier').uncheck();
  await page.reload();
  await page.waitForSelector('.rg-enter:enabled');
  await backend(page,'WebGPU','Cannon');
  await page.evaluate(()=>window.dispatchEvent(new Event('error')));
  await page.locator('.rg-error button').click();
  await page.waitForSelector('.rg-enter:enabled');
  await backend(page,'WebGL 2','Cannon');
  await clean();
  await page.close();
  console.log('PASS native defaults, pause, independent preferences and compatibility restart');
}

async function mobile(browser,base){
  const game=await openGame(browser,base+'/?test&physics=rapier',{mobile:true,quality:'auto',dpr:2});
  const {page}=game;
  await page.locator('.rg-enter').tap();
  await skipOpening(page,true);
  await page.locator('.fs-confirm').tap();
  await page.locator('.rg-hud.is-live').waitFor();
  await page.locator('.rg-welcome-start').tap();
  await page.locator('.rg-hud.is-welcoming').waitFor({state:'detached'});
  await page.locator('[data-action=jump]').tap();
  await page.waitForFunction(()=>testRun.state.air>0);
  await page.locator('.rg-map-toggle').tap();
  await page.waitForFunction(()=>testRun.state.mapOpen);
  await page.locator('.rg-map-toggle').tap();
  await page.waitForFunction(()=>!testRun.state.mapOpen);
  await frames(page,50);
  await shot(game,'touch');
  const viewport=page.viewportSize();
  await page.setViewportSize({width:480,height:270});
  await page.evaluate(()=>testRun.state.coins=36954);
  await page.locator('.rg-coin[data-amount="36954"]').waitFor();
  const coin=await page.locator('.rg-coin').boundingBox();
  const guide=await page.locator('.rg-guide:visible').boundingBox();
  assert.ok(coin.x+coin.width<guide.x,'Currency overlaps the first-trip guide');
  assert.equal(await page.locator('.rg-coin-count path').count(),6);
  await page.evaluate(()=>testRun.state.coins=0);
  await page.setViewportSize(viewport);
  await page.locator('.rg-quick-toggle').tap();
  await page.locator('#tab-display').tap();
  await shot(game,'touch-menu');
  await checkDisplay(page);
  for(const [width,height] of [[640,360],[896,414],[844,390]]){
    await page.setViewportSize({width,height});
    await checkDisplay(page);
  }
  await page.locator('[name=quality][value=low]').check();
  await page.keyboard.press('h');
  await frames(page,12);
  assert.ok(await page.evaluate(()=>{const v=document.querySelector('#view');return v.width*v.height<602000}));
  await page.evaluate(()=>{
    const {physics,state:s,ground}=testRun;
    Object.assign(s,{x:35,y:96,jeans:4});
    const log=physics.spawnRemoteLog({x:s.x,y:s.y,height:ground(s.x,s.y)+.25});
    physics.pick(log);
    physics.moveGrip();
  });
  const attack=page.locator('[data-action=attack]');
  await attack.waitFor();
  assert.equal(await attack.textContent(),'熏跑');
  assert.ok(await page.locator('[data-action=wood]').isVisible());
  assert.ok(await page.locator('[data-action=strike]').isHidden());
  await attack.tap();
  await page.waitForFunction(()=>testRun.state.gasLeft>0);
  assert.ok(await attack.isDisabled());
  await page.waitForFunction(()=>!testRun.state.repelTime);
  assert.ok(await page.evaluate(()=>testRun.state.carrying&&!testRun.state.drops.length));
  await page.locator('[data-action=wood]').tap();
  await page.waitForFunction(()=>!testRun.state.carrying&&testRun.state.drops.length===1);
  await game.clean();
  await page.close();
  console.log('PASS landscape touch input, map, menu, mobile quality');
}

await withGame(async (browser,base)=>{
  const gpu=process.env.SKIP_WEBGPU!=='1';
  for(const mode of ['webgl','webgpu','webgl2'])if(selected(mode)&&(mode!=='webgpu'||gpu)){
    await desktop(browser,base,mode);
  }
  if(selected('defaults')&&gpu)await defaults(browser,base);
  if(selected('lifecycle')){
    await lifecycle(browser,base,'webgl');
    await lifecycle(browser,base,'webgl2');
    if(gpu)await lifecycle(browser,base,'webgpu');
  }
  if(selected('fallback'))await fallback(browser,base);
  if(selected('touch'))await mobile(browser,base);
  if(selected('editor'))await editor(browser,base,gpu);
  if(selected('lan')){
    await lan(browser,base,'rapier','cannon');
    await lan(browser,base,'cannon','rapier');
  }
  if(selected('offline')){
    await offline(browser,false);
    if(gpu)await offline(browser,true);
  }
},process.cwd(),true);

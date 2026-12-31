// Each run gets a fresh, disposable Chrome profile, never the user's session.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {startGameServer} from '../server/lan-server.ts';

export async function withGame(run,rootDir=process.cwd(),dev=false,{uncapped=false,scriptedClients=dev,workers=0,raw=false}={}){
  const root=resolve(rootDir);
  // esbuild and the development scene cache both resolve inputs from cwd.
  if(dev&&root!==process.cwd())throw Error('Run --dev from the target directory to build its scripts and scene together');
  const chrome=process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'};
  const browser=await chromium.launch({...chrome,
    args:uncapped?['--disable-frame-rate-limit','--disable-gpu-vsync']:[]
  });
  let server;
  try{
    const start=dev?(await import('./dev.mjs')).startDevServer:startGameServer;
    // A custom root otherwise disables the LAN bundle, skewing comparisons
    // between the checkout running the benchmark and a second worktree.
    server=await start({scriptedClients,workers,host:'127.0.0.1',port:0,quiet:true,rootDir:root,
      ...(raw?{clientDir:null,development:true}:dev?{}:{clientDir:resolve(root,'.work/lan')})});
    console.log('Chrome',browser.version());
    await mkdir('.work/browser',{recursive:true});
    return await run(browser,'http://127.0.0.1:'+server.port);
  }finally{
    await browser.close();
    await server?.close();
  }
}

// Use the game's unlocked mouse-look fallback in every automated document,
// including reloads and popups. Headless Chrome can still move the OS cursor.
export async function newGamePage(browser,options){
  const page=await browser.newPage(options);
  await page.context().addInitScript(()=>{
    Object.defineProperty(Element.prototype,'requestPointerLock',{value:undefined});
  });
  return page;
}

export async function openGame(browser,url,{mobile=false,quality='high',init,dpr=1,viewport}={}){
  const offline=url.startsWith('file:');
  const page=await newGamePage(browser,{
    offline,hasTouch:mobile,isMobile:mobile,deviceScaleFactor:dpr,
    viewport:viewport??(mobile?{width:844,height:390}:{width:1280,height:720})
  });
  page.setDefaultTimeout(15000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.stack||e.message));
  page.on('console',msg=>{
    if(msg.type()==='error'&&errors.length<6)errors.push(msg.text().slice(0,1200));
    if(msg.type()==='warning'&&process.env.DEBUG_RENDER)console.log(msg.text().slice(0,500));
  });
  page.on('request',req=>{
    if(offline&&/^(https?|wss?):/.test(req.url()))errors.push('External request '+req.url());
  });
  page.on('websocket',socket=>{if(offline)errors.push('Offline socket '+socket.url())});
  await page.addInitScript(mode=>{
    try{localStorage.setItem('tv_display_v1',JSON.stringify({mode,monitor:true}))}catch{}
    const observer=new MutationObserver(()=>{
      if(document.querySelector('.rg-load.ready .rg-enter:enabled')){
        globalThis.readyAt=performance.now();
        observer.disconnect();
      }
    });
    observer.observe(document,{subtree:true,attributes:true,attributeFilter:['class']});
  },quality);
  if(init)for(const script of [init].flat())await page.addInitScript(script);
  const clean=async()=>{
    // A queued frame may report an exception while Playwright reads the DOM.
    const warning=page.locator('.rg-error');
    const visible=await warning.isVisible();
    assert.deepEqual(errors,[]);
    if(visible)assert.fail('Game warning: '+await warning.innerText());
  };
  await page.goto(url);
  try{
    await page.locator('.rg-enter:enabled,.rg-error:not([hidden])').first().waitFor({timeout:30000});
  }finally{await clean()}
  return {page,clean,errors};
}

export async function benchmarkEntry(page){
  const entry=await page.evaluate(()=>{
    if(location.protocol==='file:')return 'inline';
    const boot=performance.getEntriesByType('resource').find(r=>/\/(?:_lan\/boot-[\w-]+\.js|play\/boot\.[jt]s)$/.test(new URL(r.name).pathname));
    return document.documentElement.dataset.sceneLoader||(boot&&new URL(boot.name).pathname.split('/').at(-1));
  });
  assert.ok(entry,'Cannot identify the game entry used by this benchmark');
  console.log('Game entry',entry);
  return entry;
}

export async function skipOpening(page,touch=false){
  if(!await page.locator('template#opening').count())return;
  const film=page.locator('.rg-opening[open]');
  const skip=film.locator('.rg-skip');
  await skip.waitFor();
  await page.waitForFunction(()=>document.querySelector('.rg-opening audio,.rg-opening video')?.currentTime>0);
  const dismissed=()=>film.waitFor({state:'detached',timeout:5000});
  if(touch){
    await skip.tap();
    assert.ok(await film.isVisible(),'A short tap must not skip the opening');
    // Playwright's touchscreen.tap releases immediately. Keep a real finger
    // down through Chrome until the game itself completes the long press.
    const {x,y,width,height}=await skip.boundingBox();
    const session=await page.context().newCDPSession(page);
    try{
      await session.send('Input.dispatchTouchEvent',{type:'touchStart',
        touchPoints:[{x:x+width/2,y:y+height/2}]});
      await dismissed();
    }finally{
      await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await session.detach();
    }
  }else{
    await skip.hover();
    await page.mouse.down();
    try{await dismissed()}finally{await page.mouse.up()}
  }
}

const choose=(page,action)=>page.locator('.rg-sign button[data-action="'+action+'"]').click();

export async function joinRoom(page,lan){
  await choose(page,'party');
  await choose(page,lan.create?'create':'join');
  await page.locator('.rg-lan-name').fill(lan.name);
  if(lan.create)await page.locator('.rg-lan-room').fill(lan.create);
  await page.locator('.rg-lan-join:enabled').click();
}

export async function enterGame(page,lan){
  let returning=false;
  if(lan)await joinRoom(page,lan);
  else{
    await choose(page,'solo');
    returning=await page.locator('.rg-sign [data-action=continue]').isVisible();
    await choose(page,'new');
  }
  await skipOpening(page);
  await finishEntry(page,returning);
}

export async function finishEntry(page,returning=false){
  if(!returning){
    await page.locator('.face-studio[open]').waitFor();
    await page.keyboard.press('Enter');
    await page.locator('.fs-confirm').click();
  }
  await page.locator('.rg-hud.is-live').waitFor();
  if(await page.locator('.rg-welcome[open]').count()){
    await page.locator('.rg-welcome-start').click();
    await page.locator('.rg-hud.is-welcoming').waitFor({state:'detached'});
  }
}

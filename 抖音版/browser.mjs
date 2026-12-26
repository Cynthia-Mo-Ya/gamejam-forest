import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';
import {mkdirSync,readFileSync} from 'node:fs';
import {unzipSync} from 'fflate';
import sharp from 'sharp';
import {openGame,skipOpening,finishEntry} from '../tools/browser-game.mjs';

function oldInterfaces(){
  delete Object.hasOwn;
  delete Element.prototype.animate;
  delete Element.prototype.getAnimations;
  delete Array.prototype.at;
  delete Array.prototype.findLast;
  delete Element.prototype.replaceChildren;
  delete HTMLDialogElement.prototype.showModal;
  delete CanvasRenderingContext2D.prototype.roundRect;
  Object.defineProperty(navigator,'gpu',{value:undefined});
  window.DecompressionStream=undefined;
}

async function douyin(browser){
  const dir=import.meta.dirname+'/';
  mkdirSync(dir+'.work/browser',{recursive:true});
  const zip=readFileSync(dir+'TimberValley.zip');
  const files=unzipSync(zip);
  assert.deepEqual(Object.keys(files),['index.html']);
  const html=readFileSync(dir+'TimberValley.html');
  assert.ok(html.equals(files['index.html'])&&Math.max(html.length,zip.length)<=50_000_000);
  const icon=await sharp(dir+'icon.png').metadata();
  assert.deepEqual([icon.width,icon.height,icon.format],[300,300,'png']);
  const file=pathToFileURL(dir+'TimberValley.html').href;
  for(const mobile of [false,true]){
    const {page,clean,errors}=await openGame(browser,file,{mobile,init:mobile?oldInterfaces:undefined});
    page.on('dialog',dialog=>{errors.push(dialog.message());dialog.dismiss()});
    page.on('download',()=>errors.push('Unexpected download'));
    page.on('framenavigated',()=>errors.push('Unexpected navigation'));
    const click=selector=>page.locator(selector).click();
    const action=name=>click('.rg-sign [data-action='+name+']');
    const menu=page.locator('.rg-manual[open]');
    const question=page.locator('.rg-question[open]');
    const ask=async approve=>{
      await question.waitFor();
      await question.locator(approve?'.rg-accept':'[autofocus]').click();
      await question.waitFor({state:'hidden'});
    };
    const title=await page.title();
    assert.equal(title,'一腚要发柴');
    assert.equal(await page.locator('h1').getAttribute('aria-label'),title);
    assert.equal(await page.locator('[data-action=party],.rg-offline,.rg-photo,#tab-advanced,.rg-lan').count(),0);
    if(mobile)assert.equal(await page.locator('#view').getAttribute('data-renderer'),'WebGL 2');
    await page.screenshot({path:dir+'.work/browser/douyin-'+(mobile?'mobile':'desktop')+'.png'});
    await action('help');
    await menu.locator('#guide-help').waitFor();
    assert.doesNotMatch(await menu.innerText(),/游戏|联机|拍照/);
    await click('.rg-resume');
    await action('solo');
    await action('new');
    await skipOpening(page,mobile);
    await finishEntry(page);
    await (mobile?click('.rg-quick-toggle'):page.keyboard.press('h'));
    await menu.waitFor();
    await click('.rg-restart');
    await question.waitFor();
    await page.screenshot({path:dir+'.work/browser/douyin-question-'+(mobile?'mobile':'desktop')+'.png'});
    await ask(false);
    await menu.waitFor();
    const key='timber-valley.solo.v2';
    const saved=()=>page.evaluate(k=>localStorage.getItem(k),key);
    assert.ok(await saved());
    if(mobile){
      // A container can revoke storage during a run.
      await page.evaluate(()=>{Storage.prototype.getItem=()=>{throw Error('Storage blocked')}});
      await click('.rg-return-title');
      await ask(false);
      await menu.waitFor();
      await click('.rg-return-title');
      await ask(true);
      await page.locator('.rg-load.ready .rg-enter:enabled').waitFor();
    }else{
      await click('.rg-return-title');
      await action('solo');
      await action('new');
      await ask(false);
      await action('continue');
      await skipOpening(page);
      await finishEntry(page,true);
      await page.keyboard.press('h');
      await click('.rg-restart');
      await ask(true);
      await skipOpening(page);
      await finishEntry(page,true);
      assert.equal(await page.locator('.rg-wagers').count(),1);
      assert.equal(await page.locator('#view').count(),1);
      assert.ok(await saved());
      // A host can reopen the same document in compatibility mode. Use
      // the normal error dialog and retry button, keeping the saved slot.
      const firstEngine=await page.locator('#view').getAttribute('data-renderer');
      const before=await saved();
      await page.evaluate(()=>window.dispatchEvent(new ErrorEvent('error',{message:'模拟兼容重试'})));
      await page.waitForFunction(()=>!document.pointerLockElement);
      assert.equal(await menu.count(),0);
      await click('.rg-error[open] button');
      await page.waitForFunction(()=>document.querySelector('#view')?.dataset.renderer==='WebGL 2');
      await page.locator('.rg-load.ready .rg-enter:enabled,.rg-error[open]').first().waitFor({timeout:30000});
      await clean();
      assert.equal(await saved(),before);
      await action('solo');
      await action('continue');
      await skipOpening(page);
      await finishEntry(page,true);
      assert.equal(await page.locator('#view').count(),1);
      assert.equal(await page.locator('.rg-wagers').count(),1);
      console.log('PASS Interactive Space compatibility retry',firstEngine,'→ WebGL 2 and resume');
    }
    await clean();
    await page.close();
    console.log('PASS Interactive Space',mobile?'landscape touch, legacy interfaces, blocked storage':'desktop, help, resume, restart');
  }
}

const chrome=process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'};
const browser=await chromium.launch(chrome);
try{
  console.log('Chrome',browser.version());
  await douyin(browser);
}finally{await browser.close()}

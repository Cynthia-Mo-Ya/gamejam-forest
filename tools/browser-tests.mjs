// Full-game tests use only disposable localhost rooms and browser profiles.
// The self-contained offline sample is used only for browser regression tests.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import sharp from 'sharp';
import {checkCabinImage} from './cabin-image.mjs';
import {newGamePage,openGame,enterGame,skipOpening,joinRoom,finishEntry,withGame} from './browser-game.mjs';
import {maxHp} from '../packages/gameplay/health.ts';
import {dayPhases, phaseSeconds, fadeSeconds} from '../packages/gameplay/day-cycle.ts';
import {Body} from '../packages/physics/bodies.ts';

const file=pathToFileURL('.work/dist/TimberValley.html').href;
const only=process.argv.slice(2);
if(!only.length)throw Error('请指定浏览器场景，例如 npm run test:browser -- direct。完整回归请显式传 --all。');
const selected=name=>only.includes('--all')||only.includes(name);
const frames=(page,n=12)=>page.evaluate(async n=>{
  while(n-->0)await new Promise(requestAnimationFrame);
},n);

async function shot(game,label){
  await frames(game.page);
  await game.clean();
  const path='.work/browser/qa-'+label+'.png';
  await game.page.screenshot({path});
  return path;
}

async function backend(page,renderer,physics){
  const actual=await page.locator('#view').evaluate(el=>[el.dataset.renderer,el.dataset.physics]);
  assert.deepEqual(actual,[renderer,physics]);
}

async function checkSettings(page,inGame){
  const dialog=page.locator('.rg-manual[open]');
  await dialog.getByRole('heading',{name:inGame?'游戏菜单':'游戏设置',exact:true}).waitFor();
  const tabs=['tab-general','tab-display','tab-advanced'];
  if(inGame)tabs.push('tab-help');
  assert.deepEqual(await dialog.getByRole('tab').evaluateAll(nodes=>nodes.map(node=>node.id)),tabs);
  assert.equal(await dialog.locator('#tab-general').getAttribute('aria-selected'),'true');
  for(const control of ['.rg-menu-sound','.rg-menu-camera','input[type=range]','.rg-resume']){
    assert.ok(await dialog.locator(control).isVisible(),control);
  }
  for(const action of ['.rg-home','.rg-photo','.rg-return-title'])assert.equal(await dialog.locator(action).isVisible(),inGame);
  if(inGame){
    assert.equal((await dialog.locator('.rg-return-title').innerText()).trim(),'返回主界面');
    assert.ok(await dialog.evaluate(el=>{
      const style=getComputedStyle(el);
      return style.backgroundImage==='none'&&style.backgroundColor==='rgba(0, 0, 0, 0)';
    }),'Expected a transparent game menu');
    // Layout offsets exclude the dialog's opening animation.
    const layout=()=>dialog.evaluate(root=>[
      root,...root.querySelectorAll('header,.rg-categories,.rg-settings>section:not([hidden]),footer')
    ].map(el=>[el.offsetLeft,el.offsetTop,el.offsetWidth,el.offsetHeight]));
    const initial=await layout();
    for(const name of ['display','advanced','help','logging','bears','moves','town','basics','general']){
      await dialog.locator('#tab-'+name).click();
      assert.ok(await dialog.locator('#guide-'+name).isVisible(),name);
      if(name==='basics')assert.ok(await dialog.locator('#guide-basics').evaluate(el=>{
        el.scrollTop=el.scrollHeight;
        return el.scrollTop>0&&['auto','scroll'].includes(getComputedStyle(el).overflowY);
      }),'Long help should scroll inside its panel');
      assert.deepEqual(await layout(),initial,'Game menu shifted on '+name);
    }
  }
}

async function returnToTitle(page){
  await page.keyboard.press('Escape');
  await page.locator('.rg-manual[open] .rg-return-title').click();
  await checkMenu(page);
}

async function mapBadge(page,open){
  return page.locator('.rg-map-toggle[aria-pressed="'+open+'"]').evaluate((button,open)=>{
    const {content,width,height,top,right}=getComputedStyle(button,'::after');
    if(content!==JSON.stringify(open?'×':'M'))throw Error('Unexpected map badge '+content);
    return {width,height,top,right};
  },open);
}

async function checkDisplay(page){
  const panel=page.locator('#guide-display');
  await panel.waitFor();
  assert.equal(await page.locator('.rg-settings select,.rg-lighting-note').count(),0);
  assert.doesNotMatch(await page.locator('.rg-settings').innerText(),/光照|晴空|天气|仅房主/);
  assert.ok(await panel.evaluate(el=>el.scrollHeight<=el.clientHeight+1&&el.scrollWidth<=el.clientWidth+1),
    'Display preferences overflow at '+JSON.stringify(page.viewportSize()));
}

const signLabels={solo:'孤腚伐木',party:'群腚伐木',continue:'继续伐木',new:'新的存档',create:'新建房间',join:'加入房间'};
async function checkRoomHeading(dialog,action){
  const title=dialog.getByRole('heading',{name:signLabels[action]}).locator('canvas');
  assert.ok(await title.isVisible());
  assert.ok(await title.evaluate(canvas=>{
    const {width,height}=canvas;
    const pixels=canvas.getContext('2d').getImageData(0,0,width,height).data;
    let ink=0;
    for(let i=3;i<pixels.length;i+=4)if(pixels[i]>128)ink++;
    return pixels[3]===0&&ink>width*height*.05;
  }),'Expected handwriting on a transparent background');
}
async function checkMenu(page,expected=['solo','party']){
  const cover=page.locator('.rg-load.ready');
  await cover.locator('.rg-sign button[data-action="'+expected[0]+'"]:enabled').waitFor();
  const closer=expected[0]!=='solo';
  assert.equal(await cover.evaluate(el=>el.classList.contains('is-closer')),closer);
  await page.waitForFunction(value=>Number(getComputedStyle(document.querySelector('.rg-title')).opacity)===value,closer?0:1);
  assert.equal(await cover.locator('.rg-loader').isVisible(),false);
  assert.equal(await cover.locator('.rg-sign img:visible').count(),0);
  if(closer){
    assert.equal(await cover.locator('.rg-sign button canvas.rg-line:visible').count(),expected.length);
    assert.equal(await cover.locator('.rg-sign button span.rg-bean-hit:visible').count(),expected.length);
    const planks=cover.locator('.rg-plank:visible');
    assert.equal(await planks.count(),2);
    assert.ok(await planks.evaluateAll(els=>els.every(el=>{
      const {x,y,width,height}=el.getBoundingClientRect();
      return x>0&&y>0&&x+width<innerWidth&&y+height<innerHeight&&
        document.elementFromPoint(x+width/2,y+height/2)===el;
    })),'Both primary planks must stay in frame and clickable');
    assert.equal(await cover.locator('.rg-plank[aria-pressed=true]').getAttribute('aria-label'),
      signLabels[expected[0]==='create'?'party':'solo']);
  }
  const {width,height}=page.viewportSize();
  const rows=await cover.locator('.rg-sign button:visible').evaluateAll(buttons=>buttons.map(button=>{
    const {x,y,width,height}=button.getBoundingClientRect();
    const hit=document.elementFromPoint(x+width/2,y+height/2);
    return {action:button.dataset.action,name:button.getAttribute('aria-label'),x,y,width,height,
      clickable:!button.disabled&&button.contains(hit)};
  }));
  assert.deepEqual(rows.map(row=>row.action),expected);
  assert.deepEqual(rows.map(row=>row.name),expected.map(action=>signLabels[action]));
  let bottom=0;
  for(const row of rows){
    const label=row.name+' at '+width+'×'+height;
    assert.ok(row.clickable,'Blocked menu button '+label);
    assert.ok(row.width>=44&&row.height>=24,'Undersized menu button '+label);
    assert.ok(row.x>=0&&row.x+row.width<=width&&row.y+row.height<=height,'Clipped menu button '+label);
    assert.ok(row.y>=bottom-.5,'Overlapping menu buttons '+label);
    bottom=row.y+row.height;
  }
}

// Read the current projected position rather than waiting for a swinging
// character to stop moving. Neither character should steal the other's click.
async function pressBean(page,action,mobile){
  const spot=page.locator('.rg-sign button[data-action="'+action+'"]:enabled .rg-bean-hit');
  const {x,y,hit}=await spot.evaluate(el=>{
    const rect=el.getBoundingClientRect();
    const x=rect.x+rect.width/2,y=rect.y+rect.height/2;
    return {x,y,hit:el.contains(document.elementFromPoint(x,y))};
  });
  assert.ok(hit,'Blocked bean for '+action);
  if(mobile)await page.touchscreen.tap(x,y);
  else await page.mouse.click(x,y);
}

async function fullscreen(browser,base){
  for(const denied of [false,true]){
    const game=await openGame(browser,base+'/?test&renderer=webgl',{
      mobile:true,init:denied?()=>{
        Element.prototype.requestFullscreen=()=>Promise.reject(new TypeError('denied'));
      }:undefined
    });
    const {page}=game;
    const enter=page.locator('.rg-fullscreen');
    await enter.tap();
    if(denied){
      const guide=page.locator('.rg-rotate[open]');
      await guide.getByText('未能进入全屏').waitFor();
      await guide.getByRole('button').tap();
      await guide.waitFor({state:'hidden'});
    }else{
      await page.waitForFunction(()=>document.fullscreenElement===document.documentElement);
      await enter.waitFor({state:'hidden'});
      await page.evaluate(()=>document.exitFullscreen());
      await enter.waitFor();
    }
    await checkMenu(page);
    await game.clean();
    await page.close();
  }
  for(const mode of ['unsupported','silent','standalone']){
    const game=await openGame(browser,base+'/?test&renderer=webgl',{
      mobile:true,viewport:{width:667,height:290},init:[()=>{
        Object.defineProperty(navigator,'userAgent',{value:'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15'});
        Element.prototype.requestFullscreen=undefined;
        Element.prototype.webkitRequestFullscreen=undefined;
      },mode==='standalone'?()=>Object.defineProperty(navigator,'standalone',{value:true}):
        mode==='silent'?()=>{Element.prototype.webkitRequestFullscreen=()=>{}}:()=>{}]
    });
    const {page}=game;
    const enter=page.locator('.rg-fullscreen');
    if(mode==='standalone'){
      assert.ok(await enter.isHidden());
      assert.ok(await page.locator('.rg-fullscreen-option').evaluate(el=>el.hidden));
    }else{
      await enter.tap();
      const guide=page.locator('.rg-rotate[open]');
      await guide.getByText(/作为网页 App 打开/).waitFor();
      assert.ok(await guide.evaluate(el=>el.scrollHeight<=el.clientHeight));
      await guide.getByRole('button').tap();
      await guide.waitFor({state:'hidden'});
    }
    await game.clean();
    await page.close();
  }
  console.log('PASS landscape fullscreen, exit, denied and silent requests, iPhone guide and standalone');
}

async function menu(browser,base){
  // One continuous trip, already moving before the game bundle runs.
  const loading=await newGamePage(browser,{javaScriptEnabled:false});
  await loading.goto(base);
  const scene=loading.locator('.rg-loader');
  assert.equal(await scene.count(),1);
  for(const part of ['bean','saw','log','stall','coin']){
    assert.equal(await scene.locator('.ld-'+part).count(),1,'Expected one '+part);
  }
  // Layer order keeps the far shoulder behind the bean throughout the trip.
  assert.deepEqual(await scene.locator('.ld-bean > :is(.ld-far,.ld-body,.ld-hand)')
    .evaluateAll(parts=>parts.map(part=>part.getAttribute('class'))),['ld-far','ld-body','ld-hand']);
  assert.ok(await scene.evaluate(root=>{
    const shapes='path,rect,circle,ellipse,polygon,polyline,line,use';
    const figures=document.getElementById('paper-bean').ownerSVGElement;
    return [root,figures].every(root=>Array.from(root.querySelectorAll(shapes))
      .every(shape=>getComputedStyle(shape).stroke==='none'));
  }),'Loader art should use solid silhouettes');
  assert.ok(await scene.evaluate(root=>{
    const periods=selector=>root.querySelector(selector).getAnimations({subtree:true})
      .map(animation=>animation.effect.getTiming().duration);
    const coin=periods('.ld-coin');
    return periods('.ld-log').some(ms=>ms>0&&coin.includes(ms));
  }),'The falling log and payment should share one animation cycle');
  assert.ok(await scene.evaluate(root=>{
    const point=(part,x=0,y=0)=>new DOMPoint(x,y).matrixTransform(root.querySelector('.ld-'+part+' > svg').getScreenCTM());
    const animations=root.getAnimations({subtree:true});
    // Animating SVG descendants stalls in WebKit during scene construction.
    if(!animations.every(({effect})=>effect.target instanceof HTMLElement))return false;
    const duration=root.querySelector('.ld-log').getAnimations()[0].effect.getTiming().duration;
    for(const animation of animations)animation.pause();
    return [.48,.55,.62,.66].every(beat=>{
      for(const animation of animations)animation.currentTime=duration*beat;
      const hip=root.querySelector('.ld-bean').getBoundingClientRect(),eyes=point('eyes',7,-61),back=point('log'),end=point('log',0,-90);
      const near=point('hand',46),far=point('far',46);
      return back.x<hip.x&&back.y<end.y&&eyes.y<end.y&&end.y<hip.y&&
        eyes.x<far.x&&far.x<near.x&&far.y<end.y&&end.y<near.y;
    });
  }),'The far hand should reach forward less than the near hand during the shoulder carry');
  for(const [width,height] of [[1280,720],[844,390],[932,430]]){
    await loading.setViewportSize({width,height});
    assert.equal(await loading.locator('.rg-title').isVisible(),false);
    assert.ok(await scene.evaluate(el=>{
      const r=el.getBoundingClientRect();
      return r.width>0&&r.height>0&&r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&
        el.getAnimations({subtree:true}).length>0;
    }),'Loading scene clipped or static at '+width+'×'+height);
  }
  await loading.emulateMedia({reducedMotion:'reduce'});
  await loading.waitForFunction(()=>!document.querySelector('.rg-loader').getAnimations({subtree:true}).length);
  assert.ok(await scene.evaluate(root=>{
    const bounds=name=>{
      const layer=root.querySelector('.ld-'+name);
      return (name==='left'||name==='right'?layer.querySelector('.ld-knee use'):layer.querySelector('use,path')).getBoundingClientRect();
    };
    const bean=bounds('body'),saw=root.querySelector('.ld-saw path:nth-child(3)').getBoundingClientRect(),trunk=bounds('log');
    const legs=(bounds('left').bottom-bean.bottom)/bean.height;
    return legs>.52&&legs<.61&&Math.abs(bounds('left').bottom-bounds('right').bottom)<1&&
      saw.left>bean.right&&saw.right>trunk.left&&saw.right<trunk.right&&
      bounds('stall').width===0&&bounds('coin').width===0;
  }),'Reduced motion should preserve the bean sawing into the trunk');
  await loading.close();
  for(const mobile of [false,true]){
    const game=await openGame(browser,base+'/?test&renderer=webgl',{mobile});
    const {page}=game;
    const press=selector=>mobile?page.locator(selector).tap():page.locator(selector).click();
    const choose=(action,bean)=>bean?pressBean(page,action,mobile):press('.rg-sign button[data-action="'+action+'"]:enabled');
    assert.equal(await page.locator('.rg-fullscreen').isVisible(),mobile);
    assert.equal(await page.locator('.rg-map-editor,.rg-editor,#snapshot').count(),0);
    if(mobile){
      const full=await page.locator('.rg-fullscreen').boundingBox();
      assert.ok(full&&full.x<50&&full.y>page.viewportSize().height*.75);
    }
    await shot(game,mobile?'menu-touch':'menu');
    await checkMenu(page);
    if(mobile){
      await page.setViewportSize({width:640,height:360});
      await frames(page);
      await checkMenu(page);
    }
    await press('.rg-enter');
    await checkMenu(page,['new']);
    assert.equal(await page.locator('.rg-sign .rg-enter').getAttribute('aria-description'),'红豆豆');
    assert.equal(await page.locator('.rg-sign .rg-multi').isEnabled(),false);
    await press('.rg-plank[aria-pressed=false]');
    await checkMenu(page,['create','join']);
    await press('.rg-plank[aria-pressed=false]');
    await checkMenu(page,['new']);
    await press('.rg-back');
    await checkMenu(page);
    await press('.rg-multi');
    await checkMenu(page,['create','join']);
    for(const bean of [false,true])for(const action of ['create','join']){
      await choose(action,bean);
      const lobby=page.locator('.rg-lan[open]');
      await lobby.waitFor();
      assert.equal(await lobby.getAttribute('data-mode'),action);
      await checkRoomHeading(lobby,action);
      assert.equal(await lobby.locator('[data-mode]').count(),0);
      assert.equal(await lobby.locator('.rg-lan-room').isVisible(),action==='create');
      assert.equal(await lobby.locator('.rg-lan-rooms').isVisible(),action==='join');
      assert.equal(await page.locator('.rg-opening[open]').count(),0);
      await page.keyboard.press('Escape');
      await lobby.waitFor({state:'detached'});
      await checkMenu(page,['create','join']);
    }
    await page.keyboard.press('Escape');
    await checkMenu(page);
    await press('.rg-options');
    await checkSettings(page,false);
    const sound=page.locator('.rg-menu-sound');
    const before=await sound.getAttribute('aria-pressed');
    await press('.rg-menu-sound');
    assert.equal(await sound.getAttribute('aria-pressed'),String(before!=='true'));
    if(mobile)await press('#tab-display');
    else await page.locator('#tab-general').press('ArrowRight');
    await checkDisplay(page);
    await press('#tab-advanced');
    assert.ok(await page.locator('#guide-advanced #show-performance').isVisible());
    assert.ok(await page.locator('#tab-help').isHidden());
    await press('.rg-resume');
    await page.locator('.rg-manual[open]').waitFor({state:'detached'});
    await checkMenu(page);
    await game.clean();
    await page.close();
  }
  console.log('PASS desktop and touch menus, fresh slot, bean and label hits, distinct lobbies, settings and return');
}

async function opening(browser,base){
  for(const quick of [false,true]){
    const game=await openGame(browser,base+'/?test&renderer=webgl');
    const {page}=game;
    await page.emulateMedia({reducedMotion:quick?'reduce':'no-preference'});
    // The bank loads alongside the 3D world. The first real gesture must
    // schedule all three samples even with the board transition disabled.
    await page.evaluate(()=>{
      const proto=AudioBufferSourceNode.prototype,start=proto.start;
      window.boardSounds=[];
      proto.start=function(...args){
        if(this.buffer?.length)boardSounds.push(this.buffer.sampleRate);
        return start.apply(this,args);
      };
      window.endSoundProbe=()=>{proto.start=start;return boardSounds};
    });
    await page.locator('.rg-enter').click();
    const sounds=await page.evaluate(()=>endSoundProbe());
    assert.ok(sounds.length>=3&&sounds.every(rate=>rate===24000),'Incomplete first board sound');
    // Count real world passes instead of relying on CI frame times. The
    // handheld has an orthographic camera and must not redraw the cabin.
    await page.evaluate(()=>{
      const renderer=testRender.renderer,render=renderer.render;
      window.entryPasses=[];
      const draw=testRender.draw,prepare=draw.prepareTake;
      draw.prepareTake=function(...args){
        const load=document.querySelector('.rg-load');
        window.entryCovered=load.querySelector('.rg-options').disabled&&
          !load.querySelector('.rg-sign').getClientRects().length&&
          load.querySelector('.rg-loading-note').getBoundingClientRect().height>=innerHeight;
        return prepare.apply(this,args);
      };
      renderer.render=function(scene,camera,...args){
        if(camera.isPerspectiveCamera&&!camera.userData.mirror&&!scene.getObjectByName('ForestMenu')){
          const film=document.querySelector('.rg-opening[open]');
          if(film&&!film.classList.contains('is-leaving'))return;
          entryPasses.push(film?'film':
            document.querySelector('.fs-saved')?'lowering':'exposed');
        }
        return render.call(this,scene,camera,...args);
      };
    });
    await page.locator('.rg-sign [data-action=new]').click();
    const dialog=page.locator('.rg-opening[open]');
    await dialog.getByRole('button',{name:'长按跳过',exact:true}).waitFor();
    await page.waitForFunction(()=>document.querySelector('.rg-opening audio')?.currentTime>0);
    assert.equal(await page.evaluate(()=>window.entryCovered),true,'Cold compilation must be covered');
    await page.keyboard.press('Space');
    assert.ok(await dialog.isVisible()&&!await page.locator('.rg-opening.is-holding').count());
    if(quick){
      await page.keyboard.down('Enter');
      await dialog.waitFor({state:'detached',timeout:5000});
      await page.keyboard.up('Enter');
    }else{
      // Let the browser present the final title and fire a real ended event.
      await dialog.locator('audio').evaluate(audio=>{audio.currentTime=audio.duration-1.5});
      await page.locator('.rg-opening.is-title').waitFor();
      await page.locator('.rg-opening .rg-wood-wipe').waitFor();
      await page.locator('.face-studio .rg-wood-wipe').waitFor();
    }
    await page.locator('.face-studio[open]').waitFor();
    await page.locator('.rg-wood-wipe').waitFor({state:'detached'});
    assert.equal(await page.locator('dialog[open]').count(),1);
    assert.deepEqual(await page.evaluate(()=>entryPasses),['film','film']);
    await page.keyboard.press('Enter');
    await page.locator('.fs-confirm').click();
    await page.locator('.rg-welcome[open]').waitFor();
    assert.deepEqual(await page.evaluate(()=>entryPasses),['film','film','lowering']);
    assert.equal(await page.locator('body > #view').count(),1);
    await game.clean();
    await page.close();
  }
  const {page,errors}=await openGame(browser,base+'/?test&renderer=webgl');
  await page.evaluate(()=>{
    const draw=testRender.draw,take=draw.take;
    window.shadowOrder=[];
    draw.take=function(s,dt,controls,...args){
      const result=take.call(this,s,dt,controls,...args);
      if(controls.compileOnly)return result.then(release=>{
        if(!release)return;
        shadowOrder.push('compiled');
        return ()=>{shadowOrder.push('released');release()};
      });
      if(shadowOrder.length===1)shadowOrder.push('drawn');
      return result;
    };
    draw.prepareCabin=()=>Promise.reject(Error('injected cabin failure'));
  });
  await page.locator('.rg-enter').click();
  await page.locator('.rg-sign [data-action=new]').click();
  await page.locator('.rg-opening audio').dispatchEvent('ended',{bubbles:false});
  await page.locator('.rg-error[open] button:enabled').waitFor();
  assert.equal(await page.locator('.rg-opening,.face-studio,.rg-hud.is-live').count(),0);
  assert.equal(errors.length,1);
  assert.match(errors[0],/injected cabin failure/);
  assert.deepEqual(await page.evaluate(()=>shadowOrder),['compiled','drawn','released']);
  await page.close();
  console.log('PASS opening title, wipe to face studio, keyboard hold and reduced motion');
}

async function continueSolo(browser,base){
  const game=await openGame(browser,base+'/?test&renderer=webgl');
  const {page}=game;
  await enterGame(page);
  await page.evaluate(()=>{testRun.state.coins=123});
  await returnToTitle(page);
  await page.locator('.rg-enter').click();
  await checkMenu(page,['continue','new']);
  await pressBean(page,'continue',false);
  await skipOpening(page);
  await page.locator('.rg-hud.is-live').waitFor();
  assert.equal(await page.evaluate(()=>testRun.state.coins),123);
  assert.equal(await page.evaluate(()=>testRun.state.tutorial),false);
  assert.equal(await page.locator('.rg-opening[open],.face-studio[open],.rg-welcome[open]').count(),0);
  await page.reload();
  await page.locator('.rg-enter:enabled').click();
  await checkMenu(page,['continue','new']);
  await pressBean(page,'new',false);
  await page.waitForFunction(()=>document.querySelector('.rg-opening audio')?.currentTime>0);
  assert.equal(await page.locator('.rg-hud.is-live').count(),0);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('timber-valley.solo.v2')).coins),123);
  await page.locator('.rg-opening audio').evaluate(audio=>{audio.currentTime=audio.duration-.7});
  await page.locator('.rg-hud.is-live').waitFor();
  await page.locator('.rg-wood-wipe').waitFor({state:'detached'});
  await page.locator('.rg-welcome[open]').waitFor();
  assert.equal(await page.locator('dialog[open]').count(),1);
  assert.equal(await page.evaluate(()=>testRun.state.coins),0);
  assert.equal(await page.evaluate(()=>testRun.state.tutorial),true,'有旧存档时，重新开始依然有教学');
  await game.clean();
  await page.close();
  console.log('PASS opening on resume and fresh start, old slot preserved until handoff');
}

// Keep Chrome's RAF for loading and the studio. Advance gameplay explicitly
// so a fast device can reproduce several skipped draws without sleeping.
async function renderFrames(browser,base,mode){
  const {page,clean}=await openGame(browser,base+'/?test&renderer='+mode,{
    mobile:true,quality:'low',init:()=>{
      const raf=window.requestAnimationFrame.bind(window);
      window.frameProbe={track(fn){this.frame=fn}};
      window.requestAnimationFrame=fn=>fn===frameProbe.frame?0:raf(fn);
    }
  });
  await backend(page,mode==='webgpu'?'WebGPU':'WebGL 2 · TSL','Rapier');
  const menuRecords=()=>page.evaluate(()=>{
    let count=0;
    for(const {object} of testRender.renderer._objects._renderObjects){
      for(let p=object;p;p=p.parent)if(p.name==='ForestMenu'){count++;break}
    }
    return count;
  });
  assert.ok(await menuRecords()>0);
  await enterGame(page);
  assert.equal(await menuRecords(),0,'进入游戏后仍有首页渲染记录');
  const passes=await page.evaluate(time=>{
    const {renderer,draw}=testRender,render=renderer.render;
    const views=[];
    renderer.render=function(scene,camera,...args){
      if(camera.isOrthographicCamera)views.push('shadow');
      else views.push(camera.userData.mirror?'mirror':'main');
      return render.call(this,scene,camera,...args);
    };
    testRun.state.dayTime=time;
    try{draw.prepareCabin()}finally{renderer.render=render}
    return views;
  },phaseSeconds-fadeSeconds/2);
  assert.deepEqual(passes,['mirror','main','shadow']);
  if(mode==='webgpu'){
    const result=await page.evaluate(async()=>{
      const queue=testRender.renderer.backend.device.queue;
      const now=performance.now(),frame=frameProbe.frame;
      Object.assign(testRun.state,{noise:1,quiet:0,chopNoiseActive:true});
      // No microtask checkpoint until both samples are overdue.
      frame(now);
      frame(now+100);
      const skipped=[200,300,400].map(t=>frame(now+t)===false);
      await queue.onSubmittedWorkDone();
      frame(now+500);
      return {skipped,shown:document.querySelector('.rg-meter').getAttribute('aria-valuenow')};
    });
    assert.deepEqual(result,{skipped:[true,true,true],shown:'100'});
  }
  await clean();
  await page.close();
  console.log('PASS',mode,'cover cleanup, mirror shadows'+(mode==='webgpu'?', skipped frames and HUD':''));
}

async function lifecycle(browser,base,mode){
  const {page,clean}=await openGame(browser,base+'/?test&renderer='+mode+'&physics=rapier',
    {viewport:{width:800,height:450}});
  await page.emulateMedia({reducedMotion:'no-preference'});
  await backend(page,mode==='webgpu'?'WebGPU':mode==='webgl2'?'WebGL 2 · TSL':'WebGL 2','Rapier');
  // The title scene temporarily owns the renderer and hides the actors.
  // Measure reconnects after the opening has returned the real game view.
  await enterGame(page);
  // This single-player fixture adds synthetic actors below without joining a room.
  await page.evaluate(()=>testRender.preparePeers());
  const result=await page.evaluate(()=>{
    const {draw,renderer}=testRender,s=testRun.state;
    const render=()=>draw(1/60,{reset:true},.25,1);
    // Only this diagnostic knows about the internal Three r187 render set.
    const records=renderer.isWebGPURenderer?renderer._objects._renderObjects:null;
    const memory=()=>[records?.size,renderer.info.memory.geometries,renderer.info.memory.textures];
    let world;
    const original=renderer.render;
    renderer.render=function(scene,camera,...args){
      if(camera.isPerspectiveCamera&&!camera.userData.mirror)world=scene;
      return original.call(this,scene,camera,...args);
    };
    try{render()}finally{renderer.render=original}
    const partner=id=>{
      const node=world.getObjectByName('Partner_'+id);
      return node&&{x:node.position.x,z:node.position.z,visible:node.visible};
    };
    const previous=s.remotePeers,peers=s.remotePeers=new Map();
    Object.assign(s,{x:79,y:81,yaw:0,pitch:0,viewYaw:0,orbitTime:0});
    // Real peers have a simulation target as well as an interpolated rig.
    const peer=(id,y)=>{
      const current={...s,remotePeers:null,x:82,y,yaw:Math.PI,axe:4,toolIdle:0,face:null,pet:'Woodpecker',
        petPose:{x:80,y:y+.4,yaw:Math.PI/2,speed:1.6},
        truck:{ride:4,x:84,y:y-1,yaw:0,speed:0}};
      return {id,name:'访客'+id,lastSeen:performance.now(),current,target:{...current}};
    };
    peers.set(1,peer(1,80));
    // Load each shared mesh and coat once before measuring per-player rigs.
    const species=['Maodie','Raccoon','Naiwa'];
    const warm=peer(2,82);
    peers.set(2,warm);
    for(const pet of species){warm.current.pet=pet;render()}
    peers.delete(2);
    render();render();
    const firstPartner=partner('Woodpecker');
    const owned=new Set(world.children);
    const remoteEffect=name=>world.children.find(o=>o.name===name&&!owned.has(o));
    function logRecords(){
      const bark=new Set(),ends=new Set();
      function collect(object){
        if(object.name==='LogBark')bark.add(object);
        if(object.name==='EndGrain')ends.add(object);
      }
      if(records)for(const entry of records)collect(entry.object);
      else world.traverseVisible(collect);
      const instances=parts=>Array.from(parts).reduce((n,o)=>n+(o.isInstancedMesh?o.count:1),0);
      return {parts:bark.size+ends.size,bark:instances(bark),ends:instances(ends)};
    }
    const rows=[];
    for(let i=0;i<20;i++){
      for(let j=0;j<21;j++)s.drops.push({x:81+(j%7)*.52,y:81+(Math.floor(j/7)-1)*.65,
        kind:'birch',radius:.275,rotation:[0,0,0,1],height:testRun.ground(81,81)+.5});
      render();
      const live=logRecords();
      const drawn=new Set();
      for(const part of world.children){
        if(part.isInstancedMesh&&['LogBark','EndGrain'].includes(part.name)){
          part.onAfterRender=()=>drawn.add(part.name);
        }
      }
      render();
      if(drawn.size!==2)throw Error('Both bark and end grain must be rendered');
      s.drops.length=0;render();
      const left=logRecords();
      const guest=peer(2,82);
      peers.set(2,guest);render();
      guest.current.axe=6;guest.current.shakeTime=.9;guest.name='改名';render();
      guest.current.carryingKind='pine';guest.current.truck.ride=5;render();
      const pet=species[i%species.length];
      guest.current.pet=pet;
      guest.current.petPose={x:80.5,y:82.25,yaw:-Math.PI/2,speed:.7};
      guest.current.petWork=i%2?{id:pet,index:0,elapsed:.62}:null;
      render();
      const livePartner=partner(pet);
      guest.current.carryingKind='birch';guest.current.truck.ride=4;render();
      Object.assign(guest.current,{carryingKind:null,skating:true,skateSpeed:6,skateYaw:0,riderYaw:0,
        trick:{id:'backflip'},air:.5,flip:.25});
      render();
      const trail=remoteEffect('Skate_Trail');
      let painted=false;
      trail.onAfterRender=()=>{painted=true};
      guest.current.flip=.4;render();
      Object.assign(guest.current,{skating:false,trick:null,air:0,flip:0,rideHome:{elapsed:5,progress:.5}});
      render();
      const ride=remoteEffect('Cable_Remote_Ride');
      if(!ride?.getObjectByName('Cable_Remote_Carrier').visible)throw Error('Missing remote carrier');
      // Cover both finishing a ride and disconnecting mid-flight.
      if(i%2){
        guest.current.rideHome=null;render();
        if(ride.parent)throw Error('Carrier remained after arrival');
      }
      peers.delete(2);render();render();
      if(!painted||trail.parent||ride.parent||remoteEffect('Skate_Sparks'))throw Error('Remote effect lifecycle');
      rows.push({live,left,livePartner,leftPartner:partner(pet),memory:memory()});
    }
    s.remotePeers=previous;
    render();
    // The film and the saved game share the same scene. Equal hit counts
    // must not leave a film-only material on the live trunk or its stump.
    const film={...s,trees:s.trees.slice()};
    film.trees[23]={...s.trees[23],hits:1,cut:false,marks:[]};
    draw.take(film,0,{reset:true},0);
    const trunk=world.children.find(o=>o.userData.treeIndex===23).userData.near.children[0];
    const bark=trunk.material;
    for(const cut of [false,true]){
      const tree=film.trees[23]={...s.trees[23],hits:3,cut:false,marks:[{x:.15,y:1,z:.2,damage:3}]};
      draw.take(film,0,{reset:true},0);
      const effect=trunk.material;
      if(effect===bark)throw Error('Film did not create a scar');
      let released=0;
      effect.addEventListener('dispose',()=>released++);
      if(cut){
        tree.cut=true;
        draw.take(film,0,{reset:true},0);
      }
      film.trees[23]={...tree,marks:[],hits:cut?tree.wood.hp:3};
      draw.take(film,0,{reset:true},0);
      const root=cut?world.getObjectByName('Stump_23').getObjectByName('RootBark'):trunk;
      if(released!==1||root.material!==bark)throw Error('Film scar survived handoff');
      render();
    }
    if(records){
      // The zero-count proxy should keep the node graph alive across the
      // cover handoff. Render two real hits with different local heights.
      const warmCut=Array.from(records).find(r=>r.material.userData.scars&&r.object.count===0);
      if(!warmCut||warmCut.object.parent)throw Error('Missing detached notch program');
      const trees=s.trees.filter(t=>t.kind==='pine'&&!t.cut&&!t.hits&&t.wood.hp>1).slice(0,2);
      for(const [i,tree] of trees.entries())testRun.applyRemoteTreeHit(tree.index,1,{x:0,y:1+i*.25,z:.2},s);
      render();
      const stems=trees.map(t=>world.children.find(o=>o.userData.treeIndex===t.index).userData.near.children[0]);
      const painted=new Set();
      for(const stem of stems){
        stem.frustumCulled=false;
        stem.onAfterRender=()=>painted.add(stem);
      }
      render();
      if(painted.size!==2||stems.some(({material},i)=>material.colorNode!==warmCut.material.colorNode||
        material.userData.scars[0].y!==1+i*.25))throw Error('Per-tree notch data');
    }
    return {firstPartner,rows,lastPartner:partner('Woodpecker')};
  });
  assert.equal(result.lastPartner,undefined,'最后一名队友离开后宠物仍留在场景中');
  assert.deepEqual(result.firstPartner,{x:-16,z:80.4-64,visible:true});
  for(const row of result.rows){
    assert.deepEqual(row.live,{parts:2,bark:21,ends:21},'每根原木都需要树皮和两端年轮');
    assert.equal(row.left.parts,0,'已退场的原木仍有渲染记录');
    assert.deepEqual(row.livePartner,{x:-15.5,z:18.25,visible:true});
    assert.equal(row.leftPartner,undefined,'队友离开后宠物仍留在场景中');
    assert.deepEqual(row.memory,result.rows[0].memory,'重复进出后资源数量发生变化');
  }
  await clean();
  await page.close();
  console.log('PASS',mode,'20 × 21 logs, pets, trails, cable rides and 20 peer reconnects',result.rows.at(-1));
}

// Check the actual texture allocations on both WebGL backends. A driver
// may report MAX_TEXTURE_SIZE=8192 but reject 2D arrays wider than 2048.
function watchMorphTextures(){
  const gl=WebGL2RenderingContext.prototype,allocate=gl.texStorage3D;
  window.morphSizes=[];
  gl.texStorage3D=function(target,levels,format,width,height,depth){
    if(target===this.TEXTURE_2D_ARRAY&&format===this.RGBA32F){
      window.morphSizes.push([width,height,depth]);
    }
    return allocate.apply(this,arguments);
  };
}

async function checkFirstTree(page,touch){
  const index=await page.evaluate(()=>{
    const s=testRun.state,tree=s.trees.find(t=>t.x===40.77&&t.kind==='birch');
    Object.assign(s,{x:tree.x-2.4,y:tree.y,yaw:0,pitch:-.16,viewYaw:0,orbitTime:0,jeans:0});
    return tree.index;
  });
  const meter=page.locator('.rg-hint.is-tree:visible');
  await meter.filter({hasText:'白桦 · 耐久 50/50'}).waitFor();
  if(touch)await page.evaluate(lock=>{testRun.step(1/60,{strike:true,lock})},index);
  else await page.evaluate(i=>{testRun.applyRemoteTreeHit(i,1,{x:0,y:1,z:.25},testRun.state)},index);
  await meter.filter({hasText:'白桦 · 耐久 49/50'}).waitFor();
  assert.equal(await meter.evaluate(el=>getComputedStyle(el,'::after').getPropertyValue('--durability')),'98%');
  const guide=page.locator('.rg-guide:visible');
  assert.match(await guide.innerText(),/砍倒第一棵树/);
  const top=await guide.boundingBox(),bottom=await meter.boundingBox();
  assert.ok(top.y+top.height<bottom.y&&bottom.y+bottom.height<=page.viewportSize().height);
  if(touch){
    const stick=await page.locator('.rg-stick').boundingBox(),actions=await page.locator('.rg-actions').boundingBox();
    assert.ok(stick.x+stick.width<bottom.x&&bottom.x+bottom.width<actions.x);
  }else{
    const viewport=page.viewportSize();
    await page.setViewportSize({width:640,height:360});
    const stats=page.locator('.rg-performance:visible');
    await stats.waitFor();
    const bar=await meter.boundingBox();
    assert.ok(bar.y+bar.height<(await stats.boundingBox()).y,'性能面板遮挡树木耐久');
    await page.setViewportSize(viewport);
  }
}

async function desktop(browser,base,mode){
  const native=mode==='webgpu';
  const physics='rapier';
  const game=await openGame(browser,base+'/?test&renderer='+mode+'&physics='+physics,
    {init:native?undefined:watchMorphTextures});
  const {page,clean}=game;
  await backend(page,native?'WebGPU':mode==='webgl2'?'WebGL 2 · TSL':'WebGL 2','Rapier');
  await enterGame(page);
  await page.waitForFunction(()=>testRun.state.atMirror);
  if(!native){
    const sizes=await page.evaluate(()=>window.morphSizes);
    assert.ok(sizes.some(([,height,depth])=>height>1&&depth>1),'未测到多行角色变形纹理');
    assert.ok(sizes.every(([width])=>width<=2048),'角色变形纹理超过移动端数组宽度');
  }
  await page.locator('.rg-guide:visible').waitFor();
  assert.equal(await page.locator('.rg-guide strong').textContent(),'走出木屋');
  assert.match(await page.locator('.rg-hint:visible').innerText(),/换装/);
  await page.keyboard.down('s');
  await page.waitForFunction(()=>testRun.state.y>93);
  await page.keyboard.up('s');
  await page.keyboard.press('e');
  await page.locator('.rg-toast.show').waitFor();
  await shot(game,mode+'-guide');
  const badge=await mapBadge(page,false);
  const guide=await page.locator('.rg-guide').boundingBox();
  const toast=await page.locator('.rg-toast').boundingBox();
  assert.match(await page.locator('.rg-toast').textContent(),/在收木场圆台交货/);
  assert.ok(toast.y>=guide.y+guide.height&&toast.y+toast.height<page.viewportSize().height/2);
  await page.evaluate(()=>{
    const proto=CanvasRenderingContext2D.prototype,draw=proto.drawImage;
    const paper=document.querySelector('.rg-map-paper');
    window.paperSized=false;
    proto.drawImage=function(image,...args){
      if(image===paper){
        window.paperSized=paper.naturalWidth>0&&this.canvas.width===paper.naturalWidth&&
          this.canvas.height===paper.naturalHeight;
        proto.drawImage=draw;
      }
      return draw.call(this,image,...args);
    };
  });
  await page.keyboard.press('m');
  await page.waitForFunction(()=>testRun.state.mapOpen);
  assert.deepEqual(await mapBadge(page,true),badge);
  await frames(page,64);
  assert.ok(await page.evaluate(()=>paperSized),'First map missed its full-size artwork');
  await shot(game,mode+'-map');
  await page.keyboard.press('m');
  await page.waitForFunction(()=>!testRun.state.mapOpen);
  assert.deepEqual(await mapBadge(page,false),badge);
  await page.keyboard.press('h');
  await checkSettings(page,true);
  await page.locator('#tab-display').click();
  const pausedAt=await page.evaluate(()=>testRun.state.dayTime);
  await shot(game,mode+'-display');
  await checkDisplay(page);
  assert.equal(await page.evaluate(()=>testRun.state.dayTime),pausedAt);
  await page.locator('[name=quality][value=low]').check();
  await page.keyboard.press('Escape');
  await page.locator('.rg-manual[open]').waitFor({state:'detached'});
  await frames(page);
  await page.keyboard.press('h');
  assert.equal(await page.locator('#tab-display').getAttribute('aria-selected'),'true');
  await page.locator('[name=quality][value=high]').check();
  await page.keyboard.press('h');
  await page.evaluate(()=>Object.assign(testRun.state,{x:22,y:91.5,pitch:0,yaw:-Math.PI/2,viewYaw:0}));
  await page.waitForFunction(()=>testRun.state.atMirror);
  await frames(page,30);
  await checkCabinImage(await shot(game,mode+'-mirror'));
  await page.keyboard.press('e');
  await page.locator('.face-studio[open] .fs-leave').waitFor();
  await shot(game,mode+'-studio');
  // In the mirror, F2 belongs to the face editor even on a developer build.
  await page.keyboard.press('F2');
  const slider=page.locator('.face-studio.fs-editing[open] .fs-slider-0');
  await slider.waitFor();
  assert.equal(await page.locator('.rg-dev[open]').count(),0);
  const saved=await page.evaluate(()=>testRun.state.characterFace);
  const offset=Number(await slider.inputValue());
  await slider.press('ArrowRight');
  assert.equal(Number(await slider.inputValue()),offset+1);
  await page.keyboard.press('F2');
  await page.locator('.face-studio[open]:not(.fs-editing)').waitFor();
  await page.locator('.fs-palette').click();
  await page.locator('.fs-brightness').press('Home');
  assert.equal(await page.locator('.fs-brightness').getAttribute('aria-valuenow'),'0');
  await page.locator('.fs-color-apply').click();
  await page.locator('.fs-leave').click();
  await page.locator('.face-studio').waitFor({state:'detached'});
  assert.deepEqual(await page.evaluate(()=>testRun.state.characterFace),saved);
  assert.equal(await page.locator('body > #view').count(),1);
  await page.keyboard.press('F2');
  await page.locator('.rg-dev[open]').waitFor();
  await page.keyboard.press('F2');
  await page.locator('.rg-dev[open]').waitFor({state:'hidden'});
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
  await checkFirstTree(page,false);
  await shot(game,mode+'-notch');
  const inks=new Set(),fills=new Set();
  for(const noise of [.60,.92,.59]){
    await page.evaluate(noise=>{Object.assign(testRun.state,{noise,quiet:0,chopNoiseActive:true})},noise);
    await frames(page,2);
    const [ink,fill]=await page.locator('.rg-noise.is-visible').evaluate(gauge=>[
      getComputedStyle(gauge.querySelector('.rg-noise-amount')).stroke,
      getComputedStyle(gauge.querySelector('.rg-noise-empty path')).fill
    ]);
    inks.add(ink);
    fills.add(fill);
  }
  assert.equal(inks.size,3,'噪声读数应区分黄区、红区和降噪后的普通状态');
  assert.equal(fills.size,3,'噪声条应随读数变色');
  await page.evaluate(()=>{
    const s=testRun.state,tree=s.trees.find(t=>t.x===40.77&&t.kind==='birch');
    s.noise=0;
    testRun.physics.fell(tree);
  });
  await page.waitForFunction(()=>testRun.state.drops.some(l=>!l.falling));
  await shot(game,mode+'-felled');
  assert.ok(await page.locator('.rg-hint.is-tree').isHidden());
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
  await page.keyboard.press('c');
  assert.equal(await page.locator('.rg-hud.is-photo').count(),0,'C 键不应打开拍照');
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

async function publishedMap(browser,base,gpu){
  const game=await openGame(browser,base+'/?test&renderer='+(gpu?'webgpu':'webgl')+'#scene-editor',{
    init:()=>{
      const key='doudou-valley-editor:1:/';
      localStorage.setItem(key,'private map');
      window.oldMapReads=0;
      const get=Storage.prototype.getItem;
      Storage.prototype.getItem=function(name){
        if(name===key)window.oldMapReads++;
        return get.call(this,name);
      };
    }
  });
  const {page}=game;
  assert.equal(await page.locator('.rg-map-editor,.rg-editor,#snapshot,#play-scene,.rg-back-edit').count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.hasAttribute('data-scene-backup')),false);
  await enterGame(page);
  await backend(page,gpu?'WebGPU':'WebGL 2','Rapier');
  assert.deepEqual(await page.evaluate(()=>({
    trees:testRun.state.trees.length,protected:testRun.layout.trees.filter(t=>t.protected).map(t=>t.instanceId),
    custom:testRun.layout.customScene
  })),{trees:573,protected:['copy-81'],custom:false});
  await page.keyboard.press('m');
  await page.waitForFunction(()=>testRun.state.mapOpen);
  const openedAt=await page.evaluate(()=>testRun.state.dayTime);
  await page.waitForFunction(t=>testRun.state.dayTime>=t+1.1,openedAt);
  await shot(game,'published-map');
  await page.keyboard.press('m');
  await page.waitForFunction(()=>!testRun.state.mapOpen);
  await page.keyboard.press('F2');
  await page.locator('.rg-dev[open]').waitFor();
  await page.locator('.rg-dev [data-rich]').click();
  await page.waitForFunction(()=>testRun.state.coins===9999);
  await page.keyboard.press('F2');
  await page.locator('.rg-dev[open]').waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>window.oldMapReads),0);
  assert.equal(await page.evaluate(()=>localStorage.getItem('doudou-valley-editor:1:/')),'private map');
  assert.deepEqual(await page.evaluate(()=>performance.getEntriesByType('resource').filter(
    r=>/\/play\/editor\/|\/api\/scene-backup/.test(r.name)).map(r=>r.name)),[]);
  await game.clean();
  await page.close();
  console.log('PASS published map, retired editor links, development controls and paper map');
}

// The guest has no vehicle unlocked. Exercise the actual boarding input,
// then check both clients agree on the position when the driver steps off.
async function shareTruck(a,b,touch){
  const board=()=>touch?b.locator('[data-action=board]').tap():b.keyboard.press('f');
  await a.evaluate(()=>{testRun.state.truck={ride:5,x:80,y:70,yaw:0,speed:0,tailgate:0}});
  await b.evaluate(()=>{Object.assign(testRun.state,{x:80,y:72,yaw:0})});
  await b.waitForFunction(()=>testRun.state.boardAction==='上车');
  await board();
  await b.waitForFunction(()=>testRun.state.driving&&testRun.state.ride===5);
  await a.waitForFunction(()=>!testRun.state.truck&&[...testRun.state.remotePeers.values()][0].current.driving);
  await b.keyboard.down('w');
  await b.waitForFunction(()=>testRun.state.x>81);
  await b.keyboard.up('w');
  await b.waitForFunction(()=>testRun.state.truck.speed===0);
  if(!touch){
    await a.evaluate(x=>{Object.assign(testRun.state,{x,y:68})},await b.evaluate(()=>testRun.state.x));
    await a.waitForFunction(()=>testRun.state.boardAction==='搭车');
    await a.keyboard.press('f');
    await a.waitForFunction(()=>!!testRun.state.passenger);
  }
  await board();
  await b.waitForFunction(()=>!testRun.state.driving&&!testRun.state.truck);
  await a.waitForFunction(()=>testRun.state.truck?.x>81&&![...testRun.state.remotePeers.values()][0].current.truck);
  if(!touch){
    await a.waitForFunction(()=>testRun.state.passengerTruck===testRun.state.truck);
    await a.keyboard.press('f');
    await a.waitForFunction(()=>!testRun.state.passenger);
  }
}

async function lan(browser,base,hostRenderer,guestRenderer){
  const join=async(renderer,name,create)=>{
    const game=await openGame(browser,base+'/?test&renderer='+renderer+(create?'':'&room=REPLAY'));
    await enterGame(game.page,{name,create});
    return game;
  };
  const host=await join(hostRenderer,'大树','REPLAY');
  const guest=await join(guestRenderer,'小木');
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
  await b.screenshot({path:'.work/browser/qa-rescue-'+hostRenderer+'.png'});
  await a.waitForFunction(full=>testRun.state.hp===full&&!testRun.state.defeat,maxHp);
  await b.waitForFunction(()=>!testRun.state.rescue);
  // Hold the owner's clock at the first contact. The guest should see
  // the frog at the trunk, several metres from its owner, until recalled.
  const tree=await a.evaluate(()=>{
    const {state:s,step}=testRun;
    const tree=s.trees.find(t=>t.grove==='A'&&t.kind==='birch'&&!t.protected);
    Object.assign(s,{x:tree.x-1.5,y:tree.y,yaw:0,pet:'Naiwa'});
    step(1/60,{pet:true,lock:tree.index});
    for(let i=0;i<23;i++)step(1/60);
    s.x-=4;
    for(let i=0;i<10;i++)step(1/60);
    step(1/60,{map:true});
    return {index:tree.index,x:tree.x,y:tree.y};
  });
  await b.evaluate(({x,y})=>{
    Object.assign(testRun.state,{x:x-1.8,y:y+4,yaw:-Math.PI/2,viewYaw:0,pitch:-.18});
  },tree);
  await b.waitForFunction(({index,x,y})=>{
    const p=[...testRun.state.remotePeers.values()][0].current;
    return p.paused&&p.pet==='Naiwa'&&p.petWork?.index===index&&p.petWork.elapsed===.567&&
      Math.hypot(p.petPose.x-x,p.petPose.y-y)<1&&p.x<x-5&&testRun.state.trees[index].hits===40;
  },tree);
  await shot(guest,'lan-pet-'+hostRenderer);
  await a.evaluate(()=>{
    testRun.step(1/60,{map:true});
    testRun.step(1/60,{pet:true});
  });
  await b.waitForFunction(()=>{
    const p=[...testRun.state.remotePeers.values()][0].current;
    return p.petPose&&!p.petWork&&Math.hypot(p.petPose.x-p.x,p.petPose.y-p.y)<1.4;
  });
  await a.evaluate(()=>{
    const s=testRun.state;
    Object.assign(s,{x:39.8,y:75.46,yaw:0,axe:5,pet:''});
    testRun.step(1/60,{strike:true});
  });
  await a.waitForFunction(()=>testRun.state.drops.length===1);
  await b.waitForFunction(()=>testRun.state.drops.length===1&&!testRun.state.drops[0].falling);
  assert.equal(await b.evaluate(()=>[...testRun.state.remotePeers.values()][0].current.petPose),null);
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
  await shot(guest,'lan-'+hostRenderer);
  await shareTruck(a,b,false);
  await returnToTitle(a);
  assert.equal(await a.evaluate(()=>localStorage.getItem('timber-valley.solo.v2')),null);
  await b.waitForFunction(()=>testRun.state.remotePeers?.size===0&&document.querySelector('.rg-lan-badge .rg-lan-star:not([hidden])'));
  await host.clean();
  await a.close();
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
  console.log('PASS LAN',hostRenderer,'→',guestRenderer,'rescue, pets, felling, picking, dropping, shared driving and host migration');
}

async function lanOpening(browser,base){
  const host=await openGame(browser,base+'/?test&renderer=webgl',{quality:'low',viewport:{width:960,height:540}});
  const guest=await openGame(browser,base+'/?test&room=FILM&renderer=webgl',{mobile:true,quality:'auto',dpr:2});
  const a=host.page,b=guest.page;
  const requests=[];
  for(const page of [a,b])page.on('request',req=>{
    if(req.url().includes('/assets/cinematics/'))requests.push(new URL(req.url()).pathname);
  });
  async function connect(page,options){
    await joinRoom(page,options);
    await page.waitForFunction(()=>document.querySelector('.rg-opening audio')?.currentTime>0);
    await page.locator('.rg-opening .rg-film').waitFor();
    assert.equal(await page.locator('.rg-opening video').count(),0);
    assert.equal(await page.locator('.rg-opening audio').evaluate(a=>a.duration),46);
    await page.waitForFunction(()=>testRun.state.serverWorld);
  }
  await connect(a,{name:'房主',create:'FILM'});
  await connect(b,{name:'访客'});
  assert.ok(await b.locator('.rg-opening #view').evaluate(view=>
    view.width<=768&&view.width*9===view.height*16&&view.nextElementSibling.width===960));
  assert.ok(await a.locator('.rg-opening #view').evaluate(view=>
    view.nextElementSibling.classList.contains('rg-film')&&view.width===view.nextElementSibling.width));
  await a.waitForFunction(()=>testRun.state.remotePeers.size===1);
  const soundtrack=b.locator('.rg-opening audio');
  const before=await soundtrack.evaluate(audio=>audio.currentTime);
  await skipOpening(a);
  await finishEntry(a);
  assert.ok(await soundtrack.evaluate(audio=>audio.currentTime)>before);
  // The movie's tree is falling. Neither the room nor the local sim may see it.
  await soundtrack.evaluate(audio=>{audio.currentTime=21.8});
  await b.waitForFunction(()=>document.querySelector('.rg-opening audio')?.currentTime>21.85);
  for(const page of [a,b])assert.ok(await page.evaluate(()=>{
    const s=testRun.state;
    return !s.trees[23].cut&&!s.trees[23].hits&&!s.drops.length&&s.remotePeers.size===1;
  }));
  await soundtrack.evaluate(audio=>{audio.currentTime=44.5});
  await finishEntry(b);
  await b.locator('body > #view').waitFor();
  await shareTruck(a,b,true);
  for(const game of [host,guest]){
    await game.page.waitForFunction(()=>testRun.state.serverWorld&&testRun.state.remotePeers.size===1);
    assert.equal(await game.page.evaluate(()=>localStorage.getItem('timber-valley.solo.v2')),null);
    await game.clean();
  }
  assert.ok(requests.length>=2&&requests.every(path=>path==='/assets/cinematics/opening.m4a'));
  await b.close();
  await a.close();
  console.log('PASS LAN live opening, independent skip, soundtrack, isolated tree state and touch boarding');
}

async function liveOpening(browser){
  const game=await openGame(browser,file+'?renderer=webgl',{mobile:true,quality:'low'});
  const {page}=game;
  const film=page.locator('.rg-opening[open]');
  const audio=film.locator('audio');
  const slot=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('timber-valley.solo.v2')));
  async function start(action){
    await page.evaluate(()=>{
      const proto=HTMLMediaElement.prototype,load=proto.load;
      proto.load=function(){
        if(this.closest('.rg-opening')){
          window.preparedAudio=this;
          proto.load=load;
        }
        return load.apply(this,arguments);
      };
    });
    await page.locator('.rg-enter:enabled').click();
    assert.equal(await page.evaluate(()=>window.preparedAudio?.preload==='auto'&&!window.preparedAudio.isConnected),true);
    await page.locator('.rg-sign [data-action='+action+']').click();
    await page.waitForFunction(()=>document.querySelector('.rg-opening audio')?.currentTime>0);
    assert.equal(await audio.evaluate(a=>a===window.preparedAudio),true);
    assert.equal(await film.locator('video').count(),0);
    assert.equal(await audio.evaluate(a=>a.duration),46);
  }
  async function seek(t){
    await audio.evaluate(async(a,t)=>{
      a.pause();
      const ready=new Promise(resolve=>a.addEventListener('seeked',resolve,{once:true}));
      a.currentTime=t;
      await ready;
    },t);
    await frames(page,2);
    // Mobile keeps the GPU view separate from the transparent caption layer.
    const image=await film.screenshot({scale:'css'});
    const {channels}=await sharp(image).stats();
    return Math.round(channels[0].mean);
  }
  await start('new');
  const shots=new Set();
  for(const t of [2,4.6,10,19.42,21.8,26,35.8,44.9]){
    const brightness=await seek(t);
    assert.ok(brightness>20,'Empty frame at '+t);
    shots.add(brightness);
  }
  assert.ok(shots.size>=5);
  assert.equal(await slot(),null);
  await audio.evaluate(a=>a.play());
  await page.locator('.rg-opening .rg-wood-wipe').waitFor();
  await page.locator('.face-studio[open]').waitFor();
  await page.locator('.rg-wood-wipe').waitFor({state:'detached'});
  await page.keyboard.press('Enter');
  await page.locator('.fs-confirm').click();
  await page.locator('.rg-hud.is-live').waitFor();
  const saved=await slot();
  assert.deepEqual(saved.trees,[]);
  assert.deepEqual(saved.drops,[]);
  await page.reload();
  await start('continue');
  // Interrupt the falling tree with the second camera and bed pose active.
  await seek(21.9);
  await skipOpening(page,true);
  await page.locator('.rg-hud.is-live').waitFor();
  await page.locator('.rg-wood-wipe').waitFor({state:'detached'});
  const resumed=await slot();
  for(const key of ['player','coins','trees','drops','skateboard'])assert.deepEqual(resumed[key],saved[key]);
  assert.equal(await page.locator('.face-studio[open],.rg-opening[open]').count(),0);
  assert.ok(await page.locator('#view').evaluate(el=>Math.abs(el.width/el.height-innerWidth/innerHeight)<.01));
  await game.clean();
  await page.close();
  console.log('PASS offline cutscene, split screen, title, touch skip and saved game');
}

async function offline(browser,gpu){
  const query=gpu?'#full-progress':'?renderer=webgl&physics=unsupported#new-game';
  const game=await openGame(browser,file+query,{init:gpu?undefined:()=>{
    window.DecompressionStream=undefined;
    localStorage.setItem('doudou:first-trip:v1','seen');
  }});
  const page=game.page;
  await backend(page,gpu?'WebGPU':'WebGL 2','Rapier');
  assert.equal(await page.locator('.rg-lan').count(),0);
  assert.match(await page.title(),gpu?/100%/:/重新玩/);
  await page.locator('.rg-multi').click();
  await page.locator('.rg-sign [data-action=join]').click();
  await page.locator('.rg-offline[open][data-mode=join]').waitFor();
  await checkRoomHeading(page.locator('.rg-offline'),'join');
  assert.match(await page.locator('.rg-offline p').textContent(),/离线/);
  await page.keyboard.press('Escape');
  await page.locator('.rg-back').click();
  await enterGame(page);
  await page.waitForSelector('.rg-performance:visible');
  assert.equal(await page.locator('.rg-guide').isVisible(),!gpu);
  const balance=gpu?'9999':'0';
  assert.equal(await page.locator('.rg-coin').getAttribute('aria-label'),balance+' 豆豆币');
  assert.equal(await page.locator('.rg-coin-count path').count(),balance.length+1);
  await checkCabinImage(await shot(game,gpu?'offline-gpu':'offline-cpu'));
  assert.equal(await page.evaluate(()=>'testRun' in window),false);
  await page.close();
  console.log('PASS offline',gpu?'full progress · WebGPU · Rapier':'fresh start · fallback decompressor');
}

async function fallback(browser,base){
  const unavailable=await newGamePage(browser);
  await unavailable.addInitScript(()=>Object.defineProperty(window,'WebAssembly',{value:undefined}));
  await unavailable.goto(base+'/?test');
  await unavailable.locator('.rg-error[open]').waitFor();
  assert.match(await unavailable.locator('.rg-error p').innerText(),/WebAssembly/);
  assert.equal(await unavailable.locator('.rg-enter:enabled').count(),0);
  await unavailable.close();
  const game=await openGame(browser,base+'/?test&renderer=webgpu&physics=rapier',{init:()=>{
    // A saved preference from the ordinary server must not disable the dev HUD.
    localStorage.setItem('tv_display_v1',JSON.stringify({mode:'high',monitor:false}));
    Object.defineProperty(navigator,'gpu',{value:undefined});
  }});
  const {page,clean}=game;
  await backend(page,'WebGL 2','Rapier');
  await enterGame(page);
  const meter=page.locator('.rg-performance');
  await meter.waitFor();
  assert.match(await meter.innerText(),/API WebGL 2 · Three\.js r\d+\n物理 Rapier · \d+×\d+/);
  await page.keyboard.press('h');
  await page.locator('#tab-advanced').click();
  assert.ok(await page.locator('.rg-editor').isHidden());
  assert.match(await page.locator('#engine-status').innerText(),/回退。浏览器未提供 WebGPU 接口。/);
  await page.locator('#show-performance').uncheck();
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tv_display_v1')).devMonitor),false);
  assert.equal(await page.locator('#use-rapier').count(),0);
  await page.locator('#use-webgpu').uncheck();
  assert.equal(new URL(page.url()).search,'?test=');
  await page.goto(base+'/?test');
  await page.waitForSelector('.rg-enter:enabled');
  await backend(page,'WebGL 2','Rapier');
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
  await unsupported.page.locator('#tab-advanced').click();
  assert.match(await unsupported.page.locator('#engine-status').innerText(),/未获得可用的 WebGPU 设备/);
  await unsupported.page.locator('#use-webgpu').uncheck();
  assert.match(await unsupported.page.locator('#engine-status').innerText(),/阻止/);
  await unsupported.clean();
  await unsupported.page.close();
  console.log('PASS no GPU adapter, default Rapier and joining a room without storage');
}

async function recovery(browser,base){
  const {page,clean}=await openGame(browser,base+'/?test&renderer=webgl&physics=rapier');
  // The driver reports stale handles as warnings, not page exceptions.
  const warnings=[];
  page.on('console',msg=>{
    if(msg.type()==='warning'&&/WebGL: INVALID_/.test(msg.text()))warnings.push(msg.text());
  });
  const warning=page.locator('.rg-error');
  for(const stage of ['cover','paused-film','film','confirm','play']){
    if(stage==='paused-film'){
      await page.locator('.rg-enter').click();
      await page.locator('.rg-sign [data-action=new]').click();
      await page.locator('.rg-opening[open]').waitFor();
      await page.waitForFunction(()=>document.querySelector('.rg-opening audio').currentTime>1);
      await page.locator('.rg-opening audio').evaluate(a=>a.pause());
      await frames(page,3);
      await page.evaluate(()=>{
        const {draw}=testRender,original=draw.take;
        window.restoredFilm=false;
        draw.take=function(s,dt,controls,...args){
          if(controls.reset){
            window.restoredFilm=true;
            draw.take=original;
          }
          return original.call(this,s,dt,controls,...args);
        };
        window.dispatchEvent(new Event('resize'));
      });
      await frames(page,3);
      const still=await page.locator('.rg-opening').screenshot({scale:'css'});
      assert.ok((await sharp(still).stats()).channels[0].mean>20,'Resize cleared the paused opening');
    }
    if(stage==='confirm'){
      await page.keyboard.press('Enter');
      await page.locator('.fs-confirm').click();
    }
    await page.evaluate(()=>{
      const gl=testRender.renderer.getContext();
      window.loss=gl.getExtension('WEBGL_lose_context');
      loss.loseContext();
    });
    await warning.waitFor();
    assert.ok(await warning.locator('button').isHidden());
    if(stage==='play'){
      await page.keyboard.press('h');
      await page.keyboard.press('Escape');
      assert.ok(await warning.isVisible());
      assert.equal(await page.locator('.rg-manual[open]').count(),0);
    }
    if(stage==='film'){
      // An ended clip must not hand off to an unavailable drawing buffer.
      await page.locator('.rg-opening audio').dispatchEvent('ended',{bubbles:false});
      await page.locator('.rg-opening').waitFor({state:'detached'});
      assert.equal(await page.locator('.face-studio[open],.rg-hud.is-live').count(),0);
    }
    if(stage==='confirm'){
      // Hold the context past the normal 580 ms transition.
      await page.waitForTimeout(700);
      assert.ok(await page.locator('.face-studio[open]').count());
      assert.equal(await page.locator('.rg-hud.is-live').count(),0);
    }
    await page.evaluate(()=>loss.restoreContext());
    await warning.waitFor({state:'hidden'});
    if(stage==='paused-film')await page.waitForFunction(()=>window.restoredFilm);
    if(stage==='film')await page.locator('.face-studio[open]').waitFor();
    if(stage==='confirm')await finishEntry(page,true);
    await page.waitForFunction(()=>testRender.renderer.info.render.calls>0);
    await frames(page,16);
    assert.deepEqual(warnings,[],stage);
    assert.equal(await page.evaluate(()=>testRender.renderer.getContext().getError()),0,stage);
    await clean();
  }
  await page.close();
  console.log('PASS WebGL context restoration on the cover, in a paused film, at handoff, on confirmation and during play');
}

async function studioRecovery(browser,base){
  const {page,errors,clean}=await openGame(browser,base+'/?test&renderer=webgl2');
  await backend(page,'WebGL 2 · TSL','Rapier');
  // The detached preview was warmed by the loading screen. Losing it here
  // must invalidate the texture even though the main canvas stays healthy.
  await page.evaluate(()=>{
    const r=testRender.draw.studioRenderer(),canvas=r.domElement;
    window.studioLoss=r.getContext().getExtension('WEBGL_lose_context');
    canvas.addEventListener('webglcontextlost',()=>window.previewLost=true,{once:true});
    canvas.addEventListener('webglcontextrestored',()=>window.previewRestored=true,{once:true});
    studioLoss.loseContext();
  });
  await page.waitForFunction(()=>window.previewLost);
  await page.evaluate(()=>studioLoss.restoreContext());
  await page.waitForFunction(()=>window.previewRestored);
  await page.evaluate(()=>{
    const r=testRender.draw.studioRenderer(),render=r.render;
    window.studioDraws=0;
    const draw=testRender.draw,take=draw.take;
    window.warmedShots=[];
    draw.take=function(s,dt,controls,time,...args){
      if(!document.querySelector('.rg-opening[open]'))warmedShots.push(time);
      return take.call(this,s,dt,controls,time,...args);
    };
    r.render=function(...args){
      const result=render.apply(this,args),target=this.getRenderTarget();
      studioDraws++;
      if(studioDraws===1&&target){
        const pixel=new Uint8Array(4);
        this.readRenderTargetPixels(target,target.width>>1,target.height>>1,1,1,pixel);
        window.previewAlpha=pixel[3];
      }
      return result;
    };
  });
  await page.locator('.rg-enter').click();
  await page.locator('.rg-sign [data-action=new]').click();
  await skipOpening(page);
  await page.locator('.face-studio[open]').waitFor();
  assert.deepEqual(await page.evaluate(()=>window.warmedShots),[3.03,3.10,0]);
  assert.ok(await page.evaluate(()=>window.previewAlpha>0),'The first handheld frame must include the restored bean');
  await clean();
  // Losing the primary TSL device during editing is terminal. Do not
  // confirm a face or keep rendering the still-healthy secondary canvas.
  await page.evaluate(()=>testRender.renderer.domElement.getContext('webgl2')
    .getExtension('WEBGL_lose_context').loseContext());
  const retry=page.locator('.rg-error[open] button');
  await retry.waitFor();
  await page.locator('.face-studio').waitFor({state:'detached'});
  const draws=await page.evaluate(()=>studioDraws);
  await frames(page,6);
  assert.equal(await page.evaluate(()=>studioDraws),draws);
  assert.equal(await page.locator('.rg-hud.is-live').count(),0);
  assert.equal(errors.length,1);
  assert.match(errors.shift(),/Device Lost/i);
  await Promise.all([page.waitForURL(url=>url.searchParams.get('renderer')==='webgl'),retry.click()]);
  await page.locator('.rg-enter:enabled').waitFor();
  await backend(page,'WebGL 2','Rapier');
  await clean();
  await page.close();
  console.log('PASS detached preview restoration, interrupted studio and compatibility restart');
}

async function defaults(browser,base){
  const game=await openGame(browser,base+'/?test');
  const {page,clean}=game;
  const checkUnlocked=async()=>assert.ok(await page.locator('#view').evaluate(canvas=>
    !canvas.requestPointerLock&&!document.pointerLockElement),'自动化页面不应锁定系统鼠标');
  await backend(page,'WebGPU','Rapier');
  await checkUnlocked();
  await enterGame(page);
  const heading=await page.evaluate(()=>testRun.state.yaw+testRun.state.viewYaw);
  await page.locator('#view').dispatchEvent('mousemove',{movementX:40,movementY:0,bubbles:true});
  await page.waitForFunction(start=>Math.abs(testRun.state.yaw+testRun.state.viewYaw-start)>.01,heading);
  await checkUnlocked();
  await page.keyboard.press('h');
  await page.locator('#tab-advanced').click();
  const before=await page.evaluate(()=>[testRun.state.x,testRun.state.y]);
  await page.keyboard.down('w');
  await frames(page,15);
  await page.keyboard.up('w');
  assert.deepEqual(await page.evaluate(()=>[testRun.state.x,testRun.state.y]),before);
  assert.equal(await page.locator('#use-rapier').count(),0);
  await page.reload();
  await page.waitForSelector('.rg-enter:enabled');
  await backend(page,'WebGPU','Rapier');
  await checkUnlocked();
  await page.locator('.rg-enter').click();
  await page.locator('.rg-sign [data-action=new]').click();
  await page.locator('.rg-opening[open]').waitFor();
  await page.evaluate(()=>window.dispatchEvent(new Event('error')));
  await page.locator('.rg-opening audio').dispatchEvent('ended',{bubbles:false});
  await page.locator('.rg-opening').waitFor({state:'detached'});
  assert.equal(await page.locator('.face-studio[open],.rg-hud.is-live').count(),0);
  await page.locator('.rg-error button').click();
  await page.waitForSelector('.rg-enter:enabled');
  await backend(page,'WebGL 2','Rapier');
  await clean();
  await page.close();
  console.log('PASS native defaults, pause, independent preferences and compatibility restart');
}

// Exercise real pointer capture while the other thumb stays on the stick.
async function dragSkill(page,id,level=4,cancel=false){
  const session=await page.context().newCDPSession(page);
  const send=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints});
  const centre=async (selector,id)=>{
    const box=await page.locator(selector).boundingBox();
    return {id,x:box.x+box.width/2,y:box.y+box.height/2};
  };
  const skill=n=>'[data-action=attack][data-move="'+n+'"]';
  const stick=await centre('.rg-stick',1);
  assert.equal(await page.locator('[data-action=attack]:visible').count(),1);
  try{
    await send('touchStart',stick);
    await send('touchStart',stick,await centre(skill(1),2));
    await page.locator('.rg-skills.is-open').waitFor();
    assert.equal(await page.locator('[data-action=attack]:visible').count(),level);
    if(id!==1){
      await send('touchMove',stick,await centre(skill(id),2));
      await page.locator(skill(id)+'.is-selected').waitFor();
    }
    assert.ok(!await page.evaluate(()=>testRun.state.denimReady));
    if(id===4&&!cancel)await page.screenshot({path:'.work/browser/qa-touch-skills.png'});
    await send(cancel?'touchCancel':'touchEnd');
    await page.locator('.rg-skills.is-open').waitFor({state:'detached'});
    if(cancel){
      await frames(page,3);
      assert.ok(!await page.evaluate(()=>testRun.state.denimReady));
    }
  }finally{
    await session.detach();
  }
}

async function upgrades(browser,base,mobile){
  const game=await openGame(browser,base+'/?test&renderer=webgl&physics=rapier',{mobile});
  const {page}=game;
  const tag=mobile?'touch':'keys';
  const trade=()=>mobile?page.locator('[data-action=trade]').tap():page.keyboard.press('e');
  const faceRack=async id=>{
    await page.evaluate(id=>{
      const s=testRun.state,item=s.offers.find(o=>o.key==='I'+id);
      Object.assign(s,{x:item.x-2,y:item.y,yaw:0,viewYaw:0,pitch:0});
    },id);
    await page.waitForFunction(id=>testRun.state.offer?.key==='I'+id,id);
  };
  await enterGame(page);
  await page.evaluate(()=>{testRun.state.coins=480});
  await faceRack(4);
  assert.equal(await page.locator('.rg-offer b').textContent(),'先买铁钳工装裤');
  if(mobile)assert.ok(await page.locator('[data-action=trade]').isHidden());
  await shot(game,tag+'-upgrade-locked');
  for(const [id,coins] of [[2,390],[3,240],[4,0]]){
    await faceRack(id);
    assert.equal(await page.evaluate(()=>testRun.state.tradeAction),id===2?'购买':'升级');
    await trade();
    await page.waitForFunction(id=>testRun.state.jeans===id,id);
    assert.equal(await page.evaluate(()=>testRun.state.coins),coins);
    if(mobile)await dragSkill(page,id,id,true);
  }
  await shot(game,tag+'-upgrade-full');
  await faceRack(2);
  await trade();
  await page.waitForFunction(()=>testRun.state.jeans===2);
  await page.evaluate(()=>Object.assign(testRun.state,{x:35,y:87,viewYaw:0,yaw:0,pitch:0}));
  await page.waitForFunction(()=>!testRun.state.shop);
  await page.keyboard.press('h');
  await page.locator('#tab-help').click();
  for(const topic of ['basics','logging','bears','moves','town']){
    assert.ok(await page.locator('#tab-'+topic).isVisible(),topic);
  }
  await page.locator('#tab-moves').click();
  assert.equal(await page.locator('.rg-move-card.is-learned:visible').count(),4);
  await shot(game,tag+'-upgrade-guide');
  await page.keyboard.press('h');
  await shot(game,tag+'-upgrade-swapped');
  for(const id of [1,2,3,4]){
    await page.waitForFunction(()=>!testRun.state.denimReady);
    if(mobile)await dragSkill(page,id);
    else await page.keyboard.press(String(id));
    await page.waitForFunction(id=>testRun.state.repelSkill===id,id);
    assert.equal(await page.evaluate(()=>testRun.state.jeans),2);
    if(mobile)assert.equal(await page.locator('[data-action=attack]:enabled').count(),0);
  }
  await game.clean();
  await page.close();
  console.log('PASS',tag,'denim upgrades, free swap and all four move controls');
}

// Use the browser's real pointer capture, including touch cancellation and
// the extra lostpointercapture after a finger leaves the scene.
async function touchGestures(page){
  const session=await page.context().newCDPSession(page);
  const send=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints});
  const box=await page.locator('.rg-stick').boundingBox();
  const stick={id:1,x:box.x+box.width/2,y:box.y+box.height/2};
  const a={id:2,x:340,y:170},b={id:3,x:480,y:170};
  await page.evaluate(()=>{
    const step=testRun.step;
    window.gesture={zoom:0,turn:0,strikes:0,restore:()=>testRun.step=step};
    testRun.step=(dt,c)=>{
      gesture.zoom+=c.zoom||0;
      gesture.turn+=Math.abs(c.look||0);
      if(c.strike)gesture.strikes++;
      gesture.forward=c.forward;
      gesture.right=c.right;
      gesture.run=c.run;
      return step(dt,c);
    };
  });
  try{
    await send('touchStart',stick);
    await send('touchStart',stick,a,b);
    await send('touchMove',stick,{...a,x:290},{...b,x:530});
    await page.waitForFunction(()=>gesture.zoom<-.3);
    assert.ok(await page.evaluate(()=>!gesture.turn&&!gesture.forward));
    await send('touchEnd');
    await frames(page,3);
    assert.equal(await page.evaluate(()=>gesture.strikes),0);
    const offset={...stick,x:stick.x+14,y:stick.y-9};
    await send('touchStart',offset);
    await frames(page,3);
    assert.ok(await page.evaluate(()=>!gesture.forward&&!gesture.right));
    await send('touchMove',{...offset,y:offset.y-65});
    await page.waitForFunction(()=>gesture.forward>.99&&!gesture.right&&gesture.run);
    await send('touchMove',{...offset,x:offset.x-70});
    await page.waitForFunction(()=>gesture.right<-.99&&!gesture.forward);
    await send('touchEnd');
    await page.waitForFunction(()=>!gesture.forward&&!gesture.right&&!gesture.run);
    await send('touchStart',stick,a);
    await send('touchMove',{...stick,y:stick.y-box.width*.35},{...a,x:375});
    await page.waitForFunction(()=>gesture.forward>.9&&gesture.turn>.1);
    await send('touchCancel');
    await page.waitForFunction(()=>!gesture.forward);
    assert.equal(await page.evaluate(()=>gesture.strikes),0);
  }finally{
    await session.detach();
    await page.evaluate(()=>gesture.restore());
  }
}

async function mobile(browser,base){
  const game=await openGame(browser,base+'/?test&physics=rapier',{mobile:true,quality:'auto',dpr:2});
  const {page}=game;
  await page.locator('.rg-options').tap();
  await page.locator('[name=perspective][value=first]').tap();
  const sensitivity=page.locator('.rg-manual input[type=range]');
  const initial=await sensitivity.inputValue();
  await sensitivity.press('ArrowRight');
  const adjusted=await sensitivity.inputValue();
  assert.notEqual(adjusted,initial);
  await page.locator('#tab-advanced').tap();
  await page.keyboard.press('Escape');
  await page.locator('.rg-enter').tap();
  await checkMenu(page,['new']);
  await pressBean(page,'new',true);
  await skipOpening(page,true);
  await page.locator('.fs-palette').tap();
  await page.locator('.fs-wheel').tap();
  await page.locator('.fs-brightness').tap();
  const lightness=Number(await page.locator('.fs-brightness').getAttribute('aria-valuenow'));
  assert.ok(lightness>100&&lightness<155,'The middle of the brightness control must give mid-grey');
  await page.locator('.fs-color-apply').tap();
  await page.locator('.fs-confirm').tap();
  await page.locator('.rg-hud.is-live').waitFor();
  const palette=await page.evaluate(()=>({
    skin:testRun.state.characterFace.skin,
    saved:JSON.parse(localStorage.getItem('timber-valley.doudou-face.v1')).skin
  }));
  assert.match(palette.skin,/^#[0-9a-f]{6}$/i);
  assert.equal(palette.skin,palette.saved);
  await page.locator('.rg-welcome-start').tap();
  await page.locator('.rg-hud.is-welcoming').waitFor({state:'detached'});
  await page.waitForFunction(()=>!testRun.state.thirdPerson);
  await page.locator('[data-action=jump]').tap();
  await page.waitForFunction(()=>testRun.state.air>0);
  await page.locator('.rg-map-toggle').tap();
  await page.waitForFunction(()=>testRun.state.mapOpen);
  await page.locator('.rg-map-toggle').tap();
  await page.waitForFunction(()=>!testRun.state.mapOpen);
  // Reading the map suspends the jump. At high refresh rates 50 frames
  // can pass before landing, while the mirror hint is still hidden.
  await page.waitForFunction(()=>!testRun.state.air&&testRun.state.atMirror);
  await page.locator('.rg-hint:visible').waitFor();
  await checkCabinImage(await shot(game,'touch'));
  const viewport=page.viewportSize();
  await page.setViewportSize({width:480,height:270});
  await page.evaluate(()=>testRun.state.coins=36954);
  await page.locator('.rg-coin[data-amount="36954"]').waitFor();
  const coin=await page.locator('.rg-coin').boundingBox();
  const guide=await page.locator('.rg-guide:visible').boundingBox();
  assert.ok(coin.x+coin.width<guide.x,'Currency overlaps the first-trip guide');
  assert.equal(await page.locator('.rg-coin-count path').count(),6);
  // Landscape phones and tablet. Include visible browser bars, then the
  // expanded viewport, with the same cutout and home indicator.
  const session=await page.context().newCDPSession(page);
  for(const [width,height,side,bottom=side?21:0] of [
    [667,290,0],[667,375,0],[812,288,44],[812,375,44],[844,307,47],[844,390,47],
    [852,393,59],[874,402,62,20],[932,337,59],[932,430,59],[1024,768,0,20]
  ]){
    await page.setViewportSize({width,height});
    await session.send('Emulation.setSafeAreaInsetsOverride',{insets:{left:side,right:side,bottom,top:0}});
    const bounds=selector=>page.locator(selector).boundingBox();
    const [coin,guide,health,stick,hint,actions,map,gear]=await Promise.all([
      '.rg-coin','.rg-guide','.rg-heart','.rg-stick','.rg-hint','.rg-actions','.rg-map-toggle','.rg-quick-toggle'
    ].map(bounds));
    assert.ok(coin.x+coin.width<guide.x&&guide.x+guide.width<health.x,'Guide overlaps stats at '+width);
    assert.ok(hint.x>stick.x+stick.width&&hint.x+hint.width<actions.x,'Hint overlaps controls at '+width);
    assert.ok(map.x>=side&&gear.x+gear.width<=width-side);
    assert.ok(map.y+map.height<=height-bottom&&actions.y+actions.height<=height-bottom);
    const [jump,dodge,strike,skill]=await Promise.all(['jump','dodge','strike','attack'].map(
      name=>bounds('.rg-actions [data-action='+name+']:visible')));
    assert.ok(map.x+map.width<health.x&&map.y<health.y+health.height&&map.x>guide.x+guide.width,'Map overlaps header at '+width);
    assert.ok(gear.y>=health.y+health.height&&gear.y+gear.height<jump.y);
    assert.ok(skill.x+skill.width<jump.x&&jump.y<skill.y&&jump.y+jump.height<strike.y);
    assert.ok(dodge.x<skill.x&&dodge.y>strike.y&&dodge.x+dodge.width<strike.x);
    assert.ok(strike.width>jump.width&&jump.width>skill.width&&skill.width>dodge.width);
    for(const r of [stick,gear,map,jump,dodge,strike,skill]){
      assert.ok(r.width>=44&&r.height>=44&&r.x>=side&&r.x+r.width<=width-side&&r.y+r.height<=height-bottom,
        'Control outside safe area at '+width+' '+JSON.stringify(r));
    }
  }
  await session.send('Emulation.setSafeAreaInsetsOverride',{insets:{}});
  await session.detach();
  await page.evaluate(()=>testRun.state.coins=0);
  await page.setViewportSize(viewport);
  await touchGestures(page);
  await page.locator('.rg-quick-toggle').tap();
  await checkSettings(page,true);
  assert.ok(await page.locator('[name=perspective][value=first]').isChecked());
  await page.locator('[name=perspective][value=third]').tap();
  assert.equal(await sensitivity.inputValue(),adjusted);
  assert.equal(await page.locator('.rg-settings output').textContent(),adjusted+'%');
  await page.locator('#tab-display').tap();
  await shot(game,'touch-menu');
  await checkDisplay(page);
  for(const [width,height] of [[640,360],[896,414],[844,390]]){
    await page.setViewportSize({width,height});
    await checkDisplay(page);
  }
  await page.locator('[name=quality][value=low]').check();
  await page.keyboard.press('h');
  await page.waitForFunction(()=>testRun.state.thirdPerson);
  await frames(page,12);
  assert.ok(await page.evaluate(()=>{const v=document.querySelector('#view');return v.width*v.height<602000}));
  await checkFirstTree(page,true);
  await shot(game,'touch-first-tree');
  await page.evaluate(()=>{
    const {physics,state:s,ground}=testRun;
    Object.assign(s,{x:35,y:96,jeans:4});
    const log=physics.spawnRemoteLog({x:s.x,y:s.y,height:ground(s.x,s.y)+.25});
    physics.pick(log);
    physics.moveGrip();
  });
  const attack=page.locator('[data-action=attack][data-move="4"]');
  await page.locator('.rg-skills.has-moves').waitFor();
  assert.equal(await attack.textContent(),'熏跑');
  assert.ok(await page.locator('[data-action=wood]').isVisible());
  assert.ok(await page.locator('[data-action=strike]').isHidden());
  await dragSkill(page,4);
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

// The LAN build and the internal single-file sample have separate inputs.
// A focused cinematic run must never silently use yesterday's embedded code.
if(selected('offline')||selected('live-opening')){
  execFileSync('python3',['tools/package.py'],{stdio:'inherit'});
}

await withGame(async (browser,base)=>{
  const gpu=process.env.SKIP_WEBGPU!=='1';
  if(selected('default-worker')){
    const {defaultSimulation}=await import('./browser-release.mjs');
    await defaultSimulation(browser,base,true);
  }
  if(selected('menu'))await menu(browser,base);
  if(selected('fullscreen'))await fullscreen(browser,base);
  if(selected('opening'))await opening(browser,base);
  if(selected('resume'))await continueSolo(browser,base);
  for(const mode of ['webgl','webgpu','webgl2'])if(selected(mode)&&(mode!=='webgpu'||gpu)){
    await desktop(browser,base,mode);
  }
  if(selected('defaults')&&gpu)await defaults(browser,base);
  if(selected('render')){
    await renderFrames(browser,base,'webgl2');
    if(gpu)await renderFrames(browser,base,'webgpu');
  }
  if(selected('lifecycle')){
    await lifecycle(browser,base,'webgl');
    await lifecycle(browser,base,'webgl2');
    if(gpu)await lifecycle(browser,base,'webgpu');
  }
  if(selected('fallback'))await fallback(browser,base);
  if(selected('recovery'))await recovery(browser,base);
  if(selected('studio'))await studioRecovery(browser,base);
  if(selected('touch'))await mobile(browser,base);
  if(selected('upgrades'))for(const touch of [false,true])await upgrades(browser,base,touch);
  if(selected('published-map'))await publishedMap(browser,base,gpu);
  if(selected('lan')){
    await lan(browser,base,'webgl2','webgl');
    await lan(browser,base,'webgl','webgl2');
  }
  if(selected('lan-opening'))await lanOpening(browser,base);
  if(selected('live-opening'))await liveOpening(browser);
  if(selected('offline')){
    await offline(browser,false);
    if(gpu)await offline(browser,true);
  }
},process.cwd(),true);

if(selected('offline-web')||selected('inline')||selected('default-worker')){
  const {offlineWeb,inlineFallback,defaultSimulation}=await import('./browser-release.mjs');
  await withGame(async(browser,base)=>{
    if(selected('default-worker'))await defaultSimulation(browser,base,false);
    if(selected('offline-web'))await offlineWeb(browser,base);
    if(selected('inline'))await inlineFallback(browser,base);
  });
}

if(selected('direct')){
  const {directRoom}=await import('./browser-direct.mjs');
  await withGame(directRoom);
  await withGame(directRoom,process.cwd(),false,{workers:2});
}

if(selected('authority')||selected('room-choices')){
  const {authority,roomChoices}=await import('./browser-release.mjs');
  await withGame(async(browser,base)=>{
    if(selected('authority'))await authority(browser,base);
    if(selected('room-choices'))await roomChoices(browser,base);
  },process.cwd(),false,{workers:2});
}

if(selected('raw')){
  const {rawSource}=await import('./browser-release.mjs');
  await withGame(rawSource,process.cwd(),false,{raw:true});
}

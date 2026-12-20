// Full-game tests use only disposable localhost rooms and browser profiles.
// Run npm run build before testing the network-disabled shipping page.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import sharp from 'sharp';
import {openGame,enterGame,skipOpening,withGame} from './browser-game.mjs';
import {maxHp} from '../play/health.js';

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

async function menu(browser,base){
  // One continuous trip, already moving before the game bundle runs.
  const loading=await browser.newPage({javaScriptEnabled:false});
  await loading.goto(base);
  const scene=loading.locator('.rg-loader svg');
  assert.equal(await scene.count(),1);
  for(const part of ['bean','saw','log','stall','coin']){
    assert.equal(await scene.locator('.ld-'+part).count(),1,'Expected one '+part);
  }
  // SVG paint order keeps the far shoulder behind the bean throughout the trip.
  assert.deepEqual(await scene.locator('.ld-bean > :is(.ld-far,.ld-body,.ld-hand)')
    .evaluateAll(parts=>parts.map(part=>part.getAttribute('class'))),['ld-far','ld-body','ld-hand']);
  assert.ok(await scene.evaluate(svg=>{
    const shapes='path,rect,circle,ellipse,polygon,polyline,line,use';
    const figures=document.getElementById('paper-bean').ownerSVGElement;
    return [svg,figures].every(root=>Array.from(root.querySelectorAll(shapes))
      .every(shape=>getComputedStyle(shape).stroke==='none'));
  }),'Loader art should use solid silhouettes');
  assert.ok(await scene.evaluate(svg=>{
    const periods=selector=>svg.querySelector(selector).getAnimations({subtree:true})
      .map(animation=>animation.effect.getTiming().duration);
    const coin=periods('.ld-coin');
    return periods('.ld-log').some(ms=>ms>0&&coin.includes(ms));
  }),'The falling log and payment should share one animation cycle');
  assert.ok(await scene.evaluate(svg=>{
    const point=(part,x=0,y=0)=>new DOMPoint(x,y).matrixTransform(svg.querySelector('.ld-'+part).getCTM());
    const animations=svg.getAnimations({subtree:true});
    const duration=svg.querySelector('.ld-log').getAnimations()[0].effect.getTiming().duration;
    for(const animation of animations)animation.pause();
    return [.48,.55,.62,.66].every(beat=>{
      for(const animation of animations)animation.currentTime=duration*beat;
      const hip=point('bean'),eyes=point('eyes'),back=point('log'),end=point('log',0,-90);
      const near=point('hand',46),far=point('far',46);
      return back.x<hip.x&&back.y<end.y&&eyes.y<end.y&&end.y<hip.y&&
        eyes.x<far.x&&far.x<near.x&&far.y<end.y&&end.y<near.y;
    });
  }),'The far hand should reach forward less than the near hand during the shoulder carry');
  for(const [width,height] of [[1280,720],[568,320],[390,844]]){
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
  assert.ok(await scene.evaluate(svg=>{
    const bounds=name=>svg.querySelector('.ld-'+name).getBoundingClientRect();
    const bean=bounds('body'),saw=bounds('saw'),trunk=bounds('log');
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
    await page.locator('.rg-enter').click();
    await page.locator('.rg-sign [data-action=new]').click();
    const dialog=page.locator('.rg-opening[open]');
    await dialog.getByRole('button',{name:'长按跳过',exact:true}).waitFor();
    await page.waitForFunction(()=>document.querySelector('.rg-opening video')?.currentTime>0);
    await page.keyboard.press('Space');
    assert.ok(await dialog.isVisible()&&!await page.locator('.rg-opening.is-holding').count());
    if(quick){
      await page.keyboard.down('Enter');
      await dialog.waitFor({state:'detached',timeout:5000});
      await page.keyboard.up('Enter');
    }else{
      // Let the browser present the final title and fire a real ended event.
      await dialog.locator('video').evaluate(video=>{video.currentTime=video.duration-1.5});
      await page.locator('.rg-opening.is-title').waitFor();
      await page.locator('.rg-opening .rg-wood-wipe').waitFor();
      await page.locator('.face-studio .rg-wood-wipe').waitFor();
    }
    await page.locator('.face-studio[open]').waitFor();
    await page.locator('.rg-wood-wipe').waitFor({state:'detached'});
    assert.equal(await page.locator('dialog[open]').count(),1);
    await game.clean();
    await page.close();
  }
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
  assert.equal(await page.locator('.rg-opening[open],.face-studio[open],.rg-welcome[open]').count(),0);
  await page.reload();
  await page.locator('.rg-enter:enabled').click();
  await checkMenu(page,['continue','new']);
  await pressBean(page,'new',false);
  await page.waitForFunction(()=>document.querySelector('.rg-opening video')?.currentTime>0);
  assert.equal(await page.locator('.rg-hud.is-live').count(),0);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('timber-valley.solo.v1')).coins),123);
  await page.locator('.rg-opening video').evaluate(video=>{video.currentTime=video.duration-.7});
  await page.locator('.rg-hud.is-live').waitFor();
  await page.locator('.rg-wood-wipe').waitFor({state:'detached'});
  assert.equal(await page.locator('dialog[open]').count(),0);
  assert.equal(await page.evaluate(()=>testRun.state.coins),0);
  await game.clean();
  await page.close();
  console.log('PASS opening on resume and fresh start, old slot preserved until handoff');
}

async function desktop(browser,base,mode){
  const native=mode==='webgpu';
  const physics=mode==='webgl'?'cannon':'rapier';
  const game=await openGame(browser,base+'/?test&renderer='+mode+'&physics='+physics);
  const {page,clean}=game;
  await backend(page,native?'WebGPU':mode==='webgl2'?'WebGL 2 · TSL':'WebGL 2',physics==='cannon'?'Cannon':'Rapier');
  await enterGame(page);
  await page.waitForFunction(()=>testRun.state.atMirror);
  await page.keyboard.down('s');
  await page.waitForFunction(()=>testRun.state.y>93);
  await page.keyboard.up('s');
  await shot(game,mode+'-guide');
  const badge=await mapBadge(page,false);
  await page.keyboard.press('m');
  await page.waitForFunction(()=>testRun.state.mapOpen);
  assert.deepEqual(await mapBadge(page,true),badge);
  await frames(page,64);
  await shot(game,mode+'-map');
  await page.keyboard.press('m');
  await page.waitForFunction(()=>!testRun.state.mapOpen);
  assert.deepEqual(await mapBadge(page,false),badge);
  await page.keyboard.press('h');
  await checkSettings(page,true);
  await page.locator('#tab-display').click();
  await shot(game,mode+'-display');
  await checkDisplay(page);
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
  await page.keyboard.press('h');
  const light=page.locator('.rg-settings select');
  await light.selectOption({label:'月夜'});
  await page.keyboard.press('h');
  await shot(game,mode+'-night');
  await page.keyboard.press('h');
  await light.selectOption({label:'晴空'});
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
  await page.locator('.rg-options').click();
  await page.locator('#tab-advanced').click();
  await page.locator('.rg-manual.is-options[open] .rg-editor').click();
  await page.locator('#play-scene').waitFor();
  await page.locator('#loading').waitFor({state:'hidden'});
  await shot(game,'scene-editor');
  await page.locator('#play-scene').click();
  await page.locator('.rg-hud.is-live').waitFor();
  await backend(page,gpu?'WebGPU':'WebGL 2','Rapier');
  assert.equal(await page.locator('.rg-lan').count(),0);
  await shot(game,'scene-play');
  await page.keyboard.press('h');
  assert.ok(await page.locator('.rg-return-title').isHidden());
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
  const lighting='.rg-settings select';
  assert.ok(await a.locator(lighting).isEnabled());
  assert.ok(await b.locator(lighting).isDisabled());
  await a.keyboard.press('h');
  await a.locator('#tab-display').click();
  await a.locator(lighting).selectOption('3');
  await b.waitForFunction(selector=>document.querySelector(selector).value==='3',lighting);
  await a.keyboard.press('h');
  await a.evaluate(()=>Object.assign(testRun.state,{x:35,y:94,hp:2}));
  await b.evaluate(()=>Object.assign(testRun.state,{x:34,y:95.5,axe:2}));
  await b.waitForFunction(()=>[...testRun.state.remotePeers.values()][0].target.hp===2);
  await a.evaluate(()=>testRun.caught({x:36,y:94}));
  await b.waitForFunction(()=>testRun.state.rescueTarget?.ready);
  await b.keyboard.press('e');
  await b.waitForFunction(()=>testRun.state.rescue?.elapsed>1.42);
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
  await frames(b,26);
  await handleWood();
  await a.waitForFunction(()=>testRun.state.drops[0]?.height>0&&!testRun.state.drops[0].carrierId);
  await shot(guest,'lan-'+hostPhysics);
  await returnToTitle(a);
  assert.equal(await a.evaluate(()=>localStorage.getItem('timber-valley.solo.v1')),null);
  await b.waitForFunction(()=>testRun.state.remotePeers?.size===0&&document.querySelector('.rg-lan-badge .rg-lan-star:not([hidden])'));
  await host.clean();
  await a.close();
  assert.ok(await b.locator(lighting).isEnabled());
  assert.equal(await b.locator(lighting).inputValue(),'3');
  await frames(b,60);
  assert.equal(await b.evaluate(()=>{
    const {state,physics}=testRun,log=state.drops[0];
    return log&&physics.getLogBody(log).type===1&&Number.isFinite(log.height)&&log.height>0;
  }),true);
  await guest.clean();
  await b.close();
  console.log('PASS LAN',hostPhysics,'→',guestPhysics,'rescue, felling, picking, dropping and host migration');
}

async function offline(browser,gpu){
  const query=gpu?'#full-progress':'?renderer=webgl&physics=cannon#new-game';
  const game=await openGame(browser,file+query,{init:gpu?undefined:()=>{window.DecompressionStream=undefined}});
  const page=game.page;
  await backend(page,gpu?'WebGPU':'WebGL 2',gpu?'Rapier':'Cannon');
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
  await shot(game,gpu?'offline-gpu':'offline-cpu');
  assert.equal(await page.evaluate(()=>'testRun' in window),false);
  await page.close();
  console.log('PASS offline',gpu?'full progress · WebGPU · Rapier':'fresh start · fallback decompressor');
}

async function fallback(browser,base){
  const game=await openGame(browser,base+'/?test&renderer=webgpu&physics=rapier',{init:()=>{
    Object.defineProperty(navigator,'gpu',{value:undefined});
    Object.defineProperty(window,'WebAssembly',{value:undefined});
  }});
  const {page,clean}=game;
  await backend(page,'WebGL 2','Cannon');
  await enterGame(page);
  await page.keyboard.press('h');
  await page.locator('#tab-advanced').click();
  assert.ok(await page.locator('.rg-editor').isHidden());
  assert.match(await page.locator('#engine-status').innerText(),/回退/);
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
  await enterGame(unsupported.page,{name:'游客',create:'NOSTORAGE'});
  await unsupported.page.keyboard.press('h');
  await unsupported.page.locator('#tab-advanced').click();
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
  await page.locator('#tab-advanced').click();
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
    if(mobile)assert.equal(await page.locator('[data-action=attack]:visible').count(),id);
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
    if(mobile)await page.locator('[data-action=attack][data-move="'+id+'"]').tap();
    else await page.keyboard.press(String(id));
    await page.waitForFunction(id=>testRun.state.repelSkill===id,id);
    assert.equal(await page.evaluate(()=>testRun.state.jeans),2);
    if(mobile)assert.equal(await page.locator('[data-action=attack]:enabled').count(),0);
  }
  await game.clean();
  await page.close();
  console.log('PASS',tag,'denim upgrades, free swap and all four move controls');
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
  await page.locator('.fs-confirm').tap();
  await page.locator('.rg-hud.is-live').waitFor();
  await page.locator('.rg-welcome-start').tap();
  await page.locator('.rg-hud.is-welcoming').waitFor({state:'detached'});
  await page.waitForFunction(()=>!testRun.state.thirdPerson);
  await page.locator('[data-action=jump]').tap();
  await page.waitForFunction(()=>testRun.state.air>0);
  await page.locator('.rg-map-toggle').tap();
  await page.waitForFunction(()=>testRun.state.mapOpen);
  await page.locator('.rg-map-toggle').tap();
  await page.waitForFunction(()=>!testRun.state.mapOpen);
  await frames(page,50);
  await shot(game,'touch');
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
  await game.clean();
  await page.close();
  console.log('PASS landscape touch input, map, menu, mobile quality');
}

await withGame(async (browser,base)=>{
  const gpu=process.env.SKIP_WEBGPU!=='1';
  if(selected('menu'))await menu(browser,base);
  if(selected('opening'))await opening(browser,base);
  if(selected('resume'))await continueSolo(browser,base);
  for(const mode of ['webgl','webgpu','webgl2'])if(selected(mode)&&(mode!=='webgpu'||gpu)){
    await desktop(browser,base,mode);
  }
  if(selected('defaults')&&gpu)await defaults(browser,base);
  if(selected('fallback'))await fallback(browser,base);
  if(selected('touch'))await mobile(browser,base);
  if(selected('upgrades'))for(const touch of [false,true])await upgrades(browser,base,touch);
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

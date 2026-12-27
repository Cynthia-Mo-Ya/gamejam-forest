import {showDialog} from '../runtime/dialog.ts';
import {bounds,defaults,shuffleFace,skinColor} from '../../packages/gameplay/face-config.ts';
import {brightnessAt,colorHex,readColor,wheelPoint} from './skin-palette.ts';
import {createHandheldArt,visibleControl} from './handheld-art.js';
import {createHandheld,panelTransform} from './handheld-renderer.ts';
import {createBean} from './handheld-bean.ts';
import {handheldSound} from './handheld-sound.ts';

const powerOn=1.46,bootEnd=2.06;
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const wrap=angle=>Math.atan2(Math.sin(angle),Math.cos(angle));
const directions=['left','right','up','down'];
const layerMaps={top:panelTransform('top'),bottom:panelTransform('bottom')};

export function createStudioView(renderer,assets,art){
  const layers=createHandheldArt(art);
  const bean=createBean(renderer,assets,art);
  const screen=createHandheld(renderer,assets,layers,bean.texture);
  return {renderer,layers,bean,screen,destroy(){screen.destroy();bean.destroy()}};
}

export function createFaceStudio({view,primed,backdrop,assets,initial,fromMirror,onPreview,onConfirm,onLower,onFinish}){
  const {renderer,layers,bean,screen}=view;
  const canvas=renderer.domElement;
  const sound=handheldSound(assets.sounds);
  const state={face:initial,part:'face',editing:false,palette:null,zoom:false,notice:'',saved:false,
    hover:null,pressed:null,focus:null,scales:{}};
  const root=document.createElement('dialog');
  root.className='face-studio';
  root.classList.toggle('fs-opening',!!onPreview);
  root.setAttribute('aria-label','豆豆表情屋');
  function part(parent,name){
    const node=document.createElement('div');
    node.className='fs-'+name;
    parent.append(node);
    return node;
  }
  const panel=part(part(root,'space'),'machine');
  for(const name of ['top','bottom','keys','boot'])part(panel,name);
  const get=key=>root.querySelector('.fs-'+key);
  const machine=get('machine'),space=get('space'),boot=get('boot'),top=get('top');
  for(const [layer,map] of Object.entries(layerMaps))get(layer).style.setProperty('--projection',map.css);
  // Small screens can display the same control canvas enlarged above the case.
  layers.bottom.setAttribute('aria-hidden','true');
  get('bottom').prepend(layers.bottom);
  backdrop.className='fs-backdrop';
  backdrop.setAttribute('aria-hidden','true');
  root.prepend(backdrop);
  space.prepend(canvas);
  document.body.append(root);
  showDialog(root);
  root.focus();

  const nodes={},tweens=new Map();
  let dirty=true,modelDirty=true,drag=null,oldZoom=false;
  let muted=!fromMirror&&!!document.querySelector('.rg-menu-sound[aria-pressed=false]');
  let elapsed=0,notice=0,closing=0,angle=0,zoom=0,bounce=0;
  const play=(...args)=>{if(!muted)sound.play(...args)};
  function tween(key,duration,update){
    tweens.set(key,{age:0,duration,update});
  }
  function turn(delta,front=false){
    const start=angle;
    if(front)delta=-wrap(start);
    else play('turn',delta<0?.95:1.05);
    tween('turn',.32,t=>{angle=wrap(start+delta*(1-(1-t)**3));modelDirty=true});
  }
  function pop(){
    tween('pop',.315,t=>{
      const time=t*.315,back=(time-.065)/.25-1;
      bounce=time<.065?time/.065:-(2.70158*back**3+1.70158*back**2);
      modelDirty=true;
    });
  }
  function setZoom(close,audible=true){
    if(state.zoom===close)return;
    if(audible)play(close?'zoom':'back');
    state.zoom=close;
    const start=zoom;
    tween('zoom',.28,t=>{zoom=start+(Number(close)-start)*(1-(1-t)**3);modelDirty=true});
    nodes.zoom.setAttribute('aria-label',close?'看全身':'看近点');
    dirty=true;
  }
  function refresh(animate=false){
    dirty=modelDirty=true;
    nodes.palette.setAttribute('aria-pressed',String(typeof state.face.skin==='string'));
    for(const node of Object.values(nodes)){
      const {part,id,key}=node.dataset;
      if(part)node.setAttribute('aria-pressed',String(state.face[part]===Number(id)));
      if(key)node.setAttribute('aria-pressed',String(state.part===key));
    }
    if(animate){turn(0,true);pop()}
  }
  function setTab(part,audible=true){
    if(audible&&state.part!==part)play('pick',.93+Object.keys(bounds).indexOf(part)*.07);
    state.part=part;
    bounds[part].forEach((limit,i)=>{
      const node=nodes['slider-'+i],unit=i===2?100:1;
      node.min=i===2?70:-limit;
      node.max=Math.round(limit*unit);
      node.value=Math.round(state.face[part][i]*unit);
    });
    refresh();
  }
  function change(axis,value){
    const slider=nodes['slider-'+axis];
    slider.value=Math.round(value);
    const v=Number(slider.value)/(axis===2?100:1);
    if(v===state.face[state.part][axis])return;
    state.face[state.part][axis]=v;
    play('tick',.95+.05*axis);
    dirty=modelDirty=true;
  }
  function showPage(){
    drag=null;
    root.classList.toggle('fs-editing',state.editing);
    root.classList.toggle('fs-color-open',!!state.palette);
    for(const btn of layers.controls)nodes[btn.id].hidden=!visibleControl(btn,state);
    if(!root.contains(document.activeElement))root.focus();
    const labels=state.editing?['向左移','向右移','向上移','向下移']:['左转','右转','看近点','看全身'];
    labels.push(state.editing||state.palette?'返回 (Esc)':'调整位置 (F2)');
    [...directions.map(key=>'key-'+key),'tweak'].forEach((id,i)=>{
      nodes[id].title=labels[i];nodes[id].setAttribute('aria-label',labels[i]);
    });
    refresh();
  }
  function edit(active,audible=true){
    if(state.editing===active)return;
    if(audible)play(active?'pick':'back');
    state.editing=active;
    showPage();
    if(active){
      oldZoom=state.zoom;
      turn(0,true);setTab('face',false);
    }
    setZoom(active||oldZoom,false);
    dirty=true;
  }
  function syncColor(){
    const {h,s,v}=state.palette;
    const hue=Math.round(h)%360;
    nodes.wheel.setAttribute('aria-valuenow',hue);
    nodes.wheel.setAttribute('aria-valuetext',`色相 ${hue}°，饱和度 ${Math.round(s*100)}%，${skinColor(state.face)}`);
    nodes.brightness.setAttribute('aria-valuenow',Math.round(v*255));
    nodes.brightness.setAttribute('aria-valuetext',Math.round(v*100)+'%');
    dirty=modelDirty=true;
  }
  function tint(values){
    Object.assign(state.palette,values);
    state.face.skin=colorHex(state.palette);
    syncColor();
  }
  function colorKey(event){
    const key=event.code;
    if(event.target!==nodes.wheel&&event.target!==nodes.brightness)return;
    if(!key.startsWith('Arrow')&&!['Home','End','PageUp','PageDown'].includes(key))return;
    event.preventDefault();
    state.focus=event.target===nodes.wheel?'wheel':'brightness';
    const {h,s,v}=state.palette;
    const up=key==='ArrowUp'||key==='ArrowRight'||key==='PageUp';
    const delta=(up?1:-1)*(key.startsWith('Page')?10:1);
    if(event.target===nodes.brightness){
      tint({v:key==='Home'?0:key==='End'?1:clamp(v+delta/255,0,1)});
    }else if(key==='ArrowUp'||key==='ArrowDown'){
      tint({s:clamp(s+.02*delta,0,1)});
    }else{
      tint({h:key==='Home'?0:key==='End'?359:(h+delta+360)%360});
    }
    return true;
  }
  function openPalette(){
    state.palette={skin:state.face.skin,...readColor(skinColor(state.face))};
    syncColor();showPage();
    nodes.wheel.focus({preventScroll:true});
    play('pick');
  }
  function closePalette(apply,audible=true){
    if(!apply)state.face.skin=state.palette.skin;
    state.palette=null;
    showPage();
    nodes.palette.focus({preventScroll:true});
    if(audible)play(apply?'color':'back');
  }
  function replay(){
    sound.stop();
    elapsed=0;boot.hidden=false;
    root.focus();
    play('power');
  }
  function skip(){
    sound.stop();
    elapsed=bootEnd;boot.hidden=true;
    play('pick',1.18,-3);
  }
  function leaveMirror(){
    if(closing)return;
    play('back');
    closing=.12;
    boot.hidden=false;
  }
  if(fromMirror){
    const back=document.createElement('button');
    back.type='button';
    back.className='fs-leave';
    back.textContent='取消换装';
    back.setAttribute('aria-keyshortcuts','Escape');
    back.onclick=leaveMirror;
    root.append(back);
  }
  function reset(){
    if(state.palette)closePalette(false,false);
    state.face=defaults();state.notice='';
    oldZoom=false;edit(false,false);setTab('face',false);setZoom(false,false);
    tweens.clear();state.scales={};
    angle=zoom=bounce=notice=0;
    refresh();replay();
  }
  function toggleSound(){
    muted=!muted;
    if(muted)sound.stop();else play('pick');
    state.notice=muted?'已静音':'音效开';
    nodes.sound.setAttribute('aria-pressed',String(!muted));
    notice=1.1;dirty=true;
  }
  function direction(i){
    if(state.editing){
      const axis=Math.floor(i/2);
      change(axis,Number(nodes['slider-'+axis].value)+(i%2?2:-2));
    }else if(i<2)turn((i?1:-1)*Math.PI/4);
    else setZoom(i===2);
  }
  function activate(id){
    if(closing||elapsed<bootEnd)return;
    const {part,id:choice,key}=nodes[id].dataset;
    if(part){
      const value=Number(choice);
      state.face[part]=value;
      play(part==='skin'?'color':'pick',part==='skin'?.91+(value-1)*.032:part==='eyes'?1.12:part==='nose'?.90:1);
      refresh(part!=='skin');
    }else if(key)setTab(key);
    else if(id==='palette')openPalette();
    else if(id==='color-apply')closePalette(true);
    else if(id==='color-cancel'||id==='tweak'&&state.palette)closePalette(false);
    else if(id.startsWith('key-'))direction(directions.indexOf(id.slice(4)));
    else if(id==='left'||id==='right')direction(id==='left'?0:1);
    else if(id==='zoom')setZoom(!state.zoom);
    else if(id==='dice'){
      shuffleFace(state.face);
      play('shuffle');refresh(true);
    }else if(id==='tweak'||id==='done')edit(!state.editing);
    else if(id==='reset'||id==='reset-all'){
      for(const part of id==='reset'?[state.part]:Object.keys(bounds))state.face[part]=[0,0,1];
      play('back');setTab(state.part,false);
    }else if(id==='sound')toggleSound();
    else if(id==='coin')reset();
    else if(id==='confirm'){
      if(state.palette)closePalette(true,false);
      edit(false,false);
      state.saved=onConfirm(state.face);
      play('confirm');state.notice='';turn(0,true);pop();
      // Hold the confirmation while the handheld lowers out of the shot.
      closing=.58;dirty=true;boot.hidden=false;
      if(onPreview)root.classList.add('fs-saved');
    }
  }

  function point(event,layer){
    if(layer==='bottom'&&state.palette&&layers.bottom.offsetWidth){
      const box=layers.bottom.getBoundingClientRect();
      return [(event.clientX-box.left)*layers.bottom.width/box.width,(event.clientY-box.top)*layers.bottom.height/box.height];
    }
    const box=machine.getBoundingClientRect();
    return layerMaps[layer].point((event.clientX-box.left)*1527/box.width,(event.clientY-box.top)*1079/box.height);
  }
  function highlight(id){
    dirty=true;
    const to=state.pressed===id?.95:state.hover===id?1.048:1;
    const from=state.scales[id]??1;
    if(to!==from)tween(id,.10,t=>{state.scales[id]=from+(to-from)*(1-(1-t)**2);dirty=true});
    else tweens.delete(id);
  }
  function addControl({id,layer,label,x,y,w,h,mode='both'}){
    const color=id==='wheel'||id==='brightness',slide=id.startsWith('slider-');
    // A native range can snap to the finger's horizontal position after a
    // touch event, overriding the wheel angle or the vertical brightness.
    const node=nodes[id]=document.createElement(color?'div':slide?'input':'button');
    node.className='fs-'+id;
    node.hidden=!visibleControl({mode},state);
    node.setAttribute('aria-label',label);
    if(color){
      node.tabIndex=0;
      node.setAttribute('role','slider');
      node.setAttribute('aria-valuemin',0);
      node.setAttribute('aria-valuemax',id==='wheel'?359:255);
      if(id==='brightness')node.setAttribute('aria-orientation','vertical');
    }else node.type=slide?'range':'button';
    if(id==='palette')node.title=label;
    Object.assign(node.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'});
    const option=id.match(/^(eyes|nose|mouth|skin)-(\d+)$/);
    if(option){node.dataset.part=option[1];node.dataset.id=option[2]}
    if(id.startsWith('tab-'))node.dataset.key=id.slice(4);
    if(id==='sound')node.setAttribute('aria-pressed',String(!muted));
    if(layer==='keys')node.title=label;
    get(layer).append(node);
    node.onpointerenter=()=>{state.hover=id;highlight(id)};
    node.onpointerleave=()=>{if(state.hover===id)state.hover=null;highlight(id)};
    node.onfocus=()=>{if(node.matches(':focus-visible'))state.focus=id;dirty=true};
    node.onblur=()=>{state.focus=null;dirty=true};
    node.onpointerup=node.onpointercancel=node.onlostpointercapture=()=>{
      if(state.pressed===id){state.pressed=null;highlight(id)}
    };
    const axis=Number(id.slice(-1));
    function moveSlider(event){
      const [px,py]=point(event,layer);
      if(color){
        const dx=px-x-w/2,dy=py-y-h/2;
        tint(id==='wheel'?wheelPoint(dx,dy,w):{v:brightnessAt(dy,h)});
        return;
      }
      const ratio=clamp((px-x-12)/(w-24),0,1);
      change(axis,Number(node.min)+ratio*(node.max-node.min));
    }
    node.onpointerdown=event=>{
      if(event.button||!event.isPrimary||closing)return;
      state.focus=null;
      state.pressed=id;highlight(id);
      if(slide||color){
        event.preventDefault();node.setPointerCapture(event.pointerId);
        if(color)node.focus({preventScroll:true});
        moveSlider(event);
        if(color)play('color',.95+.1*state.palette.v);
      }else if(id==='coin'||id==='sound')activate(id);
    };
    if(slide||color){
      node.onpointermove=event=>{if(!node.hidden&&node.hasPointerCapture(event.pointerId))moveSlider(event)};
      if(slide)node.oninput=()=>change(axis,Number(node.value));
    }else node.onclick=event=>{
      if(event.detail===0||id!=='coin'&&id!=='sound')activate(id);
    };
  }
  layers.controls.forEach(addControl);
  addControl({layer:'keys',id:'coin',x:357,y:118.5,w:132,h:138,label:'重置造型、位置和大小，重新开机'});
  addControl({layer:'keys',id:'sound',x:267,y:395,w:300,h:73,label:'开关音效 (M)'});

  top.onpointerdown=event=>{
    if(event.button||!event.isPrimary||event.target!==top||closing)return;
    top.setPointerCapture(event.pointerId);
    drag={id:event.pointerId,point:point(event,'top'),initial:state.face[state.part].slice(),angle};
    tweens.delete('turn');
  };
  top.onpointermove=event=>{
    if(event.pointerId!==drag?.id)return;
    const [x,y]=point(event,'top'),dx=x-drag.point[0],dy=y-drag.point[1];
    if(state.editing){
      const k=1000/(510*1.93*(state.part==='face'?1:state.face.face[2]));
      change(0,drag.initial[0]+dx*k);change(1,drag.initial[1]+dy*k);
    }else{angle=wrap(drag.angle+dx*.012);modelDirty=true}
  };
  top.onpointerup=top.onpointercancel=top.onlostpointercapture=event=>{if(event.pointerId===drag?.id)drag=null};
  top.onwheel=event=>{event.preventDefault();if(!state.editing)setZoom(event.deltaY<0)};
  boot.onpointerdown=event=>{if(event.button===0&&!closing){event.preventDefault();skip()}};
  root.oncancel=event=>event.preventDefault();
  // The browser may move focus to the document when a tab or Done disappears.
  // Keep the studio shortcuts active until the modal hands control to the game.
  function keydown(event){
    if(event.ctrlKey||event.altKey||event.metaKey||event.isComposing)return;
    const key=event.code;
    if(closing){event.preventDefault();return}
    if(key==='KeyM'&&!event.repeat)toggleSound();
    else if(elapsed<bootEnd){
      if(['Enter','Space','Escape'].includes(key)&&!event.repeat)skip();
      event.preventDefault();
    }else if(state.palette&&colorKey(event))return;
    else if(event.target.type==='range'&&key.startsWith('Arrow'))return;
    else if(key.startsWith('Arrow')){
      event.preventDefault();if(!event.repeat||state.editing)direction(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].indexOf(key));
    }else if(!event.repeat){
      if(key==='KeyB')replay();
      if(key==='KeyR'&&!state.editing&&!state.palette)activate('dice');
      if(key==='Home'){event.preventDefault();play('turn');turn(0,true)}
      if(key==='F2'){event.preventDefault();activate('tweak')}
      if(key==='Escape'){
        event.preventDefault();
        if(state.palette)closePalette(false);
        else if(fromMirror&&!state.editing)leaveMirror();
        else edit(false);
      }
    }
  }
  window.addEventListener('keydown',keydown);

  let reflected='',lastScale,lastDensity;
  function resize(event){
    const scale=Math.min(space.clientWidth/1527,space.clientHeight/1079*(space.clientHeight<500?.96:.90));
    if(!scale)return;
    // Size the drawing buffer directly. Scaling a parent of the rendered
    // canvas would filter the pixel type and LCD scanlines a second time.
    const w=Math.round(1527*scale),h=Math.round(1079*scale);
    // ResizeObserver also delivers the initial size. Reallocating the
    // canvas there would immediately discard the first painted frame.
    const density=onPreview?Math.max(devicePixelRatio,Math.max(innerWidth,innerHeight)/w):devicePixelRatio;
    if(scale===lastScale&&density===lastDensity&&event?.type!=='webglcontextrestored')return;
    lastScale=scale;lastDensity=density;
    space.style.setProperty('--width',w+'px');space.style.setProperty('--height',h+'px');
    machine.style.setProperty('--scale',scale);
    // While at the mirror this buffer also supplies the room behind the
    // handheld. Keep enough pixels for both without reallocating per edit.
    renderer.setDrawingBufferSize(w,h,Math.min(density,2540/w));
    reflected='';
    dirty=modelDirty=true;
  }
  const observer=new ResizeObserver(resize);
  observer.observe(space);
  canvas.addEventListener('webglcontextrestored',resize);
  let lowered=false,pending;
  function lower(aborted=false){
    lowered=true;
    observer.disconnect();
    canvas.removeEventListener('webglcontextrestored',resize);
    space.hidden=true;
    view.destroy();
    // On WebGL the world and handheld share #view. Return it while the
    // photograph still covers the screen, before showing the live HUD.
    if(canvas.id==='view')document.body.prepend(canvas);
    if(!aborted)onLower();
  }
  function finish(aborted=false){
    if(!lowered)lower(aborted);
    sound.stop();
    window.removeEventListener('keydown',keydown);
    root.close();root.remove();
    backdrop.width=backdrop.height=0;
    if(!aborted)onFinish();
  }
  let last=0;
  function frame(now){
    // The shared canvas also draws the room when the handheld is lowered.
    // Keep the transition and the save handoff paused until it can draw.
    if(canvas.id==='view'&&renderer.getContext().isContextLost()){
      last=0;
      pending=requestAnimationFrame(frame);
      return;
    }
    const dt=last?Math.max(0,(now-last)/1000):0;
    last=now;
    const previous=elapsed;
    // Only the boot sequence limits its step when compiling a shader stalls.
    elapsed+=elapsed<bootEnd?Math.min(dt,.065):dt;
    if(previous<.44&&elapsed>=.44)play('static');
    if(previous<powerOn&&elapsed>=powerOn)play('boot');
    if(previous<bootEnd&&elapsed>=bootEnd)boot.hidden=true;
    if(notice>0&&(notice-=dt)<=0){state.notice='';dirty=true}
    if(closing>0){
      closing-=dt;
      if(closing<=0){finish();return}
      // The handheld has faded out at 78% of the .58 s focus animation.
      if(onPreview&&closing<=.12){
        if(!lowered)lower();
        pending=requestAnimationFrame(frame);
        return;
      }
    }
    for(const [id,anim] of tweens){
      anim.age+=dt;
      anim.update(Math.min(1,anim.age/anim.duration));
      if(anim.age>=anim.duration)tweens.delete(id);
    }
    if(onPreview&&modelDirty){
      // Rotating or bouncing the LCD model alone needs no cabin redraw.
      const next=JSON.stringify(state.face);
      if(next!==reflected){onPreview(state.face);reflected=next}
    }
    if(modelDirty)bean.render(state.face,angle,zoom,bounce);
    if(dirty)layers.paint(state);
    screen.render(elapsed,dirty,zoom);
    dirty=modelDirty=false;
    pending=requestAnimationFrame(frame);
  }
  resize();setTab('face',false);
  // The first reflection already contains this face. Later edits and
  // resizes invalidate it, but rotating the handheld model alone does not.
  if(primed)dirty=modelDirty=false;
  if(onPreview)reflected=JSON.stringify(initial);
  if(fromMirror){elapsed=bootEnd;boot.hidden=true;play('pick')}
  else replay();
  frame(performance.now());
  // A lost primary device cannot accept a final mirror/world pass.
  return ()=>{cancelAnimationFrame(pending);finish(true)};
}

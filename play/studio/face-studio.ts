import type {WebGLRenderer} from 'three';
import type {Studio} from '../data/scene-types.ts';
import type {Face} from '../../packages/gameplay/face-config.ts';
import type {FaceArt} from './face-art.ts';
import type {Hsv} from './skin-palette.ts';
import {studioState,type Part} from './studio-state.ts';
import {mountPanel} from './studio-panel.ts';
import {bindControls} from './studio-controls.ts';
import {bounds,defaults,shuffleFace,skinColor} from '../../packages/gameplay/face-config.ts';
import {colorHex,readColor} from './skin-palette.ts';
import {createHandheldArt,visibleControl} from './handheld-art.ts';
import {createHandheld} from './handheld-renderer.ts';
import {createBean} from './handheld-bean.ts';
import {handheldSound} from './handheld-sound.ts';

const powerOn=1.46,bootEnd=2.06;
const clamp=(x:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,x));
const wrap=(angle:number)=>Math.atan2(Math.sin(angle),Math.cos(angle));
const directions=['left','right','up','down'];
type Assets=Studio & Pick<FaceArt,'caseImage'|'coinImage'> & {sounds:Record<string,string>};
interface Entry {
  view:ReturnType<typeof createStudioView>;primed:boolean;backdrop:HTMLCanvasElement;
  assets:Assets;initial:Face;fromMirror:boolean;onPreview:((face:Face)=>void)|null;
  onConfirm:(face:Face)=>boolean;onLower:()=>void;onFinish:()=>void;
}
const isOption=(key?:string):key is 'skin'|'eyes'|'nose'|'mouth'=>
  key==='skin'||key==='eyes'||key==='nose'||key==='mouth';
const isPart=(key?:string):key is Part=>!!key&&Object.hasOwn(bounds,key);

export function createStudioView(renderer:WebGLRenderer,assets:Assets,art:FaceArt){
  const layers=createHandheldArt(art);
  const bean=createBean(renderer,assets,art);
  const screen=createHandheld(renderer,assets,layers,bean.texture);
  return {renderer,layers,bean,screen,destroy(){screen.destroy();bean.destroy()}};
}

export function createFaceStudio({view,primed,backdrop,assets,initial,fromMirror,onPreview,onConfirm,onLower,onFinish}:Entry){
  const {renderer,layers,bean,screen}=view;
  const canvas=renderer.domElement;
  const sound=handheldSound(assets.sounds);
  const state=studioState(initial);
  let dirty=true,modelDirty=true,reflected='';
  const panel=mountPanel(renderer,layers.bottom,backdrop,state,!!onPreview,()=>{
    reflected='';
    dirty=modelDirty=true;
  });
  const {root,boot,top,point,resize}=panel;
  const tweens=new Map<string,{age:number;duration:number;update:(progress:number)=>void}>();
  let drag:{id:number;point:number[];initial:number[];angle:number}|null=null,oldZoom=false;
  let muted=!fromMirror&&!!document.querySelector('.rg-menu-sound[aria-pressed=false]');
  let elapsed=0,notice=0,closing=0,angle=0,zoom=0,bounce=0;
  const play=(...args:Parameters<typeof sound.play>)=>{if(!muted)sound.play(...args)};
  function tween(key:string,duration:number,update:(progress:number)=>void){
    tweens.set(key,{age:0,duration,update});
  }
  function turn(delta:number,front=false){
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
  function setZoom(close:boolean,audible=true){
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
      if(isOption(part))node.setAttribute('aria-pressed',String(state.face[part]===Number(id)));
      if(key)node.setAttribute('aria-pressed',String(state.part===key));
    }
    if(animate){turn(0,true);pop()}
  }
  function setTab(part:Part,audible=true){
    if(audible&&state.part!==part)play('pick',.93+Object.keys(bounds).indexOf(part)*.07);
    state.part=part;
    bounds[part].forEach((limit,i)=>{
      const node=sliderFor(i),unit=i===2?100:1;
      node.min=String(i===2?70:-limit);
      node.max=String(Math.round(limit*unit));
      node.value=String(Math.round(state.face[part][i]*unit));
    });
    refresh();
  }
  function change(axis:number,value:number){
    const slider=sliderFor(axis);
    slider.value=String(Math.round(value));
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
  function edit(active:boolean,audible=true){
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
    if(!state.palette)return;
    const {h,s,v}=state.palette;
    const hue=Math.round(h)%360;
    nodes.wheel.setAttribute('aria-valuenow',String(hue));
    nodes.wheel.setAttribute('aria-valuetext',`色相 ${hue}°，饱和度 ${Math.round(s*100)}%，${skinColor(state.face)}`);
    nodes.brightness.setAttribute('aria-valuenow',String(Math.round(v*255)));
    nodes.brightness.setAttribute('aria-valuetext',Math.round(v*100)+'%');
    dirty=modelDirty=true;
  }
  function tint(values:Partial<Hsv>){
    if(!state.palette)return;
    Object.assign(state.palette,values);
    state.face.skin=colorHex(state.palette);
    syncColor();
  }
  function colorKey(event:KeyboardEvent){
    if(!state.palette)return;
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
  function closePalette(apply:boolean,audible=true){
    if(!state.palette)return;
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
  function direction(i:number){
    if(state.editing){
      const axis=Math.floor(i/2);
      change(axis,Number(sliderFor(axis).value)+(i%2?2:-2));
    }else if(i<2)turn((i?1:-1)*Math.PI/4);
    else setZoom(i===2);
  }
  function activate(id:string){
    if(closing||elapsed<bootEnd)return;
    const {part,id:choice,key}=nodes[id].dataset;
    if(isOption(part)){
      const value=Number(choice);
      state.face[part]=value;
      play(part==='skin'?'color':'pick',part==='skin'?.91+(value-1)*.032:part==='eyes'?1.12:part==='nose'?.90:1);
      refresh(part!=='skin');
    }else if(isPart(key))setTab(key);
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
      for(const part of id==='reset'?[state.part]:Object.keys(bounds).filter(isPart))state.face[part]=[0,0,1];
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

  function highlight(id:string){
    dirty=true;
    const to=state.pressed===id?.95:state.hover===id?1.048:1;
    const from=state.scales[id]??1;
    if(to!==from)tween(id,.10,t=>{state.scales[id]=from+(to-from)*(1-(1-t)**2);dirty=true});
    else tweens.delete(id);
  }
  const {nodes,sliderFor}=bindControls(panel,layers.controls,state,muted,{
    change,tint,play,highlight,activate,closing:()=>!!closing,repaint:()=>{dirty=true}
  });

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
  function keydown(event:KeyboardEvent){
    if(event.ctrlKey||event.altKey||event.metaKey||event.isComposing)return;
    const key=event.code;
    if(closing){event.preventDefault();return}
    if(key==='KeyM'&&!event.repeat)toggleSound();
    else if(elapsed<bootEnd){
      if(['Enter','Space','Escape'].includes(key)&&!event.repeat)skip();
      event.preventDefault();
    }else if(state.palette&&colorKey(event))return;
    else if(event.target instanceof HTMLInputElement&&event.target.type==='range'&&key.startsWith('Arrow'))return;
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

  let lowered=false,pending:number;
  function lower(aborted=false){
    lowered=true;
    view.destroy();
    panel.lower();
    if(!aborted)onLower();
  }
  function finish(aborted=false){
    if(!lowered)lower(aborted);
    sound.stop();
    window.removeEventListener('keydown',keydown);
    panel.close();
    if(!aborted)onFinish();
  }
  let last=0;
  function frame(now:number){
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

import type {WebGLRenderer} from 'three';
import {showDialog} from '../runtime/dialog.ts';
import {panelTransform} from './handheld-renderer.ts';
import type {Control,StudioState} from './studio-state.ts';

const layerMaps={top:panelTransform('top'),bottom:panelTransform('bottom')};

// Position the native controls and project pointer coordinates through the
// same two angled screens that the handheld renderer draws.
export function mountPanel(renderer:WebGLRenderer,bottom:HTMLCanvasElement,backdrop:HTMLCanvasElement,
                           state:StudioState,opening:boolean,changed:()=>void){
  const canvas=renderer.domElement;
  const root=document.createElement('dialog');
  root.className='face-studio';
  root.classList.toggle('fs-opening',opening);
  root.setAttribute('aria-label','豆豆表情屋');
  function part(parent:HTMLElement,name:string){
    const node=document.createElement('div');
    node.className='fs-'+name;
    parent.append(node);
    return node;
  }
  const panel=part(part(root,'space'),'machine');
  for(const name of ['top','bottom','keys','boot'])part(panel,name);
  const get=(key:string)=>root.querySelector<HTMLElement>('.fs-'+key)!;
  const machine=get('machine'),space=get('space'),boot=get('boot'),top=get('top');
  for(const [layer,map] of Object.entries(layerMaps))get(layer).style.setProperty('--projection',map.css);
  // Small screens can display the same control canvas enlarged above the case.
  bottom.setAttribute('aria-hidden','true');
  get('bottom').prepend(bottom);
  backdrop.className='fs-backdrop';
  backdrop.setAttribute('aria-hidden','true');
  root.prepend(backdrop);
  space.prepend(canvas);
  document.body.append(root);
  showDialog(root);
  root.focus();

  function point(event:PointerEvent,layer:Control['layer']){
    if(layer==='keys')throw Error('外壳按键没有屏幕坐标');
    if(layer==='bottom'&&state.palette&&bottom.offsetWidth){
      const box=bottom.getBoundingClientRect();
      return [(event.clientX-box.left)*bottom.width/box.width,(event.clientY-box.top)*bottom.height/box.height];
    }
    const box=machine.getBoundingClientRect();
    return layerMaps[layer].point((event.clientX-box.left)*1527/box.width,(event.clientY-box.top)*1079/box.height);
  }
  let lastScale:number|undefined,lastDensity:number|undefined;
  function resize(event?:Event){
    const scale=Math.min(space.clientWidth/1527,space.clientHeight/1079*(space.clientHeight<500?.96:.90));
    if(!scale)return;
    // Size the drawing buffer directly. Scaling a parent of the rendered
    // canvas would filter the pixel type and LCD scanlines a second time.
    const w=Math.round(1527*scale),h=Math.round(1079*scale);
    // ResizeObserver also delivers the initial size. Reallocating the
    // canvas there would immediately discard the first painted frame.
    const density=opening?Math.max(devicePixelRatio,Math.max(innerWidth,innerHeight)/w):devicePixelRatio;
    if(scale===lastScale&&density===lastDensity&&event?.type!=='webglcontextrestored')return;
    lastScale=scale;lastDensity=density;
    space.style.setProperty('--width',w+'px');space.style.setProperty('--height',h+'px');
    machine.style.setProperty('--scale',String(scale));
    // While at the mirror this buffer also supplies the room behind the
    // handheld. Keep enough pixels for both without reallocating per edit.
    renderer.setDrawingBufferSize(w,h,Math.min(density,2540/w));
    changed();
  }
  const observer=new ResizeObserver(()=>resize());
  observer.observe(space);
  canvas.addEventListener('webglcontextrestored',resize);

  function lower(){
    observer.disconnect();
    canvas.removeEventListener('webglcontextrestored',resize);
    space.hidden=true;
    // On WebGL the world and handheld share #view. Return it while the
    // photograph still covers the screen, before showing the live HUD.
    if(canvas.id==='view')document.body.prepend(canvas);
  }
  function close(){
    root.close();root.remove();
    backdrop.width=backdrop.height=0;
  }
  return {get,root,top,boot,point,resize,lower,close};
}

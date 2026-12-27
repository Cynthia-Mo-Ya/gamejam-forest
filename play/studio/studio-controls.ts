import {visibleControl} from './handheld-art.ts';
import {brightnessAt,wheelPoint,type Hsv} from './skin-palette.ts';
import type {Control,StudioState} from './studio-state.ts';
import type {mountPanel} from './studio-panel.ts';

interface Actions {
  change(axis:number,value:number):void;
  tint(values:Partial<Hsv>):void;
  play(name:string,pitch?:number):void;
  highlight(id:string):void;
  activate(id:string):void;
  closing():boolean;
  repaint():void;
}
const clamp=(x:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,x));

// Native range inputs keep arrow steps, min/max clamping and focus behaviour.
// Only pointer geometry and the two-dimensional colour wheel are custom.
export function bindControls(panel:ReturnType<typeof mountPanel>,controls:Control[],state:StudioState,
                             muted:boolean,{change,tint,play,highlight,activate,closing,repaint}:Actions){
  const nodes:Record<string,HTMLElement>={};
  function sliderFor(axis:number){
    const node=nodes['slider-'+axis];
    if(!(node instanceof HTMLInputElement))throw Error('表情屋缺少调节滑杆 '+axis);
    return node;
  }
  function addControl({id,layer,label,x,y,w,h,mode='both'}:Omit<Control,'mode'>&{mode?:Control['mode']}){
    const color=id==='wheel'||id==='brightness',slide=id.startsWith('slider-');
    // A native range can snap to the finger's horizontal position after a
    // touch event, overriding the wheel angle or the vertical brightness.
    const node=nodes[id]=color?document.createElement('div'):slide?document.createElement('input'):document.createElement('button');
    node.className='fs-'+id;
    node.hidden=!visibleControl({mode},state);
    node.setAttribute('aria-label',label);
    if(color){
      node.tabIndex=0;
      node.setAttribute('role','slider');
      node.setAttribute('aria-valuemin','0');
      node.setAttribute('aria-valuemax',id==='wheel'?'359':'255');
      if(id==='brightness')node.setAttribute('aria-orientation','vertical');
    }else if(node instanceof HTMLInputElement)node.type='range';
    else if(node instanceof HTMLButtonElement)node.type='button';
    if(id==='palette')node.title=label;
    Object.assign(node.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'});
    const option=id.match(/^(eyes|nose|mouth|skin)-(\d+)$/);
    if(option){node.dataset.part=option[1];node.dataset.id=option[2]}
    if(id.startsWith('tab-'))node.dataset.key=id.slice(4);
    if(id==='sound')node.setAttribute('aria-pressed',String(!muted));
    if(layer==='keys')node.title=label;
    panel.get(layer).append(node);
    node.onpointerenter=()=>{state.hover=id;highlight(id)};
    node.onpointerleave=()=>{if(state.hover===id)state.hover=null;highlight(id)};
    node.onfocus=()=>{if(node.matches(':focus-visible'))state.focus=id;repaint()};
    node.onblur=()=>{state.focus=null;repaint()};
    node.onpointerup=node.onpointercancel=node.onlostpointercapture=()=>{
      if(state.pressed===id){state.pressed=null;highlight(id)}
    };
    const axis=Number(id.slice(-1));
    function moveSlider(event:PointerEvent){
      const [px,py]=panel.point(event,layer);
      if(color){
        const dx=px-x-w/2,dy=py-y-h/2;
        tint(id==='wheel'?wheelPoint(dx,dy,w):{v:brightnessAt(dy,h)});
        return;
      }
      if(!(node instanceof HTMLInputElement))return;
      const ratio=clamp((px-x-12)/(w-24),0,1);
      change(axis,Number(node.min)+ratio*(Number(node.max)-Number(node.min)));
    }
    node.onpointerdown=event=>{
      if(event.button||!event.isPrimary||closing())return;
      state.focus=null;
      state.pressed=id;highlight(id);
      if(slide||color){
        event.preventDefault();node.setPointerCapture(event.pointerId);
        if(color)node.focus({preventScroll:true});
        moveSlider(event);
        if(color&&state.palette)play('color',.95+.1*state.palette.v);
      }else if(id==='coin'||id==='sound')activate(id);
    };
    if(slide||color){
      node.onpointermove=event=>{if(!node.hidden&&node.hasPointerCapture(event.pointerId))moveSlider(event)};
      if(node instanceof HTMLInputElement)node.oninput=()=>change(axis,Number(node.value));
    }else node.onclick=event=>{
      if(event.detail===0||id!=='coin'&&id!=='sound')activate(id);
    };
  }
  controls.forEach(addControl);
  addControl({layer:'keys',id:'coin',x:357,y:118.5,w:132,h:138,label:'重置造型、位置和大小，重新开机'});
  addControl({layer:'keys',id:'sound',x:267,y:395,w:300,h:73,label:'开关音效 (M)'});
  return {nodes,sliderFor};
}

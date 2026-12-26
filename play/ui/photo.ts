import type {GameState} from '../../packages/simulation/state.ts';
import {element} from './hud-elements.ts';
// Capture the just-rendered canvas before the browser can clear its buffer.
export function savePhoto(canvas:HTMLCanvasElement,doc=document){
  return new Promise<void>((resolve,reject)=>{
    canvas.toBlob(blob=>{
      if(!blob){reject(new Error('PNG encoding failed'));return}
      const link=doc.createElement('a');
      const url=URL.createObjectURL(blob);
      link.href=url;
      link.download='豆豆谷-'+new Date().toISOString().replace(/[:.]/g,'-')+'.png';
      doc.body.append(link);
      try{link.click();resolve()}
      catch(error){reject(error)}
      finally{
        link.remove();
        setTimeout(()=>URL.revokeObjectURL(url),30000);
      }
    },'image/png');
  });
}

export function setupPhoto(root:HTMLElement,canvas:HTMLCanvasElement,canStart:()=>boolean,stop:()=>void,resume:()=>void){
  const button=element<HTMLButtonElement>(root,'.rg-photo'),shutter=element<HTMLButtonElement>(root,'.rg-shutter');
  const pointers=new Map<number,PointerEvent>();
  let active=false,requested=false,look=0,pitch=0,fov=70,hold:ReturnType<typeof setTimeout>|undefined;
  function start(){
    if(active||!canStart())return;
    stop();
    active=true;
    root.classList.add('is-photo');
    shutter.hidden=false;
    shutter.focus({preventScroll:true});
  }
  function close(){
    if(!active)return;
    active=requested=false;
    pointers.clear();
    clearTimeout(hold);
    look=pitch=0;fov=70;
    shutter.hidden=true;
    root.classList.remove('is-photo');
    resume();
  }
  button.onclick=start;
  shutter.onclick=()=>{if(active)requested=true};
  // A long press cancels on touchscreens without adding a second control.
  shutter.onpointerdown=e=>{
    if(e.button!==0)return;
    shutter.setPointerCapture(e.pointerId);
    hold=setTimeout(close,700);
  };
  shutter.onpointerup=shutter.onpointercancel=shutter.onlostpointercapture=()=>clearTimeout(hold);
  const zoom=(value:number)=>{fov=Math.max(34,Math.min(92,value))};
  canvas.addEventListener('wheel',e=>{
    if(!active)return;
    e.preventDefault();
    zoom(fov+Math.sign(e.deltaY)*4);
  },{passive:false});
  canvas.addEventListener('pointerdown',e=>{
    if(!active||e.button!==0||pointers.size>=2)return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,e);
  });
  canvas.addEventListener('pointermove',e=>{
    const prior=pointers.get(e.pointerId);
    if(!prior)return;
    if(pointers.size===2){
      const other=[...pointers.values()].find(p=>p!==prior)!;
      const distance=(p:PointerEvent)=>Math.hypot(p.clientX-other.clientX,p.clientY-other.clientY);
      zoom(fov+(distance(prior)-distance(e))*.14);
    }else{
      look+=(e.clientX-prior.clientX)*.006;
      pitch-=(e.clientY-prior.clientY)*.004;
    }
    pointers.set(e.pointerId,e);
  });
  for(const event of ['pointerup','pointercancel','lostpointercapture'] as const)
    canvas.addEventListener(event,e=>pointers.delete(e.pointerId));
  return {
    get active(){return active},
    keydown(e:KeyboardEvent){
      if(!active)return false;
      e.preventDefault();
      if(!e.repeat){
        if(e.code==='Escape')close();
        else if(e.code==='Enter'||e.code==='Space')requested=true;
      }
      return true;
    },
    read(){
      // Keep time and network updates live. A stationary camera must not
      // turn back behind the player while friends are lining up.
      const frame={photo:true,shutter:requested,fov,look,pitch,orbiting:true,cancel:true,paused:false};
      look=pitch=0;
      return frame;
    },
    afterFrame(s:GameState){
      if(!active)return;
      if(s.defeat||s.rescue||s.rideHome||s.mapOpen){close();return}
      if(!requested)return;
      savePhoto(canvas).catch(()=>window.alert('照片保存失败，请重新拍摄。'));
      close();
    }
  };
}

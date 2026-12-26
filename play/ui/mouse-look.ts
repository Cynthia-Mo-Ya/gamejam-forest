import {listen} from '../runtime/session.ts';
// Lock only while the playfield owns input. Browsers without pointer lock can
// still turn from ordinary mouse movement as long as the cursor is in view.
export function mouseLook(canvas:HTMLCanvasElement,look:(x:number,y:number)=>void,release:()=>void){
  const doc=canvas.ownerDocument;
  const locked=()=>doc.pointerLockElement===canvas;
  let active=false,pending=false,unlocking=false;
  function leave(){
    active=false;
    canvas.style.cursor='';
    if(locked()&&!unlocking){
      unlocking=true;
      doc.exitPointerLock();
    }
  }
  function enter(){
    active=true;
    canvas.style.cursor='none';
    if(!canvas.requestPointerLock||locked()||pending||unlocking)return;
    pending=true;
    try{
      canvas.requestPointerLock()?.catch(()=>{pending=false});
    }catch{pending=false}
  }
  listen(doc,'pointerlockerror',()=>{pending=false});
  listen(doc,'pointerlockchange',()=>{
    pending=false;
    if(locked()){
      if(!active)doc.exitPointerLock();
    }else if(unlocking){
      // A quick menu toggle can finish before the earlier unlock event.
      // Serialize the two requests so it cannot cancel the new lock.
      unlocking=false;
      if(active)enter();
    }else if(active){
      // The browser may consume Esc itself. Let the next click recapture
      // the pointer without also swinging the equipped tool.
      leave();
      release();
    }
  });
  listen(doc,'mousemove',event=>{
    if(active&&(locked()||event.target===canvas))look(event.movementX,event.movementY);
  });
  return {enter,leave,get active(){return active}};
}

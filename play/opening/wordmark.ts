import {buildNow} from '../runtime/loading-steps.ts';

// Use the cover's actual brush strokes. Bake the ink and offset edges once,
// outside the capture loop, so that both lines can land independently.
export function* wordmarkSteps(original:HTMLImageElement,scale=1){
  const w=original.naturalWidth,h=original.naturalHeight;
  function sheet(){
    const canvas=document.createElement('canvas');
    canvas.width=Math.round(w*scale);
    canvas.height=Math.round(h*scale);
    const ctx=canvas.getContext('2d')!;
    ctx.scale(canvas.width/w,canvas.height/h);
    return ctx;
  }
  const ink=sheet();
  ink.drawImage(original,0,0);
  yield;
  const pixels=ink.getImageData(0,0,ink.canvas.width,ink.canvas.height);
  for(let i=0;i<pixels.data.length;i+=4){
    if(i%1048576===0)yield;
    pixels.data[i+3]=255*1.12-1.23*pixels.data[i];
  }
  ink.putImageData(pixels,0,0);
  yield;

  // The long downstroke of 腚 dips below the baseline, beside 发.
  const top=new Path2D('M0 0H2035V460H1440V500H744V798H0Z');
  function* line(lower:boolean){
    const face=sheet(),stamp=sheet();
    face.drawImage(ink.canvas,0,0,w,h);
    face.globalCompositeOperation=lower?'destination-out':'destination-in';
    face.fill(top);
    face.globalCompositeOperation='source-in';
    const tint=(color:string|CanvasGradient)=>{
      face.fillStyle=color;
      face.fillRect(0,0,w,h);
    };
    tint('#302114');
    for(let i=0;i<20;i++){
      if(i%4===0)yield;
      const a=i*Math.PI/10;
      stamp.drawImage(face.canvas,Math.cos(a)*12,Math.sin(a)*12+8,w,h);
    }
    yield;
    stamp.drawImage(stamp.canvas,3,11,w,h);
    tint(lower?'#bc5016':'#dd9135');
    stamp.drawImage(face.canvas,1,9,w,h);
    const paint=face.createLinearGradient(0,lower?510:80,0,lower?925:540);
    paint.addColorStop(0,lower?'#fff3a1':'#fffef3');
    paint.addColorStop(1,lower?'#ffb329':'#fff1c3');
    tint(paint);
    stamp.drawImage(face.canvas,0,0,w,h);
    return stamp.canvas;
  }
  const first=yield* line(false);
  yield;
  return [first,yield* line(true)];
}

// The frame exporter can seek straight to the end title.
export const createWordmark=(image:HTMLImageElement,scale=1)=>buildNow(wordmarkSteps(image,scale));
